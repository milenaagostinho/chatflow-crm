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
