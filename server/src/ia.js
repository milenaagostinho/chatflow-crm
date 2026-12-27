// IA do CRM: resume a conversa, descobre o que o cliente quer e sugere uma resposta.
// Funciona com qualquer serviço no formato da OpenAI (Gemini, Groq, Ollama...).
// Sem chave configurada, ou se a IA falhar, usa uma versão por regras (palavras-chave).

export const INTENCOES = {
    orcamento: "Orçamento",
    prazo: "Prazo e entrega",
    reclamacao: "Reclamação",
    duvida: "Dúvida",
    outro: "Outro",
};

const TEMPO_LIMITE_MS = 15000;

function configuracao() {
    return {
        url: (process.env.AI_BASE_URL || "").replace(/\/+$/, ""),
        chave: process.env.AI_API_KEY || "",
        modelo: process.env.AI_MODEL || "",
    };
}

const semAcento = (texto) =>
    texto
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
const primeiroNome = (nome) => nome.trim().split(/\s+/)[0];

/* ---------- Versão por regras (sem IA) ---------- */

const PALAVRAS = {
    reclamacao: [
        "problema",
        "defeito",
        "quebr",
        "atras",
        "reclama",
        "insatisfeit",
        "errad",
        "nao funciona",
        "pessimo",
    ],
    orcamento: [
        "orcamento",
        "preco",
        "valor",
        "quanto custa",
        "quanto fica",
        "cotacao",
        "custo",
    ],
    prazo: [
        "prazo",
        "entrega",
        "quando fica pronto",
        "demora",
        "instalacao",
        "quando chega",
    ],
};

const SUGESTOES = {
    orcamento: (n) =>
        `Olá, ${n}! Que bom que nos procurou. Para preparar seu orçamento, pode me enviar as medidas do ambiente e, se tiver, uma foto ou a planta?`,
    prazo: (n) =>
        `Olá, ${n}! Vou verificar o prazo para você. Pode me confirmar qual é o seu pedido ou o projeto?`,
    reclamacao: (n) =>
        `Olá, ${n}. Sinto muito pelo transtorno. Pode me contar o que aconteceu e, se possível, enviar uma foto? Vamos resolver o quanto antes.`,
    duvida: (n) =>
        `Olá, ${n}! Claro, posso ajudar. Pode me dar mais detalhes do que você precisa?`,
    outro: (n) => `Olá, ${n}! Obrigado pela mensagem. Como posso ajudar?`,
};

export function analisarPorRegras(contato, mensagens) {
    const doCliente = mensagens.filter((m) => m.direction === "in");
    const texto = semAcento(doCliente.map((m) => m.body).join(" "));

    let intencao = Object.keys(PALAVRAS).find((chave) =>
        PALAVRAS[chave].some((p) => texto.includes(p)),
    );
    if (!intencao) intencao = texto.includes("?") ? "duvida" : "outro";

    const ultima = doCliente.at(-1)?.body ?? "";
    return {
        resumo: `${contato.name} enviou ${doCliente.length} mensagem(ns). Última: "${ultima.slice(0, 120)}"`,
        intencao,
        sugestao: SUGESTOES[intencao](primeiroNome(contato.name)),
    };
}

/* ---------- Versão com IA ---------- */

const INSTRUCOES = `Você ajuda atendentes de uma empresa de móveis planejados e esquadrias.
Leia a conversa com o cliente e responda APENAS com um JSON, sem nenhum texto fora dele:
{"resumo": "...", "intencao": "...", "sugestao": "..."}
- resumo: no máximo 2 frases sobre o que o cliente quer.
- intencao: exatamente uma destas: ${Object.keys(INTENCOES).join(", ")}.
- sugestao: a próxima mensagem que o atendente pode enviar ao cliente. Curta, cordial, em português do Brasil.
Nunca invente preços, prazos ou informações que não estejam na conversa. Se faltar informação, faça uma pergunta.`;

function lerJson(texto) {
    const inicio = texto.indexOf("{");
    const fim = texto.lastIndexOf("}");
    if (inicio === -1 || fim <= inicio)
        throw new Error("a IA não respondeu em JSON");
    return JSON.parse(texto.slice(inicio, fim + 1));
}

async function analisarComIa(contato, mensagens, { url, chave, modelo }) {
    const conversa = mensagens
        .map(
            (m) =>
                `${m.direction === "in" ? "Cliente" : "Atendente"}: ${m.body}`,
        )
        .join("\n");

    const resposta = await fetch(`${url}/chat/completions`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(chave ? { Authorization: `Bearer ${chave}` } : {}),
        },
        body: JSON.stringify({
            model: modelo,
            temperature: 0.3,
            messages: [
                { role: "system", content: INSTRUCOES },
                {
                    role: "user",
                    content: `Nome do cliente: ${contato.name}\n\nConversa:\n${conversa}`,
                },
            ],
        }),
        signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
    if (!resposta.ok)
        throw new Error(`a IA respondeu com erro ${resposta.status}`);

    const dados = await resposta.json();
    const json = lerJson(dados.choices?.[0]?.message?.content ?? "");

    const intencao = INTENCOES[json.intencao] ? json.intencao : "outro";
    if (
        typeof json.resumo !== "string" ||
        typeof json.sugestao !== "string" ||
        !json.sugestao.trim()
    ) {
        throw new Error("a IA respondeu em um formato inesperado");
    }
    return {
        resumo: json.resumo.trim(),
        intencao,
        sugestao: json.sugestao.trim(),
    };
}

export async function analisarConversa(contato, mensagens) {
    const config = configuracao();

    if (!config.url || !config.modelo) {
        return {
            ...analisarPorRegras(contato, mensagens),
            fonte: "regras",
            aviso: "IA não configurada",
        };
    }

    try {
        return {
            ...(await analisarComIa(contato, mensagens, config)),
            fonte: "ia",
            modelo: config.modelo,
        };
    } catch (erro) {
        console.error("IA:", erro.message);
        const motivo =
            erro.name === "TimeoutError"
                ? "a IA demorou demais"
                : erro.message === "fetch failed"
                  ? "não foi possível conectar à IA"
                  : erro.message;
        return {
            ...analisarPorRegras(contato, mensagens),
            fonte: "regras",
            aviso: `IA indisponível: ${motivo}`,
        };
    }
}
