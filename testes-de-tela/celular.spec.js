import { ADMIN, expect, menuDoCrm, responder, itemDaLista, test } from "./ajuda.js";

const celular = { viewport: { width: 390, height: 780 }, hasTouch: true };

// Nada pode passar da largura da tela
const sobraDosLados = (pagina) =>
    pagina.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );

test("no celular, todas as telas do CRM cabem na largura", async ({ abrir }) => {
    const crm = await abrir("/crm", { como: ADMIN, ...celular });
    for (const tela of ["Conversas", "Contatos", "Funil", "Tarefas", "Painel"]) {
        await menuDoCrm(crm).getByRole("link", { name: tela }).click();
        await expect(menuDoCrm(crm).getByRole("link", { name: tela })).toHaveAttribute(
            "aria-current",
            "page",
        );
        await expect.poll(() => sobraDosLados(crm), { message: tela }).toBe(0);
    }
});

test("no celular, dá para atender uma conversa inteira", async ({ abrir, novoCliente }) => {
    const cliente = await novoCliente("Ana", celular);
    await cliente.escrever("Oi");
    expect(await sobraDosLados(cliente.pagina)).toBe(0);

    const crm = await abrir("/crm", { como: ADMIN, ...celular });
    await itemDaLista(crm, cliente.nome).click();
    await responder(crm, "Olá!");
    await expect(cliente.balao("Olá!")).toBeVisible();
    expect(await sobraDosLados(crm)).toBe(0);

    await crm.getByLabel("Voltar para as conversas").click();
    await expect(itemDaLista(crm, cliente.nome)).toBeVisible();
});

test("o modo escuro continua depois de recarregar", async ({ abrir }) => {
    const crm = await abrir("/crm", { como: ADMIN });
    await crm.getByLabel("Mudar para o modo escuro").click();
    await expect(crm.locator("html")).toHaveClass(/dark/);
    await crm.reload();
    await expect(crm.getByLabel("Mudar para o modo claro")).toBeVisible();
    await expect(crm.locator("html")).toHaveClass(/dark/);
});
