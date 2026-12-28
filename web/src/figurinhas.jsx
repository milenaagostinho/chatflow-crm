// Figurinhas do simulador, desenhadas para o projeto. O mesmo id é validado em server/src/midia.js
import gato from './figurinhas/gato.svg';
import cachorro from './figurinhas/cachorro.svg';
import coruja from './figurinhas/coruja.svg';
import raposa from './figurinhas/raposa.svg';
import coelho from './figurinhas/coelho.svg';
import pinguim from './figurinhas/pinguim.svg';
import sapo from './figurinhas/sapo.svg';
import panda from './figurinhas/panda.svg';

export const FIGURINHAS = {
  animadas: { coelho, pinguim, sapo, panda },
  estaticas: { gato, cachorro, coruja, raposa },
};
const TODAS = { ...FIGURINHAS.animadas, ...FIGURINHAS.estaticas };

export function Figurinha({ id }) {
  return <img className="figurinha" src={TODAS[id]} alt={`Figurinha de ${id}`} draggable="false" />;
}
