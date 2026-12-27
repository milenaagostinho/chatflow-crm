// Respostas rápidas: a lista que abre com "/" e a janela para editar as frases
import { useState } from "react";
import { chamarApi } from "../api.js";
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
        <div className="respostas-menu">
            {lista.length === 0 && (
                <p>Nenhuma resposta com esse atalho.</p>
            )}
            <ul id="respostas-rapidas" role="listbox" aria-label="Respostas rápidas">
                {lista.map((r, i) => (
                    <li
                        key={r.id}
                        id={`resposta-${r.id}`}
                        role="option"
                        aria-selected={i === marcada}
                        ref={(el) =>
                            i === marcada &&
                            el?.scrollIntoView({ block: "nearest" })
                        }
                        onMouseDown={(e) => {
                            e.preventDefault(); // o cursor continua no campo
                            onEscolher(r);
                        }}
                    >
                        <b>/{r.shortcut}</b>
                        <span>{preencher(r, contato)}</span>
                    </li>
                ))}
            </ul>
            <button type="button" className="lead-link" onClick={onEditar}>
                Editar respostas rápidas
            </button>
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
        if (!window.confirm(`Apagar a resposta /${resposta.shortcut}?`)) return;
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
        <dialog
            className="novo-contato respostas-editor"
            ref={(d) => d && !d.open && d.showModal()}
            onClose={onFechar}
        >
            <header>
                <h3>Respostas rápidas</h3>
                <button type="button" className="botao" onClick={onFechar}>
                    Fechar
                </button>
            </header>
            <ul>
                {respostas.map((r) => (
                    <li key={r.id}>
                        <div>
                            <b>/{r.shortcut}</b>
                            <span>{r.body}</span>
                        </div>
                        <button
                            type="button"
                            className="botao"
                            onClick={() => abrir(r)}
                            aria-label={`Editar /${r.shortcut}`}
                        >
                            Editar
                        </button>
                        <button
                            type="button"
                            className="botao perigo"
                            onClick={() => apagar(r)}
                            aria-label={`Apagar /${r.shortcut}`}
                        >
                            Apagar
                        </button>
                    </li>
                ))}
            </ul>
            <form onSubmit={salvar}>
                <strong>
                    {editando ? `Editar /${editando.shortcut}` : "Nova resposta"}
                </strong>
                <label className="ficha-campo">
                    Atalho
                    <input
                        value={atalho}
                        onChange={(e) => setAtalho(e.target.value)}
                        placeholder="Ex.: obrigado"
                        maxLength={31}
                        required
                    />
                </label>
                <label className="ficha-campo">
                    Mensagem ({"{nome}"} vira o primeiro nome do cliente)
                    <textarea
                        value={texto}
                        onChange={(e) => setTexto(e.target.value)}
                        rows={3}
                        maxLength={2000}
                        required
                    />
                </label>
                <Erro mensagem={erro} />
                <footer className="ficha-acoes">
                    {editando && (
                        <button
                            type="button"
                            className="botao"
                            onClick={() => abrir(null)}
                        >
                            Cancelar edição
                        </button>
                    )}
                    <button type="submit" className="botao principal">
                        {editando ? "Salvar" : "Adicionar"}
                    </button>
                </footer>
            </form>
        </dialog>
    );
}
