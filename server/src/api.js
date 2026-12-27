import { iniciarTempoReal } from "./realtime.js";
import express from "express";
import { randomUUID } from "node:crypto";
import { hostname } from 'node:os';
import { filaMensagens, filaTranscricao } from "./queue.js";
import { normalizarTelefone } from "./phone.js";
import { pool } from "./db.js";
import { crm } from "./crm.js";
import { respostas } from "./respostas.js";
import {
    receberMidia,
    entregarMidia,
    existeMidia,
    idDeMidiaValido,
} from "./midia.js";

function comTempoLimite(promessa, ms = 2000) {
    let timer;
    const limite = new Promise((_, rejeitar) => {
        timer = setTimeout(
            () => rejeitar(new Error("Serviço não respondeu a tempo")),
            ms,
        );
    });
    return Promise.race([promessa, limite]).finally(() => clearTimeout(timer));
}

const app = express();
app.use(receberMidia); // antes do leitor de JSON: um anexo .json também é só um arquivo
app.use(express.json({ limit: "100kb" }));

app.get("/health", async (req, res) => {
    const [fila] = await Promise.all([
        comTempoLimite(filaMensagens.getJobCounts("wait", "active", "failed")),
        comTempoLimite(pool.query("SELECT 1")),
    ]);
    res.json({ ok: true, servidor: hostname(), fila });
});

app.post("/webhooks/whatsapp", async (req, res) => {
    const { externalId, phone, name, text, sentAt, mediaId } = req.body ?? {};

    const telefone = normalizarTelefone(phone ?? "");
    const nome = typeof name === "string" ? name.trim() : "";
    const texto = typeof text === "string" ? text.trim() : "";
    const idExterno = externalId ?? randomUUID();
    const agora = new Date();
    let enviadoEm = sentAt ? new Date(sentAt) : agora;
    if (enviadoEm > agora) enviadoEm = agora;

    const erros = [];
    if (!telefone) erros.push("phone inválido");
    if (!nome || nome.length > 100)
        erros.push("name obrigatório (até 100 caracteres)");
    if ((!texto && !mediaId) || texto.length > 4096)
        erros.push("text obrigatório (até 4096 caracteres)");
    if (
        mediaId !== undefined &&
        !(idDeMidiaValido(mediaId) && (await existeMidia(mediaId)))
    )
        erros.push("mediaId inválido");
    if (typeof idExterno !== "string" || !/^[\w-]{1,100}$/.test(idExterno))
        erros.push("externalId inválido");
    if (Number.isNaN(enviadoEm.getTime())) erros.push("sentAt inválido");
    if (erros.length) return res.status(400).json({ erros });

    await comTempoLimite(
        filaMensagens.add(
            "entrada",
            {
                externalId: idExterno,
                phone: telefone,
                name: nome,
                text: texto,
                sentAt: enviadoEm.toISOString(),
                mediaId,
            },
            { jobId: `in-${idExterno}` }, 
        ),
    );

    res.status(202).json({ recebido: true, externalId: idExterno });
});

app.use("/api", entregarMidia);
app.use("/api", respostas);
app.use("/api", crm);

app.use((req, res) => res.status(404).json({ erros: ["Rota não encontrada"] }));

app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed")
        return res.status(400).json({ erros: ["JSON inválido"] });
    if (err.type === "entity.too.large")
        return res
            .status(413)
            .json({ erros: ["arquivo grande demais (até 16 MB)"] });
    console.error(err.message);
    res.status(503).json({ erros: ["Serviço indisponível, tente novamente"] });
});

const porta = Number(process.env.PORT) || 3001;
const servidor = app.listen(porta, () =>
    console.log(`API rodando em http://localhost:${porta}`),
);
const io = iniciarTempoReal(servidor);

process.on("SIGTERM", async () => {
    io.close();
    await filaMensagens.close();
    await filaTranscricao.close();
    await pool.end();
    process.exit(0);
});
