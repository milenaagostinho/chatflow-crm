// Informações da empresa no simulador. São dados fictícios: troque pelos da sua empresa.
import foto from './imagens/empresa.jpg';

export const EMPRESA = {
  nome: 'Empresa',
  foto, // null = sem foto de perfil
  recado: 'Móveis planejados e esquadrias',
  instagram: { perfil: '@empresa.exemplo', seguidores: 8350 },
  facebook: { pagina: 'Empresa Exemplo', seguidores: 12480 },
  // Um item por dia, começando no domingo. null = fechado
  horarios: [null, ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '18:00'], ['08:00', '12:00']],
};

export const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

export function estaAberta(agora = new Date()) {
  const horario = EMPRESA.horarios[agora.getDay()];
  if (!horario) return false;
  const hora = `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
  return hora >= horario[0] && hora < horario[1];
}
