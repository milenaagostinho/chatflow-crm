import { useCallback, useEffect, useRef, useState } from "react";
import { chamarApi } from "../api.js";
import { conectarSocket } from "../socket.js";
import {
    formatarHora,
    formatarTelefone,
    normalizarTelefone,
} from "../telefone.js";

const CHAVE_PERFIL = "simulador:perfil";

export default function Simulador() {
    const [perfil, setPerfil] = useState(() =>
        JSON.parse(sessionStorage.getItem(CHAVE_PERFIL) || "null"),
    );

    function entrar(novoPerfil) {
        sessionStorage.setItem(CHAVE_PERFIL, JSON.stringify(novoPerfil));
        setPerfil(novoPerfil);
    }

    function sair() {
        sessionStorage.removeItem(CHAVE_PERFIL);
        setPerfil(null);
    }

    return (
        <div className="sim-fundo">
            {perfil ? (
                <Conversa perfil={perfil} onSair={sair} />
            ) : (
                <Entrada onEntrar={entrar} />
            )}
        </div>
    );
}

function Entrada({ onEntrar }) {
    const [nome, setNome] = useState("");
    const [telefone, setTelefone] = useState("");
    const [erro, setErro] = useState("");

    function enviar(evento) {
        evento.preventDefault();
        const numero = normalizarTelefone(telefone);
        if (!nome.trim()) return setErro("Digite seu nome.");
        if (!numero)
            return setErro(
                "Telefone inválido. Use DDD + número, ex: (11) 98888-7777.",
            );
        onEntrar({ nome: nome.trim(), telefone: numero });
    }

    return (
        <form className="sim-celular sim-entrada" onSubmit={enviar}>
            <div className="sim-logo">💬</div>
            <h1>Chatflow</h1>
            <p>Entre como um cliente para conversar com a empresa.</p>

            <label>
                Seu nome
                <input
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    maxLength={100}
                    autoFocus
                />
            </label>
            <label>
                Seu telefone
                <input
                    value={telefone}
                    onChange={(e) => setTelefone(e.target.value)}
                    placeholder="(11) 98888-7777"
                    inputMode="tel"
                />
            </label>

            {erro && <p className="sim-erro">{erro}</p>}
            <button type="submit">Começar conversa</button>
            <small>Dica: abra outra aba para simular outro cliente.</small>
        </form>
    );
}

function doServidor(m) {
    return {
        chave: m.external_id ?? `id-${m.id}`,
        id: m.id,
        externalId: m.external_id,
        direction: m.direction,
        body: m.body,
        sent_at: m.sent_at,
        estado: "entregue",
    };
}

function juntar(atuais, novas) {
    const porChave = new Map(atuais.map((m) => [m.chave, m]));
    for (const nova of novas)
        porChave.set(nova.chave, { ...porChave.get(nova.chave), ...nova });
    return [...porChave.values()].sort(
        (a, b) =>
            new Date(a.sent_at) - new Date(b.sent_at) ||
            (Number(a.id) || Infinity) - (Number(b.id) || Infinity),
    );
}

function Conversa({ perfil, onSair }) {
    const [mensagens, setMensagens] = useState([]);
    const [conectado, setConectado] = useState(false);
    const [texto, setTexto] = useState("");
    const fimDaLista = useRef(null);

    const carregar = useCallback(async () => {
        const { mensagens: lista } = await chamarApi(
            `/api/simulator/messages?phone=${perfil.telefone}`,
        );
        setMensagens((atuais) => juntar(atuais, lista.map(doServidor)));
    }, [perfil.telefone]);

    // Tempo real
    useEffect(() => {
        const socket = conectarSocket();

        socket.on("connect", () => {
            setConectado(true);
            socket.emit("simulador:entrar", perfil.telefone, () =>
                carregar().catch(() => {}),
            );
        });
        socket.on("disconnect", () => setConectado(false));
        socket.on("mensagem:nova", ({ mensagem }) => {
            setMensagens((atuais) => juntar(atuais, [doServidor(mensagem)]));
            socket.on('mensagem:removida', ({ mensagemId }) => {
            setMensagens((atuais) => atuais.filter((m) => m.id !== mensagemId));
    });
    socket.on('conversa:apagada', () => setMensagens([]));
        });

        return () => socket.close();
    }, [perfil.telefone, carregar]);

    useEffect(() => {
        fimDaLista.current?.scrollIntoView({ behavior: "smooth" });
    }, [mensagens.length]);

    async function postar(mensagem) {
        setMensagens((atuais) =>
            juntar(atuais, [{ ...mensagem, estado: "enviando" }]),
        );
        try {
            await chamarApi("/webhooks/whatsapp", {
                method: "POST",
                body: {
                    externalId: mensagem.externalId,
                    phone: perfil.telefone,
                    name: perfil.nome,
                    text: mensagem.body,
                    sentAt: mensagem.sent_at,
                },
            });
            setMensagens((atuais) =>
                atuais.map((m) =>
                    m.chave === mensagem.chave && m.estado === "enviando"
                        ? { ...m, estado: "enviada" }
                        : m,
                ),
            );
        } catch {
            setMensagens((atuais) =>
                atuais.map((m) =>
                    m.chave === mensagem.chave && m.estado !== "entregue"
                        ? { ...m, estado: "erro" }
                        : m,
                ),
            );
        }
    }

    function enviar(evento) {
        evento?.preventDefault();
        const corpo = texto.trim();
        if (!corpo) return;
        setTexto("");
        const externalId = crypto.randomUUID(); 
        postar({
            chave: externalId,
            externalId,
            direction: "in",
            body: corpo,
            sent_at: new Date().toISOString(),
        });
    }

    function aoDigitar(evento) {
        if (
            evento.key === "Enter" &&
            !evento.shiftKey &&
            !evento.nativeEvent.isComposing
        ) {
            evento.preventDefault();
            enviar();
        }
    }

    return (
        <div className="sim-celular">
            <header className="sim-topo">
                <div className="sim-avatar">E</div>
                <div className="sim-titulo">
                    <strong>DevMoon</strong>
                    <span>{conectado ? "online" : "reconectando..."}</span>
                </div>
                <button
                    type="button"
                    onClick={onSair}
                    title="Trocar de cliente"
                >
                    Sair
                </button>
            </header>

            <div className="sim-perfil">
                Você é <b>{perfil.nome}</b> ·{" "}
                {formatarTelefone(perfil.telefone)}
            </div>

            <main className="sim-mensagens">
                {mensagens.length === 0 && (
                    <p className="sim-vazio">Mande a primeira mensagem 👋</p>
                )}
                {mensagens.map((m) => (
                    <Balao
                        key={m.chave}
                        mensagem={m}
                        onReenviar={() => postar(m)}
                    />
                ))}
                <div ref={fimDaLista} />
            </main>

            <form className="sim-rodape" onSubmit={enviar}>
                <textarea
                    rows={1}
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    onKeyDown={aoDigitar}
                    placeholder="Digite sua mensagem..."
                    maxLength={4096}
                />
                <button
                    type="submit"
                    disabled={!texto.trim()}
                    aria-label="Enviar"
                >
                    ➤
                </button>
            </form>
        </div>
    );
}

const ICONES = { enviando: "🕓", enviada: "✓", entregue: "✓✓", erro: "⚠️" };

function Balao({ mensagem, onReenviar }) {
    const minha = mensagem.direction === "in";
    return (
        <div className={`sim-balao ${minha ? "minha" : "deles"}`}>
            <p>{mensagem.body}</p>
            <span className="sim-meta">
                {formatarHora(mensagem.sent_at)}
                {minha && (
                    <span className={`sim-estado ${mensagem.estado}`}>
                        {ICONES[mensagem.estado]}
                    </span>
                )}
            </span>
            {mensagem.estado === "erro" && (
                <button
                    type="button"
                    className="sim-reenviar"
                    onClick={onReenviar}
                >
                    Não enviada. Tentar de novo
                </button>
            )}
        </div>
    );
}
