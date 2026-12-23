import { useState } from 'react'
import { gravar, ler } from '../comum/armazenamento.js'
import { Topo } from '../comum/componentes.jsx'
import EscolherJogadores, { dentroInicial, selecionados } from '../comum/EscolherJogadores.jsx'
import { TEMAS } from './palavras.js'
import Partida from './Partida.jsx'
import { MIN_JOGADORES, novaRodada } from './rodada.js'

const CHAVE_USADAS = 'jogos_impostor_usadas'

export default function UmCelular({ aoVoltar }) {
  const [dentro, setDentro] = useState(dentroInicial)
  const [tema, setTema] = useState('')
  const [jogo, setJogo] = useState(null)

  function comecar() {
    const jogadores = selecionados(dentro)
    const rodada = novaRodada({
      ids: jogadores.map((j) => j.id),
      temas: tema ? TEMAS.filter((t) => t.id === tema) : TEMAS,
      usadas: ler(CHAVE_USADAS, []),
    })
    gravar(CHAVE_USADAS, rodada.usadas)
    setJogo({ jogadores, rodada, vez: jogo ? jogo.vez + 1 : 1 })
    window.scrollTo(0, 0)
  }

  if (jogo) return <Partida key={jogo.vez} {...jogo} aoRepetir={comecar} aoSair={() => setJogo(null)} />

  const faltam = MIN_JOGADORES - dentro.length
  return (
    <main className="tela">
      <Topo titulo="🕵️ Um celular só" aoVoltar={aoVoltar} />
      <ol className="list-decimal space-y-1 pl-6 text-lg font-bold">
        <li>O celular passa de mão em mão. Todos veem a mesma palavra, menos o impostor.</li>
        <li>Cada um dá uma dica curta, sem entregar a palavra.</li>
        <li>O grupo vota em quem está fingindo.</li>
      </ol>
      <label className="text-2xl font-black">
        Tema
        <select className="mt-2 block min-h-[3.5rem] w-full rounded-xl border-4 border-black bg-white px-2 text-xl font-bold" value={tema} onChange={(e) => setTema(e.target.value)}>
          <option value="">🎲 Misturado</option>
          {TEMAS.map((t) => <option key={t.id} value={t.id}>{t.emoji} {t.nome}</option>)}
        </select>
      </label>
      <EscolherJogadores {...{ dentro, setDentro }} />
      <p className="text-lg"><b>Pontos:</b> se o grupo acertar, 1 para cada um. Se o impostor escapar ou adivinhar a palavra, 2 para ele.</p>
      <button className="botao botao-sol fixo min-h-[5rem] text-3xl" disabled={faltam > 0} onClick={comecar}>
        {faltam > 0 ? `Falta escolher ${faltam}` : '▶ Começar'}
      </button>
    </main>
  )
}
