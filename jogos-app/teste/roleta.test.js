import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MAX_NOMES, juntarNomes, sortear } from '../src/roleta/sorteio.js'

// Fatia que está sob o ponteiro (topo) depois de girar
const noPonteiro = (angulo, total) => Math.floor((((-angulo % 360) + 360) % 360) / (360 / total))

test('a roda para sempre no nome sorteado e gira para a frente', () => {
  for (let total = 2; total <= MAX_NOMES; total++) {
    let angulo = 0
    for (let i = 0; i < 300; i++) {
      const s = sortear(total, angulo)
      assert.equal(noPonteiro(s.angulo, total), s.indice)
      assert.ok(s.angulo - angulo >= 5 * 360)
      angulo = s.angulo
    }
  }
})

test('chance igual para todos', () => {
  const conta = [0, 0, 0, 0, 0]
  for (let i = 0; i < 5000; i++) conta[sortear(5, 0, () => ((i * 7919) % 5000) / 5000).indice]++
  assert.deepEqual(conta, [1000, 1000, 1000, 1000, 1000])
})

test('nomes: vários de uma vez, sem vazio, sem repetido, com limite', () => {
  assert.deepEqual(juntarNomes(['Ana'], ' beto, ana,, Caio '), ['Ana', 'beto', 'Caio'])
  assert.equal(juntarNomes([], Array.from({ length: 50 }, (_, i) => `n${i}`).join(',')).length, MAX_NOMES)
})
