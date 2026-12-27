// Grava o microfone e entrega um WAV: toca em qualquer navegador e a IA aceita
const TAXA = 16000; // suficiente para voz
export const SEGUNDOS_MAXIMOS = 300;

function escreverWav(amostras) {
  const dados = new DataView(new ArrayBuffer(44 + amostras.length * 2));
  const texto = (posicao, valor) => [...valor].forEach((c, i) => dados.setUint8(posicao + i, c.charCodeAt(0)));
  texto(0, 'RIFF');
  dados.setUint32(4, 36 + amostras.length * 2, true);
  texto(8, 'WAVEfmt ');
  dados.setUint32(16, 16, true);
  dados.setUint16(20, 1, true); // PCM
  dados.setUint16(22, 1, true); // mono
  dados.setUint32(24, TAXA, true);
  dados.setUint32(28, TAXA * 2, true);
  dados.setUint16(32, 2, true);
  dados.setUint16(34, 16, true);
  texto(36, 'data');
  dados.setUint32(40, amostras.length * 2, true);
  amostras.forEach((a, i) => dados.setInt16(44 + i * 2, Math.max(-1, Math.min(1, a)) * 32767, true));
  return dados.buffer;
}

// Converte qualquer áudio que o navegador saiba abrir
export async function paraWav(blob, nome) {
  const contexto = new AudioContext();
  try {
    const original = await contexto.decodeAudioData(await blob.arrayBuffer());
    const destino = new OfflineAudioContext(1, Math.max(1, Math.ceil(original.duration * TAXA)), TAXA);
    const fonte = destino.createBufferSource();
    fonte.buffer = original;
    fonte.connect(destino.destination);
    fonte.start();
    const pronto = await destino.startRendering();
    return {
      arquivo: new File([escreverWav(pronto.getChannelData(0))], nome, { type: 'audio/wav' }),
      duracao: original.duration,
    };
  } finally {
    contexto.close();
  }
}

export async function comecarGravacao() {
  if (!navigator.mediaDevices?.getUserMedia)
    throw new Error('O navegador só libera o microfone em localhost ou em um endereço https.');
  let microfone;
  try {
    microfone = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (erro) {
    throw new Error(erro.name === 'NotAllowedError'
      ? 'Libere o microfone nas permissões do navegador para gravar.'
      : 'Nenhum microfone disponível.');
  }

  const gravador = new MediaRecorder(microfone);
  const partes = [];
  gravador.ondataavailable = (e) => partes.push(e.data);
  const parou = new Promise((resolver) => { gravador.onstop = resolver; });
  gravador.start();

  async function parar() {
    if (gravador.state !== 'inactive') gravador.stop();
    await parou;
    microfone.getTracks().forEach((faixa) => faixa.stop());
  }

  return {
    cancelar: parar,
    async concluir() {
      await parar();
      return paraWav(new Blob(partes, { type: gravador.mimeType }), 'audio.wav');
    },
  };
}
