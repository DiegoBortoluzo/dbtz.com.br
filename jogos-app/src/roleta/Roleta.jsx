import { useEffect, useState } from 'react'
import { gravar, ler } from '../comum/armazenamento.js'
import { Topo } from '../comum/componentes.jsx'
import { jogadoresAtivos } from '../comum/jogadores.js'
import { emitir } from '../comum/sinal.js'
import { prepararSom } from '../comum/som.js'
import { MAX_NOMES, juntarNomes, sortear } from './sorteio.js'

const CHAVE = 'jogos_roleta'
const GIRO_MS = 4500

export default function Roleta() {
  // Primeira vez: aproveita os jogadores já cadastrados
  const [nomes, setNomes] = useState(() => ler(CHAVE, null) || jogadoresAtivos().map((j) => j.nome))
  const [texto, setTexto] = useState('')
  const [angulo, setAngulo] = useState(0)
  const [giro, setGiro] = useState(null)
  const [sorteado, setSorteado] = useState(null)
  const [falha, setFalha] = useState(false)

  useEffect(() => {
    if (!giro) return
    const t = setTimeout(() => {
      setSorteado(giro.nome)
      setGiro(null)
      emitir('vitoria')
    }, GIRO_MS)
    return () => clearTimeout(t)
  }, [giro])

  function mudarNomes(lista) {
    setNomes(lista)
    setSorteado(null)
    setFalha(!gravar(CHAVE, lista))
  }
  function girar() {
    prepararSom()
    window.scrollTo(0, 0)
    const s = sortear(nomes.length, angulo)
    setSorteado(null)
    setAngulo(s.angulo)
    setGiro({ nome: nomes[s.indice] })
  }

  const poucos = nomes.length < 2
  return (
    <main className="tela">
      <Topo titulo="🎡 Roleta" />
      <p role="status" className={`flex h-16 items-center justify-center rounded-xl border-4 text-center text-4xl font-black ${sorteado ? 'border-black bg-sol' : 'border-transparent'}`}>
        {sorteado ? `🎉 ${sorteado}` : giro ? 'Girando…' : ''}
      </p>
      <Roda nomes={nomes} angulo={angulo} />
      {sorteado && !poucos && (
        <button className="botao text-xl" onClick={() => mudarNomes(nomes.filter((n) => n !== sorteado))}>Tirar {sorteado} da roleta</button>
      )}
      <section className="flex flex-col gap-3">
        <h2 className="text-2xl font-black">Nomes ({nomes.length})</h2>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!texto.trim() || giro) return
            mudarNomes(juntarNomes(nomes, texto))
            setTexto('')
          }}
        >
          <input
            className="min-h-[3.5rem] w-full min-w-0 rounded-xl border-4 border-black px-3 text-xl font-bold"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Ana, Beto, Caio"
            aria-label="Nomes para a roleta"
            autoComplete="off"
            autoCorrect="off"
          />
          <button className="botao min-h-[3.5rem] w-16 shrink-0 px-0 text-3xl" disabled={!!giro || nomes.length >= MAX_NOMES} aria-label="Adicionar nomes">+</button>
        </form>
        {nomes.length >= MAX_NOMES && <p className="text-lg font-bold">A roleta está cheia ({MAX_NOMES} nomes).</p>}
        {falha && <p role="alert" className="text-lg font-bold">⚠️ Não consegui salvar a lista neste celular.</p>}
        <ul className="grid grid-cols-2 gap-2">
          {nomes.map((nome) => (
            <li key={nome} className="flex items-center rounded-xl border-4 border-black pl-3 text-xl font-bold">
              <span className="min-w-0 flex-1 truncate">{nome}</span>
              <button className="min-h-[3rem] w-12 shrink-0 font-black" disabled={!!giro} aria-label={`Tirar ${nome}`} onClick={() => mudarNomes(nomes.filter((n) => n !== nome))}>✕</button>
            </li>
          ))}
        </ul>
      </section>
      <button className="botao botao-sol fixo mt-auto min-h-[5rem] text-3xl" disabled={poucos || !!giro} onClick={girar}>
        {poucos ? 'Ponha 2 nomes ou mais' : giro ? 'Girando…' : '▶ Girar'}
      </button>
    </main>
  )
}

// Ponto na borda da roda (raio 100), em graus a partir do topo
const ponto = (g) => `${100 * Math.sin((g * Math.PI) / 180)} ${-100 * Math.cos((g * Math.PI) / 180)}`

function Roda({ nomes, angulo }) {
  const n = nomes.length
  const fatia = 360 / n
  // Amarelo e branco alternados; com número ímpar, a última é preta para não repetir a cor da vizinha
  const cor = (i) => (n % 2 && i === n - 1 ? '#000' : i % 2 ? '#fff' : '#ffe600')
  return (
    <svg viewBox="-106 -116 212 222" className="mx-auto w-full max-w-[18rem]" aria-hidden="true">
      <g style={{ transform: `rotate(${angulo}deg)`, transition: `transform ${GIRO_MS}ms cubic-bezier(0.12, 0.7, 0.1, 1)` }}>
        <circle r="100" fill="#fff" stroke="#000" strokeWidth="6" />
        {n > 1 && nomes.map((nome, i) => {
          const tamanho = Math.min(16, 108 / nome.length, 300 / n)
          return (
            <g key={nome}>
              <path d={`M0 0L${ponto(i * fatia)}A100 100 0 0 1 ${ponto((i + 1) * fatia)}Z`} fill={cor(i)} stroke="#000" strokeWidth="2" />
              <text transform={`rotate(${(i + 0.5) * fatia - 90})`} x="84" dy="0.35em" textAnchor="end" fontSize={tamanho} fontWeight="900" fill={cor(i) === '#000' ? '#fff' : '#000'}>{nome}</text>
            </g>
          )
        })}
        <circle r="12" fill="#000" />
      </g>
      <path d="M-13 -114H13L0 -86Z" fill="#e00000" stroke="#000" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  )
}
