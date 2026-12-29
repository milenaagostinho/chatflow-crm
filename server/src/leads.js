// Regras do CRM: cadastro de contatos, categorização, funil, histórico, tarefas e painel.
import { pool, emTransacao } from "./db.js";
import { COLUNAS_CONTATO, STATUS_VALIDOS } from "./contacts.js";

export const ETAPAS = {
    novo_lead: "Novo lead",
    qualificado: "Qualificado",
    proposta: "Proposta enviada",
    negociacao: "Negociação",
    ganho: "Ganho",
    perdido: "Perdido",
};
export const TEMPERATURAS = { frio: "Frio", morno: "Morno", quente: "Quente" };
export const ORIGENS = [
    "whatsapp",
    "instagram",
    "facebook",
    "google",
    "site",
    "indicacao",
    "loja",
    "outro",
];

const CARTOES_POR_ETAPA = 50;

/* ---------- Validação ---------- */

function textoOpcional(rotulo, maximo) {
    return (valor) => {
        if (valor === null) return { valor: null };
        if (typeof valor !== "string" || valor.trim().length > maximo)
            return { erro: `${rotulo} inválido (até ${maximo} caracteres)` };
        return { valor: valor.trim() || null };
    };
}

const umaDe = (rotulo, opcoes) => (valor) =>
    opcoes.includes(valor)
        ? { valor }
        : { erro: `${rotulo} deve ser: ${opcoes.join(", ")}` };

const CAMPOS = {
    name: (valor) => {
        const nome = typeof valor === "string" ? valor.trim() : "";
        return nome && nome.length <= 100
            ? { valor: nome }
            : { erro: "nome obrigatório (até 100 caracteres)" };
    },
    email: (valor) => {
        const lido = textoOpcional("e-mail", 200)(valor);
        if (lido.valor && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lido.valor))
            return { erro: "e-mail inválido" };
        return lido;
    },
    company: textoOpcional("empresa", 100),
    source: umaDe("origem", ORIGENS),
    status: umaDe("status", STATUS_VALIDOS),
    stage: umaDe("etapa", Object.keys(ETAPAS)),
    temperature: (valor) =>
        valor === null
            ? { valor }
            : umaDe("temperatura", Object.keys(TEMPERATURAS))(valor),
    deal_value: (valor) =>
        typeof valor === "number" && valor >= 0 && valor < 1e10
            ? { valor: Math.round(valor * 100) / 100 }
            : { erro: "valor deve ser um número positivo" },
    tags: (valor) => {
        if (!Array.isArray(valor) || valor.some((t) => typeof t !== "string"))
            return { erro: "etiquetas inválidas" };
        const tags = [
            ...new Set(valor.map((t) => t.trim().toLowerCase()).filter(Boolean)),
        ];
        if (tags.length > 15 || tags.some((t) => t.length > 30))
            return { erro: "até 15 etiquetas de até 30 caracteres" };
        return { valor: tags };
    },
};

// Lê só os campos conhecidos que vieram no corpo da requisição
export function lerCampos(corpo) {
    const campos = {};
    const erros = [];
    for (const [nome, validar] of Object.entries(CAMPOS)) {
        if (corpo?.[nome] === undefined) continue;
        const { valor, erro } = validar(corpo[nome]);
        if (erro) erros.push(erro);
        else campos[nome] = valor;
    }
    return { campos, erros };
}

/* ---------- Contatos ---------- */

// Devolve null se o telefone já existe
export async function criarContato(telefone, campos) {
    // Temperatura escolhida no cadastro é da equipe: a IA não mexe
    if (campos.temperature) campos = { ...campos, temperature_source: "manual" };
    const colunas = ["phone", "name_locked", ...Object.keys(campos)];
    const valores = [telefone, true, ...Object.values(campos)];
    const {
        rows: [contato],
    } = await pool.query(
        `INSERT INTO contacts (${colunas.join(", ")})
         VALUES (${colunas.map((_, i) => `$${i + 1}`).join(", ")})
         ON CONFLICT (phone) DO NOTHING
         RETURNING ${COLUNAS_CONTATO}`,
        valores,
    );
    return contato ?? null;
}

export function atualizarContato(id, campos) {
    return emTransacao(async (db) => {
        const {
            rows: [antes],
        } = await db.query(
            "SELECT name, stage, temperature FROM contacts WHERE id = $1 FOR UPDATE",
            [id],
        );
        if (!antes) return null;

        const nomes = Object.keys(campos); // vêm de CAMPOS, nunca direto do usuário
        const ajustes = nomes.map((nome, i) => `${nome} = $${i + 2}`);
        const mudou = (nome) =>
            campos[nome] !== undefined && campos[nome] !== antes[nome];
        if (mudou("name")) ajustes.push("name_locked = true");
        if (mudou("stage")) ajustes.push("stage_changed_at = now()");
        if (mudou("temperature"))
            ajustes.push(
                "temperature_source = 'manual'",
                "temperature_confidence = NULL",
            );

        const {
            rows: [contato],
        } = await db.query(
            `UPDATE contacts SET ${ajustes.join(", ")}, updated_at = now()
             WHERE id = $1 RETURNING ${COLUNAS_CONTATO}`,
            [id, ...Object.values(campos)],
        );

        if (mudou("stage"))
            await registrar(
                db,
                id,
                "etapa",
                `${ETAPAS[antes.stage]} → ${ETAPAS[campos.stage]}`,
            );
        if (mudou("temperature"))
            await registrar(
                db,
                id,
                "temperatura",
                `Lead classificado como ${TEMPERATURAS[campos.temperature] ?? "sem classificação"}`,
            );
        return contato;
    });
}

// Devolve null se a equipe já escolheu a temperatura
export function classificarPelaIa(id, temperatura, certeza) {
    return emTransacao(async (db) => {
        const {
            rows: [antes],
        } = await db.query(
            "SELECT temperature, temperature_source FROM contacts WHERE id = $1 FOR UPDATE",
            [id],
        );
        if (antes?.temperature_source !== "ia") return null;
        const {
            rows: [contato],
        } = await db.query(
            `UPDATE contacts SET temperature = $2, temperature_confidence = $3, updated_at = now()
             WHERE id = $1 RETURNING ${COLUNAS_CONTATO}`,
            [id, temperatura, certeza],
        );
        if (antes.temperature !== temperatura)
            await registrar(
                db,
                id,
                "temperatura",
                `IA classificou como ${TEMPERATURAS[temperatura]} (${Math.round(certeza * 100)}% de certeza)`,
            );
        return contato;
    });
}

export async function liberarTemperatura(id) {
    const {
        rows: [contato],
    } = await pool.query(
        `UPDATE contacts SET temperature_source = 'ia', updated_at = now()
         WHERE id = $1 RETURNING ${COLUNAS_CONTATO}`,
        [id],
    );
    return contato ?? null;
}

function montarFiltros({ busca, status, etapa, temperatura, etiqueta }) {
    const params = [];
    const filtros = [];
    const igual = (coluna, valor) => {
        if (!valor) return;
        params.push(valor);
        filtros.push(`${coluna} = $${params.length}`);
    };
    if (busca) {
        params.push(`%${busca.replace(/[\\%_]/g, "\\$&")}%`);
        const p = `$${params.length}`;
        filtros.push(
            `(name ILIKE ${p} OR phone LIKE ${p} OR email ILIKE ${p} OR company ILIKE ${p})`,
        );
    }
    igual("status", status);
    igual("stage", etapa);
    igual("temperature", temperatura);
    if (etiqueta) {
        params.push([etiqueta]);
        filtros.push(`tags @> $${params.length}`);
    }
    return {
        params,
        onde: filtros.length ? `WHERE ${filtros.join(" AND ")}` : "",
    };
}

// Todos os contatos, inclusive os que ainda não têm conversa
export async function listarLeads({ pagina, limite, ...filtro }) {
    const { params, onde } = montarFiltros(filtro);
    const [lista, contagem] = await Promise.all([
        pool.query(
            `SELECT ${COLUNAS_CONTATO} FROM contacts ${onde}
             ORDER BY lower(name), id
             LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
            [...params, limite, (pagina - 1) * limite],
        ),
        pool.query(
            `SELECT count(*)::int AS total FROM contacts ${onde}`,
            params,
        ),
    ]);
    return { contatos: lista.rows, total: contagem.rows[0].total };
}

export async function listarEtiquetas() {
    const { rows } = await pool.query(
        "SELECT DISTINCT unnest(tags) AS tag FROM contacts ORDER BY tag LIMIT 200",
    );
    return rows.map((r) => r.tag);
}

/* ---------- Funil ---------- */

export async function montarFunil(filtro) {
    const { params, onde } = montarFiltros(filtro);
    const [totais, cartoes] = await Promise.all([
        pool.query(
            `SELECT stage, count(*)::int AS total, sum(deal_value)::float8 AS valor
             FROM contacts ${onde} GROUP BY stage`,
            params,
        ),
        pool.query(
            `SELECT ${COLUNAS_CONTATO} FROM (
               SELECT *, row_number() OVER (
                 PARTITION BY stage ORDER BY stage_changed_at DESC, id DESC) AS posicao
               FROM contacts ${onde}) c
             WHERE posicao <= ${CARTOES_POR_ETAPA}
             ORDER BY stage_changed_at DESC, id DESC`,
            params,
        ),
    ]);
    return Object.entries(ETAPAS).map(([etapa, rotulo]) => {
        const soma = totais.rows.find((t) => t.stage === etapa);
        return {
            etapa,
            rotulo,
            total: soma?.total ?? 0,
            valor: soma?.valor ?? 0,
            contatos: cartoes.rows.filter((c) => c.stage === etapa),
        };
    });
}

/* ---------- Histórico ---------- */

async function registrar(db, contatoId, tipo, texto) {
    const {
        rows: [atividade],
    } = await db.query(
        `INSERT INTO activities (contact_id, kind, body)
         SELECT id, $2, $3 FROM contacts WHERE id = $1
         RETURNING *`,
        [contatoId, tipo, texto],
    );
    return atividade ?? null;
}

export const criarNota = (contatoId, texto) =>
    registrar(pool, contatoId, "nota", texto);

export async function listarHistorico(contatoId) {
    const { rows } = await pool.query(
        `SELECT id, kind, body, created_at FROM activities
         WHERE contact_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100`,
        [contatoId],
    );
    return rows;
}

export async function apagarNota(contatoId, id) {
    const { rowCount } = await pool.query(
        "DELETE FROM activities WHERE id = $1 AND contact_id = $2 AND kind = 'nota'",
        [id, contatoId],
    );
    return rowCount > 0;
}

/* ---------- Tarefas ---------- */

export async function listarTarefas({ contatoId, concluidas }) {
    const params = [concluidas];
    let filtro = "";
    if (contatoId) {
        params.push(contatoId);
        filtro = "AND t.contact_id = $2";
    }
    const { rows } = await pool.query(
        `SELECT t.*, c.name AS contact_name, c.phone AS contact_phone
         FROM tasks t JOIN contacts c ON c.id = t.contact_id
         WHERE (t.done_at IS NOT NULL) = $1 ${filtro}
         ORDER BY ${concluidas ? "t.done_at DESC" : "t.due_at"}, t.id
         LIMIT 200`,
        params,
    );
    return rows;
}

export async function criarTarefa(contatoId, titulo, prazo) {
    const {
        rows: [tarefa],
    } = await pool.query(
        `INSERT INTO tasks (contact_id, title, due_at)
         SELECT id, $2, $3 FROM contacts WHERE id = $1
         RETURNING *`,
        [contatoId, titulo, prazo],
    );
    return tarefa ?? null;
}

export async function concluirTarefa(id, concluida) {
    const {
        rows: [tarefa],
    } = await pool.query(
        `UPDATE tasks SET done_at = CASE WHEN $2 THEN now() END
         WHERE id = $1 RETURNING *`,
        [id, concluida],
    );
    return tarefa ?? null;
}

export async function apagarTarefa(id) {
    const {
        rows: [tarefa],
    } = await pool.query("DELETE FROM tasks WHERE id = $1 RETURNING *", [id]);
    return tarefa ?? null;
}

/* ---------- Painel ---------- */

// Os números de cada dia, no fuso de quem está olhando. "$1" = fuso, "$2" = quantos dias
const PERIODO = `periodo AS (
  SELECT date_trunc('day', now() AT TIME ZONE $1) - ($2::int - 1) * interval '1 day' AS inicio
)`;

// Compara com o período anterior, do mesmo tamanho
function atualEAnterior(coluna, valor, condicao = "true") {
    const quando = `${coluna} AT TIME ZONE $1`;
    return `
      ${valor} FILTER (WHERE ${condicao} AND ${quando} >= inicio) AS atual,
      ${valor} FILTER (WHERE ${condicao} AND ${quando} < inicio
        AND ${quando} >= inicio - $2::int * interval '1 day') AS anterior`;
}

// O Postgres devolve contagens grandes como texto
const emNumeros = ({ atual, anterior }) => ({
    atual: Number(atual),
    anterior: Number(anterior),
});

export async function montarPainel({ dias, fuso }) {
    const periodo = [fuso, dias];
    const contar = (coluna) =>
        pool.query(
            `SELECT ${coluna} AS chave, count(*)::int AS total FROM contacts GROUP BY 1`,
        );

    const [
        leads,
        recebidas,
        vendas,
        resposta,
        porDia,
        horarios,
        agora,
        tarefas,
        etapas,
        temperaturas,
        origens,
        equipe,
    ] = await Promise.all([
        pool.query(
            `WITH ${PERIODO} SELECT ${atualEAnterior("created_at", "count(*)")}
             FROM contacts, periodo`,
            periodo,
        ),
        pool.query(
            `WITH ${PERIODO} SELECT ${atualEAnterior("sent_at", "count(*)")}
             FROM messages, periodo WHERE direction = 'in'`,
            periodo,
        ),
        pool.query(
            `WITH ${PERIODO} SELECT ${atualEAnterior("stage_changed_at", "sum(deal_value)", "stage = 'ganho'")},
               count(*) FILTER (WHERE stage = 'ganho' AND stage_changed_at AT TIME ZONE $1 >= inicio)::int AS ganhos,
               count(*) FILTER (WHERE stage = 'perdido' AND stage_changed_at AT TIME ZONE $1 >= inicio)::int AS perdidos
             FROM contacts, periodo`,
            periodo,
        ),
        // Do primeiro "oi" de cada sequência do cliente até a resposta. A mediana não se deixa levar por um caso extremo
        pool.query(
            `WITH ${PERIODO}, perguntas AS (
               SELECT contact_id, sent_at, direction,
                 lag(direction) OVER (PARTITION BY contact_id ORDER BY sent_at, id) AS antes
               FROM messages
             ), esperas AS (
               SELECT p.sent_at, extract(epoch FROM r.sent_at - p.sent_at)::float8 AS segundos
               FROM perguntas p CROSS JOIN LATERAL (
                 SELECT sent_at FROM messages m
                 WHERE m.contact_id = p.contact_id AND m.direction = 'out' AND m.sent_at >= p.sent_at
                 ORDER BY sent_at LIMIT 1) r
               WHERE p.direction = 'in' AND p.antes IS DISTINCT FROM 'in'
             )
             SELECT ${atualEAnterior("sent_at", "percentile_cont(0.5) WITHIN GROUP (ORDER BY segundos)")}
             FROM esperas, periodo`,
            periodo,
        ),
        pool.query(
            `WITH ${PERIODO}, dias AS (
               SELECT inicio + n * interval '1 day' AS dia FROM periodo, generate_series(0, $2::int - 1) n
             )
             SELECT to_char(dia, 'YYYY-MM-DD') AS dia,
               (SELECT count(*)::int FROM messages WHERE direction = 'in'
                 AND sent_at >= dia AT TIME ZONE $1 AND sent_at < (dia + interval '1 day') AT TIME ZONE $1) AS recebidas,
               (SELECT count(*)::int FROM messages WHERE direction = 'out'
                 AND sent_at >= dia AT TIME ZONE $1 AND sent_at < (dia + interval '1 day') AT TIME ZONE $1) AS enviadas,
               (SELECT count(*)::int FROM contacts
                 WHERE created_at >= dia AT TIME ZONE $1 AND created_at < (dia + interval '1 day') AT TIME ZONE $1) AS leads
             FROM dias ORDER BY dias.dia`,
            periodo,
        ),
        pool.query(
            `WITH ${PERIODO}
             SELECT extract(dow FROM sent_at AT TIME ZONE $1)::int AS dia,
               floor(extract(hour FROM sent_at AT TIME ZONE $1) / 3)::int AS faixa, count(*)::int AS total
             FROM messages, periodo
             WHERE direction = 'in' AND sent_at AT TIME ZONE $1 >= inicio GROUP BY 1, 2`,
            periodo,
        ),
        pool.query(
            `SELECT count(*)::int AS contatos,
               count(*) FILTER (WHERE unread_count > 0)::int AS nao_lidas,
               coalesce(sum(deal_value) FILTER (WHERE stage NOT IN ('ganho', 'perdido')), 0)::float8 AS em_aberto,
               count(*) FILTER (WHERE stage NOT IN ('ganho', 'perdido') AND deal_value > 0)::int AS negocios
             FROM contacts`,
        ),
        pool.query(
            `SELECT count(*)::int AS abertas,
               count(*) FILTER (WHERE due_at < now())::int AS atrasadas
             FROM tasks WHERE done_at IS NULL`,
        ),
        pool.query(
            "SELECT stage AS chave, count(*)::int AS total, sum(deal_value)::float8 AS valor FROM contacts GROUP BY 1",
        ),
        contar("temperature"),
        contar("source"),
        pool.query(
            `SELECT u.id, u.name, count(c.id)::int AS total
             FROM users u LEFT JOIN contacts c ON c.assigned_to = u.id AND c.status <> 'fechado'
             GROUP BY u.id ORDER BY total DESC, lower(u.name) LIMIT 8`,
        ),
    ]);
    return {
        leads: emNumeros(leads.rows[0]),
        recebidas: emNumeros(recebidas.rows[0]),
        vendas: {
            ...vendas.rows[0],
            ...emNumeros(vendas.rows[0]),
        },
        resposta: resposta.rows[0],
        porDia: porDia.rows,
        horarios: horarios.rows,
        agora: agora.rows[0],
        tarefas: tarefas.rows[0],
        etapas: etapas.rows,
        temperaturas: temperaturas.rows,
        origens: origens.rows,
        equipe: equipe.rows,
    };
}
