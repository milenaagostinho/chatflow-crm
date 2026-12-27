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

// Mostra erros de conexão em uma linha só, sem derrubar a API
filaMensagens.on('error', (err) => console.error('Fila:', err.message));