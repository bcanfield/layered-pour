// §7 Archetype. Golden: the prototype classifier's own output (classify.mjs --tsv, default
// thresholds) over its 231 layer sequences (B-5), ids replaced by indexes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { classify, ARCHETYPES } from '../hooks/core/classify.mjs'

const golden = readFileSync(new URL('./fixtures/archetype-golden.jsonl', import.meta.url), 'utf8')
  .trim().split('\n').map(l => JSON.parse(l))

test('the nine stored strings, in rule order', () => {
  assert.deepEqual(ARCHETYPES, ['neat', 'splash', 'shooter', 'murky', 'long pour', 'sunrise', 'pousse-café', 'highball', 'black & tan'])
})

test('matches the prototype over all 231 fixture glasses', () => {
  assert.equal(golden.length, 231)
  const wrong = golden.filter(g => classify(g.layers) !== g.archetype).map(g => `${g.i}: ${classify(g.layers)} != ${g.archetype}`)
  assert.deepEqual(wrong, [])
  // every archetype appears in the fixture, so the golden exercises every rule
  assert.deepEqual(new Set(golden.map(g => g.archetype)), new Set(ARCHETYPES))
})

test('reads v1 layers with tallies attached', () => {
  assert.equal(classify([['read', 2, [2, 0, 0, 0], 1]]), 'splash')
})

test('first match wins: worked examples', () => {
  // 1 talk row of 2: talk is 50% -> neat, though also only 2 rows tall (splash)
  assert.equal(classify([['talk', 0], ['read', 1]]), 'neat')
  // 3 + 3 rows: 6 tall -> shooter, though half is failure (murky)
  assert.equal(classify([['edit', 64], ['fail', 64]]), 'shooter')
  // 21 x 3 = 63 rows, all edit -> long pour (no fail, no talk)
  assert.equal(classify(Array.from({ length: 21 }, () => ['edit', 64])), 'long pour')
  // read at the bottom, run on top -> sunrise
  assert.equal(classify([['read', 64], ['read', 64], ['run', 64], ['run', 64]]), 'sunrise')
  // edit then read (drift negative), two principal kinds -> black & tan
  assert.equal(classify([['edit', 64], ['read', 64], ['edit', 64]]), 'black & tan')
  // one kind only -> highball
  assert.equal(classify([['edit', 64], ['edit', 64], ['edit', 64]]), 'highball')
  // three kinds at 1/3 each -> pousse-café
  assert.equal(classify([['edit', 64], ['run', 64], ['read', 64]]), 'pousse-café')
})
