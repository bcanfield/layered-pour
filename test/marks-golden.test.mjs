// Marks through Picture against the prototype's own draw() and drawBand() (B-5), cell by cell: glyph, fg and bg,
// over every fixture session with a mark, at glance and full (native, scale-to-fill and resample rungs), finished
// and pouring, and on the band. Golden: test/fixtures/marks-golden.jsonl, from the build repo's
// evidence/08/make-golden.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { picture } from '../hooks/draw/picture.mjs'
import { compress } from '../hooks/draw/compress.mjs'
import { outline, SIZES, FOAM_ROOM } from '../hooks/draw/shapes.mjs'

const GOLDEN = (await readFile(new URL('./fixtures/marks-golden.jsonl', import.meta.url), 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l))
const LAYERS = new Map((await readFile(new URL('./fixtures/card-sessions.jsonl', import.meta.url), 'utf8'))
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).map(s => [s.i, s.layers]))
const hex = c => c.rgb.map(v => v.toString(16).padStart(2, '0')).join('')
const enc = grid => grid.map(row => row.map(c => c.ch + (c.fg ? '|' + hex(c.fg) : '') + (c.bg ? '|' + hex(c.bg) : '')).join(' '))
const KI = { read: 0, edit: 1, run: 2, fail: 3 }
const openOf = kind => { const counts = [0, 0, 0, 0]; counts[KI[kind]] = 1; return { opened: 0, typed: false, counts, spawns: 0, compacted: 0, fixedStreaks: 0 } }
const specOf = g => {
  const layers = LAYERS.get(g.i).slice(0, g.n)
  return g.size === 'band'
    ? { layers, palette: g.palette, size: 'band', phase: g.phase, shape: 'pint' }
    : { layers, shape: g.shape, palette: g.palette, size: g.size, phase: g.phase, open: g.pouring ? openOf(g.pouring) : null }
}

test(`${GOLDEN.length} marked pictures match the prototype cell by cell`, () => {
  assert.ok(GOLDEN.length >= 400)
  for (const g of GOLDEN) {
    assert.deepEqual(enc(picture(specOf(g)).grid), g.grid, `session ${g.i} ${g.shape ?? 'band'} ${g.size} ${g.palette} ${g.phase} n=${g.n}`)
  }
})

test('the golden reaches every rung with marks on it', () => {
  const rungs = new Set()
  for (const g of GOLDEN.filter(g => g.size !== 'band' && g.grid.some(r => r.includes('▟') || /\|/.test(r)))) {
    const layers = LAYERS.get(g.i).slice(0, g.n)
    const marked = layers.some(l => (l[3] ?? 0) >= 8 || (l[4] ?? 0) > 0)
    if (!marked) continue
    const R = outline(g.shape, g.size, { glass: {}, wood: {} }).hw.length
    rungs.add(compress(layers, 2 * R - FOAM_ROOM, SIZES[g.size].ppu).rung)
  }
  assert.deepEqual([...rungs].sort(), ['native', 'resample', 'scale'])
})
