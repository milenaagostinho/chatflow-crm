// Áudios, fotos e anexos: recebe, guarda e entrega os arquivos.
import { Router, raw } from "express";
import { pool } from "./db.js";

export const TAMANHO_MAXIMO = 16 * 1024 * 1024;

// Só estes tipos abrem dentro da página. O resto é sempre baixado,
// para um arquivo do cliente (HTML, SVG...) nunca rodar no endereço do CRM.
const FOTOS = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

// Os desenhos ficam em web/src/figurinhas
export const FIGURINHAS = [
    "coelho",
    "pinguim",
    "sapo",
    "panda",
    "gato",
    "cachorro",
    "coruja",
    "raposa",
];

export const idDeMidiaValido = (id) => typeof id === "string" && UUID.test(id);

// Colunas de uma mensagem "m", com os dados do arquivo (sem o conteúdo)
export const COLUNAS_MENSAGEM = `m.id, m.contact_id, m.direction, m.body, m.external_id, m.sent_at,
  m.sticker, m.created_at AS delivered_at, m.read_at, m.edited_at, m.original_body, m.reaction,
  (SELECT json_build_object(
     'id', d.id, 'tipo', d.kind, 'nome', d.name, 'tamanho', d.size, 'duracao', d.duration,
     'transcricao', d.transcription, 'statusTranscricao', d.transcription_status,
     'erroTranscricao', d.transcription_error)
   FROM media d WHERE d.message_id = m.id) AS midia`;

function formatarDuracao(segundos) {
    const s = Math.round(segundos);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// Texto que aparece na lista de conversas
export function previaDaMensagem({ body, midia, sticker }) {
    if (sticker) return "💟 Figurinha";
    if (!midia) return body;
    if (midia.tipo === "foto") return `📷 ${body || "Foto"}`;
    if (midia.tipo === "arquivo") return `📎 ${body || midia.nome}`;
    return `🎤 ${body || "Áudio"}${midia.duracao ? ` (${formatarDuracao(midia.duracao)})` : ""}`;
}

// Como a mensagem é contada para a IA do resumo
export function textoParaIa({ body, midia, sticker }) {
    if (sticker) return `[enviou uma figurinha de ${sticker}]`;
    if (!midia) return body;
    const legenda = body ? ` ${body}` : "";
    if (midia.tipo === "foto") return `[enviou uma foto]${legenda}`;
    if (midia.tipo === "arquivo")
        return `[enviou o arquivo "${midia.nome}"]${legenda}`;
    return midia.transcricao
        ? `${midia.transcricao}${legenda}`
        : `[enviou um áudio sem transcrição]${legenda}`;
}

// Prende o arquivo à mensagem, dentro da mesma transação que a salva
export async function ligarMidia(db, midiaId, mensagemId) {
    const { rowCount } = await db.query(
        `UPDATE media SET message_id = $2,
           transcription_status = CASE WHEN kind = 'audio' THEN 'pendente' END
         WHERE id = $1 AND message_id IS NULL`,
        [midiaId, mensagemId],
    );
    if (!rowCount) throw new Error("arquivo da mensagem não encontrado");
}

export async function existeMidia(id) {
    const { rowCount } = await pool.query(
        "SELECT 1 FROM media WHERE id = $1",
        [id],
    );
    return rowCount > 0;
}

/* ---------- Transcrição ---------- */

export async function buscarAudio(id) {
    const {
        rows: [audio],
    } = await pool.query(
        "SELECT id, mime, name, data FROM media WHERE id = $1 AND kind = 'audio'",
        [id],
    );
    return audio ?? null;
}

// Guarda o resultado e devolve a mensagem atualizada (null se foi apagada no meio do caminho)
export async function salvarTranscricao(id, { status, texto, erro }) {
    const { rows: [linha] } = await pool.query(
        `UPDATE media SET transcription_status = $2, transcription = $3, transcription_error = $4
         WHERE id = $1 AND kind = 'audio' RETURNING message_id`,
        [id, status, texto ?? null, erro ?? null],
    );
    if (!linha?.message_id) return null;
    const { rows: [mensagem] } = await pool.query(
        `SELECT ${COLUNAS_MENSAGEM} FROM messages m WHERE m.id = $1`,
        [linha.message_id],
    );
    return mensagem ?? null;
}

/* ---------- Rotas ---------- */

function lerNome(cabecalho) {
    try {
        const nome = decodeURIComponent(cabecalho ?? "")
            .replace(/[\p{Cc}\p{Cf}/\\]/gu, "")
            .trim();
        return nome.slice(0, 200) || "arquivo";
    } catch {
        return "arquivo";
    }
}

// Recebe o arquivo puro no corpo; a mensagem que usa ele vem depois, no webhook
// (webhook, no caso do cliente, ou resposta do CRM, no caso do atendente)
export const receberMidia = Router().post(
    ["/webhooks/whatsapp/midia", "/api/midias"],
    raw({ type: () => true, limit: TAMANHO_MAXIMO }),
    async (req, res) => {
        if (!Buffer.isBuffer(req.body) || !req.body.length)
            return res.status(400).json({ erros: ["arquivo vazio"] });

        const tipo = (req.get("content-type") ?? "")
            .split(";")[0]
            .trim()
            .toLowerCase();
        const mime = /^[\w.+-]+\/[\w.+-]+$/.test(tipo)
            ? tipo
            : "application/octet-stream";
        const kind = FOTOS.includes(mime)
            ? "foto"
            : mime.startsWith("audio/")
              ? "audio"
              : "arquivo";
        const segundos = Number(req.get("x-duracao"));
        const duracao =
            kind === "audio" && segundos > 0 && segundos < 86400
                ? segundos
                : null;

        // Arquivos enviados cuja mensagem nunca chegou
        await pool.query(
            "DELETE FROM media WHERE message_id IS NULL AND created_at < now() - interval '1 day'",
        );
        const {
            rows: [midia],
        } = await pool.query(
            `INSERT INTO media (kind, mime, name, size, duration, data)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, kind AS tipo`,
            [
                kind,
                mime,
                lerNome(req.get("x-nome-arquivo")),
                req.body.length,
                duracao,
                req.body,
            ],
        );
        res.status(201).json(midia);
    },
);

export const entregarMidia = Router().get("/midias/:id", async (req, res) => {
    const {
        rows: [midia],
    } = idDeMidiaValido(req.params.id)
        ? await pool.query(
              "SELECT kind, mime, name, data FROM media WHERE id = $1",
              [req.params.id],
          )
        : { rows: [] };
    if (!midia)
        return res.status(404).json({ erros: ["arquivo não encontrado"] });

    const abreNaPagina = midia.kind !== "arquivo";
    if (!abreNaPagina || req.query.baixar === "1") res.attachment(midia.name);
    res.set({
        "Content-Type": abreNaPagina ? midia.mime : "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "private, max-age=86400",
        "Accept-Ranges": "bytes",
    });

    // O Safari só toca áudio se o servidor entregar em pedaços
    const total = midia.data.length;
    const pedacos = req.range(total);
    if (pedacos === -1)
        return res.status(416).set("Content-Range", `bytes */${total}`).end();
    if (Array.isArray(pedacos) && pedacos.type === "bytes" && pedacos.length === 1) {
        const [{ start, end }] = pedacos;
        return res
            .status(206)
            .set("Content-Range", `bytes ${start}-${end}/${total}`)
            .end(midia.data.subarray(start, end + 1));
    }
    res.end(midia.data);
});
