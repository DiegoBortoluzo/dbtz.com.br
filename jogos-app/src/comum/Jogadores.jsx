import { useState } from 'react'
import { jogadoresAtivos, removerJogador, trocarEmoji } from './jogadores.js'
import { NovoJogador, Topo } from './componentes.jsx'

export default function Jogadores() {
  const [lista, setLista] = useState(jogadoresAtivos)
  const atualizar = () => setLista(jogadoresAtivos())
  return (
    <main className="tela">
      <Topo titulo="Jogadores" />
      <NovoJogador aoAdicionar={atualizar} />
      <ul className="flex flex-col gap-2">
        {lista.map((j) => (
          <li key={j.id} className="flex items-center gap-2 text-2xl font-black">
            <button
              className="botao min-h-[3.5rem] w-16 shrink-0 px-0 text-3xl"
              aria-label={`Trocar o bicho de ${j.nome}`}
              onClick={() => { trocarEmoji(j.id); atualizar() }}
            >
              {j.emoji}
            </button>
            <span className="min-w-0 flex-1 truncate">{j.nome}</span>
            <button
              className="botao min-h-[3.5rem] w-16 shrink-0 px-0"
              aria-label={`Remover ${j.nome}`}
              onClick={() => { removerJogador(j.id); atualizar() }}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <p className="text-lg">Toque no bicho para trocar. Quem sai da lista não perde os pontos: é só adicionar o mesmo nome de novo.</p>
    </main>
  )
}
