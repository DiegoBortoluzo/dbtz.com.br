import { gravar, ler } from './armazenamento.js'

const CHAVE = 'jogos_jogadores'
export const EMOJIS = ['🦁', '🐸', '🐼', '🦊', '🐵', '🐯', '🐰', '🐷', '🐔', '🐢', '🦄', '🐙', '🐝', '🦖', '🐬', '🦋']

export const todosJogadores = () => ler(CHAVE, [])
export const jogadoresAtivos = () => todosJogadores().filter((j) => j.ativo)

export function adicionarJogador(nomeDigitado) {
  const nome = nomeDigitado.trim().slice(0, 12)
  if (!nome) return null
  const todos = todosJogadores()
  // Nome já conhecido volta com os pontos que tinha
  let jogador = todos.find((j) => j.nome.toLowerCase() === nome.toLowerCase())
  if (jogador) {
    jogador.ativo = true
  } else {
    const usados = todos.filter((j) => j.ativo).map((j) => j.emoji)
    const emoji = EMOJIS.find((e) => !usados.includes(e)) || EMOJIS[todos.length % EMOJIS.length]
    jogador = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nome, emoji, ativo: true }
    todos.push(jogador)
  }
  return gravar(CHAVE, todos) ? jogador : null
}

function alterar(id, mudanca) {
  gravar(CHAVE, todosJogadores().map((j) => (j.id === id ? { ...j, ...mudanca } : j)))
}

// Só esconde: o placar continua mostrando quem já pontuou
export const removerJogador = (id) => alterar(id, { ativo: false })

export function trocarEmoji(id) {
  const atual = todosJogadores().find((j) => j.id === id)
  alterar(id, { emoji: EMOJIS[(EMOJIS.indexOf(atual.emoji) + 1) % EMOJIS.length] })
}
