import { JOGOS } from './jogos.js'
import { Link } from '../comum/rotas.jsx'
import { useOffline } from '../comum/offline.js'

const instalado =
  window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches

const AVISO = {
  pronto: '✅ Pronto para jogar sem internet',
  baixando: '⏳ Baixando… fique com internet',
  falhou: '⚠️ Ainda não funciona sem internet. Conecte e abra de novo.',
}

export default function Hub() {
  const offline = useOffline()
  return (
    <main className="tela">
      <h1 className="titulo">Jogos</h1>
      <nav className="flex flex-col gap-4">
        {JOGOS.map((j) => (
          <Link key={j.id} para={j.id} className="botao botao-sol justify-start gap-4 py-6 text-left">
            <span className="text-6xl">{j.emoji}</span>
            <span>
              <span className="block text-3xl">{j.nome}</span>
              <span className="block text-lg font-bold">{j.descricao}</span>
            </span>
          </Link>
        ))}
        <Link para="placar" className="botao">🏆 Placar geral</Link>
        <Link para="jogadores" className="botao">🧒 Jogadores</Link>
      </nav>
      <p role="status" className="rounded-xl border-4 border-black p-3 text-center text-lg font-bold">
        {AVISO[offline]}
      </p>
      {!instalado && (
        <details className="rounded-xl border-4 border-black p-3 text-lg">
          <summary className="font-black">📲 Instalar no celular</summary>
          <p className="mt-2"><b>iPhone:</b> no Safari, toque em Compartilhar e em “Adicionar à Tela de Início”.</p>
          <p className="mt-2"><b>Android:</b> no Chrome, menu ⋮ e “Instalar app” ou “Adicionar à tela inicial”.</p>
          <p className="mt-2">
            Depois abra pelo ícone uma vez <b>com internet</b> e espere o ✅. Jogue sempre pelo ícone: no
            iPhone, o placar do ícone é separado do placar do Safari.
          </p>
        </details>
      )}
    </main>
  )
}
