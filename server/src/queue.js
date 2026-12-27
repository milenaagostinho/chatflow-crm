import { Queue } from 'bullmq';
import { criarConexaoRedisApi } from './redis.js';

export const NOME_FILA = 'mensagens';

export const filaMensagens = new Queue(NOME_FILA, {
  connection: criarConexaoRedisApi(),
  defaultJobOptions: {
    attempts: 5,                                   
    backoff: { type: 'exponential', delay: 1000 }, 
    removeOnComplete: { count: 10000 },            
    removeOnFail: { age: 7 * 24 * 3600 },          
  },
});

// Fila separada: a IA é lenta e não pode segurar a chegada das mensagens
export const NOME_FILA_TRANSCRICAO = 'transcricoes';

export const filaTranscricao = new Queue(NOME_FILA_TRANSCRICAO, {
  connection: criarConexaoRedisApi(),
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: true,
    removeOnFail: { age: 7 * 24 * 3600 },
  },
});
filaTranscricao.on('error', (err) => console.error('Fila de transcrição:', err.message));

// Mostra erros de conexão em uma linha só, sem derrubar a API
filaMensagens.on('error', (err) => console.error('Fila:', err.message));