import { audio } from '../comum/som.js'
import pirulito from './audio/pirulito.m4a?url'
import sabonete from './audio/sabonete.m4a?url'
import troca from './audio/troca.m4a?url'

// inicio/fim (s): trecho com voz, sem o silêncio e o ruído das pontas da gravação.
// ganho: iguala o volume das três. Trocou o arquivo? Reveja estes números.
const FALAS = {
  sabonete: { url: sabonete, inicio: 0.28, fim: 1.25, ganho: 2.2 },
  pirulito: { url: pirulito, inicio: 0.13, fim: 1.0, ganho: 1.6 },
  troca: { url: troca, inicio: 0.27, fim: 1.12, ganho: 1.7 },
}
const DURACAO_SEM_SOM = 1200
const gravacoes = {}
let tocando = null

// Precisa do som já liberado (prepararSom). Fala que falhar é tentada de novo na próxima partida.
export function carregarFalas() {
  const { ctx } = audio() || {}
  if (!ctx) return Promise.resolve()
  return Promise.all(
    Object.entries(FALAS).map(async ([frase, { url }]) => {
      if (gravacoes[frase]) return
      const dados = await (await fetch(url)).arrayBuffer()
      // Forma com callback: Safari antigo não devolve promise
      gravacoes[frase] = await new Promise((ok, erro) => ctx.decodeAudioData(dados, ok, erro))
    })
  ).catch(() => {})
}

export function calar() {
  try {
    if (tocando) tocando.stop()
  } catch { /* já tinha terminado */ }
  tocando = null
}

// Devolve a duração em ms
export function falar(frase) {
  const a = audio()
  if (!gravacoes[frase] || !a) return DURACAO_SEM_SOM
  const { inicio, fim, ganho } = FALAS[frase]
  const duracao = fim - inicio
  calar()
  try {
    const t = a.ctx.currentTime
    const vol = a.ctx.createGain()
    vol.gain.setValueAtTime(ganho, t)
    vol.gain.setValueAtTime(ganho, t + duracao - 0.04)
    vol.gain.linearRampToValueAtTime(0, t + duracao)
    vol.connect(a.saida)
    tocando = a.ctx.createBufferSource()
    tocando.buffer = gravacoes[frase]
    tocando.connect(vol)
    tocando.start(t, inicio, duracao)
  } catch { /* a frase continua na tela */ }
  return duracao * 1000
}
