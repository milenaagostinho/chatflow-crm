// As funções de IA, com serviços falsos no lugar do Gemini: não gasta cota e a resposta é sempre a mesma
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, beforeEach, test } from "node:test";
import { esperar, iniciar, novoTelefone } from "./ajuda.js";

let app, admin, servidor;
let pedidos; // o que os serviços falsos receberam
let foraDoAr; // serviços que respondem com erro
let decisao; // o que a Decisions API responde

const ANALISE = { resumo: "Quer uma cozinha.", intencao: "orcamento", sugestao: "Quais as medidas?" };

function responder(req, corpo) {
    // O endereço diz se é o primeiro serviço (Gemini) ou o segundo
    const servico = req.url.startsWith("/segunda") ? "segunda" : "gemini";
    const tipo = req.url.endsWith("/decisions") ? "decisao" : "texto";
    pedidos.push({ servico, tipo, modelo: corpo.model, corpo });
    if (foraDoAr.includes(servico)) return [401, {}];
    if (tipo === "decisao") return [200, { answers: { temperatura: decisao } }];
    return [200, { choices: [{ message: { content: JSON.stringify(ANALISE) } }] }];
}

before(async () => {
    servidor = createServer(async (req, res) => {
        const partes = await req.toArray();
        const [status, corpo] = responder(req, JSON.parse(Buffer.concat(partes)));
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(corpo));
    }).listen(0);
    await once(servidor, "listening");
    const falso = `http://localhost:${servidor.address().port}`;
    app = await iniciar({
        AI_BASE_URL: `${falso}/generativelanguage.googleapis.com/v1beta/openai`,
        AI_API_KEY: "chave-falsa",
        AI_MODEL: "modelo-principal",
        AI2_BASE_URL: `${falso}/segunda/v1`,
        AI2_API_KEY: "chave-falsa",
        AI2_MODEL: "modelo-reserva",
    });
    admin = await app.criarAdmin();
});
after(async () => {
    await app?.parar();
    servidor?.close();
});
beforeEach(() => {
    pedidos = [];
    foraDoAr = [];
    decisao = { choice: "indefinido", confidence: 0.9 };
});

const deTexto = () => pedidos.filter((p) => p.tipo === "texto");

async function novaConversa(texto = "Quero uma cozinha") {
    const telefone = novoTelefone();
    await app.clienteEscreve(telefone, texto);
    const { id } = await app.buscarContato(telefone);
    return { telefone, id };
}

const abrirConversa = async (id) =>
    (await app.pedir("GET", `/api/contacts/${id}/ia`, undefined, admin.cookie)).corpo;
const analisePronta = (id) =>
    esperar(async () => {
        const analise = await abrirConversa(id);
        return analise?.status === "pronta" && analise;
    }, "a análise ficar pronta");
const classificar = async (id) =>
    (await app.pedir("POST", `/api/contacts/${id}/temperatura/ia`, {}, admin.cookie)).corpo;

test("a sugestão só é pedida quando a conversa é aberta, e uma vez só", async () => {
    const { id, telefone } = await novaConversa();
    assert.equal(deTexto().length, 0);

    const analise = await analisePronta(id);
    assert.equal(analise.sugestao, ANALISE.sugestao);
    assert.equal(analise.fonte, "ia");
    await abrirConversa(id);
    assert.equal(deTexto().length, 1);

    // Nada é enviado ao cliente sem o atendente aprovar
    const mensagens = await app.buscarMensagens(telefone);
    assert.ok(mensagens.every((m) => m.direction === "in"));
});

test("a próxima análise envia o resumo anterior, e não a conversa inteira", async () => {
    const { id, telefone } = await novaConversa("Mensagem 1");
    for (let i = 2; i <= 8; i++) await app.clienteEscreve(telefone, `Mensagem ${i}`);
    await analisePronta(id);
    await app.clienteEscreve(telefone, "Mensagem 9");
    await analisePronta(id);

    const pergunta = deTexto().at(-1).corpo.messages.at(-1).content;
    assert.ok(pergunta.includes(ANALISE.resumo));
    assert.ok(pergunta.includes("Mensagem 9"));
    assert.ok(!pergunta.includes("Mensagem 1\n"));
});

test("a cada mensagem do cliente, a IA decide a temperatura do lead", async () => {
    decisao = { choice: "quente", confidence: 0.92 };
    const { telefone } = await novaConversa("Quero fechar hoje");
    const contato = await esperar(async () => {
        const atual = await app.buscarContato(telefone);
        return atual.temperature === "quente" && atual;
    }, "a IA classificar o lead");
    assert.equal(Number(contato.temperature_confidence), 0.92);
    assert.equal(contato.temperature_source, "ia");
});

test("com pouca certeza, a temperatura não muda", async () => {
    const { id, telefone } = await novaConversa();
    decisao = { choice: "morno", confidence: 0.8 };
    assert.equal((await classificar(id)).decidiu, true);
    decisao = { choice: "frio", confidence: 0.4 };
    assert.equal((await classificar(id)).decidiu, false);
    assert.equal((await app.buscarContato(telefone)).temperature, "morno");
});

test("a escolha manual da equipe prevalece sobre a IA", async () => {
    const { id, telefone } = await novaConversa();
    await app.pedir("PATCH", `/api/contacts/${id}`, { temperature: "frio" }, admin.cookie);

    decisao = { choice: "quente", confidence: 0.99 };
    const { classificarPelaIa } = await import("../src/leads.js");
    const { pool } = await import("../src/db.js");
    try {
        assert.equal(await classificarPelaIa(id, "quente", 0.99), null);
    } finally {
        await pool.end();
    }
    const contato = await app.buscarContato(telefone);
    assert.equal(contato.temperature, "frio");
    assert.equal(contato.temperature_source, "manual");
});

// Os dois últimos ficam no fim: um serviço que falha fica 5 minutos em pausa
test("quando a primeira IA falha, a segunda responde", async () => {
    foraDoAr = ["gemini"];
    const { id } = await novaConversa();
    const analise = await analisePronta(id);
    assert.equal(analise.fonte, "ia");
    assert.equal(analise.modelo, "modelo-reserva");
});

test("sem nenhuma IA, a sugestão sai por palavras-chave", async () => {
    foraDoAr = ["gemini", "segunda"];
    const { id } = await novaConversa("Quanto custa um armário?");
    const analise = await analisePronta(id);
    assert.equal(analise.fonte, "regras");
    assert.equal(analise.intencao, "orcamento");
    assert.match(analise.sugestao, /orçamento/);
    assert.match(analise.aviso, /IA indisponível/);
});
