import { useSyncExternalStore } from 'react'

let estado = 'baixando'
const ouvintes = new Set()
function mudar(novo) {
  estado = novo
  ouvintes.forEach((f) => f())
}

export function iniciarOffline() {
  // Pede ao navegador para não descartar o placar quando faltar espaço
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {})
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return mudar('falhou')
  // "ready" só resolve com um worker ativo, ou seja, com todos os arquivos já em cache
  navigator.serviceWorker.ready.then(() => mudar('pronto'))
  navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`)
    .then((reg) => {
      const sw = reg.installing
      if (sw) sw.addEventListener('statechange', () => sw.state === 'redundant' && !reg.active && mudar('falhou'))
    })
    .catch(() => estado !== 'pronto' && mudar('falhou'))
}

export function useOffline() {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => estado
  )
}
