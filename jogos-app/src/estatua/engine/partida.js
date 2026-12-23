import { pontuar, sortearEspera, sortearPadrao } from './regras.js'

export const DURACAO = { curto: 250, longo: 850, pausa: 400 }

// Motor único dos modos, sem React: guarda o estado, os timers e avisa quem assinou.
// fases: aguardando -> sinal -> resultado -> (aguardando | fim); "pausado" quando a tela sai de cena.
// "emitir" só avisa os jogadores (som/vibração): o andamento do jogo nunca depende do retorno dele.
export function criarPartida({ modo, ids, emitir, registrar, desfazer, rng = Math.random, agora = () => performance.now() }) {
  let estado = {
    fase: 'inicio', rodada: 1, marcados: [], toques: {}, padrao: null, passo: null,
    pontos: null, totais: {}, falhaAoSalvar: false,
  }
  let timers = []
  let inicioSinal = 0
  let registro = null
  const ouvintes = new Set()

  const mudar = (m) => {
    estado = { ...estado, ...m }
    ouvintes.forEach((f) => f())
  }
  const depois = (ms, f) => timers.push(setTimeout(f, ms))
  const parar = () => {
    timers.forEach(clearTimeout)
    timers = []
  }
  const somar = (pontos, sinal) => {
    const totais = { ...estado.totais }
    for (const id of ids) totais[id] = (totais[id] || 0) + sinal * pontos[id]
    return totais
  }

  function aguardar(rodada) {
    parar()
    mudar({
      fase: 'aguardando', rodada, marcados: [], toques: {}, passo: null, pontos: null,
      padrao: modo.sinal === 'padrao' ? sortearPadrao(modo, rodada, rng) : null,
    })
    depois(sortearEspera(modo, rodada, rng), disparar)
  }

  function disparar() {
    inicioSinal = agora()
    mudar({ fase: 'sinal' })
    if (modo.sinal === 'padrao') tocarPadrao()
    else emitir(modo.sinal)
    if (modo.resultado === 'toque') depois(modo.janela, fechar)
  }

  function tocarPadrao() {
    if (estado.fase !== 'sinal' || !estado.padrao) return
    parar()
    let t = 0
    estado.padrao.forEach((tipo, i) => {
      depois(t, () => {
        mudar({ passo: i })
        emitir(tipo)
      })
      depois(t + DURACAO[tipo], () => mudar({ passo: null }))
      t += DURACAO[tipo] + DURACAO.pausa
    })
  }

  function marcar(id) {
    if (estado.fase !== 'sinal') return
    const { marcados } = estado
    mudar({ marcados: marcados.includes(id) ? marcados.filter((m) => m !== id) : [...marcados, id] })
  }

  function tocar(id) {
    if (id in estado.toques || !['aguardando', 'sinal'].includes(estado.fase)) return
    const valor = estado.fase === 'sinal' ? agora() - inicioSinal : 'queimou'
    mudar({ toques: { ...estado.toques, [id]: valor } })
    if (ids.every((i) => i in estado.toques)) fechar()
  }

  function fechar() {
    parar()
    const pontos = pontuar(modo, ids, estado)
    registro = registrar(pontos)
    mudar({ fase: 'resultado', passo: null, pontos, totais: somar(pontos, 1), falhaAoSalvar: !registro })
  }

  return {
    estado: () => estado,
    assinar(f) {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    iniciar: () => aguardar(estado.rodada),
    marcar,
    tocar,
    tocarPadrao,
    fechar: () => estado.fase === 'sinal' && fechar(),
    // Volta à marcação da mesma rodada e retira os pontos já gravados
    corrigir() {
      if (estado.fase !== 'resultado' || modo.resultado === 'toque') return
      if (registro) desfazer(registro)
      registro = null
      mudar({ fase: 'sinal', totais: somar(estado.pontos, -1), pontos: null })
    },
    proxima() {
      if (estado.fase !== 'resultado') return
      if (estado.rodada >= modo.rodadas) mudar({ fase: 'fim' })
      else aguardar(estado.rodada + 1)
    },
    // Tela apagada ou outro app na frente: o sinal não seria visto, então a rodada recomeça depois
    pausar() {
      const correndo = estado.fase === 'aguardando' || (estado.fase === 'sinal' && modo.resultado === 'toque')
      if (correndo) mudar({ fase: 'pausado' })
      if (correndo || estado.passo !== null) {
        parar()
        mudar({ passo: null })
      }
    },
    encerrar: parar,
  }
}
