import { useEffect, useState } from 'react'
import { ler } from '../comum/armazenamento.js'
import { Topo } from '../comum/componentes.jsx'
import EmRede from './EmRede.jsx'
import UmCelular from './UmCelular.jsx'

// Link de convite: /jogos/impostor/?sala=12345
const codigoDoLink = () => (new URLSearchParams(window.location.search).get('sala') || '').replace(/\D/g, '').slice(0, 5)

export default function Impostor() {
  const [codigo] = useState(codigoDoLink)
  // Quem já está em uma sala volta direto para ela ao reabrir o jogo
  const [modo, setModo] = useState(() => (codigo || ler('jogos_sala_impostor', [])[0] ? 'rede' : ''))
  // O convite vale uma vez: recarregar depois não pode puxar de volta para ele
  useEffect(() => window.history.replaceState(null, '', window.location.pathname), [])
  if (modo === 'rede') return <EmRede codigoInicial={codigo} aoVoltar={() => setModo('')} />
  if (modo === 'um') return <UmCelular aoVoltar={() => setModo('')} />
  return (
    <main className="tela">
      <Topo titulo="🕵️ Impostor" />
      <ol className="list-decimal space-y-1 pl-6 text-xl font-bold">
        <li>Todos recebem a mesma palavra, menos o impostor.</li>
        <li>Cada um dá uma dica curta, sem entregar a palavra.</li>
        <li>O grupo vota em quem está fingindo.</li>
      </ol>
      <button className="botao botao-sol flex-col gap-0 py-4" onClick={() => setModo('rede')}>
        <span className="text-2xl">📱📱 Cada um no seu celular</span>
        <span className="text-lg font-bold">Precisa de internet</span>
      </button>
      <button className="botao flex-col gap-0 py-4" onClick={() => setModo('um')}>
        <span className="text-2xl">📱 Um celular só</span>
        <span className="text-lg font-bold">Passa de mão em mão, sem internet</span>
      </button>
      <p className="text-lg"><b>Pontos:</b> se o grupo acertar, 1 para cada um. Se o impostor escapar ou adivinhar a palavra, 2 para ele.</p>
    </main>
  )
}
