import { pool, emTransacao } from "./db.js";
import { COLUNAS_MENSAGEM } from "./midia.js";

export const STATUS_VALIDOS = ["novo", "em_atendimento", "fechado"];

export const COLUNAS_CONTATO = `id, phone, name, status, unread_count,
  last_message_at, last_message_preview, created_at,
  email, company, source, deal_value::float8 AS deal_value, tags,
  temperature, temperature_source, temperature_confidence::float8 AS temperature_confidence,
  stage, stage_changed_at,
  assigned_to, (SELECT u.name FROM users u WHERE u.id = assigned_to) AS owner`;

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
    params.push(limite + 1);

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

export async function listarMensagens(contatoId, { cursor, limite }) {
    const params = [contatoId];
    let filtroCursor = "";
    if (cursor) {
        params.push(cursor.data, cursor.id);
        filtroCursor = "AND (sent_at, id) < ($2, $3)";
    }
    params.push(limite + 1);

    const { rows } = await pool.query(
        `SELECT ${COLUNAS_MENSAGEM} FROM messages m
        WHERE contact_id = $1 ${filtroCursor}
        ORDER BY sent_at DESC, id DESC
        LIMIT $${params.length}`,
        params,
    );

    const temMais = rows.length > limite;
    if (temMais) rows.pop();
    const maisAntiga = rows.at(-1);
    return {
        mensagens: rows.reverse(),
        proximoCursor: temMais
            ? criarCursor(maisAntiga.sent_at, maisAntiga.id)
            : null,
    };
}

// Devolve até qual mensagem foi lida agora, ou null se não havia nenhuma por ler
export async function marcarMensagensLidas(db, contatoId) {
    const { rows } = await db.query(
        `UPDATE messages SET read_at = now()
         WHERE contact_id = $1 AND direction = 'in' AND read_at IS NULL
         RETURNING id, read_at`,
        [contatoId],
    );
    if (!rows.length) return null;
    return {
        ateId: Math.max(...rows.map((r) => Number(r.id))),
        em: rows[0].read_at,
    };
}

export function marcarComoLido(id) {
    return emTransacao(async (db) => {
        const {
            rows: [contato],
        } = await db.query(
            `UPDATE contacts SET unread_count = 0 WHERE id = $1 RETURNING ${COLUNAS_CONTATO}`,
            [id],
        );
        if (!contato) return null;
        return { contato, lidas: await marcarMensagensLidas(db, id) };
    });
}

// Apaga as mensagens e mantém o cadastro (notas, tarefas, etapa...)
export function limparConversa(id) {
    return emTransacao(async (db) => {
        const {
            rows: [contato],
        } = await db.query(
            `UPDATE contacts SET last_message_at = NULL, last_message_preview = NULL,
               unread_count = 0, updated_at = now()
             WHERE id = $1 RETURNING ${COLUNAS_CONTATO}`,
            [id],
        );
        if (!contato) return null;
        await db.query("DELETE FROM messages WHERE contact_id = $1", [id]);
        return contato;
    });
}

export async function apagarContato(id) {
  const { rows: [contato] } = await pool.query(
    'DELETE FROM contacts WHERE id = $1 RETURNING id, phone', [id]);
  return contato ?? null;
}
