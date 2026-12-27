// Peças usadas por várias telas do CRM
import { useEffect, useState } from "react";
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

export function Avatar({ contato, pequeno }) {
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

export function Temperatura({ valor }) {
    if (!valor) return null;
    return (
        <span className={`lead-temp ${valor}`}>
            {rotuloDe(TEMPERATURAS, valor)}
        </span>
    );
}

export function Etiquetas({ tags }) {
    if (!tags.length) return null;
    return (
        <span className="lead-tags">
            {tags.map((t) => (
                <span key={t} className="lead-tag">
                    {t}
                </span>
            ))}
        </span>
    );
}

export function Seletor({ rotulo, valor, opcoes, vazio, onMudar }) {
    return (
        <select
            aria-label={rotulo}
            value={valor ?? ""}
            onChange={(e) => onMudar(e.target.value)}
        >
            {vazio !== undefined && <option value="">{vazio}</option>}
            {opcoes.map((o) => (
                <option key={o.valor} value={o.valor}>
                    {o.rotulo}
                </option>
            ))}
        </select>
    );
}

export function Erro({ mensagem }) {
    return mensagem ? (
        <p className="lead-erro" role="alert">
            {mensagem}
        </p>
    ) : null;
}
