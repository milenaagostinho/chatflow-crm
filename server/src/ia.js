// Análise da conversa: resume, descobre o que o cliente quer e sugere uma resposta.
// Se nenhum serviço de IA responder, usa uma versão por regras (palavras-chave).
import { chamarIa, criarErro, perguntar } from "./servicosIa.js";

export const INTENCOES = {
    orcamento: "Orçamento",
    prazo: "Prazo e entrega",
    reclamacao: "Reclamação",
    duvida: "Dúvida",
    outro: "Outro",
};

const TEMPO_LIMITE_MS = 12000; // por modelo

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
- resumo: no máximo 3 frases sobre o que o cliente quer, com os dados que ele já passou (ambientes, medidas, prazos).
  Se vier um resumo do começo da conversa, junte as novidades a ele: o seu vai substituir o anterior.
- intencao: exatamente uma destas: ${Object.keys(INTENCOES).join(", ")}.
- sugestao: a próxima mensagem que o atendente pode enviar ao cliente. Curta, cordial, em português do Brasil.
  Se a última mensagem for do atendente, sugira uma continuação útil, sem repetir o que ele já disse.
Nunca invente preços, prazos ou informações que não estejam na conversa. Se faltar informação, faça uma pergunta.`;

function lerJson(texto) {
    const inicio = texto.indexOf("{");
    const fim = texto.lastIndexOf("}");
    if (inicio === -1 || fim <= inicio)
        throw criarErro("a IA não respondeu em JSON");
    return JSON.parse(texto.slice(inicio, fim + 1));
}

function lerAnaliseDaIa(texto) {
    const json = lerJson(texto);
    if (
        typeof json.resumo !== "string" ||
        typeof json.sugestao !== "string" ||
        !json.sugestao.trim()
    )
        throw criarErro("a IA respondeu em um formato inesperado");
    return {
        resumo: json.resumo.trim(),
        intencao: Object.hasOwn(INTENCOES, json.intencao)
            ? json.intencao
            : "outro",
        sugestao: json.sugestao.trim(),
    };
}

function montarPergunta(contato, mensagens, { evitar, resumo }) {
    const conversa = mensagens
        .map(
            (m) =>
                `${m.direction === "in" ? "Cliente" : "Atendente"}: ${m.body}`,
        )
        .join("\n");
    return [
        `Nome do cliente: ${contato.name}`,
        resumo && `Resumo do começo da conversa:\n${resumo}`,
        `${resumo ? "Mensagens mais recentes" : "Conversa"}:\n${conversa}`,
        evitar &&
            `O atendente não quis esta sugestão, escreva uma bem diferente:\n${evitar}`,
    ]
        .filter(Boolean)
        .join("\n\n");
}

// opcoes: "resumo" do que veio antes das mensagens e a sugestão a "evitar"
export async function analisarConversa(contato, mensagens, opcoes = {}) {
    const pergunta = [
        { role: "system", content: INSTRUCOES },
        { role: "user", content: montarPergunta(contato, mensagens, opcoes) },
    ];
    try {
        // Resposta fora do formato também conta como falha: tenta o próximo modelo
        const { resposta: analise, modelo } = await chamarIa(
            "sugestao",
            async (opcao) =>
                lerAnaliseDaIa(
                    await perguntar(opcao, pergunta, {
                        temperatura: opcoes.evitar ? 0.9 : 0.3,
                        tempoLimite: TEMPO_LIMITE_MS,
                    }),
                ),
        );
        return { ...analise, modelo, fonte: "ia" };
    } catch (erro) {
        console.error("IA:", erro.message);
        return {
            ...analisarPorRegras(contato, mensagens),
            fonte: "regras",
            aviso: `IA indisponível: ${erro.message}`,
        };
    }
}
