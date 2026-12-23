// Teste de ponta a ponta contra o banco de verdade (cria salas de teste e sai delas no fim).
// Uso: node teste/banco-impostor.mjs   (fora do "npm test", porque precisa de internet)
import assert from 'node:assert/strict'
import { rpc } from '../src/comum/banco.js'

const J = 'impostor'
const estado = (t) => rpc('jogos_impostor_estado', { p_token: t })
const recusa = (p, trecho) => assert.rejects(p, (e) => e.message.includes(trecho) || assert.fail(`veio: ${e.message}`))

async function sala(nomes) {
  const a = await rpc('jogos_sala_criar', { p_jogo: J, p_nome: nomes[0], p_emoji: '🦁' })
  const tokens = [a.token]
  for (const n of nomes.slice(1)) tokens.push((await rpc('jogos_sala_entrar', { p_jogo: J, p_codigo: a.codigo, p_nome: n, p_emoji: '🐸' })).token)
  return { codigo: a.codigo, tokens }
}
const fechar = (s) => Promise.all(s.tokens.map((t) => rpc('jogos_sala_sair', { p_token: t })))
// Abre a rodada e descobre quem é quem olhando a visão de cada celular
async function rodada(s, tema = null) {
  await rpc('jogos_impostor_comecar', { p_token: s.tokens[0], p_tema: tema })
  const v = await Promise.all(s.tokens.map(estado))
  const imp = v.findIndex((x) => x.rodada.sou_impostor)
  return { v, imp, ids: v.map((x) => x.eu), palavra: v[(imp + 1) % v.length].rodada.palavra }
}
const votar = (s, i, id) => rpc('jogos_impostor_votar', { p_token: s.tokens[i], p_em: id })
const avancar = (s, fase, i = 0) => rpc('jogos_impostor_avancar', { p_token: s.tokens[i], p_fase: fase })

async function segredo() {
  const s = await sala(['Ana', 'Beto', 'Caio', 'Duda'])
  try {
    await recusa(rpc('jogos_sala_entrar', { p_jogo: J, p_codigo: s.codigo, p_nome: 'ANA', p_emoji: '🐸' }), 'esse nome')
    await recusa(rpc('jogos_impostor_comecar', { p_token: s.tokens[1] }), 'comanda')
    const { v, imp, ids, palavra } = await rodada(s, 'bichos')
    assert.equal(v.filter((x) => x.rodada.sou_impostor).length, 1)
    // O celular do impostor não recebe a palavra; nenhum celular recebe quem é o impostor
    assert.ok(palavra && !JSON.stringify(v[imp]).includes(palavra))
    v.forEach((x) => assert.ok(!('impostor' in x.rodada)))
    // Quem chega no meio assiste sem ver a palavra
    const novo = await rpc('jogos_sala_entrar', { p_jogo: J, p_codigo: s.codigo, p_nome: 'Eva', p_emoji: '🐸' })
    const e = await estado(novo.token)
    assert.ok(!e.rodada.dentro && !JSON.stringify(e).includes(palavra))
    await rpc('jogos_sala_sair', { p_token: novo.token })
    await avancar(s, 'dicas')
    assert.equal((await avancar(s, 'dicas')).rodada.fase, 'votar') // toque repetido não pula fase
    await recusa(votar(s, 0, ids[0]), 'outra pessoa')
    const outro = (imp + 1) % 4
    const r = await Promise.all(s.tokens.map((_, i) => votar(s, i, i === imp ? ids[outro] : ids[imp])))
    assert.ok(r.some((x) => x.rodada.fase === 'chance')) // votos simultâneos: apura uma vez só
    const c = await Promise.all(s.tokens.map(estado))
    assert.equal(c[imp].rodada.opcoes.length, 6)
    assert.ok(c[imp].rodada.opcoes.includes(palavra) && c[outro].rodada.opcoes === null && c[imp].rodada.palavra === null)
    await rpc('jogos_impostor_adivinhar', { p_token: s.tokens[outro], p_palavra: palavra }) // só o impostor adivinha
    assert.equal((await estado(s.tokens[0])).rodada.fase, 'chance')
    await recusa(rpc('jogos_impostor_adivinhar', { p_token: s.tokens[imp], p_palavra: ' ' }), 'Escreva')
    const f = await rpc('jogos_impostor_adivinhar', { p_token: s.tokens[imp], p_palavra: 'errada' })
    assert.ok(f.rodada.grupo_venceu && f.rodada.palavra === palavra && f.rodada.impostor === ids[imp])
    assert.deepEqual(f.jogadores.map((j) => j.pontos), ids.map((_, i) => (i === imp ? 0 : 1)))
  } finally { await fechar(s) }
  return 'segredo, votos simultâneos e vitória do grupo'
}

async function impostorVence() {
  const s = await sala(['Ana', 'Beto', 'Caio'])
  try {
    let a = await rodada(s)
    await avancar(s, 'dicas')
    for (let i = 0; i < 3; i++) await votar(s, i, i === a.imp ? a.ids[(i + 1) % 3] : a.ids[a.imp])
    const f = await rpc('jogos_impostor_adivinhar', { p_token: s.tokens[a.imp], p_palavra: ` ${a.palavra.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')} ` })
    assert.ok(!f.rodada.grupo_venceu && f.rodada.adivinhou && f.rodada.palpite)
    assert.equal(f.jogadores[a.imp].pontos, 2)
    // Empate: cada um vota em um diferente
    a = await rodada(s)
    await avancar(s, 'dicas')
    for (let i = 0; i < 3; i++) await votar(s, i, a.ids[(i + 1) % 3])
    const e = await estado(s.tokens[0])
    assert.ok(e.rodada.fase === 'fim' && e.rodada.acusado === null && !e.rodada.grupo_venceu)
    // Ninguém votou e o anfitrião encerra
    a = await rodada(s)
    await avancar(s, 'dicas')
    const z = await avancar(s, 'votar')
    assert.ok(z.rodada.fase === 'fim' && z.rodada.acusado === null)
  } finally { await fechar(s) }
  return 'impostor adivinha, empate e votação sem votos'
}

async function saidas() {
  const s = await sala(['Ana', 'Beto', 'Caio', 'Duda', 'Enzo'])
  try {
    const { imp, ids } = await rodada(s)
    await avancar(s, 'dicas')
    // Falta só um votar e ele sai: a votação fecha sozinha
    const sai = ids.findIndex((_, i) => i !== imp && i !== 0)
    for (let i = 0; i < 5; i++) if (i !== sai) await votar(s, i, i === imp ? ids[sai] : ids[imp])
    await rpc('jogos_sala_sair', { p_token: s.tokens[sai] })
    // Quem votou no que saiu precisa votar de novo; aqui foi o impostor
    assert.equal((await estado(s.tokens[imp])).rodada.meu_voto, null)
    const alvo = ids.findIndex((_, i) => i !== imp && i !== sai)
    assert.equal((await votar(s, imp, ids[alvo])).rodada.fase, 'chance')
    // O impostor sai: rodada cancelada
    await rpc('jogos_sala_sair', { p_token: s.tokens[imp] })
    const resto = s.tokens.filter((_, i) => i !== imp && i !== sai)
    const e = await estado(resto[0])
    assert.equal(e.rodada.fase, 'cancelada')
    assert.equal(e.anfitriao, e.eu) // o mais antigo que ficou comanda
    await rpc('jogos_sala_remover', { p_token: resto[0], p_participante: e.jogadores[1].id })
    assert.deepEqual(await estado(resto[1]), { fora: true })
    await recusa(rpc('jogos_impostor_comecar', { p_token: resto[0] }), '3 pessoas')
  } finally { await fechar(s) }
  return 'saídas no meio, cancelamento, troca de anfitrião e remoção'
}

for (const r of await Promise.allSettled([segredo(), impostorVence(), saidas()])) {
  if (r.status === 'rejected') process.exitCode = 1
  console.log(r.status === 'fulfilled' ? `ok  ${r.value}` : `FALHA  ${r.reason.stack}`)
}
