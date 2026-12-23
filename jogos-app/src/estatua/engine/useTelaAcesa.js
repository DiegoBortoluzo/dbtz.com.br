import { useEffect, useState } from 'react'

// Tela apagada = sem sinal. Devolve false quando o aparelho não deixa segurar a tela acesa.
export function useTelaAcesa() {
  const [acesa, setAcesa] = useState(true)
  useEffect(() => {
    let trava = null
    let ativo = true
    const pedir = async () => {
      if (document.hidden) return
      try {
        const nova = await navigator.wakeLock.request('screen')
        if (!ativo) return nova.release()
        trava = nova
        setAcesa(true)
      } catch {
        if (ativo) setAcesa(false)
      }
    }
    pedir()
    document.addEventListener('visibilitychange', pedir)
    return () => {
      ativo = false
      document.removeEventListener('visibilitychange', pedir)
      if (trava) trava.release().catch(() => {})
    }
  }, [])
  return acesa
}
