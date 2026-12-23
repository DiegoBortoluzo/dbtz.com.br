import { useState } from 'react'
import { adicionarJogador } from './jogadores.js'
import { Link } from './rotas.jsx'

export function Topo({ titulo, para = '', aoVoltar }) {
  const classe = 'botao min-h-[3.5rem] w-16 shrink-0 px-0 text-3xl'
  return (
    <header className="flex items-center gap-3">
      {aoVoltar ? (
        <button className={classe} onClick={aoVoltar} aria-label="Voltar">←</button>
      ) : (
        <Link para={para} className={classe} aria-label="Voltar">←</Link>
      )}
      <h1 className="titulo min-w-0">{titulo}</h1>
    </header>
  )
}

export function NovoJogador({ aoAdicionar }) {
  const [nome, setNome] = useState('')
  const [erro, setErro] = useState(false)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!nome.trim()) return
        const jogador = adicionarJogador(nome)
        setErro(!jogador)
        if (!jogador) return
        setNome('')
        aoAdicionar(jogador)
      }}
    >
      <div className="flex gap-2">
        <input
          className="min-h-[3.5rem] w-full min-w-0 rounded-xl border-4 border-black px-3 text-xl font-bold"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={12}
          placeholder="Nome"
          aria-label="Nome do jogador"
          autoComplete="off"
          autoCorrect="off"
        />
        <button className="botao botao-sol min-h-[3.5rem] w-16 shrink-0 px-0 text-3xl" aria-label="Adicionar jogador">+</button>
      </div>
      {erro && <p role="alert" className="mt-2 font-bold">⚠️ Não consegui salvar neste celular. Saia da aba anônima ou libere espaço.</p>}
    </form>
  )
}

// Lista ordenada por pontos; empate divide a mesma posição
export function Ranking({ jogadores, pontos }) {
  const linhas = [...jogadores].sort((a, b) => (pontos[b.id] || 0) - (pontos[a.id] || 0))
  const valores = linhas.map((j) => pontos[j.id] || 0)
  return (
    <ol className="flex flex-col gap-2">
      {linhas.map((j, i) => {
        const posicao = valores.indexOf(valores[i])
        const lider = posicao === 0 && valores[i] > 0
        return (
          <li key={j.id} className={`flex items-center gap-3 rounded-xl border-4 border-black px-3 py-2 text-2xl font-black ${lider ? 'bg-sol' : 'bg-white'}`}>
            <span className="w-9 text-center">{lider ? '🏆' : `${posicao + 1}º`}</span>
            <span className="text-3xl">{j.emoji}</span>
            <span className="min-w-0 flex-1 truncate">{j.nome}</span>
            <span className="text-3xl">{valores[i]}</span>
          </li>
        )
      })}
    </ol>
  )
}

export function AvisoTela() {
  return <p className="text-center text-lg font-bold">⚠️ Este celular pode apagar a tela. Aumente o tempo de bloqueio nos ajustes.</p>
}
