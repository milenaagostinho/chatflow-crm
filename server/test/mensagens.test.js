// O caminho da mensagem: webhook, fila, worker e banco
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { randomUUID } from "node:crypto";
import { esperar, iniciar, novoTelefone } from "./ajuda.js";

let app, admin;
before(async () => {
    app = await iniciar();
    admin = await app.criarAdmin();
});
after(() => app?.parar());

const minutosAtras = (minutos) =>
    new Date(Date.now() - minutos * 60_000).toISOString();

describe("receber mensagens", () => {
    test("a mensagem do cliente é gravada e cria o contato", async () => {
        const telefone = novoTelefone();
        await app.clienteEscreve(telefone, "Vocês fazem cozinha planejada?");

        const contato = await app.buscarContato(telefone);
        assert.equal(contato.name, "Ana Souza");
        assert.equal(contato.status, "novo");
        assert.equal(contato.unread_count, 1);
        assert.equal(contato.last_message_preview, "Vocês fazem cozinha planejada?");
    });

    test("a mesma mensagem enviada várias vezes é gravada uma vez só", async () => {
        const telefone = novoTelefone();
        const externalId = randomUUID();
        const enviar = () => app.clienteEscreve(telefone, "Oi", { externalId });
        await Promise.all([enviar(), enviar(), enviar()]);
        await app.clienteEscreve(telefone, "Outra"); // passou por último na fila

        const mensagens = await app.buscarMensagens(telefone);
        assert.deepEqual(mensagens.map((m) => m.body).sort(), ["Oi", "Outra"]);
        assert.equal((await app.buscarContato(telefone)).unread_count, 2);
    });

    test("o banco recusa a repetida mesmo se a fila deixar passar", async () => {
        const { salvarMensagemEntrada } = await import("../src/messages.js");
        const { pool } = await import("../src/db.js");
        const dados = {
            externalId: randomUUID(),
            phone: novoTelefone(),
            name: "Ana Souza",
            text: "Oi",
            sentAt: new Date().toISOString(),
        };
        try {
            assert.equal((await salvarMensagemEntrada(dados)).duplicada, false);
            assert.equal((await salvarMensagemEntrada(dados)).duplicada, true);
        } finally {
            await pool.end();
        }
        assert.equal((await app.buscarMensagens(dados.phone)).length, 1);
        assert.equal((await app.buscarContato(dados.phone)).unread_count, 1);
    });

    test("uma mensagem antiga que chega atrasada não vira a última da conversa", async () => {
        const telefone = novoTelefone();
        await app.clienteEscreve(telefone, "Segunda", { sentAt: minutosAtras(1) });
        await app.clienteEscreve(telefone, "Primeira", { sentAt: minutosAtras(2) });

        const mensagens = await app.buscarMensagens(telefone);
        assert.deepEqual(mensagens.map((m) => m.body), ["Primeira", "Segunda"]);
        const contato = await app.buscarContato(telefone);
        assert.equal(contato.last_message_preview, "Segunda");
    });

    test("dados inválidos são recusados e não gravam nada", async () => {
        const telefone = novoTelefone();
        const certo = { phone: telefone, name: "Ana", text: "Oi" };
        const errados = [
            { ...certo, phone: "123" },
            { ...certo, name: "  " },
            { ...certo, text: "" },
            { ...certo, text: "a".repeat(4097) },
            { ...certo, sentAt: "ontem" },
            { ...certo, mediaId: randomUUID() },
        ];
        for (const corpo of errados) {
            const { status } = await app.pedir("POST", "/webhooks/whatsapp", corpo);
            assert.equal(status, 400, JSON.stringify(corpo).slice(0, 100));
        }
        assert.equal(await app.buscarContato(telefone), undefined);
    });
});

describe("responder pelo CRM", () => {
    test("a resposta chega ao cliente e a conversa passa para em atendimento", async () => {
        const telefone = novoTelefone();
        await app.clienteEscreve(telefone, "Oi");
        const { id } = await app.buscarContato(telefone);

        const { status } = await app.pedir(
            "POST",
            `/api/contacts/${id}/messages`,
            { text: "Olá, Ana!" },
            admin.cookie,
        );
        assert.equal(status, 201);

        const contato = await app.buscarContato(telefone);
        assert.equal(contato.status, "em_atendimento");
        assert.equal(contato.unread_count, 0);
        const { corpo } = await app.pedir(
            "GET",
            `/api/simulator/messages?phone=${telefone}`,
        );
        assert.deepEqual(
            corpo.mensagens.map((m) => [m.direction, m.body]),
            [["in", "Oi"], ["out", "Olá, Ana!"]],
        );
    });

    test("conversa fechada volta para novo quando o cliente escreve", async () => {
        const telefone = novoTelefone();
        await app.clienteEscreve(telefone, "Oi");
        const { id } = await app.buscarContato(telefone);
        await app.pedir("PATCH", `/api/contacts/${id}`, { status: "fechado" }, admin.cookie);
        assert.equal((await app.buscarContato(telefone)).status, "fechado");

        await app.clienteEscreve(telefone, "Voltei");
        assert.equal((await app.buscarContato(telefone)).status, "novo");
    });
});

describe("editar e reagir", () => {
    const editar = (mensagem, phone, text) =>
        app.pedir("PUT", `/webhooks/whatsapp/mensagens/${mensagem.external_id}`, {
            phone,
            text,
        });

    test("o cliente edita em até 5 minutos, e o texto original é guardado", async () => {
        const telefone = novoTelefone();
        const mensagem = await app.clienteEscreve(telefone, "Tem 2 metros", {
            sentAt: minutosAtras(4),
        });
        assert.equal((await editar(mensagem, telefone, "Tem 3 metros")).status, 200);
        assert.equal((await editar(mensagem, telefone, "Tem 4 metros")).status, 200);

        const [depois] = await app.buscarMensagens(telefone);
        assert.equal(depois.body, "Tem 4 metros");
        assert.equal(depois.original_body, "Tem 2 metros");
        assert.ok(depois.edited_at);
        const contato = await app.buscarContato(telefone);
        assert.equal(contato.last_message_preview, "Tem 4 metros");
    });

    test("depois de 5 minutos não dá mais para editar", async () => {
        const telefone = novoTelefone();
        const mensagem = await app.clienteEscreve(telefone, "Oi", {
            sentAt: minutosAtras(6),
        });
        assert.equal((await editar(mensagem, telefone, "Mudei")).status, 409);
        assert.equal((await app.buscarMensagens(telefone))[0].body, "Oi");
    });

    test("um cliente não edita nem reage na mensagem de outro", async () => {
        const telefone = novoTelefone();
        const mensagem = await app.clienteEscreve(telefone, "Oi");
        const outro = novoTelefone();
        assert.equal((await editar(mensagem, outro, "Invadi")).status, 404);
        const { status } = await app.pedir(
            "PUT",
            `/webhooks/whatsapp/reacoes/${mensagem.id}`,
            { phone: outro, emoji: "👍" },
        );
        assert.equal(status, 404);

        const [depois] = await app.buscarMensagens(telefone);
        assert.equal(depois.body, "Oi");
        assert.equal(depois.reaction, null);
    });

    test("a reação pode ser trocada e retirada, e só aceita emoji", async () => {
        const telefone = novoTelefone();
        const { id } = await app.clienteEscreve(telefone, "Oi");
        const reagir = async (emoji) => {
            const { status } = await app.pedir(
                "PUT",
                `/webhooks/whatsapp/reacoes/${id}`,
                { phone: telefone, emoji },
            );
            return [status, (await app.buscarMensagens(telefone))[0].reaction];
        };
        assert.deepEqual(await reagir("👍"), [200, "👍"]);
        assert.deepEqual(await reagir("❤️"), [200, "❤️"]);
        assert.deepEqual(await reagir("texto"), [400, "❤️"]);
        assert.deepEqual(await reagir(null), [200, null]);
    });
});

describe("anexos", () => {
    const enviarArquivo = (tipo, conteudo) =>
        fetch(`${app.endereco}/webhooks/whatsapp/midia`, {
            method: "POST",
            headers: { "Content-Type": tipo, "X-Nome-Arquivo": "planta.html" },
            body: conteudo,
        }).then((r) => r.json());

    test("o arquivo do cliente é entregue inteiro e só como download", async () => {
        const conteudo = "<script>alert(1)</script>";
        const midia = await enviarArquivo("text/html", conteudo);
        await app.clienteEscreve(novoTelefone(), "Segue a planta", {
            mediaId: midia.id,
        });

        const resposta = await fetch(`${app.endereco}/api/midias/${midia.id}`);
        assert.equal(await resposta.text(), conteudo);
        // Um HTML aberto na página poderia usar a sessão do atendente
        assert.match(resposta.headers.get("content-disposition"), /^attachment/);
        assert.equal(resposta.headers.get("content-type"), "application/octet-stream");
    });

    test("sem IA, o áudio chega e a transcrição aparece como erro", async () => {
        const midia = await enviarArquivo("audio/webm", "som");
        assert.equal(midia.tipo, "audio");
        await app.clienteEscreve(novoTelefone(), "", { mediaId: midia.id });
        const { rows } = await esperar(async () => {
            const resultado = await app.banco.query(
                "SELECT transcription_error FROM media WHERE id = $1 AND transcription_status = 'erro'",
                [midia.id],
            );
            return resultado.rowCount && resultado;
        }, "a transcrição terminar");
        assert.equal(rows[0].transcription_error, "IA não configurada");
    });
});
