import { useState } from "react";
import { Button, Dropdown, Label } from "@heroui/react";
import { chamarApi } from "../api.js";
import { Icone } from "../icones.jsx";
import { formatarTelefone } from "../telefone.js";
import {
    Avatar,
    ETAPAS,
    Erro,
    Etiquetas,
    Seletor,
    TEMPERATURAS,
    Tela,
    Temperatura,
    formatarDataHora,
    formatarDinheiro,
    formatarQuando,
    formatarTempoDesde,
    montarBusca,
    useDados,
    useEspera,
} from "./comum.jsx";
import { BalaoLead } from "./BalaoLead.jsx";
import { Busca } from "./Busca.jsx";

export default function Funil({
    versao,
    online,
    analiseNova,
    onContato,
    onAbrirFicha,
    onAbrirConversa,
}) {
    const [balao, setBalao] = useState(null); // { id, alvo } do cartão clicado
    const [texto, setTexto] = useState("");
    const [temperatura, setTemperatura] = useState("");
    const [sobre, setSobre] = useState(null); // coluna embaixo do cartão arrastado
    const [falha, setFalha] = useState("");
    const busca = useEspera(texto.trim());
    const {
        dados: colunas,
        erro,
        recarregar,
    } = useDados(`/api/funil?${montarBusca({ busca, temperatura })}`, versao);

    const lead = colunas
        ?.flatMap((c) => c.contatos)
        .find((c) => c.id === balao?.id);

    async function mover(id, etapa) {
        setBalao(null);
        try {
            onContato(
                await chamarApi(`/api/contacts/${id}`, {
                    method: "PATCH",
                    body: { stage: etapa },
                }),
            );
            setFalha("");
        } catch (e) {
            setFalha(`Não foi possível mover: ${e.message}`);
        }
        recarregar();
    }

    function soltar(evento, etapa) {
        evento.preventDefault();
        setSobre(null);
        const [id, origem] = evento.dataTransfer
            .getData("text/plain")
            .split("|");
        if (/^\d+$/.test(id) && origem !== etapa) mover(id, etapa);
    }

    return (
        <Tela
            titulo="Funil de vendas"
            filtros={
                <>
                    <Busca rotulo="Buscar no funil" valor={texto} onMudar={setTexto} />
                    <Seletor
                        rotulo="Filtrar por temperatura"
                        vazio="Toda temperatura"
                        valor={temperatura}
                        opcoes={TEMPERATURAS}
                        onMudar={setTemperatura}
                    />
                </>
            }
        >
            <Erro mensagem={falha || erro} />

            <div className="-mx-4 grid min-h-0 flex-1 grid-cols-[repeat(6,minmax(220px,1fr))] gap-3 overflow-x-auto px-4 pb-1 md:-mx-6 md:px-6">
                {colunas?.map((col) => (
                    <section
                        key={col.etapa}
                        aria-label={col.rotulo}
                        className={`funil-coluna flex min-h-0 flex-col rounded-2xl transition-colors ${
                            sobre === col.etapa
                                ? "bg-accent-soft ring-2 ring-accent"
                                : "bg-surface-secondary"
                        }`}
                        onDragOver={(e) => {
                            e.preventDefault();
                            setSobre(col.etapa);
                        }}
                        onDragLeave={(e) =>
                            !e.currentTarget.contains(e.relatedTarget) &&
                            setSobre(null)
                        }
                        onDrop={(e) => soltar(e, col.etapa)}
                    >
                        <header className="grid grid-cols-[1fr_auto] px-4 pt-3.5 pb-2.5 text-sm">
                            <strong className="font-semibold">
                                {col.rotulo}
                            </strong>
                            <span className="text-muted tabular-nums">
                                {col.total}
                            </span>
                            <span className="text-xs text-muted">
                                {formatarDinheiro(col.valor)}
                            </span>
                        </header>
                        <ul className="flex flex-1 flex-col gap-2 overflow-y-auto px-2 pt-0.5 pb-2 scrollbar">
                            {col.contatos.map((c) => (
                                <Cartao
                                    key={c.id}
                                    contato={c}
                                    onSoltar={() => setSobre(null)}
                                    online={online.has(c.phone)}
                                    aberto={balao?.id === c.id}
                                    onAbrir={(alvo) =>
                                        setBalao({ id: c.id, alvo })
                                    }
                                    onMover={(etapa) => mover(c.id, etapa)}
                                />
                            ))}
                            {col.total > col.contatos.length && (
                                <li className="p-2 text-center text-xs text-muted">
                                    Mais {col.total - col.contatos.length} em
                                    Contatos
                                </li>
                            )}
                        </ul>
                    </section>
                ))}
            </div>

            {lead && (
                <BalaoLead
                    key={lead.id}
                    contato={lead}
                    alvo={balao.alvo}
                    online={online.has(lead.phone)}
                    versao={versao}
                    analiseNova={analiseNova}
                    onConversa={() => onAbrirConversa(lead)}
                    onFicha={() => {
                        setBalao(null);
                        onAbrirFicha(lead.id);
                    }}
                    onFechar={() => setBalao(null)}
                />
            )}
        </Tela>
    );
}

function Cartao({ contato, online, aberto, onSoltar, onAbrir, onMover }) {
    const naoLidas = contato.unread_count;
    return (
        <li
            className={`funil-cartao flex cursor-pointer flex-col gap-2.5 rounded-xl bg-surface p-3 text-sm shadow-surface hover:bg-surface-tertiary active:cursor-grabbing ${aberto ? "ring-2 ring-accent" : ""}`}
            draggable
            onDragStart={(e) =>
                e.dataTransfer.setData(
                    "text/plain",
                    `${contato.id}|${contato.stage}`,
                )
            }
            onDragEnd={onSoltar}
            onClick={(e) => onAbrir(e.currentTarget)}
        >
            <div className="flex items-start gap-2.5">
                <Avatar contato={contato} tamanho="sm" online={online} />
                <div className="min-w-0 flex-1">
                    {/* O clique sobe até o cartão; o botão existe para o teclado */}
                    <button
                        type="button"
                        className="cursor-pointer text-left font-medium wrap-anywhere"
                        aria-haspopup="dialog"
                    >
                        {contato.name}
                    </button>
                    <p className="truncate text-xs text-muted">
                        {contato.company || formatarTelefone(contato.phone)}
                    </p>
                </div>
                {/* Mexer no menu não abre o balão */}
                <div onClick={(e) => e.stopPropagation()}>
                    <Dropdown>
                        <Button
                            isIconOnly
                            size="sm"
                            variant="ghost"
                            className="-mt-1.5 -mr-1.5"
                            aria-label={`Mover ${contato.name} para outra etapa`}
                        >
                            <Icone nome="pontos" />
                        </Button>
                        <Dropdown.Popover>
                            <Dropdown.Menu
                                aria-label="Mover para"
                                disabledKeys={[contato.stage]}
                                onAction={onMover}
                            >
                                {ETAPAS.map((e) => (
                                    <Dropdown.Item
                                        key={e.valor}
                                        id={e.valor}
                                        textValue={e.rotulo}
                                    >
                                        <Label>Mover para {e.rotulo}</Label>
                                    </Dropdown.Item>
                                ))}
                            </Dropdown.Menu>
                        </Dropdown.Popover>
                    </Dropdown>
                </div>
            </div>
            {contato.last_message_at && (
                <div className="flex items-start gap-2 text-[13px]">
                    <p className="line-clamp-2 flex-1 wrap-anywhere text-muted">
                        {contato.last_message_preview}
                    </p>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                        <time className="text-xs text-muted">
                            {formatarQuando(contato.last_message_at)}
                        </time>
                        {naoLidas > 0 && (
                            <span
                                className="grid h-4.5 min-w-4.5 place-items-center rounded-full bg-accent px-1 text-[10px] font-semibold text-accent-foreground"
                                aria-label={`${naoLidas} não lidas`}
                            >
                                {naoLidas}
                            </span>
                        )}
                    </span>
                </div>
            )}
            {contato.deal_value > 0 && (
                <p className="font-semibold tabular-nums">
                    {formatarDinheiro(contato.deal_value)}
                </p>
            )}
            {(contato.temperature || contato.tags.length > 0) && (
                <div className="flex flex-wrap gap-1">
                    <Temperatura valor={contato.temperature} />
                    <Etiquetas tags={contato.tags} />
                </div>
            )}
            <footer className="flex items-center justify-between gap-2 border-t border-separator pt-2 text-xs text-muted">
                <span className="truncate">
                    {contato.owner ?? "Sem responsável"}
                </span>
                <span
                    className="shrink-0"
                    title={`Nesta etapa desde ${formatarDataHora(contato.stage_changed_at)}`}
                >
                    Na etapa {formatarTempoDesde(contato.stage_changed_at)}
                </span>
            </footer>
        </li>
    );
}
