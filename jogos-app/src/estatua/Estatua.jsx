import { useState } from 'react'
import { MODOS } from './modos/index.js'
import { Link } from '../comum/rotas.jsx'
import { Topo } from '../comum/componentes.jsx'
import Preparar from './components/Preparar.jsx'
import Jogo from './components/Jogo.jsx'

export default function Estatua() {
  const [modo, setModo] = useState(null)
  const [jogadores, setJogadores] = useState(null)
  const [partida, setPartida] = useState(1)

  if (modo && jogadores) {
    return (
      <Jogo
        key={partida}
        modo={modo}
        jogadores={jogadores}
        aoSair={() => setJogadores(null)}
        aoRepetir={() => setPartida(partida + 1)}
      />
    )
  }
  if (modo) return <Preparar modo={modo} aoVoltar={() => setModo(null)} aoComecar={setJogadores} />
  return (
    <main className="tela">
      <Topo titulo="🗿 Estátua" />
      <nav className="flex flex-col gap-3">
        {MODOS.map((m) => (
          <button key={m.id} className="botao botao-sol justify-start gap-4 text-left" onClick={() => setModo(m)}>
            <span className="text-4xl">{m.emoji}</span>
            {m.nome}
          </button>
        ))}
        <Link para="placar" className="botao">🏆 Placar geral</Link>
      </nav>
    </main>
  )
}
