// Sorteia e fala sem parar, até mandarem parar. Sem React nem áudio aqui.
const CHANCE_TROCA = 0.12
const MAX_SEGUIDAS = 3
// Trocar as mãos demora mais que cheirar ou lamber, em qualquer velocidade
const EXTRA_TROCA = 1000

export function sortearFrase(historico, rng = Math.random) {
  const ultima = historico[historico.length - 1]
  // "Troca de mão" é surpresa: nunca abre o jogo nem vem duas vezes seguidas
  if (ultima && ultima !== 'troca' && rng() < CHANCE_TROCA) return 'troca'
  const sorteada = rng() < 0.5 ? 'sabonete' : 'pirulito'
  // Repetir faz parte da pegadinha, mas não mais que 3 vezes seguidas
  const fim = historico.slice(-MAX_SEGUIDAS)
  if (fim.length === MAX_SEGUIDAS && fim.every((f) => f === sorteada)) {
    return sorteada === 'sabonete' ? 'pirulito' : 'sabonete'
  }
  return sorteada
}

// falar(frase) toca e devolve a duração em ms; pausa() devolve o silêncio até a próxima.
// Os dois são consultados a cada frase, então a velocidade pode mudar no meio do jogo.
export function criarNarrador({ falar, pausa, aoFalar, rng = Math.random }) {
  let timer = null
  let historico = []
  let vez = 0
  function proxima() {
    const frase = sortearFrase(historico, rng)
    historico = [...historico, frase].slice(-MAX_SEGUIDAS)
    aoFalar({ frase, vez: ++vez })
    timer = setTimeout(proxima, falar(frase) + pausa() + (frase === 'troca' ? EXTRA_TROCA : 0))
  }
  return {
    iniciar() {
      clearTimeout(timer)
      proxima()
    },
    parar: () => clearTimeout(timer),
  }
}
