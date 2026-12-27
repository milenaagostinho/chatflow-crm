export function normalizarTelefone(telefone) {
  let numeros = String(telefone).replace(/\D/g, '');
  if (numeros.length === 10 || numeros.length === 11) numeros = '55' + numeros;
  if (numeros.length < 12 || numeros.length > 13) return null;
  return numeros;
}