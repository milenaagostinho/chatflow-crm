// Controla a gravação de voz (simulador e CRM): começar, contar o tempo, descartar ou concluir
import { useEffect, useRef, useState } from 'react';
import { SEGUNDOS_MAXIMOS, comecarGravacao } from './gravador.js';

export function useGravacao({ onPronto, onErro }) {
  const [gravacao, setGravacao] = useState(null);
  const [preparando, setPreparando] = useState(false);
  const [segundos, setSegundos] = useState(0);

  // Saiu da tela gravando (ou esperando a permissão): solta o microfone
  const montado = useRef(true);
  const atual = useRef(null);
  atual.current = gravacao;
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
      atual.current?.cancelar();
    };
  }, []);

  async function gravar() {
    onErro('');
    setPreparando(true);
    try {
      const nova = await comecarGravacao();
      if (!montado.current) return nova.cancelar();
      setSegundos(0);
      setGravacao(nova);
    } catch (erro) {
      onErro(erro.message);
    } finally {
      setPreparando(false);
    }
  }

  function cancelar() {
    gravacao.cancelar();
    setGravacao(null);
  }

  async function concluir() {
    setGravacao(null);
    setPreparando(true);
    try {
      onPronto(await gravacao.concluir());
    } catch {
      onErro('Não foi possível gravar o áudio. Tente de novo.');
    } finally {
      setPreparando(false);
    }
  }

  const concluirAtual = useRef(null);
  concluirAtual.current = concluir;
  useEffect(() => {
    if (!gravacao) return;
    const inicio = Date.now();
    const relogio = setInterval(() => {
      const passou = Math.floor((Date.now() - inicio) / 1000);
      setSegundos(passou);
      if (passou >= SEGUNDOS_MAXIMOS) {
        clearInterval(relogio);
        concluirAtual.current();
      }
    }, 250);
    return () => clearInterval(relogio);
  }, [gravacao]);

  return { gravando: Boolean(gravacao), segundos, preparando, gravar, cancelar, concluir };
}
