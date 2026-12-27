// Informações da empresa no simulador. São dados fictícios: troque pelos da sua empresa.
export const EMPRESA = {
  nome: 'Empresa',
  recado: 'Móveis planejados e esquadrias',
  instagram: '@empresa.exemplo',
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
