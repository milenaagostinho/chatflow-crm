import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TAMANHO_MAXIMO, chamarApi, enviarArquivo } from '../api.js';
import { conectarSocket } from '../socket.js';
import { formatarHora, formatarTelefone, normalizarTelefone } from '../telefone.js';
import { SEGUNDOS_MAXIMOS, comecarGravacao, paraWav } from '../gravador.js';
import { gerarConversas } from '../conversasFake.js';
import { DIAS, EMPRESA, estaAberta } from '../empresa.js';
import Emojis from '../Emojis.jsx';
import Midia, { formatarDuracao, formatarTamanho } from '../Midia.jsx';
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
    sent_at: m.sent_at,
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

const FOTOS = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const AUDIOS_ACEITOS = ['audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/wav', 'audio/x-wav'];

// Dados do arquivo escolhido, para mostrar antes de o servidor responder
async function prepararArquivo(arquivo) {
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

function criarAnexo(arquivo, duracao) {
  const tipo = FOTOS.includes(arquivo.type) ? 'foto' : arquivo.type.startsWith('audio/') ? 'audio' : 'arquivo';
  return {
    arquivo,
    midia: { tipo, nome: arquivo.name, tamanho: arquivo.size, duracao, url: URL.createObjectURL(arquivo) },
  };
}

function previa({ body, midia }) {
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
  const [saindo, setSaindo] = useState(false);
  const exemplos = useMemo(() => gerarConversas(perfil.telefone), [perfil.telefone]);
  const [exemploAberto, setExemploAberto] = useState(null); // null = conversa com a empresa
  const [exemplosLidos, setExemplosLidos] = useState([]);
  const [respostasVistas, setRespostasVistas] = useState(0);
  const [dadosAbertos, setDadosAbertos] = useState(false); // painel da direita
  const fecharDados = useCallback(() => setDadosAbertos(false), []);
  const fimDaLista = useRef(null);

  const carregar = useCallback(async () => {
    const { mensagens: lista } = await chamarApi(`/api/simulator/messages?phone=${perfil.telefone}`);
    setMensagens((atuais) => juntar(atuais, lista.map(doServidor)));
  }, [perfil.telefone]);

  useEffect(() => {
    const socket = conectarSocket();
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
        },
      });
      alterar((m) => (m.estado === 'enviando' ? { estado: 'enviada' } : {}));
    } catch {
      alterar((m) => (m.estado !== 'entregue' ? { estado: 'erro' } : {}));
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
    if (!arquivo.size) return setAviso('Este arquivo está vazio.');
    if (arquivo.size > TAMANHO_MAXIMO) return setAviso('O arquivo passa do limite de 16 MB.');
    setAviso('');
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

  function abrirExemplo(conversa) {
    if (!exemploAberto) setRespostasVistas(respostas);
    if (conversa !== exemploAberto) setDadosAbertos(false);
    setExemploAberto(conversa);
    setExemplosLidos((nomes) => [...nomes, conversa.nome]);
    setNaLista(false);
  }

  return (
    <div className={`wa-web ${naLista ? 'na-lista' : ''} ${dadosAbertos ? 'com-dados' : ''}`}>
      <aside className="wa-lista">
        <header>
          <h1>Conversas</h1>
        </header>
        <nav aria-label="Conversas">
          <ItemDaLista
            nome={EMPRESA.nome}
            verificado
            digitando={digitando}
            ultima={ultima}
            naoLidas={naoLidas}
            aberta={!exemploAberto}
            onAbrir={() => {
              if (exemploAberto) setDadosAbertos(false);
              setExemploAberto(null);
              setNaLista(false);
            }}
          />
          {exemplos.map((conversa) => (
            <ItemDaLista
              key={conversa.nome}
              nome={conversa.nome}
              cor={conversa.cor}
              ultima={conversa.mensagens.at(-1)}
              lida
              naoLidas={exemplosLidos.includes(conversa.nome) ? 0 : conversa.naoLidas}
              aberta={exemploAberto === conversa}
              onAbrir={() => abrirExemplo(conversa)}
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
          onDados={() => setDadosAbertos(true)}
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
          <Perfil nome={EMPRESA.nome} verificado detalhe={!conectado ? 'conectando...' : digitando ? 'digitando...' : empresaOnline ? 'online' : ''} onAbrir={() => setDadosAbertos(true)} />
        </header>

        <main className="wa-mensagens">
          {mensagens.length === 0 && <p className="wa-aviso">Mande a primeira mensagem.</p>}
          <Mensagens lista={mensagens} lidasAte={ultimaResposta} onReenviar={postar} />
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
        {/* Só esconde: o texto que estava sendo digitado não se perde */}
        <Rodape
          escondido={Boolean(anexo)}
          onTexto={mandar}
          onArquivo={escolherArquivo}
          onAudio={({ arquivo, duracao }) => mandar('', criarAnexo(arquivo, duracao))}
          onAviso={setAviso}
        />
      </section>

      {dadosAbertos && (
        <DadosDoContato
          nome={exemploAberto?.nome ?? EMPRESA.nome}
          verificado={!exemploAberto}
          comercial={!exemploAberto}
          cor={exemploAberto?.cor}
          recado={exemploAberto ? 'Contato de exemplo' : EMPRESA.recado}
          mensagens={exemploAberto?.mensagens ?? mensagens}
          onFechar={fecharDados}
        />
      )}

      {saindo && <ConfirmarSaida nome={perfil.nome} onSair={onSair} onCancelar={() => setSaindo(false)} />}
    </div>
  );
}

// Topo da conversa: clicar abre os dados do contato
function Perfil({ nome, verificado, cor, detalhe, onAbrir }) {
  return (
    <button type="button" className="wa-perfil" title="Dados do contato" onClick={onAbrir}>
      <span className="wa-avatar" style={cor && { background: cor, color: '#fff' }}>{nome[0]}</span>
      <span className="wa-titulo">
        <strong>{nome}{verificado && <Selo />}</strong>
        {detalhe && <span>{detalhe}</span>}
      </span>
    </button>
  );
}

// Fotos, documentos e links saem das mensagens que já estão na conversa
function DadosDoContato({ nome, verificado, comercial, cor, recado, mensagens, onFechar }) {
  const doTipo = (tipo) => mensagens.filter((m) => m.midia?.tipo === tipo).reverse();
  const fotos = doTipo('foto');
  const documentos = doTipo('arquivo');
  const links = [...new Set(mensagens.flatMap((m) => m.body.match(/https?:\/\/[^\s<>"]+[^\s<>".,;:!?)]/g) ?? []))].reverse();

  useEffect(() => {
    // Com um modal aberto (foto ampliada, sair), o Esc é dele
    const teclou = (e) => e.key === 'Escape' && !document.querySelector('dialog[open]') && onFechar();
    document.addEventListener('keydown', teclou);
    return () => document.removeEventListener('keydown', teclou);
  }, [onFechar]);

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
          <span className="wa-avatar" style={cor && { background: cor, color: '#fff' }}>{nome[0]}</span>
          <strong>{nome}{verificado && <Selo />}</strong>
        </section>
        <section>
          <h3>Recado</h3>
          <p>{recado}</p>
        </section>
        {comercial && <PerfilComercial />}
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
        <p>{instagram}</p>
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

function ItemDaLista({ nome, verificado, digitando, cor, ultima, lida = false, naoLidas, aberta, onAbrir }) {
  return (
    <button type="button" className="wa-item" aria-current={aberta || undefined} onClick={onAbrir}>
      <span className="wa-avatar" style={cor && { background: cor, color: '#fff' }}>{nome[0]}</span>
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
  );
}

function ConversaDeExemplo({ conversa, onVoltar, onDados }) {
  return (
    <section className="wa-conversa">
      <header className="wa-topo">
        <button type="button" className="wa-icone wa-voltar" aria-label="Voltar para as conversas" onClick={onVoltar}>
          <Icone nome="voltar" />
        </button>
        <Perfil nome={conversa.nome} cor={conversa.cor} detalhe="clique para ver os dados do contato" onAbrir={onDados} />
      </header>
      <main className="wa-mensagens">
        <Mensagens lista={conversa.mensagens} lidasAte={conversa.mensagens.length} />
      </main>
      <p className="wa-somente-leitura">Conversa de exemplo, só para leitura.</p>
    </section>
  );
}

function Mensagens({ lista, lidasAte, onReenviar }) {
  return lista.map((m, i) => {
    const anterior = lista[i - 1];
    const novoDia = !anterior || !mesmoDia(anterior, m);
    return (
      <Fragment key={m.chave}>
        {novoDia && <div className="wa-dia">{rotuloDoDia(m.sent_at)}</div>}
        <Balao
          mensagem={m}
          comPonta={novoDia || anterior.direction !== m.direction}
          lida={i < lidasAte}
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

function Rodape({ escondido, onTexto, onArquivo, onAudio, onAviso }) {
  const [texto, setTexto] = useState('');
  const [aberto, setAberto] = useState(''); // '', 'emojis' ou 'anexos'
  const [gravacao, setGravacao] = useState(null);
  const [preparando, setPreparando] = useState(false);
  const campo = useRef(null);
  const fotos = useRef(null);
  const documentos = useRef(null);
  // Saiu da tela gravando: solta o microfone
  const gravacaoAtual = useRef(null);
  gravacaoAtual.current = gravacao;
  useEffect(() => () => { gravacaoAtual.current?.cancelar(); }, []);

  const fecharEmojis = useCallback(() => setAberto(''), []);

  function enviar(evento) {
    evento?.preventDefault();
    if (!texto.trim()) return;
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
    requestAnimationFrame(() => {
      campo.current?.focus();
      campo.current?.setSelectionRange(inicio + emoji.length, inicio + emoji.length);
    });
  }

  async function gravar() {
    onAviso('');
    setAberto('');
    setPreparando(true);
    try {
      setGravacao(await comecarGravacao());
    } catch (erro) {
      onAviso(erro.message);
    } finally {
      setPreparando(false);
    }
  }

  async function concluirGravacao() {
    const atual = gravacao;
    setGravacao(null);
    setPreparando(true);
    try {
      onAudio(await atual.concluir());
    } catch {
      onAviso('Não foi possível gravar o áudio. Tente de novo.');
    } finally {
      setPreparando(false);
    }
  }

  function aoEscolher(evento) {
    onArquivo(evento.target.files[0]);
    evento.target.value = ''; // deixa escolher o mesmo arquivo outra vez
    setAberto('');
  }

  if (gravacao)
    return (
      <Gravando
        gravacao={gravacao}
        onCancelar={() => {
          gravacao.cancelar();
          setGravacao(null);
        }}
        onConcluir={concluirGravacao}
      />
    );

  return (
    <form className="wa-rodape" onSubmit={enviar} hidden={escondido}>
      {aberto === 'emojis' && <Emojis onEscolher={colocarEmoji} onFechar={fecharEmojis} />}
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
          aria-label="Emojis"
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
          onChange={(e) => setTexto(e.target.value)}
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
          <button type="button" className="wa-icone" aria-label="Gravar áudio" disabled={preparando} onClick={gravar}>
            <Icone nome="microfone" />
          </button>
        )}
      </div>
    </form>
  );
}

function Gravando({ gravacao, onCancelar, onConcluir }) {
  const [segundos, setSegundos] = useState(0);
  const concluir = useRef(onConcluir);
  concluir.current = onConcluir;

  useEffect(() => {
    const inicio = Date.now();
    const relogio = setInterval(() => {
      const passou = Math.floor((Date.now() - inicio) / 1000);
      setSegundos(passou);
      if (passou >= SEGUNDOS_MAXIMOS) {
        clearInterval(relogio);
        concluir.current();
      }
    }, 250);
    return () => clearInterval(relogio);
  }, [gravacao]);

  return (
    <div className="wa-rodape">
      <div className="wa-campo wa-gravando">
        <span role="status">Gravando</span>
        <time>{formatarDuracao(segundos)}</time>
        <button type="button" className="wa-icone" aria-label="Descartar áudio" onClick={onCancelar}><Icone nome="lixeira" /></button>
        <button type="button" className="wa-enviar" aria-label="Enviar áudio" onClick={onConcluir}><Icone nome="enviar" /></button>
      </div>
    </div>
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

function Balao({ mensagem, comPonta, lida, onReenviar }) {
  const minha = mensagem.direction === 'in';
  const { midia, body } = mensagem;
  return (
    <div className={`wa-balao ${minha ? 'minha' : 'deles'} ${comPonta ? 'ponta' : ''} ${midia ? 'com-midia' : ''}`}>
      {midia && <Midia midia={midia} />}
      {body ? (
        <p>
          {body}
          {/* Reserva o espaço da hora no fim da última linha */}
          <span className={`wa-reserva ${minha ? 'com-estado' : ''}`} aria-hidden="true" />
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
        {formatarHora(mensagem.sent_at)}
        {minha && <Estado mensagem={mensagem} lida={lida} />}
      </span>
    </div>
  );
}
