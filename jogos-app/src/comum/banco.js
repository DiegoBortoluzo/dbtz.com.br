// Banco dos jogos em rede: projeto Supabase "CaminhoDoBem", esquema "jogos" (ver banco/*.sql).
// Chave pública por natureza; a proteção está nas funções do banco.
const URL_BANCO = 'https://aubqxahftyelvjpagrcu.supabase.co/rest/v1/rpc/'
const CHAVE = 'sb_publishable_ahBY9Mtz1NY99Wkq906ggQ_P1DZf4TY'

// Erro com semRede = true quando não chegou resposta (tentar de novo resolve)
export async function rpc(funcao, args) {
  const corte = new AbortController()
  const t = setTimeout(() => corte.abort(), 10000)
  let r, corpo
  try {
    r = await fetch(URL_BANCO + funcao, {
      method: 'POST',
      headers: { apikey: CHAVE, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: corte.signal,
    })
    const texto = await r.text()
    corpo = texto ? JSON.parse(texto) : null
  } catch {
    throw Object.assign(new Error('Sem internet. Tente de novo.'), { semRede: true })
  } finally {
    clearTimeout(t)
  }
  // P0001 = mensagem escrita por nós no banco, já em português
  if (!r.ok) throw new Error(corpo && corpo.code === 'P0001' ? corpo.message : `Algo deu errado (${r.status}). Tente de novo.`)
  return corpo
}
