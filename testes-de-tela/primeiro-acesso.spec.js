// Roda antes dos outros: começa com o banco vazio, cria a equipe pela tela e guarda as sessões
import pg from "pg";
import { ADMIN, ATENDENTE, entrar, expect, menuDoCrm, sessaoDe, test } from "./ajuda.js";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
    const endereco = process.env.DATABASE_URL ?? "";
    // Apaga tudo: nunca pode rodar no banco do CRM
    if (!endereco.endsWith("_teste"))
        throw new Error("Os testes precisam de um banco com nome terminado em _teste");
    const banco = new pg.Client({ connectionString: endereco });
    await banco.connect();
    await banco.query("TRUNCATE users, contacts, media CASCADE");
    await banco.end();
});

test("a primeira pessoa cria o administrador e cadastra um atendente", async ({ abrir }) => {
    const crm = await abrir("/crm");
    await expect(crm.getByText("Crie o acesso de administrador")).toBeVisible();
    await crm.getByLabel("Seu nome").fill(ADMIN.nome);
    await crm.getByLabel("Usuário").fill(ADMIN.usuario);
    await crm.getByLabel("Senha", { exact: true }).fill(ADMIN.senha);
    await crm.getByRole("button", { name: "Criar e entrar" }).click();

    await menuDoCrm(crm).getByRole("link", { name: "Atendentes" }).click();
    await crm.getByRole("button", { name: "Novo atendente" }).click();
    const janela = crm.getByRole("dialog");
    await janela.getByLabel("Nome").fill(ATENDENTE.nome);
    await janela.getByLabel("Usuário").fill(ATENDENTE.usuario);
    await janela.getByLabel("Senha inicial").fill(ATENDENTE.senha);
    await janela.getByRole("button", { name: "Cadastrar" }).click();
    await expect(crm.getByLabel(`Remover ${ATENDENTE.nome}`)).toBeVisible(); // já está na lista

    await crm.context().storageState({ path: sessaoDe(ADMIN) });
});

test("o atendente cadastrado entra, e a tela não oferece mais o primeiro acesso", async ({ abrir }) => {
    const crm = await abrir("/crm");
    await expect(crm.getByText("Entre no ChatFlow CRM")).toBeVisible();
    await entrar(crm, ATENDENTE);
    await expect(crm.getByLabel(`Conta de ${ATENDENTE.nome}`)).toBeVisible();
    await crm.context().storageState({ path: sessaoDe(ATENDENTE) });
});
