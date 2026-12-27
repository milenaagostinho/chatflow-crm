import express from 'express';
import { randomUUID } from 'node:crypto';
import { filaMensagens } from './queue.js';
import { normalizarTelefone } from './phone.js';

function comTempoLimite(promessa, ms = 2000) {
  let timer;
  const limite = new Promise((_, rejeitar) => {
    timer = setTimeout(() => rejeitar(new Error('Redis não respondeu a tempo')), ms);
  });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(timer));
}

const app = express();
app.use(express.json({ limit: '100kb' }));

app.get('/health', async (req, res) => {
  const fila = await comTempoLimite(filaMensagens.getJobCounts('wait', 'active', 'failed'));
  res.json({ ok: true, fila });
});

app.post('/webhooks/whatsapp', async (req, res) => {
  const { externalId, phone, name, text, sentAt } = req.body ?? {};

  const telefone = normalizarTelefone(phone ?? '');
  const nome = typeof name === 'string' ? name.trim() : '';
  const texto = typeof text === 'string' ? text.trim() : '';
  const idExterno = externalId ?? randomUUID();
  const enviadoEm = sentAt ? new Date(sentAt) : new Date();

  const erros = [];
  if (!telefone) erros.push('phone inválido');
  if (!nome || nome.length > 100) erros.push('name obrigatório (até 100 caracteres)');
  if (!texto || texto.length > 4096) erros.push('text obrigatório (até 4096 caracteres)');
  if (typeof idExterno !== 'string' || !/^[\w-]{1,100}$/.test(idExterno)) erros.push('externalId inválido');
  if (Number.isNaN(enviadoEm.getTime())) erros.push('sentAt inválido');
  if (erros.length) return res.status(400).json({ erros });

  await comTempoLimite(filaMensagens.add(
    'entrada',
    { externalId: idExterno, phone: telefone, name: nome, text: texto, sentAt: enviadoEm.toISOString() },
    { jobId: `in-${idExterno}` }, 
  ));

  res.status(202).json({ recebido: true, externalId: idExterno });
});

app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ erros: ['JSON inválido'] });
  console.error(err.message);
  res.status(503).json({ erros: ['Serviço indisponível, tente novamente'] });
});

const porta = Number(process.env.PORT) || 3001;
const servidor = app.listen(porta, () => console.log(`API rodando em http://localhost:${porta}`));

process.on('SIGTERM', async () => {
  servidor.close();
  await filaMensagens.close();
  process.exit(0);
});