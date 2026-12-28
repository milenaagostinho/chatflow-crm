import { emTransacao, pool } from "./db.js";
import { COLUNAS_CONTATO, marcarMensagensLidas } from "./contacts.js";
import { COLUNAS_MENSAGEM, ligarMidia, previaDaMensagem } from "./midia.js";

export function salvarMensagemEntrada({
    externalId,
    phone,
    name,
    text,
    sentAt,
    mediaId,
    stickerId,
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
            `INSERT INTO messages (contact_id, direction, body, external_id, sent_at, sticker)
       VALUES ($1, 'in', $2, $3, $4, $5)
       ON CONFLICT (external_id) DO NOTHING
       RETURNING id`,
            [contato.id, text, externalId, sentAt, stickerId ?? null],
        );
        if (!inserida) return { duplicada: true };

        if (mediaId) await ligarMidia(db, mediaId, inserida.id);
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

export function salvarMensagemSaida(contatoId, { texto, mediaId }) {
    const enviadoEm = new Date();
    return emTransacao(async (db) => {
        // Trava o contato até o fim: a prévia e a contagem não se misturam com outra mensagem
        const { rowCount } = await db.query(
            "SELECT 1 FROM contacts WHERE id = $1 FOR UPDATE",
            [contatoId],
        );
        if (!rowCount) return null;

        const {
            rows: [inserida],
        } = await db.query(
            `INSERT INTO messages (contact_id, direction, body, sent_at)
       VALUES ($1, 'out', $2, $3)
       RETURNING id`,
            [contatoId, texto, enviadoEm],
        );
        if (mediaId) await ligarMidia(db, mediaId, inserida.id);
        const {
            rows: [mensagem],
        } = await db.query(
            `SELECT ${COLUNAS_MENSAGEM} FROM messages m WHERE m.id = $1`,
            [inserida.id],
        );

        const lidas = await marcarMensagensLidas(db, contatoId);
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
            [contatoId, enviadoEm, previaDaMensagem(mensagem)],
        );
        return { mensagem, contato, lidas };
    });
}

export const MINUTOS_PARA_EDITAR = 5;

// Devolve { mensagem, contato } ou { status, erro }
export function editarMensagemEntrada({ externalId, phone, text }) {
    return emTransacao(async (db) => {
        const {
            rows: [atual],
        } = await db.query(
            `SELECT m.id, m.contact_id, m.body, m.sticker, d.kind,
               m.sent_at > now() - make_interval(mins => $3) AS no_prazo
             FROM messages m JOIN contacts c ON c.id = m.contact_id
               LEFT JOIN media d ON d.message_id = m.id
             WHERE m.external_id = $1 AND c.phone = $2 AND m.direction = 'in'
             FOR UPDATE OF m`,
            [externalId, phone, MINUTOS_PARA_EDITAR],
        );
        if (!atual) return { status: 404, erro: "mensagem não encontrada" };
        if (atual.sticker || atual.kind === "audio")
            return { status: 400, erro: "só dá para editar texto" };
        if (!text && !atual.kind)
            return { status: 400, erro: "a mensagem não pode ficar vazia" };
        if (!atual.no_prazo)
            return {
                status: 409,
                erro: `só dá para editar até ${MINUTOS_PARA_EDITAR} minutos depois de enviar`,
            };

        // Salvar sem mudar nada não marca como editada
        const mudou = text !== atual.body;
        if (mudou)
            await db.query(
                `UPDATE messages SET body = $2, edited_at = now(),
                   original_body = COALESCE(original_body, body) WHERE id = $1`,
                [atual.id, text],
            );
        const {
            rows: [mensagem],
        } = await db.query(
            `SELECT ${COLUNAS_MENSAGEM} FROM messages m WHERE m.id = $1`,
            [atual.id],
        );
        if (!mudou) return { mudou, mensagem };

        // A lista de conversas mostra a última mensagem: só muda se for esta
        const {
            rows: [contato],
        } = await db.query(
            `UPDATE contacts SET last_message_preview = CASE
               WHEN (SELECT id FROM messages WHERE contact_id = $1
                     ORDER BY sent_at DESC, id DESC LIMIT 1) = $2
               THEN left($3, 120) ELSE last_message_preview END, updated_at = now()
             WHERE id = $1 RETURNING ${COLUNAS_CONTATO}`,
            [atual.contact_id, atual.id, previaDaMensagem(mensagem)],
        );
        return { mudou, mensagem, contato };
    });
}

export const reacaoValida = (emoji) =>
    emoji === null ||
    (typeof emoji === "string" &&
        emoji.length <= 30 &&
        /^\p{RGI_Emoji}$/v.test(emoji));

// Uma reação por mensagem, como no WhatsApp: outra troca, null tira. Devolve null se não achar
export async function reagir({ mensagemId, phone, emoji }) {
    const {
        rows: [mensagem],
    } = await pool.query(
        `UPDATE messages m SET reaction = $3 FROM contacts c
         WHERE m.id = $1 AND c.id = m.contact_id AND c.phone = $2
         RETURNING ${COLUNAS_MENSAGEM}`,
        [mensagemId, phone, emoji],
    );
    return mensagem ?? null;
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