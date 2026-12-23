// Falas gravadas (gerar-falas.ps1): a voz do próprio celular pode não existir offline.
import { audio } from '../comum/som.js'

const URLS = import.meta.glob('./audio/*.wav', { eager: true, query: '?url', import: 'default' })
const DURACAO_SEM_SOM = 1200
const gravacoes = {}
let carga = null
let tocando = null

// Precisa do som já liberado (prepararSom). Fala que falhar é tentada de novo na próxima partida.
export function carregarFalas() {
  if (carga) return carga
  const { ctx } = audio() || {}
  if (!ctx) return Promise.resolve()
  carga = Promise.all(
    Object.entries(URLS).map(async ([caminho, url]) => {
      const nome = caminho.slice('./audio/'.length, -'.wav'.length)
      if (gravacoes[nome]) return
      const dados = await (await fetch(url)).arrayBuffer()
      // Forma com callback: Safari antigo não devolve promise
      gravacoes[nome] = await new Promise((ok, erro) => ctx.decodeAudioData(dados, ok, erro))
    })
  ).catch(() => {
    carga = null
  })
  return carga
}

export function calar() {
  try {
    if (tocando) tocando.stop()
  } catch { /* já tinha terminado */ }
  tocando = null
}

export function falar(frase, ritmo) {
  const gravacao = gravacoes[`${frase}-${ritmo}`]
  const a = audio()
  if (!gravacao || !a) return DURACAO_SEM_SOM
  calar()
  try {
    tocando = a.ctx.createBufferSource()
    tocando.buffer = gravacao
    tocando.connect(a.saida)
    tocando.start()
  } catch { /* a frase continua na tela */ }
  return gravacao.duration * 1000
}
