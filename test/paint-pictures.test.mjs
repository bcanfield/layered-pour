// §12, §18: whole pictures through Paint in every tier, over the 231 fixture sessions (every shape, family, size,
// phase and the band, marks included): what may and may not appear in a painted grid.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { picture } from '../hooks/draw/picture.mjs'
import { paint } from '../hooks/draw/paint.mjs'

const SESSIONS = readFileSync(new URL('./fixtures/card-sessions.jsonl', import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
const SHAPES = ['highball', 'pint', 'coupe', 'hurricane', 'tiki', 'flute'], FAMILIES = ['tavern', 'tropic', 'berry', 'orchard', 'smoke']
const OPEN = { opened: 0, typed: false, counts: [1, 0, 2, 0], spawns: 0, compacted: 0, fixedStreaks: 1 }

/** Every fixture session as a glass and a band, finished and pouring, rotating shape and family. */
function* pictures() {
  for (const [k, { layers }] of SESSIONS.entries()) {
    const shape = SHAPES[k % 6], palette = FAMILIES[k % 5]
    for (const size of ['glance', 'full', 'band']) {
      yield picture({ layers, shape, palette, size, phase: 'finished', name: 'Name', archetype: 'neat' }).grid
      yield picture({ layers: layers.slice(0, -1), open: OPEN, shape, palette, size, phase: 'pouring', columns: 60 }).grid
    }
  }
  yield picture({ layers: [], shape: 'tiki', palette: 'smoke', size: 'full', phase: 'empty' }).grid
}
const ALL = [...pictures()]

const CUBE = [0, 95, 135, 175, 215, 255]
const X = n => '#' + (n >= 232 ? Array(3).fill(8 + 10 * (n - 232)) : [CUBE[Math.floor((n - 16) / 36)], CUBE[Math.floor((n - 16) / 6) % 6], CUBE[(n - 16) % 6]])
  .map(v => v.toString(16).padStart(2, '0')).join('')
const EXCLUDED = [59, 145, 188, 232, 234, 237, 239, 242, 244, 245, 246, 249, 251, 254]
const ALLOWED_256 = new Map()
for (let n = 16; n < 256; n++) if (!EXCLUDED.includes(n)) ALLOWED_256.set(X(n), n)
// X is not injective only through the excluded greys? Check: no allowed index shares its RGB with an excluded one.
const EXCLUDED_RGB = new Set(EXCLUDED.map(X))

const colours = grid => grid.flat().flatMap(c => [c.fg, c.bg]).filter(c => c !== undefined)

test('the fixture sweep covers marks, garnish, foam, stream and tip', () => {
  const roles = new Set(ALL.flatMap(g => g.flat().flatMap(c => [c.fg?.role, c.bg?.role])))
  for (const r of ['glass', 'wood', 'liquid', 'foam', 'stream', 'tip', 'mark', 'garnish', 'bandMark']) assert.ok(roles.has(r), r)
})

test('256: every colour in every painted grid is an allowed index\'s exact xterm RGB, never one of the 14', () => {
  assert.equal([...EXCLUDED_RGB].filter(h => ALLOWED_256.has(h)).length, 0)
  const used = new Set()
  for (const g of ALL) for (const c of colours(paint(g, '256'))) {
    assert.ok(ALLOWED_256.has(c), `${c} is not an allowed xterm entry`)
    used.add(ALLOWED_256.get(c))
  }
  assert.ok(used.size > 40, `only ${used.size} indexes used`)
})

test('16: only the anchor hexes of 0, 1, 2, 3, 6, 7, 10 and 15; dim only on 7', () => {
  const allowed = new Set(['#000000', '#a00000', '#00a000', '#a0a000', '#00a0a0', '#a0a0a0', '#00ff00', '#ffffff'])
  for (const g of ALL) for (const c of paint(g, '16').flat()) {
    for (const h of [c.fg, c.bg]) if (h !== undefined) assert.ok(allowed.has(h), h)
    if (c.dim) assert.equal(c.fg, '#a0a0a0')
  }
})

test('none: no colour props anywhere; kinds as ░▒▓█┄, foam ▀, bubbles °, swirls ~', () => {
  const glyphs = new Set()
  for (const g of ALL) for (const c of paint(g, 'none').flat()) {
    assert.deepEqual(Object.keys(c), ['ch'])
    glyphs.add(c.ch)
  }
  for (const ch of '░▒▓█┄▀°~') assert.ok(glyphs.has(ch), ch)
})

test('every tier draws only Raster-safe glyphs: width-1 BMP blocks, shades and box drawing, plus the marks ° ∘ ~', () => {
  const safe = ch => ch.length === 1 && (ch === ' ' || (ch >= '─' && ch <= '▟') || '°∘~'.includes(ch))
  for (const tier of ['truecolor', '256', '16', 'none']) {
    for (const g of ALL) for (const c of paint(g, tier).flat()) assert.ok(safe(c.ch), `${tier}: ${JSON.stringify(c.ch)}`)
  }
})

test('truecolor and 256 keep the grid\'s glyphs; colours are #rrggbb, never names or ansi spellings', () => {
  for (const tier of ['truecolor', '256', '16']) {
    for (const g of ALL.slice(0, 200)) {
      const p = paint(g, tier)
      if (tier !== '16') assert.deepEqual(p.map(r => r.map(c => c.ch)), g.map(r => r.map(c => c.ch)))
      for (const h of colours(p)) assert.match(h, /^#[0-9a-f]{6}$/)
    }
  }
})
