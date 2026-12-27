import { emTransacao } from "./db.js";
import { COLUNAS_CONTATO } from "./contacts.js";
import { COLUNAS_MENSAGEM, previaDaMensagem } from "./midia.js";

export function salvarMensagemEntrada({
    externalId,
    phone,
    name,
    text,
    sentAt,
    mediaId,
}) {
    return emTransacao(async (db) => {
        const {
            rows: [contato],
        } = await db.query(
            `INSERT INTO contacts (phone, name)
       VALUES ($1, $2)
       ON CONFLICT (phone) DO UPDATE SET
         name = CASE
           WHEN contacts.name_locked THEN contacts.name
           WHEN contacts.last_message_at IS NULL OR $3 >= contacts.last_message_at
           THEN EXCLUDED.name ELSE contacts.name END,
         updated_at = now()
       RETURNING id`,
            [phone, name, sentAt],
        );

        const {
            rows: [inserida],
        } = await db.query(
            `INSERT INTO messages (contact_id, direction, body, external_id, sent_at)
       VALUES ($1, 'in', $2, $3, $4)
       ON CONFLICT (external_id) DO NOTHING
       RETURNING id`,
            [contato.id, text, externalId, sentAt],
        );
        if (!inserida) return { duplicada: true };

        if (mediaId) {
            const { rowCount } = await db.query(
                `UPDATE media SET message_id = $2,
           transcription_status = CASE WHEN kind = 'audio' THEN 'pendente' END
         WHERE id = $1 AND message_id IS NULL`,
                [mediaId, inserida.id],
            );
            if (!rowCount) throw new Error("arquivo da mensagem não encontrado");
        }
        const {
            rows: [mensagem],
        } = await db.query(
            `SELECT ${COLUNAS_MENSAGEM} FROM messages m WHERE m.id = $1`,
            [inserida.id],
        );

        const {
            rows: [contatoAtualizado],
        } = await db.query(
            `UPDATE contacts SET
         unread_count = unread_count + 1,
         last_message_preview = CASE
           WHEN last_message_at IS NULL OR $2 >= last_message_at THEN left($3, 120)
           ELSE last_message_preview END,
         last_message_at = GREATEST(COALESCE(last_message_at, $2), $2),
         status = CASE WHEN status = 'fechado' THEN 'novo' ELSE status END,
         updated_at = now()
       WHERE id = $1
       RETURNING ${COLUNAS_CONTATO}`,
            [contato.id, sentAt, previaDaMensagem(mensagem)],
        );

        return { duplicada: false, mensagem, contato: contatoAtualizado };
    });
}

export function salvarMensagemSaida(contatoId, texto) {
    const enviadoEm = new Date();
    return emTransacao(async (db) => {
        const {
            rows: [contato],
        } = await db.query(
            `UPDATE contacts SET
         unread_count = 0,
         last_message_preview = CASE
           WHEN last_message_at IS NULL OR $2 >= last_message_at THEN left($3, 120)
           ELSE last_message_preview END,
         last_message_at = GREATEST(COALESCE(last_message_at, $2), $2),
         status = CASE WHEN status = 'novo' THEN 'em_atendimento' ELSE status END,
         updated_at = now()
       WHERE id = $1
       RETURNING ${COLUNAS_CONTATO}`,
            [contatoId, enviadoEm, texto],
        );
        if (!contato) return null;

        const {
            rows: [mensagem],
        } = await db.query(
            `INSERT INTO messages (contact_id, direction, body, sent_at)
       VALUES ($1, 'out', $2, $3)
       RETURNING *`,
            [contatoId, texto, enviadoEm],
        );
        return { mensagem, contato };
    });
}

export function apagarMensagem(contatoId, mensagemId) {
  return emTransacao(async (db) => {
    const { rowCount } = await db.query(
      'DELETE FROM messages WHERE id = $1 AND contact_id = $2', [mensagemId, contatoId]);
    if (!rowCount) return null;

    // Qual é a mensagem mais recente que sobrou?
    const { rows: [ultima] } = await db.query(
      `SELECT ${COLUNAS_MENSAGEM} FROM messages m WHERE contact_id = $1
        ORDER BY sent_at DESC, id DESC LIMIT 1`, [contatoId]);

    // Sem mensagens, a conversa some da lista, mas o contato continua cadastrado
    const { rows: [contato] } = await db.query(
      `UPDATE contacts SET last_message_at = $2, last_message_preview = left($3, 120),
        unread_count = CASE WHEN $2::timestamptz IS NULL THEN 0 ELSE unread_count END, updated_at = now()
        WHERE id = $1
        RETURNING ${COLUNAS_CONTATO}`,
      [contatoId, ultima?.sent_at ?? null, ultima ? previaDaMensagem(ultima) : null]);
    return { contato };
  });
}