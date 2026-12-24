import assert from 'node:assert/strict'
import test from 'node:test'
import { crescer, QUANTAS, tempos } from '../src/cores/sequencia.js'

test('a sequência cresce um por vez, mantém o começo e usa as 4 cores', () => {
  let s = []
  for (let i = 0; i < 200; i++) {
    const n = crescer(s)
    assert.deepEqual(n.slice(0, -1), s)
    s = n
  }
  assert.deepEqual([...new Set(s)].sort(), [0, 1, 2, 3])
  assert.equal(crescer([], () => 0.9999)[0], QUANTAS - 1)
})

test('acelera sem passar de 3 piscadas por segundo', () => {
  for (let n = 2; n < 60; n++) {
    const a = tempos(n - 1), b = tempos(n)
    assert.ok(b.aceso <= a.aceso && b.aceso + b.apagado >= 334)
  }
  assert.ok(tempos(10).aceso < tempos(1).aceso)
})
