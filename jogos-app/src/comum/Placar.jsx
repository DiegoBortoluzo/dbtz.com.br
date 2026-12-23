import { useState } from 'react'
import { JOGOS } from '../hub/jogos.js'
import { diaLocal, diasComPlacar, somarPlacar, zerarPlacar } from './placar.js'
import { todosJogadores } from './jogadores.js'
import { Ranking, Topo } from './componentes.jsx'

const formatarDia = (d) => (d === diaLocal() ? 'Hoje' : d.split('-').reverse().slice(0, 2).join('/'))

function Filtro({ rotulo, opcoes, valor, aoMudar }) {
  return (
    <label className="flex-1 text-lg font-black">
      {rotulo}
      <select
        className="mt-1 block min-h-[3.5rem] w-full rounded-xl border-4 border-black bg-white px-2 text-xl font-bold"
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
      >
        {opcoes.map(([v, nome]) => <option key={v} value={v}>{nome}</option>)}
      </select>
    </label>
  )
}

export default function Placar() {
  const [jogo, setJogo] = useState('')
  const [dia, setDia] = useState('')
  const [zerar, setZerar] = useState(false)
  const pontos = somarPlacar({ jogo, dia })
  const jogadores = todosJogadores().filter((j) => j.ativo || j.id in pontos)
  return (
    <main className="tela">
      <Topo titulo="Placar geral" />
      <div className="flex gap-3">
        <Filtro rotulo="Jogo" valor={jogo} aoMudar={setJogo} opcoes={[['', 'Todos'], ...JOGOS.filter((j) => j.pontua).map((j) => [j.id, j.nome])]} />
        <Filtro rotulo="Dia" valor={dia} aoMudar={setDia} opcoes={[['', 'Todos'], ...diasComPlacar().map((d) => [d, formatarDia(d)])]} />
      </div>
      {jogadores.length ? <Ranking jogadores={jogadores} pontos={pontos} /> : <p className="text-xl font-bold">Ninguém jogou ainda.</p>}
      <p className="text-lg">Este placar é só deste celular.</p>
      {zerar ? (
        <div className="flex flex-col gap-3 rounded-xl border-4 border-black p-3">
          <p className="text-xl font-black">Apagar todos os pontos, de todos os dias? Não dá para desfazer.</p>
          <button className="botao botao-preto" onClick={() => setZerar(false)}>Não, manter</button>
          <button className="botao" onClick={() => { zerarPlacar(); setDia(''); setZerar(false) }}>Sim, apagar tudo</button>
        </div>
      ) : (
        <button className="mx-auto min-h-[3rem] px-4 text-lg font-bold underline" onClick={() => setZerar(true)}>Zerar placar</button>
      )}
    </main>
  )
}
