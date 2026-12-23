// Regras puras, sem tela, som ou relógio.
export function sortearEspera({ intervalo: [min, max], fator = 1, piso = 0 }, rodada, rng = Math.random) {
  return Math.max(piso, Math.round((min + rng() * (max - min)) * fator ** (rodada - 1)))
}

export function sortearPadrao({ tamanhos }, rodada, rng = Math.random) {
  const tamanho = tamanhos[Math.min(rodada, tamanhos.length) - 1]
  return Array.from({ length: tamanho }, () => (rng() < 0.5 ? 'curto' : 'longo'))
}

// toques: { id: ms | 'queimou' }. Se todos tocaram a tempo, o mais lento perde.
export function perdedoresDoToque(ids, toques, janela) {
  const perderam = ids.filter((id) => typeof toques[id] !== 'number' || toques[id] > janela)
  if (perderam.length || ids.length < 2) return perderam
  return [ids.reduce((a, b) => (toques[b] > toques[a] ? b : a))]
}

export function pontuar(modo, ids, { marcados, toques }) {
  const lista = modo.resultado === 'toque' ? perdedoresDoToque(ids, toques, modo.janela) : marcados
  const valeMarcado = modo.resultado === 'acertos'
  const pontos = {}
  for (const id of ids) pontos[id] = lista.includes(id) === valeMarcado ? 1 : 0
  return pontos
}
