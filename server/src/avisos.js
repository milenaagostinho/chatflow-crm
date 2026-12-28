import { Emitter } from "@socket.io/redis-emitter";
import { criarConexaoRedis } from "./redis.js";

export const SALA_CRM = "crm";
export const salaUsuario = (id) => `usuario:${id}`;
export const salaTelefone = (telefone) => `tel:${telefone}`;

const conexao = criarConexaoRedis();
conexao.on("error", (err) => console.error("Avisos:", err.message));
const emissor = new Emitter(conexao);

export function avisarNovaMensagem({ mensagem, contato }) {
    emissor.to(SALA_CRM).emit("mensagem:nova", { mensagem, contato });
    emissor.to(salaTelefone(contato.phone)).emit("mensagem:nova", { mensagem });
}

// Texto editado ou reação: muda nas duas telas
export function avisarMensagemAlterada(telefone, mensagem, contato) {
    emissor.to(SALA_CRM).emit("mensagem:atualizada", { mensagem, contato });
    emissor.to(salaTelefone(telefone)).emit("mensagem:atualizada", { mensagem });
}

// Transcrição pronta (ou com erro): só o CRM vê
export function avisarMensagemAtualizada(mensagem) {
    emissor.to(SALA_CRM).emit("mensagem:atualizada", { mensagem });
}

export function avisarAnalise(contatoId, analise) {
    emissor
        .to(SALA_CRM)
        .emit("analise:atualizada", { contatoId: String(contatoId), analise });
}

// ✓✓ azul no celular do cliente
export function avisarLidas(contato, lidas) {
    if (lidas) emissor.to(salaTelefone(contato.phone)).emit("mensagens:lidas", lidas);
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

/* ---------- Equipe ---------- */

export function avisarNotificacao(usuarioId, notificacao) {
    emissor.to(salaUsuario(usuarioId)).emit("notificacao:nova", notificacao);
}

// Mudou a permissão: só para as telas dessa pessoa
export function avisarUsuario(usuario) {
    emissor.to(salaUsuario(usuario.id)).emit("usuario:atualizado", usuario);
}

export function avisarEquipe() {
    emissor.to(SALA_CRM).emit("equipe:atualizada");
}

// Perdeu o acesso ou teve a senha trocada: a tela volta para o login e a conexão cai
export function desconectarUsuario(usuarioId) {
    const sala = salaUsuario(usuarioId);
    emissor.to(sala).emit("sessao:encerrada");
    emissor.in(sala).disconnectSockets(true);
}
