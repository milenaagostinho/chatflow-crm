// Respostas rápidas: a lista que abre com "/" e a janela para editar as frases
import { useState } from "react";
import { Button, Input, Label, Modal, TextArea, TextField } from "@heroui/react";
import { chamarApi } from "../api.js";
import { confirmar } from "./Confirmacao.jsx";
import { Erro } from "./comum.jsx";

const semAcento = (texto) =>
    texto
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();

// Devolve null quando o texto não é um atalho sendo digitado
export function filtrarRespostas(respostas, texto) {
    if (!/^\/\S*$/.test(texto)) return null;
    const termo = semAcento(texto.slice(1));
    return respostas
        .filter((r) => r.shortcut.includes(termo))
        .sort(
            (a, b) =>
                b.shortcut.startsWith(termo) - a.shortcut.startsWith(termo) ||
                a.shortcut.localeCompare(b.shortcut),
        );
}

export const preencher = (resposta, contato) =>
    resposta.body.replaceAll("{nome}", contato.name.trim().split(/\s+/)[0]);

export function MenuRespostas({ lista, marcada, contato, onEscolher, onEditar }) {
    return (
        <div className="absolute inset-x-3 bottom-full z-10 mb-1 flex max-h-72 flex-col overflow-hidden rounded-2xl bg-overlay text-sm shadow-overlay">
            {lista.length === 0 && (
                <p className="px-4 pt-3 pb-1 text-muted">
                    Nenhuma resposta com esse atalho.
                </p>
            )}
            <ul
                id="respostas-rapidas"
                role="listbox"
                aria-label="Respostas rápidas"
                className="flex-1 overflow-y-auto p-1.5 scrollbar"
            >
                {lista.map((r, i) => (
                    <li
                        key={r.id}
                        id={`resposta-${r.id}`}
                        role="option"
                        aria-selected={i === marcada}
                        className={`flex cursor-pointer gap-3 rounded-xl px-3 py-2 ${i === marcada ? "bg-accent-soft" : "hover:bg-default"}`}
                        ref={(el) =>
                            i === marcada &&
                            el?.scrollIntoView({ block: "nearest" })
                        }
                        onMouseDown={(e) => {
                            e.preventDefault(); // o cursor continua no campo
                            onEscolher(r);
                        }}
                    >
                        <b className="min-w-24 font-medium text-accent-soft-foreground">
                            /{r.shortcut}
                        </b>
                        <span className="truncate">{preencher(r, contato)}</span>
                    </li>
                ))}
            </ul>
            <div className="border-t border-separator p-1.5">
                <Button size="sm" variant="ghost" onPress={onEditar}>
                    Editar respostas rápidas
                </Button>
            </div>
        </div>
    );
}

export function EditorRespostas({ respostas, onMudou, onFechar }) {
    const [editando, setEditando] = useState(null); // null = criando uma nova
    const [atalho, setAtalho] = useState("");
    const [texto, setTexto] = useState("");
    const [erro, setErro] = useState("");

    function abrir(resposta) {
        setEditando(resposta);
        setAtalho(resposta?.shortcut ?? "");
        setTexto(resposta?.body ?? "");
        setErro("");
    }

    async function salvar(evento) {
        evento.preventDefault();
        try {
            await chamarApi(
                editando ? `/api/respostas/${editando.id}` : "/api/respostas",
                {
                    method: editando ? "PUT" : "POST",
                    body: { shortcut: atalho, body: texto },
                },
            );
            abrir(null);
            onMudou();
        } catch (e) {
            setErro(e.message);
        }
    }

    async function apagar(resposta) {
        const titulo = `Apagar a resposta /${resposta.shortcut}?`;
        if (!(await confirmar({ titulo }))) return;
        try {
            await chamarApi(`/api/respostas/${resposta.id}`, {
                method: "DELETE",
            });
            if (editando?.id === resposta.id) abrir(null);
            onMudou();
        } catch (e) {
            setErro(e.message);
        }
    }

    return (
        <Modal.Backdrop isOpen onOpenChange={(abre) => !abre && onFechar()}>
            <Modal.Container scroll="inside">
                <Modal.Dialog className="sm:max-w-[640px]">
                    <Modal.CloseTrigger aria-label="Fechar" />
                    <Modal.Header>
                        <Modal.Heading>Respostas rápidas</Modal.Heading>
                    </Modal.Header>
                    <Modal.Body className="flex flex-col gap-5 p-1">
                        <ul className="text-sm">
                            {respostas.map((r) => (
                                <li
                                    key={r.id}
                                    className="flex items-center gap-2 border-b border-separator py-2.5"
                                >
                                    <div className="min-w-0 flex-1">
                                        <b className="font-medium text-accent-soft-foreground">
                                            /{r.shortcut}
                                        </b>
                                        <p className="wrap-anywhere text-muted">
                                            {r.body}
                                        </p>
                                    </div>
                                    <Button
                                        size="sm"
                                        variant="tertiary"
                                        aria-label={`Editar /${r.shortcut}`}
                                        onPress={() => abrir(r)}
                                    >
                                        Editar
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="danger-soft"
                                        aria-label={`Apagar /${r.shortcut}`}
                                        onPress={() => apagar(r)}
                                    >
                                        Apagar
                                    </Button>
                                </li>
                            ))}
                        </ul>
                        <form className="flex flex-col gap-4" onSubmit={salvar}>
                            <h3 className="font-semibold">
                                {editando
                                    ? `Editar /${editando.shortcut}`
                                    : "Nova resposta"}
                            </h3>
                            <TextField
                                variant="secondary"
                                isRequired
                                value={atalho}
                                onChange={setAtalho}
                            >
                                <Label>Atalho</Label>
                                <Input
                                    placeholder="Ex.: obrigado"
                                    maxLength={31}
                                />
                            </TextField>
                            <TextField
                                variant="secondary"
                                isRequired
                                value={texto}
                                onChange={setTexto}
                            >
                                <Label>
                                    Mensagem ({"{nome}"} vira o primeiro nome do
                                    cliente)
                                </Label>
                                <TextArea rows={3} maxLength={2000} />
                            </TextField>
                            <Erro mensagem={erro} />
                            <div className="flex justify-end gap-2">
                                {editando && (
                                    <Button
                                        variant="tertiary"
                                        onPress={() => abrir(null)}
                                    >
                                        Cancelar edição
                                    </Button>
                                )}
                                <Button type="submit">
                                    {editando ? "Salvar" : "Adicionar"}
                                </Button>
                            </div>
                        </form>
                    </Modal.Body>
                </Modal.Dialog>
            </Modal.Container>
        </Modal.Backdrop>
    );
}
