import { useEffect, useRef, useState } from 'react'
import { gravar, ler } from '../comum/armazenamento.js'
import { Topo } from '../comum/componentes.jsx'
import { emitir, tocarNota } from '../comum/sinal.js'
import { prepararSom } from '../comum/som.js'
import { useTelaAcesa } from '../comum/useTelaAcesa.js'
import { crescer, tempos } from './sequencia.js'

const RECORDE = 'cores_recorde'
// Cada cor tem também um símbolo e uma nota: dá para jogar no sol e sem distinguir as cores
const CORES = [
  { nome: 'Verde', fundo: '#00a83b', simbolo: '▲', nota: 523 },
  { nome: 'Vermelho', fundo: '#e3000f', simbolo: '●', nota: 659 },
  { nome: 'Amarelo', fundo: '#ffd000', simbolo: '★', nota: 784 },
  { nome: 'Azul', fundo: '#0057e7', simbolo: '■', nota: 1047 },
]

export default function Cores() {
  // Em ref, e não em estado: dois toques muito rápidos não podem ler a mesma posição
  const jogo = useRef({ fase: 'inicio', seq: [], pos: 0 }).current
  const [, redesenhar] = useState(0)
  const [acesa, setAcesa] = useState(null)
  const [recorde, setRecorde] = useState(() => ler(RECORDE, [])[0] || 0)
  const [bateu, setBateu] = useState(false)
  const timers = useRef([])
  useTelaAcesa()

  const mudar = (x) => { Object.assign(jogo, x); redesenhar((n) => n + 1) }
  const depois = (ms, f) => timers.current.push(setTimeout(f, ms))
  const parar = () => { timers.current.forEach(clearTimeout); timers.current = []; setAcesa(null) }

  function acender(i, ms) {
    setAcesa(i)
    tocarNota(CORES[i].nota, ms / 1000)
    depois(ms, () => setAcesa((a) => (a === i ? null : a)))
  }

  function mostrar(seq) {
    parar()
    mudar({ fase: 'mostrando', seq, pos: 0 })
    const { aceso, apagado } = tempos(seq.length)
    seq.forEach((i, n) => depois(700 + n * (aceso + apagado), () => acender(i, aceso)))
    depois(700 + seq.length * (aceso + apagado), () => mudar({ fase: 'vez' }))
  }

  function comecar() {
    prepararSom()
    setBateu(false)
    mostrar(crescer([]))
  }

  function apertar(i) {
    if (jogo.fase !== 'vez') return
    parar()
    if (i !== jogo.seq[jogo.pos]) {
      const pontos = jogo.seq.length - 1
      if (pontos > recorde) {
        gravar(RECORDE, [pontos])
        setRecorde(pontos)
        setBateu(true)
      }
      emitir('erro')
      setAcesa(jogo.seq[jogo.pos]) // mostra qual era a certa
      return mudar({ fase: 'fim' })
    }
    acender(i, 250)
    const pos = jogo.pos + 1
    if (pos < jogo.seq.length) return mudar({ pos })
    mudar({ pos, fase: 'certo' })
    depois(700, () => mostrar(crescer(jogo.seq)))
  }

  // Tela apagada ou outro app: pausa, e depois mostra a mesma sequência de novo
  useEffect(() => {
    const aoEsconder = () => {
      if (!document.hidden || !['mostrando', 'vez', 'certo'].includes(jogo.fase)) return
      parar()
      mudar({ fase: 'pausa', seq: jogo.fase === 'certo' ? crescer(jogo.seq) : jogo.seq })
    }
    document.addEventListener('visibilitychange', aoEsconder)
    return () => {
      document.removeEventListener('visibilitychange', aoEsconder)
      timers.current.forEach(clearTimeout)
    }
  }, [])

  const { fase, seq, pos } = jogo
  const pontos = seq.length - 1
  const aviso = {
    inicio: 'Veja a sequência e repita',
    mostrando: '👀 Preste atenção…',
    vez: `👉 Sua vez! ${pos} de ${seq.length}`,
    certo: '✅ Isso!',
    pausa: '⏸ Jogo parado',
    fim: `❌ Era ${fase === 'fim' ? CORES[seq[pos]].nome.toLowerCase() : ''}!`,
  }[fase]

  return (
    <main className="tela gap-3">
      <Topo titulo="Siga as Cores" />
      <div className="flex justify-between text-xl font-black">
        <span>Acertos: {Math.max(0, fase === 'certo' ? seq.length : pontos)}</span>
        <span>{fase === 'fim' && bateu ? '🏆 Novo recorde' : 'Recorde'}: {recorde}</span>
      </div>
      <p role="status" className={`rounded-xl border-4 border-black p-2 text-center text-2xl font-black ${fase === 'vez' ? 'bg-sol' : fase === 'fim' ? 'bg-black text-white' : ''}`}>{aviso}</p>
      <div className="mx-auto grid w-full grid-cols-2 grid-rows-2 gap-3" style={{ height: 'min(calc(100vw - 2rem), 47vh, 30rem)' }}>
        {CORES.map((c, i) => (
          <button
            key={c.nome}
            aria-label={c.nome}
            data-acesa={acesa === i || undefined}
            className="flex items-center justify-center rounded-3xl border-black text-7xl"
            style={acesa === i
              ? { background: '#fff', color: c.fundo, border: `14px solid ${c.fundo}`, boxShadow: '0 0 0 5px #000' }
              : { background: c.fundo, color: '#000', border: '5px solid #000' }}
            // Vale o instante em que o dedo encosta; o click só atende teclado e leitor de tela
            onPointerDown={() => apertar(i)}
            onClick={(x) => x.detail === 0 && apertar(i)}
          >{c.simbolo}</button>
        ))}
      </div>
      {['inicio', 'fim'].includes(fase) && <button className="botao botao-sol fixo mt-auto min-h-[4.5rem] text-3xl" onClick={comecar}>{fase === 'fim' ? '🔁 Jogar de novo' : '▶ Começar'}</button>}
      {fase === 'pausa' && <button className="botao botao-sol fixo mt-auto min-h-[4.5rem] text-3xl" onClick={() => { prepararSom(); mostrar(seq) }}>▶ Continuar</button>}
    </main>
  )
}
