// Regras puras do Impostor.
export const MIN_JOGADORES = 3

const escolher = (lista, rng) => lista[Math.floor(rng() * lista.length)]

// usadas: palavras que já saíram. Quando os temas escolhidos se esgotam, elas voltam a valer.
export function novaRodada({ ids, temas, usadas, rng = Math.random }) {
  const todas = temas.flatMap((t) => t.palavras.map((palavra) => ({ palavra, tema: t })))
  const novas = todas.filter((p) => !usadas.includes(p.palavra))
  const { palavra, tema } = escolher(novas.length ? novas : todas, rng)
  const base = novas.length ? usadas : usadas.filter((u) => !todas.some((p) => p.palavra === u))
  return {
    palavra,
    tema,
    impostor: escolher(ids, rng),
    // Sorteio à parte: quem começa não pode ser pista de quem é o impostor
    comeca: escolher(ids, rng),
    usadas: [...base, palavra],
  }
}

// O grupo só ganha se acusar o impostor e ele não adivinhar a palavra
export function pontuarImpostor({ ids, impostor, acusado, adivinhou }) {
  const grupoGanhou = acusado === impostor && !adivinhou
  const pontos = {}
  for (const id of ids) pontos[id] = id === impostor ? (grupoGanhou ? 0 : 2) : grupoGanhou ? 1 : 0
  return { grupoGanhou, pontos }
}
