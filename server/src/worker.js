import { Worker } from "bullmq";
import { NOME_FILA } from "./queue.js";
import { criarConexaoRedis } from "./redis.js";
import { pool } from "./db.js";
import { salvarMensagemEntrada } from "./messages.js";
import { avisarNovaMensagem } from "./avisos.js";

const worker = new Worker(
    NOME_FILA,
    async (tarefa) => {
        const resultado = await salvarMensagemEntrada(tarefa.data);
        if (!resultado.duplicada) avisarNovaMensagem(resultado);
        return { duplicada: resultado.duplicada };
    },
    {
        connection: criarConexaoRedis(),
        concurrency: Number(process.env.WORKER_CONCURRENCY) || 20,
    },
);

worker.on("ready", () => console.log("Worker pronto, esperando mensagens..."));
worker.on("completed", (tarefa, resultado) =>
    console.log(
        `✔ ${tarefa.id}${resultado.duplicada ? " (duplicada, ignorada)" : ""}`,
    ),
);
worker.on("failed", (tarefa, err) =>
    console.error(
        `✖ ${tarefa?.id} tentativa ${tarefa?.attemptsMade}: ${err.message}`,
    ),
);
worker.on("error", (err) => console.error("Worker:", err.message));

async function desligar() {
    console.log("Desligando o worker...");
    await worker.close();
    await pool.end();
    process.exit(0);
}
process.on("SIGTERM", desligar);
process.on("SIGINT", desligar);
