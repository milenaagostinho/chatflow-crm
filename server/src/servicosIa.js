// Serviços de IA: até dois, no formato da OpenAI (Gemini, Groq, Ollama...). Quando algo falha:
// 1. erro passageiro: tenta o mesmo modelo de novo, esperando um pouco mais a cada vez;
// 2. não resolveu: passa para o próximo modelo do mesmo serviço;
// 3. o serviço está fora do ar: passa para o segundo serviço.
// Quem falhou fica em pausa por 5 minutos, para as próximas chamadas não perderem tempo com ele.

const ESPERAS_MS = [400, 1200]; // antes da 2ª e da 3ª tentativa
const PAUSA_MS = 5 * 60 * 1000;

export const ehGemini = (url) =>
    url.includes("generativelanguage.googleapis.com");

function lerServico(prefixo) {
    const ler = (nome) => (process.env[`${prefixo}_${nome}`] || "").trim();
    return {
        url: ler("BASE_URL").replace(/\/+$/, ""),
        chave: ler("API_KEY"),
        modelo: ler("MODEL"),
        modeloSugestao: ler("SUGGESTION_MODEL"),
        modeloAudio: ler("TRANSCRIPTION_MODEL"),
        modeloDecisao: ler("DECISION_MODEL"),
        reservas: ler("FALLBACK_MODELS"),
    };
}

// Serviços na internet (https) exigem chave; um servidor local, como o Ollama, não
const SERVICOS = ["AI", "AI2"]
    .map(lerServico)
    .filter((s) => s.url && s.modelo && (s.chave || s.url.startsWith("http://")));

export const iaDisponivel = () => SERVICOS.length > 0;
// A Decisions API só existe no Gemini
export const decisaoDisponivel = () => SERVICOS.some((s) => ehGemini(s.url));

/* ---------- Que modelo usar ---------- */

function modelosDe(servico, tarefa) {
    const { url, modelo } = servico;
    const gemini = ehGemini(url);
    if (tarefa === "decisao")
        return gemini
            ? [
                  ...new Set(
                      [
                          servico.modeloDecisao,
                          "gemini-decision-2",
                          "gemini-decision-1",
                      ].filter(Boolean),
                  ),
              ]
            : [];
    if (tarefa === "audio" && !gemini)
        return [
            servico.modeloAudio ||
                (url.includes("groq.com") ? "whisper-large-v3-turbo" : "whisper-1"),
        ];
    // A sugestão é um texto curto: no Gemini, o modelo leve responde antes e gasta menos
    const preferido =
        tarefa === "audio"
            ? servico.modeloAudio
            : servico.modeloSugestao || (gemini && "gemini-3.5-flash-lite");
    const reservas =
        servico.reservas ||
        (gemini ? "gemini-3.6-flash,gemini-3.5-flash-lite" : "");
    return [
        ...new Set(
            [preferido, modelo, ...reservas.split(",").map((m) => m.trim())].filter(
                Boolean,
            ),
        ),
    ];
}

/* ---------- Erros ---------- */

// repetir: vale tentar o mesmo modelo de novo. foraDoAr: nem adianta tentar outro modelo do serviço.
// definitivo: tentar mais tarde também não resolve
export function criarErro(mensagem, tipo = {}) {
    return Object.assign(new Error(mensagem), tipo);
}

export async function erroDaResposta(resposta) {
    const { status } = resposta;
    const detalhe = (await resposta.text().catch(() => "")).slice(0, 300);
    console.error(`IA: resposta ${status}`, detalhe);
    if (status === 429) return criarErro("limite de uso da IA atingido");
    if (status >= 500)
        return criarErro(`a IA está sobrecarregada (erro ${status})`, {
            repetir: true,
        });
    // 404 (modelo não existe) e 408 podem dar certo com outro modelo; chave errada, não
    const definitivo = ![404, 408].includes(status);
    return criarErro(`a IA respondeu com erro ${status}`, {
        definitivo,
        foraDoAr: [401, 403].includes(status),
    });
}

function traduzirErro(erro) {
    if (erro.name === "TimeoutError")
        return criarErro("a IA demorou demais", { foraDoAr: true });
    if (erro.message === "fetch failed")
        return criarErro("não foi possível conectar à IA", {
            repetir: true,
            foraDoAr: true,
        });
    return erro;
}

/* ---------- Tentativas ---------- */

const pausados = new Map(); // "url modelo" -> quando voltar a tentar
const nomeDe = ({ servico, modelo }) => `${servico.url} ${modelo}`;
const emPausa = (opcao) => pausados.get(nomeDe(opcao)) > Date.now();
const pausar = (opcao) => pausados.set(nomeDe(opcao), Date.now() + PAUSA_MS);

async function comTentativas(opcao, executar) {
    for (let i = 0; ; i++) {
        try {
            return await executar(opcao);
        } catch (original) {
            const erro = traduzirErro(original);
            if (!erro.repetir || i >= ESPERAS_MS.length) throw erro;
            console.error(
                `IA: ${opcao.modelo} falhou (${erro.message}), tentando de novo`,
            );
            await new Promise((seguir) => setTimeout(seguir, ESPERAS_MS[i]));
        }
    }
}

// "executar" recebe { servico, modelo } e devolve a resposta. O resultado é o do primeiro que der certo
export async function chamarIa(tarefa, executar) {
    const todas = SERVICOS.flatMap((servico) =>
        modelosDe(servico, tarefa).map((modelo) => ({ servico, modelo })),
    );
    const livres = todas.filter((opcao) => !emPausa(opcao));
    const opcoes = livres.length ? livres : todas; // tudo em pausa: tenta mesmo assim

    const erros = [];
    const caidos = new Set();
    for (const opcao of opcoes) {
        const { servico, modelo } = opcao;
        if (caidos.has(servico)) continue;
        try {
            const resposta = await comTentativas(opcao, executar);
            pausados.delete(nomeDe(opcao));
            return { resposta, modelo };
        } catch (erro) {
            erros.push(erro);
            console.error(`IA: desistiu de ${modelo} (${erro.message})`);
            if (!erro.definitivo || erro.foraDoAr) pausar(opcao);
            // Sem outro serviço para usar, ainda vale tentar os outros modelos deste
            const haOutro = opcoes.some(
                (o) => o.servico !== servico && !caidos.has(o.servico),
            );
            if (erro.definitivo || (erro.foraDoAr && haOutro)) {
                caidos.add(servico);
                if (erro.foraDoAr)
                    todas.filter((o) => o.servico === servico).forEach(pausar);
            }
        }
    }
    throw criarErro(erros.at(-1)?.message ?? "IA não configurada", {
        definitivo: erros.every((e) => e.definitivo),
    });
}

/* ---------- Pergunta em texto (ou com áudio, no Gemini) ---------- */

export async function perguntar({ servico, modelo }, mensagens, { temperatura, tempoLimite }) {
    const inicio = Date.now();
    const resposta = await fetch(`${servico.url}/chat/completions`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...cabecalhoDaChave(servico),
        },
        body: JSON.stringify({
            model: modelo,
            temperature: temperatura,
            // São tarefas simples: menos raciocínio, resposta mais rápida
            ...(ehGemini(servico.url) ? { reasoning_effort: "low" } : {}),
            messages: mensagens,
        }),
        signal: AbortSignal.timeout(tempoLimite),
    });
    if (!resposta.ok) throw await erroDaResposta(resposta);
    const dados = await resposta.json();
    const { prompt_tokens: lidos = "?", completion_tokens: escritos = "?" } =
        dados.usage ?? {};
    console.log(
        `IA: ${modelo}, ${Date.now() - inicio} ms, ${lidos} tokens lidos e ${escritos} escritos`,
    );
    return dados.choices?.[0]?.message?.content ?? "";
}

/* ---------- Decisão entre opções fixas (só Gemini) ---------- */

// Fica fora do endereço no formato da OpenAI: .../v1beta/openai -> .../v1beta/decisions
export async function decidir({ servico, modelo }, conteudo, perguntas, tempoLimite) {
    const inicio = Date.now();
    const resposta = await fetch(
        `${servico.url.replace(/\/openai$/, "")}/decisions`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": servico.chave,
            },
            body: JSON.stringify({
                model: modelo,
                input: conteudo,
                questions: perguntas,
            }),
            signal: AbortSignal.timeout(tempoLimite),
        },
    );
    if (!resposta.ok) throw await erroDaResposta(resposta);
    const { answers, usage } = await resposta.json();
    console.log(
        `IA: ${modelo}, ${Date.now() - inicio} ms, ${usage?.total_input_tokens ?? "?"} tokens lidos`,
    );
    if (!Object.keys(perguntas).every((nome) => answers?.[nome]))
        throw criarErro("a IA respondeu em um formato inesperado");
    return answers;
}

export const cabecalhoDaChave = ({ chave }) =>
    chave ? { Authorization: `Bearer ${chave}` } : {};
