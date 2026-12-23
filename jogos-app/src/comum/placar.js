import { gravar, ler } from './armazenamento.js'

const PREFIXO = 'scores_'
const FORMATO = /^scores_\d{4}-\d{2}-\d{2}$/

// Data local, não UTC: à noite no Brasil o UTC já virou o dia
export function diaLocal(d = new Date()) {
  const dois = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`
}

// Um registro por rodada: { id, jogo, modo, pontos: { idJogador: n } }
export function registrarRodada({ jogo, modo, pontos }) {
  const dia = diaLocal()
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  const ok = gravar(PREFIXO + dia, [...ler(PREFIXO + dia, []), { id, jogo, modo, pontos }])
  return ok ? { dia, id } : null
}

export function desfazerRodada({ dia, id }) {
  gravar(PREFIXO + dia, ler(PREFIXO + dia, []).filter((r) => r.id !== id))
}

export function diasComPlacar() {
  return Object.keys(localStorage)
    .filter((k) => FORMATO.test(k))
    .map((k) => k.slice(PREFIXO.length))
    .sort()
    .reverse()
}

// Soma por jogador. Sem filtro = tudo.
export function somarPlacar({ dia, jogo } = {}) {
  const total = {}
  for (const d of dia ? [dia] : diasComPlacar()) {
    for (const r of ler(PREFIXO + d, [])) {
      if (jogo && r.jogo !== jogo) continue
      for (const [j, n] of Object.entries(r.pontos)) total[j] = (total[j] || 0) + n
    }
  }
  return total
}

export function zerarPlacar() {
  diasComPlacar().forEach((d) => localStorage.removeItem(PREFIXO + d))
}
