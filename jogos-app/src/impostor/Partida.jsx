import { useState } from 'react'
import { registrarRodada } from '../comum/placar.js'
import { emitir } from '../comum/sinal.js'
import { prepararSom } from '../comum/som.js'
import { useTelaAcesa } from '../comum/useTelaAcesa.js'
import { pontuarImpostor } from './rodada.js'

// fases: passar -> ver (uma vez por jogador) -> dicas -> votar -> chance (só se acertaram) -> fim
export default function Partida({ jogadores, rodada, aoRepetir, aoSair }) {
  const [fase, setFase] = useState('passar')
  const [vez, setVez] = useState(0)
  const [acusado, setAcusado] = useState(null)
  const [fim, setFim] = useState(null)
  useTelaAcesa()

  const { palavra, tema } = rodada
  const nomeDe = (id) => {
    const j = jogadores.find((x) => x.id === id)
    return `${j.emoji} ${j.nome}`
  }
  const jogador = jogadores[vez]

  function esconder() {
    if (vez + 1 < jogadores.length) {
      setVez(vez + 1)
      setFase('passar')
    } else setFase('dicas')
  }
  function encerrar(quem, adivinhou) {
    const r = pontuarImpostor({ ids: jogadores.map((j) => j.id), impostor: rodada.impostor, acusado: quem, adivinhou })
    const salvo = registrarRodada({ jogo: 'impostor', modo: tema.id, pontos: r.pontos })
    setFim({ ...r, adivinhou, salvo: !!salvo })
    setFase('fim')
    prepararSom()
    emitir('vitoria')
  }
  const confirmarVoto = () => (acusado === rodada.impostor ? setFase('chance') : encerrar(acusado, false))

  if (fase === 'passar') {
    return (
      <Tela aoSair={aoSair} topo={`${vez + 1} de ${jogadores.length}`}>
        <Centro>
          <p className="text-2xl font-bold">Passe o celular para</p>
          <p className="text-8xl">{jogador.emoji}</p>
          <h1 className="text-5xl font-black">{jogador.nome}</h1>
          <p className="text-xl font-bold">Ninguém mais pode olhar!</p>
        </Centro>
        <button className="botao botao-sol min-h-[5rem] text-3xl" onClick={() => setFase('ver')}>👀 Sou eu, quero ver</button>
      </Tela>
    )
  }
  if (fase === 'ver') {
    // Mesmo desenho para todos: de longe não dá para perceber quem é o impostor
    const impostor = jogador.id === rodada.impostor
    return (
      <Tela topo={`${jogador.emoji} ${jogador.nome}`}>
        <Centro>
          <p className="text-2xl font-bold">Tema: {tema.nome}</p>
          <h1 className="text-5xl font-black leading-tight">{impostor ? 'Você é o impostor' : palavra}</h1>
          <p className="text-xl font-bold">{impostor ? 'Finja que sabe a palavra.' : 'Esta é a palavra secreta.'}</p>
        </Centro>
        <button className="botao botao-sol min-h-[5rem] text-3xl" onClick={esconder}>🙈 Já vi, esconder</button>
      </Tela>
    )
  }
  if (fase === 'dicas') {
    return (
      <Tela aoSair={aoSair} topo={`Tema: ${tema.nome}`}>
        <Centro>
          <p className="text-2xl font-bold">Quem começa:</p>
          <h1 className="text-5xl font-black">{nomeDe(rodada.comeca)}</h1>
          <p className="text-xl font-bold">Cada um dá uma dica curta sobre a palavra. Façam duas voltas e conversem: quem está fingindo?</p>
        </Centro>
        <button className="botao botao-sol min-h-[5rem] text-3xl" onClick={() => setFase('votar')}>🗳️ Votar</button>
      </Tela>
    )
  }
  if (fase === 'votar') {
    const opcoes = [...jogadores.map((j) => [j.id, j.emoji, j.nome]), ['empate', '🤷', 'Empatou']]
    return (
      <Tela aoSair={aoSair} topo="Votação">
        <h1 className="text-xl font-black leading-tight">No 3, todos apontam para alguém. Quem foi o mais apontado?</h1>
        <div className="grid flex-1 auto-rows-fr grid-cols-2 gap-2">
          {opcoes.map(([id, emoji, nome]) => (
            <button key={id} aria-pressed={acusado === id} className={`botao min-h-[3.25rem] justify-start px-2 text-lg ${acusado === id ? 'botao-preto' : ''}`} onClick={() => setAcusado(id)}>
              <span className="text-3xl">{emoji}</span>
              <span className="min-w-0 truncate">{nome}</span>
            </button>
          ))}
        </div>
        <button className="botao botao-sol fixo text-3xl" disabled={!acusado} onClick={confirmarVoto}>Revelar</button>
      </Tela>
    )
  }
  if (fase === 'chance') {
    // A palavra não aparece aqui: o impostor está olhando para a tela
    return (
      <Tela topo="Acertaram!">
        <Centro>
          <p className="text-2xl font-bold">O impostor era</p>
          <h1 className="text-5xl font-black">{nomeDe(rodada.impostor)}</h1>
          <p className="text-xl font-bold">Última chance: diga em voz alta qual era a palavra. Acertou?</p>
        </Centro>
        <button className="botao min-h-[5rem] text-3xl" onClick={() => encerrar(acusado, true)}>😱 Acertou</button>
        <button className="botao min-h-[5rem] text-3xl" onClick={() => encerrar(acusado, false)}>❌ Errou</button>
      </Tela>
    )
  }
  return (
    <Tela topo="Fim da rodada">
      <Centro>
        <h1 className="text-4xl font-black leading-tight">{fim.grupoGanhou ? '🎉 O grupo venceu!' : '🕵️ O impostor venceu!'}</h1>
        <p className="text-xl font-bold">
          {fim.adivinhou ? 'Foi descoberto, mas adivinhou a palavra.' : fim.grupoGanhou ? 'Foi descoberto e não adivinhou a palavra.' : 'Enganou todo mundo.'}
        </p>
        <dl className="mt-3 w-full rounded-xl border-4 border-black bg-sol p-3 text-2xl font-black">
          <dt className="text-lg">Impostor</dt>
          <dd>{nomeDe(rodada.impostor)} {fim.grupoGanhou ? '' : '+2'}</dd>
          <dt className="mt-2 text-lg">Palavra</dt>
          <dd className="text-4xl">{palavra}</dd>
        </dl>
        {fim.grupoGanhou && <p className="text-xl font-black">+1 para cada um do grupo</p>}
        {!fim.salvo && <p role="alert" className="text-lg font-bold">⚠️ Os pontos não foram salvos neste celular.</p>}
      </Centro>
      <button className="botao botao-sol min-h-[5rem] text-3xl" onClick={aoRepetir}>🔁 Outra rodada</button>
      <button className="botao" onClick={aoSair}>Trocar tema ou jogadores</button>
    </Tela>
  )
}

function Tela({ topo, aoSair, children }) {
  return (
    <main className="tela">
      <div className="flex min-h-[3rem] items-center justify-between text-xl font-black">
        <span>{topo}</span>
        {aoSair && <button className="min-h-[3rem] px-3 underline" onClick={aoSair}>Sair</button>}
      </div>
      {children}
    </main>
  )
}

const Centro = ({ children }) => <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">{children}</div>
