import { useCallback, useEffect, useRef, useState } from "react";
import {
    Button,
    Drawer,
    Dropdown,
    Label,
    Tabs,
    Toast,
    Tooltip,
    toast,
} from "@heroui/react";
import { chamarApi, enviarArquivo } from "../api.js";
import { conectarSocket } from "../socket.js";
import { Icone } from "../icones.jsx";
import {
    Avatar,
    PERMISSOES,
    STATUS,
    StatusContato,
    Temperatura,
    Vazio,
    formatarQuando,
    rotuloDe,
    useDados,
} from "../crm/comum.jsx";
import Atendentes from "../crm/Atendentes.jsx";
import { Busca } from "../crm/Busca.jsx";
import { Confirmacao, confirmar } from "../crm/Confirmacao.jsx";
import Contatos from "../crm/Contatos.jsx";
import Conversa from "../crm/Conversa.jsx";
import Ficha from "../crm/Ficha.jsx";
import Funil from "../crm/Funil.jsx";
import { IconeMenu } from "../crm/IconeMenu.jsx";
import Login from "../crm/Login.jsx";
import { TrocarSenha } from "../crm/TrocarSenha.jsx";
import Painel from "../crm/Painel.jsx";
import { usePresenca } from "../crm/presenca.js";
import { Sininho } from "../crm/Sininho.jsx";
import Tarefas from "../crm/Tarefas.jsx";
import { useTelaLarga, useTema } from "../crm/tema.js";
import "../crm.css";

const TELAS = [
    { valor: "conversas", rotulo: "Conversas" },
    { valor: "contatos", rotulo: "Contatos" },
    { valor: "funil", rotulo: "Funil" },
    { valor: "tarefas", rotulo: "Tarefas" },
    { valor: "painel", rotulo: "Painel" },
    { valor: "atendentes", rotulo: "Atendentes", soAdmin: true },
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
        sticker: m.sticker,
        sent_at: m.sent_at,
        editada_em: m.edited_at,
        original: m.original_body,
        reacao: m.reaction,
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

// Decide entre o login e o CRM
export default function Crm() {
    const [sessao, setSessao] = useState(null);
    const [falhou, setFalhou] = useState(false);
    const [tema, trocarTema] = useTema();

    const carregar = useCallback(() => {
        setFalhou(false);
        chamarApi("/api/sessao")
            .then(setSessao)
            .catch(() => setFalhou(true));
    }, []);

    useEffect(() => {
        carregar();
        window.addEventListener("sessao:encerrada", carregar);
        return () => window.removeEventListener("sessao:encerrada", carregar);
    }, [carregar]);

    const mudarUsuario = useCallback(
        (usuario) => setSessao((s) => ({ ...s, usuario })),
        [],
    );

    if (sessao?.usuario)
        return (
            <Central
                key={sessao.usuario.id}
                usuario={sessao.usuario}
                onUsuario={mudarUsuario}
                tema={tema}
                trocarTema={trocarTema}
            />
        );
    if (sessao)
        return (
            <Login
                primeiroAcesso={sessao.primeiroAcesso}
                onEntrar={mudarUsuario}
            />
        );
    return (
        <div className="crm grid min-h-dvh place-items-center bg-background text-foreground">
            {falhou && (
                <div className="flex flex-col items-center gap-4 text-center text-muted">
                    <p>Sem conexão com o servidor.</p>
                    <Button onPress={carregar}>Tentar de novo</Button>
                </div>
            )}
        </div>
    );
}

function Central({ usuario, onUsuario, tema, trocarTema }) {
    const admin = usuario.role === "admin";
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
    const [analise, setAnalise] = useState(null); // da IA, para a conversa aberta
    const [analiseNova, setAnaliseNova] = useState(null); // último aviso, de qualquer conversa

    const [tela, setTela] = useState(lerTela);
    const [ficha, setFicha] = useState(null); // contato aberto na gaveta
    const [fichaAoLado, setFichaAoLado] = useState(
        () => window.innerWidth >= 1400,
    );
    const cabeAoLado = useTelaLarga("(min-width: 1280px)"); // senão, a ficha abre na gaveta
    const [trocandoSenha, setTrocandoSenha] = useState(false);
    const [versao, setVersao] = useState(0); // muda para as telas recarregarem

    const { dados: equipeLida, recarregar: recarregarEquipe } = useDados(
        "/api/atendentes",
        usuario.role,
    );
    const equipe = equipeLida ?? [];
    const { dados: avisos, recarregar: recarregarAvisos } = useDados(
        "/api/notificacoes",
        conectado,
    );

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

    const receberAnalise = useCallback((id, nova) => {
        if (abertoRef.current !== id) return;
        // A resposta da API pode chegar depois de um aviso mais novo
        setAnalise((atual) =>
            nova && atual?.atualizadaEm > nova.atualizadaEm ? atual : nova,
        );
    }, []);

    // Pedir a análise custa tokens: só com a conversa na tela, e o servidor só refaz se algo mudou
    const esperaAnalise = useRef(null);
    const carregarAnalise = useCallback(() => {
        clearTimeout(esperaAnalise.current);
        const id = abertoRef.current;
        if (!id || telaRef.current !== "conversas" || document.hidden) return;
        chamarApi(`/api/contacts/${id}/ia`)
            .then((nova) => receberAnalise(id, nova))
            .catch(() => {
                // Sem IA ou sem conexão: não fica "analisando" para sempre
                if (abertoRef.current === id)
                    setAnalise((atual) => atual && { ...atual, status: "pronta" });
            });
    }, [receberAnalise]);

    // O cliente escreveu: espera ele terminar, para várias mensagens virarem uma análise só
    const analisarEmBreve = useCallback(() => {
        setAnalise((atual) => ({ ...atual, status: "pendente" }));
        clearTimeout(esperaAnalise.current);
        esperaAnalise.current = setTimeout(carregarAnalise, 1500);
    }, [carregarAnalise]);

    // Voltou para a aba do navegador ou para a tela de conversas
    useEffect(() => {
        carregarAnalise();
        document.addEventListener("visibilitychange", carregarAnalise);
        return () => {
            document.removeEventListener("visibilitychange", carregarAnalise);
            clearTimeout(esperaAnalise.current);
        };
    }, [tela, carregarAnalise]);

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

    // Sem contato, marca todos os avisos
    function marcarAvisosLidos(contatoId) {
        chamarApi("/api/notificacoes/lidas", {
            method: "POST",
            body: { contatoId },
        })
            .then(recarregarAvisos)
            .catch(() => {});
    }

    async function abrirContato(contato) {
        abertoRef.current = contato.id;
        setContatoAberto(contato);
        setMensagens([]);
        setCursorMensagens(null);
        setAnalise(null);
        carregarMensagens(contato.id).catch(console.error);
        // Vindo de outra tela, quem carrega é o efeito que acompanha a tela
        carregarAnalise();
        if (avisos?.naoLidas) marcarAvisosLidos(contato.id);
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

    async function abrirAviso({ contact_id }) {
        try {
            conversarCom(await chamarApi(`/api/contacts/${contact_id}`));
        } catch (erro) {
            toast.danger(`Não foi possível abrir: ${erro.message}`);
        }
    }

    async function repassar({ id, name }, atendenteId) {
        try {
            const contato = await chamarApi(`/api/contacts/${id}/responsavel`, {
                method: "PUT",
                body: { atendenteId },
            });
            aplicarContato(contato);
            if (atendenteId && atendenteId !== usuario.id)
                toast.success(`${contato.owner} recebeu a conversa com ${name}`);
        } catch (erro) {
            toast.danger(`Não foi possível repassar: ${erro.message}`);
        }
    }

    async function sair() {
        if (!(await confirmar({ titulo: "Sair do CRM?", botao: "Sair" }))) return;
        try {
            await chamarApi("/api/sair", { method: "POST" });
            window.location.reload(); // limpa tudo o que estava na memória
        } catch (erro) {
            toast.danger(`Não foi possível sair: ${erro.message}`);
        }
    }

    async function abrirFicha(id) {
        try {
            setFicha(await chamarApi(`/api/contacts/${id}`));
        } catch (erro) {
            toast.danger(`Não foi possível abrir: ${erro.message}`);
        }
    }

    async function apagarContato({ id, name }) {
        if (
            !(await confirmar({
                titulo: `Apagar o contato ${name}?`,
                texto: "As mensagens, notas e tarefas também serão apagadas.",
            }))
        )
            return;
        try {
            await chamarApi(`/api/contacts/${id}`, { method: "DELETE" });
            removerContatoDaTela(id);
        } catch (erro) {
            toast.danger(`Não foi possível apagar: ${erro.message}`);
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

    const { online, digitando, ouvirClientes, receberOnline } = usePresenca();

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
        if (abertoRef.current) {
            carregarMensagens(abertoRef.current).catch(() => {});
            carregarAnalise();
        }
    };

    const avisoRef = useRef(null);
    avisoRef.current = (aviso) => {
        recarregarAvisos();
        toast(`${aviso.from_name} repassou uma conversa para você`, {
            description: aviso.contact_name,
            actionProps: {
                children: "Abrir",
                onPress: () => {
                    toast.clear();
                    abrirAviso(aviso);
                },
            },
        });
    };

    // Alguém entrou, saiu ou mudou de permissão: os responsáveis podem ter mudado
    const equipeRef = useRef(null);
    equipeRef.current = () => {
        recarregarEquipe();
        recarregarRef.current();
        if (abertoRef.current)
            chamarApi(`/api/contacts/${abertoRef.current}`)
                .then(aplicarContato)
                .catch(() => {});
    };

    useEffect(() => {
        const socket = conectarSocket();
        socketRef.current = socket;

        socket.on("connect", () => {
            setConectado(true);
            socket.emit("crm:entrar", ({ ok, semSessao, clientesOnline }) => {
                if (ok) {
                    receberOnline(clientesOnline);
                    recarregarRef.current();
                } else if (semSessao)
                    window.dispatchEvent(new Event("sessao:encerrada"));
            });
        });
        socket.on("disconnect", () => setConectado(false));
        ouvirClientes(socket);

        socket.on("mensagem:nova", ({ mensagem, contato }) => {
            let contatoAtual = contato;
            if (abertoRef.current === contato.id) {
                setMensagens((atuais) =>
                    juntar(atuais, [doServidor(mensagem)]),
                );
                if (mensagem.direction === "in") analisarEmBreve();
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

        socket.on("mensagem:atualizada", ({ mensagem, contato }) => {
            setMensagens((atuais) =>
                atuais.map((m) =>
                    m.id === mensagem.id ? doServidor(mensagem) : m,
                ),
            );
            if (contato) aplicarContato(contato);
            // O áudio do cliente foi transcrito ou o texto foi editado
            if (
                mensagem.contact_id === abertoRef.current &&
                mensagem.direction === "in"
            )
                carregarAnalise();
        });

        socket.on("analise:atualizada", (aviso) => {
            receberAnalise(aviso.contatoId, aviso.analise);
            setAnaliseNova(aviso);
        });

        socket.on("contato:atualizado", aplicarContato);
        socket.on("notificacao:nova", (aviso) => avisoRef.current(aviso));
        socket.on("equipe:atualizada", () => equipeRef.current());
        socket.on("usuario:atualizado", onUsuario);
        socket.on("sessao:encerrada", () =>
            window.dispatchEvent(new Event("sessao:encerrada")),
        );

        socket.on("contato:removido", ({ id }) => removerContatoDaTela(id));
        socket.on("conversa:apagada", conversaApagada);
        socket.on("ficha:atualizada", avisarMudanca);
        socket.on("mensagem:removida", ({ mensagemId, contato }) => {
            if (abertoRef.current === contato.id) {
                setMensagens((atuais) =>
                    atuais.filter((m) => m.id !== mensagemId),
                );
                carregarAnalise();
            }
            aplicarContato(contato);
        });

        return () => socket.close();
    }, [
        aplicarContato,
        removerContatoDaTela,
        conversaApagada,
        avisarMudanca,
        receberAnalise,
        carregarAnalise,
        analisarEmBreve,
        onUsuario,
        ouvirClientes,
        receberOnline,
    ]);

    // "anexo" = { arquivo, midia }. Ao tentar de novo, "mediaId" evita mandar o arquivo outra vez
    async function responder(texto, anexo) {
        const id = contatoAberto.id;
        const chave = `tmp-${crypto.randomUUID()}`;
        const naTela = (mudar) => {
            if (abertoRef.current === id) setMensagens(mudar); // a pessoa pode ter trocado de conversa
        };
        const alterar = (campos) =>
            naTela((atuais) =>
                atuais.map((m) => (m.chave === chave ? { ...m, ...campos } : m)),
            );

        naTela((atuais) =>
            juntar(atuais, [
                {
                    chave,
                    direction: "out",
                    body: texto,
                    sent_at: new Date().toISOString(),
                    estado: "enviando",
                    ...anexo,
                },
            ]),
        );
        try {
            let mediaId = anexo?.mediaId;
            if (anexo && !mediaId) {
                ({ id: mediaId } = await enviarArquivo(
                    anexo.arquivo,
                    anexo.midia.duracao,
                    "/api/midias",
                ));
                alterar({ mediaId });
            }
            const { mensagem, contato } = await chamarApi(
                `/api/contacts/${id}/messages`,
                { method: "POST", body: { text: texto, mediaId } },
            );
            naTela((atuais) => {
                const semTemporaria = atuais.filter((m) => m.chave !== chave);
                // Se já chegou pelo tempo real, pode estar mais nova que esta resposta
                return semTemporaria.some((m) => m.id === mensagem.id)
                    ? semTemporaria
                    : juntar(semTemporaria, [doServidor(mensagem)]);
            });
            if (anexo) URL.revokeObjectURL(anexo.midia.url);
            aplicarContato(contato);
        } catch {
            alterar({ estado: "erro" });
        }
    }

    function reenviar({ chave, body, arquivo, midia, mediaId }) {
        setMensagens((atuais) => atuais.filter((m) => m.chave !== chave));
        responder(body, arquivo && { arquivo, midia, mediaId });
    }

    async function apagarConversa() {
        const { id, name } = contatoAberto;
        if (
            !(await confirmar({
                titulo: `Apagar a conversa com ${name}?`,
                texto: "Todas as mensagens serão apagadas. O contato continua cadastrado.",
            }))
        )
            return;
        try {
            conversaApagada(
                await chamarApi(`/api/contacts/${id}/messages`, {
                    method: "DELETE",
                }),
            );
        } catch (erro) {
            toast.danger(`Não foi possível apagar: ${erro.message}`);
        }
    }

    async function apagarUmaMensagem(mensagem) {
        const texto = "Ela também some da conversa do cliente.";
        if (!(await confirmar({ titulo: "Apagar esta mensagem?", texto }))) return;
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
            toast.danger(`Não foi possível apagar: ${erro.message}`);
        }
    }

    async function mudarStatus(status) {
        try {
            aplicarContato(
                await chamarApi(`/api/contacts/${contatoAberto.id}`, {
                    method: "PATCH",
                    body: { status },
                }),
            );
        } catch (erro) {
            toast.danger(`Não foi possível mudar o status: ${erro.message}`);
        }
    }

    // No celular, volta da conversa para a lista
    function voltarParaLista() {
        abertoRef.current = null;
        setContatoAberto(null);
        setMensagens([]);
    }

    function abrirFichaDaConversa() {
        if (cabeAoLado) setFichaAoLado(true);
        else setFicha(contatoAberto);
    }

    const comFichaAoLado = contatoAberto && fichaAoLado && cabeAoLado;
    const cartao = "rounded-3xl bg-surface shadow-surface";

    return (
        <div className="crm flex h-dvh flex-col-reverse overflow-hidden bg-background text-foreground md:flex-row">
            <Menu
                tela={tela}
                usuario={usuario}
                tema={tema}
                onTrocarTema={trocarTema}
                onTrocarSenha={() => setTrocandoSenha(true)}
                onSair={sair}
            />

            {/* Só esconde: o texto que estava sendo digitado não se perde */}
            <div
                className={`min-h-0 min-w-0 flex-1 gap-3 p-2 md:p-3 ${tela === "conversas" ? "flex" : "hidden"}`}
            >
                <aside
                    className={`${cartao} min-h-0 w-full flex-col overflow-hidden md:flex md:w-80 md:shrink-0 ${contatoAberto ? "hidden" : "flex"}`}
                >
                    <header className="flex flex-col gap-3 p-4 pb-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                                <h1 className="text-xl font-semibold tracking-tight">
                                    Conversas
                                </h1>
                                <Sininho
                                    avisos={avisos?.notificacoes ?? []}
                                    naoLidas={avisos?.naoLidas ?? 0}
                                    onAbrir={abrirAviso}
                                    onMarcarTodas={() => marcarAvisosLidos()}
                                />
                            </div>
                            <span className="flex items-center gap-1.5 text-xs text-muted">
                                <span
                                    className={`size-2 rounded-full ${conectado ? "bg-success" : "bg-warning"}`}
                                />
                                {conectado ? "online" : "reconectando..."}
                            </span>
                        </div>
                        <Busca
                            rotulo="Buscar conversa"
                            className="w-full"
                            variante="secondary"
                            placeholder="Buscar nome ou telefone..."
                            valor={buscaDigitada}
                            onMudar={setBuscaDigitada}
                        />
                        <Tabs
                            selectedKey={filtro.status || "todos"}
                            onSelectionChange={(chave) =>
                                setFiltro((f) => ({
                                    ...f,
                                    status: chave === "todos" ? "" : chave,
                                }))
                            }
                        >
                            <Tabs.ListContainer>
                                <Tabs.List
                                    aria-label="Filtrar por status"
                                    className="*:h-8 *:px-1.5 *:text-xs"
                                >
                                    {[
                                        { valor: "todos", rotulo: "Todos" },
                                        ...STATUS,
                                    ].map((s) => (
                                        <Tabs.Tab key={s.valor} id={s.valor}>
                                            {s.valor === "em_atendimento"
                                                ? "Atendendo"
                                                : s.rotulo}
                                            <Tabs.Indicator />
                                        </Tabs.Tab>
                                    ))}
                                </Tabs.List>
                            </Tabs.ListContainer>
                        </Tabs>
                    </header>

                    <ul className="flex-1 overflow-y-auto px-2 pb-2 scrollbar">
                        {contatos.length === 0 && (
                            <li>
                                <Vazio>Nenhuma conversa por aqui.</Vazio>
                            </li>
                        )}
                        {contatos.map((c) => (
                            <ItemContato
                                key={c.id}
                                contato={c}
                                ativo={c.id === contatoAberto?.id}
                                online={online.has(c.phone)}
                                digitando={digitando.has(c.phone)}
                                onAbrir={() => abrirContato(c)}
                            />
                        ))}
                        {cursorContatos && (
                            <li className="p-2 text-center">
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onPress={() => carregarContatos(cursorContatos)}
                                >
                                    Carregar mais
                                </Button>
                            </li>
                        )}
                    </ul>
                </aside>

                <section
                    className={`${cartao} min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:flex ${contatoAberto ? "flex" : "hidden"}`}
                >
                    {contatoAberto ? (
                        <Conversa
                            contato={contatoAberto}
                            online={online.has(contatoAberto.phone)}
                            digitando={digitando.has(contatoAberto.phone)}
                            mensagens={mensagens}
                            temMaisAntigas={Boolean(cursorMensagens)}
                            onCarregarAntigas={() =>
                                carregarMensagens(contatoAberto.id, cursorMensagens)
                            }
                            onResponder={responder}
                            onDigitando={avisarDigitando}
                            onReenviar={reenviar}
                            semIa={semIa}
                            analise={analise}
                            onAnalise={receberAnalise}
                            fichaAberta={Boolean(comFichaAoLado)}
                            onAbrirFicha={abrirFichaDaConversa}
                            onFicha={() =>
                                comFichaAoLado
                                    ? setFichaAoLado(false)
                                    : abrirFichaDaConversa()
                            }
                            equipe={equipe}
                            usuario={usuario}
                            onRepassar={repassar}
                            onMudarStatus={mudarStatus}
                            onVoltar={voltarParaLista}
                            onApagarConversa={apagarConversa}
                            onApagarMensagem={apagarUmaMensagem}
                        />
                    ) : (
                        <div className="m-auto flex flex-col items-center gap-4 p-6 text-center text-balance text-muted">
                            <span className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent-soft-foreground [&_.icone]:size-7">
                                <Icone nome="conversas" />
                            </span>
                            <p>Escolha uma conversa para começar o atendimento.</p>
                        </div>
                    )}
                </section>

                {comFichaAoLado && (
                    <aside
                        className={`${cartao} w-80 shrink-0 overflow-hidden`}
                        aria-label="Ficha do lead"
                    >
                        <Ficha
                            contato={contatoAberto}
                            versao={versao}
                            equipe={equipe}
                            admin={admin}
                            classificaLeads={Boolean(ia?.classificaLeads)}
                            onRepassar={repassar}
                            onContato={aplicarContato}
                            onApagarContato={apagarContato}
                            onFechar={() => setFichaAoLado(false)}
                        />
                    </aside>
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
                    online={online}
                    analiseNova={analiseNova}
                    onContato={aplicarContato}
                    onAbrirFicha={abrirFicha}
                    onAbrirConversa={conversarCom}
                />
            )}
            {tela === "tarefas" && (
                <Tarefas versao={versao} onAbrirFicha={abrirFicha} />
            )}
            {tela === "painel" && <Painel versao={versao} usuario={usuario} />}
            {tela === "atendentes" &&
                (admin ? (
                    <Atendentes usuario={usuario} versao={equipeLida} />
                ) : (
                    <div className="flex-1">
                        <Vazio>Só administradores gerenciam a equipe.</Vazio>
                    </div>
                ))}

            <Drawer.Backdrop
                isOpen={Boolean(ficha)}
                onOpenChange={(abre) => !abre && setFicha(null)}
            >
                <Drawer.Content placement="right">
                    <Drawer.Dialog
                        aria-label="Ficha do lead"
                        className="ficha-gaveta w-full p-0 sm:max-w-[420px]"
                    >
                        {ficha && (
                            <Ficha
                                contato={ficha}
                                versao={versao}
                                equipe={equipe}
                                admin={admin}
                                classificaLeads={Boolean(ia?.classificaLeads)}
                                onRepassar={repassar}
                                onContato={aplicarContato}
                                onAbrirConversa={
                                    tela === "conversas" ? undefined : conversarCom
                                }
                                onApagarContato={apagarContato}
                                onFechar={() => setFicha(null)}
                            />
                        )}
                    </Drawer.Dialog>
                </Drawer.Content>
            </Drawer.Backdrop>
            {trocandoSenha && (
                <TrocarSenha onFechar={() => setTrocandoSenha(false)} />
            )}
            <Confirmacao />
            <Toast.Provider placement="bottom end" />
        </div>
    );
}

function Menu({ tela, usuario, tema, onTrocarTema, onTrocarSenha, onSair }) {
    const admin = usuario.role === "admin";
    const rotuloTema =
        tema === "dark" ? "Mudar para o modo claro" : "Mudar para o modo escuro";
    return (
        <nav
            className="flex shrink-0 items-center gap-1 border-t border-separator bg-surface px-2 py-1.5 md:w-21 md:flex-col md:border-t-0 md:bg-transparent md:py-4"
            aria-label="Seções do CRM"
        >
            <span
                className="mb-3 hidden size-10 place-items-center rounded-xl bg-accent text-accent-foreground md:grid"
                title="ChatFlow CRM"
            >
                <Icone nome="conversas" />
            </span>
            {TELAS.filter((t) => admin || !t.soAdmin).map((t) => (
                <a
                    key={t.valor}
                    href={`#${t.valor}`}
                    aria-current={tela === t.valor ? "page" : undefined}
                    className={`anima-icone flex flex-1 flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-medium text-muted outline-none hover:bg-default hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus aria-[current]:bg-accent-soft aria-[current]:text-accent-soft-foreground md:w-full md:flex-none md:py-2.5 ${t.soAdmin ? "max-md:hidden" : ""}`}
                >
                    <IconeMenu nome={t.valor} />
                    {t.rotulo}
                </a>
            ))}
            <div className="flex flex-col items-center gap-2 md:mt-auto">
                <Tooltip delay={400}>
                    <Button
                        isIconOnly
                        variant="ghost"
                        className="anima-icone max-md:hidden"
                        aria-label={rotuloTema}
                        onPress={onTrocarTema}
                    >
                        <IconeMenu nome={tema === "dark" ? "sol" : "lua"} />
                    </Button>
                    <Tooltip.Content placement="right">{rotuloTema}</Tooltip.Content>
                </Tooltip>
                <Dropdown>
                    <Button
                        isIconOnly
                        variant="ghost"
                        className="rounded-full"
                        aria-label={`Conta de ${usuario.name}`}
                    >
                        <Avatar
                            contato={{ name: usuario.name, phone: usuario.id }}
                            tamanho="sm"
                        />
                    </Button>
                    <Dropdown.Popover placement="top start">
                        <div className="max-w-64 px-3.5 pt-3 pb-1 text-sm">
                            <strong className="block font-semibold wrap-anywhere">
                                {usuario.name}
                            </strong>
                            <span className="wrap-anywhere text-muted">
                                {usuario.username}
                            </span>
                            <span className="block text-xs text-muted">
                                {rotuloDe(PERMISSOES, usuario.role)}
                            </span>
                        </div>
                        <Dropdown.Menu
                            aria-label="Conta"
                            onAction={(acao) =>
                                ({
                                    equipe: () => {
                                        window.location.hash = "atendentes";
                                    },
                                    tema: onTrocarTema,
                                    senha: onTrocarSenha,
                                    sair: onSair,
                                })[acao]()
                            }
                        >
                            {admin && (
                                <Dropdown.Item id="equipe" textValue="Gerenciar atendentes">
                                    <Icone nome="contatos" />
                                    <Label>Gerenciar atendentes</Label>
                                </Dropdown.Item>
                            )}
                            <Dropdown.Item id="tema" textValue={rotuloTema}>
                                <Icone nome={tema === "dark" ? "sol" : "lua"} />
                                <Label>{rotuloTema}</Label>
                            </Dropdown.Item>
                            <Dropdown.Item id="senha" textValue="Trocar senha">
                                <Icone nome="cadeado" />
                                <Label>Trocar senha</Label>
                            </Dropdown.Item>
                            <Dropdown.Item id="sair" textValue="Sair">
                                <Icone nome="sair" />
                                <Label>Sair</Label>
                            </Dropdown.Item>
                        </Dropdown.Menu>
                    </Dropdown.Popover>
                </Dropdown>
            </div>
        </nav>
    );
}

function ItemContato({ contato, ativo, online, digitando, onAbrir }) {
    const naoLida = contato.unread_count > 0;
    return (
        <li>
            <button
                type="button"
                aria-current={ativo || undefined}
                className="crm-item flex w-full cursor-pointer items-start gap-3 rounded-2xl p-2.5 text-left outline-none hover:bg-default focus-visible:ring-2 focus-visible:ring-focus aria-[current]:bg-accent-soft"
                onClick={onAbrir}
            >
                <Avatar contato={contato} online={online} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-baseline gap-2">
                        <strong className="flex-1 truncate text-sm font-semibold">
                            {contato.name}
                        </strong>
                        <time
                            className={`text-xs ${naoLida ? "font-semibold text-accent-soft-foreground" : "text-muted"}`}
                        >
                            {formatarQuando(contato.last_message_at)}
                        </time>
                    </span>
                    <span className="flex items-center gap-2">
                        <span
                            className={`flex-1 truncate text-[13px] ${digitando ? "font-medium text-success-soft-foreground" : "text-muted"}`}
                        >
                            {digitando
                                ? "digitando..."
                                : contato.last_message_preview}
                        </span>
                        {naoLida && (
                            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-foreground">
                                {contato.unread_count}
                            </span>
                        )}
                    </span>
                    <span className="mt-1 flex items-center gap-1">
                        <StatusContato valor={contato.status} />
                        <Temperatura valor={contato.temperature} />
                        {contato.owner && (
                            <span className="ml-auto min-w-0 truncate text-xs text-muted">
                                {contato.owner}
                            </span>
                        )}
                    </span>
                </span>
            </button>
        </li>
    );
}
