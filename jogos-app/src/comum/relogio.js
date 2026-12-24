// Acerta o relógio do celular pelo do servidor. A resposta mais rápida dá a melhor medida:
// o erro é no máximo metade do tempo de ida e volta.
export function criarRelogio(hora = () => Date.now()) {
  let amostras = []
  let diferenca = 0
  return {
    hora,
    // ida e volta = hora local antes e depois do pedido; servidor = hora que veio na resposta
    medir(ida, volta, servidor) {
      amostras = [...amostras, { demora: volta - ida, dif: servidor - (ida + volta) / 2 }].slice(-20)
      diferenca = amostras.reduce((a, b) => (b.demora < a.demora ? b : a)).dif
    },
    agora: () => hora() + diferenca,
  }
}
