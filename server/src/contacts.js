import { pool } from "./db.js";

export const STATUS_VALIDOS = ["novo", "em_atendimento", "fechado"];

const COLUNAS_CONTATO = `id, phone, name, status, unread_count,
  last_message_at, last_message_preview, created_at`;

// Cursor: "marcador de página". Guarda a data e o id do último item mostrado,
// para a próxima página começar exatamente dali.
export function criarCursor(data, id) {
    return Buffer.from(`${new Date(data).toISOString()}|${id}`).toString(
        "base64url",
    );
}

export function lerCursor(cursor) {
    const [textoData, id] = Buffer.from(String(cursor), "base64url")
        .toString()
        .split("|");
    const data = new Date(textoData);
    if (Number.isNaN(data.getTime()) || !/^\d{1,18}$/.test(id ?? ""))
        return null;
    return { data, id };
}

/** Lista de contatos do CRM, da conversa mais recente para a mais antiga. */
export async function listarContatos({ busca, status, cursor, limite }) {
    const params = [];
    const filtros = ["last_message_at IS NOT NULL"];

    if (busca) {
        params.push(`%${busca.replace(/[\\%_]/g, "\\$&")}%`);
        filtros.push(
            `(name ILIKE $${params.length} OR phone LIKE $${params.length})`,
        );
    }
    if (status) {
        params.push(status);
        filtros.push(`status = $${params.length}`);
    }
    if (cursor) {
        params.push(cursor.data, cursor.id);
        filtros.push(
            `(last_message_at, id) < ($${params.length - 1}, $${params.length})`,
        );
    }
    params.push(limite + 1); // pede 1 a mais só para saber se existe próxima página

    const { rows } = await pool.query(
        `SELECT ${COLUNAS_CONTATO} FROM contacts
      WHERE ${filtros.join(" AND ")}
      ORDER BY last_message_at DESC NULLS LAST, id DESC
      LIMIT $${params.length}`,
        params,
    );

    const temMais = rows.length > limite;
    if (temMais) rows.pop();
    const ultimo = rows.at(-1);
    return {
        contatos: rows,
        proximoCursor: temMais
            ? criarCursor(ultimo.last_message_at, ultimo.id)
            : null,
    };
}

export async function buscarContato(id) {
    const {
        rows: [contato],
    } = await pool.query(
        `SELECT ${COLUNAS_CONTATO} FROM contacts WHERE id = $1`,
        [id],
    );
    return contato ?? null;
}

export async function buscarContatoPorTelefone(telefone) {
    const {
        rows: [contato],
    } = await pool.query(
        `SELECT ${COLUNAS_CONTATO} FROM contacts WHERE phone = $1`,
        [telefone],
    );
    return contato ?? null;
}

/** Histórico de um contato. Busca das mais novas para trás e devolve em ordem de leitura. */
export async function listarMensagens(contatoId, { cursor, limite }) {
    const params = [contatoId];
    let filtroCursor = "";
    if (cursor) {
        params.push(cursor.data, cursor.id);
        filtroCursor = "AND (sent_at, id) < ($2, $3)";
    }
    params.push(limite + 1);

    const { rows } = await pool.query(
        `SELECT id, contact_id, direction, body, sent_at FROM messages
      WHERE contact_id = $1 ${filtroCursor}
      ORDER BY sent_at DESC, id DESC
      LIMIT $${params.length}`,
        params,
    );

    const temMais = rows.length > limite;
    if (temMais) rows.pop();
    const maisAntiga = rows.at(-1);
    return {
        mensagens: rows.reverse(), // da mais antiga para a mais nova, como num chat
        proximoCursor: temMais
            ? criarCursor(maisAntiga.sent_at, maisAntiga.id)
            : null,
    };
}

export async function marcarComoLido(id) {
    const {
        rows: [contato],
    } = await pool.query(
        `UPDATE contacts SET unread_count = 0 WHERE id = $1 RETURNING ${COLUNAS_CONTATO}`,
        [id],
    );
    return contato ?? null;
}

export async function mudarStatus(id, status) {
    const {
        rows: [contato],
    } = await pool.query(
        `UPDATE contacts SET status = $2, updated_at = now() WHERE id = $1 RETURNING ${COLUNAS_CONTATO}`,
        [id, status],
    );
    return contato ?? null;
}
