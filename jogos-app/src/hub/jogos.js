// Catálogo do hub. Jogo novo = uma entrada aqui + a tela dele em telas.js.
// Só dados neste arquivo: o vite.config.js também o lê para gerar as rotas.
export const JOGOS = [
  { id: 'estatua', nome: 'Estátua', emoji: '🗿', descricao: 'Tocou o sinal? Congela!' },
]

export const ROTAS = [...JOGOS.map((j) => j.id), 'jogadores', 'placar']
