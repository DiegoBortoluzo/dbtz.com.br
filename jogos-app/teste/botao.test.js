import assert from 'node:assert/strict'
import test from 'node:test'
import { classificar, formatarAtraso } from '../src/botao/classificar.js'
import { criarRelogio } from '../src/comum/relogio.js'

test('ordem: posição, empate e atraso em relação ao primeiro', () => {
  const o = classificar([{ id: 'a', em: 1000 }, { id: 'b', em: 1120 }, { id: 'c', em: 1120 }, { id: 'd', em: 2500 }])
  assert.deepEqual(o.map((x) => x.posicao), [1, 2, 2, 4])
  assert.equal(formatarAtraso(o[1].atraso), '+0,12 s')
  assert.deepEqual(classificar([]), [])
})

test('relógio: usa a resposta mais rápida e ignora as lentas', () => {
  let local = 0
  const r = criarRelogio(() => local)
  // Relógio do celular 5000 ms atrasado; primeira resposta lenta e torta (900 ms só na volta)
  r.medir(0, 1000, 5100)
  r.medir(2000, 2040, 7020)
  r.medir(3000, 4000, 8100)
  local = 10000
  assert.equal(r.agora(), 15000)
})
