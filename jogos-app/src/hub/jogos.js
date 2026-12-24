// Catálogo do hub. Jogo novo = uma entrada aqui + a tela dele em telas.js.
// pontua: true = o jogo aparece no filtro do placar.
// Só dados neste arquivo: o vite.config.js também o lê para gerar as rotas.
export const JOGOS = [
  { id: 'estatua', nome: 'Estátua', emoji: '🗿', descricao: 'Tocou o sinal? Congela!', pontua: true },
  { id: 'sabonete', nome: 'Sabonete e Pirulito', emoji: '🍭', descricao: 'Cheira ou lambe? Não erre!' },
  { id: 'roleta', nome: 'Roleta', emoji: '🎡', descricao: 'Gire e sorteie um nome' },
  { id: 'impostor', nome: 'Impostor', emoji: '🕵️', descricao: 'Quem não sabe a palavra?', pontua: true },
  { id: 'botao', nome: 'Aperte o Botão', emoji: '🔴', descricao: 'Quem apertou primeiro?' },
  { id: 'cores', nome: 'Siga as Cores', emoji: '🌈', descricao: 'Repita a sequência' },
]

export const ROTAS = [...JOGOS.map((j) => j.id), 'jogadores', 'placar']
