import { useSyncExternalStore } from 'react'

const BASE = import.meta.env.BASE_URL
const ouvintes = new Set()
const avisar = () => ouvintes.forEach((f) => f())
window.addEventListener('popstate', avisar)

export function irPara(rota) {
  window.history.pushState(null, '', BASE + (rota ? `${rota}/` : ''))
  window.scrollTo(0, 0)
  avisar()
}

export function useRota() {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => window.location.pathname.slice(BASE.length).split('/')[0]
  )
}

export function Link({ para, children, ...props }) {
  return (
    <a
      href={BASE + (para ? `${para}/` : '')}
      onClick={(e) => {
        e.preventDefault()
        irPara(para)
      }}
      {...props}
    >
      {children}
    </a>
  )
}
