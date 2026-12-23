import assert from 'node:assert/strict'
import { beforeEach, mock, test } from 'node:test'
import { MODOS } from '../src/estatua/modos/index.js'
import { criarPartida } from '../src/estatua/engine/partida.js'
import { perdedoresDoToque, sortearEspera } from '../src/estatua/engine/regras.js'

const modo = (id) => MODOS.find((m) => m.id === id)
let relogio, sons, gravados
const avancar = (ms) => { relogio += ms; mock.timers.tick(ms) }

function nova(id, ids = ['a', 'b'], extra = {}) {
  const p = criarPartida({
    modo: modo(id), ids, rng: () => 0, agora: () => relogio,
    emitir: (s) => sons.push(s),
    registrar: (pontos) => { const r = { pontos }; gravados.push(r); return r },
    desfazer: (r) => { gravados = gravados.filter((g) => g !== r) },
    ...extra,
  })
  p.iniciar()
  return p
}

beforeEach(() => {
  mock.timers.reset()
  mock.timers.enable({ apis: ['setTimeout'] })
  relogio = 0; sons = []; gravados = []
})

test('todos os modos vão do início ao fim', () => {
  for (const m of MODOS) {
    const p = nova(m.id)
    for (let r = 1; r <= m.rodadas; r++) {
      assert.equal(p.estado().fase, 'aguardando')
      assert.equal(p.estado().rodada, r)
      avancar(sortearEspera(m, r, () => 0))
      assert.equal(p.estado().fase, 'sinal', m.id)
      if (m.resultado === 'toque') avancar(m.janela)
      else p.fechar()
      assert.equal(p.estado().fase, 'resultado')
      p.proxima()
    }
    assert.equal(p.estado().fase, 'fim')
  }
  assert.equal(gravados.length, MODOS.reduce((s, m) => s + m.rodadas, 0))
})

test('clássico: quem se mexeu não pontua, e corrigir desfaz o registro', () => {
  const p = nova('classico')
  avancar(5000)
  assert.deepEqual(sons, ['congela'])
  p.marcar('a')
  p.fechar()
  assert.deepEqual(p.estado().pontos, { a: 0, b: 1 })
  p.corrigir()
  assert.equal(gravados.length, 0)
  p.marcar('a'); p.marcar('b')
  p.fechar()
  assert.deepEqual(p.estado().totais, { a: 1, b: 0 })
  assert.equal(gravados.length, 1)
})

test('padrão: quem é marcado é quem pontua, e as batidas tocam em sequência', () => {
  const p = nova('padrao')
  avancar(2000)
  avancar(5000)
  assert.deepEqual(sons, ['curto', 'curto'])
  assert.equal(p.estado().passo, null)
  p.marcar('b'); p.fechar()
  assert.deepEqual(p.estado().pontos, { a: 0, b: 1 })
})

test('reverso: tempo medido a partir do sinal, o mais lento perde', () => {
  const p = nova('reverso')
  avancar(4000)
  avancar(300); p.tocar('b')
  avancar(200); p.tocar('a')
  assert.deepEqual(p.estado().toques, { b: 300, a: 500 })
  assert.deepEqual(p.estado().pontos, { b: 1, a: 0 })
})

test('reverso: tocar antes queima; não tocar perde; sozinho basta ser rápido', () => {
  const p = nova('reverso')
  p.tocar('a')
  avancar(4000); avancar(100); p.tocar('a'); p.tocar('b')
  assert.deepEqual(p.estado().pontos, { a: 0, b: 1 })
  assert.deepEqual(perdedoresDoToque(['a', 'b'], { a: 900 }, 4000), ['b'])
  assert.deepEqual(perdedoresDoToque(['a'], { a: 900 }, 4000), [])
})

test('progressivo: o intervalo só diminui e respeita o piso', () => {
  const m = modo('progressivo')
  const esperas = Array.from({ length: m.rodadas }, (_, i) => sortearEspera(m, i + 1, () => 0.5))
  esperas.slice(1).forEach((e, i) => assert.ok(e <= esperas[i]))
  assert.ok(esperas[0] > 3 * esperas[m.rodadas - 1])
  assert.equal(sortearEspera(m, 50), m.piso)
})

test('pausar cancela o sinal e a mesma rodada recomeça', () => {
  const p = nova('classico')
  p.pausar()
  avancar(60000)
  assert.deepEqual(sons, [])
  assert.equal(p.estado().fase, 'pausado')
  p.iniciar(); avancar(5000)
  assert.equal(p.estado().fase, 'sinal')
  assert.equal(p.estado().rodada, 1)
})

test('falha ao salvar é avisada sem travar o jogo', () => {
  const p = nova('classico', ['a'], { registrar: () => null })
  avancar(5000); p.fechar()
  assert.equal(p.estado().falhaAoSalvar, true)
  p.proxima()
  assert.equal(p.estado().rodada, 2)
})
