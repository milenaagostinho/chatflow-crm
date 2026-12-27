// IA do CRM: resume a conversa, descobre o que o cliente quer e sugere uma resposta.
// Funciona com qualquer serviço no formato da OpenAI (Gemini, Groq, Ollama...).
// Sem chave configurada, as funções de IA ficam indisponíveis no CRM.
// Se a IA falhar na hora, usa uma versão por regras (palavras-chave).

export const INTENCOES = {
    orcamento: "Orçamento",
    prazo: "Prazo e entrega",
    reclamacao: "Reclamação",
    duvida: "Dúvida",
    outro: "Outro",
};

const TEMPO_LIMITE_MS = 12000; // por modelo
const PAUSA_MS = 5 * 60 * 1000;

export function configuracao() {
    return {
        url: (process.env.AI_BASE_URL || "").replace(/\/+$/, ""),
        chave: process.env.AI_API_KEY || "",
        modelo: process.env.AI_MODEL || "",
    };
}

// Serviços na internet (https) exigem chave; um servidor local, como o Ollama, não
export function iaDisponivel() {
    const { url, chave, modelo } = configuracao();
    return Boolean(url && modelo && (chave || url.startsWith("http://")));
}

/* ---------- Conversa com o serviço de IA ---------- */

export const ehGemini = (url) =>
    url.includes("generativelanguage.googleapis.com");

// Modelos usados quando o principal está sobrecarregado
function modelosReserva(url) {
    const lista =
        process.env.AI_FALLBACK_MODELS ||
        (ehGemini(url) ? "gemini-3.6-flash,gemini-2.5-flash" : "");
    return lista
        .split(",")
        .map((m) => m.trim())
        .filter(Boolean);
}

export function erroDaResposta(status) {
    const erro = new Error(
        status === 429
            ? "limite de uso da IA atingido"
            : status >= 500
              ? `a IA está sobrecarregada (erro ${status})`
              : `a IA respondeu com erro ${status}`,
    );
    // 404 (modelo não existe), 408, 429 e 5xx podem dar certo com outro modelo ou mais tarde
    erro.definitivo = status < 500 && ![404, 408, 429].includes(status);
    return erro;
}

export function traduzirErro(erro) {
    if (erro.name === "TimeoutError") return new Error("a IA demorou demais");
    if (erro.message === "fetch failed")
        return new Error("não foi possível conectar à IA");
    return erro;
}

const pausados = new Map(); // modelo que falhou há pouco -> quando tentar de novo

async function perguntarAoModelo(modelo, mensagens, { temperatura, tempoLimite }) {
    const { url, chave } = configuracao();
    const resposta = await fetch(`${url}/chat/completions`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(chave ? { Authorization: `Bearer ${chave}` } : {}),
        },
        body: JSON.stringify({
            model: modelo,
            temperature: temperatura,
            // São tarefas simples: menos raciocínio, resposta mais rápida
            ...(ehGemini(url) ? { reasoning_effort: "low" } : {}),
            messages: mensagens,
        }),
        signal: AbortSignal.timeout(tempoLimite),
    });
    if (!resposta.ok) {
        const detalhe = (await resposta.text().catch(() => "")).slice(0, 300);
        console.error(`IA: ${modelo} respondeu ${resposta.status}`, detalhe);
        throw erroDaResposta(resposta.status);
    }
    const dados = await resposta.json();
    return dados.choices?.[0]?.message?.content ?? "";
}

// Tenta o modelo principal e, se ele travar ou estiver sobrecarregado, os de reserva
export async function perguntar(modelo, mensagens, opcoes) {
    const todos = [
        ...new Set([modelo, ...modelosReserva(configuracao().url)]),
    ];
    const livres = todos.filter((m) => !(pausados.get(m) > Date.now()));
    let ultimoErro;
    for (const nome of livres.length ? livres : todos) {
        try {
            const texto = await perguntarAoModelo(nome, mensagens, opcoes);
            pausados.delete(nome);
            return { texto, modelo: nome };
        } catch (erro) {
            ultimoErro = traduzirErro(erro);
            if (ultimoErro.definitivo) break;
            pausados.set(nome, Date.now() + PAUSA_MS);
            console.error(`IA: ${nome} falhou (${ultimoErro.message})`);
        }
    }
    throw ultimoErro;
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

async function analisarComIa(contato, mensagens, { modelo }) {
    const conversa = mensagens
        .map(
            (m) =>
                `${m.direction === "in" ? "Cliente" : "Atendente"}: ${m.body}`,
        )
        .join("\n");

    const resposta = await perguntar(
        modelo,
        [
            { role: "system", content: INSTRUCOES },
            {
                role: "user",
                content: `Nome do cliente: ${contato.name}\n\nConversa:\n${conversa}`,
            },
        ],
        { temperatura: 0.3, tempoLimite: TEMPO_LIMITE_MS },
    );
    const json = lerJson(resposta.texto);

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
        modelo: resposta.modelo,
    };
}

export async function analisarConversa(contato, mensagens) {
    const config = configuracao();

    try {
        return {
            ...(await analisarComIa(contato, mensagens, config)),
            fonte: "ia",
        };
    } catch (erro) {
        console.error("IA:", erro.message);
        return {
            ...analisarPorRegras(contato, mensagens),
            fonte: "regras",
            aviso: `IA indisponível: ${erro.message}`,
        };
    }
}
