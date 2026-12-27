export function normalizarTelefone(telefone) {
  let numeros = String(telefone).replace(/\D/g, '');
  if (numeros.length === 10 || numeros.length === 11) numeros = '55' + numeros;
  if (numeros.length < 12 || numeros.length > 13) return null;
  return numeros;
}

export function formatarTelefone(numero) {
  const ddd = numero.slice(2, 4);
  const resto = numero.slice(4);
  const corte = resto.length === 9 ? 5 : 4;
  return `(${ddd}) ${resto.slice(0, corte)}-${resto.slice(corte)}`;
}

export function formatarHora(data) {
  return new Date(data).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}