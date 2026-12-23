// Contexto de áudio único, usado por todos os jogos.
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
  } catch { /* sem áudio, a tela continua avisando */ }
}

// { ctx, saida } ou null se o som ainda não foi liberado
export const audio = () => (ctx ? { ctx, saida } : null)
