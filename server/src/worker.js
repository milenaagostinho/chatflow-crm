import { Worker, UnrecoverableError } from "bullmq";
import {
    NOME_FILA,
    NOME_FILA_ANALISES,
    NOME_FILA_TEMPERATURAS,
    NOME_FILA_TRANSCRICAO,
    filaAnalises,
    filaTemperaturas,
    filaTranscricao,
} from "./queue.js";
import { criarConexaoRedis } from "./redis.js";
import { pool } from "./db.js";
import { salvarMensagemEntrada } from "./messages.js";
import { avisarNovaMensagem } from "./avisos.js";
import {
    guardarTranscricao,
    processarAnalise,
    processarNovaMensagem,
} from "./analises.js";
import { buscarAudio } from "./midia.js";
import { processarTemperatura } from "./temperatura.js";
import { transcrever } from "./transcricao.js";

const worker = new Worker(
    NOME_FILA,
    async (tarefa) => {
        const resultado = await salvarMensagemEntrada(tarefa.data);
        if (!resultado.duplicada) {
            avisarNovaMensagem(resultado);
            await processarNovaMensagem(resultado.mensagem);
        }
        return { duplicada: resultado.duplicada };
    },
    {
        connection: criarConexaoRedis(),
        concurrency: Number(process.env.WORKER_CONCURRENCY) || 20,
    },
);

const transcritor = new Worker(
    NOME_FILA_TRANSCRICAO,
    async (tarefa) => {
        const { midiaId } = tarefa.data;
        const audio = await buscarAudio(midiaId);
        if (!audio) return; // a mensagem foi apagada
        try {
            const texto = await transcrever(audio);
            await guardarTranscricao(midiaId, { status: "pronta", texto });
        } catch (err) {
            const desistir =
                err.definitivo ||
                tarefa.attemptsMade + 1 >= tarefa.opts.attempts;
            if (!desistir) throw err;
            await guardarTranscricao(midiaId, {
                status: "erro",
                erro: err.message,
            });
            throw new UnrecoverableError(err.message);
        }
    },
    { connection: criarConexaoRedis(), concurrency: 3 },
);
transcritor.on("failed", (tarefa, err) =>
    console.error(
        `✖ transcrição ${tarefa?.data.midiaId} tentativa ${tarefa?.attemptsMade}: ${err.message}`,
    ),
);
transcritor.on("error", (err) => console.error("Transcritor:", err.message));

const analista = new Worker(
    NOME_FILA_ANALISES,
    (tarefa) => processarAnalise(tarefa.data),
    { connection: criarConexaoRedis(), concurrency: 3 },
);
analista.on("failed", (tarefa, err) =>
    console.error(`✖ análise ${tarefa?.data.contatoId}: ${err.message}`),
);
analista.on("error", (err) => console.error("Analista:", err.message));

const classificador = new Worker(
    NOME_FILA_TEMPERATURAS,
    async (tarefa) => {
        try {
            await processarTemperatura(tarefa.data);
        } catch (err) {
            // Chave errada ou conteúdo recusado: tentar de novo não resolve
            throw err.definitivo ? new UnrecoverableError(err.message) : err;
        }
    },
    { connection: criarConexaoRedis(), concurrency: 5 },
);
classificador.on("failed", (tarefa, err) =>
    console.error(`✖ temperatura ${tarefa?.data.contatoId}: ${err.message}`),
);
classificador.on("error", (err) => console.error("Classificador:", err.message));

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
    await Promise.all([
        worker.close(),
        transcritor.close(),
        analista.close(),
        classificador.close(),
    ]);
    await Promise.all([
        filaTranscricao.close(),
        filaAnalises.close(),
        filaTemperaturas.close(),
    ]);
    await pool.end();
    process.exit(0);
}
process.on("SIGTERM", desligar);
process.on("SIGINT", desligar);
