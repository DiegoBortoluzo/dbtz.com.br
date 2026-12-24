// Som gerado na hora (sem arquivos de áudio) + vibração como reforço.
import { audio } from './som.js'

function tom({ ctx, saida }, freq, atraso, duracao) {
  const t = ctx.currentTime + 0.02 + atraso
  const osc = ctx.createOscillator()
  const vol = ctx.createGain()
  osc.type = 'square'
  osc.frequency.value = freq
  vol.gain.setValueAtTime(0.0001, t)
  vol.gain.exponentialRampToValueAtTime(0.9, t + 0.01)
  vol.gain.setValueAtTime(0.9, t + duracao - 0.03)
  vol.gain.exponentialRampToValueAtTime(0.0001, t + duracao)
  osc.connect(vol)
  vol.connect(saida)
  osc.start(t)
  osc.stop(t + duracao)
}

// [frequência, atraso em s, duração em s]; 1 a 2,5 kHz é onde alto-falante de celular rende mais
const SONS = {
  congela: { notas: [0, 1, 2, 3, 4, 5].map((i) => [i % 2 ? 1300 : 2100, i * 0.18, 0.18]), vibra: [400, 100, 400] },
  ja: { notas: [[1100, 0, 0.12], [1500, 0.12, 0.12], [2200, 0.24, 0.6]], vibra: [600] },
  curto: { notas: [[1500, 0, 0.25]], vibra: [250] },
  longo: { notas: [[1500, 0, 0.85]], vibra: [850] },
  erro: { notas: [[330, 0, 0.25], [220, 0.25, 0.7]], vibra: [500] },
  vitoria: { notas: [[1047, 0, 0.15], [1319, 0.15, 0.15], [1568, 0.3, 0.15], [2093, 0.45, 0.5]], vibra: [] },
}

// Uma nota só, para jogos musicais
export function tocarNota(freq, duracao) {
  try {
    const a = audio()
    if (a) tom(a, freq, 0, duracao)
  } catch { /* a tela continua mostrando */ }
}

export function emitir(nome) {
  const { notas, vibra } = SONS[nome]
  try {
    const a = audio()
    if (a) notas.forEach((n) => tom(a, ...n))
  } catch { /* o flash continua avisando */ }
  try {
    if (vibra.length && 'vibrate' in navigator) navigator.vibrate(vibra)
  } catch { /* reforço opcional */ }
}
