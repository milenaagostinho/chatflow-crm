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

// Transcrição pronta (ou com erro): só o CRM vê
export function avisarMensagemAtualizada(mensagem) {
    emissor.to(SALA_CRM).emit("mensagem:atualizada", { mensagem });
}

export function avisarContatoAtualizado(contato) {
    emissor.to(SALA_CRM).emit("contato:atualizado", contato);
}

export function avisarContatoRemovido(contato) {
  emissor.to(SALA_CRM).emit('contato:removido', { id: contato.id });
  emissor.to(salaTelefone(contato.phone)).emit('conversa:apagada', {});
}

export function avisarConversaApagada(contato) {
  emissor.to(SALA_CRM).emit('conversa:apagada', contato);
  emissor.to(salaTelefone(contato.phone)).emit('conversa:apagada', {});
}

export function avisarMensagemRemovida(mensagemId, { contato }) {
  emissor.to(SALA_CRM).emit('mensagem:removida', { mensagemId, contato });
  emissor.to(salaTelefone(contato.phone)).emit('mensagem:removida', { mensagemId });
}

// Notas e tarefas: a tela que estiver mostrando esse contato recarrega
export function avisarFichaAtualizada(contatoId) {
  emissor.to(SALA_CRM).emit('ficha:atualizada', { contatoId });
}
