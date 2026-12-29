// O que chega às telas abertas, sem recarregar
import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { io } from "socket.io-client";
import { iniciar, novoTelefone } from "./ajuda.js";

let app, admin;
const abertos = [];
before(async () => {
    app = await iniciar();
    admin = await app.criarAdmin();
});
after(async () => {
    abertos.forEach((socket) => socket.close());
    await app?.parar();
});

function conectar(cookie) {
    const socket = io(app.endereco, {
        transports: ["websocket"],
        forceNew: true,
        extraHeaders: cookie ? { Cookie: cookie } : {},
    });
    abertos.push(socket);
    return socket.timeout(5000);
}

// Falha em vez de esperar para sempre
const proximo = async (socket, evento) =>
    (await once(socket, evento, { signal: AbortSignal.timeout(5000) }))[0];

test("a mensagem do cliente chega ao CRM, e a resposta chega ao cliente", async () => {
    const telefone = novoTelefone();
    const crm = conectar(admin.cookie);
    const cliente = conectar();
    assert.equal((await crm.emitWithAck("crm:entrar")).ok, true);
    const entrada = await cliente.emitWithAck("simulador:entrar", telefone);
    assert.equal(entrada.empresaOnline, true);

    const [noCrm] = await Promise.all([
        proximo(crm, "mensagem:nova"),
        app.clienteEscreve(telefone, "Oi"),
    ]);
    assert.equal(noCrm.mensagem.body, "Oi");
    assert.equal(noCrm.contato.phone, telefone);

    const lidas = proximo(cliente, "mensagens:lidas");
    const resposta = proximo(cliente, "mensagem:nova");
    await app.pedir(
        "POST",
        `/api/contacts/${noCrm.contato.id}/messages`,
        { text: "Olá!" },
        admin.cookie,
    );
    assert.equal((await resposta).mensagem.body, "Olá!");
    assert.equal((await lidas).ateId, Number(noCrm.mensagem.id));
});

test("sem login, ninguém entra na sala do CRM nem recebe as mensagens", async () => {
    const intruso = conectar();
    const recebidas = [];
    intruso.on("mensagem:nova", (dados) => recebidas.push(dados));
    const entrada = await intruso.emitWithAck("crm:entrar");
    assert.deepEqual(entrada, { ok: false, semSessao: true });

    // O aviso chega ao CRM, então já teria chegado ao intruso também
    const crm = conectar(admin.cookie);
    await crm.emitWithAck("crm:entrar");
    await Promise.all([
        proximo(crm, "mensagem:nova"),
        app.clienteEscreve(novoTelefone(), "Segredo"),
    ]);
    await intruso.emitWithAck("crm:entrar"); // uma ida e volta a mais
    assert.deepEqual(recebidas, []);
});

test("um cliente não recebe as mensagens de outro", async () => {
    const [ana, bia] = [novoTelefone(), novoTelefone()];
    const celularDaAna = conectar();
    const celularDaBia = conectar();
    await celularDaAna.emitWithAck("simulador:entrar", ana);
    await celularDaBia.emitWithAck("simulador:entrar", bia);
    const daBia = [];
    celularDaBia.on("mensagem:nova", ({ mensagem }) => daBia.push(mensagem.body));

    await Promise.all([
        proximo(celularDaAna, "mensagem:nova"),
        app.clienteEscreve(ana, "Sou a Ana"),
    ]);
    await Promise.all([
        proximo(celularDaBia, "mensagem:nova"),
        app.clienteEscreve(bia, "Sou a Bia"),
    ]);
    assert.deepEqual(daBia, ["Sou a Bia"]);
});

test("o digitando do cliente aparece no CRM", async () => {
    const telefone = novoTelefone();
    const crm = conectar(admin.cookie);
    const cliente = conectar();
    await crm.emitWithAck("crm:entrar");
    await cliente.emitWithAck("simulador:entrar", telefone);
    const aviso = proximo(crm, "cliente:digitando");
    cliente.emit("simulador:digitando", { digitando: true });
    assert.deepEqual(await aviso, { telefone, digitando: true });
});
