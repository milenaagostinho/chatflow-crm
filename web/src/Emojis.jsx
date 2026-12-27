import { useEffect, useRef, useState } from 'react';

const GRUPOS = {
  '😀': ['Rostos', '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 😴 😷 🤒 🤕 🤢 🤧 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😨 😰 😥 😢 😭 😱 😖 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 💀 💩 🤡 👻 👽 🤖'],
  '👋': ['Mãos e pessoas', '👋 🤚 ✋ 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💪 👀 👂 👃 👄 👶 👧 👦 👩 👨 👵 👴 🙋 🙆 🙅 🤷 🤦 💁 🙇 👷 👪'],
  '❤️': ['Corações e símbolos', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 💕 💞 💓 💗 💖 💘 💝 💯 ✨ ⭐ 🌟 💫 🔥 💥 💤 ✅ ❌ ❗ ❓ ⚠️ 🚫 ➡️ ⬅️ ⬆️ ⬇️ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪'],
  '🐶': ['Animais e natureza', '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦆 🦉 🐴 🦄 🐝 🦋 🐌 🐞 🐢 🐍 🐙 🐠 🐬 🐳 🌵 🌲 🌳 🌴 🌱 🍀 🌸 🌹 🌻 🌞 🌙 ☀️ ⛅ 🌧️ ⛈️ ❄️ 🌈 🌊'],
  '🍕': ['Comidas e bebidas', '🍏 🍎 🍌 🍉 🍇 🍓 🍒 🍍 🥭 🥥 🥑 🍅 🌽 🥕 🍞 🧀 🥚 🍳 🥓 🍔 🍟 🍕 🌭 🥪 🌮 🥗 🍝 🍜 🍣 🍤 🍚 🍦 🍩 🍪 🎂 🍰 🍫 🍬 🍿 ☕ 🍵 🥤 🍺 🍻 🥂 🍷 🍹'],
  '🏠': ['Casa e objetos', '🏠 🏡 🏢 🏗️ 🛋️ 🪑 🚪 🪟 🛏️ 🚿 🛁 🚽 🍽️ 🪚 🔨 🔧 🪛 📐 📏 🧰 🔑 💡 🔌 📱 💻 📷 🎥 📞 📦 🚚 🛒 💰 💳 💵 🧾 📄 📎 📌 📅 ⏰ ⌛ ✏️ 📝 📚 🎁 🎈 🎉 🎊 🏆 ⚽ 🎵 🎤 🎧 🎮 🚗 🚌 ✈️ 🏖️'],
};

export default function Emojis({ onEscolher, onFechar }) {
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
    <div className="wa-emojis" ref={caixa} role="dialog" aria-label="Emojis">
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
    </div>
  );
}
