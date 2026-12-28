// Equipe: cadastro e permissões dos atendentes, repasse de conversas e avisos do sininho
import { Router } from "express";
import {
    ERRO_NOME,
    ERRO_SENHA,
    ERRO_USUARIO,
    TRAVA_USUARIOS,
    criarHashDaSenha,
    exigirAdmin,
    lerNome,
    lerSenha,
    lerUsuario,
} from "./acesso.js";
import {
    avisarContatoAtualizado,
    avisarEquipe,
    avisarNotificacao,
    avisarUsuario,
    desconectarUsuario,
} from "./avisos.js";
import { COLUNAS_CONTATO } from "./contacts.js";
import { pool, emTransacao } from "./db.js";

const PERMISSOES = ["admin", "atendente"];

export const atendentes = Router();

atendentes.param("id", (req, res, next, id) =>
    /^\d{1,18}$/.test(id)
        ? next()
        : res.status(404).json({ erros: ["atendente não encontrado"] }),
);

/* ---------- Cadastro ---------- */

// Todos veem a equipe (para repassar conversas); o usuário e o último acesso, só o admin
atendentes.get("/atendentes", async (req, res) => {
    const admin = req.usuario.role === "admin";
    const { rows } = await pool.query(
        `SELECT id, name, role ${
            admin
                ? `, username, last_login_at, password_hash IS NOT NULL AS tem_senha,
                   (SELECT count(*)::int FROM contacts c WHERE c.assigned_to = users.id) AS conversas`
                : ""
        } FROM users ORDER BY lower(name), id`,
    );
    res.json(rows);
});

atendentes.post("/atendentes", exigirAdmin, async (req, res) => {
    const nome = lerNome(req.body?.name);
    const usuario = lerUsuario(req.body?.username);
    const senha = lerSenha(req.body?.password);
    const role = req.body?.role ?? "atendente";
    const erros = [];
    if (!nome) erros.push(ERRO_NOME);
    if (!usuario) erros.push(ERRO_USUARIO);
    if (!senha) erros.push(ERRO_SENHA);
    if (!PERMISSOES.includes(role)) erros.push("permissão inválida");
    if (erros.length) return res.status(400).json({ erros });

    const {
        rows: [novo],
    } = await pool.query(
        `INSERT INTO users (name, username, password_hash, role) VALUES ($1, $2, $3, $4)
         ON CONFLICT (username) DO NOTHING RETURNING id, name, username, role`,
        [nome, usuario, await criarHashDaSenha(senha), role],
    );
    if (!novo)
        return res
            .status(409)
            .json({ erros: ["este nome de usuário já existe"] });
    avisarEquipe();
    res.status(201).json(novo);
});

// Roda "mudar" se ainda sobrar um admin depois. Devolve { usuario } ou { erro, status }
function mudarUsuario(id, deixaDeSerAdmin, mudar) {
    return emTransacao(async (db) => {
        await db.query("SELECT pg_advisory_xact_lock($1)", [TRAVA_USUARIOS]);
        const { rows: admins } = await db.query(
            "SELECT id FROM users WHERE role = 'admin' AND password_hash IS NOT NULL",
        );
        if (deixaDeSerAdmin && admins.length === 1 && admins[0].id === id)
            return { status: 409, erro: "o CRM precisa de pelo menos um admin" };
        const {
            rows: [usuario],
        } = await mudar(db);
        return usuario
            ? { usuario }
            : { status: 404, erro: "atendente não encontrado" };
    });
}

atendentes.patch("/atendentes/:id", exigirAdmin, async (req, res) => {
    const { id } = req.params;
    const role = req.body?.role;
    if (!PERMISSOES.includes(role))
        return res.status(400).json({ erros: ["permissão inválida"] });

    const { usuario, erro, status } = await mudarUsuario(
        id,
        role !== "admin",
        (db) =>
            db.query(
                "UPDATE users SET role = $2 WHERE id = $1 RETURNING id, name, username, role",
                [id, role],
            ),
    );
    if (erro) return res.status(status).json({ erros: [erro] });
    avisarUsuario(usuario); // a tela dele muda na hora
    avisarEquipe();
    res.json(usuario);
});

// Esqueceu a senha: o admin define outra e a pessoa troca depois, no menu da conta
atendentes.put("/atendentes/:id/senha", exigirAdmin, async (req, res) => {
    const { id } = req.params;
    const senha = lerSenha(req.body?.password);
    if (!senha) return res.status(400).json({ erros: [ERRO_SENHA] });
    if (id === req.usuario.id)
        return res
            .status(400)
            .json({ erros: ["troque a sua senha no menu da conta"] });

    const { rowCount } = await pool.query(
        "UPDATE users SET password_hash = $2 WHERE id = $1",
        [id, await criarHashDaSenha(senha)],
    );
    if (!rowCount)
        return res.status(404).json({ erros: ["atendente não encontrado"] });
    await pool.query("DELETE FROM sessions WHERE user_id = $1", [id]);
    desconectarUsuario(id);
    avisarEquipe();
    res.status(204).end();
});

// As conversas dele ficam sem responsável e as sessões abertas caem
atendentes.delete("/atendentes/:id", exigirAdmin, async (req, res) => {
    const { id } = req.params;
    const { erro, status } = await mudarUsuario(id, true, (db) =>
        db.query("DELETE FROM users WHERE id = $1 RETURNING id", [id]),
    );
    if (erro) return res.status(status).json({ erros: [erro] });
    desconectarUsuario(id);
    avisarEquipe();
    res.status(204).end();
});

/* ---------- Repassar conversa ---------- */

const COLUNAS_NOTIFICACAO = `n.id, n.contact_id, n.from_name, n.created_at, n.read_at,
  (SELECT c.name FROM contacts c WHERE c.id = n.contact_id) AS contact_name`;

atendentes.put("/contacts/:id/responsavel", async (req, res) => {
    const { atendenteId = null } = req.body ?? {};
    if (atendenteId !== null && !/^\d{1,18}$/.test(atendenteId))
        return res.status(400).json({ erros: ["atendente inválido"] });

    const resultado = await emTransacao(async (db) => {
        const {
            rows: [antes],
        } = await db.query(
            "SELECT assigned_to FROM contacts WHERE id = $1 FOR UPDATE",
            [req.params.id],
        );
        if (!antes) return { erro: "contato não encontrado" };
        if (atendenteId) {
            const { rowCount } = await db.query(
                "SELECT 1 FROM users WHERE id = $1 FOR SHARE",
                [atendenteId],
            );
            if (!rowCount) return { erro: "atendente não encontrado" };
        }
        const {
            rows: [contato],
        } = await db.query(
            `UPDATE contacts SET assigned_to = $2, updated_at = now()
             WHERE id = $1 RETURNING ${COLUNAS_CONTATO}`,
            [req.params.id, atendenteId],
        );

        // Assumir uma conversa, ou repassar para quem já está com ela, não gera aviso
        if (
            !atendenteId ||
            atendenteId === req.usuario.id ||
            atendenteId === antes.assigned_to
        )
            return { contato };
        const {
            rows: [notificacao],
        } = await db.query(
            `INSERT INTO notifications AS n (user_id, contact_id, from_name)
             VALUES ($1, $2, $3) RETURNING ${COLUNAS_NOTIFICACAO}`,
            [atendenteId, contato.id, req.usuario.name],
        );
        return { contato, notificacao };
    });

    if (resultado.erro)
        return res.status(404).json({ erros: [resultado.erro] });
    avisarContatoAtualizado(resultado.contato);
    if (resultado.notificacao)
        avisarNotificacao(atendenteId, resultado.notificacao);
    res.json(resultado.contato);
});

/* ---------- Sininho ---------- */

atendentes.get("/notificacoes", async (req, res) => {
    const [{ rows }, contagem] = await Promise.all([
        pool.query(
            `SELECT ${COLUNAS_NOTIFICACAO} FROM notifications n
             WHERE n.user_id = $1 ORDER BY n.id DESC LIMIT 30`,
            [req.usuario.id],
        ),
        pool.query(
            "SELECT count(*)::int AS total FROM notifications WHERE user_id = $1 AND read_at IS NULL",
            [req.usuario.id],
        ),
    ]);
    res.json({ notificacoes: rows, naoLidas: contagem.rows[0].total });
});

// Sem contatoId, marca todas. Abrir a conversa já marca os avisos dela
atendentes.post("/notificacoes/lidas", async (req, res) => {
    const { contatoId = null } = req.body ?? {};
    if (contatoId !== null && !/^\d{1,18}$/.test(contatoId))
        return res.status(400).json({ erros: ["contato inválido"] });
    await pool.query(
        `UPDATE notifications SET read_at = now()
         WHERE user_id = $1 AND read_at IS NULL AND ($2::bigint IS NULL OR contact_id = $2)`,
        [req.usuario.id, contatoId],
    );
    res.status(204).end();
});
