import { useEffect, useState } from 'react'
import EntrarSala from '../comum/EntrarSala.jsx'
import { useSala } from '../comum/useSala.js'
import { useTelaAcesa } from '../comum/useTelaAcesa.js'
import { TEMAS } from './palavras.js'

const TEMPO_A_VISTA = 6000
const nomeTema = (id) => (TEMAS.find((t) => t.id === id) || { nome: id }).nome

export default function EmRede({ codigoInicial, aoVoltar }) {
  const sala = useSala('impostor', 'jogos_impostor_estado')
  // Só importa para quem abriu um convite já estando em outra sala
  const [convite, setConvite] = useState(sala.naSala ? codigoInicial : '')
  if (!sala.naSala) return <EntrarSala titulo="🕵️ Impostor" {...{ sala, codigoInicial, aoVoltar }} />
  if (!sala.estado) {
    return (
      <main className="tela justify-center text-center">
        <p className="text-6xl">⏳</p>
        <p className="text-2xl font-black">{sala.semRede ? 'Sem internet. Tentando de novo…' : 'Entrando na sala…'}</p>
        <button className="botao" onClick={aoVoltar}>Voltar</button>
      </main>
    )
  }
  if (convite && convite !== sala.estado.codigo) {
    return (
      <main className="tela justify-center text-center">
        <h1 className="text-3xl font-black">Você ainda está na sala {sala.estado.codigo}</h1>
        <p className="text-xl font-bold">O convite é para a sala {convite}.</p>
        <button className="botao botao-sol" disabled={sala.ocupado} onClick={() => { setConvite(''); sala.sair() }}>Ir para a {convite}</button>
        <button className="botao" onClick={() => setConvite('')}>Ficar na {sala.estado.codigo}</button>
      </main>
    )
  }
  return <Sala sala={sala} />
}

function Sala({ sala }) {
  const { estado: e, agir } = sala
  const [saindo, setSaindo] = useState(false)
  useTelaAcesa()
  const r = e.rodada
  const mando = e.anfitriao === e.eu
  const quem = (id) => e.jogadores.find((j) => j.id === id)
  const nome = (id) => (quem(id) ? `${quem(id).emoji} ${quem(id).nome}` : 'Alguém que saiu')
  const jogando = r && ['dicas', 'votar', 'chance'].includes(r.fase)
  const esperando = jogando ? e.jogadores.filter((j) => j.online && !r.ids.includes(j.id)) : []
  const avancar = () => agir('jogos_impostor_avancar', { p_fase: r.fase })
  const p = { e, r, mando, quem, nome, agir, avancar, ocupado: sala.ocupado }

  return (
    <main className="tela">
      <div className="flex min-h-[3rem] items-center justify-between text-xl font-black">
        <span>Sala {e.codigo}</span>
        <button className="min-h-[3rem] px-3 underline" onClick={() => setSaindo(true)}>Sair</button>
      </div>
      {saindo && (
        <div className="flex flex-col gap-2 rounded-xl border-4 border-black p-3">
          <p className="text-xl font-black">Sair da sala? Você perde seus pontos{jogando && r.dentro ? ' e pode atrapalhar a rodada' : ''}.</p>
          <button className="botao botao-preto" onClick={() => setSaindo(false)}>Não, ficar</button>
          <button className="botao" onClick={sala.sair}>Sim, sair</button>
        </div>
      )}
      {sala.semRede && <p role="status" className="rounded-xl bg-black p-3 text-center text-lg font-black text-white">📡 Sem internet. Tentando de novo…</p>}
      {sala.erro && <p role="alert" className="rounded-xl border-4 border-black p-3 text-lg font-black">⚠️ {sala.erro}</p>}

      {jogando && r.dentro && esperando.length > 0 && (
        <p role="status" className="rounded-xl border-4 border-black p-2 text-center text-lg font-black">⏳ Na próxima rodada: {esperando.map((j) => j.nome).join(', ')}</p>
      )}

      {jogando && !r.dentro ? (
        <Centro>
          <p className="text-6xl">✅</p>
          <h1 className="text-4xl font-black">Você entrou na sala!</h1>
          <p className="text-xl font-bold">Os outros estão no meio de uma rodada. Fique nesta tela: você joga na próxima, sem precisar fazer nada.</p>
        </Centro>
      ) : jogando && r.fase === 'dicas' ? <Dicas key={r.numero} {...p} />
        : jogando && r.fase === 'votar' ? <Votar key={r.numero} {...p} />
        : jogando ? <Chance {...p} />
        : (
          <>
            {r && r.fase === 'fim' && <Resultado {...p} />}
            {r && r.fase === 'cancelada' && <p className="rounded-xl border-4 border-black p-3 text-xl font-black">A rodada foi cancelada porque alguém saiu.</p>}
            <Espera {...p} sala={sala} />
          </>
        )}
    </main>
  )
}

const Centro = ({ children }) => <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">{children}</div>

function Dicas({ r, mando, nome, avancar, ocupado }) {
  const [aVista, setAVista] = useState(false)
  // Esconde sozinho, para ninguém esquecer a palavra aberta
  useEffect(() => {
    if (!aVista) return
    const t = setTimeout(() => setAVista(false), TEMPO_A_VISTA)
    return () => clearTimeout(t)
  }, [aVista])
  return (
    <>
      <button className="botao min-h-[13rem] flex-col gap-2" onClick={() => setAVista(!aVista)}>
        <span className="text-xl">Tema: {nomeTema(r.tema)}</span>
        {/* Mesmo desenho para todos: de longe não dá para perceber quem é o impostor */}
        <span className="text-4xl leading-tight">{aVista ? (r.sou_impostor ? 'Você é o impostor' : r.palavra) : '👀 Toque para ver'}</span>
        <span className="text-lg font-bold">{aVista ? (r.sou_impostor ? 'Finja que sabe a palavra.' : 'Esta é a palavra secreta.') : 'Não deixe ninguém olhar!'}</span>
      </button>
      <Centro>
        <p className="text-2xl font-bold">Quem começa:</p>
        <h1 className="text-5xl font-black">{nome(r.comeca)}</h1>
        <p className="text-xl font-bold">Cada um dá uma dica curta. Façam duas voltas e conversem: quem está fingindo?</p>
      </Centro>
      {mando ? <button className="botao botao-sol fixo min-h-[5rem] text-3xl" disabled={ocupado} onClick={avancar}>🗳️ Abrir votação</button> : <Aguarde>Quem comanda a sala vai abrir a votação.</Aguarde>}
    </>
  )
}

const Aguarde = ({ children }) => <p className="text-center text-lg font-bold">{children}</p>

function Votar({ e, r, mando, quem, nome, agir, avancar, ocupado }) {
  const [alvo, setAlvo] = useState(null)
  const faltam = r.ids.filter((id) => !r.votaram.includes(id))
  if (r.meu_voto) {
    return (
      <>
        <Centro>
          <p className="text-2xl font-bold">Você votou em</p>
          <h1 className="text-5xl font-black">{nome(r.meu_voto)}</h1>
          <p className="text-xl font-bold">Falta votar: {faltam.map(nome).join(', ')}</p>
        </Centro>
        {mando && <button className="botao" disabled={ocupado} onClick={avancar}>Encerrar sem esperar</button>}
      </>
    )
  }
  return (
    <>
      <h1 className="text-3xl font-black leading-tight">Quem é o impostor?</h1>
      <div className="grid flex-1 auto-rows-fr grid-cols-2 gap-2">
        {r.ids.filter((id) => id !== e.eu && quem(id)).map((id) => (
          <button key={id} aria-pressed={alvo === id} className={`botao min-h-[3.25rem] justify-start px-2 text-lg ${alvo === id ? 'botao-preto' : ''}`} onClick={() => setAlvo(id)}>
            <span className="text-3xl">{quem(id).emoji}</span>
            <span className="min-w-0 truncate">{quem(id).nome}</span>
          </button>
        ))}
      </div>
      <button className="botao botao-sol fixo text-3xl" disabled={!alvo || ocupado} onClick={() => agir('jogos_impostor_votar', { p_em: alvo })}>Votar</button>
    </>
  )
}

function Chance({ r, mando, nome, agir, avancar, ocupado }) {
  const [palpite, setPalpite] = useState('')
  if (!r.sou_impostor) {
    return (
      <>
        <Centro>
          <p className="text-2xl font-bold">Vocês acertaram! O impostor é</p>
          <h1 className="text-5xl font-black">{nome(r.acusado)}</h1>
          <p className="text-xl font-bold">Agora é a última chance: ele está tentando adivinhar a palavra. Não ajudem!</p>
        </Centro>
        {mando && <button className="botao" disabled={ocupado} onClick={avancar}>Não respondeu, seguir</button>}
      </>
    )
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(x) => {
        x.preventDefault()
        if (palpite.trim() && !ocupado) agir('jogos_impostor_adivinhar', { p_palavra: palpite })
      }}
    >
      <h1 className="text-3xl font-black leading-tight">Descobriram você! Qual era a palavra?</h1>
      <p className="text-xl font-bold">Tema: {nomeTema(r.tema)}. Só uma tentativa. Se acertar, você vence.</p>
      <input className="min-h-[4rem] w-full min-w-0 rounded-xl border-4 border-black px-3 text-3xl font-bold" value={palpite} onChange={(x) => setPalpite(x.target.value)} maxLength={30} placeholder="Digite a palavra" aria-label="Palavra" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="send" />
      <button className="botao botao-sol min-h-[4rem] text-3xl" disabled={!palpite.trim() || ocupado}>Responder</button>
      <p className="text-lg">Acento e maiúscula não fazem diferença.</p>
    </form>
  )
}

function Resultado({ r, nome }) {
  const votos = Object.entries(r.votos)
  return (
    <section className="flex flex-col gap-3 text-center">
      <h1 className="text-4xl font-black leading-tight">{r.grupo_venceu ? '🎉 O grupo venceu!' : '🕵️ O impostor venceu!'}</h1>
      <p className="text-xl font-bold">
        {r.adivinhou ? 'Foi descoberto, mas adivinhou a palavra.' : r.grupo_venceu ? 'Foi descoberto e não adivinhou a palavra.' : r.acusado ? `Vocês acusaram ${nome(r.acusado)}.` : 'A votação empatou.'}
      </p>
      {r.palpite && <p className="text-xl font-bold">O impostor digitou: “{r.palpite}”</p>}
      <dl className="rounded-xl border-4 border-black bg-sol p-3 text-3xl font-black">
        <dt className="text-lg">Impostor</dt>
        <dd>{nome(r.impostor)}</dd>
        <dt className="mt-2 text-lg">Palavra</dt>
        <dd>{r.palavra}</dd>
      </dl>
      {votos.length > 0 && (
        <details className="rounded-xl border-4 border-black p-3 text-left text-lg font-bold">
          <summary className="font-black">Quem votou em quem</summary>
          <ul className="mt-2 space-y-1">{votos.map(([de, em]) => <li key={de}>{nome(de)} → {nome(em)}</li>)}</ul>
        </details>
      )}
    </section>
  )
}

// Antes da primeira rodada e entre uma e outra
function Espera({ e, r, mando, nome, agir, sala, ocupado }) {
  const [tema, setTema] = useState('')
  const [copiado, setCopiado] = useState(false)
  const online = e.jogadores.filter((j) => j.online).length
  const jogadores = [...e.jogadores].sort((a, b) => b.pontos - a.pontos)

  async function convidar() {
    const url = `${window.location.origin}${import.meta.env.BASE_URL}impostor/?sala=${e.codigo}`
    try {
      if (navigator.share) await navigator.share({ title: 'Impostor', text: `Entre na sala ${e.codigo} do Impostor:`, url })
      else {
        await navigator.clipboard.writeText(url)
        setCopiado(true)
      }
    } catch { /* desistiu de compartilhar */ }
  }
  return (
    <>
      {!(r && r.fase === 'fim') && (
        <div className="rounded-xl border-4 border-black bg-sol p-3 text-center">
          <p className="text-xl font-black">Código da sala</p>
          <p className="text-6xl font-black tracking-widest">{e.codigo}</p>
        </div>
      )}
      <button className="botao" onClick={convidar}>{copiado ? '✅ Link copiado' : '📨 Convidar pelo link'}</button>
      <section className="flex flex-col gap-2">
        <h2 className="text-2xl font-black">Na sala ({e.jogadores.length})</h2>
        <ul className="flex flex-col gap-2">
          {jogadores.map((j) => (
            <li key={j.id} className="flex min-h-[3.5rem] items-center gap-2 rounded-xl border-4 border-black pl-3 text-xl font-black">
              <span className="text-3xl">{j.emoji}</span>
              <span className="min-w-0 flex-1 truncate">{j.nome}{j.id === e.eu ? ' (você)' : ''}{j.id === e.anfitriao ? ' 👑' : ''}</span>
              {!j.online && <span className="text-base">😴 tela apagada</span>}
              <span className="pr-3 text-2xl">{j.pontos}</span>
              {mando && j.id !== e.eu && <button className="min-h-[3rem] w-12 shrink-0" aria-label={`Tirar ${j.nome} da sala`} disabled={ocupado} onClick={() => sala.remover(j.id)}>✕</button>}
            </li>
          ))}
        </ul>
      </section>
      {mando ? (
        <>
          <label className="text-2xl font-black">
            Tema
            <select className="mt-2 block min-h-[3.5rem] w-full rounded-xl border-4 border-black bg-white px-2 text-xl font-bold" value={tema} onChange={(x) => setTema(x.target.value)}>
              <option value="">🎲 Misturado</option>
              {TEMAS.map((t) => <option key={t.id} value={t.id}>{t.emoji} {t.nome}</option>)}
            </select>
          </label>
          <button className="botao botao-sol fixo mt-auto min-h-[5rem] text-3xl" disabled={online < 3 || ocupado} onClick={() => { window.scrollTo(0, 0); agir('jogos_impostor_comecar', { p_tema: tema }) }}>
            {online < 3 ? `Falta${3 - online > 1 ? 'm' : ''} ${3 - online}` : r ? '🔁 Outra rodada' : '▶ Começar'}
          </button>
        </>
      ) : <Aguarde>Esperando {nome(e.anfitriao)} começar a rodada.</Aguarde>}
    </>
  )
}
