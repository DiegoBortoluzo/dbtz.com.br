import { useState } from 'react'
import { gravar, ler } from './armazenamento.js'
import { Topo } from './componentes.jsx'
import { EMOJIS } from './jogadores.js'
import { prepararSom } from './som.js'

const CHAVE = 'jogos_eu'
const campo = 'min-h-[3.5rem] w-full min-w-0 rounded-xl border-4 border-black px-3 text-2xl font-bold'

// Nome + bicho, e depois criar a sala ou entrar com o código. "codigoInicial" vem do link do convite.
export default function EntrarSala({ titulo, sala, codigoInicial, aoVoltar }) {
  const [nome, setNome] = useState(() => ler(CHAVE, [])[0] || '')
  const [emoji, setEmoji] = useState(() => ler(CHAVE, [])[1] || EMOJIS[Math.floor(Math.random() * EMOJIS.length)])
  const [codigo, setCodigo] = useState(codigoInicial)
  const pronto = nome.trim() && !sala.ocupado

  function ir(acao) {
    prepararSom()
    gravar(CHAVE, [nome.trim(), emoji])
    acao()
  }
  return (
    <main className="tela">
      <Topo titulo={titulo} aoVoltar={aoVoltar} />
      <section className="flex flex-col gap-2">
        <h2 className="text-2xl font-black">Quem é você?</h2>
        <div className="flex gap-2">
          <button className="botao min-h-[3.5rem] w-16 shrink-0 px-0 text-3xl" aria-label="Trocar o bicho" onClick={() => setEmoji(EMOJIS[(EMOJIS.indexOf(emoji) + 1) % EMOJIS.length])}>{emoji}</button>
          <input className={campo} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={12} placeholder="Seu nome" aria-label="Seu nome" autoComplete="off" autoCorrect="off" />
        </div>
        <p className="text-lg">Toque no bicho para trocar.</p>
      </section>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (pronto && codigo.length === 5) ir(() => sala.entrar(codigo, nome, emoji))
        }}
      >
        <h2 className="text-2xl font-black">Entrar em uma sala</h2>
        <input className={`${campo} text-center text-4xl tracking-widest`} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 5))} inputMode="numeric" placeholder="Código" aria-label="Código da sala" autoComplete="off" />
        <button className="botao botao-sol text-3xl" disabled={!pronto || codigo.length !== 5}>Entrar</button>
      </form>
      {sala.erro && <p role="alert" className="rounded-xl border-4 border-black p-3 text-xl font-black">⚠️ {sala.erro}</p>}
      <section className="flex flex-col gap-2">
        <h2 className="text-2xl font-black">Ou comece uma nova</h2>
        <button className="botao" disabled={!pronto} onClick={() => ir(() => sala.criar(nome, emoji))}>➕ Criar sala</button>
      </section>
    </main>
  )
}
