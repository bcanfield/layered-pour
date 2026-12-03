// §10 compression ladder, §4.4 units and thin, §11 "Where" (spans per rung, for marks).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { compress } from '../hooks/draw/compress.mjs'

// §9.2 capacities (2 × rows − 3) per shape, §9.7 band capacity 2 × (Wb − 2) − 3 at Wb 40 and at the narrowest
// labelled band, Wb 20.
const GLANCE = { highball: 17, pint: 17, coupe: 9, hurricane: 11, tiki: 17, flute: 15 }
const FULL = { highball: 31, pint: 29, coupe: 21, hurricane: 23, tiki: 29, flute: 29 }
const SIZES = [
  ...Object.entries(GLANCE).map(([shape, cap]) => ({ at: `glance ${shape}`, cap, ppu: 1 })),
  ...Object.entries(FULL).map(([shape, cap]) => ({ at: `full ${shape}`, cap, ppu: 2 })),
  { at: 'band 40', cap: 73, ppu: 2 }, { at: 'band 20', cap: 33, ppu: 2 },
]
const SESSIONS = (await readFile(new URL('./fixtures/card-sessions.jsonl', import.meta.url), 'utf8'))
  .split('\n').filter(Boolean).map(l => JSON.parse(l))
const level = bands => bands.reduce((a, b) => a + b.h, 0)

const L = (kind, n) => [kind, n, [0, 0, 0, 0]]
const B = (kind, thin, y0, h) => ({ kind, thin, y0, h })

test('native: a glass that fits at the size\'s px per unit draws every layer at that size', () => {
  // read n=4 is rows 2 (4 px at 2 px/unit), edit n=1 is thin (1 px), talk is 1 px, run n=16 is rows 3 (6 px)
  const out = compress([L('read', 4), L('edit', 1), L('talk', 0), L('run', 16)], 31, 2)
  assert.equal(out.rung, 'native')
  assert.deepEqual(out.bands, [B('read', false, 0, 4), B('edit', true, 4, 1), B('talk', false, 5, 1), B('run', false, 6, 6)])
  assert.deepEqual(out.spans, [[0, 4], [4, 5], [5, 6], [6, 12]])
})

test('an empty glass is native and draws nothing', () => {
  assert.deepEqual(compress([], 17, 1), { rung: 'native', bands: [], spans: [] })
})

test('scale to fill: too tall at 2 px/unit but fits at 1, every layer kept and the capacity filled exactly', () => {
  // units at 2 px/unit: read 4, thin edit 1, run 6 = 11 > 8; at 1 px/unit 2 + 1 + 3 = 6 <= 8.
  // Spare 8 - 3 = 5 px shared by (units - 1): 3·5/8 = 1.875, 0, 5·5/8 = 3.125 -> 2, 1, 4; the 1 px left goes to the
  // largest remainder (read's .875).
  const out = compress([L('read', 4), L('edit', 1), L('run', 16)], 8, 2)
  assert.equal(out.rung, 'scale')
  assert.deepEqual(out.bands, [B('read', false, 0, 3), B('edit', true, 3, 1), B('run', false, 4, 4)])
  assert.deepEqual(out.spans, [[0, 3], [3, 4], [4, 8]])
})

test('scale to fill keeps thin and talk at 1 px; a remainder tie goes to the older layer', () => {
  // units at 2 px/unit 1 + 6 + 1 + 6 = 14 > 9, at 1 px/unit 8 <= 9. Spare 5 over 10: fail 2.5, edit 2.5 -> 3, 3;
  // the 1 px left goes to the tie's lower index (fail).
  const out = compress([L('talk', 0), L('fail', 64), L('read', 2), L('edit', 64)], 9, 2)
  assert.equal(out.rung, 'scale')
  assert.deepEqual(out.bands, [B('talk', false, 0, 1), B('fail', false, 1, 4), B('read', true, 5, 1), B('edit', false, 6, 3)])
})

test('resample: too tall even at 1 px/unit, each px takes the kind holding most of its slice', () => {
  // raw units: read 3, thin fail 1, edit 2, talk 1, run 3 = 10 into 5 px, 2 units a px:
  // px0 read | px1 read 1 + fail 1, tie to fail | px2 edit | px3 talk 1 + run 1, tie to run | px4 run.
  // px3 and px4 merge into one band. Spans: [floor(a·5/10), max(that + 1, floor(b·5/10))).
  const out = compress([L('read', 16), L('fail', 1), L('edit', 4), L('talk', 0), L('run', 16)], 5, 2)
  assert.equal(out.rung, 'resample')
  assert.deepEqual(out.bands, [B('read', false, 0, 1), B('fail', false, 1, 1), B('edit', false, 2, 1), B('run', false, 3, 2)])
  assert.deepEqual(out.spans, [[0, 1], [1, 2], [2, 3], [3, 4], [3, 5]])
})

test('resample ties go fail > edit > run > read > talk', () => {
  const pair = (a, b) => compress([L(a, 1), L(b, 1), L(a, 1), L(b, 1)], 2, 1).bands[0].kind
  assert.equal(pair('read', 'fail'), 'fail')
  assert.equal(pair('run', 'edit'), 'edit')
  assert.equal(pair('read', 'run'), 'run')
  assert.equal(pair('talk', 'read'), 'read')
})

test('a resampled px is thin only if its slice held thin layers (talk does not count against it)', () => {
  assert.deepEqual(compress(Array(6).fill(L('read', 1)), 3, 1).bands, [B('read', true, 0, 3)])
  assert.deepEqual(compress([L('read', 1), L('talk', 0), L('read', 2), L('talk', 0)], 2, 1).bands, [B('read', true, 0, 2)])
  // a thick read in the slice makes the px thick, so it no longer merges with the thin px below it
  assert.deepEqual(compress([L('read', 1), L('read', 1), L('read', 1), L('read', 4)], 2, 1).bands,
    [B('read', true, 0, 1), B('read', false, 1, 1)])
})

test('failure guarantee: a glass with a fail layer never resamples to no fail px', () => {
  // read 3 + 3 + 3 + thin fail 1 = 10 units into 2 px: px1 is read 4 to fail 1, but holds all the failure.
  const out = compress([L('read', 64), L('read', 64), L('read', 64), L('fail', 1)], 2, 2)
  assert.deepEqual(out.bands, [B('read', false, 0, 1), B('fail', false, 1, 1)])
})

test('live: replaying each fixture one seal at a time, the level never falls and never exceeds capacity', () => {
  for (const { at, cap, ppu } of SIZES) {
    for (const { i, layers } of SESSIONS) {
      let prev = 0
      for (let n = 1; n <= layers.length; n++) {
        const { bands } = compress(layers.slice(0, n), cap, ppu)
        const lv = level(bands)
        assert.ok(lv >= prev, `session ${i} at ${at}: level fell from ${prev} to ${lv} at seal ${n}`)
        assert.ok(lv <= cap, `session ${i} at ${at}: level ${lv} over capacity ${cap}`)
        prev = lv
      }
    }
  }
})

test('over every fixture and size: bands stack without gaps, spans sit inside the capacity, failure survives', () => {
  for (const { at, cap, ppu } of SIZES) {
    for (const { i, layers } of SESSIONS) {
      const { rung, bands, spans } = compress(layers, cap, ppu)
      let y = 0
      for (const b of bands) { assert.equal(b.y0, y, `session ${i} at ${at}: gap`); assert.ok(b.h >= 1); y += b.h }
      if (rung !== 'native') assert.equal(y, cap, `session ${i} at ${at}: ${rung} must fill the capacity`)
      assert.equal(spans.length, layers.length)
      for (const [a, b] of spans) assert.ok(a >= 0 && a < b && b <= cap, `session ${i} at ${at}: span [${a}, ${b})`)
      if (layers.some(l => l[0] === 'fail')) assert.ok(bands.some(b => b.kind === 'fail'), `session ${i} at ${at}: failure lost`)
    }
  }
})

test('golden: matches the prototype ladder and spans over the 231 fixture sessions at every capacity', async () => {
  // test/fixtures/compress-golden.jsonl was produced by the prototypes' own compress.mjs and marks.mjs (B-5, B-31).
  const golden = (await readFile(new URL('./fixtures/compress-golden.jsonl', import.meta.url), 'utf8'))
    .split('\n').filter(Boolean).map(l => JSON.parse(l))
  assert.equal(golden.length, SESSIONS.length)
  let checked = 0
  for (const { i, ...want } of golden) {
    const { layers } = SESSIONS[i]
    for (const [key, line] of Object.entries(want)) {
      const [cap, ppu] = key.split('@').map(Number)
      const { rung, bands, spans } = compress(layers, cap, ppu)
      const got = [rung, bands.map(b => `${b.kind},${b.thin ? 1 : 0},${b.h}`).join(' '), spans.map(s => s.join(',')).join(' ')].join('|')
      assert.equal(got, line, `session ${i} at ${cap} px, ${ppu} px/unit`)
      checked++
    }
  }
  assert.equal(checked, 231 * 10)
})
