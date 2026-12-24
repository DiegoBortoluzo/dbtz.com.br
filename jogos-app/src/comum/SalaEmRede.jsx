import { useEffect, useState } from 'react'
import EntrarSala from './EntrarSala.jsx'
import { Topo } from './componentes.jsx'
import { useSala } from './useSala.js'
import { useTelaAcesa } from './useTelaAcesa.js'

// Link de convite: /jogos/<jogo>/?sala=12345
export function useConvite() {
  const [codigo] = useState(() => (new URLSearchParams(window.location.search).get('sala') || '').replace(/\D/g, '').slice(0, 5))
  // O convite vale uma vez: recarregar depois não pode puxar de volta para ele
  useEffect(() => window.history.replaceState(null, '', window.location.pathname), [])
  return codigo
}

// Tudo o que é igual em qualquer jogo em rede: entrar, esperar a conexão, avisos e sair.
// "Jogo" só é montado com sala.estado preenchido.
export default function SalaEmRede({ jogo, titulo, funcaoEstado, intervalo, codigoInicial, aoVoltar, avisoSair, Jogo }) {
  const sala = useSala(jogo, funcaoEstado, intervalo)
  // Só importa para quem abriu um convite já estando em outra sala
  const [convite, setConvite] = useState(sala.naSala ? codigoInicial : '')
  const [saindo, setSaindo] = useState(false)
  useTelaAcesa()
  if (!sala.naSala) return <EntrarSala {...{ titulo, sala, codigoInicial, aoVoltar }} />
  const e = sala.estado
  if (!e) {
    return (
      <main className="tela">
        <Topo titulo={titulo} aoVoltar={aoVoltar} />
        <Centro>
          <p className="text-6xl">⏳</p>
          <p className="text-2xl font-black">{sala.semRede ? 'Sem internet. Tentando de novo…' : 'Entrando na sala…'}</p>
        </Centro>
      </main>
    )
  }
  if (convite && convite !== e.codigo) {
    return (
      <main className="tela justify-center text-center">
        <h1 className="text-3xl font-black">Você ainda está na sala {e.codigo}</h1>
        <p className="text-xl font-bold">O convite é para a sala {convite}.</p>
        <button className="botao botao-sol" disabled={sala.ocupado} onClick={() => { setConvite(''); sala.sair() }}>Ir para a {convite}</button>
        <button className="botao" onClick={() => setConvite('')}>Ficar na {e.codigo}</button>
      </main>
    )
  }
  return (
    <main className="tela">
      <div className="flex min-h-[3rem] items-center justify-between text-xl font-black">
        <span>Sala {e.codigo}</span>
        <button className="min-h-[3rem] px-3 underline" onClick={() => setSaindo(true)}>Sair</button>
      </div>
      {saindo && (
        <div className="flex flex-col gap-2 rounded-xl border-4 border-black p-3">
          <p className="text-xl font-black">Sair da sala?{avisoSair ? ` ${avisoSair(e)}` : ''}</p>
          <button className="botao botao-preto" onClick={() => setSaindo(false)}>Não, ficar</button>
          <button className="botao" onClick={() => { setSaindo(false); sala.sair() }}>Sim, sair</button>
        </div>
      )}
      {sala.semRede && <p role="status" className="rounded-xl bg-black p-3 text-center text-lg font-black text-white">📡 Sem internet. Tentando de novo…</p>}
      {sala.erro && <p role="alert" className="rounded-xl border-4 border-black p-3 text-lg font-black">⚠️ {sala.erro}</p>}
      <Jogo sala={sala} />
    </main>
  )
}

export const Centro = ({ children }) => <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">{children}</div>
export const Aguarde = ({ children }) => <p className="text-center text-lg font-bold">{children}</p>

export const CodigoDaSala = ({ codigo }) => (
  <div className="rounded-xl border-4 border-black bg-sol p-3 text-center">
    <p className="text-xl font-black">Código da sala</p>
    <p className="text-6xl font-black tracking-widest">{codigo}</p>
  </div>
)

export function Convidar({ jogo, nomeJogo, codigo }) {
  const [copiado, setCopiado] = useState(false)
  async function convidar() {
    const url = `${window.location.origin}${import.meta.env.BASE_URL}${jogo}/?sala=${codigo}`
    try {
      if (navigator.share) await navigator.share({ title: nomeJogo, text: `Entre na sala ${codigo} do jogo ${nomeJogo}:`, url })
      else {
        await navigator.clipboard.writeText(url)
        setCopiado(true)
      }
    } catch { /* desistiu de compartilhar */ }
  }
  return <button className="botao" onClick={convidar}>{copiado ? '✅ Link copiado' : '📨 Convidar pelo link'}</button>
}

// Mostra os pontos se o jogo tiver; quem comanda pode tirar alguém
export function ListaJogadores({ sala }) {
  const e = sala.estado
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-2xl font-black">Na sala ({e.jogadores.length})</h2>
      <ul className="flex flex-col gap-2">
        {[...e.jogadores].sort((a, b) => (b.pontos || 0) - (a.pontos || 0)).map((j) => (
          <li key={j.id} className="flex min-h-[3.5rem] items-center gap-2 rounded-xl border-4 border-black pl-3 text-xl font-black">
            <span className="text-3xl">{j.emoji}</span>
            <span className="min-w-0 flex-1 truncate">{j.nome}{j.id === e.eu ? ' (você)' : ''}{j.id === e.anfitriao ? ' 👑' : ''}</span>
            {!j.online && <span className="text-base">😴 tela apagada</span>}
            {j.pontos != null && <span className="pr-3 text-2xl">{j.pontos}</span>}
            {e.anfitriao === e.eu && j.id !== e.eu && <button className="min-h-[3rem] w-12 shrink-0" aria-label={`Tirar ${j.nome} da sala`} disabled={sala.ocupado} onClick={() => sala.remover(j.id)}>✕</button>}
          </li>
        ))}
      </ul>
    </section>
  )
}
