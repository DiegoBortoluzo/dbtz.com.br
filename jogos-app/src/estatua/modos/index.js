// Cada modo é só configuração; quem joga é engine/partida.js.
//   intervalo   [mín, máx] em ms até o sinal
//   fator/piso  encurta o intervalo a cada rodada, até o piso em ms
//   sinal       som do disparo: 'congela' | 'ja' | 'padrao'
//   resultado   'perdedores' (marca quem errou) | 'acertos' (marca quem acertou) | 'toque' (mede o tempo)
//   janela      ms para tocar na tela (só resultado 'toque')
//   tamanhos    batidas do padrão em cada rodada (só sinal 'padrao')
const CLASSICO = {
  id: 'classico',
  nome: 'Clássico',
  emoji: '🗿',
  resumo: 'Dance até o sinal. Tocou, congelou! Quem se mexer perde a rodada.',
  intervalo: [5000, 15000],
  rodadas: 5,
  minJogadores: 1,
  sinal: 'congela',
  resultado: 'perdedores',
  espera: { emoji: '🕺', titulo: 'DANCE!' },
  disparo: { emoji: '🗿', titulo: 'CONGELA!' },
  pergunta: 'Me mexi ou peguei alguém: toque no nome',
}

export const MODOS = [
  CLASSICO,
  {
    ...CLASSICO,
    id: 'reverso',
    nome: 'Reverso',
    emoji: '⚡',
    resumo: 'Todos em volta do celular. Tocou o sinal, toque no seu bicho! O último perde. Tocar antes também perde.',
    intervalo: [4000, 12000],
    sinal: 'ja',
    resultado: 'toque',
    janela: 4000,
    espera: { emoji: '✋', titulo: 'ESPERE…' },
    disparo: { emoji: '⚡', titulo: 'TOQUE JÁ!' },
    pergunta: null,
  },
  {
    ...CLASSICO,
    id: 'padrao',
    nome: 'Caçada por Padrão',
    emoji: '👏',
    resumo: 'Escute o padrão e repita batendo palma. Bom para os pequenos.',
    intervalo: [2000, 3500],
    sinal: 'padrao',
    tamanhos: [2, 2, 3, 3, 3],
    resultado: 'acertos',
    espera: { emoji: '👂', titulo: 'ESCUTE…' },
    disparo: { emoji: '👏', titulo: 'REPITA!' },
    pergunta: 'Quem acertou? Toque no nome',
  },
  {
    ...CLASSICO,
    id: 'progressivo',
    nome: 'Progressivo',
    emoji: '🚀',
    resumo: 'Igual ao Clássico, mas o sinal vem cada vez mais rápido.',
    intervalo: [9000, 14000],
    fator: 0.75,
    piso: 2000,
    rodadas: 8,
  },
  {
    ...CLASSICO,
    id: 'duelo',
    nome: 'Duelo 1x1',
    emoji: '🤺',
    resumo: 'Só dois jogadores, frente a frente. Quem se mexer perde a rodada.',
    intervalo: [4000, 12000],
    minJogadores: 2,
    maxJogadores: 2,
  },
]
