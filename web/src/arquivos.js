// Arquivos escolhidos para enviar, no simulador e no CRM
import { TAMANHO_MAXIMO } from './api.js';
import { paraWav } from './gravador.js';

const FOTOS = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const AUDIOS_ACEITOS = ['audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/wav', 'audio/x-wav'];

export function problemaNoArquivo(arquivo) {
  if (!arquivo.size) return 'Este arquivo está vazio.';
  if (arquivo.size > TAMANHO_MAXIMO) return 'O arquivo passa do limite de 16 MB.';
  return '';
}

// Dados do arquivo escolhido, para mostrar antes de o servidor responder
export async function prepararArquivo(arquivo) {
  let duracao;
  // Áudios em outros formatos (m4a, webm...) viram WAV para a IA conseguir transcrever
  if (arquivo.type.startsWith('audio/') && !AUDIOS_ACEITOS.includes(arquivo.type)) {
    try {
      const wav = await paraWav(arquivo, arquivo.name.replace(/\.\w+$/, '') + '.wav');
      if (wav.arquivo.size <= TAMANHO_MAXIMO) ({ arquivo, duracao } = wav);
    } catch {
      // o navegador não abre este áudio: vai do jeito que está
    }
  }
  return criarAnexo(arquivo, duracao);
}

export function criarAnexo(arquivo, duracao) {
  const tipo = FOTOS.includes(arquivo.type) ? 'foto' : arquivo.type.startsWith('audio/') ? 'audio' : 'arquivo';
  return {
    arquivo,
    midia: { tipo, nome: arquivo.name, tamanho: arquivo.size, duracao, url: URL.createObjectURL(arquivo) },
  };
}
