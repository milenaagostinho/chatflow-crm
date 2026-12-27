import { useCallback, useEffect, useRef, useState } from "react";
import { chamarApi } from "../api.js";
import { conectarSocket } from "../socket.js";
import { formatarHora, formatarTelefone } from "../telefone.js";
import { Icone } from "../icones.jsx";
import Midia from "../Midia.jsx";
import {
    Avatar,
    STATUS,
    Temperatura,
    formatarQuando,
    rotuloDe,
    useDados,
} from "../crm/comum.jsx";
import Contatos from "../crm/Contatos.jsx";
import Ficha from "../crm/Ficha.jsx";
import Funil from "../crm/Funil.jsx";
import Painel from "../crm/Painel.jsx";
import Tarefas from "../crm/Tarefas.jsx";
import {
    EditorRespostas,
    MenuRespostas,
    filtrarRespostas,
    preencher,
} from "../crm/Respostas.jsx";
import "../crm.css";

const TELAS = [
    { valor: "conversas", rotulo: "Conversas" },
    { valor: "contatos", rotulo: "Contatos" },
    { valor: "funil", rotulo: "Funil" },
    { valor: "tarefas", rotulo: "Tarefas" },
    { valor: "painel", rotulo: "Painel" },
];

// A tela fica no endereço (/crm#funil): recarregar e voltar funcionam
function lerTela() {
    const nome = window.location.hash.slice(1);
    return TELAS.some((t) => t.valor === nome) ? nome : "conversas";
}

function ordenarContatos(lista) {
    return [...lista].sort(
        (a, b) =>
            new Date(b.last_message_at) - new Date(a.last_message_at) ||
            Number(b.id) - Number(a.id),
    );
}

function combinaComFiltro(contato, { busca, status }) {
    if (!contato.last_message_at) return false; // ainda sem conversa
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
        midia: m.midia,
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

export default function Crm() {
    const [buscaDigitada, setBuscaDigitada] = useState("");
    const [filtro, setFiltro] = useState({ busca: "", status: "" });
    const [contatos, setContatos] = useState([]);
    const [cursorContatos, setCursorContatos] = useState(null);
    const [conectado, setConectado] = useState(false);

    // Consulta de novo ao reconectar: a chave pode ter sido configurada
    const { dados: ia } = useDados("/api/ia", conectado);
    const semIa = ia?.disponivel === false;

    const [contatoAberto, setContatoAberto] = useState(null);
    const [mensagens, setMensagens] = useState([]);
    const [cursorMensagens, setCursorMensagens] = useState(null);

    const [tela, setTela] = useState(lerTela);
    const [ficha, setFicha] = useState(null); // contato aberto na gaveta
    const [fichaAoLado, setFichaAoLado] = useState(
        () => window.innerWidth >= 1400,
    );
    const [versao, setVersao] = useState(0); // muda para as telas recarregarem

    const telaRef = useRef(tela);
    const filtroRef = useRef(filtro);
    const abertoRef = useRef(null);
    telaRef.current = tela;
    filtroRef.current = filtro;
    abertoRef.current = contatoAberto?.id ?? null;

    useEffect(() => {
        const aoMudar = () => {
            setTela(lerTela());
            setFicha(null);
        };
        window.addEventListener("hashchange", aoMudar);
        return () => window.removeEventListener("hashchange", aoMudar);
    }, []);

    // Junta vários avisos seguidos em uma recarga só
    const esperaVersao = useRef(null);
    const avisarMudanca = useCallback(() => {
        esperaVersao.current ??= setTimeout(() => {
            esperaVersao.current = null;
            setVersao((v) => v + 1);
        }, 800);
    }, []);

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
        setFicha((atual) => (atual?.id === contato.id ? contato : atual));
        avisarMudanca();
    }, [avisarMudanca]);

    const fecharConversa = useCallback((id) => {
        setContatos((lista) => lista.filter((c) => c.id !== id));
        if (abertoRef.current === id) {
            abertoRef.current = null;
            setContatoAberto(null);
            setMensagens([]);
        }
    }, []);

    const removerContatoDaTela = useCallback(
        (id) => {
            fecharConversa(id);
            setFicha((atual) => (atual?.id === id ? null : atual));
            avisarMudanca();
        },
        [fecharConversa, avisarMudanca],
    );

    const conversaApagada = useCallback(
        (contato) => {
            fecharConversa(contato.id);
            aplicarContato(contato);
        },
        [fecharConversa, aplicarContato],
    );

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

    function conversarCom(contato) {
        setFicha(null);
        window.location.hash = "conversas";
        abrirContato(contato);
    }

    async function abrirFicha(id) {
        try {
            setFicha(await chamarApi(`/api/contacts/${id}`));
        } catch (erro) {
            window.alert(`Não foi possível abrir: ${erro.message}`);
        }
    }

    async function apagarContato({ id, name }) {
        if (
            !window.confirm(
                `Apagar o contato ${name}? As mensagens, notas e tarefas também serão apagadas.`,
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

    // Voltou para as conversas: o que chegou na conversa aberta foi lido agora
    useEffect(() => {
        if (tela === "conversas" && contatoAberto?.unread_count > 0)
            chamarApi(`/api/contacts/${contatoAberto.id}/read`, {
                method: "POST",
            })
                .then(aplicarContato)
                .catch(() => {});
    }, [tela]);

    const socketRef = useRef(null);
    const avisarDigitando = useCallback((telefone, digitando) => {
        // Sem conexão, o aviso é descartado: depois ele já não vale mais
        if (socketRef.current?.connected)
            socketRef.current.emit("crm:digitando", { telefone, digitando });
    }, []);

    // Ao reconectar, recarrega tudo para não perder o que chegou enquanto estava fora
    const recarregarRef = useRef(null);
    recarregarRef.current = () => {
        avisarMudanca();
        carregarContatos().catch(() => {});
        if (abertoRef.current)
            carregarMensagens(abertoRef.current).catch(() => {});
    };

    useEffect(() => {
        const socket = conectarSocket();
        socketRef.current = socket;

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
                if (
                    mensagem.direction === "in" &&
                    telaRef.current === "conversas"
                ) {
                    contatoAtual = { ...contato, unread_count: 0 };
                    chamarApi(`/api/contacts/${contato.id}/read`, {
                        method: "POST",
                    }).catch(() => {});
                }
            }
            aplicarContato(contatoAtual);
        });

        socket.on("mensagem:atualizada", ({ mensagem }) => {
            setMensagens((atuais) =>
                atuais.map((m) =>
                    m.id === mensagem.id ? doServidor(mensagem) : m,
                ),
            );
        });

        socket.on("contato:atualizado", aplicarContato);

        socket.on("contato:removido", ({ id }) => removerContatoDaTela(id));
        socket.on("conversa:apagada", conversaApagada);
        socket.on("ficha:atualizada", avisarMudanca);
        socket.on("mensagem:removida", ({ mensagemId, contato }) => {
            if (abertoRef.current === contato.id) {
                setMensagens((atuais) =>
                    atuais.filter((m) => m.id !== mensagemId),
                );
            }
            aplicarContato(contato);
        });

        return () => socket.close();
    }, [aplicarContato, removerContatoDaTela, conversaApagada, avisarMudanca]);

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
                `Apagar a conversa com ${name}? Todas as mensagens serão apagadas. O contato continua cadastrado.`,
            )
        )
            return;
        try {
            conversaApagada(
                await chamarApi(`/api/contacts/${id}/messages`, {
                    method: "DELETE",
                }),
            );
        } catch (erro) {
            window.alert(`Não foi possível apagar: ${erro.message}`);
        }
    }

    async function apagarUmaMensagem(mensagem) {
        if (!window.confirm("Apagar esta mensagem?")) return;
        try {
            const { contato } = await chamarApi(
                `/api/contacts/${contatoAberto.id}/messages/${mensagem.id}`,
                { method: "DELETE" },
            );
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
        <div className="crm com-menu">
            <nav className="crm-menu" aria-label="Seções do CRM">
                {TELAS.map((t) => (
                    <a
                        key={t.valor}
                        href={`#${t.valor}`}
                        aria-current={tela === t.valor ? "page" : undefined}
                    >
                        <Icone nome={t.valor} />
                        {t.rotulo}
                    </a>
                ))}
            </nav>

            {/* Só esconde: o texto que estava sendo digitado não se perde */}
            <div
                className={`crm-conversas ${contatoAberto && fichaAoLado ? "com-ficha" : ""}`}
                hidden={tela !== "conversas"}
            >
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
                            onDigitando={avisarDigitando}
                            onReenviar={reenviar}
                            semIa={semIa}
                            fichaAberta={fichaAoLado}
                            onFicha={() => setFichaAoLado((v) => !v)}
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

                {contatoAberto && fichaAoLado && (
                    <Ficha
                        contato={contatoAberto}
                        versao={versao}
                        onContato={aplicarContato}
                        onApagarContato={apagarContato}
                        onFechar={() => setFichaAoLado(false)}
                    />
                )}
            </div>

            {tela === "contatos" && (
                <Contatos
                    versao={versao}
                    onAbrirFicha={abrirFicha}
                    onAbrirConversa={conversarCom}
                />
            )}
            {tela === "funil" && (
                <Funil
                    versao={versao}
                    onContato={aplicarContato}
                    onAbrirFicha={abrirFicha}
                />
            )}
            {tela === "tarefas" && (
                <Tarefas versao={versao} onAbrirFicha={abrirFicha} />
            )}
            {tela === "painel" && <Painel versao={versao} />}

            {ficha && (
                <div
                    className="ficha-gaveta"
                    onClick={(e) =>
                        e.target === e.currentTarget && setFicha(null)
                    }
                >
                    <Ficha
                        contato={ficha}
                        versao={versao}
                        onContato={aplicarContato}
                        onAbrirConversa={conversarCom}
                        onApagarContato={apagarContato}
                        onFechar={() => setFicha(null)}
                    />
                </div>
            )}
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
                    <span className="crm-item-selos">
                        <span className={`crm-status ${contato.status}`}>
                            {rotuloDe(STATUS, contato.status)}
                        </span>
                        <Temperatura valor={contato.temperature} />
                    </span>
                </div>
            </button>
        </li>
    );
}

function Transcricao({ midia, semIa }) {
    const [erro, setErro] = useState("");

    // O resultado chega pelo tempo real ("mensagem:atualizada")
    async function tentarDeNovo(evento) {
        evento.stopPropagation(); // não seleciona o balão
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
            <div className="crm-transcricao">
                <span>Transcrição por IA</span>
                <p>{midia.transcricao}</p>
            </div>
        );
    if (semIa)
        return (
            <div className="crm-transcricao">
                Transcrição indisponível: IA não configurada.
            </div>
        );
    if (midia.statusTranscricao === "pendente")
        return <div className="crm-transcricao">Transcrevendo...</div>;
    return (
        <div className="crm-transcricao">
            Sem transcrição
            {(erro || midia.erroTranscricao) &&
                `: ${erro || midia.erroTranscricao}`}
            .{" "}
            <button type="button" onClick={tentarDeNovo}>
                Transcrever de novo
            </button>
        </div>
    );
}

function Conversa({
    contato,
    mensagens,
    temMaisAntigas,
    onCarregarAntigas,
    onResponder,
    onDigitando,
    onReenviar,
    semIa,
    fichaAberta,
    onFicha,
    onMudarStatus,
    onApagarConversa,
    onApagarMensagem,
}) {
    const [texto, setTexto] = useState("");
    const [selecionada, setSelecionada] = useState(null); // balão clicado (mostra "Apagar")
    const [analise, setAnalise] = useState(null); // resultado da IA
    const [analisando, setAnalisando] = useState(false);
    const [marcada, setMarcada] = useState(0); // resposta rápida em destaque
    const [menuFechado, setMenuFechado] = useState(false); // fechado com Esc
    const [editandoRespostas, setEditandoRespostas] = useState(false);
    const digitandoAtalho = texto.startsWith("/");
    const { dados: respostas, recarregar: recarregarRespostas } = useDados(
        "/api/respostas",
        digitandoAtalho, // ao digitar "/", busca o que a equipe mudou
    );
    const sugestoes = menuFechado
        ? null
        : filtrarRespostas(respostas ?? [], texto);
    const fimDaLista = useRef(null);
    const campoTexto = useRef(null);
    const ultima = mensagens.at(-1)?.chave;

    // Avisa o cliente enquanto o atendente digita: repete a cada 2 s e para após 4 s sem digitar
    const digitacao = useRef({ telefone: null, avisadoEm: 0, parada: null });

    const pararDigitacao = useCallback(() => {
        const d = digitacao.current;
        clearTimeout(d.parada);
        if (d.telefone) onDigitando(d.telefone, false);
        d.telefone = null;
        d.avisadoEm = 0;
    }, [onDigitando]);

    function registrarDigitacao(novo) {
        const d = digitacao.current;
        if (!novo.trim()) return pararDigitacao();
        clearTimeout(d.parada);
        d.parada = setTimeout(pararDigitacao, 4000);
        d.telefone = contato.phone;
        if (Date.now() - d.avisadoEm < 2000) return;
        d.avisadoEm = Date.now();
        onDigitando(contato.phone, true);
    }

    // Trocou ou fechou a conversa: para de avisar o cliente anterior
    useEffect(() => pararDigitacao, [contato.id, pararDigitacao]);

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
        pararDigitacao();
        onResponder(corpo);
    }

    function mudarTexto(novo) {
        setTexto(novo);
        setMarcada(0);
        setMenuFechado(false);
    }

    // A frase entra no campo: o atendente ainda pode ajustar antes de enviar
    function usarResposta(resposta) {
        mudarTexto(preencher(resposta, contato));
        campoTexto.current?.focus();
    }

    function aoDigitar(evento) {
        if (sugestoes && !evento.nativeEvent.isComposing) {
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
                    onClick={onFicha}
                    aria-pressed={fichaAberta}
                >
                    Ficha
                </button>
                <button
                    type="button"
                    className="crm-ia-botao"
                    onClick={analisarComIa}
                    disabled={analisando || semIa}
                    title={
                        semIa
                            ? "Configure a chave da IA no arquivo .env"
                            : undefined
                    }
                >
                    {semIa
                        ? "IA indisponível"
                        : analisando
                          ? "Analisando..."
                          : "✨ IA"}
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
                        {m.midia && <Midia midia={m.midia} />}
                        {m.midia?.tipo === "audio" && (
                            <Transcricao midia={m.midia} semIa={semIa} />
                        )}
                        {m.body && <p>{m.body}</p>}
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

            {editandoRespostas && (
                <EditorRespostas
                    respostas={respostas ?? []}
                    onMudou={recarregarRespostas}
                    onFechar={() => setEditandoRespostas(false)}
                />
            )}
            <form className="sim-rodape" onSubmit={enviar}>
                {sugestoes && (
                    <MenuRespostas
                        lista={sugestoes}
                        marcada={marcada}
                        contato={contato}
                        onEscolher={usarResposta}
                        onEditar={() => setEditandoRespostas(true)}
                    />
                )}
                <textarea
                    ref={campoTexto}
                    rows={1}
                    value={texto}
                    onChange={(e) => {
                        mudarTexto(e.target.value);
                        registrarDigitacao(e.target.value);
                    }}
                    aria-controls={sugestoes ? "respostas-rapidas" : undefined}
                    aria-activedescendant={
                        sugestoes?.[marcada]
                            ? `resposta-${sugestoes[marcada].id}`
                            : undefined
                    }
                    onKeyDown={aoDigitar}
                    placeholder={`Responder ${contato.name.split(" ")[0]}... ou / para respostas rápidas`}
                    maxLength={4096}
                />
                <button
                    type="submit"
                    disabled={!texto.trim() || Boolean(sugestoes)}
                    aria-label="Enviar"
                >
                    ➤
                </button>
            </form>
        </>
    );
}
