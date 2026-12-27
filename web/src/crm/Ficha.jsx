// Ficha do lead: dados, categorização, etiquetas, tarefas e histórico
import { useEffect, useState } from "react";
import { chamarApi } from "../api.js";
import { formatarTelefone } from "../telefone.js";
import {
    Avatar,
    ETAPAS,
    Erro,
    ORIGENS,
    Seletor,
    TEMPERATURAS,
    formatarDataHora,
    useDados,
} from "./comum.jsx";
import { ItemTarefa } from "./Tarefas.jsx";

export default function Ficha({
    contato,
    versao,
    onContato,
    onAbrirConversa,
    onApagarContato,
    onFechar,
}) {
    const [erro, setErro] = useState("");
    useEffect(() => setErro(""), [contato.id]);

    async function salvar(campos) {
        try {
            onContato(
                await chamarApi(`/api/contacts/${contato.id}`, {
                    method: "PATCH",
                    body: campos,
                }),
            );
            setErro("");
            return true;
        } catch (e) {
            setErro(`Não foi salvo: ${e.message}`);
            return false;
        }
    }

    const campo = (nome, rotulo, extras) => (
        <Campo
            key={`${contato.id}-${nome}-${contato[nome]}`}
            rotulo={rotulo}
            valor={contato[nome] ?? ""}
            onSalvar={(texto) =>
                salvar({ [nome]: extras?.ler ? extras.ler(texto) : texto })
            }
            {...extras?.input}
        />
    );

    return (
        <div className="ficha">
            <header className="ficha-topo">
                <Avatar contato={contato} />
                <div>
                    <strong>{contato.name}</strong>
                    <span>{formatarTelefone(contato.phone)}</span>
                </div>
                <button type="button" onClick={onFechar} aria-label="Fechar ficha">
                    ✕
                </button>
            </header>

            <div className="ficha-corpo">
                <Erro mensagem={erro} />

                <section>
                    <h3>Classificação</h3>
                    <div
                        className="ficha-temp"
                        role="group"
                        aria-label="Temperatura do lead"
                    >
                        {TEMPERATURAS.map((t) => {
                            const ativo = contato.temperature === t.valor;
                            return (
                                <button
                                    key={t.valor}
                                    type="button"
                                    aria-pressed={ativo}
                                    className={`${t.valor} ${ativo ? "ativo" : ""}`}
                                    onClick={() =>
                                        salvar({
                                            temperature: ativo ? null : t.valor,
                                        })
                                    }
                                >
                                    {t.rotulo}
                                </button>
                            );
                        })}
                    </div>
                    <label className="ficha-campo">
                        Etapa do funil
                        <Seletor
                            rotulo="Etapa do funil"
                            valor={contato.stage}
                            opcoes={ETAPAS}
                            onMudar={(stage) => salvar({ stage })}
                        />
                    </label>
                    {campo("deal_value", "Valor do negócio (R$)", {
                        ler: Number,
                        input: { type: "number", min: 0, step: "0.01" },
                    })}
                    <EditorEtiquetas
                        key={contato.id}
                        tags={contato.tags}
                        onSalvar={(tags) => salvar({ tags })}
                    />
                </section>

                <section>
                    <h3>Dados do contato</h3>
                    {campo("name", "Nome", { input: { maxLength: 100 } })}
                    {campo("email", "E-mail", {
                        input: { type: "email", maxLength: 200 },
                    })}
                    {campo("company", "Empresa", { input: { maxLength: 100 } })}
                    {campo("owner", "Responsável", {
                        input: { maxLength: 100 },
                    })}
                    <label className="ficha-campo">
                        Origem
                        <Seletor
                            rotulo="Origem"
                            valor={contato.source}
                            opcoes={ORIGENS}
                            onMudar={(source) => salvar({ source })}
                        />
                    </label>
                </section>

                <TarefasDoContato
                    key={`t-${contato.id}`}
                    id={contato.id}
                    versao={versao}
                />
                <Historico
                    key={`h-${contato.id}`}
                    id={contato.id}
                    versao={versao}
                />

                <footer className="ficha-acoes">
                    {onAbrirConversa && (
                        <button
                            type="button"
                            className="botao"
                            onClick={() => onAbrirConversa(contato)}
                        >
                            Abrir conversa
                        </button>
                    )}
                    <button
                        type="button"
                        className="botao perigo"
                        onClick={() => onApagarContato(contato)}
                    >
                        Apagar contato
                    </button>
                </footer>
            </div>
        </div>
    );
}

// Salva ao sair do campo ou ao apertar Enter
function Campo({ rotulo, valor, onSalvar, ...input }) {
    const [texto, setTexto] = useState(String(valor));
    async function aoSair() {
        if (texto.trim() === String(valor)) return;
        if (!(await onSalvar(texto.trim()))) setTexto(String(valor));
    }
    return (
        <label className="ficha-campo">
            {rotulo}
            <input
                {...input}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                onBlur={aoSair}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
        </label>
    );
}

function EditorEtiquetas({ tags, onSalvar }) {
    const [nova, setNova] = useState("");
    const { dados: conhecidas } = useDados("/api/tags", tags.join());

    async function adicionar(evento) {
        evento.preventDefault();
        if (nova.trim() && (await onSalvar([...tags, nova]))) setNova("");
    }

    return (
        <div className="ficha-campo">
            <span>Etiquetas</span>
            {tags.length > 0 && (
                <span className="lead-tags">
                    {tags.map((t) => (
                        <span key={t} className="lead-tag">
                            {t}
                            <button
                                type="button"
                                aria-label={`Tirar etiqueta ${t}`}
                                onClick={() =>
                                    onSalvar(tags.filter((x) => x !== t))
                                }
                            >
                                ✕
                            </button>
                        </span>
                    ))}
                </span>
            )}
            <form className="ficha-linha" onSubmit={adicionar}>
                <input
                    aria-label="Nova etiqueta"
                    placeholder="Ex.: cozinha, vip"
                    list="etiquetas-conhecidas"
                    maxLength={30}
                    value={nova}
                    onChange={(e) => setNova(e.target.value)}
                />
                <datalist id="etiquetas-conhecidas">
                    {conhecidas?.map((t) => (
                        <option key={t} value={t} />
                    ))}
                </datalist>
                <button type="submit" className="botao" disabled={!nova.trim()}>
                    Adicionar
                </button>
            </form>
        </div>
    );
}

function TarefasDoContato({ id, versao }) {
    const { dados, erro, recarregar } = useDados(
        `/api/tarefas?contato=${id}`,
        versao,
    );
    const [titulo, setTitulo] = useState("");
    const [prazo, setPrazo] = useState("");
    const [falha, setFalha] = useState("");

    async function criar(evento) {
        evento.preventDefault();
        try {
            await chamarApi(`/api/contacts/${id}/tarefas`, {
                method: "POST",
                body: { title: titulo, dueAt: new Date(prazo).toISOString() },
            });
            setTitulo("");
            setPrazo("");
            setFalha("");
            recarregar();
        } catch (e) {
            setFalha(e.message);
        }
    }

    return (
        <section>
            <h3>Tarefas</h3>
            <ul className="tarefa-lista">
                {dados?.map((t) => (
                    <ItemTarefa key={t.id} tarefa={t} onMudou={recarregar} />
                ))}
            </ul>
            <form className="ficha-form" onSubmit={criar}>
                <input
                    aria-label="Nova tarefa"
                    placeholder="Ex.: ligar para confirmar medidas"
                    maxLength={200}
                    value={titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                />
                <div className="ficha-linha">
                    <input
                        aria-label="Prazo"
                        type="datetime-local"
                        value={prazo}
                        onChange={(e) => setPrazo(e.target.value)}
                    />
                    <button
                        type="submit"
                        className="botao"
                        disabled={!titulo.trim() || !prazo}
                    >
                        Criar
                    </button>
                </div>
            </form>
            <Erro mensagem={falha || erro} />
        </section>
    );
}

function Historico({ id, versao }) {
    const { dados, erro, recarregar } = useDados(
        `/api/contacts/${id}/historico`,
        versao,
    );
    const [texto, setTexto] = useState("");
    const [falha, setFalha] = useState("");

    async function executar(acao) {
        try {
            await acao();
            setFalha("");
            recarregar();
        } catch (e) {
            setFalha(e.message);
        }
    }

    function anotar(evento) {
        evento.preventDefault();
        executar(async () => {
            await chamarApi(`/api/contacts/${id}/notas`, {
                method: "POST",
                body: { text: texto },
            });
            setTexto("");
        });
    }

    function apagar(nota) {
        if (!window.confirm("Apagar esta nota?")) return;
        executar(() =>
            chamarApi(`/api/contacts/${id}/notas/${nota.id}`, {
                method: "DELETE",
            }),
        );
    }

    return (
        <section>
            <h3>Notas e histórico</h3>
            <form className="ficha-form" onSubmit={anotar}>
                <textarea
                    aria-label="Nova nota"
                    placeholder="Nota interna (o cliente não vê)"
                    rows={2}
                    maxLength={2000}
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                />
                <button type="submit" className="botao" disabled={!texto.trim()}>
                    Salvar nota
                </button>
            </form>
            <Erro mensagem={falha || erro} />
            <ul className="historico">
                {dados?.map((a) => (
                    <li key={a.id} className={a.kind}>
                        <p>{a.body}</p>
                        <span>
                            {formatarDataHora(a.created_at)}
                            {a.kind === "nota" && (
                                <button type="button" onClick={() => apagar(a)}>
                                    Apagar
                                </button>
                            )}
                        </span>
                    </li>
                ))}
            </ul>
        </section>
    );
}
