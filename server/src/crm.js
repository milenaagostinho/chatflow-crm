import { Router } from "express";
import {
    STATUS_VALIDOS,
    lerCursor,
    listarContatos,
    buscarContato,
    buscarContatoPorTelefone,
    listarMensagens,
    marcarComoLido,
    limparConversa,
    apagarContato,
} from "./contacts.js";
import { salvarMensagemSaida, apagarMensagem } from "./messages.js";
import {
    ETAPAS,
    TEMPERATURAS,
    lerCampos,
    criarContato,
    atualizarContato,
    listarLeads,
    listarEtiquetas,
    montarFunil,
    montarPainel,
    criarNota,
    listarHistorico,
    apagarNota,
    listarTarefas,
    criarTarefa,
    concluirTarefa,
    apagarTarefa,
} from "./leads.js";
import { normalizarTelefone } from "./phone.js";
import { textoParaIa, idDeMidiaValido, salvarTranscricao } from "./midia.js";
import { filaTranscricao } from "./queue.js";
import { analisarConversa, iaDisponivel, INTENCOES } from "./ia.js";
import {
    avisarNovaMensagem,
    avisarContatoAtualizado,
    avisarContatoRemovido,
    avisarMensagemRemovida,
    avisarMensagemAtualizada,
    avisarConversaApagada,
    avisarFichaAtualizada,
} from "./avisos.js";

export const crm = Router();

function lerLimite(valor, padrao) {
    const n = Number(valor ?? padrao);
    return Number.isInteger(n) && n >= 1 && n <= 100 ? n : null;
}

function lerCursorOpcional(valor) {
    if (valor === undefined) return { ok: true, cursor: null };
    const cursor = lerCursor(valor);
    return { ok: Boolean(cursor), cursor };
}

function validarId(req, res, next, id) {
    if (/^\d{1,18}$/.test(id)) return next();
    res.status(400).json({ erros: ["id inválido"] });
}
crm.param("id", validarId);
crm.param("mensagemId", validarId);
crm.param("notaId", validarId);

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

crm.get("/contacts/:id", async (req, res) => {
    const contato = await buscarContato(req.params.id);
    if (!contato)
        return res.status(404).json({ erros: ["contato não encontrado"] });
    res.json(contato);
});

crm.get("/contacts/:id/messages", async (req, res) => {
    const limite = lerLimite(req.query.limite, 50);
    const { ok, cursor } = lerCursorOpcional(req.query.cursor);
    if (!limite || !ok)
        return res.status(400).json({ erros: ["limite ou cursor inválido"] });

    if (!(await buscarContato(req.params.id)))
        return res.status(404).json({ erros: ["contato não encontrado"] });
    res.json(await listarMensagens(req.params.id, { cursor, limite }));
});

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
    avisarNovaMensagem(resultado);
    res.status(201).json(resultado);
});

crm.post("/contacts/:id/read", async (req, res) => {
    const contato = await marcarComoLido(req.params.id);
    if (!contato)
        return res.status(404).json({ erros: ["contato não encontrado"] });
    avisarContatoAtualizado(contato);
    res.json(contato);
});

crm.patch("/contacts/:id", async (req, res) => {
    const { campos, erros } = lerCampos(req.body);
    if (!erros.length && !Object.keys(campos).length)
        erros.push("nenhum campo para atualizar");
    if (erros.length) return res.status(400).json({ erros });

    const contato = await atualizarContato(req.params.id, campos);
    if (!contato)
        return res.status(404).json({ erros: ["contato não encontrado"] });
    avisarContatoAtualizado(contato);
    res.json(contato);
});

// O CRM usa isto para mostrar as funções de IA como indisponíveis
crm.get("/ia", (req, res) => res.json({ disponivel: iaDisponivel() }));

function exigirIa(req, res, next) {
    if (iaDisponivel()) return next();
    res.status(503).json({ erros: ["IA não configurada"] });
}

crm.post("/contacts/:id/ia", exigirIa, async (req, res) => {
    const contato = await buscarContato(req.params.id);
    if (!contato)
        return res.status(404).json({ erros: ["contato não encontrado"] });

    const { mensagens } = await listarMensagens(contato.id, {
        cursor: null,
        limite: 20,
    });
    if (!mensagens.length)
        return res.status(400).json({ erros: ["conversa sem mensagens"] });

    const analise = await analisarConversa(
        contato,
        mensagens.map((m) => ({ ...m, body: textoParaIa(m) })),
    );
    res.json({ ...analise, intencaoRotulo: INTENCOES[analise.intencao] });
});

// Tentar de novo quando a transcrição falhou
crm.post("/midias/:midiaId/transcrever", exigirIa, async (req, res) => {
    const { midiaId } = req.params;
    const mensagem = idDeMidiaValido(midiaId)
        ? await salvarTranscricao(midiaId, { status: "pendente" })
        : null;
    if (!mensagem)
        return res.status(404).json({ erros: ["áudio não encontrado"] });
    try {
        await filaTranscricao.add("transcrever", { midiaId });
    } catch (erro) {
        await salvarTranscricao(midiaId, {
            status: "erro",
            erro: "fila indisponível",
        });
        throw erro;
    }
    avisarMensagemAtualizada(mensagem);
    res.status(202).json(mensagem);
});

crm.delete("/contacts/:id", async (req, res) => {
    const contato = await apagarContato(req.params.id);
    if (!contato)
        return res.status(404).json({ erros: ["contato não encontrado"] });
    avisarContatoRemovido(contato);
    res.status(204).end();
});

crm.delete("/contacts/:id/messages", async (req, res) => {
    const contato = await limparConversa(req.params.id);
    if (!contato)
        return res.status(404).json({ erros: ["contato não encontrado"] });
    avisarConversaApagada(contato);
    res.json(contato);
});

crm.delete("/contacts/:id/messages/:mensagemId", async (req, res) => {
    const resultado = await apagarMensagem(
        req.params.id,
        req.params.mensagemId,
    );
    if (!resultado)
        return res.status(404).json({ erros: ["mensagem não encontrada"] });
    avisarMensagemRemovida(req.params.mensagemId, resultado);
    res.json(resultado);
});

crm.get("/simulator/messages", async (req, res) => {
    const telefone = normalizarTelefone(req.query.phone ?? "");
    if (!telefone) return res.status(400).json({ erros: ["phone inválido"] });

    const contato = await buscarContatoPorTelefone(telefone);
    if (!contato) return res.json({ mensagens: [], proximoCursor: null });
    res.json(await listarMensagens(contato.id, { cursor: null, limite: 50 }));
});

/* ---------- Contatos (cadastro) ---------- */

// Filtros usados na lista de contatos e no funil
function lerFiltroLeads(query) {
    const { busca, status, etapa, temperatura, etiqueta } = query;
    const erros = [];
    for (const valor of [busca, etiqueta])
        if (valor && (typeof valor !== "string" || valor.length > 100))
            erros.push("busca ou etiqueta inválida");
    if (status && !STATUS_VALIDOS.includes(status))
        erros.push("status inválido");
    if (etapa && !Object.hasOwn(ETAPAS, etapa)) erros.push("etapa inválida");
    if (temperatura && !Object.hasOwn(TEMPERATURAS, temperatura))
        erros.push("temperatura inválida");
    return {
        erros,
        filtro: erros.length
            ? null
            : { busca: busca?.trim(), status, etapa, temperatura, etiqueta },
    };
}

crm.get("/leads", async (req, res) => {
    const { erros, filtro } = lerFiltroLeads(req.query);
    const limite = lerLimite(req.query.limite, 25);
    const pagina = Number(req.query.pagina ?? 1);
    if (!limite) erros.push("limite deve ser de 1 a 100");
    if (!Number.isInteger(pagina) || pagina < 1 || pagina > 1e6)
        erros.push("página inválida");
    if (erros.length) return res.status(400).json({ erros });
    res.json(await listarLeads({ ...filtro, pagina, limite }));
});

crm.post("/contacts", async (req, res) => {
    const telefone = normalizarTelefone(req.body?.phone ?? "");
    const { campos, erros } = lerCampos(req.body);
    if (!telefone) erros.unshift("telefone inválido, use DDD + número");
    if (req.body?.name === undefined) erros.push("nome obrigatório");
    if (erros.length) return res.status(400).json({ erros });

    const contato = await criarContato(telefone, campos);
    if (!contato)
        return res
            .status(409)
            .json({ erros: ["já existe um contato com esse telefone"] });
    avisarContatoAtualizado(contato);
    res.status(201).json(contato);
});

crm.get("/tags", async (req, res) => res.json(await listarEtiquetas()));

/* ---------- Funil e painel ---------- */

crm.get("/funil", async (req, res) => {
    const { erros, filtro } = lerFiltroLeads(req.query);
    if (erros.length) return res.status(400).json({ erros });
    res.json(await montarFunil(filtro));
});

crm.get("/painel", async (req, res) => res.json(await montarPainel()));

/* ---------- Histórico e notas ---------- */

function lerTexto(valor, maximo) {
    const texto = typeof valor === "string" ? valor.trim() : "";
    return texto && texto.length <= maximo ? texto : null;
}

crm.get("/contacts/:id/historico", async (req, res) =>
    res.json(await listarHistorico(req.params.id)),
);

crm.post("/contacts/:id/notas", async (req, res) => {
    const texto = lerTexto(req.body?.text, 2000);
    if (!texto)
        return res
            .status(400)
            .json({ erros: ["escreva a nota (até 2000 caracteres)"] });
    const nota = await criarNota(req.params.id, texto);
    if (!nota)
        return res.status(404).json({ erros: ["contato não encontrado"] });
    avisarFichaAtualizada(req.params.id);
    res.status(201).json(nota);
});

crm.delete("/contacts/:id/notas/:notaId", async (req, res) => {
    if (!(await apagarNota(req.params.id, req.params.notaId)))
        return res.status(404).json({ erros: ["nota não encontrada"] });
    avisarFichaAtualizada(req.params.id);
    res.status(204).end();
});

/* ---------- Tarefas ---------- */

crm.get("/tarefas", async (req, res) => {
    const { contato } = req.query;
    if (contato !== undefined && !/^\d{1,18}$/.test(contato))
        return res.status(400).json({ erros: ["contato inválido"] });
    res.json(
        await listarTarefas({
            contatoId: contato ?? null,
            concluidas: req.query.concluidas === "1",
        }),
    );
});

crm.post("/contacts/:id/tarefas", async (req, res) => {
    const titulo = lerTexto(req.body?.title, 200);
    const prazo = new Date(req.body?.dueAt ?? "");
    const erros = [];
    if (!titulo) erros.push("escreva a tarefa (até 200 caracteres)");
    if (Number.isNaN(prazo.getTime())) erros.push("prazo inválido");
    if (erros.length) return res.status(400).json({ erros });

    const tarefa = await criarTarefa(req.params.id, titulo, prazo);
    if (!tarefa)
        return res.status(404).json({ erros: ["contato não encontrado"] });
    avisarFichaAtualizada(req.params.id);
    res.status(201).json(tarefa);
});

crm.patch("/tarefas/:id", async (req, res) => {
    if (typeof req.body?.done !== "boolean")
        return res.status(400).json({ erros: ["done deve ser true ou false"] });
    const tarefa = await concluirTarefa(req.params.id, req.body.done);
    if (!tarefa)
        return res.status(404).json({ erros: ["tarefa não encontrada"] });
    avisarFichaAtualizada(tarefa.contact_id);
    res.json(tarefa);
});

crm.delete("/tarefas/:id", async (req, res) => {
    const tarefa = await apagarTarefa(req.params.id);
    if (!tarefa)
        return res.status(404).json({ erros: ["tarefa não encontrada"] });
    avisarFichaAtualizada(tarefa.contact_id);
    res.status(204).end();
});
