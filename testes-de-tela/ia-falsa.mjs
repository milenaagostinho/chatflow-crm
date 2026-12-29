// Faz o papel do Gemini nos testes de tela: não gasta cota e responde sempre igual
import { createServer } from "node:http";

const ANALISE = {
    resumo: "Quer uma cozinha planejada.",
    intencao: "orcamento",
    sugestao: "Pode me passar as medidas?",
};

function responder(url, pergunta) {
    if (url.endsWith("/decisions")) {
        const quente = pergunta.input.includes("orçamento");
        const choice = quente ? "quente" : "indefinido";
        return { answers: { temperatura: { choice, confidence: 0.9 } } };
    }
    // Só a transcrição manda o conteúdo em partes: o pedido e o áudio
    const audio = Array.isArray(pergunta.messages.at(-1).content);
    const content = audio ? "Quero uma cozinha planejada" : JSON.stringify(ANALISE);
    return { choices: [{ message: { content } }] };
}

createServer(async (req, res) => {
    const partes = await req.toArray();
    const pergunta = JSON.parse(Buffer.concat(partes));
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(responder(req.url, pergunta)));
}).listen(9999);
