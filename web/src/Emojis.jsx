import { useEffect, useRef, useState } from 'react';
import { FIGURINHAS, Figurinha } from './figurinhas.jsx';

const GRUPOS = {
  '😀': ['Rostos', '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 😴 😷 🤒 🤕 🤢 🤧 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😨 😰 😥 😢 😭 😱 😖 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 💀 💩 🤡 👻 👽 🤖'],
  '👋': ['Mãos e pessoas', '👋 🤚 ✋ 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💪 👀 👂 👃 👄 👶 👧 👦 👩 👨 👵 👴 🙋 🙆 🙅 🤷 🤦 💁 🙇 👷 👪'],
  '❤️': ['Corações e símbolos', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 💕 💞 💓 💗 💖 💘 💝 💯 ✨ ⭐ 🌟 💫 🔥 💥 💤 ✅ ❌ ❗ ❓ ⚠️ 🚫 ➡️ ⬅️ ⬆️ ⬇️ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪'],
  '🐶': ['Animais e natureza', '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦆 🦉 🐴 🦄 🐝 🦋 🐌 🐞 🐢 🐍 🐙 🐠 🐬 🐳 🌵 🌲 🌳 🌴 🌱 🍀 🌸 🌹 🌻 🌞 🌙 ☀️ ⛅ 🌧️ ⛈️ ❄️ 🌈 🌊'],
  '🍕': ['Comidas e bebidas', '🍏 🍎 🍌 🍉 🍇 🍓 🍒 🍍 🥭 🥥 🥑 🍅 🌽 🥕 🍞 🧀 🥚 🍳 🥓 🍔 🍟 🍕 🌭 🥪 🌮 🥗 🍝 🍜 🍣 🍤 🍚 🍦 🍩 🍪 🎂 🍰 🍫 🍬 🍿 ☕ 🍵 🥤 🍺 🍻 🥂 🍷 🍹'],
  '🏠': ['Casa e objetos', '🏠 🏡 🏢 🏗️ 🛋️ 🪑 🚪 🪟 🛏️ 🚿 🛁 🚽 🍽️ 🪚 🔨 🔧 🪛 📐 📏 🧰 🔑 💡 🔌 📱 💻 📷 🎥 📞 📦 🚚 🛒 💰 💳 💵 🧾 📄 📎 📌 📅 ⏰ ⌛ ✏️ 📝 📚 🎁 🎈 🎉 🎊 🏆 ⚽ 🎵 🎤 🎧 🎮 🚗 🚌 ✈️ 🏖️'],
};

export default function Emojis({ onEscolher, onFigurinha, onFechar }) {
  const [aba, setAba] = useState('emojis');
  const [grupo, setGrupo] = useState('😀');
  const caixa = useRef(null);

  useEffect(() => {
    const clicou = (e) =>
      !caixa.current.contains(e.target) && !e.target.closest('[data-abre-emojis]') && onFechar();
    const teclou = (e) => e.key === 'Escape' && onFechar();
    document.addEventListener('mousedown', clicou);
    document.addEventListener('keydown', teclou);
    return () => {
      document.removeEventListener('mousedown', clicou);
      document.removeEventListener('keydown', teclou);
    };
  }, [onFechar]);

  const [titulo, lista] = GRUPOS[grupo];
  return (
    <div className="wa-emojis" ref={caixa} role="dialog" aria-label="Emojis e figurinhas">
      {aba === 'emojis' ? (
        <>
          <nav>
            {Object.entries(GRUPOS).map(([icone, [nome]]) => (
              <button key={icone} type="button" aria-label={nome} aria-pressed={grupo === icone} onClick={() => setGrupo(icone)}>
                {icone}
              </button>
            ))}
          </nav>
          <h2>{titulo}</h2>
          <div className="wa-emojis-lista" key={grupo}>
            {lista.split(' ').map((emoji) => (
              <button key={emoji} type="button" onClick={() => onEscolher(emoji)}>{emoji}</button>
            ))}
          </div>
        </>
      ) : (
        <div className="wa-figurinhas">
          {[['Animadas', FIGURINHAS.animadas], ['Estáticas', FIGURINHAS.estaticas]].map(([nome, grupoDeFigurinhas]) => (
            <section key={nome}>
              <h2>{nome}</h2>
              <div>
                {Object.keys(grupoDeFigurinhas).map((id) => (
                  <button key={id} type="button" onClick={() => onFigurinha(id)}><Figurinha id={id} /></button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      <footer>
        {[['emojis', 'Emojis'], ['figurinhas', 'Figurinhas']].map(([valor, nome]) => (
          <button key={valor} type="button" aria-pressed={aba === valor} onClick={() => setAba(valor)}>{nome}</button>
        ))}
      </footer>
    </div>
  );
}
