import { useState } from 'react'
import { jogadoresAtivos } from '../../comum/jogadores.js'
import { NovoJogador, Topo } from '../../comum/componentes.jsx'
import { prepararSom } from '../../comum/som.js'
import { emitir } from '../../comum/sinal.js'

export default function Preparar({ modo, aoVoltar, aoComecar }) {
  const [lista, setLista] = useState(jogadoresAtivos)
  const max = modo.maxJogadores || Infinity
  // Sem limite, todos entram; no duelo cada um escolhe
  const [dentro, setDentro] = useState(() => (max === Infinity || lista.length <= max ? lista.map((j) => j.id) : []))

  // Passou do limite: sai quem entrou primeiro
  const entrar = (id) => setDentro((d) => [...d, id].slice(-Math.min(max, d.length + 1)))
  const alternar = (id) => (dentro.includes(id) ? setDentro(dentro.filter((d) => d !== id)) : entrar(id))
  const faltam = modo.minJogadores - dentro.length

  return (
    <main className="tela">
      <Topo titulo={`${modo.emoji} ${modo.nome}`} aoVoltar={aoVoltar} />
      <p className="text-xl font-bold">{modo.resumo}</p>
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
      <button className="botao" onClick={() => { prepararSom(); emitir('congela') }}>🔊 Testar som</button>
      <p className="-mt-3 text-center text-lg">Volume no máximo e iPhone fora do silencioso.</p>
      <button
        className="botao botao-sol fixo min-h-[5rem] text-3xl"
        disabled={faltam > 0}
        onClick={() => {
          prepararSom()
          aoComecar(lista.filter((j) => dentro.includes(j.id)))
        }}
      >
        {faltam > 0 ? `Falta escolher ${faltam}` : '▶ Começar'}
      </button>
    </main>
  )
}
