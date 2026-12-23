import { useState } from 'react'
import { NovoJogador } from './componentes.jsx'
import { jogadoresAtivos } from './jogadores.js'

// Sem limite, todos começam dentro; com limite, cada um escolhe
export function dentroInicial(max = Infinity) {
  const ids = jogadoresAtivos().map((j) => j.id)
  return max === Infinity || ids.length <= max ? ids : []
}

export const selecionados = (dentro) => jogadoresAtivos().filter((j) => dentro.includes(j.id))

export default function EscolherJogadores({ dentro, setDentro, max = Infinity }) {
  const [lista, setLista] = useState(jogadoresAtivos)
  // Passou do limite: sai quem entrou primeiro
  const entrar = (id) => setDentro((d) => [...d, id].slice(-Math.min(max, d.length + 1)))
  const alternar = (id) => (dentro.includes(id) ? setDentro(dentro.filter((d) => d !== id)) : entrar(id))
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-2xl font-black">Quem vai jogar?</h2>
      <div className="grid grid-cols-2 gap-3">
        {lista.map((j) => {
          const sim = dentro.includes(j.id)
          return (
            <button key={j.id} aria-pressed={sim} className={`botao justify-start px-3 text-xl ${sim ? 'botao-preto' : ''}`} onClick={() => alternar(j.id)}>
              <span className="text-3xl">{j.emoji}</span>
              <span className="min-w-0 flex-1 truncate text-left">{j.nome}</span>
              <span>{sim ? '✓' : ''}</span>
            </button>
          )
        })}
      </div>
      <NovoJogador
        aoAdicionar={(j) => {
          setLista(jogadoresAtivos())
          if (!dentro.includes(j.id)) entrar(j.id)
        }}
      />
    </section>
  )
}
