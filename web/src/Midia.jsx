// Foto, áudio ou arquivo dentro de um balão (usado no simulador e no CRM)
import { useEffect, useRef, useState } from 'react';
import { Icone } from './icones.jsx';
import './midia.css';

export function formatarDuracao(segundos) {
  const s = Math.round(segundos || 0);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function formatarTamanho(bytes) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export default function Midia({ midia }) {
  // "url" existe só enquanto o arquivo ainda está sendo enviado
  const url = midia.url ?? `/api/midias/${midia.id}`;

  if (midia.tipo === 'audio') return <Audio url={url} duracao={midia.duracao} />;
  if (midia.tipo === 'foto') return <Foto url={url} midia={midia} />;
  return (
    <a className="midia midia-arquivo" href={url} download={midia.nome}>
      <Icone nome="arquivo" />
      <span>
        <strong>{midia.nome}</strong>
        <small>{formatarTamanho(midia.tamanho)}</small>
      </span>
      <Icone nome="baixar" />
    </a>
  );
}

// Foto por cima da tela inteira. "arquivo" é o nome usado ao baixar
export function FotoAmpliada({ url, nome, baixar = url, arquivo = nome, onFechar }) {
  return (
    <dialog
      className="midia-modal"
      aria-label={nome}
      ref={(d) => d && !d.open && d.showModal()}
      onClose={onFechar}
      onClick={(e) => e.target.tagName !== 'IMG' && !e.target.closest('header') && onFechar()}
    >
      <header>
        <span>{nome}</span>
        <a href={baixar} download={arquivo} aria-label="Baixar foto"><Icone nome="baixar" /></a>
        <button type="button" aria-label="Fechar foto" onClick={onFechar}><Icone nome="fechar" /></button>
      </header>
      <div>
        <img src={url} alt={`Foto: ${nome}`} />
      </div>
    </dialog>
  );
}

function Foto({ url, midia }) {
  const [aberta, setAberta] = useState(false);

  return (
    // Os cliques daqui não chegam ao balão (no CRM, clicar nele seleciona a mensagem)
    <div className="midia" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="midia-foto" aria-label="Ampliar foto" onClick={() => setAberta(true)}>
        <img src={url} alt={`Foto: ${midia.nome}`} />
      </button>
      {aberta && (
        <FotoAmpliada
          url={url}
          nome={midia.nome}
          baixar={midia.url ?? `${url}?baixar=1`}
          onFechar={() => setAberta(false)}
        />
      )}
    </div>
  );
}

let tocandoAgora = null; // só um áudio toca por vez

function Audio({ url, duracao }) {
  const audio = useRef(null);
  const [tocando, setTocando] = useState(false);
  const [posicao, setPosicao] = useState(0);
  const [total, setTotal] = useState(duracao || 0);
  const [erro, setErro] = useState(false);

  useEffect(() => { if (duracao) setTotal(duracao); }, [duracao]);

  function alternar() {
    const a = audio.current;
    if (!a.paused) return a.pause();
    if (tocandoAgora !== a) tocandoAgora?.pause();
    tocandoAgora = a;
    a.play().catch((e) => e.name !== 'AbortError' && setErro(true));
  }

  return (
    <div className="midia midia-audio" onClick={(e) => e.stopPropagation()}>
      <button type="button" onClick={alternar} aria-label={tocando ? 'Pausar áudio' : 'Tocar áudio'}>
        <Icone nome={tocando ? 'pausar' : 'tocar'} />
      </button>
      <div>
        <input
          type="range"
          aria-label="Posição do áudio"
          min={0}
          max={total || 1}
          step="any"
          value={Math.min(posicao, total || 1)}
          style={{ '--andou': `${total ? Math.min(100, (posicao / total) * 100) : 0}%` }}
          onChange={(e) => {
            audio.current.currentTime = Number(e.target.value);
            setPosicao(Number(e.target.value));
          }}
        />
        <small>{erro ? 'Não foi possível tocar' : formatarDuracao(posicao || total)}</small>
      </div>
      <audio
        ref={audio}
        src={url}
        preload={duracao ? 'none' : 'metadata'}
        onPlay={() => { setErro(false); setTocando(true); }}
        onPause={() => setTocando(false)}
        onEnded={() => { setTocando(false); setPosicao(0); }}
        onTimeUpdate={(e) => setPosicao(e.target.ended ? 0 : e.target.currentTime)}
        onLoadedMetadata={(e) => Number.isFinite(e.target.duration) && setTotal(e.target.duration)}
      />
    </div>
  );
}
