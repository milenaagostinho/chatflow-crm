import { Worker, UnrecoverableError } from "bullmq";
import { NOME_FILA, NOME_FILA_TRANSCRICAO, filaTranscricao } from "./queue.js";
import { criarConexaoRedis } from "./redis.js";
import { pool } from "./db.js";
import { salvarMensagemEntrada } from "./messages.js";
import { avisarNovaMensagem, avisarMensagemAtualizada } from "./avisos.js";
import { buscarAudio, salvarTranscricao } from "./midia.js";
import { iaDisponivel } from "./ia.js";
import { transcrever } from "./transcricao.js";

const worker = new Worker(
    NOME_FILA,
    async (tarefa) => {
        const resultado = await salvarMensagemEntrada(tarefa.data);
        if (!resultado.duplicada) {
            avisarNovaMensagem(resultado);
            const { midia } = resultado.mensagem;
            if (midia?.tipo === "audio") await pedirTranscricao(midia.id);
        }
        return { duplicada: resultado.duplicada };
    },
    {
        connection: criarConexaoRedis(),
        concurrency: Number(process.env.WORKER_CONCURRENCY) || 20,
    },
);

async function guardarTranscricao(midiaId, resultado) {
    const mensagem = await salvarTranscricao(midiaId, resultado);
    if (mensagem) avisarMensagemAtualizada(mensagem);
}

// A mensagem já foi salva: se a fila falhar, só a transcrição fica com erro
async function pedirTranscricao(midiaId) {
    if (!iaDisponivel())
        return guardarTranscricao(midiaId, {
            status: "erro",
            erro: "IA não configurada",
        });
    try {
        await filaTranscricao.add("transcrever", { midiaId });
    } catch (err) {
        console.error("Transcrição:", err.message);
        await guardarTranscricao(midiaId, {
            status: "erro",
            erro: "fila indisponível",
        });
    }
}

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
    await Promise.all([worker.close(), transcritor.close()]);
    await filaTranscricao.close();
    await pool.end();
    process.exit(0);
}
process.on("SIGTERM", desligar);
process.on("SIGINT", desligar);
