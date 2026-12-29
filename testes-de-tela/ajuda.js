import { randomInt } from "node:crypto";
import { test as base, expect } from "@playwright/test";

export { expect };

export const ADMIN = { nome: "Rita Admin", usuario: "rita", senha: "senha-da-rita" };
export const ATENDENTE = { nome: "Caio Lima", usuario: "caio", senha: "senha-do-caio" };

// Sessões guardadas pelo primeiro-acesso.spec.js, para não fazer login em cada teste
export const sessaoDe = ({ usuario }) => `sessoes/${usuario}.json`;

export async function entrar(pagina, { usuario, senha }) {
    await pagina.getByLabel("Usuário").fill(usuario);
    await pagina.getByLabel("Senha", { exact: true }).fill(senha);
    await pagina.getByRole("button", { name: "Entrar" }).click();
}

// Cada pessoa usa um navegador separado, como na vida real.
//   abrir("/crm", { como: ADMIN })  -> uma página
//   novoCliente()                   -> o chat de um cliente novo, já conectado
export const test = base.extend({
    abrir: async ({ browser }, usar) => {
        const errosNaPagina = [];
        const contextos = [];

        await usar(async (caminho, { como, ...opcoes } = {}) => {
            const contexto = await browser.newContext({
                ...base.info().project.use,
                ...(como ? { storageState: sessaoDe(como) } : {}),
                ...opcoes,
            });
            contextos.push(contexto);
            const pagina = await contexto.newPage();
            pagina.on("pageerror", (erro) => errosNaPagina.push(erro.message));
            await pagina.goto(caminho);
            return pagina;
        });

        for (const contexto of contextos) await contexto.close();
        // A tela pode parecer certa e ainda ter quebrado por dentro
        expect(errosNaPagina, "erros de JavaScript nas telas").toEqual([]);
    },

    novoCliente: async ({ abrir }, usar) => {
        await usar(async (primeiroNome = "Ana", opcoes) => {
            const numero = String(randomInt(10_000_000, 99_999_999));
            const nome = `${primeiroNome} ${numero}`; // único, para achar na lista
            const pagina = await abrir("/simulador", opcoes);
            await pagina.getByLabel("Seu nome").fill(nome);
            await pagina.getByLabel("Seu telefone").fill(`119${numero}`);
            await pagina.getByRole("button", { name: "Conectar" }).click();
            const campo = pagina.getByLabel("Mensagem", { exact: true });
            await expect(campo).toBeVisible();

            const baloes = pagina.locator(".wa-mensagens .wa-balao");
            return {
                nome,
                pagina,
                campo,
                baloes,
                balao: (texto) => baloes.filter({ hasText: texto }),
                escrever: async (texto) => {
                    await campo.fill(texto);
                    await campo.press("Enter");
                    await expect(baloes.filter({ hasText: texto })).toBeVisible();
                },
            };
        });
    },
});

/* ---------- Atalhos do CRM ---------- */

export const itemDaLista = (crm, nome) =>
    crm.locator(".crm-item").filter({ hasText: nome });

export async function abrirConversa(crm, nome) {
    await itemDaLista(crm, nome).click();
    await expect(crm.getByLabel(`Abrir a ficha de ${nome}`)).toBeVisible();
}

export async function responder(crm, texto) {
    const campo = crm.locator(".crm-resposta");
    await campo.fill(texto);
    await campo.press("Enter");
}

export const menuDoCrm = (crm) =>
    crm.getByRole("navigation", { name: "Seções do CRM" });
