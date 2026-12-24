import { useCallback, useEffect, useRef, useState } from 'react'
import { gravar, ler } from './armazenamento.js'
import { rpc } from './banco.js'
import { criarRelogio } from './relogio.js'

// Sala em rede para qualquer jogo: guarda o token do celular (recarregar a página não tira da sala)
// e busca o estado a cada "intervalo" ms. "funcaoEstado" é a função do banco que devolve a visão deste jogador.
export function useSala(jogo, funcaoEstado, intervalo = 1500) {
  const chave = `jogos_sala_${jogo}`
  const [token, setToken] = useState(() => ler(chave, [])[0] || null)
  const [estado, setEstado] = useState(null)
  const [semRede, setSemRede] = useState(false)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  // Respostas podem chegar fora de ordem: só vale a do pedido mais novo
  const pedido = useRef(0)
  const aplicado = useRef(0)

  const [relogio] = useState(criarRelogio)

  const guardar = useCallback((t) => {
    gravar(chave, t ? [t] : [])
    aplicado.current = ++pedido.current
    setEstado(null)
    setToken(t)
  }, [chave])

  const receber = useCallback((numero, novo) => {
    if (numero < aplicado.current) return
    aplicado.current = numero
    setSemRede(false)
    if (novo.fora) {
      guardar(null)
      setErro('Você não está mais nessa sala.')
    } else setEstado(novo)
  }, [guardar])

  // Chama uma função que devolve o estado novo; se ele trouxer "agora", acerta o relógio
  const enviar = useCallback(async (funcao, args) => {
    const numero = ++pedido.current
    const ida = relogio.hora()
    const novo = await rpc(funcao, { p_token: token, ...args })
    if (novo.agora) relogio.medir(ida, relogio.hora(), novo.agora)
    receber(numero, novo)
  }, [token, receber, relogio])

  useEffect(() => {
    if (!token) return
    let ativo = true
    let timer = null
    async function buscar() {
      clearTimeout(timer)
      const numero = ++pedido.current
      const ida = relogio.hora()
      try {
        const novo = await rpc(funcaoEstado, { p_token: token })
        if (novo.agora) relogio.medir(ida, relogio.hora(), novo.agora)
        if (ativo) receber(numero, novo)
      } catch {
        if (ativo) setSemRede(true)
      }
      clearTimeout(timer)
      if (ativo && !document.hidden) timer = setTimeout(buscar, intervalo)
    }
    const aoVoltar = () => !document.hidden && buscar()
    buscar()
    document.addEventListener('visibilitychange', aoVoltar)
    return () => {
      ativo = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', aoVoltar)
    }
  }, [token, funcaoEstado, receber, intervalo, relogio])

  // Um pedido por vez; erro vira mensagem na tela
  async function tentar(f) {
    if (ocupado) return
    setOcupado(true)
    setErro('')
    try {
      await f()
    } catch (e) {
      setErro(e.message)
    }
    setOcupado(false)
  }

  return {
    naSala: !!token, estado, semRede, erro, ocupado,
    criar: (nome, emoji) => tentar(async () => {
      guardar((await rpc('jogos_sala_criar', { p_jogo: jogo, p_nome: nome, p_emoji: emoji })).token)
    }),
    entrar: (codigo, nome, emoji) => tentar(async () => {
      guardar((await rpc('jogos_sala_entrar', { p_jogo: jogo, p_codigo: codigo, p_nome: nome, p_emoji: emoji })).token)
    }),
    sair: () => tentar(async () => {
      await rpc('jogos_sala_sair', { p_token: token })
      guardar(null)
    }),
    remover: (id) => tentar(() => rpc('jogos_sala_remover', { p_token: token, p_participante: id })),
    // Ação do jogo cuja função já devolve o estado novo
    agir: (funcao, args) => tentar(() => enviar(funcao, args)),
    // Igual, mas sem fila nem mensagem: quem chama trata o erro
    enviar,
    // Hora do servidor, em ms
    agora: relogio.agora,
  }
}
