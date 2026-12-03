// §9.6 foam cap and pour stream, §14.1 states, §14.3 step 2 (foam steps), R-8, through Picture.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { picture } from '../hooks/draw/picture.mjs'

const READ2 = [['read', 4, [4, 0, 0, 0]]] // 2 px at glance: py 0–1, surface at py 2 (row 8 of the highball)
const hb = (phase, extra = {}) => picture({ layers: READ2, shape: 'highball', palette: 'tavern', size: 'glance', phase, ...extra }).grid
const interior = (grid, r) => grid[r].slice(2, 6)
const open = (counts, typed = false) => ({ opened: 0, typed, counts, spawns: 0, compacted: 0, fixedStreaks: 0 })

// Foam #F1DFB8 = (241,223,184); column 0 +40% white -> (247,236,212); last column −12% -> (212,196,162);
// the bubbly row −5% -> (229,212,175), in columns where col mod 3 ≠ 2.
const FOAM = [[247, 236, 212], [241, 223, 184], [241, 223, 184], [212, 196, 162]]
const BUBBLY = [[229, 212, 175], [229, 212, 175], null, [229, 212, 175]]

test('finishing steps: 0 no foam, 1 raises 1 px, 2 raises 2 px, 3 completes the bubbly row', () => {
  const at = n => hb('finishing', { foamStep: n })
  assert.ok(interior(at(0), 8).every(c => c.ch === ' '))
  assert.deepEqual(interior(at(1), 8).map(c => [c.ch, c.fg.rgb]), FOAM.map(f => ['▄', f]))
  assert.ok(interior(at(1), 7).every(c => c.ch === ' '))
  assert.deepEqual(interior(at(2), 8).map(c => [c.ch, c.fg.rgb, c.bg.rgb]), FOAM.map(f => ['▀', f, f]))
  assert.ok(interior(at(2), 7).every(c => c.ch === ' '))
  assert.deepEqual(interior(at(3), 7).map(c => (c.ch === ' ' ? null : c.fg.rgb)), BUBBLY)
  assert.deepEqual(interior(at(3), 7).map(c => c.ch), ['▄', '▄', ' ', '▄'])
  assert.deepEqual(at(3), hb('finished'))
})

test('foam descriptors say foam, with the edge columns and the bubbly row marked for the tiers', () => {
  const g = hb('finished')
  assert.deepEqual(interior(g, 8)[0].fg, { rgb: FOAM[0], role: 'foam', edge: 'first' })
  assert.deepEqual(interior(g, 8)[1].fg, { rgb: FOAM[1], role: 'foam' })
  assert.deepEqual(interior(g, 8)[3].fg, { rgb: FOAM[3], role: 'foam', edge: 'last' })
  assert.deepEqual(interior(g, 7)[0].fg, { rgb: BUBBLY[0], role: 'foam', bubbly: true })
})

test('foam room is reserved while live: a full glass pours to 3 px under the rim and the finish moves no liquid', () => {
  const long = Array.from({ length: 40 }, (_, i) => [['read', 'edit', 'run'][i % 3], 9, [3, 3, 3, 0]])
  const g = picture({ layers: long, shape: 'highball', palette: 'tavern', size: 'glance', phase: 'pouring' }).grid
  const f = picture({ layers: long, shape: 'highball', palette: 'tavern', size: 'glance', phase: 'finished' }).grid
  // 20 px, 17 of liquid: py 0–16 fill rows 9..2 and the bottom px of row 1; py 17–19 stay free
  assert.ok(interior(g, 0).every(c => c.ch === ' '))
  assert.ok(interior(g, 1).every(c => c.ch === '▄' && c.fg.role === 'liquid'))
  assert.ok(interior(f, 1).every(c => c.ch === '▀' && c.fg.role === 'foam' && c.bg.role === 'liquid'))
  for (let r = 2; r < 10; r++) assert.deepEqual(interior(f, r), interior(g, r), `row ${r}`)
  // row 0: py 18 solid foam under py 19 bubbly, which skips column 2
  assert.deepEqual(interior(f, 0).map(c => c.ch), ['▀', '▀', '▄', '▀'])
  assert.equal(interior(f, 0)[2].fg.role, 'foam')
})

test('the stream: ┃ at column hw − 1 in every empty cell from rim to surface, dominant kind lightened 10%', () => {
  // open stretch 3 run events: run #3F8FE0 = (63,143,224) +10% white -> (82,154,227); highball glance hw 2 -> col 3
  const g = hb('pouring', { open: open([0, 0, 3, 0]) })
  for (let r = 0; r <= 8; r++) {
    assert.deepEqual(g[r][3], { ch: '┃', fg: { rgb: [82, 154, 227], role: 'stream', kind: 'run', family: 'tavern' } }, `row ${r}`)
    assert.deepEqual([2, 4, 5].map(c => g[r][c].ch), [' ', ' ', ' '])
  }
  assert.equal(g[9][3].ch, '▀')
  // weighted vote: 1 fail outweighs 2 reads (fail ×3)
  assert.equal(hb('pouring', { open: open([2, 0, 0, 1]) })[0][3].fg.kind, 'fail')
})

test('no stream without an event in the open stretch (R-8), while empty, finishing or finished', () => {
  const none = g => g.every(row => row.every(c => c.ch !== '┃'))
  assert.ok(none(hb('pouring')))
  assert.ok(none(hb('pouring', { open: open([0, 0, 0, 0], true) })))
  assert.ok(none(hb('empty', { open: open([1, 0, 0, 0]) })))
  assert.ok(none(hb('finishing', { open: open([1, 0, 0, 0]), foamStep: 0 })))
  assert.ok(none(hb('finished', { open: open([1, 0, 0, 0]) })))
})

test('the empty phase draws the outline only, whatever layers it is given', () => {
  const e = hb('empty')
  assert.ok(e.slice(0, 10).every(row => row.slice(2, 6).every(c => c.ch === ' ')))
})

test('the stream follows the profile: column hw − 1 of each row (pint glance, 3 then 2)', () => {
  const g = picture({ layers: [], open: open([1, 0, 0, 0]), shape: 'pint', palette: 'tavern', size: 'glance', phase: 'pouring' }).grid
  // pint glance rows 0–2 hw 3 (interior cols 1–6, hw − 1 = 2 -> col 3); rows 3–9 hw 2 (cols 2–5 -> col 3)
  for (let r = 0; r < 10; r++) assert.equal(g[r][3].ch, '┃', `row ${r}`)
})
