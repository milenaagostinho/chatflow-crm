// Ficha do lead: dados, categorização, etiquetas, tarefas e histórico
import { useEffect, useState } from "react";
import {
    Button,
    Chip,
    Input,
    Label,
    TextArea,
    TextField,
    ToggleButton,
    ToggleButtonGroup,
} from "@heroui/react";
import { chamarApi } from "../api.js";
import { Icone } from "../icones.jsx";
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
import { confirmar } from "./Confirmacao.jsx";
import { ItemTarefa } from "./Tarefas.jsx";

// Quem definiu a temperatura, com o botão para a IA decidir
function OrigemDaTemperatura({ contato, classificaLeads, onContato, onErro }) {
    const [decidindo, setDecidindo] = useState(false);
    const [duvida, setDuvida] = useState(null); // como estava quando a IA não soube decidir
    const { temperature, temperature_source, temperature_confidence } = contato;
    const daIa = temperature_source === "ia";
    const situacao = (c) => `${c.temperature} ${c.temperature_confidence}`;
    const semPistas = daIa && duvida === situacao(contato);

    async function deixarIaDecidir() {
        setDecidindo(true);
        setDuvida(null);
        try {
            const { contato: novo, decidiu } = await chamarApi(
                `/api/contacts/${contato.id}/temperatura/ia`,
                { method: "POST" },
            );
            onContato(novo);
            if (!decidiu) setDuvida(situacao(novo));
            onErro("");
        } catch (e) {
            onErro(`A IA não conseguiu classificar: ${e.message}`);
        } finally {
            setDecidindo(false);
        }
    }

    const texto = semPistas
        ? "A conversa ainda não deixa claro."
        : !daIa
          ? "Definida pela equipe."
          : temperature && temperature_confidence !== null
            ? `Definida pela IA, com ${Math.round(temperature_confidence * 100)}% de certeza.`
            : classificaLeads
              ? "A IA classifica quando o cliente demonstrar interesse."
              : "";
    if (!texto && !classificaLeads) return null;
    return (
        <div className="-mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted">
            <span role="status">{texto}</span>
            {classificaLeads && (!daIa || !temperature) && (
                <Button
                    size="sm"
                    variant="ghost"
                    className="-mr-2 -ml-2"
                    isPending={decidindo}
                    onPress={deixarIaDecidir}
                >
                    <Icone nome="robo" />
                    {daIa ? "Classificar agora" : "Deixar a IA decidir"}
                </Button>
            )}
        </div>
    );
}

export default function Ficha({
    contato,
    versao,
    equipe,
    admin,
    classificaLeads,
    onContato,
    onRepassar,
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

    const campo = (nome, rotulo, { ler, ...input } = {}) => (
        <Campo
            key={`${contato.id}-${nome}-${contato[nome]}`}
            rotulo={rotulo}
            valor={contato[nome] ?? ""}
            onSalvar={(texto) => salvar({ [nome]: ler ? ler(texto) : texto })}
            {...input}
        />
    );

    return (
        <div className="ficha flex h-full min-h-0 flex-col">
            <header className="flex items-center gap-3 border-b border-separator px-4 py-3">
                <Avatar contato={contato} />
                <div className="min-w-0 flex-1">
                    <strong className="block font-semibold wrap-anywhere">
                        {contato.name}
                    </strong>
                    <span className="text-xs text-muted">
                        {formatarTelefone(contato.phone)}
                    </span>
                </div>
                <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label="Fechar ficha"
                    onPress={onFechar}
                >
                    <Icone nome="fechar" />
                </Button>
            </header>

            <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto p-4 scrollbar">
                <Erro mensagem={erro} />

                <Secao titulo="Classificação">
                    <ToggleButtonGroup
                        aria-label="Temperatura do lead"
                        size="sm"
                        fullWidth
                        selectedKeys={
                            contato.temperature ? [contato.temperature] : []
                        }
                        onSelectionChange={(chaves) =>
                            salvar({ temperature: [...chaves][0] ?? null })
                        }
                    >
                        {TEMPERATURAS.map((t, i) => (
                            <ToggleButton key={t.valor} id={t.valor}>
                                {i > 0 && <ToggleButtonGroup.Separator />}
                                {t.rotulo}
                            </ToggleButton>
                        ))}
                    </ToggleButtonGroup>
                    <OrigemDaTemperatura
                        key={`ia-${contato.id}`}
                        contato={contato}
                        classificaLeads={classificaLeads}
                        onContato={onContato}
                        onErro={setErro}
                    />
                    <div className="flex flex-col gap-1">
                        <Label>Etapa do funil</Label>
                        <Seletor
                            rotulo="Etapa do funil"
                            variante="secondary"
                            valor={contato.stage}
                            opcoes={ETAPAS}
                            onMudar={(stage) => salvar({ stage })}
                        />
                    </div>
                    {campo("deal_value", "Valor do negócio (R$)", {
                        ler: Number,
                        type: "number",
                        min: 0,
                        step: "0.01",
                    })}
                    <EditorEtiquetas
                        key={contato.id}
                        tags={contato.tags}
                        onSalvar={(tags) => salvar({ tags })}
                    />
                </Secao>

                <Secao titulo="Dados do contato">
                    {campo("name", "Nome", { maxLength: 100 })}
                    {campo("email", "E-mail", { type: "email", maxLength: 200 })}
                    {campo("company", "Empresa", { maxLength: 100 })}
                    <div className="flex flex-col gap-1">
                        <Label>Responsável</Label>
                        <Seletor
                            rotulo="Responsável"
                            variante="secondary"
                            valor={contato.assigned_to}
                            vazio="Sem responsável"
                            opcoes={equipe.map((a) => ({
                                valor: a.id,
                                rotulo: a.name,
                            }))}
                            onMudar={(id) => onRepassar(contato, id || null)}
                        />
                    </div>
                    <div className="flex flex-col gap-1">
                        <Label>Origem</Label>
                        <Seletor
                            rotulo="Origem"
                            variante="secondary"
                            valor={contato.source}
                            opcoes={ORIGENS}
                            onMudar={(source) => salvar({ source })}
                        />
                    </div>
                </Secao>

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

                <footer className="flex flex-wrap justify-end gap-2">
                    {onAbrirConversa && (
                        <Button onPress={() => onAbrirConversa(contato)}>
                            Abrir conversa
                        </Button>
                    )}
                    {admin && (
                        <Button
                            variant="danger-soft"
                            onPress={() => onApagarContato(contato)}
                        >
                            Apagar contato
                        </Button>
                    )}
                </footer>
            </div>
        </div>
    );
}

function Secao({ titulo, children }) {
    return (
        <section className="flex flex-col gap-3">
            <h3 className="font-semibold">{titulo}</h3>
            {children}
        </section>
    );
}

// Salva ao sair do campo ou ao apertar Enter
function Campo({ rotulo, valor, onSalvar, type, ...input }) {
    const [texto, setTexto] = useState(String(valor));
    async function aoSair() {
        if (texto.trim() === String(valor)) return;
        if (!(await onSalvar(texto.trim()))) setTexto(String(valor));
    }
    return (
        <TextField
            type={type}
            variant="secondary"
            value={texto}
            onChange={setTexto}
            onBlur={aoSair}
            validationBehavior="aria"
        >
            <Label>{rotulo}</Label>
            <Input
                {...input}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
        </TextField>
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
        <div className="flex flex-col gap-1.5">
            <Label>Etiquetas</Label>
            {tags.length > 0 && (
                <span className="flex flex-wrap gap-1">
                    {tags.map((t) => (
                        <Chip key={t} variant="soft" color="accent">
                            <Chip.Label>{t}</Chip.Label>
                            <button
                                type="button"
                                className="cursor-pointer rounded-full opacity-70 hover:opacity-100"
                                aria-label={`Tirar etiqueta ${t}`}
                                onClick={() =>
                                    onSalvar(tags.filter((x) => x !== t))
                                }
                            >
                                <Icone nome="fechar" />
                            </button>
                        </Chip>
                    ))}
                </span>
            )}
            <form className="flex gap-2" onSubmit={adicionar}>
                <Input
                    variant="secondary"
                    className="min-w-0 flex-1"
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
                <Button type="submit" variant="tertiary" isDisabled={!nova.trim()}>
                    Adicionar
                </Button>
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
        <Secao titulo="Tarefas">
            {dados?.length > 0 && (
                <ul>
                    {dados.map((t) => (
                        <ItemTarefa key={t.id} tarefa={t} onMudou={recarregar} />
                    ))}
                </ul>
            )}
            <form className="flex flex-col gap-2" onSubmit={criar}>
                <Input
                    variant="secondary"
                    aria-label="Nova tarefa"
                    placeholder="Ex.: ligar para confirmar medidas"
                    maxLength={200}
                    value={titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                />
                <div className="flex gap-2">
                    <Input
                        variant="secondary"
                        className="min-w-0 flex-1"
                        aria-label="Prazo"
                        type="datetime-local"
                        value={prazo}
                        onChange={(e) => setPrazo(e.target.value)}
                    />
                    <Button
                        type="submit"
                        variant="tertiary"
                        isDisabled={!titulo.trim() || !prazo}
                    >
                        Criar
                    </Button>
                </div>
            </form>
            <Erro mensagem={falha || erro} />
        </Secao>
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

    async function apagar(nota) {
        if (!(await confirmar({ titulo: "Apagar esta nota?" }))) return;
        executar(() =>
            chamarApi(`/api/contacts/${id}/notas/${nota.id}`, {
                method: "DELETE",
            }),
        );
    }

    return (
        <Secao titulo="Notas e histórico">
            <form className="flex flex-col items-end gap-2" onSubmit={anotar}>
                <TextArea
                    variant="secondary"
                    className="w-full"
                    aria-label="Nova nota"
                    placeholder="Nota interna (o cliente não vê)"
                    rows={2}
                    maxLength={2000}
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                />
                <Button
                    type="submit"
                    variant="tertiary"
                    isDisabled={!texto.trim()}
                >
                    Salvar nota
                </Button>
            </form>
            <Erro mensagem={falha || erro} />
            <ul className="historico flex flex-col gap-2 text-sm">
                {dados?.map((a) => (
                    <li
                        key={a.id}
                        className={
                            a.kind === "nota"
                                ? "rounded-xl bg-warning-soft px-3 py-2.5"
                                : "px-3"
                        }
                    >
                        <p className="wrap-anywhere whitespace-pre-wrap">
                            {a.body}
                        </p>
                        <p className="flex gap-3 text-xs text-muted">
                            {formatarDataHora(a.created_at)}
                            {a.kind === "nota" && (
                                <button
                                    type="button"
                                    className="cursor-pointer underline"
                                    onClick={() => apagar(a)}
                                >
                                    Apagar
                                </button>
                            )}
                        </p>
                    </li>
                ))}
            </ul>
        </Secao>
    );
}
