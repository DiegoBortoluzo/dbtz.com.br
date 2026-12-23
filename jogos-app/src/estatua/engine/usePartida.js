import { useEffect, useState, useSyncExternalStore } from 'react'
import { desfazerRodada, registrarRodada } from '../../comum/placar.js'
import { criarPartida } from './partida.js'
import { emitir } from '../../comum/sinal.js'

export function usePartida(modo, jogadores) {
  const [partida] = useState(() =>
    criarPartida({
      modo,
      ids: jogadores.map((j) => j.id),
      emitir,
      registrar: (pontos) => registrarRodada({ jogo: 'estatua', modo: modo.id, pontos }),
      desfazer: desfazerRodada,
    })
  )
  const estado = useSyncExternalStore(partida.assinar, partida.estado)
  useEffect(() => {
    partida.iniciar()
    const aoEsconder = () => document.hidden && partida.pausar()
    document.addEventListener('visibilitychange', aoEsconder)
    return () => {
      document.removeEventListener('visibilitychange', aoEsconder)
      partida.encerrar()
    }
  }, [partida])
  return [estado, partida]
}
