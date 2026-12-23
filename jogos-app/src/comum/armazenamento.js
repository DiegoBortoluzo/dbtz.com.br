// localStorage com proteção: dado corrompido ou armazenamento cheio não pode derrubar o jogo.
export function ler(chave, padrao) {
  try {
    const v = JSON.parse(localStorage.getItem(chave))
    return Array.isArray(v) ? v : padrao
  } catch {
    return padrao
  }
}

export function gravar(chave, valor) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor))
    return true
  } catch {
    return false
  }
}
