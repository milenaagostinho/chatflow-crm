import { ADMIN, ATENDENTE, abrirConversa, entrar, expect, itemDaLista, menuDoCrm, test } from "./ajuda.js";

test("senha errada mostra o aviso, a certa entra, e sair volta para o login", async ({ abrir }) => {
    const crm = await abrir("/crm");
    await entrar(crm, { ...ATENDENTE, senha: "senha-errada" });
    await expect(crm.getByRole("alert")).toContainText("incorretos");

    await entrar(crm, ATENDENTE);
    await crm.getByLabel(`Conta de ${ATENDENTE.nome}`).click();
    await crm.getByRole("menuitem", { name: "Sair" }).click();
    await crm.getByRole("alertdialog").getByRole("button", { name: "Sair" }).click();
    await expect(crm.getByText("Entre no ChatFlow CRM")).toBeVisible();

    await crm.reload();
    await expect(crm.getByText("Entre no ChatFlow CRM")).toBeVisible();
});

test("o atendente não vê a tela da equipe nem os botões de apagar", async ({ abrir, novoCliente }) => {
    const cliente = await novoCliente();
    await cliente.escrever("Oi");

    const admin = await abrir("/crm", { como: ADMIN });
    await abrirConversa(admin, cliente.nome);
    await expect(menuDoCrm(admin).getByRole("link", { name: "Atendentes" })).toBeVisible();
    await expect(admin.getByLabel("Apagar conversa")).toBeVisible();

    const atendente = await abrir("/crm", { como: ATENDENTE });
    await abrirConversa(atendente, cliente.nome);
    await expect(menuDoCrm(atendente).getByRole("link", { name: "Funil" })).toBeVisible();
    await expect(menuDoCrm(atendente).getByRole("link", { name: "Atendentes" })).toHaveCount(0);
    await expect(atendente.getByLabel("Apagar conversa")).toHaveCount(0);
});

test("quem recebe uma conversa é notificado no sininho e abre a conversa por ele", async ({ abrir, novoCliente }) => {
    const cliente = await novoCliente();
    await cliente.escrever("Oi");
    const admin = await abrir("/crm", { como: ADMIN });
    const atendente = await abrir("/crm", { como: ATENDENTE });
    await expect(itemDaLista(atendente, cliente.nome)).toBeVisible();

    await abrirConversa(admin, cliente.nome);
    await admin.getByRole("button", { name: "Repassar conversa" }).click();
    await admin.getByRole("menuitem", { name: ATENDENTE.nome }).click();

    await atendente.getByLabel("Notificações: 1 nova").click();
    await atendente
        .getByRole("dialog")
        .getByRole("button", { name: cliente.nome })
        .click();
    await expect(atendente.getByLabel(`Abrir a ficha de ${cliente.nome}`)).toContainText(
        `com ${ATENDENTE.nome}`,
    );
    await expect(atendente.getByLabel("Notificações", { exact: true })).toBeVisible();
});
