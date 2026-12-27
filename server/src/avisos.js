import { Emitter } from "@socket.io/redis-emitter";
import { criarConexaoRedis } from "./redis.js";

export const SALA_CRM = "crm";
export const salaTelefone = (telefone) => `tel:${telefone}`;

const conexao = criarConexaoRedis();
conexao.on("error", (err) => console.error("Avisos:", err.message));
const emissor = new Emitter(conexao);

export function avisarNovaMensagem({ mensagem, contato }) {
    emissor.to(SALA_CRM).emit("mensagem:nova", { mensagem, contato });
    emissor.to(salaTelefone(contato.phone)).emit("mensagem:nova", { mensagem });
}

export function avisarContatoAtualizado(contato) {
    emissor.to(SALA_CRM).emit("contato:atualizado", contato);
}
