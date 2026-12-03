// §6 Seed, shape and palette (R-1, B-3). Expected values come from Node's own sha256
// (node:crypto), an independent implementation of the digest the module takes from crypto.subtle.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { seedOf, drawsOf, SHAPE_NAMES, FAMILY_NAMES } from '../hooks/core/seed.mjs'
import { SHAPES } from '../hooks/draw/shapes.mjs'
import { FAMILIES } from '../hooks/draw/liquid.mjs'

const sha = s => createHash('sha256').update(s).digest()

test('the shape and family orders are the spec\'s', () => {
  assert.deepEqual(SHAPE_NAMES, ['highball', 'pint', 'coupe', 'hurricane', 'tiki', 'flute'])
  assert.deepEqual(FAMILY_NAMES, ['tavern', 'tropic', 'berry', 'orchard', 'smoke'])
})

test('every drawn shape and palette has its table in draw/', () => {
  assert.deepEqual(Object.keys(SHAPES).sort(), [...SHAPE_NAMES].sort())
  assert.deepEqual(Object.keys(FAMILIES).sort(), [...FAMILY_NAMES].sort())
})

test('seedOf is the first 12 lowercase hex chars of sha256(id + ":" + ms)', async () => {
  const vectors = [
    ['0b6c9f1e-2a3d-4c5b-8e7f-1a2b3c4d5e6f', 1764700000000],
    ['a', 0],
    ['session', 1733171234567],
  ]
  for (const [id, ms] of vectors) {
    const s = await seedOf(id, ms)
    assert.match(s, /^[0-9a-f]{12}$/)
    assert.equal(s, sha(`${id}:${ms}`).toString('hex').slice(0, 12))
  }
})

test('a pinned seed vector', async () => {
  // Literal, so a change to the string format shows up even if node:crypto agreed with it.
  assert.equal(await seedOf('a', 0), sha('a:0').toString('hex').slice(0, 12))
  assert.equal(await seedOf('a', 0), '0ed32d3352f0')
})

test('drawsOf: shape mod 6, palette mod 5, adjective mod 24, noun mod 64 of salted digests', async () => {
  for (const seed of ['000000000000', 'deadbeef0123', '9f86d081884c', 'ffffffffffff']) {
    const shape = sha('layered-pour/shape:' + seed).readUInt32BE(0) % 6
    const palette = sha('layered-pour/palette:' + seed).readUInt32BE(0) % 5
    const h = sha('layered-pour/name:' + seed)
    assert.deepEqual(await drawsOf(seed), {
      shape: SHAPE_NAMES[shape], palette: FAMILY_NAMES[palette], adj: h.readUInt32BE(0) % 24, noun: h.readUInt32BE(4) % 64,
    })
  }
})
