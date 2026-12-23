import assert from 'node:assert/strict'
import { beforeEach, mock, test } from 'node:test'
import { criarNarrador, sortearFrase } from '../src/sabonete/narrador.js'

beforeEach(() => {
  mock.timers.reset()
  mock.timers.enable({ apis: ['setTimeout'] })
})

// Sorteio reproduzível, para o teste não depender da sorte
function semente(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

test('sorteio: equilibrado, troca de vez em quando, sem sequência longa', () => {
  const rng = semente(7)
  const h = []
  for (let i = 0; i < 20000; i++) h.push(sortearFrase(h.slice(-3), rng))
  const parte = (f) => h.filter((x) => x === f).length / h.length
  assert.notEqual(h[0], 'troca')
  assert.ok(parte('troca') > 0.08 && parte('troca') < 0.13, String(parte('troca')))
  assert.ok(Math.abs(parte('sabonete') - parte('pirulito')) < 0.03)
  h.forEach((f, i) => {
    if (f === 'troca') assert.notEqual(h[i + 1], 'troca')
    if (i >= 3) assert.ok(!h.slice(i - 3, i + 1).every((x) => x === f))
  })
})

test('fala sem parar, aceita mudar a velocidade no meio e só para quando mandam', () => {
  let total = 0
  let pausa = 1000
  const n = criarNarrador({ falar: () => 500, pausa: () => pausa, aoFalar: () => total++ })
  n.iniciar()
  for (let i = 0; i < 5000; i++) mock.timers.tick(1500)
  assert.equal(total, 5001)
  pausa = 100
  mock.timers.tick(1500)
  mock.timers.tick(600)
  assert.equal(total, 5003)
  n.parar()
  mock.timers.tick(1e6)
  assert.equal(total, 5003)
})
