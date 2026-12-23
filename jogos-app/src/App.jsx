import Hub from './hub/Hub.jsx'
import { TELAS } from './hub/telas.js'
import Jogadores from './comum/Jogadores.jsx'
import Placar from './comum/Placar.jsx'
import { useRota } from './comum/rotas.jsx'

export default function App() {
  const rota = useRota()
  const Tela = { ...TELAS, jogadores: Jogadores, placar: Placar }[rota] || Hub
  return <Tela />
}
