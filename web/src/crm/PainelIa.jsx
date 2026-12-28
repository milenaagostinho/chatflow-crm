// Painel da IA, logo acima do campo de resposta. A análise é feita ao abrir a conversa e quando o cliente escreve com ela aberta
import { useEffect, useState } from "react";
import { Button, Chip, Spinner, TextArea } from "@heroui/react";
import { chamarApi } from "../api.js";
import { Icone } from "../icones.jsx";

const COR_INTENCAO = {
    orcamento: "success",
    prazo: "warning",
    reclamacao: "danger",
};

export function PainelIa({ contato, analise, onAnalise, onEnviar, onFechar }) {
    const sugestao = analise?.sugestao ?? "";
    const [texto, setTexto] = useState(sugestao);
    const [base, setBase] = useState(sugestao); // sugestão que está no campo
    const [ocupado, setOcupado] = useState(""); // "gerar" ou "descartar"
    const [erro, setErro] = useState("");

    const editou = texto !== base;
    const pendente = ocupado === "gerar" || analise?.status === "pendente";
    const chegouOutra = !pendente && sugestao && sugestao !== base;

    function mostrar(nova) {
        setBase(nova);
        setTexto(nova);
    }

    // Sugestão nova entra sozinha, menos por cima do que o atendente já editou
    useEffect(() => {
        if (!pendente && !editou) mostrar(sugestao);
    }, [sugestao, pendente]);

    async function pedir(acao, caminho) {
        setErro("");
        setOcupado(acao);
        try {
            const nova = await chamarApi(
                `/api/contacts/${contato.id}/ia${caminho}`,
                { method: "POST" },
            );
            onAnalise(contato.id, nova);
            mostrar(nova?.sugestao ?? "");
            return true;
        } catch (e) {
            setErro(e.message);
            return false;
        } finally {
            setOcupado("");
        }
    }

    async function descartar() {
        if (await pedir("descartar", "/descartar")) onFechar();
    }

    function enviar() {
        const corpo = texto.trim();
        if (!corpo) return;
        onEnviar(corpo);
        onFechar();
    }

    function aoTeclar(evento) {
        if (
            evento.key === "Enter" &&
            !evento.shiftKey &&
            !evento.nativeEvent.isComposing
        ) {
            evento.preventDefault();
            enviar();
        }
    }

    const campoVisivel = editou || (!pendente && base);
    return (
        <section
            id="painel-ia"
            aria-label="Sugestão da IA"
            className="mx-3 mb-3 flex max-h-[55%] shrink-0 flex-col gap-2.5 overflow-y-auto rounded-2xl bg-surface-secondary p-3 text-sm scrollbar"
        >
            <div className="flex items-center gap-2">
                <span className="text-accent-soft-foreground">
                    <Icone nome="robo" />
                </span>
                <strong className="font-semibold">Sugestão da IA</strong>
                {analise?.intencaoRotulo && !pendente && (
                    <Chip
                        size="sm"
                        variant="soft"
                        color={COR_INTENCAO[analise.intencao] ?? "accent"}
                    >
                        {analise.intencaoRotulo}
                    </Chip>
                )}
                <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    className="ml-auto"
                    aria-label="Fechar sugestão da IA"
                    onPress={onFechar}
                >
                    <Icone nome="fechar" />
                </Button>
            </div>

            {analise?.resumo && !pendente && (
                <p className="text-muted">{analise.resumo}</p>
            )}
            {pendente && (
                <p className="flex items-center gap-2 py-1 text-muted" role="status">
                    <Spinner size="sm" />
                    Analisando a conversa...
                </p>
            )}
            {campoVisivel && (
                <TextArea
                    className="field-sizing-content max-h-40 min-h-10 w-full shrink-0 resize-none"
                    rows={1}
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    onKeyDown={aoTeclar}
                    aria-label="Resposta sugerida"
                    maxLength={4096}
                />
            )}
            {editou && chegouOutra && (
                <p className="text-muted">
                    A conversa mudou e há uma sugestão nova.{" "}
                    <button
                        type="button"
                        className="cursor-pointer text-accent-soft-foreground underline"
                        onClick={() => mostrar(sugestao)}
                    >
                        Trocar pela nova
                    </button>
                </p>
            )}
            {!campoVisivel && !pendente && (
                <p className="text-muted">
                    Nenhuma sugestão agora. Ela aparece quando o cliente
                    escrever, ou clique em "Gerar nova".
                </p>
            )}
            {erro && (
                <p className="text-danger-soft-foreground" role="alert">
                    Não foi possível concluir: {erro}
                </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
                {analise?.fonte && !pendente && (
                    <span className="min-w-32 flex-1 text-xs text-muted">
                        {analise.fonte === "ia"
                            ? `Feito com ${analise.modelo}`
                            : `Feito por palavras-chave. ${analise.aviso ?? ""}`}
                    </span>
                )}
                <div className="ml-auto flex flex-wrap gap-2">
                    {campoVisivel && (
                        <Button
                            size="sm"
                            variant="ghost"
                            isPending={ocupado === "descartar"}
                            isDisabled={pendente}
                            onPress={descartar}
                        >
                            Descartar
                        </Button>
                    )}
                    <Button
                        size="sm"
                        variant="tertiary"
                        isDisabled={pendente}
                        onPress={() => pedir("gerar", "")}
                    >
                        Gerar nova
                    </Button>
                    {campoVisivel && (
                        <Button
                            size="sm"
                            isDisabled={!texto.trim()}
                            onPress={enviar}
                        >
                            <Icone nome="enviar" />
                            Enviar sugestão
                        </Button>
                    )}
                </div>
            </div>
        </section>
    );
}
