import { useEffect, useRef, useState } from 'react'
import { Aguarde, CodigoDaSala, Convidar, ListaJogadores, default as SalaEmRede, useConvite } from '../comum/SalaEmRede.jsx'
import { emitir } from '../comum/sinal.js'
import { prepararSom } from '../comum/som.js'
import { classificar, formatarAtraso } from './classificar.js'

// Espera depois do primeiro toque, para chegar o de quem está com a internet mais lenta
const CONFERENCIA = 1200

export default function Botao() {
  const codigo = useConvite()
  return <SalaEmRede jogo="botao" titulo="🔴 Aperte o Botão" funcaoEstado="jogos_botao_estado" intervalo={1000} codigoInicial={codigo} Jogo={Jogo} />
}

function Jogo({ sala }) {
  const e = sala.estado
  // O iOS só libera o som dentro de um toque
  useEffect(() => {
    document.addEventListener('pointerdown', prepararSom)
    return () => document.removeEventListener('pointerdown', prepararSom)
  }, [])
  const comecar = () => sala.agir('jogos_botao_comecar', { p_numero: e.rodada ? e.rodada.numero : 0 })
  if (e.rodada) return <Rodada key={e.rodada.numero} sala={sala} comecar={comecar} />
  return (
    <>
      <CodigoDaSala codigo={e.codigo} />
      <Convidar jogo="botao" nomeJogo="Aperte o Botão" codigo={e.codigo} />
      <p className="text-xl font-bold">Alguém faz a pergunta em voz alta. Quem souber aperta o botão, e o app mostra a ordem.</p>
      <ListaJogadores sala={sala} />
      {e.anfitriao === e.eu
        ? <button className="botao botao-sol fixo mt-auto min-h-[5rem] text-3xl" disabled={sala.ocupado} onClick={comecar}>▶ Começar</button>
        : <Aguarde>Esperando quem comanda (👑) começar.</Aguarde>}
    </>
  )
}

function Rodada({ sala, comecar }) {
  const { estado: e, agora, enviar } = sala
  const r = e.rodada
  const [meuToque, setMeuToque] = useState(null)
  const [, redesenhar] = useState(0)

  const falta = r.abre_em - agora()
  const conferindo = r.toques.length > 0 && agora() < r.toques[0].em + CONFERENCIA
  const animando = falta > 0 || conferindo
  useEffect(() => {
    if (!animando) return
    const t = setInterval(() => redesenhar((n) => n + 1), 50)
    return () => clearInterval(t)
  }, [animando])

  // Sinal na hora em que abre; quem chegou com a rodada já aberta não ouve
  const aberto = falta <= 0
  const viuFechado = useRef(!aberto)
  useEffect(() => {
    if (aberto && viuFechado.current) emitir('curto')
  }, [aberto])

  // A hora do toque já está guardada: se a internet falhar, repete até chegar, sem perder a vez
  useEffect(() => {
    if (meuToque === null) return
    let ativo = true
    let timer = null
    async function mandar() {
      try {
        await enviar('jogos_botao_apertar', { p_numero: r.numero, p_em: meuToque })
      } catch {
        if (ativo) timer = setTimeout(mandar, 700)
      }
    }
    mandar()
    return () => {
      ativo = false
      clearTimeout(timer)
    }
  }, [meuToque, enviar, r.numero])

  const apertei = meuToque !== null || r.toques.some((t) => t.id === e.eu)
  function apertar() {
    const em = agora()
    if (!apertei && em >= r.abre_em) setMeuToque(em)
  }

  const ordem = conferindo ? [] : classificar(r.toques)
  const meu = ordem.find((t) => t.id === e.eu)
  const venci = !!meu && meu.posicao === 1 && meuToque !== null
  useEffect(() => {
    if (venci) emitir('vitoria')
  }, [venci])

  const quem = (id) => e.jogadores.find((j) => j.id === id)
  const faltam = e.jogadores.filter((j) => j.online && !r.toques.some((t) => t.id === j.id))

  return (
    <>
      {/* pointerdown: vale o instante em que o dedo encosta. O click atende teclado e leitor de tela */}
      <button
        className={`botao w-full shrink-0 flex-col rounded-[2.5rem] border-8 ${apertei ? 'botao-preto' : aberto ? 'botao-sol' : ''}`}
        style={{ height: '45vh' }}
        disabled={!aberto}
        onPointerDown={apertar}
        onClick={apertar}
      >
        {!aberto ? (
          <>
            <span className="text-3xl">Preparem-se…</span>
            <span className="text-8xl">{Math.ceil(falta / 1000)}</span>
          </>
        ) : apertei ? (
          <>
            <span className="text-7xl">{meu ? `${meu.posicao}º` : '✋'}</span>
            <span className="text-3xl">{meu ? (meu.posicao === 1 ? 'Você foi o primeiro!' : 'Sua posição') : 'Apertou!'}</span>
          </>
        ) : <span className="text-6xl">APERTE!</span>}
      </button>

      {conferindo && <p role="status" className="text-center text-2xl font-black">Conferindo a ordem…</p>}
      {ordem.length > 0 && (
        <ol className="flex flex-col gap-2" aria-label="Ordem">
          {ordem.map((t) => (
            <li key={t.id} className={`flex min-h-[3.5rem] items-center gap-2 rounded-xl border-4 border-black px-3 text-2xl font-black ${t.posicao === 1 ? 'bg-sol' : ''}`}>
              <span className="w-12 shrink-0">{t.posicao}º</span>
              <span className="min-w-0 flex-1 truncate">{quem(t.id) ? `${quem(t.id).emoji} ${quem(t.id).nome}` : 'Alguém que saiu'}</span>
              {t.atraso > 0 && <span className="shrink-0 text-lg">{formatarAtraso(t.atraso)}</span>}
            </li>
          ))}
        </ol>
      )}
      {ordem.length > 0 && faltam.length > 0 && <p className="text-lg font-bold">Não apertou: {faltam.map((j) => j.nome).join(', ')}</p>}
      {aberto && (
        <details className="rounded-xl border-4 border-black p-3">
          <summary className="text-xl font-black">Jogadores e convite</summary>
          <div className="mt-3 flex flex-col gap-3">
            <Convidar jogo="botao" nomeJogo="Aperte o Botão" codigo={e.codigo} />
            <ListaJogadores sala={sala} />
          </div>
        </details>
      )}
      {aberto && e.anfitriao === e.eu && (
        <button className={`botao mt-auto ${ordem.length ? 'botao-sol fixo min-h-[5rem] text-3xl' : ''}`} disabled={sala.ocupado || conferindo} onClick={() => { window.scrollTo(0, 0); comecar() }}>🔁 Nova rodada</button>
      )}
    </>
  )
}
