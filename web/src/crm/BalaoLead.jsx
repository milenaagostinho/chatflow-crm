// Balão ao lado do cartão do funil: o principal da conversa, sem sair da tela
import { useEffect } from "react";
import { Button, Popover, Spinner } from "@heroui/react";
import { Icone } from "../icones.jsx";
import { formatarTelefone } from "../telefone.js";
import {
    Avatar,
    Erro,
    StatusContato,
    Temperatura,
    formatarDataHora,
    formatarDinheiro,
    formatarQuando,
    useDados,
} from "./comum.jsx";
import { useTelaLarga } from "./tema.js";

// "alvo" é o cartão clicado; "analiseNova", o último aviso da IA que chegou pelo tempo real
export function BalaoLead({
    contato,
    alvo,
    online,
    versao,
    analiseNova,
    onConversa,
    onFicha,
    onFechar,
}) {
    const { dados, erro, recarregar } = useDados(
        `/api/contacts/${contato.id}/resumo`,
        versao,
    );
    const cabeAoLado = useTelaLarga("(min-width: 768px)");
    const { analise, mensagens = [], tarefa } = dados ?? {};
    const resumindo = analise?.status === "pendente";

    useEffect(() => {
        if (
            analiseNova?.contatoId === contato.id &&
            analiseNova.analise?.status === "pronta"
        )
            recarregar();
    }, [analiseNova]);

    return (
        // Quem abre é o cartão, não um Popover.Trigger: por isso as classes do HeroUI vão à mão
        <Popover.Content
            isOpen
            onOpenChange={(abre) => !abre && onFechar()}
            offset={12}
            triggerRef={{ current: alvo }}
            placement={cabeAoLado ? "right top" : "bottom"}
            className="popover w-80 border border-separator max-w-[calc(100vw-2rem)] p-0"
        >
            <Popover.Arrow>
                <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                    <path
                        d="M1 -1 10 9 19 -1"
                        className="fill-overlay stroke-separator"
                    />
                </svg>
            </Popover.Arrow>
            <Popover.Dialog
                aria-label={`Resumo de ${contato.name}`}
                className="flex max-h-[inherit] flex-col gap-3.5 overflow-y-auto rounded-[inherit] p-4 text-sm outline-none scrollbar *:shrink-0"
            >
                <header className="flex items-center gap-3">
                    <Avatar contato={contato} online={online} />
                    <div className="min-w-0 flex-1">
                        <strong className="block font-semibold wrap-anywhere">
                            {contato.name}
                        </strong>
                        <span className="text-xs text-muted">
                            {formatarTelefone(contato.phone)}
                        </span>
                    </div>
                </header>

                <div className="flex flex-wrap gap-1">
                    <StatusContato valor={contato.status} />
                    <Temperatura valor={contato.temperature} />
                </div>

                <Erro mensagem={erro} />
                {!dados && !erro && <Spinner size="sm" className="mx-auto" />}

                {resumindo && (
                    <p className="flex items-center gap-2 text-muted" role="status">
                        <Spinner size="sm" />
                        Resumindo a conversa...
                    </p>
                )}
                {!resumindo && analise?.resumo && analise.fonte === "ia" && (
                    <section>
                        <h3 className="flex items-center gap-1.5 text-xs text-muted [&_.icone]:size-3.5">
                            <Icone nome="robo" />
                            Resumo da IA
                        </h3>
                        <p className="mt-0.5 wrap-anywhere">{analise.resumo}</p>
                    </section>
                )}

                {mensagens.length > 0 && (
                    <section>
                        <h3 className="text-xs text-muted">Últimas mensagens</h3>
                        <ul className="mt-1.5 flex flex-col gap-1.5">
                            {mensagens.map((m) => (
                                <Balaozinho key={m.id} mensagem={m} />
                            ))}
                        </ul>
                    </section>
                )}
                {dados && mensagens.length === 0 && (
                    <p className="text-muted">Ainda não há conversa.</p>
                )}

                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 [&_dd]:text-right [&_dd]:wrap-anywhere [&_dt]:text-muted">
                    <dt>Valor</dt>
                    <dd className="tabular-nums">
                        {formatarDinheiro(contato.deal_value)}
                    </dd>
                    <dt>Responsável</dt>
                    <dd>{contato.owner ?? "Ninguém"}</dd>
                    {tarefa && (
                        <>
                            <dt>Próxima tarefa</dt>
                            <dd
                                className={
                                    new Date(tarefa.due_at) < new Date()
                                        ? "text-danger-soft-foreground"
                                        : ""
                                }
                            >
                                {tarefa.title}
                                <span className="block text-xs">
                                    {formatarDataHora(tarefa.due_at)}
                                </span>
                            </dd>
                        </>
                    )}
                </dl>

                {/* Os botões ficam à vista mesmo quando o resto precisa rolar */}
                <footer className="sticky -bottom-4 -mx-4 -mt-1 -mb-4 flex gap-2 bg-overlay px-4 pt-1 pb-4">
                    <Button size="sm" className="flex-1" onPress={onConversa}>
                        <Icone nome="conversas" />
                        Ir para a conversa
                    </Button>
                    <Button size="sm" variant="tertiary" onPress={onFicha}>
                        Ver ficha
                    </Button>
                </footer>
            </Popover.Dialog>
        </Popover.Content>
    );
}

// Como na conversa: cliente à esquerda, equipe à direita
function Balaozinho({ mensagem: { direction, previa, sent_at } }) {
    const daEquipe = direction === "out";
    return (
        <li
            className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-[13px] ${
                daEquipe
                    ? "self-end rounded-br-md bg-accent text-accent-foreground"
                    : "self-start rounded-bl-md bg-surface-tertiary"
            }`}
        >
            <span className="sr-only">{daEquipe ? "Equipe: " : "Cliente: "}</span>
            <span className="line-clamp-3 wrap-anywhere">{previa}</span>
            <time
                className={`block text-right text-[10px] tabular-nums ${daEquipe ? "opacity-85" : "text-muted"}`}
            >
                {formatarQuando(sent_at)}
            </time>
        </li>
    );
}
