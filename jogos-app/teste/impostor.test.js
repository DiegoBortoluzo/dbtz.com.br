import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TEMAS } from '../src/impostor/palavras.js'
import { novaRodada, pontuarImpostor } from '../src/impostor/rodada.js'

const ids = ['a', 'b', 'c']

test('palavras: sem vazias e sem repetidas entre os temas', () => {
  const todas = TEMAS.flatMap((t) => t.palavras)
  assert.ok(todas.every((p) => p.length > 1))
  assert.equal(new Set(todas.map((p) => p.toLowerCase())).size, todas.length)
})

test('não repete palavra até esgotar o tema, e depois recomeça sem mexer nos outros', () => {
  const [tema, outro] = TEMAS
  let usadas = [outro.palavras[0]]
  const saiu = []
  for (let i = 0; i < tema.palavras.length; i++) {
    const r = novaRodada({ ids, temas: [tema], usadas })
    saiu.push(r.palavra)
    usadas = r.usadas
  }
  assert.equal(new Set(saiu).size, tema.palavras.length)
  const r = novaRodada({ ids, temas: [tema], usadas })
  assert.ok(tema.palavras.includes(r.palavra))
  assert.deepEqual(r.usadas, [outro.palavras[0], r.palavra])
})

test('todos podem ser impostor, com chance parecida', () => {
  const conta = { a: 0, b: 0, c: 0 }
  for (let i = 0; i < 9000; i++) conta[novaRodada({ ids, temas: TEMAS, usadas: [] }).impostor]++
  for (const id of ids) assert.ok(conta[id] > 2600 && conta[id] < 3400, JSON.stringify(conta))
})

test('pontos: grupo acerta, impostor escapa, impostor adivinha, empate', () => {
  const p = (acusado, adivinhou) => pontuarImpostor({ ids, impostor: 'b', acusado, adivinhou }).pontos
  assert.deepEqual(p('b', false), { a: 1, b: 0, c: 1 })
  assert.deepEqual(p('a', false), { a: 0, b: 2, c: 0 })
  assert.deepEqual(p('b', true), { a: 0, b: 2, c: 0 })
  assert.deepEqual(p('empate', false), { a: 0, b: 2, c: 0 })
})
