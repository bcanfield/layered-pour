// Picture against the prototype's own glass() and band() (B-5), cell by cell: glyph, fg and bg colour, over every
// shape at glance and full in every family, pouring with the stream and finished, and the band at Wb 40 and 20.
// Golden: test/fixtures/picture-golden.jsonl, from the build repo's evidence/07/make-golden.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { picture } from '../hooks/draw/picture.mjs'

const GOLDEN = (await readFile(new URL('./fixtures/picture-golden.jsonl', import.meta.url), 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l))
const LAYERS = new Map((await readFile(new URL('./fixtures/card-sessions.jsonl', import.meta.url), 'utf8'))
  .split('\n').filter(Boolean).map(l => JSON.parse(l)).map(s => [s.i, s.layers]))
const hex = c => c.rgb.map(v => v.toString(16).padStart(2, '0')).join('')
const enc = grid => grid.map(row => row.map(c => c.ch + (c.fg ? '|' + hex(c.fg) : '') + (c.bg ? '|' + hex(c.bg) : '')).join(' '))
const KI = { read: 0, edit: 1, run: 2, fail: 3 }
const openOf = kind => { const counts = [0, 0, 0, 0]; counts[KI[kind]] = 1; return { opened: 0, typed: false, counts, spawns: 0, compacted: 0, fixedStreaks: 0 } }

test(`${GOLDEN.length} pictures match the prototype cell by cell`, () => {
  assert.ok(GOLDEN.length >= 168)
  for (const g of GOLDEN) {
    const layers = LAYERS.get(g.i).map(l => l.slice(0, 3)) // this golden predates marks: drawn with no tallies (08)
    const spec = g.size === 'band'
      ? { layers, palette: g.palette, size: 'band', phase: g.phase, columns: g.Wb === 40 ? undefined : g.Wb, shape: 'pint' }
      : { layers, shape: g.shape, palette: g.palette, size: g.size, phase: g.phase, open: g.pouring ? openOf(g.pouring) : null }
    assert.deepEqual(enc(picture(spec).grid), g.grid, `session ${g.i} ${g.shape ?? 'band ' + g.Wb} ${g.size} ${g.palette} ${g.phase}`)
  }
})
