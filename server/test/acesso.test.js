// Login, sessão e o que cada permissão pode fazer
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { iniciar, novoTelefone } from "./ajuda.js";

let app, admin, atendente;
before(async () => {
    app = await iniciar();
});
after(() => app?.parar());

const entrar = (username, password) =>
    app.pedir("POST", "/api/login", { username, password });

async function novaConversa() {
    const telefone = novoTelefone();
    const mensagem = await app.clienteEscreve(telefone, "Oi");
    return { telefone, mensagem, ...(await app.buscarContato(telefone)) };
}

describe("login", () => {
    test("só a primeira pessoa cria a conta de admin", async () => {
        const criar = (username) =>
            app.pedir("POST", "/api/primeiro-acesso", {
                name: "Rita Admin",
                username,
                password: "senha-da-rita",
            });
        // Ao mesmo tempo, para conferir que duas pessoas não viram admin juntas
        const respostas = await Promise.all([criar("rita"), criar("bruno")]);
        assert.deepEqual(respostas.map((r) => r.status).sort(), [200, 409]);

        const certa = respostas.find((r) => r.status === 200);
        assert.equal(certa.corpo.usuario.role, "admin");
        assert.match(certa.cabecalhos.get("set-cookie"), /HttpOnly/);
        admin = { ...certa.corpo.usuario, cookie: certa.cookie };
        atendente = await app.criarAtendente(admin);
    });

    test("sem login, as rotas do CRM não respondem", async () => {
        const rotas = [
            ["GET", "/api/contacts"],
            ["GET", "/api/contacts/1/messages"],
            ["POST", "/api/contacts/1/messages"],
            ["GET", "/api/leads"],
            ["GET", "/api/funil"],
            ["GET", "/api/painel"],
            ["GET", "/api/tarefas"],
            ["GET", "/api/atendentes"],
            ["GET", "/api/notificacoes"],
            ["POST", "/api/midias"],
        ];
        for (const [metodo, rota] of rotas) {
            const { status } = await app.pedir(metodo, rota);
            assert.equal(status, 401, `${metodo} ${rota}`);
        }
        const falso = await app.pedir("GET", "/api/contacts", undefined, "sessao=falsa");
        assert.equal(falso.status, 401);
    });

    test("a senha é guardada embaralhada e nunca aparece nas respostas", async () => {
        const { rows } = await app.banco.query("SELECT password_hash FROM users");
        for (const { password_hash } of rows)
            assert.ok(!password_hash.includes("senha"));
        const { corpo } = await app.pedir("GET", "/api/atendentes", undefined, admin.cookie);
        assert.ok(!JSON.stringify(corpo).includes("hash"));
    });

    test("depois de 10 senhas erradas, o usuário espera", async () => {
        const alvo = await app.criarAtendente(admin);
        for (let i = 0; i < 10; i++)
            assert.equal((await entrar(alvo.username, "senha-errada")).status, 400);
        assert.equal((await entrar(alvo.username, alvo.password)).status, 429);
        // Os outros continuam entrando
        assert.equal((await entrar(atendente.username, atendente.password)).status, 200);
    });

    test("sair encerra a sessão", async () => {
        const { cookie } = await entrar(atendente.username, atendente.password);
        await app.pedir("POST", "/api/sair", undefined, cookie);
        const { status } = await app.pedir("GET", "/api/contacts", undefined, cookie);
        assert.equal(status, 401);
    });
});

describe("permissões", () => {
    test("o atendente não gerencia a equipe nem apaga conversas e contatos", async () => {
        const { id } = await novaConversa();
        const proibidas = [
            ["POST", "/api/atendentes", { name: "X", username: "xis", password: "12345678" }],
            ["PATCH", `/api/atendentes/${atendente.id}`, { role: "admin" }],
            ["PUT", `/api/atendentes/${admin.id}/senha`, { password: "12345678" }],
            ["DELETE", `/api/atendentes/${admin.id}`],
            ["DELETE", `/api/contacts/${id}/messages`],
            ["DELETE", `/api/contacts/${id}`],
        ];
        for (const [metodo, rota, corpo] of proibidas) {
            const { status } = await app.pedir(metodo, rota, corpo, atendente.cookie);
            assert.equal(status, 403, `${metodo} ${rota}`);
        }
    });

    test("o admin apaga a conversa, e o contato continua", async () => {
        const { id, telefone } = await novaConversa();
        const limpar = await app.pedir(
            "DELETE",
            `/api/contacts/${id}/messages`,
            undefined,
            admin.cookie,
        );
        assert.equal(limpar.status, 200);
        assert.equal((await app.buscarMensagens(telefone)).length, 0);
        assert.ok(await app.buscarContato(telefone));
    });

    test("o CRM nunca fica sem admin", async () => {
        const rota = `/api/atendentes/${admin.id}`;
        const rebaixar = await app.pedir("PATCH", rota, { role: "atendente" }, admin.cookie);
        const apagar = await app.pedir("DELETE", rota, undefined, admin.cookie);
        assert.deepEqual([rebaixar.status, apagar.status], [409, 409]);
    });

    test("trocar a senha de um atendente derruba a sessão aberta", async () => {
        const pessoa = await app.criarAtendente(admin);
        const { status } = await app.pedir(
            "PUT",
            `/api/atendentes/${pessoa.id}/senha`,
            { password: "outra-senha" },
            admin.cookie,
        );
        assert.equal(status, 204);
        const antiga = await app.pedir("GET", "/api/contacts", undefined, pessoa.cookie);
        assert.equal(antiga.status, 401);
        assert.equal((await entrar(pessoa.username, pessoa.password)).status, 400);
        assert.equal((await entrar(pessoa.username, "outra-senha")).status, 200);
    });

    test("apagar um atendente deixa as conversas dele sem responsável", async () => {
        const pessoa = await app.criarAtendente(admin);
        const { id, telefone } = await novaConversa();
        const responsavel = `/api/contacts/${id}/responsavel`;
        await app.pedir("PUT", responsavel, { atendenteId: pessoa.id }, admin.cookie);
        assert.equal((await app.buscarContato(telefone)).assigned_to, pessoa.id);

        await app.pedir("DELETE", `/api/atendentes/${pessoa.id}`, undefined, admin.cookie);
        assert.equal((await app.buscarContato(telefone)).assigned_to, null);
    });
});

describe("repassar conversas", () => {
    const naoLidas = async ({ cookie }) =>
        (await app.pedir("GET", "/api/notificacoes", undefined, cookie)).corpo.naoLidas;

    test("só quem recebe a conversa é notificado", async () => {
        const colega = await app.criarAtendente(admin, "Lia Colega");
        const { id } = await novaConversa();
        const repassar = (quem, para) =>
            app.pedir(
                "PUT",
                `/api/contacts/${id}/responsavel`,
                { atendenteId: para.id },
                quem.cookie,
            );

        // Assumir a própria conversa não gera aviso
        assert.equal((await repassar(atendente, atendente)).status, 200);
        assert.equal(await naoLidas(atendente), 0);

        const { corpo } = await repassar(atendente, colega);
        assert.equal(corpo.owner, "Lia Colega");
        assert.equal(await naoLidas(colega), 1);
        assert.equal(await naoLidas(atendente), 0);

        await app.pedir("POST", "/api/notificacoes/lidas", { contatoId: id }, colega.cookie);
        assert.equal(await naoLidas(colega), 0);
    });
});
