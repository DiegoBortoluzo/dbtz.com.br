// Fatias em sentido horário a partir do topo, onde fica o ponteiro. Ângulos em graus.
export const MAX_NOMES = 30
const VOLTAS = 6

// Sorteia primeiro (chance igual para todos) e depois calcula quanto girar para parar no sorteado.
export function sortear(total, anguloAtual, rng = Math.random) {
  const indice = Math.floor(rng() * total)
  const fatia = 360 / total
  // Longe das bordas da fatia, para não parecer que caiu no vizinho
  const alvo = (indice + 0.15 + rng() * 0.7) * fatia
  const base = Math.ceil(anguloAtual / 360) * 360
  return { indice, angulo: base + VOLTAS * 360 - alvo }
}

// "Ana, Beto" entra de uma vez; ignora vazio e repetido
export function juntarNomes(nomes, digitado) {
  const lista = [...nomes]
  for (const parte of digitado.split(/[,;\n]/)) {
    const nome = parte.trim().slice(0, 14)
    if (nome && !lista.some((n) => n.toLowerCase() === nome.toLowerCase())) lista.push(nome)
  }
  return lista.slice(0, MAX_NOMES)
}
