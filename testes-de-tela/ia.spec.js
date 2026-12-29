// A IA é o serviço falso de ia-falsa.mjs, que responde sempre igual
import { ADMIN, abrirConversa, expect, itemDaLista, test } from "./ajuda.js";

test("a sugestão da IA só é enviada quando o atendente aprova", async ({ abrir, novoCliente }) => {
    const cliente = await novoCliente();
    await cliente.escrever("Oi, tudo bem?");
    const crm = await abrir("/crm", { como: ADMIN });
    await abrirConversa(crm, cliente.nome);

    const painel = crm.getByRole("region", { name: "Sugestão da IA" });
    await crm.getByRole("button", { name: /^IA/ }).click(); // o nome muda quando a sugestão fica pronta
    await expect(painel).toContainText("Quer uma cozinha planejada.");
    const sugestao = painel.getByLabel("Resposta sugerida");
    await expect(sugestao).toHaveValue("Pode me passar as medidas?");
    await expect(cliente.baloes).toHaveCount(1); // nada foi enviado ainda

    await sugestao.fill("Quais são as medidas da cozinha?");
    await painel.getByRole("button", { name: "Enviar sugestão" }).click();
    await expect(cliente.balao("Quais são as medidas da cozinha?")).toBeVisible();
    await expect(cliente.baloes).toHaveCount(2);
});

test("o lead que pede orçamento fica quente sozinho", async ({ abrir, novoCliente }) => {
    const crm = await abrir("/crm", { como: ADMIN });
    const cliente = await novoCliente();
    await cliente.escrever("Quero um orçamento");
    await expect(itemDaLista(crm, cliente.nome)).toContainText("Quente");
});
