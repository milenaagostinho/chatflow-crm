// O cliente no simulador e o atendente no CRM, ao mesmo tempo e sem recarregar
import { readFile } from "node:fs/promises";
import { ADMIN, abrirConversa, expect, itemDaLista, responder, test } from "./ajuda.js";

test("cliente e atendente conversam em tempo real", async ({ abrir, novoCliente }) => {
    const crm = await abrir("/crm", { como: ADMIN });
    const cliente = await novoCliente();

    await cliente.escrever("Vocês fazem cozinha planejada?");
    await expect(itemDaLista(crm, cliente.nome)).toContainText("Vocês fazem cozinha planejada?");
    await abrirConversa(crm, cliente.nome);
    await expect(crm.locator(".crm-balao.deles")).toContainText("Vocês fazem cozinha planejada?");
    // O atendente abriu a conversa: ✓✓ azul para o cliente
    await expect(cliente.pagina.locator(".wa-balao .wa-estado.lida")).toBeVisible();

    await responder(crm, "Fazemos, sim!");
    await expect(cliente.balao("Fazemos, sim!")).toBeVisible();
    await expect(crm.getByRole("radio", { name: "Em atendimento" })).toBeChecked();

    await cliente.pagina.reload();
    await expect(cliente.baloes).toHaveCount(2);
});

test("o digitando aparece dos dois lados", async ({ abrir, novoCliente }) => {
    const cliente = await novoCliente();
    await cliente.escrever("Oi");
    const crm = await abrir("/crm", { como: ADMIN });
    await abrirConversa(crm, cliente.nome);
    const cabecalho = crm.getByLabel(`Abrir a ficha de ${cliente.nome}`);
    await expect(cabecalho).toContainText("online");

    await cliente.campo.pressSequentially("Quero");
    await expect(cabecalho).toContainText("digitando");
    await crm.locator(".crm-resposta").pressSequentially("Claro");
    await expect(cliente.pagina.locator(".wa-perfil:visible")).toContainText("digitando");
});

test("a mensagem editada mostra o texto original no CRM", async ({ abrir, novoCliente }) => {
    const cliente = await novoCliente();
    await cliente.escrever("Tem 2 metros");
    const crm = await abrir("/crm", { como: ADMIN });
    await abrirConversa(crm, cliente.nome);

    const balao = cliente.baloes.first();
    await balao.hover();
    await balao.getByLabel("Opções da mensagem").click();
    await balao.getByRole("button", { name: "Editar" }).click();
    const correcao = cliente.pagina.getByLabel("Texto corrigido");
    await expect(correcao).toHaveValue("Tem 2 metros");
    await correcao.fill("Tem 3 metros");
    await correcao.press("Enter");

    await expect(balao).toContainText("Tem 3 metros");
    await expect(balao).toContainText("Editada");
    const noCrm = crm.locator(".crm-balao.deles");
    await expect(noCrm).toContainText("Tem 3 metros");
    await expect(noCrm.locator(".crm-caixa")).toContainText("Tem 2 metros");
});

test("a reação do cliente aparece no CRM, e clicar nela tira", async ({ abrir, novoCliente }) => {
    const cliente = await novoCliente();
    await cliente.escrever("Oi");
    const crm = await abrir("/crm", { como: ADMIN });
    await abrirConversa(crm, cliente.nome);
    await responder(crm, "Seu projeto ficou pronto");

    const balao = cliente.balao("Seu projeto ficou pronto");
    await balao.hover();
    await balao.getByLabel("Reagir à mensagem").click();
    await balao.getByLabel("Reagir com ❤️").click();
    const reacaoNoCrm = crm.getByLabel("reagiu com ❤️");
    await expect(reacaoNoCrm).toBeVisible();

    await balao.locator(".wa-reacao").click();
    await expect(reacaoNoCrm).toHaveCount(0);
});

test("a barra traz as respostas rápidas, com o nome do cliente", async ({ abrir, novoCliente }) => {
    const cliente = await novoCliente("Zilda");
    await cliente.escrever("Oi");
    const crm = await abrir("/crm", { como: ADMIN });
    await abrirConversa(crm, cliente.nome);

    const campo = crm.locator(".crm-resposta");
    await campo.pressSequentially("/obr");
    await expect(crm.getByRole("listbox", { name: "Respostas rápidas" })).toBeVisible();
    await campo.press("Enter");
    await expect(campo).toHaveValue(/^Obrigado pelo contato, Zilda/);
    await campo.press("Enter");
    await expect(cliente.balao("Obrigado pelo contato, Zilda")).toBeVisible();
});

test("o documento do cliente chega inteiro ao CRM", async ({ abrir, novoCliente }) => {
    const cliente = await novoCliente();
    const conteudo = "%PDF-1.4 planta da cozinha";
    await cliente.pagina.locator('input[aria-label="Escolher documento"]').setInputFiles({
        name: "planta.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(conteudo),
    });
    await cliente.pagina.getByLabel("Enviar arquivo").click();

    const crm = await abrir("/crm", { como: ADMIN });
    await abrirConversa(crm, cliente.nome);
    const arquivo = crm.locator(".crm-balao.deles .midia-arquivo");
    await expect(arquivo).toContainText("planta.pdf");
    const [baixado] = await Promise.all([crm.waitForEvent("download"), arquivo.click()]);
    expect(await readFile(await baixado.path(), "utf8")).toBe(conteudo);
});

test("o áudio do cliente chega ao CRM com a transcrição", async ({ abrir, novoCliente }) => {
    const crm = await abrir("/crm", { como: ADMIN });
    const cliente = await novoCliente();
    await cliente.pagina.getByLabel("Gravar áudio").click();
    await cliente.pagina.waitForTimeout(1500); // grava um pouco
    await cliente.pagina.getByLabel("Enviar áudio").click();

    await abrirConversa(crm, cliente.nome);
    const balao = crm.locator(".crm-balao.deles");
    await expect(balao.locator(".midia-audio")).toBeVisible();
    await expect(balao.locator(".crm-caixa")).toContainText("Quero uma cozinha planejada");
});
