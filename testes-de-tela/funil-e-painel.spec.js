import { ADMIN, expect, test } from "./ajuda.js";

test("arrastar o cartão no funil muda a etapa do lead", async ({ abrir, novoCliente }) => {
    const cliente = await novoCliente();
    await cliente.escrever("Oi");
    const crm = await abrir("/crm#funil", { como: ADMIN });
    const cartaoEm = (etapa) =>
        crm
            .getByRole("region", { name: etapa })
            .locator(".funil-cartao")
            .filter({ hasText: cliente.nome });

    await cartaoEm("Novo lead").dragTo(crm.getByRole("region", { name: "Qualificado" }));
    await expect(cartaoEm("Qualificado")).toBeVisible();
    await crm.reload(); // ficou guardado
    await expect(cartaoEm("Qualificado")).toBeVisible();
    await expect(cartaoEm("Novo lead")).toHaveCount(0);
});

test("o cartão do funil abre o resumo e leva para a conversa", async ({ abrir, novoCliente }) => {
    const cliente = await novoCliente();
    await cliente.escrever("Quero trocar as janelas");
    const crm = await abrir("/crm#funil", { como: ADMIN });
    await crm.locator(".funil-cartao").filter({ hasText: cliente.nome }).click();

    const resumo = crm.getByRole("dialog", { name: `Resumo de ${cliente.nome}` });
    await expect(resumo).toContainText("Quero trocar as janelas");
    await resumo.getByRole("button", { name: "Ir para a conversa" }).click();
    await expect(crm.getByLabel(`Abrir a ficha de ${cliente.nome}`)).toBeVisible();
});

test("o painel soma a mensagem nova sem recarregar", async ({ abrir, novoCliente }) => {
    const cliente = await novoCliente();
    await cliente.escrever("Oi");
    const crm = await abrir("/crm#painel", { como: ADMIN });
    const resposta = await crm.request.get("/api/painel?dias=30");
    const { recebidas } = await resposta.json();

    // O rótulo e o número ficam no mesmo quadro
    const quadro = crm.locator(".entra").filter({ hasText: "Mensagens recebidas" }).first();
    const numero = quadro.locator(".text-3xl");
    await expect(numero).toHaveText(String(recebidas.atual));
    await cliente.escrever("Quero um armário");
    await expect(numero).toHaveText(String(recebidas.atual + 1));
});
