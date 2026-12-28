async function lerResposta(resposta) {
    const dados = await resposta.json().catch(() => ({}));
    if (resposta.ok) return dados;
    // A sessão acabou: o CRM volta para o login
    if (resposta.status === 401)
        window.dispatchEvent(new Event("sessao:encerrada"));
    throw new Error(dados.erros?.join(", ") || `Erro ${resposta.status}`);
}

export async function chamarApi(caminho, { method = "GET", body } = {}) {
    const resposta = await fetch(caminho, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
    });
    return lerResposta(resposta);
}

export const TAMANHO_MAXIMO = 16 * 1024 * 1024;

// Envia o arquivo puro e devolve { id, tipo }. O cliente usa o webhook; o atendente, a API do CRM
export async function enviarArquivo(
    arquivo,
    duracao,
    caminho = "/webhooks/whatsapp/midia",
) {
    const resposta = await fetch(caminho, {
        method: "POST",
        headers: {
            "Content-Type": arquivo.type || "application/octet-stream",
            "X-Nome-Arquivo": encodeURIComponent(arquivo.name),
            ...(duracao ? { "X-Duracao": String(duracao) } : {}),
        },
        body: arquivo,
    });
    return lerResposta(resposta);
}
