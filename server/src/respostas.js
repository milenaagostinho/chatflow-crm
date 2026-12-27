// Respostas rápidas: a equipe digita /atalho e a frase entra no campo de resposta.
import { Router } from "express";
import { pool } from "./db.js";

export const respostas = Router();

function lerResposta(corpo) {
    // "/Orçamento " vira "orcamento"
    const atalho = String(corpo?.shortcut ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .replace(/^\//, "")
        .toLowerCase();
    const texto = typeof corpo?.body === "string" ? corpo.body.trim() : "";
    const erros = [];
    if (!/^[a-z0-9_-]{1,30}$/.test(atalho))
        erros.push(
            "atalho deve ter até 30 letras ou números, sem espaços",
        );
    if (!texto || texto.length > 2000)
        erros.push("escreva a mensagem (até 2000 caracteres)");
    return { atalho, texto, erros };
}

// Salva e trata o atalho repetido do mesmo jeito ao criar e ao editar
async function salvar(res, status, sql, params) {
    try {
        const { rows: [resposta] } = await pool.query(sql, params);
        if (!resposta)
            return res.status(404).json({ erros: ["resposta não encontrada"] });
        res.status(status).json(resposta);
    } catch (erro) {
        if (erro.code !== "23505") throw erro;
        res.status(409).json({ erros: ["já existe uma resposta com esse atalho"] });
    }
}

respostas.param("id", (req, res, next, id) =>
    /^\d{1,18}$/.test(id)
        ? next()
        : res.status(400).json({ erros: ["id inválido"] }),
);

respostas.get("/respostas", async (req, res) => {
    const { rows } = await pool.query(
        "SELECT id, shortcut, body FROM quick_replies ORDER BY shortcut",
    );
    res.json(rows);
});

respostas.post("/respostas", async (req, res) => {
    const { atalho, texto, erros } = lerResposta(req.body);
    if (erros.length) return res.status(400).json({ erros });
    await salvar(
        res,
        201,
        "INSERT INTO quick_replies (shortcut, body) VALUES ($1, $2) RETURNING id, shortcut, body",
        [atalho, texto],
    );
});

respostas.put("/respostas/:id", async (req, res) => {
    const { atalho, texto, erros } = lerResposta(req.body);
    if (erros.length) return res.status(400).json({ erros });
    await salvar(
        res,
        200,
        "UPDATE quick_replies SET shortcut = $2, body = $3 WHERE id = $1 RETURNING id, shortcut, body",
        [req.params.id, atalho, texto],
    );
});

respostas.delete("/respostas/:id", async (req, res) => {
    const { rowCount } = await pool.query(
        "DELETE FROM quick_replies WHERE id = $1",
        [req.params.id],
    );
    if (!rowCount)
        return res.status(404).json({ erros: ["resposta não encontrada"] });
    res.status(204).end();
});
