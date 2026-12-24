// Teste contra o banco de verdade. Uso: node teste/banco-botao.mjs
import assert from 'node:assert/strict'
import { rpc } from '../src/comum/banco.js'

const T = []
const ms = (n) => new Promise((r) => setTimeout(r, n))
const estado = (t) => rpc('jogos_botao_estado', { p_token: t })
const apertar = (i, numero, em) => rpc('jogos_botao_apertar', { p_token: T[i], p_numero: numero, p_em: em })
try {
  const a = await rpc('jogos_sala_criar', { p_jogo: 'botao', p_nome: 'J1', p_emoji: '🦁' })
  T.push(a.token)
  await assert.rejects(rpc('jogos_sala_entrar', { p_jogo: 'impostor', p_codigo: a.codigo, p_nome: 'X', p_emoji: '🐸' }), /Não achei/)
  for (let i = 2; i <= 10; i++) T.push((await rpc('jogos_sala_entrar', { p_jogo: 'botao', p_codigo: a.codigo, p_nome: `J${i}`, p_emoji: '🐸' })).token)
  const ids = (await estado(T[0])).jogadores.map((j) => j.id)
  await assert.rejects(rpc('jogos_botao_comecar', { p_token: T[1], p_numero: 0 }), /comanda/)
  let e = await rpc('jogos_botao_comecar', { p_token: T[0], p_numero: 0 })
  assert.equal((await rpc('jogos_botao_comecar', { p_token: T[0], p_numero: 0 })).rodada.numero, 1) // toque repetido
  const abre = e.rodada.abre_em
  assert.equal((await apertar(3, 1, abre)).rodada.toques.length, 0) // antes de abrir não vale
  await ms(abre - e.agora + 600)
  // Chegam todos juntos ao servidor; a ordem é a da hora do toque: J10 primeiro, J1 último
  await Promise.all(T.map((_, i) => apertar(i, 1, abre + 500 - i * 30)))
  e = await estado(T[0])
  assert.deepEqual(e.rodada.toques.map((t) => t.id), [...ids].reverse())
  await apertar(0, 1, abre) // segundo toque não melhora a posição
  assert.equal((await estado(T[0])).rodada.toques[9].id, ids[0])
  e = await rpc('jogos_botao_comecar', { p_token: T[0], p_numero: 1 })
  assert.ok(e.rodada.numero === 2 && e.rodada.toques.length === 0)
  await ms(e.rodada.abre_em - e.agora + 100)
  assert.equal((await apertar(1, 1, abre)).rodada.toques.length, 0) // toque atrasado da rodada anterior
  const f = await apertar(2, 2, e.rodada.abre_em + 9e6) // hora no futuro vira a do servidor
  assert.ok(f.rodada.toques[0].em <= f.agora)
  await rpc('jogos_sala_sair', { p_token: T[2] })
  assert.equal((await estado(T[0])).rodada.toques.length, 0)
  console.log('ok  ordem de 10 celulares, toque antes da hora, repetido, atrasado e saída')
} catch (x) {
  process.exitCode = 1
  console.log(`FALHA  ${x.stack}`)
} finally {
  await Promise.all(T.map((t) => rpc('jogos_sala_sair', { p_token: t })))
}
