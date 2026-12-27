// Conversas de exemplo da lista do simulador. Existem só no navegador: não passam pela API nem aparecem no CRM.
// 'd' = mensagem deles, 'm' = minha
const MODELOS = [
  { nome: 'Mãe', naoLidas: 2, falas: [['m', 'Cheguei bem, mãe'], ['d', 'Que bom! Já jantou?'], ['d', 'Tem bolo aqui se quiser passar amanhã 🍰']] },
  { nome: 'Lucas Andrade', falas: [['d', 'Bora futebol no sábado?'], ['m', 'Bora! Que horas?'], ['d', '9h na quadra de sempre'], ['m', 'Fechado 👍']] },
  { nome: 'Carol Mendes', naoLidas: 1, falas: [['m', 'Conseguiu ver o filme que te falei?'], ['d', 'Vi ontem, chorei demais 😭']] },
  { nome: 'Vizinho Paulo', falas: [['d', 'Boa tarde! Chegou uma encomenda sua aqui em casa'], ['m', 'Opa, valeu! Passo aí mais tarde'], ['d', 'Sem pressa']] },
  { nome: 'Academia Movimento', falas: [['d', 'Sua aula de amanhã às 7h está confirmada. Até lá!'], ['m', 'Confirmado!']] },
  { nome: 'Rafa Trabalho', naoLidas: 3, falas: [['d', 'Oi, tudo certo para a reunião de segunda?'], ['d', 'Mudaram para as 10h'], ['d', 'Te mando o link depois']] },
  { nome: 'Dona Lúcia Costura', falas: [['m', 'Oi, dona Lúcia! A calça já ficou pronta?'], ['d', 'Ficou sim, pode buscar a partir das 14h'], ['m', 'Ótimo, passo aí']] },
  { nome: 'Pedro Henrique', falas: [['d', 'Achei aquele livro que você queria'], ['m', 'Sério?? Onde?'], ['d', 'No sebo do centro, separei para você 📚'], ['m', 'Você é demais!']] },
  { nome: 'Bia Faculdade', naoLidas: 1, falas: [['m', 'Terminei a minha parte do trabalho'], ['d', 'Aee! Vou juntar tudo hoje à noite e te mando']] },
  { nome: 'Tio Jorge', falas: [['d', 'Bom dia! ☀️ Ótima semana para você'], ['m', 'Bom dia, tio! Para o senhor também ❤️']] },
  { nome: 'Pet Shop Patinhas', falas: [['d', 'O Thor já está de banho tomado e pronto para ir para casa 🐶'], ['m', 'Saindo para buscar!']] },
  { nome: 'Juliana Prado', falas: [['d', 'Me passa a receita daquela torta?'], ['m', 'Claro! Vou procurar e te mando'], ['d', 'Oba, obrigada 😋']] },
  { nome: 'André Mecânico', falas: [['m', 'Bom dia! Conseguiu ver o barulho do carro?'], ['d', 'Era a correia. Já troquei, pode vir buscar'], ['m', 'Perfeito, valeu!']] },
  { nome: 'Fernanda Dias', falas: [['d', 'Feliz aniversário!! 🎉🎂'], ['m', 'Aaah, valeu! Saudades de você'], ['d', 'Vamos marcar um café']] },
];

// Sorteio com semente: cada telefone vê conversas diferentes, e elas não mudam ao recarregar
function criarSorteio(semente) {
  let estado = [...semente].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);
  return () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gerarConversas(telefone, quantidade = 9) {
  const sorteio = criarSorteio(telefone);
  const embaralhados = MODELOS
    .map((modelo) => ({ modelo, ordem: sorteio() }))
    .sort((a, b) => a.ordem - b.ordem)
    .slice(0, quantidade);

  // De ontem à noite para trás, para nunca passar na frente da conversa de verdade
  const quando = new Date();
  quando.setHours(0, 0, 0, 0);
  quando.setMinutes(-60 - Math.floor(sorteio() * 120));

  return embaralhados.map(({ modelo }) => {
    let hora = quando.getTime();
    const mensagens = [];
    for (const [i, [de, texto]] of [...modelo.falas.entries()].reverse()) {
      mensagens.unshift({
        chave: `${modelo.nome}-${i}`,
        direction: de === 'm' ? 'in' : 'out', // mesmo sentido da conversa com a empresa
        body: texto,
        sent_at: new Date(hora).toISOString(),
        estado: 'entregue',
      });
      hora -= (1 + Math.floor(sorteio() * 6)) * 60000;
    }
    quando.setMinutes(quando.getMinutes() - 120 - Math.floor(sorteio() * 1200));
    return {
      nome: modelo.nome,
      naoLidas: modelo.naoLidas ?? 0,
      cor: `hsl(${Math.floor(sorteio() * 360)} 38% 45%)`,
      mensagens,
    };
  });
}
