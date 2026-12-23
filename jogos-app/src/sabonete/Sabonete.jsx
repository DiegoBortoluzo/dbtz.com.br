import { useEffect, useRef, useState } from 'react'
import { AvisoTela, Topo } from '../comum/componentes.jsx'
import { audio, prepararSom } from '../comum/som.js'
import { useTelaAcesa } from '../comum/useTelaAcesa.js'
import { calar, carregarFalas, falar } from './falas.js'
import { criarNarrador } from './narrador.js'

const FRASES = {
  sabonete: { emoji: '🧼', texto: 'CHEIRA O SABONETE!', fundo: 'bg-white text-black' },
  pirulito: { emoji: '🍭', texto: 'LAMBE O PIRULITO!', fundo: 'bg-sol text-black' },
  troca: { emoji: '🔄', texto: 'TROCA DE MÃO!', fundo: 'bg-black text-white' },
}

// ritmo = gravação usada; pausa = silêncio em ms entre uma frase e outra
const VELOCIDADES = [
  { ritmo: 'lento', nome: 'Lento', emoji: '🐢', pausa: 2000 },
  { ritmo: 'normal', nome: 'Normal', emoji: '🚶', pausa: 1000 },
  { ritmo: 'rapido', nome: 'Rápido', emoji: '🏃', pausa: 450 },
  { ritmo: 'turbo', nome: 'Turbo', emoji: '🚀', pausa: 120 },
]

export default function Sabonete() {
  const [velocidade, setVelocidade] = useState(VELOCIDADES[1])
  const [tocando, setTocando] = useState(false)
  if (tocando) return <Tocando {...{ velocidade, setVelocidade }} aoParar={() => setTocando(false)} />
  return (
    <main className="tela">
      <Topo titulo="🍭 Sabonete e Pirulito" />
      <p className="text-xl font-bold">
        Sabonete em uma mão, pirulito na outra. Faça o que a voz mandar, sem errar! Na “troca de mão”, troque os dois de lado.
      </p>
      <h2 className="text-2xl font-black">Velocidade</h2>
      <Velocidades {...{ velocidade, setVelocidade }} />
      <p className="text-center text-lg">Volume no máximo e iPhone fora do silencioso.</p>
      <button className="botao botao-sol fixo min-h-[5rem] text-3xl" onClick={() => { prepararSom(); setTocando(true) }}>
        ▶ Começar
      </button>
    </main>
  )
}

function Velocidades({ velocidade, setVelocidade }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {VELOCIDADES.map((v) => {
        const atual = v.ritmo === velocidade.ritmo
        return (
          <button key={v.ritmo} aria-pressed={atual} className={`botao px-2 text-xl ${atual ? 'botao-preto' : ''}`} onClick={() => setVelocidade(v)}>
            <span>{v.emoji}</span>
            {v.nome}
            {atual && ' ✓'}
          </button>
        )
      })}
    </div>
  )
}

function Tocando({ velocidade, setVelocidade, aoParar }) {
  const [fala, setFala] = useState(null)
  const [semSom, setSemSom] = useState(false)
  const telaAcesa = useTelaAcesa()
  const atual = useRef(velocidade)
  useEffect(() => {
    atual.current = velocidade
  }, [velocidade])

  useEffect(() => {
    let ativo = true
    const narrador = criarNarrador({
      falar: (frase) => falar(frase, atual.current.ritmo),
      pausa: () => atual.current.pausa,
      aoFalar: (f) => {
        const a = audio()
        setSemSom(!a || a.ctx.state !== 'running')
        setFala(f)
      },
    })
    carregarFalas().then(() => ativo && narrador.iniciar())
    // Voltou de uma ligação ou da tela bloqueada: tenta religar o som sozinho
    const aoVoltar = () => {
      const a = audio()
      if (!document.hidden && a && a.ctx.state !== 'running') Promise.resolve(a.ctx.resume()).catch(() => {})
    }
    document.addEventListener('visibilitychange', aoVoltar)
    return () => {
      ativo = false
      document.removeEventListener('visibilitychange', aoVoltar)
      narrador.parar()
      calar()
    }
  }, [])

  const f = fala && FRASES[fala.frase]
  return (
    <div className={f ? f.fundo : 'bg-white'}>
      <main className="tela">
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          {/* A key reinicia o pulo: frase repetida também precisa parecer nova */}
          <p key={fala ? fala.vez : 0} className="pulo text-9xl">{f ? f.emoji : '⏳'}</p>
          <h1 className="text-5xl font-black leading-tight">{f ? f.texto : 'Preparar…'}</h1>
        </div>
        {semSom && (
          <button className="botao botao-preto border-white" onClick={() => { prepararSom(); setSemSom(false) }}>🔇 Som parado. Toque aqui</button>
        )}
        {!telaAcesa && <AvisoTela />}
        <Velocidades {...{ velocidade, setVelocidade }} />
        <button className="botao botao-sol fixo min-h-[5rem] text-3xl" onClick={aoParar}>⏹ Parar</button>
      </main>
    </div>
  )
}
