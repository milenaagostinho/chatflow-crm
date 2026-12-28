// Peças usadas por várias telas do CRM
import { useEffect, useState } from "react";
import { Avatar as AvatarHero, Chip, ListBox, Select } from "@heroui/react";
import { chamarApi } from "../api.js";
import { formatarHora } from "../telefone.js";

export const STATUS = [
    { valor: "novo", rotulo: "Novo" },
    { valor: "em_atendimento", rotulo: "Em atendimento" },
    { valor: "fechado", rotulo: "Fechado" },
];
export const ETAPAS = [
    { valor: "novo_lead", rotulo: "Novo lead" },
    { valor: "qualificado", rotulo: "Qualificado" },
    { valor: "proposta", rotulo: "Proposta enviada" },
    { valor: "negociacao", rotulo: "Negociação" },
    { valor: "ganho", rotulo: "Ganho" },
    { valor: "perdido", rotulo: "Perdido" },
];
export const PERMISSOES = [
    { valor: "admin", rotulo: "Administrador" },
    { valor: "atendente", rotulo: "Atendente" },
];
export const TEMPERATURAS = [
    { valor: "quente", rotulo: "Quente" },
    { valor: "morno", rotulo: "Morno" },
    { valor: "frio", rotulo: "Frio" },
];
export const ORIGENS = [
    { valor: "whatsapp", rotulo: "WhatsApp" },
    { valor: "instagram", rotulo: "Instagram" },
    { valor: "facebook", rotulo: "Facebook" },
    { valor: "google", rotulo: "Google" },
    { valor: "site", rotulo: "Site" },
    { valor: "indicacao", rotulo: "Indicação" },
    { valor: "loja", rotulo: "Loja física" },
    { valor: "outro", rotulo: "Outro" },
];

export const rotuloDe = (opcoes, valor) =>
    opcoes.find((o) => o.valor === valor)?.rotulo ?? "";

export const formatarDinheiro = (valor) =>
    Number(valor).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
    });

export function formatarQuando(data) {
    if (!data) return "";
    const d = new Date(data);
    return d.toDateString() === new Date().toDateString()
        ? formatarHora(d)
        : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

export function formatarTempoDesde(data) {
    const dias = Math.floor((Date.now() - new Date(data)) / 86400000);
    if (dias < 1) return "hoje";
    return dias === 1 ? "há 1 dia" : `há ${dias} dias`;
}

export const formatarDataHora = (data) =>
    new Date(data).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
    });

// Monta "?a=1&b=2" só com o que foi preenchido
export function montarBusca(filtros) {
    return new URLSearchParams(
        Object.entries(filtros).filter(([, valor]) => valor),
    ).toString();
}

// Busca dados na API; "versao" muda quando algo muda em tempo real
export function useDados(caminho, versao) {
    const [estado, setEstado] = useState({ dados: null, erro: "" });
    const [tentativa, setTentativa] = useState(0);
    useEffect(() => {
        let atual = true; // ignora respostas de um filtro que já mudou
        chamarApi(caminho)
            .then((dados) => atual && setEstado({ dados, erro: "" }))
            .catch(
                (erro) =>
                    atual &&
                    setEstado((e) => ({ ...e, erro: erro.message })),
            );
        return () => {
            atual = false;
        };
    }, [caminho, versao, tentativa]);
    return { ...estado, recarregar: () => setTentativa((t) => t + 1) };
}

// O texto digitado só vira busca depois de uma pausa
export function useEspera(valor, ms = 300) {
    const [pronto, setPronto] = useState(valor);
    useEffect(() => {
        const espera = setTimeout(() => setPronto(valor), ms);
        return () => clearTimeout(espera);
    }, [valor, ms]);
    return pronto;
}

export function Avatar({ contato, tamanho = "md", online }) {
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
    const avatar = (
        <AvatarHero size={tamanho} className="rounded-full">
            <AvatarHero.Fallback
                className="text-white"
                style={{ background: `oklch(0.55 0.1 ${tom})` }}
            >
                {iniciais}
            </AvatarHero.Fallback>
        </AvatarHero>
    );
    if (!online) return avatar;
    return (
        <span className="relative shrink-0">
            {avatar}
            <span
                className="absolute right-0 bottom-0 size-3 rounded-full bg-success ring-2 ring-surface"
                role="img"
                aria-label="online"
            />
        </span>
    );
}

const COR_STATUS = {
    novo: "success",
    em_atendimento: "warning",
    fechado: "danger",
};

export function StatusContato({ valor }) {
    return (
        <Chip size="sm" variant="soft" color={COR_STATUS[valor]}>
            {rotuloDe(STATUS, valor)}
        </Chip>
    );
}

const CLASSE_TEMPERATURA = {
    quente: "bg-red-500/15 text-red-700 dark:text-red-300",
    morno: "bg-amber-500/20 text-amber-800 dark:text-amber-300",
    frio: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
};

export function Temperatura({ valor }) {
    if (!valor) return null;
    return (
        <Chip size="sm" className={CLASSE_TEMPERATURA[valor]}>
            <span className="size-1.5 rounded-full bg-current" />
            <Chip.Label>{rotuloDe(TEMPERATURAS, valor)}</Chip.Label>
        </Chip>
    );
}

export function Etiquetas({ tags }) {
    if (!tags.length) return null;
    return (
        <span className="flex flex-wrap gap-1">
            {tags.map((t) => (
                <Chip key={t} size="sm" variant="soft" color="accent">
                    {t}
                </Chip>
            ))}
        </span>
    );
}

const TODOS = "todos"; // o Select não aceita uma opção com valor vazio

export function Seletor({
    rotulo,
    valor,
    opcoes,
    vazio,
    onMudar,
    className,
    variante,
}) {
    const itens =
        vazio === undefined
            ? opcoes
            : [{ valor: TODOS, rotulo: vazio }, ...opcoes];
    return (
        <Select
            aria-label={rotulo}
            className={className}
            variant={variante}
            value={valor || TODOS}
            onChange={(novo) => onMudar(novo === TODOS ? "" : novo)}
        >
            <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
                <ListBox>
                    {itens.map((o) => (
                        <ListBox.Item
                            key={o.valor}
                            id={o.valor}
                            textValue={o.rotulo}
                        >
                            {o.rotulo}
                            <ListBox.ItemIndicator />
                        </ListBox.Item>
                    ))}
                </ListBox>
            </Select.Popover>
        </Select>
    );
}

export function Erro({ mensagem }) {
    return mensagem ? (
        <p
            className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-soft-foreground"
            role="alert"
        >
            {mensagem}
        </p>
    ) : null;
}

// Moldura das telas de Contatos, Funil, Tarefas e Painel
export function Tela({ titulo, acoes, filtros, children }) {
    return (
        <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 p-4 md:p-6">
            <header className="flex flex-wrap items-center gap-2">
                <h1 className="mr-auto text-2xl font-semibold tracking-tight">
                    {titulo}
                </h1>
                {acoes}
            </header>
            {filtros && (
                <div className="flex flex-wrap items-center gap-2">
                    {filtros}
                </div>
            )}
            {children}
        </section>
    );
}

export function Vazio({ children }) {
    return (
        <p className="py-14 text-center text-sm text-balance text-muted">
            {children}
        </p>
    );
}
