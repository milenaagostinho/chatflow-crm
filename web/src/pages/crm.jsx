import { useCallback, useEffect, useRef, useState } from "react";
import { chamarApi } from "../api.js";
import { conectarSocket } from "../socket.js";
import { formatarHora, formatarTelefone } from "../telefone.js";

const STATUS = [
    { valor: "novo", rotulo: "Novo" },
    { valor: "em_atendimento", rotulo: "Em atendimento" },
    { valor: "fechado", rotulo: "Fechado" },
];
const ROTULO_STATUS = Object.fromEntries(
    STATUS.map((s) => [s.valor, s.rotulo]),
);

function ordenarContatos(lista) {
    return [...lista].sort(
        (a, b) =>
            new Date(b.last_message_at) - new Date(a.last_message_at) ||
            Number(b.id) - Number(a.id),
    );
}

function combinaComFiltro(contato, { busca, status }) {
    if (status && contato.status !== status) return false;
    if (!busca) return true;
    const termo = busca.toLowerCase();
    return (
        contato.name.toLowerCase().includes(termo) ||
        contato.phone.includes(termo)
    );
}

function atualizarLista(lista, contato, filtro) {
    const semEle = lista.filter((c) => c.id !== contato.id);
    return combinaComFiltro(contato, filtro)
        ? ordenarContatos([contato, ...semEle])
        : semEle;
}

function doServidor(m) {
    return {
        chave: `id-${m.id}`,
        id: m.id,
        direction: m.direction,
        body: m.body,
        sent_at: m.sent_at,
        estado: "salva",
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

function formatarQuando(data) {
    if (!data) return "";
    const d = new Date(data);
    return d.toDateString() === new Date().toDateString()
        ? formatarHora(d)
        : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

function Avatar({ contato, pequeno }) {
    const iniciais = contato.name
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0])
        .join("")
        .toUpperCase();
    const tom =
        ([...contato.phone].reduce((soma, c) => soma + c.charCodeAt(0), 0) *
            37) %
        360;
    return (
        <div
            className={`crm-avatar ${pequeno ? "pequeno" : ""}`}
            style={{ background: `hsl(${tom} 45% 58%)` }}
        >
            {iniciais}
        </div>
    );
}

export default function Crm() {
    const [buscaDigitada, setBuscaDigitada] = useState("");
    const [filtro, setFiltro] = useState({ busca: "", status: "" });
    const [contatos, setContatos] = useState([]);
    const [cursorContatos, setCursorContatos] = useState(null);
    const [conectado, setConectado] = useState(false);

    const [contatoAberto, setContatoAberto] = useState(null);
    const [mensagens, setMensagens] = useState([]);
    const [cursorMensagens, setCursorMensagens] = useState(null);

    const filtroRef = useRef(filtro);
    const abertoRef = useRef(null);
    filtroRef.current = filtro;
    abertoRef.current = contatoAberto?.id ?? null;

    useEffect(() => {
        const espera = setTimeout(
            () => setFiltro((f) => ({ ...f, busca: buscaDigitada.trim() })),
            300,
        );
        return () => clearTimeout(espera);
    }, [buscaDigitada]);

    const carregarContatos = useCallback(
        async (cursor = null) => {
            const params = new URLSearchParams({ limite: "30" });
            if (filtro.busca) params.set("busca", filtro.busca);
            if (filtro.status) params.set("status", filtro.status);
            if (cursor) params.set("cursor", cursor);

            const dados = await chamarApi(`/api/contacts?${params}`);
            setContatos((atuais) =>
                cursor
                    ? [
                          ...atuais,
                          ...dados.contatos.filter(
                              (c) => !atuais.some((a) => a.id === c.id),
                          ),
                      ]
                    : dados.contatos,
            );
            setCursorContatos(dados.proximoCursor);
        },
        [filtro],
    );

    useEffect(() => {
        carregarContatos().catch(console.error);
    }, [carregarContatos]);

    const carregarMensagens = useCallback(async (id, cursor = null) => {
        const params = new URLSearchParams({ limite: "50" });
        if (cursor) params.set("cursor", cursor);
        const dados = await chamarApi(`/api/contacts/${id}/messages?${params}`);
        if (abertoRef.current !== id) return; // a pessoa já abriu outra conversa
        setMensagens((atuais) =>
            juntar(atuais, dados.mensagens.map(doServidor)),
        );
        setCursorMensagens(dados.proximoCursor);
    }, []);

    const aplicarContato = useCallback((contato) => {
        setContatos((lista) =>
            atualizarLista(lista, contato, filtroRef.current),
        );
        if (abertoRef.current === contato.id) setContatoAberto(contato);
    }, []);

    const removerContatoDaTela = useCallback((id) => {
        setContatos((lista) => lista.filter((c) => c.id !== id));
        if (abertoRef.current === id) {
            abertoRef.current = null;
            setContatoAberto(null);
            setMensagens([]);
        }
    }, []);

    async function abrirContato(contato) {
        abertoRef.current = contato.id;
        setContatoAberto(contato);
        setMensagens([]);
        setCursorMensagens(null);
        carregarMensagens(contato.id).catch(console.error);
        if (contato.unread_count > 0) {
            chamarApi(`/api/contacts/${contato.id}/read`, { method: "POST" })
                .then(aplicarContato)
                .catch(() => {});
        }
    }

    // Ao reconectar, recarrega tudo para não perder o que chegou enquanto estava fora
    const recarregarRef = useRef(null);
    recarregarRef.current = () => {
        carregarContatos().catch(() => {});
        if (abertoRef.current)
            carregarMensagens(abertoRef.current).catch(() => {});
    };

    useEffect(() => {
        const socket = conectarSocket();

        socket.on("connect", () => {
            setConectado(true);
            socket.emit("crm:entrar", () => recarregarRef.current());
        });
        socket.on("disconnect", () => setConectado(false));

        socket.on("mensagem:nova", ({ mensagem, contato }) => {
            let contatoAtual = contato;
            if (abertoRef.current === contato.id) {
                setMensagens((atuais) =>
                    juntar(atuais, [doServidor(mensagem)]),
                );
                // A conversa está aberta: a mensagem do cliente já foi "lida"
                if (mensagem.direction === "in") {
                    contatoAtual = { ...contato, unread_count: 0 };
                    chamarApi(`/api/contacts/${contato.id}/read`, {
                        method: "POST",
                    }).catch(() => {});
                }
            }
            aplicarContato(contatoAtual);
        });

        socket.on("contato:atualizado", aplicarContato);

        socket.on("contato:removido", ({ id }) => removerContatoDaTela(id));
        socket.on("mensagem:removida", ({ mensagemId, contato }) => {
            if (abertoRef.current === contato.id) {
                setMensagens((atuais) =>
                    atuais.filter((m) => m.id !== mensagemId),
                );
            }
            aplicarContato(contato);
        });

        return () => socket.close();
    }, [aplicarContato, removerContatoDaTela]);

    async function responder(texto) {
        const id = contatoAberto.id;
        const temporaria = `tmp-${crypto.randomUUID()}`;
        setMensagens((atuais) =>
            juntar(atuais, [
                {
                    chave: temporaria,
                    direction: "out",
                    body: texto,
                    sent_at: new Date().toISOString(),
                    estado: "enviando",
                },
            ]),
        );
        try {
            const { mensagem, contato } = await chamarApi(
                `/api/contacts/${id}/messages`,
                { method: "POST", body: { text: texto } },
            );
            setMensagens((atuais) =>
                juntar(
                    atuais.filter((m) => m.chave !== temporaria),
                    [doServidor(mensagem)],
                ),
            );
            aplicarContato(contato);
        } catch {
            setMensagens((atuais) =>
                atuais.map((m) =>
                    m.chave === temporaria ? { ...m, estado: "erro" } : m,
                ),
            );
        }
    }

    function reenviar(mensagem) {
        setMensagens((atuais) =>
            atuais.filter((m) => m.chave !== mensagem.chave),
        );
        responder(mensagem.body);
    }

    async function apagarConversa() {
        const { id, name } = contatoAberto;
        if (
            !window.confirm(
                `Apagar a conversa com ${name}? Todas as mensagens serão apagadas.`,
            )
        )
            return;
        try {
            await chamarApi(`/api/contacts/${id}`, { method: "DELETE" });
            removerContatoDaTela(id);
        } catch (erro) {
            window.alert(`Não foi possível apagar: ${erro.message}`);
        }
    }

    async function apagarUmaMensagem(mensagem) {
        if (!window.confirm("Apagar esta mensagem?")) return;
        try {
            const { contato, contatoRemovido } = await chamarApi(
                `/api/contacts/${contatoAberto.id}/messages/${mensagem.id}`,
                { method: "DELETE" },
            );
            if (contatoRemovido) return removerContatoDaTela(contato.id); // era a última mensagem
            setMensagens((atuais) =>
                atuais.filter((m) => m.id !== mensagem.id),
            );
            aplicarContato(contato);
        } catch (erro) {
            window.alert(`Não foi possível apagar: ${erro.message}`);
        }
    }

    async function mudarStatus(status) {
        const contato = await chamarApi(`/api/contacts/${contatoAberto.id}`, {
            method: "PATCH",
            body: { status },
        });
        aplicarContato(contato);
    }

    return (
        <div className="crm">
            <aside className="crm-lateral">
                <header className="crm-marca">
                    <div className="sim-avatar">C</div>
                    <div className="sim-titulo">
                        <strong>ChatFlow CRM</strong>
                        <span>{conectado ? "online" : "reconectando..."}</span>
                    </div>
                </header>

                <div className="crm-busca">
                    <input
                        value={buscaDigitada}
                        onChange={(e) => setBuscaDigitada(e.target.value)}
                        placeholder="Buscar nome ou telefone..."
                    />
                </div>

                <nav className="crm-filtros">
                    {[{ valor: "", rotulo: "Todos" }, ...STATUS].map((s) => (
                        <button
                            key={s.valor}
                            type="button"
                            className={filtro.status === s.valor ? "ativo" : ""}
                            onClick={() =>
                                setFiltro((f) => ({ ...f, status: s.valor }))
                            }
                        >
                            {s.rotulo}
                        </button>
                    ))}
                </nav>

                <ul className="crm-contatos">
                    {contatos.length === 0 && (
                        <li className="crm-vazio">
                            Nenhuma conversa por aqui.
                        </li>
                    )}
                    {contatos.map((c) => (
                        <ItemContato
                            key={c.id}
                            contato={c}
                            ativo={c.id === contatoAberto?.id}
                            onAbrir={() => abrirContato(c)}
                        />
                    ))}
                    {cursorContatos && (
                        <li>
                            <button
                                type="button"
                                className="crm-mais"
                                onClick={() => carregarContatos(cursorContatos)}
                            >
                                Carregar mais
                            </button>
                        </li>
                    )}
                </ul>
            </aside>

            <section className="crm-conversa">
                {contatoAberto ? (
                    <Conversa
                        contato={contatoAberto}
                        mensagens={mensagens}
                        temMaisAntigas={Boolean(cursorMensagens)}
                        onCarregarAntigas={() =>
                            carregarMensagens(contatoAberto.id, cursorMensagens)
                        }
                        onResponder={responder}
                        onReenviar={reenviar}
                        onMudarStatus={mudarStatus}
                        onApagarConversa={apagarConversa}
                        onApagarMensagem={apagarUmaMensagem}
                    />
                ) : (
                    <div className="crm-nada">
                        <div className="sim-logo">💬</div>
                        <p>Escolha uma conversa para começar o atendimento.</p>
                    </div>
                )}
            </section>
        </div>
    );
}

function ItemContato({ contato, ativo, onAbrir }) {
    return (
        <li>
            <button
                type="button"
                className={`crm-item ${ativo ? "ativo" : ""}`}
                onClick={onAbrir}
            >
                <Avatar contato={contato} />
                <div className="crm-item-meio">
                    <div className="crm-item-linha">
                        <strong>{contato.name}</strong>
                        <time
                            className={
                                contato.unread_count > 0 ? "nao-lida" : ""
                            }
                        >
                            {formatarQuando(contato.last_message_at)}
                        </time>
                    </div>
                    <div className="crm-item-linha">
                        <span className="crm-previa">
                            {contato.last_message_preview}
                        </span>
                        {contato.unread_count > 0 && (
                            <span className="crm-badge">
                                {contato.unread_count}
                            </span>
                        )}
                    </div>
                    <span className={`crm-status ${contato.status}`}>
                        {ROTULO_STATUS[contato.status]}
                    </span>
                </div>
            </button>
        </li>
    );
}

function Conversa({
    contato,
    mensagens,
    temMaisAntigas,
    onCarregarAntigas,
    onResponder,
    onReenviar,
    onMudarStatus,
    onApagarConversa,
    onApagarMensagem,
}) {
    const [texto, setTexto] = useState("");
    const [selecionada, setSelecionada] = useState(null); // balão clicado (mostra "Apagar")
    const [analise, setAnalise] = useState(null); // resultado da IA
    const [analisando, setAnalisando] = useState(false);
    const fimDaLista = useRef(null);
    const campoTexto = useRef(null);
    const ultima = mensagens.at(-1)?.chave;

    // Trocou de conversa: limpa a seleção e a análise da IA
    useEffect(() => {
        setSelecionada(null);
        setAnalise(null);
    }, [contato.id]);

    async function analisarComIa() {
        setAnalisando(true);
        try {
            setAnalise(
                await chamarApi(`/api/contacts/${contato.id}/ia`, {
                    method: "POST",
                }),
            );
        } catch (erro) {
            setAnalise({ erro: erro.message });
        } finally {
            setAnalisando(false);
        }
    }

    // A sugestão vai para o campo de texto: o atendente revisa antes de enviar
    function usarSugestao() {
        setTexto(analise.sugestao);
        setAnalise(null);
        campoTexto.current?.focus();
    }

    // Rola para baixo só quando chega mensagem nova (não ao carregar as antigas)
    useEffect(() => {
        fimDaLista.current?.scrollIntoView({ behavior: "smooth" });
    }, [ultima]);

    function enviar(evento) {
        evento?.preventDefault();
        const corpo = texto.trim();
        if (!corpo) return;
        setTexto("");
        onResponder(corpo);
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
        <>
            <header className="crm-topo">
                <Avatar contato={contato} />
                <div className="crm-topo-nome">
                    <strong>{contato.name}</strong>
                    <span>{formatarTelefone(contato.phone)}</span>
                </div>
                <button
                    type="button"
                    className="crm-ia-botao"
                    onClick={analisarComIa}
                    disabled={analisando}
                >
                    {analisando ? "Analisando..." : "✨ IA"}
                </button>
                <div
                    className="crm-seletor-status"
                    role="group"
                    aria-label="Status do contato"
                >
                    {STATUS.map((s) => (
                        <button
                            key={s.valor}
                            type="button"
                            className={`${s.valor} ${contato.status === s.valor ? "ativo" : ""}`}
                            onClick={() =>
                                contato.status !== s.valor &&
                                onMudarStatus(s.valor)
                            }
                        >
                            {s.rotulo}
                        </button>
                    ))}
                </div>
                <button
                    type="button"
                    className="crm-apagar-conversa"
                    onClick={onApagarConversa}
                    title="Apagar conversa"
                >
                    🗑
                </button>
            </header>

            {analise && (
                <div className="crm-ia-painel">
                    {analise.erro ? (
                        <div className="crm-ia-topo">
                            <span>
                                Não foi possível analisar: {analise.erro}
                            </span>
                            <button
                                type="button"
                                className="crm-ia-fechar"
                                onClick={() => setAnalise(null)}
                                aria-label="Fechar"
                            >
                                ✕
                            </button>
                        </div>
                    ) : (
                        <>
                            <div className="crm-ia-topo">
                                <span
                                    className={`crm-ia-intencao ${analise.intencao}`}
                                >
                                    {analise.intencaoRotulo}
                                </span>
                                <span className="crm-ia-fonte">
                                    {analise.fonte === "ia"
                                        ? `✨ IA · ${analise.modelo}`
                                        : `Regras · ${analise.aviso}`}
                                </span>
                                <button
                                    type="button"
                                    className="crm-ia-fechar"
                                    onClick={() => setAnalise(null)}
                                    aria-label="Fechar"
                                >
                                    ✕
                                </button>
                            </div>
                            <p className="crm-ia-resumo">{analise.resumo}</p>
                            <div className="crm-ia-sugestao">
                                <p>{analise.sugestao}</p>
                                <button type="button" onClick={usarSugestao}>
                                    Usar sugestão
                                </button>
                            </div>
                        </>
                    )}
                </div>
            )}

            {/* Clicar no fundo da conversa tira a seleção */}
            <main
                className="crm-mensagens"
                onClick={(e) =>
                    e.target === e.currentTarget && setSelecionada(null)
                }
            >
                {temMaisAntigas && (
                    <button
                        type="button"
                        className="crm-mais"
                        onClick={onCarregarAntigas}
                    >
                        Carregar mensagens anteriores
                    </button>
                )}
                {mensagens.map((m) => (
                    <div
                        key={m.chave}
                        className={`crm-balao ${m.direction === "out" ? "minha" : "deles"} ${selecionada === m.chave ? "selecionada" : ""}`}
                        onClick={() =>
                            m.id &&
                            setSelecionada((atual) =>
                                atual === m.chave ? null : m.chave,
                            )
                        }
                    >
                        {m.direction === "in" && (
                            <Avatar contato={contato} pequeno />
                        )}
                        <p>{m.body}</p>
                        <span className="crm-meta">
                            {formatarHora(m.sent_at)}
                            {m.direction === "out" && (
                                <span className="crm-estado">
                                    {m.estado === "enviando"
                                        ? "🕓"
                                        : m.estado === "erro"
                                          ? "⚠️"
                                          : "✓✓"}
                                </span>
                            )}
                        </span>
                        {selecionada === m.chave && (
                            <button
                                type="button"
                                className="crm-apagar-msg"
                                onClick={(e) => {
                                    e.stopPropagation(); // não deixa o clique "desselecionar" o balão
                                    setSelecionada(null);
                                    onApagarMensagem(m);
                                }}
                            >
                                🗑 Apagar
                            </button>
                        )}
                        {m.estado === "erro" && (
                            <button
                                type="button"
                                className="sim-reenviar"
                                onClick={() => onReenviar(m)}
                            >
                                Não enviada. Tentar de novo
                            </button>
                        )}
                    </div>
                ))}
                <div ref={fimDaLista} />
            </main>

            <form className="sim-rodape" onSubmit={enviar}>
                <textarea
                    ref={campoTexto}
                    rows={1}
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    onKeyDown={aoDigitar}
                    placeholder={`Responder ${contato.name.split(" ")[0]}...`}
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
        </>
    );
}
