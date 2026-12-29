import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { chamarApi, enviarArquivo } from '../api.js';
import { criarAnexo, prepararArquivo, problemaNoArquivo } from '../arquivos.js';
import { conectarSocket } from '../socket.js';
import { formatarHora, formatarTelefone, normalizarTelefone } from '../telefone.js';
import { useDigitacao } from '../useDigitacao.js';
import { useGravacao } from '../useGravacao.js';
import { gerarConversas } from '../conversasFake.js';
import { DIAS, EMPRESA, estaAberta } from '../empresa.js';
import Emojis from '../Emojis.jsx';
import { Figurinha } from '../figurinhas.jsx';
import Midia, { FotoAmpliada, formatarDuracao, formatarTamanho } from '../Midia.jsx';
import { Icone, Selo } from '../icones.jsx';
import '../simulador.css';

const CHAVE_PERFIL = 'simulador:perfil'; // desta aba: cada aba é um cliente
const CHAVE_ULTIMO = 'simulador:ultimo'; // último cliente usado neste navegador
const CHAVE_TEMA = 'simulador:tema';

function lerTema() {
  try {
    return localStorage.getItem(CHAVE_TEMA) === 'escuro' ? 'escuro' : 'claro';
  } catch {
    return 'claro';
  }
}

// Lista de textos guardada no navegador (mensagens favoritas, conversas fixadas...)
function useListaSalva(chave) {
  const [lista, setLista] = useState(() => {
    try {
      const salva = JSON.parse(localStorage.getItem(chave));
      return Array.isArray(salva) ? salva : [];
    } catch {
      return [];
    }
  });
  const alternar = useCallback((item) => {
    setLista((atual) => (atual.includes(item) ? atual.filter((x) => x !== item) : [...atual, item]));
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(chave, JSON.stringify(lista));
    } catch {
      // vale só até recarregar
    }
  }, [chave, lista]);
  return [lista, alternar];
}

function lerUltimo() {
  try {
    const { nome, telefone } = JSON.parse(localStorage.getItem(CHAVE_ULTIMO));
    return nome && normalizarTelefone(telefone) ? { nome, telefone } : null;
  } catch {
    return null; // nunca entrou, ou o navegador bloqueia o armazenamento
  }
}

export default function Simulador() {
  const [perfil, setPerfil] = useState(() => JSON.parse(sessionStorage.getItem(CHAVE_PERFIL) || 'null'));

  const [tema, setTema] = useState(lerTema);

  function trocarTema() {
    const novo = tema === 'escuro' ? 'claro' : 'escuro';
    setTema(novo);
    try {
      localStorage.setItem(CHAVE_TEMA, novo);
    } catch {
      // vale só até recarregar
    }
  }

  function entrar(novoPerfil) {
    sessionStorage.setItem(CHAVE_PERFIL, JSON.stringify(novoPerfil));
    try {
      localStorage.setItem(CHAVE_ULTIMO, JSON.stringify(novoPerfil));
    } catch {
      // só perde o atalho "Continuar como"
    }
    setPerfil(novoPerfil);
  }

  function sair() {
    sessionStorage.removeItem(CHAVE_PERFIL);
    setPerfil(null);
  }

  return (
    <div className="wa-fundo" data-tema={tema}>
      {perfil ? <Conversa perfil={perfil} onSair={sair} tema={tema} onTrocarTema={trocarTema} /> : <Entrada onEntrar={entrar} />}
    </div>
  );
}

function Entrada({ onEntrar }) {
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [erro, setErro] = useState('');
  const [ultimo] = useState(lerUltimo);

  function enviar(evento) {
    evento.preventDefault();
    const numero = normalizarTelefone(telefone);
    if (!nome.trim()) return setErro('Digite seu nome.');
    if (!numero) return setErro('Telefone inválido. Use DDD + número, ex: (11) 98888-7777.');
    onEntrar({ nome: nome.trim(), telefone: numero });
  }

  return (
    <div className="wa-entrada">
      <header><Marca /></header>
      <main>
        <section className="wa-conectar">
          <div>
            <h1>Conecte-se para conversar</h1>
            <ol>
              <li>Digite seu <b>nome</b></li>
              <li>Informe seu <b>telefone</b> com DDD</li>
              <li>Clique em <b>Conectar</b> e comece a conversar</li>
            </ol>
          </div>

          <form onSubmit={enviar} noValidate>
            <label>
              Seu nome
              <input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                autoComplete="name"
                maxLength={100}
                autoFocus
              />
            </label>
            <label>
              Seu telefone
              <span className="wa-telefone">
                <span>+55</span>
                <input
                  value={telefone}
                  onChange={(e) => setTelefone(e.target.value)}
                  placeholder="(11) 98888-7777"
                  inputMode="tel"
                  autoComplete="tel-national"
                />
              </span>
            </label>
            {erro && <p className="wa-erro" role="alert">{erro}</p>}
            <button type="submit" className="wa-principal">Conectar</button>
            {ultimo && (
              <button type="button" className="wa-continuar" onClick={() => onEntrar(ultimo)}>
                <span className="wa-avatar">{ultimo.nome[0].toUpperCase()}</span>
                <span>
                  <strong>Continuar como {ultimo.nome}</strong>
                  {formatarTelefone(ultimo.telefone)}
                </span>
              </button>
            )}
          </form>
        </section>
        <p className="wa-dica">Para usar outro número ao mesmo tempo, abra outra aba.</p>
      </main>
    </div>
  );
}

function Marca() {
  return (
    <span className="wa-marca">
      <span><Icone nome="conversas" /></span>
      ChatFlow
    </span>
  );
}

function Carregando({ falhou, onSair }) {
  return (
    <div className="wa-carregando" role="status">
      <Marca />
      <div className="wa-barra" />
      <p>{falhou ? 'Sem conexão com o servidor. Tentando de novo...' : 'Carregando suas conversas'}</p>
      {falhou && <button type="button" className="wa-texto" onClick={onSair}>Voltar</button>}
    </div>
  );
}

function doServidor(m) {
  return {
    chave: m.external_id ?? `id-${m.id}`,
    id: m.id,
    externalId: m.external_id,
    direction: m.direction,
    body: m.body,
    midia: m.midia,
    sticker: m.sticker,
    entregue_em: m.delivered_at,
    lida_em: m.read_at,
    sent_at: m.sent_at,
    editada_em: m.edited_at,
    reacao: m.reaction,
    estado: 'entregue',
  };
}

function juntar(atuais, novas) {
  const porChave = new Map(atuais.map((m) => [m.chave, m]));
  for (const nova of novas) porChave.set(nova.chave, { ...porChave.get(nova.chave), ...nova });
  return [...porChave.values()].sort(
    (a, b) => new Date(a.sent_at) - new Date(b.sent_at) || (Number(a.id) || Infinity) - (Number(b.id) || Infinity),
  );
}

// "Hoje", "Ontem" ou a data, como nos separadores do WhatsApp
function rotuloDoDia(data) {
  const dia = new Date(data);
  const ontem = new Date();
  ontem.setDate(ontem.getDate() - 1);
  if (dia.toDateString() === new Date().toDateString()) return 'Hoje';
  if (dia.toDateString() === ontem.toDateString()) return 'Ontem';
  return dia.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
}

// Na lista: hora se for hoje, "Ontem" ou a data curta
function quandoNaLista(data) {
  const rotulo = rotuloDoDia(data);
  if (rotulo === 'Hoje') return formatarHora(data);
  return rotulo === 'Ontem' ? rotulo : new Date(data).toLocaleDateString('pt-BR');
}

const mesmoDia = (a, b) => new Date(a.sent_at).toDateString() === new Date(b.sent_at).toDateString();

const TEMPO_PARA_EDITAR_MS = 5 * 60 * 1000; // o servidor confere de novo

const tempoParaEditar = (m) => new Date(m.sent_at).getTime() + TEMPO_PARA_EDITAR_MS - Date.now();
const podeEditar = (m) =>
  Boolean(m.id) && m.direction === 'in' && !m.sticker && m.midia?.tipo !== 'audio' && tempoParaEditar(m) > 0;

const REACOES = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

const MAXIMO_FIXADAS = 3;

function previa({ body, midia, sticker }) {
  if (sticker) return '💟 Figurinha';
  if (!midia) return body;
  if (midia.tipo === 'foto') return `📷 ${body || 'Foto'}`;
  if (midia.tipo === 'arquivo') return `📎 ${body || midia.nome}`;
  return `🎤 ${body || 'Áudio'}`;
}

function Conversa({ perfil, onSair, tema, onTrocarTema }) {
  const [mensagens, setMensagens] = useState([]);
  const [conectado, setConectado] = useState(false);
  const [carregando, setCarregando] = useState(true); // até as mensagens chegarem pela primeira vez
  const [falhou, setFalhou] = useState(false);
  const [empresaOnline, setEmpresaOnline] = useState(false); // há algum CRM aberto
  const [digitando, setDigitando] = useState(false); // a empresa está escrevendo
  const [naLista, setNaLista] = useState(false); // em telas estreitas: lista ou conversa
  const [anexo, setAnexo] = useState(null); // arquivo escolhido, esperando confirmar
  const [aviso, setAviso] = useState('');
  const [editando, setEditando] = useState(null); // mensagem que o cliente está corrigindo
  const [saindo, setSaindo] = useState(false);
  const exemplos = useMemo(() => gerarConversas(perfil.telefone), [perfil.telefone]);
  const [exemploAberto, setExemploAberto] = useState(null); // null = conversa com a empresa
  const [exemplosLidos, setExemplosLidos] = useState([]);
  const [respostasVistas, setRespostasVistas] = useState(0);
  const [dadosAbertos, setDadosAbertos] = useState(false); // painel da direita
  const [dadosDe, setDadosDe] = useState(null); // mensagem com os dados abertos no painel
  const [favoritas, alternarFavorita] = useListaSalva(`simulador:favoritas:${perfil.telefone}`);
  const [fixadas, alternarFixada] = useListaSalva(`simulador:fixadas:${perfil.telefone}`);
  const [arquivadas, alternarArquivada] = useListaSalva(`simulador:arquivadas:${perfil.telefone}`);
  const [vendoArquivadas, setVendoArquivadas] = useState(false);
  const [toast, setToast] = useState(null);
  const avisar = (texto) => setToast((atual) => ({ texto, vez: (atual?.vez ?? 0) + 1 }));
  const avisarSemFoto = () => avisar('Perfil sem foto');
  const [fotoAberta, setFotoAberta] = useState(false);
  const abrirFotoDaEmpresa = () => (EMPRESA.foto ? setFotoAberta(true) : avisarSemFoto());
  const fecharDados = useCallback(() => {
    setDadosAbertos(false);
    setDadosDe(null);
  }, []);
  const fimDaLista = useRef(null);
  const socketRef = useRef(null);
  const avisarDigitando = useCallback((valor) => {
    // Sem conexão, o aviso é descartado: depois ele já não vale mais
    if (socketRef.current?.connected) socketRef.current.emit('simulador:digitando', { digitando: valor });
  }, []);

  const carregar = useCallback(async () => {
    const { mensagens: lista } = await chamarApi(`/api/simulator/messages?phone=${perfil.telefone}`);
    setMensagens((atuais) => juntar(atuais, lista.map(doServidor)));
  }, [perfil.telefone]);

  useEffect(() => {
    const socket = conectarSocket();
    socketRef.current = socket;
    // Um mínimo na tela de carregamento, para ela não piscar
    const espera = new Promise((pronto) => { setTimeout(pronto, 600); });
    let ativo = true;
    let fimDaDigitacao;

    // Se o aviso de parada se perder, some sozinho
    function mostrarDigitando(valor) {
      clearTimeout(fimDaDigitacao);
      setDigitando(valor);
      if (valor) fimDaDigitacao = setTimeout(() => setDigitando(false), 6000);
    }

    socket.on('connect', () => {
      setConectado(true);
      setFalhou(false);
      socket.emit('simulador:entrar', perfil.telefone, async (resposta) => {
        if (ativo) setEmpresaOnline(Boolean(resposta?.empresaOnline));
        await Promise.all([carregar().catch(() => {}), espera]);
        if (ativo) setCarregando(false);
      });
    });
    socket.on('connect_error', () => setFalhou(true));
    socket.on('disconnect', () => {
      setConectado(false);
      mostrarDigitando(false);
    });
    socket.on('empresa:presenca', ({ online }) => {
      setEmpresaOnline(online);
      if (!online) mostrarDigitando(false);
    });
    socket.on('empresa:digitando', ({ digitando: valor }) => mostrarDigitando(valor));
    socket.on('mensagem:nova', ({ mensagem }) => {
      if (mensagem.direction === 'out') mostrarDigitando(false);
      setMensagens((atuais) => juntar(atuais, [doServidor(mensagem)]));
    });
    // A empresa abriu a conversa: ✓✓ azul em tudo o que ela já tinha recebido
    socket.on('mensagens:lidas', ({ ateId, em }) => {
      setMensagens((atuais) => atuais.map((m) =>
        m.direction === 'in' && !m.lida_em && Number(m.id) <= ateId ? { ...m, lida_em: em } : m));
    });
    socket.on('mensagem:atualizada', ({ mensagem }) => {
      setMensagens((atuais) => juntar(atuais, [doServidor(mensagem)]));
    });
    socket.on('mensagem:removida', ({ mensagemId }) => {
      setMensagens((atuais) => atuais.filter((m) => m.id !== mensagemId));
    });
    socket.on('conversa:apagada', () => setMensagens([]));

    return () => {
      ativo = false;
      clearTimeout(fimDaDigitacao);
      socket.close();
    };
  }, [perfil.telefone, carregar]);

  useEffect(() => {
    fimDaLista.current?.scrollIntoView({ behavior: 'smooth' });
  }, [mensagens.length, carregando, exemploAberto]);

  async function postar(mensagem) {
    const { chave, arquivo, midia } = mensagem;
    const alterar = (mudar) =>
      setMensagens((atuais) => atuais.map((m) => (m.chave === chave ? { ...m, ...mudar(m) } : m)));

    setMensagens((atuais) => juntar(atuais, [{ ...mensagem, estado: 'enviando' }]));
    try {
      let { mediaId } = mensagem;
      if (arquivo && !mediaId) {
        ({ id: mediaId } = await enviarArquivo(arquivo, midia.duracao));
        alterar(() => ({ mediaId })); // se a mensagem falhar, não envia o arquivo de novo
      }
      await chamarApi('/webhooks/whatsapp', {
        method: 'POST',
        body: {
          externalId: mensagem.externalId,
          phone: perfil.telefone,
          name: perfil.nome,
          text: mensagem.body,
          sentAt: mensagem.sent_at,
          mediaId,
          stickerId: mensagem.sticker,
        },
      });
      alterar((m) => (m.estado === 'enviando' ? { estado: 'enviada' } : {}));
    } catch {
      alterar((m) => (m.estado !== 'entregue' ? { estado: 'erro' } : {}));
    }
  }

  async function salvarEdicao(texto) {
    const { mensagem } = await chamarApi(`/webhooks/whatsapp/mensagens/${editando.externalId}`, {
      method: 'PUT',
      body: { phone: perfil.telefone, text: texto },
    });
    setMensagens((atuais) => juntar(atuais, [doServidor(mensagem)]));
    setEditando(null);
  }

  const cancelarEdicao = useCallback(() => setEditando(null), []);
  const edicaoVenceu = useCallback(() => {
    setEditando(null);
    setAviso('O tempo para editar acabou: são 5 minutos depois de enviar.');
  }, []);

  // Aparece na hora; se o servidor não aceitar, volta como estava
  async function reagir({ id, chave, reacao: anterior }, emoji) {
    const mudar = (reacao) =>
      setMensagens((atuais) => atuais.map((m) => (m.chave === chave ? { ...m, reacao } : m)));
    mudar(emoji);
    try {
      await chamarApi(`/webhooks/whatsapp/reacoes/${id}`, {
        method: 'PUT',
        body: { phone: perfil.telefone, emoji },
      });
    } catch {
      mudar(anterior);
      avisar('Não foi possível reagir');
    }
  }

  function mandar(texto, comArquivo) {
    const externalId = crypto.randomUUID();
    postar({
      chave: externalId, externalId, direction: 'in', body: texto.trim(),
      sent_at: new Date().toISOString(), ...comArquivo,
    });
  }

  async function escolherArquivo(arquivo) {
    if (!arquivo) return;
    const problema = problemaNoArquivo(arquivo);
    setAviso(problema);
    if (problema) return;
    setAnexo(await prepararArquivo(arquivo));
  }

  function cancelarAnexo() {
    URL.revokeObjectURL(anexo.midia.url);
    setAnexo(null);
  }

  if (carregando) return <Carregando falhou={falhou} onSair={onSair} />;

  // Se a empresa já respondeu, ela leu o que veio antes: ✓✓ azul
  const ultimaResposta = mensagens.findLastIndex((m) => m.direction === 'out');
  const ultima = mensagens.at(-1);

  // O que a empresa respondeu enquanto outra conversa estava aberta
  const respostas = mensagens.filter((m) => m.direction === 'out').length;
  const naoLidas = exemploAberto ? Math.max(0, respostas - respostasVistas) : 0;

  function fixar(nome) {
    if (!fixadas.includes(nome) && fixadas.length >= MAXIMO_FIXADAS)
      return avisar(`Você pode fixar até ${MAXIMO_FIXADAS} conversas`);
    alternarFixada(nome);
  }

  function arquivar(nome) {
    const estava = arquivadas.includes(nome);
    if (!estava && fixadas.includes(nome)) alternarFixada(nome); // arquivada não ocupa lugar no topo
    if (estava && arquivadas.length === 1) setVendoArquivadas(false);
    alternarArquivada(nome);
    avisar(estava ? 'Conversa desarquivada' : 'Conversa arquivada');
  }

  function abrirDadosDoContato() {
    setDadosDe(null);
    setDadosAbertos(true);
  }

  function abrirDadosDaMensagem(chave) {
    setDadosDe(chave);
    setDadosAbertos(true);
  }

  // Vai até a mensagem e destaca por um instante
  function irParaMensagem(chave) {
    if (window.innerWidth <= 1100) fecharDados(); // o painel cobre a conversa
    requestAnimationFrame(() => {
      const balao = document.getElementById(`msg-${chave}`);
      balao?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      balao?.animate([{ filter: 'brightness(.75)' }, { filter: 'none' }], { duration: 1400, easing: 'ease-out' });
    });
  }

  function abrirEmpresa() {
    if (exemploAberto) fecharDados();
    setExemploAberto(null);
    setNaLista(false);
  }

  // Fixadas primeiro, na ordem em que foram fixadas; depois a empresa e os exemplos
  const posicao = (nome) => (fixadas.includes(nome) ? fixadas.indexOf(nome) : MAXIMO_FIXADAS);
  const naoLidasDe = (conversa) =>
    conversa ? (exemplosLidos.includes(conversa.nome) ? 0 : conversa.naoLidas) : naoLidas;
  const todasAsConversas = [
    { nome: EMPRESA.nome },
    ...exemplos.map((conversa) => ({ nome: conversa.nome, conversa })),
  ].sort((a, b) => posicao(a.nome) - posicao(b.nome));
  const conversasDaLista = todasAsConversas.filter(({ nome }) => arquivadas.includes(nome) === vendoArquivadas);
  const arquivadasNaoLidas = todasAsConversas
    .filter(({ nome, conversa }) => arquivadas.includes(nome) && naoLidasDe(conversa) > 0).length;

  const acoes = {
    favoritas,
    onFavoritar: alternarFavorita,
    onDados: abrirDadosDaMensagem,
    onReagir: reagir,
    onEditar: (mensagem) => {
      setAviso('');
      setEditando(mensagem);
    },
    onAvisar: avisar,
  };

  function abrirExemplo(conversa) {
    if (!exemploAberto) setRespostasVistas(respostas);
    if (conversa !== exemploAberto) fecharDados();
    setExemploAberto(conversa);
    setExemplosLidos((nomes) => [...nomes, conversa.nome]);
    setNaLista(false);
  }

  const mensagensAbertas = exemploAberto?.mensagens ?? mensagens;
  const mensagemDosDados = mensagensAbertas.find((m) => m.chave === dadosDe);

  return (
    <div className={`wa-web ${naLista ? 'na-lista' : ''} ${dadosAbertos && (!dadosDe || mensagemDosDados) ? 'com-dados' : ''}`}>
      <aside className="wa-lista">
        <header>
          {vendoArquivadas && (
            <button type="button" className="wa-icone" aria-label="Voltar para todas as conversas" onClick={() => setVendoArquivadas(false)}>
              <Icone nome="voltar" />
            </button>
          )}
          <h1>{vendoArquivadas ? 'Arquivadas' : 'Conversas'}</h1>
        </header>
        <nav aria-label="Conversas">
          {!vendoArquivadas && arquivadas.length > 0 && (
            <button type="button" className="wa-arquivadas" onClick={() => setVendoArquivadas(true)}>
              <Icone nome="arquivar" />
              Arquivadas
              {arquivadasNaoLidas > 0 && <b className="wa-contador" aria-label={`${arquivadasNaoLidas} com mensagens não lidas`}>{arquivadasNaoLidas}</b>}
            </button>
          )}
          {conversasDaLista.map(({ nome, conversa }) => (
            <ItemDaLista
              key={nome}
              nome={nome}
              fixada={fixadas.includes(nome)}
              onFixar={() => fixar(nome)}
              arquivada={vendoArquivadas}
              onArquivar={() => arquivar(nome)}
              {...(conversa
                ? {
                    cor: conversa.cor,
                    ultima: conversa.mensagens.at(-1),
                    lida: true,
                    naoLidas: naoLidasDe(conversa),
                    aberta: exemploAberto === conversa,
                    onFoto: avisarSemFoto,
                    onAbrir: () => abrirExemplo(conversa),
                  }
                : {
                    verificado: true,
                    digitando,
                    foto: EMPRESA.foto,
                    ultima,
                    lida: Boolean(ultima?.lida_em),
                    naoLidas,
                    aberta: !exemploAberto,
                    onFoto: abrirFotoDaEmpresa,
                    onAbrir: abrirEmpresa,
                  })}
            />
          ))}
        </nav>
        <footer>
          <span className="wa-avatar">{perfil.nome[0].toUpperCase()}</span>
          <span className="wa-titulo">
            <strong>{perfil.nome}</strong>
            <span>{formatarTelefone(perfil.telefone)}</span>
          </span>
          <button
            type="button"
            className="wa-icone"
            aria-label={tema === 'escuro' ? 'Mudar para o modo claro' : 'Mudar para o modo escuro'}
            title={tema === 'escuro' ? 'Modo claro' : 'Modo escuro'}
            onClick={onTrocarTema}
          >
            <Icone nome={tema === 'escuro' ? 'sol' : 'lua'} />
          </button>
          <button type="button" className="wa-texto" onClick={() => setSaindo(true)} title="Trocar de cliente">Sair</button>
        </footer>
      </aside>

      {exemploAberto && (
        <ConversaDeExemplo
          conversa={exemploAberto}
          onVoltar={() => setNaLista(true)}
          onDados={abrirDadosDoContato}
          acoes={acoes}
        />
      )}

      {/* Só esconde: o rascunho não se perde ao olhar outra conversa */}
      <section
        className="wa-conversa"
        hidden={Boolean(exemploAberto)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          escolherArquivo(e.dataTransfer.files[0]);
        }}
      >
        <header className="wa-topo">
          <button type="button" className="wa-icone wa-voltar" aria-label="Voltar para as conversas" onClick={() => setNaLista(true)}>
            <Icone nome="voltar" />
          </button>
          <Perfil nome={EMPRESA.nome} foto={EMPRESA.foto} verificado detalhe={!conectado ? 'conectando...' : digitando ? 'digitando...' : empresaOnline ? 'online' : ''} onAbrir={abrirDadosDoContato} />
        </header>

        <main className="wa-mensagens">
          {mensagens.length === 0 && <p className="wa-aviso">Mande a primeira mensagem.</p>}
          <Mensagens lista={mensagens} lidasAte={ultimaResposta} onReenviar={postar} acoes={acoes} />
          <div ref={fimDaLista} />
        </main>

        {aviso && (
          <p className="wa-falha" role="alert">
            {aviso}
            <button type="button" className="wa-texto" onClick={() => setAviso('')}>Fechar</button>
          </p>
        )}
        {anexo && (
          <PreviaDoAnexo
            anexo={anexo}
            onCancelar={cancelarAnexo}
            onEnviar={(legenda) => {
              mandar(legenda, anexo);
              setAnexo(null);
            }}
          />
        )}
        {editando && !anexo && (
          <Edicao
            key={editando.chave}
            mensagem={editando}
            onSalvar={salvarEdicao}
            onCancelar={cancelarEdicao}
            onVenceu={edicaoVenceu}
          />
        )}
        {/* Só esconde: o texto que estava sendo digitado não se perde */}
        <Rodape
          escondido={Boolean(anexo || editando)}
          onDigitando={avisarDigitando}
          onTexto={mandar}
          onFigurinha={(sticker) => mandar('', { sticker })}
          onArquivo={escolherArquivo}
          onAudio={({ arquivo, duracao }) => mandar('', criarAnexo(arquivo, duracao))}
          onAviso={setAviso}
        />
      </section>

      {dadosAbertos && mensagemDosDados && (
        <DadosDaMensagem
          mensagem={mensagemDosDados}
          deExemplo={Boolean(exemploAberto)}
          lida={mensagens.indexOf(mensagemDosDados) < ultimaResposta}
          onFechar={fecharDados}
        />
      )}
      {dadosAbertos && !dadosDe && (
        <DadosDoContato
          nome={exemploAberto?.nome ?? EMPRESA.nome}
          verificado={!exemploAberto}
          comercial={!exemploAberto}
          cor={exemploAberto?.cor}
          recado={exemploAberto ? 'Contato de exemplo' : EMPRESA.recado}
          mensagens={mensagensAbertas}
          favoritas={favoritas}
          onIrPara={irParaMensagem}
          foto={exemploAberto ? null : EMPRESA.foto}
          onFoto={exemploAberto ? avisarSemFoto : abrirFotoDaEmpresa}
          onFechar={fecharDados}
        />
      )}

      {fotoAberta && (
        <FotoAmpliada
          url={EMPRESA.foto}
          nome={EMPRESA.nome}
          arquivo="empresa.jpg"
          onFechar={() => setFotoAberta(false)}
        />
      )}
      {toast && <Aviso key={toast.vez} texto={toast.texto} onFim={() => setToast(null)} />}

      {saindo && <ConfirmarSaida nome={perfil.nome} onSair={onSair} onCancelar={() => setSaindo(false)} />}
    </div>
  );
}

// Topo da conversa: clicar abre os dados do contato
function Perfil({ nome, verificado, cor, detalhe, foto, onAbrir }) {
  return (
    <button type="button" className="wa-perfil" title="Dados do contato" onClick={onAbrir}>
      <span className="wa-avatar" style={cor && { background: cor, color: '#fff' }}><Rosto nome={nome} foto={foto} /></span>
      <span className="wa-titulo">
        <strong>{nome}{verificado && <Selo />}</strong>
        {detalhe && <span>{detalhe}</span>}
      </span>
    </button>
  );
}

// Esc fecha o painel, a não ser que haja algo aberto por cima dele
function useEscape(onFechar) {
  useEffect(() => {
    const teclou = (e) =>
      e.key === 'Escape' && !document.querySelector('dialog[open], .wa-emojis, .wa-opcoes') && onFechar();
    document.addEventListener('keydown', teclou);
    return () => document.removeEventListener('keydown', teclou);
  }, [onFechar]);
}

function DadosDaMensagem({ mensagem, deExemplo, lida, onFechar }) {
  useEscape(onFechar);
  const minha = mensagem.direction === 'in';
  const quando = (data) =>
    new Date(data).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  // Antes de existir o registro de leitura, só dá para saber que a empresa respondeu depois
  const linhas = minha && !deExemplo
    ? [
        ['checks', 'Lida', mensagem.lida_em ? quando(mensagem.lida_em) : lida ? 'Horário não registrado' : 'Ainda não', 'lida'],
        ['checks', 'Entregue', mensagem.entregue_em ? quando(mensagem.entregue_em) : 'Ainda não'],
        ['check', 'Enviada', quando(mensagem.sent_at)],
      ]
    : [['check', minha ? 'Enviada' : 'Recebida', quando(mensagem.sent_at)]];

  if (mensagem.editada_em) linhas.unshift(['lapis', 'Editada', quando(mensagem.editada_em)]);

  return (
    <aside className="wa-dados" aria-label="Dados da mensagem">
      <header>
        <button type="button" className="wa-icone" aria-label="Fechar dados da mensagem" autoFocus onClick={onFechar}>
          <Icone nome="fechar" />
        </button>
        <h2>Dados da mensagem</h2>
      </header>
      <div className="wa-dados-corpo">
        <div className="wa-dados-mensagem">
          <Balao mensagem={mensagem} comPonta lida={Boolean(mensagem.lida_em) || lida || deExemplo} />
        </div>
        <section>
          <dl className="wa-recibos">
            {linhas.map(([icone, nome, valor, classe]) => (
              <div key={nome}>
                <dt><span className={`wa-estado ${classe ?? ''}`}><Icone nome={icone} /></span>{nome}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </aside>
  );
}

// Fotos, documentos e links saem das mensagens que já estão na conversa
function DadosDoContato({ nome, verificado, comercial, cor, recado, mensagens, favoritas, foto, onFoto, onIrPara, onFechar }) {
  const doTipo = (tipo) => mensagens.filter((m) => m.midia?.tipo === tipo).reverse();
  const fotos = doTipo('foto');
  const documentos = doTipo('arquivo');
  const marcadas = mensagens.filter((m) => favoritas.includes(m.chave)).reverse();
  const links = [...new Set(mensagens.flatMap((m) => m.body.match(/https?:\/\/[^\s<>"]+[^\s<>".,;:!?)]/g) ?? []))].reverse();

  useEscape(onFechar);

  return (
    <aside className="wa-dados" aria-label="Dados do contato">
      <header>
        <button type="button" className="wa-icone" aria-label="Fechar dados do contato" autoFocus onClick={onFechar}>
          <Icone nome="fechar" />
        </button>
        <h2>Dados do contato</h2>
      </header>
      <div className="wa-dados-corpo">
        <section className="wa-dados-perfil">
          <button
            type="button"
            className="wa-avatar"
            style={cor && { background: cor, color: '#fff' }}
            aria-label={`Foto de perfil de ${nome}`}
            onClick={onFoto}
          >
            <Rosto nome={nome} foto={foto} />
          </button>
          <strong>{nome}{verificado && <Selo />}</strong>
        </section>
        <section>
          <h3>Recado</h3>
          <p>{recado}</p>
        </section>
        {comercial && <PerfilComercial />}
        <section>
          <h3>Mensagens favoritas <span>{marcadas.length}</span></h3>
          {marcadas.length === 0 && <p className="wa-dados-vazio">Use a estrela ao lado de uma mensagem para guardá-la aqui.</p>}
          {marcadas.map((m) => (
            <button key={m.chave} type="button" className="wa-favorita" onClick={() => onIrPara(m.chave)}>
              <Icone nome="favorita" />
              <span>{previa(m)}</span>
              <time>{quandoNaLista(m.sent_at)}</time>
            </button>
          ))}
        </section>
        <section>
          <h3>Mídia, links e docs <span>{fotos.length + documentos.length + links.length}</span></h3>
          {fotos.length + documentos.length + links.length === 0 && (
            <p className="wa-dados-vazio">As fotos, os documentos e os links da conversa aparecem aqui.</p>
          )}
          {fotos.length > 0 && (
            <div className="wa-dados-fotos">
              {fotos.map((m) => <Midia key={m.chave} midia={m.midia} />)}
            </div>
          )}
          {documentos.map((m) => <Midia key={m.chave} midia={m.midia} />)}
          {links.map((link) => (
            <a key={link} className="wa-dados-link" href={link} target="_blank" rel="noreferrer">{link}</a>
          ))}
        </section>
      </div>
    </aside>
  );
}

// A foto de perfil ou, sem ela, a inicial do nome
function Rosto({ nome, foto }) {
  return foto ? <img src={foto} alt="" /> : nome[0];
}

function Aviso({ texto, onFim }) {
  const fim = useRef(onFim);
  fim.current = onFim;
  useEffect(() => {
    const relogio = setTimeout(() => fim.current(), 2500);
    return () => clearTimeout(relogio);
  }, []);
  return <div className="wa-toast" role="status">{texto}</div>;
}

function PerfilComercial() {
  const hoje = new Date().getDay();
  const aberta = estaAberta();
  const { instagram, facebook, horarios } = EMPRESA;
  return (
    <>
      <section>
        <p className="wa-comercial">
          <Icone nome="loja" />
          Esta conta usa o ChatFlow Business.
        </p>
      </section>
      <section>
        <h3>
          Horário de funcionamento
          <span className={aberta ? 'wa-aberta' : ''}>{aberta ? 'Aberto agora' : 'Fechado agora'}</span>
        </h3>
        <dl className="wa-horarios">
          {[1, 2, 3, 4, 5, 6, 0].map((dia) => (
            <div key={dia} className={dia === hoje ? 'hoje' : ''}>
              <dt>{DIAS[dia]}</dt>
              <dd>{horarios[dia]?.join(' às ') ?? 'Fechado'}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h3>Instagram</h3>
        <p>
          {instagram.perfil}
          <small>{instagram.seguidores.toLocaleString('pt-BR')} seguidores</small>
        </p>
      </section>
      <section>
        <h3>Facebook</h3>
        <p>
          {facebook.pagina}
          <small>{facebook.seguidores.toLocaleString('pt-BR')} seguidores</small>
        </p>
      </section>
    </>
  );
}

function ItemDaLista({ nome, verificado, digitando, cor, ultima, lida = false, naoLidas, aberta, foto, fixada, onFixar, arquivada, onArquivar, onFoto, onAbrir }) {
  return (
    <div className={`wa-linha ${fixada ? 'fixada' : ''}`}>
      <button type="button" className="wa-item" aria-current={aberta || undefined} onClick={onAbrir}>
        {/* Clicar na foto não abre a conversa. Pelo teclado, a foto está nos dados do contato */}
        <span
          className="wa-avatar"
          style={cor && { background: cor, color: '#fff' }}
          onClick={(e) => {
            e.stopPropagation();
            onFoto();
          }}
        >
          <Rosto nome={nome} foto={foto} />
        </span>
        <span className="wa-item-meio">
          <span>
            <strong>{nome}{verificado && <Selo />}</strong>
            {ultima && <time className={naoLidas ? 'nao-lida' : ''}>{quandoNaLista(ultima.sent_at)}</time>}
          </span>
          <span className="wa-previa">
            {ultima?.direction === 'in' && !digitando && <Estado mensagem={ultima} lida={lida} />}
            {digitando ? (
              <span className="wa-digitando">digitando...</span>
            ) : (
              <span>{ultima ? previa(ultima) : 'Nenhuma mensagem ainda'}</span>
            )}
            {naoLidas > 0 && <b className="wa-contador" aria-label={`${naoLidas} não lidas`}>{naoLidas}</b>}
          </span>
        </span>
      </button>
      <div className="wa-linha-acoes">
        <button
          type="button"
          aria-label={`${arquivada ? 'Desarquivar' : 'Arquivar'} conversa com ${nome}`}
          title={arquivada ? 'Desarquivar conversa' : 'Arquivar conversa'}
          onClick={onArquivar}
        >
          <Icone nome={arquivada ? 'desarquivar' : 'arquivar'} />
        </button>
        {!arquivada && (
          <button
            type="button"
            className="wa-fixar"
            aria-pressed={fixada}
            aria-label={`${fixada ? 'Desafixar' : 'Fixar'} conversa com ${nome}`}
            title={fixada ? 'Desafixar conversa' : 'Fixar conversa no topo'}
            onClick={onFixar}
          >
            <Icone nome="alfinete" />
          </button>
        )}
      </div>
    </div>
  );
}

function ConversaDeExemplo({ conversa, onVoltar, onDados, acoes }) {
  return (
    <section className="wa-conversa">
      <header className="wa-topo">
        <button type="button" className="wa-icone wa-voltar" aria-label="Voltar para as conversas" onClick={onVoltar}>
          <Icone nome="voltar" />
        </button>
        <Perfil nome={conversa.nome} cor={conversa.cor} detalhe="clique para ver os dados do contato" onAbrir={onDados} />
      </header>
      <main className="wa-mensagens">
        <Mensagens lista={conversa.mensagens} lidasAte={conversa.mensagens.length} acoes={acoes} />
      </main>
      <p className="wa-somente-leitura">Conversa de exemplo, só para leitura.</p>
    </section>
  );
}

function Mensagens({ lista, lidasAte, onReenviar, acoes }) {
  return lista.map((m, i) => {
    const anterior = lista[i - 1];
    const novoDia = !anterior || !mesmoDia(anterior, m);
    return (
      <Fragment key={m.chave}>
        {novoDia && <div className="wa-dia">{rotuloDoDia(m.sent_at)}</div>}
        <Balao
          mensagem={m}
          comPonta={novoDia || anterior.direction !== m.direction}
          lida={Boolean(m.lida_em) || i < lidasAte}
          acoes={acoes}
          onReenviar={() => onReenviar(m)}
        />
      </Fragment>
    );
  });
}

function ConfirmarSaida({ nome, onSair, onCancelar }) {
  return (
    <dialog
      className="wa-modal"
      aria-labelledby="titulo-sair"
      ref={(d) => d && !d.open && d.showModal()}
      onClose={onCancelar}
      onClick={(e) => e.target === e.currentTarget && onCancelar()}
    >
      <div>
        <h2 id="titulo-sair">Sair da conversa?</h2>
        <p>Você deixará de conversar como {nome}. As mensagens continuam salvas: para voltar, entre com o mesmo telefone.</p>
        <footer>
          <button type="button" className="wa-texto" autoFocus onClick={onCancelar}>Cancelar</button>
          <button type="button" className="wa-sair" onClick={onSair}>Sair</button>
        </footer>
      </div>
    </dialog>
  );
}

function PreviaDoAnexo({ anexo, onCancelar, onEnviar }) {
  const [legenda, setLegenda] = useState('');
  const { midia } = anexo;
  return (
    <form
      className="wa-anexo"
      onSubmit={(e) => {
        e.preventDefault();
        onEnviar(legenda);
      }}
      onKeyDown={(e) => e.key === 'Escape' && onCancelar()}
    >
      <header>
        <button type="button" className="wa-icone" aria-label="Cancelar envio" onClick={onCancelar}>
          <Icone nome="fechar" />
        </button>
        <span>{midia.nome}</span>
      </header>
      <div className="wa-anexo-meio">
        {midia.tipo === 'foto' && <img src={midia.url} alt={`Prévia de ${midia.nome}`} />}
        {midia.tipo === 'audio' && <Midia midia={midia} />}
        {midia.tipo === 'arquivo' && (
          <p>
            <Icone nome="arquivo" />
            {formatarTamanho(midia.tamanho)}
          </p>
        )}
      </div>
      <div className="wa-rodape">
        <div className="wa-campo">
          <input
            autoFocus
            value={legenda}
            onChange={(e) => setLegenda(e.target.value)}
            placeholder="Adicione uma legenda"
            aria-label="Legenda"
            maxLength={4096}
          />
        </div>
        <button type="submit" className="wa-enviar" aria-label="Enviar arquivo"><Icone nome="enviar" /></button>
      </div>
    </form>
  );
}

function Rodape({ escondido, onDigitando, onTexto, onFigurinha, onArquivo, onAudio, onAviso }) {
  const [texto, setTexto] = useState('');
  const [aberto, setAberto] = useState(''); // '', 'emojis' ou 'anexos'
  const campo = useRef(null);
  const fotos = useRef(null);
  const documentos = useRef(null);
  const { gravando, segundos, preparando, gravar, cancelar, concluir } = useGravacao({ onPronto: onAudio, onErro: onAviso });

  const { registrar: registrarDigitacao, parar: pararDigitacao } = useDigitacao(onDigitando);

  const fecharEmojis = useCallback(() => setAberto(''), []);

  function enviar(evento) {
    evento?.preventDefault();
    if (!texto.trim()) return;
    pararDigitacao();
    onTexto(texto);
    setTexto('');
    setAberto('');
  }

  function aoDigitar(evento) {
    if (evento.key === 'Enter' && !evento.shiftKey && !evento.nativeEvent.isComposing) {
      evento.preventDefault();
      enviar();
    }
  }

  // Entra onde está o cursor
  function colocarEmoji(emoji) {
    const { selectionStart: inicio, selectionEnd: fim } = campo.current;
    const novo = texto.slice(0, inicio) + emoji + texto.slice(fim);
    if (novo.length > 4096) return;
    setTexto(novo);
    registrarDigitacao(novo);
    requestAnimationFrame(() => {
      campo.current?.focus();
      campo.current?.setSelectionRange(inicio + emoji.length, inicio + emoji.length);
    });
  }

  function aoEscolher(evento) {
    onArquivo(evento.target.files[0]);
    evento.target.value = ''; // deixa escolher o mesmo arquivo outra vez
    setAberto('');
  }

  if (gravando)
    return (
      <div className="wa-rodape">
        <div className="wa-campo wa-gravando">
          <span role="status">Gravando</span>
          <time>{formatarDuracao(segundos)}</time>
          <button type="button" className="wa-icone" aria-label="Descartar áudio" onClick={cancelar}><Icone nome="lixeira" /></button>
          <button type="button" className="wa-enviar" aria-label="Enviar áudio" onClick={concluir}><Icone nome="enviar" /></button>
        </div>
      </div>
    );

  return (
    <form className="wa-rodape" onSubmit={enviar} hidden={escondido}>
      {aberto === 'emojis' && (
        <Emojis
          onEscolher={colocarEmoji}
          onFigurinha={(id) => {
            onFigurinha(id);
            setAberto('');
          }}
          onFechar={fecharEmojis}
        />
      )}
      {aberto === 'anexos' && (
        <div className="wa-menu">
          <button type="button" onClick={() => documentos.current.click()}><Icone nome="arquivo" />Documento</button>
          <button type="button" onClick={() => fotos.current.click()}><Icone nome="foto" />Fotos</button>
        </div>
      )}
      <input ref={documentos} type="file" hidden onChange={aoEscolher} aria-label="Escolher documento" />
      <input ref={fotos} type="file" accept="image/*" hidden onChange={aoEscolher} aria-label="Escolher foto" />

      <div className="wa-campo">
        <button
          type="button"
          className="wa-icone"
          aria-label="Anexar"
          aria-expanded={aberto === 'anexos'}
          onClick={() => setAberto(aberto === 'anexos' ? '' : 'anexos')}
        >
          <Icone nome="mais" />
        </button>
        <button
          type="button"
          className="wa-icone"
          aria-label="Emojis e figurinhas"
          aria-expanded={aberto === 'emojis'}
          data-abre-emojis
          onClick={() => setAberto(aberto === 'emojis' ? '' : 'emojis')}
        >
          <Icone nome="emoji" />
        </button>
        <textarea
          ref={campo}
          rows={1}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            registrarDigitacao(e.target.value);
          }}
          onKeyDown={aoDigitar}
          onFocus={() => aberto === 'anexos' && setAberto('')}
          onPaste={(e) => {
            const [arquivo] = e.clipboardData.files;
            if (!arquivo) return;
            e.preventDefault();
            onArquivo(arquivo);
          }}
          placeholder="Digite uma mensagem"
          aria-label="Mensagem"
          maxLength={4096}
        />
        {texto.trim() ? (
          <button type="submit" className="wa-enviar" aria-label="Enviar"><Icone nome="enviar" /></button>
        ) : (
          <button type="button" className="wa-icone" aria-label="Gravar áudio" disabled={preparando} onClick={() => { setAberto(''); gravar(); }}>
            <Icone nome="microfone" />
          </button>
        )}
      </div>
    </form>
  );
}

// No lugar do campo de mensagem, enquanto o cliente corrige uma que já foi
function Edicao({ mensagem, onSalvar, onCancelar, onVenceu }) {
  const [texto, setTexto] = useState(mensagem.body);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const campo = useRef(null);
  const novo = texto.trim();
  const valida = novo !== mensagem.body && (novo || mensagem.midia);
  useEscape(onCancelar);

  useEffect(() => {
    campo.current.focus();
    campo.current.setSelectionRange(texto.length, texto.length);
    const relogio = setTimeout(onVenceu, tempoParaEditar(mensagem));
    return () => clearTimeout(relogio);
  }, [mensagem, onVenceu]);

  async function salvar(evento) {
    evento.preventDefault();
    if (!valida || salvando) return;
    setSalvando(true);
    setErro('');
    try {
      await onSalvar(novo);
    } catch (e) {
      setErro(e.message);
      setSalvando(false);
    }
  }

  return (
    <form className="wa-rodape wa-edicao" onSubmit={salvar}>
      <p>
        <Icone nome="lapis" />
        <span role={erro ? 'alert' : undefined}>{erro ? `Não foi possível editar: ${erro}` : 'Editar mensagem'}</span>
      </p>
      <div className="wa-campo">
        <button type="button" className="wa-icone" aria-label="Cancelar edição" onClick={onCancelar}>
          <Icone nome="fechar" />
        </button>
        <textarea
          ref={campo}
          rows={1}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && salvar(e)}
          placeholder={mensagem.midia ? 'Adicione uma legenda' : ''}
          aria-label="Texto corrigido"
          maxLength={4096}
        />
        <button type="submit" className="wa-enviar" aria-label="Salvar edição" disabled={!valida || salvando}>
          <Icone nome="check" />
        </button>
      </div>
    </form>
  );
}

const ICONES = { enviando: 'relogio', enviada: 'check', entregue: 'checks', erro: 'alerta' };

function Estado({ mensagem, lida }) {
  const estado = lida && mensagem.estado === 'entregue' ? 'lida' : mensagem.estado;
  return (
    <span className={`wa-estado ${estado}`} role="img" aria-label={estado}>
      <Icone nome={ICONES[mensagem.estado]} />
    </span>
  );
}

function Balao({ mensagem, comPonta, lida, onReenviar, acoes }) {
  const minha = mensagem.direction === 'in';
  const { chave, midia, body, sticker } = mensagem;
  const favorita = acoes?.favoritas.includes(chave);
  const classes = [
    'wa-balao',
    minha ? 'minha' : 'deles',
    comPonta && !sticker && 'ponta',
    comPonta && sticker && 'espaco',
    midia && 'com-midia',
    sticker && 'com-figurinha',
    mensagem.reacao && 'com-reacao',
  ];
  return (
    <div id={acoes && `msg-${chave}`} className={classes.filter(Boolean).join(' ')}>
      {midia && <Midia midia={midia} />}
      {sticker && <Figurinha id={sticker} />}
      {body ? (
        <p>
          {body}
          {/* Reserva o espaço da hora no fim da última linha */}
          <span className={`wa-reserva ${minha ? 'com-estado' : ''} ${favorita ? 'com-estrela' : ''} ${mensagem.editada_em ? 'editada' : ''}`} aria-hidden="true" />
        </p>
      ) : (
        <div className="wa-linha-hora" />
      )}
      {mensagem.estado === 'erro' && (
        <button type="button" className="wa-reenviar" onClick={onReenviar}>
          Não enviada. Tentar de novo
        </button>
      )}
      <span className="wa-meta">
        {favorita && <span className="wa-estrela" role="img" aria-label="Favorita"><Icone nome="favorita" /></span>}
        {mensagem.editada_em && <span>Editada</span>}
        {formatarHora(mensagem.sent_at)}
        {minha && <Estado mensagem={mensagem} lida={lida} />}
      </span>
      {mensagem.reacao && (
        <button
          type="button"
          className="wa-reacao"
          aria-label={`Sua reação: ${mensagem.reacao}. Clique para tirar`}
          title="Tirar reação"
          disabled={!acoes}
          onClick={() => acoes.onReagir(mensagem, null)}
        >
          {mensagem.reacao}
        </button>
      )}
      {acoes && <AcoesDaMensagem mensagem={mensagem} favorita={favorita} acoes={acoes} />}
    </div>
  );
}

// Estrela e 3 pontos: aparecem ao lado do balão quando o mouse passa por ele
function AcoesDaMensagem({ mensagem, favorita, acoes }) {
  const [menu, setMenu] = useState(''); // '', 'abaixo' ou 'acima'
  const [reagindo, setReagindo] = useState(false); // o que abriu: as reações ou as opções
  const [esquerda, setEsquerda] = useState(0);
  const caixa = useRef(null);
  const { chave, body } = mensagem;
  const textoFavoritar = favorita ? 'Desfavoritar' : 'Favoritar';

  useEffect(() => {
    if (!menu) return;
    const clicou = (e) => !caixa.current.contains(e.target) && setMenu('');
    const teclou = (e) => e.key === 'Escape' && setMenu('');
    document.addEventListener('mousedown', clicou);
    document.addEventListener('keydown', teclou);
    return () => {
      document.removeEventListener('mousedown', clicou);
      document.removeEventListener('keydown', teclou);
    };
  }, [menu]);

  function abrirMenu(evento, reacoes) {
    const { top, bottom } = evento.currentTarget.getBoundingClientRect();
    const lado = reacoes
      ? (top < 130 ? 'abaixo' : 'acima')
      : (window.innerHeight - bottom < 230 ? 'acima' : 'abaixo');
    // Alinhado com os botões, mas sem sair da conversa em telas estreitas
    const largura = reacoes ? 262 : 214;
    const botoes = caixa.current.getBoundingClientRect();
    const conversa = caixa.current.closest('main').getBoundingClientRect();
    const ideal = mensagem.direction === 'in' ? botoes.right - largura : botoes.left;
    const dentro = Math.max(conversa.left + 8, Math.min(ideal, conversa.right - largura - 8));
    setEsquerda(dentro - botoes.left);
    setMenu(menu && reagindo === reacoes ? '' : lado);
    setReagindo(reacoes);
  }

  function escolher(acao) {
    setMenu('');
    acao();
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(body);
      acoes.onAvisar('Mensagem copiada');
    } catch {
      acoes.onAvisar('Não foi possível copiar');
    }
  }

  return (
    <div ref={caixa} className={`wa-acoes ${menu ? 'aberta' : ''}`}>
      {mensagem.id && (
        <button type="button" aria-label="Reagir à mensagem" aria-expanded={Boolean(menu && reagindo)} title="Reagir" onClick={(e) => abrirMenu(e, true)}>
          <Icone nome="emoji" />
        </button>
      )}
      <button
        type="button"
        className="wa-favoritar"
        aria-label={`${textoFavoritar} mensagem`}
        aria-pressed={favorita}
        title={textoFavoritar}
        onClick={() => acoes.onFavoritar(chave)}
      >
        <Icone nome={favorita ? 'favorita' : 'estrela'} />
      </button>
      <button type="button" aria-label="Opções da mensagem" aria-expanded={Boolean(menu && !reagindo)} title="Opções" onClick={(e) => abrirMenu(e, false)}>
        <Icone nome="pontos" />
      </button>
      {menu && reagindo && (
        <div className={`wa-opcoes wa-reacoes ${menu}`} style={{ left: esquerda }} role="group" aria-label="Reações">
          {REACOES.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={`Reagir com ${emoji}`}
              aria-pressed={mensagem.reacao === emoji}
              onClick={() => escolher(() => acoes.onReagir(mensagem, mensagem.reacao === emoji ? null : emoji))}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
      {menu && !reagindo && (
        <div className={`wa-opcoes ${menu}`} style={{ left: esquerda }}>
          <button type="button" onClick={() => escolher(() => acoes.onDados(chave))}><Icone nome="info" />Dados da mensagem</button>
          <button type="button" onClick={() => escolher(() => acoes.onFavoritar(chave))}>
            <Icone nome={favorita ? 'favorita' : 'estrela'} />{textoFavoritar}
          </button>
          {podeEditar(mensagem) && (
            <button type="button" onClick={() => escolher(() => acoes.onEditar(mensagem))}><Icone nome="lapis" />Editar</button>
          )}
          {body && <button type="button" onClick={() => escolher(copiar)}><Icone nome="copiar" />Copiar</button>}
        </div>
      )}
    </div>
  );
}
