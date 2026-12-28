// Campo de resposta do atendente: texto, respostas rápidas, anexos e áudio
import { useCallback, useRef, useState } from "react";
import {
    Button,
    Dropdown,
    Label,
    Modal,
    TextArea,
    toast,
} from "@heroui/react";
import Midia, { formatarDuracao, formatarTamanho } from "../Midia.jsx";
import { criarAnexo, prepararArquivo, problemaNoArquivo } from "../arquivos.js";
import { Icone } from "../icones.jsx";
import { useDigitacao } from "../useDigitacao.js";
import { useGravacao } from "../useGravacao.js";
import {
    EditorRespostas,
    MenuRespostas,
    filtrarRespostas,
    preencher,
} from "./Respostas.jsx";
import { useDados } from "./comum.jsx";

// O que ficou por enviar em cada conversa, para não ir parar na conversa errada
const rascunhos = new Map();

const avisarErro = (mensagem) => mensagem && toast.danger(mensagem);

// Montado de novo a cada conversa (key)
export function Resposta({ contato, onResponder, onDigitando }) {
    const [texto, setTexto] = useState(rascunhos.get(contato.id) ?? "");
    const [marcada, setMarcada] = useState(0); // resposta rápida em destaque
    const [menuFechado, setMenuFechado] = useState(false); // fechado com Esc
    const [editandoRespostas, setEditandoRespostas] = useState(false);
    const [anexo, setAnexo] = useState(null); // esperando a confirmação
    const campoTexto = useRef(null);
    const fotos = useRef(null);
    const documentos = useRef(null);

    const { dados: respostas, recarregar: recarregarRespostas } = useDados(
        "/api/respostas",
        texto.startsWith("/"), // ao digitar "/", busca o que a equipe mudou
    );
    const sugestoes = menuFechado
        ? null
        : filtrarRespostas(respostas ?? [], texto);

    const { gravando, segundos, preparando, gravar, cancelar, concluir } =
        useGravacao({
            onPronto: ({ arquivo, duracao }) =>
                onResponder("", criarAnexo(arquivo, duracao)),
            onErro: avisarErro,
        });

    const { registrar: registrarDigitacao, parar: pararDigitacao } =
        useDigitacao(
            useCallback(
                (digitando) => onDigitando(contato.phone, digitando),
                [onDigitando, contato.phone],
            ),
        );

    function mudarTexto(novo) {
        setTexto(novo);
        rascunhos.set(contato.id, novo);
        setMarcada(0);
        setMenuFechado(false);
    }

    function enviar(evento) {
        evento?.preventDefault();
        const corpo = texto.trim();
        if (!corpo) return;
        mudarTexto("");
        pararDigitacao();
        onResponder(corpo);
    }

    // A frase entra no campo: o atendente ainda pode ajustar antes de enviar
    function usarResposta(resposta) {
        mudarTexto(preencher(resposta, contato));
        campoTexto.current?.focus();
    }

    function aoDigitar(evento) {
        if (evento.nativeEvent.isComposing) return;
        if (sugestoes) {
            const passo = { ArrowDown: 1, ArrowUp: -1 }[evento.key];
            if (passo && sugestoes.length) {
                evento.preventDefault();
                setMarcada(
                    (marcada + passo + sugestoes.length) % sugestoes.length,
                );
                return;
            }
            if (evento.key === "Escape") return setMenuFechado(true);
            if (
                (evento.key === "Enter" && !evento.shiftKey) ||
                (evento.key === "Tab" && sugestoes.length)
            ) {
                evento.preventDefault(); // um atalho errado não vai para o cliente
                if (sugestoes[marcada]) usarResposta(sugestoes[marcada]);
                return;
            }
        }
        if (evento.key === "Enter" && !evento.shiftKey) {
            evento.preventDefault();
            enviar();
        }
    }

    async function escolherArquivo(arquivo) {
        if (!arquivo) return;
        const problema = problemaNoArquivo(arquivo);
        if (problema) return avisarErro(problema);
        setAnexo(await prepararArquivo(arquivo));
    }

    function aoEscolher(evento) {
        escolherArquivo(evento.target.files[0]);
        evento.target.value = ""; // deixa escolher o mesmo arquivo outra vez
    }

    if (gravando)
        return (
            <div className="flex items-center gap-2 border-t border-separator p-3">
                <span className="ml-2 size-2.5 animate-pulse rounded-full bg-danger" />
                <span role="status" className="text-sm">
                    Gravando
                </span>
                <time className="mr-auto text-sm text-muted tabular-nums">
                    {formatarDuracao(segundos)}
                </time>
                <Button
                    isIconOnly
                    variant="ghost"
                    aria-label="Descartar áudio"
                    onPress={cancelar}
                >
                    <Icone nome="lixeira" />
                </Button>
                <Button isIconOnly aria-label="Enviar áudio" onPress={concluir}>
                    <Icone nome="enviar" />
                </Button>
            </div>
        );

    return (
        <form
            className="relative flex items-end gap-2 border-t border-separator p-3"
            onSubmit={enviar}
        >
            {editandoRespostas && (
                <EditorRespostas
                    respostas={respostas ?? []}
                    onMudou={recarregarRespostas}
                    onFechar={() => setEditandoRespostas(false)}
                />
            )}
            {anexo && (
                <Anexo
                    anexo={anexo}
                    contato={contato}
                    onEnviar={(legenda) => {
                        onResponder(legenda, anexo);
                        setAnexo(null);
                    }}
                    onCancelar={() => {
                        URL.revokeObjectURL(anexo.midia.url);
                        setAnexo(null);
                    }}
                />
            )}
            {sugestoes && (
                <MenuRespostas
                    lista={sugestoes}
                    marcada={marcada}
                    contato={contato}
                    onEscolher={usarResposta}
                    onEditar={() => setEditandoRespostas(true)}
                />
            )}
            <input
                ref={documentos}
                type="file"
                hidden
                onChange={aoEscolher}
                aria-label="Escolher documento"
            />
            <input
                ref={fotos}
                type="file"
                accept="image/*"
                hidden
                onChange={aoEscolher}
                aria-label="Escolher foto"
            />
            <Dropdown>
                <Button isIconOnly variant="ghost" aria-label="Anexar">
                    <Icone nome="mais" />
                </Button>
                <Dropdown.Popover placement="top start">
                    <Dropdown.Menu
                        aria-label="Anexar"
                        onAction={(tipo) =>
                            (tipo === "foto" ? fotos : documentos).current.click()
                        }
                    >
                        <Dropdown.Item id="documento" textValue="Documento">
                            <Icone nome="arquivo" />
                            <Label>Documento</Label>
                        </Dropdown.Item>
                        <Dropdown.Item id="foto" textValue="Foto">
                            <Icone nome="foto" />
                            <Label>Foto</Label>
                        </Dropdown.Item>
                    </Dropdown.Menu>
                </Dropdown.Popover>
            </Dropdown>
            <TextArea
                ref={campoTexto}
                variant="secondary"
                className="crm-resposta field-sizing-content max-h-36 min-h-10 flex-1 resize-none"
                rows={1}
                value={texto}
                onChange={(e) => {
                    mudarTexto(e.target.value);
                    registrarDigitacao(e.target.value);
                }}
                onPaste={(e) => {
                    const [arquivo] = e.clipboardData.files;
                    if (!arquivo) return;
                    e.preventDefault();
                    escolherArquivo(arquivo);
                }}
                aria-label={`Responder ${contato.name}`}
                aria-controls={sugestoes ? "respostas-rapidas" : undefined}
                aria-activedescendant={
                    sugestoes?.[marcada]
                        ? `resposta-${sugestoes[marcada].id}`
                        : undefined
                }
                onKeyDown={aoDigitar}
                placeholder="Escreva a resposta ou / para frases prontas"
                maxLength={4096}
            />
            {texto.trim() ? (
                <Button
                    key="enviar"
                    type="submit"
                    isIconOnly
                    aria-label="Enviar"
                    isDisabled={Boolean(sugestoes)}
                >
                    <Icone nome="enviar" />
                </Button>
            ) : (
                <Button
                    key="gravar"
                    isIconOnly
                    variant="ghost"
                    aria-label="Gravar áudio"
                    isDisabled={preparando}
                    onPress={gravar}
                >
                    <Icone nome="microfone" />
                </Button>
            )}
        </form>
    );
}

// Mostra o arquivo antes de mandar, com espaço para uma legenda
function Anexo({ anexo, contato, onEnviar, onCancelar }) {
    const { midia } = anexo;
    return (
        <Modal.Backdrop isOpen onOpenChange={(abre) => !abre && onCancelar()}>
            <Modal.Container scroll="inside">
                <Modal.Dialog className="sm:max-w-[440px]">
                    <Modal.CloseTrigger aria-label="Cancelar anexo" />
                    <Modal.Header>
                        <Modal.Heading>Enviar para {contato.name}</Modal.Heading>
                    </Modal.Header>
                    <form
                        className="flex min-h-0 flex-col"
                        onSubmit={(e) => {
                            e.preventDefault();
                            e.stopPropagation(); // não envia também o texto do campo de resposta
                            onEnviar(
                                new FormData(e.currentTarget)
                                    .get("legenda")
                                    .trim(),
                            );
                        }}
                    >
                        <Modal.Body className="flex flex-col gap-3 p-1">
                            {midia.tipo === "foto" ? (
                                <img
                                    src={midia.url}
                                    alt={midia.nome}
                                    className="max-h-72 w-full rounded-xl object-contain"
                                />
                            ) : midia.tipo === "audio" ? (
                                <Midia midia={midia} />
                            ) : (
                                <p className="flex items-center gap-3 rounded-xl bg-surface-secondary p-3">
                                    <Icone nome="arquivo" />
                                    <span className="min-w-0">
                                        <strong className="block truncate font-medium">
                                            {midia.nome}
                                        </strong>
                                        <small className="text-muted">
                                            {formatarTamanho(midia.tamanho)}
                                        </small>
                                    </span>
                                </p>
                            )}
                            <TextArea
                                name="legenda"
                                variant="secondary"
                                className="field-sizing-content max-h-32 w-full resize-none"
                                rows={1}
                                autoFocus
                                aria-label="Legenda"
                                placeholder="Adicione uma legenda"
                                maxLength={4096}
                                onKeyDown={(e) => {
                                    if (
                                        e.key === "Enter" &&
                                        !e.shiftKey &&
                                        !e.nativeEvent.isComposing
                                    ) {
                                        e.preventDefault();
                                        e.currentTarget.form.requestSubmit();
                                    }
                                }}
                            />
                        </Modal.Body>
                        <Modal.Footer>
                            <Button variant="tertiary" onPress={onCancelar}>
                                Cancelar
                            </Button>
                            <Button type="submit">Enviar arquivo</Button>
                        </Modal.Footer>
                    </form>
                </Modal.Dialog>
            </Modal.Container>
        </Modal.Backdrop>
    );
}
