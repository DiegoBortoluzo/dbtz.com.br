import assert from 'node:assert/strict'
import { beforeEach, mock, test } from 'node:test'
import { desfazerRodada, diaLocal, diasComPlacar, registrarRodada, somarPlacar, zerarPlacar } from '../src/comum/placar.js'

// Object.keys() precisa listar as chaves, como no localStorage do navegador
beforeEach(() => {
  const metodos = {
    getItem(k) { return k in this ? this[k] : null },
    setItem(k, v) { this[k] = String(v) },
    removeItem(k) { delete this[k] },
  }
  Object.defineProperty(globalThis, 'localStorage', { value: Object.create(metodos), configurable: true, writable: true })
  mock.timers.reset()
})

const noDia = (d) => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: d }) }

test('soma dias diferentes, filtra por dia e por jogo', () => {
  noDia(new Date(2026, 11, 26, 10))
  registrarRodada({ jogo: 'estatua', modo: 'classico', pontos: { a: 1, b: 0 } })
  noDia(new Date(2026, 11, 27, 10))
  registrarRodada({ jogo: 'estatua', modo: 'duelo', pontos: { a: 1, b: 1 } })
  registrarRodada({ jogo: 'outro', modo: 'x', pontos: { b: 5 } })
  assert.deepEqual(diasComPlacar(), ['2026-12-27', '2026-12-26'])
  assert.deepEqual(somarPlacar(), { a: 2, b: 6 })
  assert.deepEqual(somarPlacar({ jogo: 'estatua' }), { a: 2, b: 1 })
  assert.deepEqual(somarPlacar({ dia: '2026-12-26' }), { a: 1, b: 0 })
})

test('às 23h30 locais o dia ainda é o mesmo', () => {
  assert.equal(diaLocal(new Date(2026, 11, 26, 23, 30)), '2026-12-26')
})

test('desfazer retira só a rodada certa; zerar não toca em outras chaves', () => {
  const r = registrarRodada({ jogo: 'estatua', modo: 'classico', pontos: { a: 1 } })
  registrarRodada({ jogo: 'estatua', modo: 'classico', pontos: { a: 1 } })
  desfazerRodada(r)
  assert.deepEqual(somarPlacar(), { a: 1 })
  localStorage.setItem('jogos_jogadores', '[]')
  zerarPlacar()
  assert.deepEqual(Object.keys(localStorage), ['jogos_jogadores'])
})
