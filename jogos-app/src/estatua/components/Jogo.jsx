import { useEffect, useState } from 'react'
import { Ranking } from '../../comum/componentes.jsx'
import { Link } from '../../comum/rotas.jsx'
import { emitir, prepararSom } from '../engine/sinal.js'
import { usePartida } from '../engine/usePartida.js'
import { useTelaAcesa } from '../engine/useTelaAcesa.js'

export default function Jogo({ modo, jogadores, aoSair, aoRepetir }) {
  const [e, partida] = usePartida(modo, jogadores)
  const telaAcesa = useTelaAcesa()

  if (e.fase === 'fim') return <Fim totais={e.totais} {...{ jogadores, aoSair, aoRepetir }} />
  if (e.fase === 'resultado') return <Resultado {...{ e, partida, modo, jogadores, telaAcesa }} />
  if (e.fase === 'pausado') {
    return (
      <main className="tela justify-center text-center">
        <p className="text-6xl">⏸️</p>
        <h1 className="titulo">Pausado</h1>
        <p className="text-xl font-bold">A tela apagou ou você saiu do jogo. A rodada {e.rodada} vai recomeçar.</p>
        <button className="botao botao-sol min-h-[5rem] text-3xl" onClick={() => { prepararSom(); partida.iniciar() }}>▶ Continuar</button>
        <button className="botao" onClick={aoSair}>Sair</button>
      </main>
    )
  }

  const sinal = e.fase === 'sinal'
  const porToque = modo.resultado === 'toque'
  const texto = sinal ? modo.disparo : modo.espera
  // No padrão, a tela pisca junto com cada batida; nos outros, no disparo
  const fundo = !sinal ? 'bg-black text-white' : !e.padrao ? 'flash text-black' : e.passo !== null ? 'bg-sol text-black' : 'bg-white text-black'

  return (
    <div className={fundo}>
      <main className={`tela ${porToque ? 'tela-cheia' : ''}`}>
        <div className="flex items-center justify-between text-xl font-black">
          <span>Rodada {e.rodada} de {modo.rodadas}</span>
          <button className="min-h-[3rem] px-3 underline" onClick={aoSair}>Sair</button>
        </div>
        <div role="status" className={`flex flex-col items-center justify-center text-center ${sinal || porToque ? '' : 'flex-1'}`}>
          <p className={porToque ? 'text-4xl' : sinal ? 'text-6xl' : 'text-9xl'}>{texto.emoji}</p>
          <h1 className="text-5xl font-black leading-tight">{texto.titulo}</h1>
        </div>
        {/* No Reverso o aviso fica no resultado: aqui empurraria os botões na hora do sinal */}
        {!sinal && !porToque && !telaAcesa && <AvisoTela />}
        {sinal && e.padrao && <Padrao {...{ e, partida }} />}
        {porToque && <Toques {...{ e, partida, jogadores }} />}
        {sinal && !porToque && (
          <>
            <h2 className="text-center text-2xl font-black">{modo.pergunta}</h2>
            <div className="grid flex-1 auto-rows-fr grid-cols-2 gap-3">
              {jogadores.map((j) => {
                const marcado = e.marcados.includes(j.id)
                return (
                  <button key={j.id} aria-pressed={marcado} className={`botao flex-col gap-0 px-2 py-2 text-xl ${marcado ? 'botao-preto' : ''}`} onClick={() => partida.marcar(j.id)}>
                    <span className="text-4xl">{marcado ? (modo.resultado === 'acertos' ? '✅' : '❌') : j.emoji}</span>
                    <span className="max-w-full truncate">{j.nome}</span>
                  </button>
                )
              })}
            </div>
            <button className="botao botao-preto fixo" onClick={partida.fechar}>
              {e.marcados.length ? 'Pronto' : modo.resultado === 'acertos' ? 'Ninguém acertou' : 'Ninguém se mexeu'}
            </button>
          </>
        )}
      </main>
    </div>
  )
}

function AvisoTela() {
  return <p className="text-center text-lg font-bold">⚠️ Este celular pode apagar a tela. Aumente o tempo de bloqueio nos ajustes.</p>
}

function Padrao({ e, partida }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex h-16 items-center justify-center gap-4" aria-label={e.padrao.join(', ')} role="img">
        {e.padrao.map((tipo, i) => (
          <span key={i} className={`h-12 rounded-full border-4 border-black ${tipo === 'longo' ? 'w-28' : 'w-12'} ${e.passo === i ? 'bg-black' : 'bg-white'}`} />
        ))}
      </div>
      <button className="botao" onClick={() => { prepararSom(); partida.tocarPadrao() }}>🔁 Ouvir de novo</button>
    </div>
  )
}

function Toques({ e, partida, jogadores }) {
  return (
    <div className={`grid min-h-0 flex-1 auto-rows-fr gap-3 ${jogadores.length > 1 ? 'grid-cols-2' : ''}`}>
      {jogadores.map((j) => {
        const toque = e.toques[j.id]
        return (
          <button
            key={j.id}
            className={`botao min-h-0 flex-col gap-0 overflow-hidden px-2 py-0 text-xl leading-tight ${toque !== undefined ? 'botao-preto' : ''}`}
            style={{ touchAction: 'none' }}
            onPointerDown={() => partida.tocar(j.id)}
          >
            <span className="text-4xl">{toque === undefined ? j.emoji : toque === 'queimou' ? '🚫' : '👍'}</span>
            <span className="max-w-full truncate">{j.nome}</span>
          </button>
        )
      })}
    </div>
  )
}

function Resultado({ e, partida, modo, jogadores, telaAcesa }) {
  // Dedo atrasado do modo Reverso não pode acertar "Próxima" sem querer
  const [liberado, setLiberado] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setLiberado(true), 800)
    return () => clearTimeout(t)
  }, [])
  const detalhe = (id) => {
    if (modo.resultado !== 'toque') return ''
    const t = e.toques[id]
    return t === undefined ? 'não tocou' : t === 'queimou' ? 'antes da hora' : `${(t / 1000).toFixed(2).replace('.', ',')} s`
  }
  return (
    <main className="tela">
      <h1 className="titulo">Rodada {e.rodada} de {modo.rodadas}</h1>
      <ul className="flex flex-1 flex-col gap-2">
        {jogadores.map((j) => (
          <li key={j.id} className={`flex items-center gap-3 rounded-xl border-4 border-black px-3 py-2 text-xl font-black ${e.pontos[j.id] ? 'bg-sol' : 'bg-white'}`}>
            <span className="text-3xl">{j.emoji}</span>
            <span className="min-w-0 flex-1 truncate">{j.nome}</span>
            <span className="text-base">{detalhe(j.id)}</span>
            <span className="text-2xl">{e.pontos[j.id] ? '✅ +1' : '❌ 0'}</span>
          </li>
        ))}
      </ul>
      {e.falhaAoSalvar && <p role="alert" className="text-lg font-black">⚠️ Os pontos desta rodada não foram salvos neste celular.</p>}
      {!telaAcesa && <AvisoTela />}
      {modo.resultado !== 'toque' && <button className="botao" disabled={!liberado} onClick={partida.corrigir}>✏️ Corrigir</button>}
      <button className="botao botao-sol fixo min-h-[5rem] text-3xl" disabled={!liberado} onClick={() => { prepararSom(); partida.proxima() }}>
        {e.rodada >= modo.rodadas ? '🏁 Ver resultado' : '▶ Próxima rodada'}
      </button>
    </main>
  )
}

function Fim({ totais, jogadores, aoSair, aoRepetir }) {
  useEffect(() => emitir('vitoria'), [])
  return (
    <main className="tela">
      <h1 className="titulo">🏁 Fim da partida!</h1>
      <Ranking jogadores={jogadores} pontos={totais} />
      <button className="botao botao-sol min-h-[5rem] text-3xl" onClick={() => { prepararSom(); aoRepetir() }}>🔁 Jogar de novo</button>
      <button className="botao" onClick={aoSair}>Trocar jogadores ou modo</button>
      <Link para="placar" className="botao">🏆 Placar geral</Link>
    </main>
  )
}
