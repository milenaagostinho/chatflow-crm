// Conversa aberta no CRM: contato, mensagens, sugestão da IA e campo de resposta
import { useEffect, useRef, useState } from "react";
import {
    Button,
    Spinner,
    ToggleButton,
    ToggleButtonGroup,
    Tooltip,
} from "@heroui/react";
import Midia from "../Midia.jsx";
import { chamarApi } from "../api.js";
import { Figurinha } from "../figurinhas.jsx";
import { Icone } from "../icones.jsx";
import { formatarHora, formatarTelefone } from "../telefone.js";
import { PainelIa } from "./PainelIa.jsx";
import { Repassar } from "./Repassar.jsx";
import { Resposta } from "./Resposta.jsx";
import { Avatar, STATUS } from "./comum.jsx";

const ICONE_ESTADO = { enviando: "relogio", erro: "alerta", salva: "checks" };

// Caixa embaixo do balão: transcrição do áudio e texto original das editadas
const CAIXA = "crm-caixa mt-2 max-w-80 rounded-xl px-3 py-2 text-[13px]";

function Transcricao({ midia, semIa }) {
    const [erro, setErro] = useState("");

    // O resultado chega pelo tempo real ("mensagem:atualizada")
    async function tentarDeNovo() {
        setErro("");
        try {
            await chamarApi(`/api/midias/${midia.id}/transcrever`, {
                method: "POST",
            });
        } catch (e) {
            setErro(e.message);
        }
    }

    if (midia.statusTranscricao === "pronta")
        return (
            <div className={CAIXA}>
                <span className="fraco text-xs">Transcrição por IA</span>
                <p>{midia.transcricao}</p>
            </div>
        );
    if (semIa)
        return (
            <div className={`${CAIXA} fraco`}>
                Transcrição indisponível: IA não configurada.
            </div>
        );
    if (midia.statusTranscricao === "pendente")
        return (
            <div className={`${CAIXA} flex items-center gap-2 fraco`}>
                <Spinner size="sm" />
                Transcrevendo...
            </div>
        );
    return (
        <div className={`${CAIXA} fraco`}>
            Sem transcrição
            {(erro || midia.erroTranscricao) &&
                `: ${erro || midia.erroTranscricao}`}
            .{" "}
            <button
                type="button"
                className="cursor-pointer underline"
                onClick={tentarDeNovo}
            >
                Transcrever de novo
            </button>
        </div>
    );
}

export default function Conversa({
    contato,
    online,
    digitando,
    mensagens,
    temMaisAntigas,
    onCarregarAntigas,
    onResponder,
    onDigitando,
    onReenviar,
    semIa,
    analise,
    onAnalise,
    fichaAberta,
    onAbrirFicha,
    onFicha,
    equipe,
    usuario,
    onRepassar,
    onMudarStatus,
    onVoltar,
    onApagarConversa,
    onApagarMensagem,
}) {
    const [iaAberta, setIaAberta] = useState(false);
    const lista = useRef(null);
    const fimDaLista = useRef(null);
    const ultima = mensagens.at(-1)?.chave;
    const sugestaoPronta =
        !semIa && !iaAberta && analise?.status === "pronta" && analise.sugestao;

    useEffect(() => setIaAberta(false), [contato.id]);

    // Rola para baixo só quando chega mensagem nova (não ao carregar as antigas)
    useEffect(() => {
        fimDaLista.current?.scrollIntoView({ behavior: "smooth" });
    }, [ultima, iaAberta]);

    // O balão "digitando" só puxa a tela se a pessoa já estava no fim da conversa
    useEffect(() => {
        const { scrollHeight, scrollTop, clientHeight } = lista.current;
        if (digitando && scrollHeight - scrollTop - clientHeight < 160)
            fimDaLista.current?.scrollIntoView({ behavior: "smooth" });
    }, [digitando]);

    return (
        <>
            <header className="flex flex-wrap items-center gap-2 border-b border-separator px-3 py-3 md:px-4">
                <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    className="md:hidden"
                    aria-label="Voltar para as conversas"
                    onPress={onVoltar}
                >
                    <Icone nome="voltar" />
                </Button>
                <button
                    type="button"
                    className="-my-1 flex min-w-0 flex-1 basis-28 cursor-pointer items-center gap-2 rounded-xl py-1 pr-3 pl-1 text-left outline-none hover:bg-default focus-visible:ring-2 focus-visible:ring-focus"
                    aria-label={`Abrir a ficha de ${contato.name}`}
                    onClick={onAbrirFicha}
                >
                    <Avatar contato={contato} online={online} />
                    <span className="min-w-0">
                        <strong className="block truncate font-semibold">
                            {contato.name}
                        </strong>
                        <span className="block truncate text-xs text-muted">
                            {digitando ? (
                                <span className="font-medium text-success-soft-foreground">
                                    digitando...
                                </span>
                            ) : (
                                <>
                                    {online && (
                                        <span className="font-medium text-success-soft-foreground">
                                            online,{" "}
                                        </span>
                                    )}
                                    {formatarTelefone(contato.phone)}
                                    {contato.owner && `, com ${contato.owner}`}
                                </>
                            )}
                        </span>
                    </span>
                </button>
                <ToggleButtonGroup
                    aria-label="Status do contato"
                    className="order-last w-full sm:order-none sm:w-fit"
                    size="sm"
                    disallowEmptySelection
                    selectedKeys={[contato.status]}
                    onSelectionChange={(chaves) => onMudarStatus([...chaves][0])}
                >
                    {STATUS.map((s, i) => (
                        <ToggleButton
                            key={s.valor}
                            id={s.valor}
                            className="flex-1 sm:flex-none"
                        >
                            {i > 0 && <ToggleButtonGroup.Separator />}
                            {s.rotulo}
                        </ToggleButton>
                    ))}
                </ToggleButtonGroup>
                <Button
                    size="sm"
                    variant={iaAberta ? "primary" : "secondary"}
                    className="relative overflow-visible"
                    isDisabled={semIa}
                    aria-expanded={iaAberta}
                    onPress={() => setIaAberta(!iaAberta)}
                >
                    <Icone nome="robo" />
                    {semIa ? "IA indisponível" : "IA"}
                    {sugestaoPronta && (
                        <span
                            className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-accent ring-2 ring-surface"
                            title="Sugestão pronta"
                        />
                    )}
                </Button>
                <Repassar
                    contato={contato}
                    equipe={equipe}
                    usuario={usuario}
                    onRepassar={(id) => onRepassar(contato, id)}
                >
                    <Button
                        isIconOnly
                        size="sm"
                        variant="tertiary"
                        aria-label="Repassar conversa"
                    >
                        <Icone nome="repassar" />
                    </Button>
                </Repassar>
                <Dica texto="Ficha do lead">
                    <Button
                        isIconOnly
                        size="sm"
                        variant={fichaAberta ? "secondary" : "tertiary"}
                        className="max-sm:hidden" // no celular, toque no nome
                        aria-label="Ficha do lead"
                        aria-pressed={fichaAberta}
                        onPress={onFicha}
                    >
                        <Icone nome="ficha" />
                    </Button>
                </Dica>
                {usuario.role === "admin" && (
                    <Dica texto="Apagar conversa">
                        <Button
                            isIconOnly
                            size="sm"
                            variant="danger-soft"
                            aria-label="Apagar conversa"
                            onPress={onApagarConversa}
                        >
                            <Icone nome="lixeira" />
                        </Button>
                    </Dica>
                )}
            </header>

            <main
                ref={lista}
                className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-3 py-4 scrollbar md:px-5">
                {temMaisAntigas && (
                    <Button
                        size="sm"
                        variant="outline"
                        className="mx-auto shrink-0"
                        onPress={onCarregarAntigas}
                    >
                        Carregar mensagens anteriores
                    </Button>
                )}
                {mensagens.map((m, i) => (
                    <Balao
                        key={m.chave}
                        mensagem={m}
                        contato={contato}
                        semIa={semIa}
                        fimDoGrupo={mensagens[i + 1]?.direction !== m.direction}
                        onApagar={() => onApagarMensagem(m)}
                        onReenviar={() => onReenviar(m)}
                    />
                ))}
                {digitando && <Digitando contato={contato} />}
                <div ref={fimDaLista} />
            </main>

            {iaAberta && !semIa && (
                <PainelIa
                    key={`ia-${contato.id}`}
                    contato={contato}
                    analise={analise}
                    onAnalise={onAnalise}
                    onEnviar={onResponder}
                    onFechar={() => setIaAberta(false)}
                />
            )}
            <Resposta
                key={contato.id}
                contato={contato}
                onResponder={onResponder}
                onDigitando={onDigitando}
            />
        </>
    );
}

function Dica({ texto, children }) {
    return (
        <Tooltip delay={400}>
            {children}
            <Tooltip.Content>{texto}</Tooltip.Content>
        </Tooltip>
    );
}

// O cliente está escrevendo: balão com três pontinhos subindo e descendo
function Digitando({ contato }) {
    return (
        <div className="mb-2 flex items-end gap-2">
            <Avatar contato={contato} tamanho="sm" />
            <div
                className="crm-digitando rounded-2xl bg-surface-secondary"
                role="status"
                aria-label={`${contato.name} está digitando`}
            >
                <span />
                <span />
                <span />
            </div>
        </div>
    );
}

function Balao({
    mensagem: m,
    contato,
    semIa,
    fimDoGrupo,
    onApagar,
    onReenviar,
}) {
    const minha = m.direction === "out";
    return (
        <div
            className={`group flex items-end gap-2 ${minha ? "flex-row-reverse" : ""} ${fimDoGrupo ? "mb-2" : ""}`}
        >
            {/* Em várias mensagens seguidas do cliente, o avatar aparece só na última */}
            {!minha && (
                <div className={fimDoGrupo ? "" : "invisible"}>
                    <Avatar contato={contato} tamanho="sm" />
                </div>
            )}
            <div
                className={`crm-balao relative ${m.reacao ? "mb-3.5" : ""} ${minha ? "minha" : "deles"} max-w-[78%] text-sm lg:max-w-[65%] ${
                    m.sticker
                        ? ""
                        : `rounded-2xl px-3.5 py-2.5 ${
                              minha
                                  ? "bg-accent text-accent-foreground"
                                  : "bg-surface-secondary"
                          }`
                }`}
            >
                {m.midia && <Midia midia={m.midia} />}
                {m.sticker && <Figurinha id={m.sticker} />}
                {m.id && m.midia?.tipo === "audio" && (
                    <Transcricao midia={m.midia} semIa={semIa} />
                )}
                {m.body && (
                    <p
                        className={`wrap-anywhere whitespace-pre-wrap ${m.midia ? "mt-2" : ""}`}
                    >
                        {m.body}
                    </p>
                )}
                {m.editada_em && (
                    <div className={CAIXA}>
                        <span className="fraco text-xs">Mensagem original</span>
                        <p className="wrap-anywhere whitespace-pre-wrap">
                            {m.original || "(sem legenda)"}
                        </p>
                    </div>
                )}
                <span
                    className={`mt-1 flex items-center justify-end gap-1 text-[11px] ${minha ? "opacity-85" : "text-muted"}`}
                >
                    {m.editada_em && <span>editada</span>}
                    {formatarHora(m.sent_at)}
                    {minha && (
                        <span className="[&_.icone]:size-3.5">
                            <Icone nome={ICONE_ESTADO[m.estado]} />
                        </span>
                    )}
                </span>
                {m.reacao && (
                    <span
                        className={`absolute -bottom-3.5 rounded-full border-2 border-surface bg-surface-tertiary px-1.5 text-sm leading-6 ${minha ? "right-3" : "left-3"}`}
                        role="img"
                        aria-label={`${contato.name} reagiu com ${m.reacao}`}
                        title={`${contato.name} reagiu`}
                    >
                        {m.reacao}
                    </span>
                )}
                {m.estado === "erro" && (
                    <button
                        type="button"
                        className="cursor-pointer text-xs font-medium underline"
                        onClick={onReenviar}
                    >
                        Não enviada. Tentar de novo
                    </button>
                )}
            </div>
            {m.id && (
                <Dica texto="Apagar mensagem">
                    <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        className="self-center text-muted opacity-0 group-hover:opacity-100 hover:bg-danger-soft hover:text-danger-soft-foreground focus-visible:opacity-100 pointer-coarse:opacity-60"
                        aria-label="Apagar mensagem"
                        onPress={onApagar}
                    >
                        <Icone nome="lixeira" />
                    </Button>
                </Dica>
            )}
        </div>
    );
}
