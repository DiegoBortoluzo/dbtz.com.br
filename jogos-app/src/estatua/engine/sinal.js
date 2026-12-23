// Som gerado na hora (sem arquivos de áudio) + vibração como reforço.
let ctx = null
let saida = null

// Chamar dentro de um toque do usuário: o iOS só libera áudio assim.
export function prepararSom() {
  try {
    // iOS 16.4+: toca mesmo com a chave lateral no silencioso
    if (navigator.audioSession) navigator.audioSession.type = 'playback'
  } catch { /* opcional */ }
  try {
    const Contexto = window.AudioContext || window.webkitAudioContext
    if (!Contexto) return
    // Depois de ligação ou bloqueio de tela o iOS pode deixar o contexto preso: troca por um novo
    if (ctx && ctx.state !== 'running') {
      Promise.resolve(ctx.close()).catch(() => {})
      ctx = null
    }
    if (!ctx) {
      ctx = new Contexto()
      saida = ctx.createDynamicsCompressor()
      saida.connect(ctx.destination)
    }
    if (ctx.state !== 'running') Promise.resolve(ctx.resume()).catch(() => {})
  } catch { /* sem áudio, o flash continua avisando */ }
}

function tom(freq, atraso, duracao) {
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
  vitoria: { notas: [[1047, 0, 0.15], [1319, 0.15, 0.15], [1568, 0.3, 0.15], [2093, 0.45, 0.5]], vibra: [] },
}

export function emitir(nome) {
  const { notas, vibra } = SONS[nome]
  try {
    if (ctx) notas.forEach((n) => tom(...n))
  } catch { /* o flash continua avisando */ }
  try {
    if (vibra.length && 'vibrate' in navigator) navigator.vibrate(vibra)
  } catch { /* reforço opcional */ }
}
