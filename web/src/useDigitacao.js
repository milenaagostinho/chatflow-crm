// Avisa o outro lado enquanto a pessoa digita (simulador e CRM): repete a cada 2 s e para após 4 s sem digitar
import { useCallback, useEffect, useRef } from 'react';

// "avisar" recebe true ou false e precisa ser estável (useCallback)
export function useDigitacao(avisar) {
  const estado = useRef({ avisando: false, avisadoEm: 0, parada: null });

  const parar = useCallback(() => {
    const e = estado.current;
    clearTimeout(e.parada);
    if (e.avisando) avisar(false);
    e.avisando = false;
    e.avisadoEm = 0;
  }, [avisar]);

  // Saiu da tela ou trocou de conversa
  useEffect(() => parar, [parar]);

  const registrar = useCallback((texto) => {
    if (!texto.trim()) return parar();
    const e = estado.current;
    clearTimeout(e.parada);
    e.parada = setTimeout(parar, 4000);
    e.avisando = true;
    if (Date.now() - e.avisadoEm < 2000) return;
    e.avisadoEm = Date.now();
    avisar(true);
  }, [avisar, parar]);

  return { registrar, parar };
}
