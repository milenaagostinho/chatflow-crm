import { emTransacao } from "./db.js";

export function salvarMensagemEntrada({
    externalId,
    phone,
    name,
    text,
    sentAt,
}) {
    return emTransacao(async (db) => {
        const {
            rows: [contato],
        } = await db.query(
            `INSERT INTO contacts (phone, name)
       VALUES ($1, $2)
       ON CONFLICT (phone) DO UPDATE SET
         name = CASE
           WHEN contacts.last_message_at IS NULL OR $3 >= contacts.last_message_at
           THEN EXCLUDED.name ELSE contacts.name END,
         updated_at = now()
       RETURNING id`,
            [phone, name, sentAt],
        );

        const {
            rows: [mensagem],
        } = await db.query(
            `INSERT INTO messages (contact_id, direction, body, external_id, sent_at)
       VALUES ($1, 'in', $2, $3, $4)
       ON CONFLICT (external_id) DO NOTHING
       RETURNING *`,
            [contato.id, text, externalId, sentAt],
        );
        if (!mensagem) return { duplicada: true };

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
       RETURNING *`,
            [contato.id, sentAt, text],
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
       RETURNING *`,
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
      `SELECT body, sent_at FROM messages WHERE contact_id = $1
        ORDER BY sent_at DESC, id DESC LIMIT 1`, [contatoId]);

    if (!ultima) {
      const { rows: [contato] } = await db.query(
        'DELETE FROM contacts WHERE id = $1 RETURNING id, phone', [contatoId]);
      return { contatoRemovido: true, contato };
    }

    const { rows: [contato] } = await db.query(
      `UPDATE contacts SET last_message_at = $2, last_message_preview = left($3, 120), updated_at = now()
        WHERE id = $1
        RETURNING id, phone, name, status, unread_count, last_message_at, last_message_preview, created_at`,
      [contatoId, ultima.sent_at, ultima.body]);
    return { contatoRemovido: false, contato };
  });
}