// Análise da conversa pela IA. Para não gastar com o que ninguém vai ler, ela só acontece quando
// a conversa está aberta no CRM, a última mensagem é do cliente e algo mudou desde a última vez.
import { randomUUID } from "node:crypto";
import { pool } from "./db.js";
import { buscarContato, listarMensagens } from "./contacts.js";
import { avisarAnalise, avisarMensagemAtualizada } from "./avisos.js";
import { INTENCOES, analisarConversa } from "./ia.js";
import { salvarTranscricao, textoParaIa } from "./midia.js";
import { filaAnalises, filaTranscricao } from "./queue.js";
import { iaDisponivel } from "./servicosIa.js";
import { pedirTemperatura } from "./temperatura.js";

const MINIMO_DE_MENSAGENS = 4; // vão sempre junto do resumo, para a IA não perder o fio
const TRAVADA_MS = 3 * 60 * 1000;

function paraTela(linha) {
    if (!linha) return null;
    const { status, updated_at, resumo, intencao, sugestao, fonte, modelo, aviso } = linha;
    return {
        status,
        atualizadaEm: updated_at, // a tela ignora o que chegar fora de ordem
        resumo,
        intencao,
        intencaoRotulo: INTENCOES[intencao] ?? null,
        sugestao,
        fonte,
        modelo,
        aviso,
    };
}

async function buscar(contatoId) {
    const {
        rows: [linha],
    } = await pool.query("SELECT * FROM analyses WHERE contact_id = $1", [
        contatoId,
    ]);
    return linha ?? null;
}

// Marca como "analisando"; o resumo que já existe é aproveitado
async function abrirPedido(contatoId, ultimaId) {
    const pedido = randomUUID();
    const {
        rows: [linha],
    } = await pool.query(
        `INSERT INTO analyses (contact_id, pedido, status, analisada_ate)
         SELECT id, $2, 'pendente', $3 FROM contacts WHERE id = $1
         ON CONFLICT (contact_id) DO UPDATE SET pedido = EXCLUDED.pedido, status = 'pendente',
           analisada_ate = EXCLUDED.analisada_ate, updated_at = now()
         RETURNING *`,
        [contatoId, pedido, ultimaId],
    );
    if (linha) avisarAnalise(contatoId, paraTela(linha));
    return linha ? pedido : null;
}

// Só guarda se nenhum pedido mais novo chegou enquanto a IA pensava
async function guardar(contatoId, pedido, analise, resumidaAte) {
    const {
        rows: [linha],
    } = await pool.query(
        `UPDATE analyses SET status = 'pronta', resumo = $3, intencao = $4, sugestao = $5,
           fonte = $6, modelo = $7, aviso = $8, resumida_ate = $9, updated_at = now()
         WHERE contact_id = $1 AND pedido = $2 RETURNING *`,
        [
            contatoId,
            pedido,
            analise.resumo,
            analise.intencao,
            analise.sugestao,
            analise.fonte,
            analise.modelo ?? null,
            analise.aviso ?? null,
            // O resumo por palavras-chave não serve de base: a próxima análise relê a conversa
            analise.fonte === "ia" ? resumidaAte : null,
        ],
    );
    if (linha) avisarAnalise(contatoId, paraTela(linha));
    return linha ?? null;
}

async function ultimasMensagens(contatoId) {
    const { mensagens } = await listarMensagens(contatoId, {
        cursor: null,
        limite: 20,
    });
    return mensagens;
}

// Mensagens que chegam juntas podem ser salvas fora da ordem de envio
const maiorId = (mensagens) => Math.max(...mensagens.map((m) => Number(m.id)));

// Tem resumo: manda só o que veio depois dele. Sem resumo, manda as últimas 20
async function analisar(contato, mensagens, linha, opcoes) {
    const temResumo = Boolean(linha?.resumida_ate && linha.resumo);
    const enviadas = mensagens.filter(
        (m, i) =>
            !temResumo ||
            Number(m.id) > Number(linha.resumida_ate) ||
            i >= mensagens.length - MINIMO_DE_MENSAGENS,
    );
    return analisarConversa(
        contato,
        enviadas.map((m) => ({ ...m, body: textoParaIa(m) })),
        { ...opcoes, resumo: temResumo ? linha.resumo : null },
    );
}

/* ---------- Em segundo plano ---------- */

// Executada pelo worker
export async function processarAnalise({ contatoId, pedido }) {
    const linha = await buscar(contatoId);
    if (linha?.pedido !== pedido) return; // já há um pedido mais novo

    const [contato, mensagens] = await Promise.all([
        buscarContato(contatoId),
        ultimasMensagens(contatoId),
    ]);
    if (!contato || !mensagens.length) return apagarAnalise(contatoId);
    const analise = await analisar(contato, mensagens, linha);
    await guardar(contatoId, pedido, analise, maiorId(mensagens));
}

// O atendente respondeu: a sugestão antiga não vale mais, e agora quem fala é o cliente
async function encerrarSugestao(contatoId) {
    const {
        rows: [linha],
    } = await pool.query(
        `UPDATE analyses SET sugestao = NULL, status = 'pronta', pedido = $2, updated_at = now()
         WHERE contact_id = $1 RETURNING *`,
        [contatoId, randomUUID()],
    );
    if (linha) avisarAnalise(contatoId, paraTela(linha));
}

/* ---------- Pedidos do atendente ---------- */

// Chamada quando a conversa é aberta e quando chega mensagem com ela na tela
export async function lerAnalise(contatoId) {
    const [linha, mensagens] = await Promise.all([
        buscar(contatoId),
        ultimasMensagens(contatoId),
    ]);
    const ultima = mensagens.at(-1);
    if (ultima?.direction !== "in") return paraTela(linha);

    // A tela pergunta de novo quando a transcrição do áudio termina
    if (ultima.midia?.statusTranscricao === "pendente")
        return { ...paraTela(linha), status: "pendente" };

    const travada =
        linha?.status === "pendente" &&
        Date.now() - linha.updated_at > TRAVADA_MS;
    if (linha?.analisada_ate === ultima.id && !travada) return paraTela(linha);

    const pedido = await abrirPedido(contatoId, ultima.id);
    if (pedido) await filaAnalises.add("analisar", { contatoId, pedido });
    return paraTela(await buscar(contatoId));
}

// "Gerar nova": pede uma sugestão diferente da atual. Devolve null se não há conversa
export async function gerarOutra(contatoId) {
    const [contato, mensagens, linha] = await Promise.all([
        buscarContato(contatoId),
        ultimasMensagens(contatoId),
        buscar(contatoId),
    ]);
    if (!contato || !mensagens.length) return null;
    const pedido = await abrirPedido(contatoId, mensagens.at(-1).id);
    const nova = await analisar(contato, mensagens, linha, {
        evitar: linha?.sugestao,
    });
    await guardar(contatoId, pedido, nova, maiorId(mensagens));
    return paraTela(await buscar(contatoId));
}

export async function descartarSugestao(contatoId) {
    const {
        rows: [linha],
    } = await pool.query(
        `UPDATE analyses SET sugestao = NULL, updated_at = now()
         WHERE contact_id = $1 AND status = 'pronta' RETURNING *`,
        [contatoId],
    );
    if (linha) avisarAnalise(contatoId, paraTela(linha));
    return paraTela(linha);
}

export async function apagarAnalise(contatoId) {
    await pool.query("DELETE FROM analyses WHERE contact_id = $1", [contatoId]);
    avisarAnalise(contatoId, null);
}

// Uma mensagem foi apagada ou editada: o resumo pode falar dela, então a próxima análise começa do zero
export async function refazerAnalise(contatoId) {
    const { rowCount } = await pool.query(
        `UPDATE analyses SET resumo = NULL, sugestao = NULL, status = 'pronta', pedido = $2,
           resumida_ate = NULL, analisada_ate = NULL, updated_at = now() WHERE contact_id = $1`,
        [contatoId, randomUUID()],
    );
    if (rowCount) avisarAnalise(contatoId, null);
}

/* ---------- Transcrição ---------- */

export async function guardarTranscricao(midiaId, resultado) {
    const mensagem = await salvarTranscricao(midiaId, resultado);
    if (!mensagem) return;
    // Se a conversa já foi resumida sem o texto deste áudio, ele volta a contar como novo
    await pool.query(
        `UPDATE analyses SET resumida_ate = $2::bigint - 1, analisada_ate = NULL
         WHERE contact_id = $1 AND analisada_ate >= $2::bigint`,
        [mensagem.contact_id, mensagem.id],
    );
    avisarMensagemAtualizada(mensagem);
    if (resultado.status !== "pendente") await pedirTemperatura(mensagem);
}

// A mensagem já foi salva: se a fila falhar, só a transcrição fica com erro
export async function pedirTranscricao(midiaId) {
    if (!iaDisponivel())
        return guardarTranscricao(midiaId, {
            status: "erro",
            erro: "IA não configurada",
        });
    try {
        await filaTranscricao.add("transcrever", { midiaId });
    } catch (err) {
        console.error("Transcrição:", err.message);
        await guardarTranscricao(midiaId, {
            status: "erro",
            erro: "fila indisponível",
        });
    }
}

// Depois de salvar qualquer mensagem, enviada ou recebida
export async function processarNovaMensagem(mensagem) {
    if (mensagem.direction === "out") await encerrarSugestao(mensagem.contact_id);
    if (mensagem.midia?.tipo === "audio")
        await pedirTranscricao(mensagem.midia.id);
    else await pedirTemperatura(mensagem);
}
