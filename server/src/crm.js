import { Router } from "express";
import {
    STATUS_VALIDOS,
    lerCursor,
    listarContatos,
    buscarContato,
    buscarContatoPorTelefone,
    listarMensagens,
    marcarComoLido,
    mudarStatus,
} from "./contacts.js";
import { salvarMensagemSaida } from "./messages.js";
import { normalizarTelefone } from "./phone.js";

export const crm = Router();

// Funções de apoio para validar o que chega na URL
function lerLimite(valor, padrao) {
    const n = Number(valor ?? padrao);
    return Number.isInteger(n) && n >= 1 && n <= 100 ? n : null;
}

function lerCursorOpcional(valor) {
    if (valor === undefined) return { ok: true, cursor: null };
    const cursor = lerCursor(valor);
    return { ok: Boolean(cursor), cursor };
}

// Todo :id na URL precisa ser um número
crm.param("id", (req, res, next, id) => {
    if (/^\d{1,18}$/.test(id)) return next();
    res.status(400).json({ erros: ["id inválido"] });
});

// Lista de contatos (com busca, filtro de status e paginação)
crm.get("/contacts", async (req, res) => {
    const {
        busca,
        status,
        cursor: textoCursor,
        limite: textoLimite,
    } = req.query;
    const limite = lerLimite(textoLimite, 30);
    const { ok, cursor } = lerCursorOpcional(textoCursor);

    const erros = [];
    if (!limite) erros.push("limite deve ser de 1 a 100");
    if (!ok) erros.push("cursor inválido");
    if (status && !STATUS_VALIDOS.includes(status))
        erros.push(`status deve ser: ${STATUS_VALIDOS.join(", ")}`);
    if (busca && (typeof busca !== "string" || busca.length > 100))
        erros.push("busca inválida");
    if (erros.length) return res.status(400).json({ erros });

    res.json(
        await listarContatos({
            busca: busca?.trim() || null,
            status: status || null,
            cursor,
            limite,
        }),
    );
});

// Um contato
crm.get("/contacts/:id", async (req, res) => {
    const contato = await buscarContato(req.params.id);
    if (!contato)
        return res.status(404).json({ erros: ["contato não encontrado"] });
    res.json(contato);
});

// Histórico da conversa (paginado, das mais novas para trás)
crm.get("/contacts/:id/messages", async (req, res) => {
    const limite = lerLimite(req.query.limite, 50);
    const { ok, cursor } = lerCursorOpcional(req.query.cursor);
    if (!limite || !ok)
        return res.status(400).json({ erros: ["limite ou cursor inválido"] });

    if (!(await buscarContato(req.params.id)))
        return res.status(404).json({ erros: ["contato não encontrado"] });
    res.json(await listarMensagens(req.params.id, { cursor, limite }));
});

// Resposta do atendente
crm.post("/contacts/:id/messages", async (req, res) => {
    const texto =
        typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!texto || texto.length > 4096)
        return res
            .status(400)
            .json({ erros: ["text obrigatório (até 4096 caracteres)"] });

    const resultado = await salvarMensagemSaida(req.params.id, texto);
    if (!resultado)
        return res.status(404).json({ erros: ["contato não encontrado"] });
    // Passo 7: aqui vamos avisar as telas em tempo real
    res.status(201).json(resultado);
});

// Marcar conversa como lida (quando o atendente abre o contato)
crm.post("/contacts/:id/read", async (req, res) => {
    const contato = await marcarComoLido(req.params.id);
    if (!contato)
        return res.status(404).json({ erros: ["contato não encontrado"] });
    res.json(contato);
});

// Mudar o status do contato
crm.patch("/contacts/:id", async (req, res) => {
    const status = req.body?.status;
    if (!STATUS_VALIDOS.includes(status)) {
        return res
            .status(400)
            .json({ erros: [`status deve ser: ${STATUS_VALIDOS.join(", ")}`] });
    }
    const contato = await mudarStatus(req.params.id, status);
    if (!contato)
        return res.status(404).json({ erros: ["contato não encontrado"] });
    res.json(contato);
});

// Simulador: o "celular do cliente" busca a própria conversa pelo telefone
crm.get("/simulator/messages", async (req, res) => {
    const telefone = normalizarTelefone(req.query.phone ?? "");
    if (!telefone) return res.status(400).json({ erros: ["phone inválido"] });

    const contato = await buscarContatoPorTelefone(telefone);
    if (!contato) return res.json({ mensagens: [], proximoCursor: null });
    res.json(await listarMensagens(contato.id, { cursor: null, limite: 50 }));
});
