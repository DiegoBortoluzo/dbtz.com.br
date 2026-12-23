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

// pausa = silêncio em ms entre uma frase e outra; a voz é sempre a gravação original
const VELOCIDADES = [
  { id: 'lento', nome: 'Lento', emoji: '🐢', pausa: 2000 },
  { id: 'normal', nome: 'Normal', emoji: '🚶', pausa: 1100 },
  { id: 'rapido', nome: 'Rápido', emoji: '🏃', pausa: 450 },
  { id: 'turbo', nome: 'Turbo', emoji: '🚀', pausa: 60 },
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

// compacto: uma linha só, para o jogo caber na tela junto com o Parar
function Velocidades({ velocidade, setVelocidade, compacto }) {
  return (
    <div className={`grid ${compacto ? 'grid-cols-4 gap-2' : 'grid-cols-2 gap-3'}`}>
      {VELOCIDADES.map((v) => {
        const atual = v.id === velocidade.id
        return (
          <button key={v.id} aria-pressed={atual} className={`botao ${compacto ? 'flex-col gap-0 px-0 text-base' : 'px-2 text-xl'} ${atual ? 'botao-preto' : ''}`} onClick={() => setVelocidade(v)}>
            <span>{v.emoji}</span>
            {v.nome}
            {atual && !compacto && ' ✓'}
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
      falar,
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
          <p key={fala ? fala.vez : 0} className="pulo text-8xl">{f ? f.emoji : '⏳'}</p>
          <h1 className="text-5xl font-black leading-tight">{f ? f.texto : 'Preparar…'}</h1>
        </div>
        {semSom && (
          <button className="botao botao-preto border-white" onClick={() => { prepararSom(); setSemSom(false) }}>🔇 Som parado. Toque aqui</button>
        )}
        {!telaAcesa && <AvisoTela />}
        <Velocidades compacto {...{ velocidade, setVelocidade }} />
        <button className="botao botao-sol fixo min-h-[5rem] text-3xl" onClick={aoParar}>⏹ Parar</button>
      </main>
    </div>
  )
}
