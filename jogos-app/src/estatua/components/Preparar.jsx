import { useState } from 'react'
import EscolherJogadores, { dentroInicial, selecionados } from '../../comum/EscolherJogadores.jsx'
import { Topo } from '../../comum/componentes.jsx'
import { prepararSom } from '../../comum/som.js'
import { emitir } from '../../comum/sinal.js'

export default function Preparar({ modo, aoVoltar, aoComecar }) {
  const [dentro, setDentro] = useState(() => dentroInicial(modo.maxJogadores))
  const faltam = modo.minJogadores - dentro.length

  return (
    <main className="tela">
      <Topo titulo={`${modo.emoji} ${modo.nome}`} aoVoltar={aoVoltar} />
      <p className="text-xl font-bold">{modo.resumo}</p>
      <EscolherJogadores {...{ dentro, setDentro }} max={modo.maxJogadores} />
      <button className="botao" onClick={() => { prepararSom(); emitir('congela') }}>🔊 Testar som</button>
      <p className="-mt-3 text-center text-lg">Volume no máximo e iPhone fora do silencioso.</p>
      <button
        className="botao botao-sol fixo min-h-[5rem] text-3xl"
        disabled={faltam > 0}
        onClick={() => {
          prepararSom()
          aoComecar(selecionados(dentro))
        }}
      >
        {faltam > 0 ? `Falta escolher ${faltam}` : '▶ Começar'}
      </button>
    </main>
  )
}
