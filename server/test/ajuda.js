// Sobe a API e o worker de verdade, em um banco só de teste, e conversa com eles como as telas fazem
import { spawn } from "node:child_process";
import { randomInt, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import pg from "pg";

const RAIZ = new URL("..", import.meta.url);

// Os testes apagam todos os dados: nunca podem rodar no banco do CRM
function conferirBanco() {
    const nome = URL.parse(process.env.DATABASE_URL ?? "")?.pathname.slice(1);
    if (!nome?.endsWith("_teste") || !process.env.REDIS_URL)
        throw new Error(
            "Os testes precisam de um banco próprio, com nome terminado em _teste. Na raiz do projeto, rode: docker compose -f docker-compose.test.yml run --rm --build testes",
        );
}

async function portaLivre() {
    const servidor = createServer().listen(0);
    await once(servidor, "listening");
    const { port } = servidor.address();
    servidor.close();
    await once(servidor, "close");
    return port;
}

function rodar(arquivo, ambiente) {
    const processo = spawn(process.execPath, [arquivo], {
        cwd: RAIZ,
        env: { ...process.env, ...ambiente },
    });
    processo.saida = "";
    const guardar = (texto) => (processo.saida += texto);
    processo.stdout.on("data", guardar);
    processo.stderr.on("data", guardar);
    return processo;
}

// Repete até "conferir" devolver algo. O worker trabalha em segundo plano, então o resultado demora um pouco
export async function esperar(conferir, oQue, limiteMs = 10_000) {
    const fim = Date.now() + limiteMs;
    while (Date.now() < fim) {
        const valor = await conferir();
        if (valor) return valor;
        await new Promise((seguir) => setTimeout(seguir, 50));
    }
    throw new Error(`Esperou demais: ${oQue}`);
}

export async function iniciar(ambiente = {}) {
    conferirBanco();
    const banco = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const processos = [];

    async function parar() {
        for (const processo of processos) {
            if (processo.exitCode !== null) continue;
            processo.kill("SIGTERM");
            const demora = setTimeout(() => processo.kill("SIGKILL"), 5000);
            await once(processo, "exit");
            clearTimeout(demora);
        }
        await banco.end();
    }

    try {
        const migracao = rodar("src/migrate.js");
        const [codigo] = await once(migracao, "close");
        if (codigo) throw new Error(`A migração falhou:\n${migracao.saida}`);
        await banco.query("TRUNCATE users, contacts, media CASCADE");

        const porta = await portaLivre();
        const endereco = `http://localhost:${porta}`;
        // Sem IA, a não ser que o teste configure uma
        const semIa = { AI_BASE_URL: "", AI2_BASE_URL: "" };
        const api = rodar("src/api.js", { ...semIa, ...ambiente, PORT: porta });
        const worker = rodar("src/worker.js", { ...semIa, ...ambiente });
        processos.push(api, worker);

        await esperar(async () => {
            for (const p of processos)
                if (p.exitCode !== null) throw new Error(`Não subiu:\n${p.saida}`);
            const saude = await fetch(`${endereco}/health`).catch(() => null);
            return saude?.ok && worker.saida.includes("Worker pronto");
        }, "a API e o worker subirem").catch((erro) => {
            throw new Error(`${erro.message}\nAPI:\n${api.saida}\nWorker:\n${worker.saida}`);
        });

        return { endereco, banco, parar, ...criarAtalhos(endereco, banco) };
    } catch (erro) {
        await parar();
        throw erro;
    }
}

function criarAtalhos(endereco, banco) {
    // Devolve { status, corpo, cookie, cabecalhos }
    async function pedir(metodo, caminho, corpo, cookie) {
        const resposta = await fetch(endereco + caminho, {
            method: metodo,
            headers: {
                ...(corpo === undefined ? {} : { "Content-Type": "application/json" }),
                ...(cookie ? { Cookie: cookie } : {}),
            },
            body: corpo === undefined ? undefined : JSON.stringify(corpo),
        });
        const texto = await resposta.text();
        return {
            status: resposta.status,
            corpo: texto ? JSON.parse(texto) : null,
            cookie: resposta.headers.get("set-cookie")?.split(";")[0],
            cabecalhos: resposta.headers,
        };
    }

    const buscarContato = async (telefone) =>
        (await banco.query("SELECT * FROM contacts WHERE phone = $1", [telefone]))
            .rows[0];
    const buscarMensagens = async (telefone) =>
        (
            await banco.query(
                `SELECT m.* FROM messages m JOIN contacts c ON c.id = m.contact_id
                 WHERE c.phone = $1 ORDER BY m.sent_at, m.id`,
                [telefone],
            )
        ).rows;

    // O cliente escreve, e a função espera o worker gravar. Devolve a mensagem gravada
    async function clienteEscreve(telefone, texto, outros = {}) {
        const { status, corpo } = await pedir("POST", "/webhooks/whatsapp", {
            phone: telefone,
            name: "Ana Souza",
            text: texto,
            ...outros,
        });
        if (status !== 202)
            throw new Error(`O webhook recusou: ${JSON.stringify(corpo)}`);
        return esperar(
            async () =>
                (
                    await banco.query("SELECT * FROM messages WHERE external_id = $1", [
                        corpo.externalId,
                    ])
                ).rows[0],
            "o worker gravar a mensagem",
        );
    }

    async function criarAdmin() {
        const conta = { name: "Rita Admin", username: "rita", password: "senha-da-rita" };
        const { corpo, cookie } = await pedir("POST", "/api/primeiro-acesso", conta);
        return { ...conta, id: corpo.usuario.id, cookie };
    }

    async function criarAtendente(admin, nome = "Caio Atendente") {
        const conta = {
            name: nome,
            username: `atendente-${randomUUID().slice(0, 8)}`,
            password: "senha-do-atendente",
        };
        const novo = await pedir("POST", "/api/atendentes", conta, admin.cookie);
        const { cookie } = await pedir("POST", "/api/login", conta);
        return { ...conta, id: novo.corpo.id, cookie };
    }

    return {
        pedir,
        buscarContato,
        buscarMensagens,
        clienteEscreve,
        criarAdmin,
        criarAtendente,
    };
}

// Cada teste usa um cliente novo, para um não interferir no outro
export const novoTelefone = () => `55119${randomInt(10_000_000, 99_999_999)}`;
