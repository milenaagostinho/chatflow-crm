// Entrada no CRM: usuário e senha, sessão em cookie e permissões
import { Router } from "express";
import {
    createHash,
    randomBytes,
    scrypt as scryptComRetorno,
    timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { pool, emTransacao } from "./db.js";
import { criarConexaoRedisApi } from "./redis.js";

const COOKIE = "sessao";
const DIAS_DE_SESSAO = 30;
const TENTATIVAS = 10; // senhas erradas por usuário...
const BLOQUEIO_S = 5 * 60; // ...neste tempo

export const TRAVA_USUARIOS = 7001; // trava do Postgres: uma mudança na equipe por vez

const hash = (texto) => createHash("sha256").update(texto).digest("hex");

/* ---------- Senha ---------- */

const scrypt = promisify(scryptComRetorno);
// Lento de propósito: testar muitas senhas a partir do banco fica caro
const calcular = (senha, sal) => scrypt(senha, sal, 32, { N: 16384, r: 8, p: 5 });

export async function criarHashDaSenha(senha) {
    const sal = randomBytes(16).toString("hex");
    return `${sal}:${(await calcular(senha, sal)).toString("hex")}`;
}

// Sem usuário, calcula do mesmo jeito: o tempo de resposta não revela quem existe
async function senhaConfere(senha, guardada) {
    const [sal, esperado] = (guardada ?? `sem-usuario:${"0".repeat(64)}`).split(":");
    const calculado = await calcular(senha, sal);
    return timingSafeEqual(calculado, Buffer.from(esperado, "hex")) && Boolean(guardada);
}

/* ---------- Leitura dos campos ---------- */

export function lerUsuario(valor) {
    const usuario = typeof valor === "string" ? valor.trim().toLowerCase() : "";
    return /^[a-z0-9._@+-]{3,60}$/.test(usuario) ? usuario : null;
}

export const lerSenha = (valor) =>
    typeof valor === "string" && valor.length >= 8 && valor.length <= 200
        ? valor
        : null;

export const ERRO_USUARIO =
    "usuário deve ter de 3 a 60 letras sem acento, números ou . _ - @";
export const ERRO_SENHA = "a senha precisa ter pelo menos 8 caracteres";
export const ERRO_NOME = "nome obrigatório (até 100 caracteres)";

export function lerNome(valor) {
    const nome = typeof valor === "string" ? valor.trim() : "";
    return nome && nome.length <= 100 ? nome : null;
}

/* ---------- Sessão ---------- */

function lerCookie(cabecalho) {
    const par = (cabecalho ?? "")
        .split(";")
        .map((p) => p.trim())
        .find((p) => p.startsWith(`${COOKIE}=`));
    return par?.slice(COOKIE.length + 1) || null;
}

// Usada pelas rotas e pelo tempo real, que recebem o mesmo cookie
export async function usuarioDaSessao(cabecalhoCookie) {
    const token = lerCookie(cabecalhoCookie);
    if (!token) return null;
    const {
        rows: [usuario],
    } = await pool.query(
        `SELECT u.id, u.name, u.username, u.role FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()`,
        [hash(token)],
    );
    return usuario ?? null;
}

const opcoesDoCookie = {
    httpOnly: true, // o JavaScript da página não lê
    sameSite: "lax", // outros sites não usam a sessão
    secure: process.env.COOKIE_SEGURO === "1", // ligar quando houver HTTPS
    path: "/",
};

async function abrirSessao(db, usuarioId) {
    const token = randomBytes(32).toString("base64url");
    await db.query("DELETE FROM sessions WHERE expires_at < now()");
    await db.query(
        `INSERT INTO sessions (token_hash, user_id, expires_at)
         VALUES ($1, $2, now() + make_interval(days => $3))`,
        [hash(token), usuarioId, DIAS_DE_SESSAO],
    );
    await db.query("UPDATE users SET last_login_at = now() WHERE id = $1", [
        usuarioId,
    ]);
    return token;
}

/* ---------- Permissões ---------- */

export async function exigirLogin(req, res, next) {
    req.usuario = await usuarioDaSessao(req.get("cookie"));
    if (req.usuario) return next();
    res.status(401).json({ erros: ["entre no CRM para continuar"] });
}

export function exigirAdmin(req, res, next) {
    if (req.usuario.role === "admin") return next();
    res.status(403).json({ erros: ["só um administrador pode fazer isso"] });
}

/* ---------- Rotas ---------- */

async function semSenhas(db = pool) {
    const { rowCount } = await db.query(
        "SELECT 1 FROM users WHERE password_hash IS NOT NULL LIMIT 1",
    );
    return !rowCount;
}

export const acesso = Router();

acesso.get("/sessao", async (req, res) => {
    const usuario = await usuarioDaSessao(req.get("cookie"));
    res.set("Cache-Control", "no-store").json({
        usuario,
        primeiroAcesso: !usuario && (await semSenhas()),
    });
});

async function responderComSessao(res, token) {
    res.cookie(COOKIE, token, {
        ...opcoesDoCookie,
        maxAge: DIAS_DE_SESSAO * 24 * 3600 * 1000,
    });
    res.json({ usuario: await usuarioDaSessao(`${COOKIE}=${token}`) });
}

// Só funciona enquanto ninguém tem senha: quem chega primeiro vira admin
acesso.post("/primeiro-acesso", async (req, res) => {
    const nome = lerNome(req.body?.name);
    const usuario = lerUsuario(req.body?.username);
    const senha = lerSenha(req.body?.password);
    const erros = [];
    if (!nome) erros.push(ERRO_NOME);
    if (!usuario) erros.push(ERRO_USUARIO);
    if (!senha) erros.push(ERRO_SENHA);
    if (erros.length) return res.status(400).json({ erros });

    const senhaHash = (await semSenhas()) && (await criarHashDaSenha(senha));
    const token =
        senhaHash &&
        (await emTransacao(async (db) => {
            // Duas pessoas ao mesmo tempo: só uma vira admin
            await db.query("SELECT pg_advisory_xact_lock($1)", [TRAVA_USUARIOS]);
            if (!(await semSenhas(db))) return null;
            const { rows } = await db.query(
                `INSERT INTO users (username, name, password_hash, role) VALUES ($1, $2, $3, 'admin')
                 ON CONFLICT (username) DO UPDATE SET name = EXCLUDED.name,
                   password_hash = EXCLUDED.password_hash, role = 'admin'
                 RETURNING id`,
                [usuario, nome, senhaHash],
            );
            return abrirSessao(db, rows[0].id);
        }));
    if (!token)
        return res.status(409).json({
            erros: ["já existe um administrador, peça para ele cadastrar você"],
        });
    await responderComSessao(res, token);
});

const redis = criarConexaoRedisApi();
redis.on("error", (err) => console.error("Login (Redis):", err.message));

// Conta antes de conferir: não dá para testar várias senhas ao mesmo tempo
async function passouDoLimite(chave) {
    const [[, vezes]] = await redis
        .multi()
        .incr(chave)
        .expire(chave, BLOQUEIO_S, "NX")
        .exec();
    return vezes > TENTATIVAS;
}

acesso.post("/login", async (req, res) => {
    const usuario = lerUsuario(req.body?.username);
    const senha = req.body?.password;
    // 400, e não 401: 401 avisa a tela que a sessão acabou
    const recusar = () =>
        res.status(400).json({ erros: ["usuário ou senha incorretos"] });
    if (!usuario || typeof senha !== "string" || senha.length > 200)
        return recusar();

    const chave = `login:${usuario}`;
    if (await passouDoLimite(chave))
        return res.status(429).json({
            erros: ["muitas tentativas, espere 5 minutos"],
        });

    const {
        rows: [conta],
    } = await pool.query(
        "SELECT id, password_hash FROM users WHERE username = $1",
        [usuario],
    );
    if (!(await senhaConfere(senha, conta?.password_hash))) return recusar();
    await redis.del(chave);
    await responderComSessao(
        res,
        await emTransacao((db) => abrirSessao(db, conta.id)),
    );
});

// Troca a própria senha e encerra as sessões abertas em outros lugares
acesso.put("/senha", exigirLogin, async (req, res) => {
    const nova = lerSenha(req.body?.nova);
    if (!nova) return res.status(400).json({ erros: [ERRO_SENHA] });

    const chave = `senha:${req.usuario.id}`;
    if (await passouDoLimite(chave))
        return res.status(429).json({
            erros: ["muitas tentativas, espere 5 minutos"],
        });
    const {
        rows: [conta],
    } = await pool.query("SELECT password_hash FROM users WHERE id = $1", [
        req.usuario.id,
    ]);
    if (
        typeof req.body?.atual !== "string" ||
        req.body.atual.length > 200 ||
        !(await senhaConfere(req.body.atual, conta?.password_hash))
    )
        return res.status(400).json({ erros: ["a senha atual está incorreta"] });
    await redis.del(chave);

    await pool.query("UPDATE users SET password_hash = $2 WHERE id = $1", [
        req.usuario.id,
        await criarHashDaSenha(nova),
    ]);
    await pool.query(
        "DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2",
        [req.usuario.id, hash(lerCookie(req.get("cookie")))],
    );
    res.status(204).end();
});

acesso.post("/sair", async (req, res) => {
    const token = lerCookie(req.get("cookie"));
    if (token)
        await pool.query("DELETE FROM sessions WHERE token_hash = $1", [
            hash(token),
        ]);
    res.clearCookie(COOKIE, opcoesDoCookie);
    res.status(204).end();
});
