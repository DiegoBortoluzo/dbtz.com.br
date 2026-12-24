export const QUANTAS = 4

export const crescer = (seq, rng = Math.random) => [...seq, Math.floor(rng() * QUANTAS)]

// Fica mais rápido a cada passo, até um limite que ainda dá para acompanhar
// (e abaixo de 3 piscadas por segundo, por causa de fotossensibilidade)
export function tempos(tamanho) {
  const aceso = Math.max(270, 600 - (tamanho - 1) * 25)
  return { aceso, apagado: Math.max(110, Math.round(aceso * 0.4)) }
}
