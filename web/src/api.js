export async function chamarApi(caminho, { method = "GET", body } = {}) {
    const resposta = await fetch(caminho, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
    });
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok)
        throw new Error(dados.erros?.join(", ") || `Erro ${resposta.status}`);
    return dados;
}

export const TAMANHO_MAXIMO = 16 * 1024 * 1024;

// Envia o arquivo puro e devolve { id, tipo }
export async function enviarArquivo(arquivo, duracao) {
    const resposta = await fetch("/webhooks/whatsapp/midia", {
        method: "POST",
        headers: {
            "Content-Type": arquivo.type || "application/octet-stream",
            "X-Nome-Arquivo": encodeURIComponent(arquivo.name),
            ...(duracao ? { "X-Duracao": String(duracao) } : {}),
        },
        body: arquivo,
    });
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok)
        throw new Error(dados.erros?.join(", ") || `Erro ${resposta.status}`);
    return dados;
}
