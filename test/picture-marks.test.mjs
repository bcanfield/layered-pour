// §11 marks through Picture: which layers earn fizz, swirl and garnish, where they sit, their colours, the band's
// marks and the live rule (R-5). Colours are worked by hand from §9.4 and §11.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { picture } from '../hooks/draw/picture.mjs'

const full = extra => picture({ shape: 'highball', palette: 'tavern', size: 'full', phase: 'finished', ...extra })
/** The px at height py, interior column col, of a highball at full (17 rows, interior cols 3..12). */
const pxOf = (grid, py) => (col) => {
  const cell = grid[grid.length - 1 - 1 - Math.floor(py / 2)][3 + col]
  return py % 2 ? (cell.ch === '▀' ? cell.fg : undefined) : (cell.ch === '▀' ? cell.bg : cell.fg)
}
const READ16 = ['read', 16, [16, 0, 0, 0]]

test('fizz: a chain of bubbles from the fan-out layer up to the surface, one px row in two, at 0.65 of the width', () => {
  // read 16 -> 6 px (py 0–5), run 16 with 8 spawns -> 6 px (py 6–11); surface at 12. w = 10: col round(6.5) = 7,
  // the third bubble one column right. run (63,143,224) at py 6 darkened 0.2 × (1 − 6/34) -> (53,119,187),
  // luminance 0.43, so the bubble is it mixed 60% toward white: (174,201,228).
  const { grid } = full({ layers: [READ16, ['run', 16, [0, 0, 16, 0], 8]] })
  const marked = []
  for (let py = 0; py < 15; py++) for (let col = 0; col < 10; col++) if (pxOf(grid, py)(col)?.role === 'mark') marked.push([py, col])
  assert.deepEqual(marked, [[6, 7], [8, 7], [10, 8]])
  const m = pxOf(grid, 6)(7)
  assert.deepEqual(m.rgb, [174, 201, 228])
  assert.equal(m.mark, 'bubble')
  assert.deepEqual(m.on, { rgb: [53, 119, 187], role: 'liquid', kind: 'run', thin: false, family: 'tavern' })
})

const markedPx = grid => {
  const out = []
  for (let py = 0; py < 34; py++) for (let col = 0; col < 10; col++) if (pxOf(grid, py)(col)?.role === 'mark') out.push([py, col])
  return out
}

test('swirl: a 2-px zigzag across the compacted layer, centred on its span, alternating every two columns', () => {
  // edit 16 compacted -> py 6–11; centre floor((6 + 12 − 1) / 2) = 8. Row 8 takes cols with (col >> 1) & 1 = 0,
  // row 9 the others, cols 1 to w − 2 = 8. edit (93,184,74) at py 8, col 1 (lit 12%): darkened 0.2 × (1 − 8/34)
  // -> (79,156,63), lit -> (100,168,86); luminance 0.56, so mixed 75% toward white: (216,233,213).
  const { grid } = full({ layers: [READ16, ['edit', 16, [0, 16, 0, 0], 0, 1]] })
  assert.deepEqual(markedPx(grid), [[8, 1], [8, 4], [8, 5], [8, 8], [9, 2], [9, 3], [9, 6], [9, 7]])
  const m = pxOf(grid, 8)(1)
  assert.equal(m.mark, 'swirl')
  assert.deepEqual(m.rgb, [216, 233, 213])
  assert.equal(m.on.kind, 'edit')
})

test('contrast: on pale liquid (luminance above 0.72) a mark is mixed 55% toward ink instead of white', () => {
  // A talk stretch with 8 spawns is 1 px at py 6, the surface. Its px at col 7 is dithered (7 + 6 odd):
  // (207,221,227) darkened 8% -> (190,203,209), luminance 0.79 -> 55% toward ink (59,74,99): (118,132,149).
  const { grid } = full({ layers: [READ16, ['talk', 0, [0, 0, 0, 0], 8]] })
  assert.deepEqual(markedPx(grid), [[6, 7]])
  const m = pxOf(grid, 6)(7)
  assert.deepEqual(m.rgb, [118, 132, 149])
  assert.equal(m.on.kind, 'talk')
})

test('foam px are never marked, and the marked glass keeps every px where it was', () => {
  const layers = [READ16, ['run', 16, [0, 0, 16, 0], 9, 1], ['talk', 0, [0, 0, 0, 0], 0, 1]]
  const plain = full({ layers: layers.map(l => l.slice(0, 3)) }).grid
  const { grid } = full({ layers })
  for (let py = 0; py < 34; py++) for (let col = 0; col < 10; col++) {
    const a = pxOf(plain, py)(col), b = pxOf(grid, py)(col)
    if (!a) { assert.equal(b, undefined); continue }
    if (a.role === 'foam') assert.deepEqual(b, a, `foam px ${py},${col}`)
    else if (b.role === 'mark') assert.deepEqual(b.on, a)
    else assert.deepEqual(b, a)
  }
})

const RIND = { rgb: [0xa6, 0xd1, 0x3c], role: 'garnish', part: 'rind' }
const PITH = { rgb: [0xf2, 0xf0, 0xc8], role: 'garnish', part: 'pith' }
const DARK = { rgb: [0x5e, 0x8f, 0x22], role: 'garnish', part: 'darkRind' }
const GREY = { rgb: [0x8f, 0xa6, 0xb2], role: 'glass' }
const FIXED = ['edit', 9, [3, 4, 0, 2], 0, 0, 1]
const chars = row => row.map(c => c.ch).join('')

test('garnish: one extra row with a lime wedge astride the right rim, and the rim wall under it ┃', () => {
  const plain = full({ layers: [READ16, FIXED.slice(0, 3)] }).grid
  const { grid } = full({ layers: [READ16, FIXED] })
  assert.equal(plain.length, 18)
  assert.equal(grid.length, 19)
  assert.equal(chars(grid[0]), '            ▟▀▙ ')
  assert.deepEqual(grid[0].slice(12, 15), [{ ch: '▟', fg: RIND }, { ch: '▀', fg: PITH, bg: RIND }, { ch: '▙', fg: DARK }])
  assert.equal(chars(grid[1]), '  │          ┃  ')
  assert.deepEqual(grid[1][13], { ch: '┃', fg: GREY })
  assert.deepEqual(grid.slice(1), [plain[0].map((c, k) => (k === 13 ? { ch: '┃', fg: GREY } : c)), ...plain.slice(1)])
})

test('garnish at the edge of the row: a wide coupe has no room for ▙; the tallest glass stays at 20 rows', () => {
  const coupe = full({ shape: 'coupe', layers: [FIXED] }).grid
  assert.equal(chars(coupe[0]), '              ▟▀')
  assert.equal(chars(coupe[1]), '│              ┃')
  const flute = full({ shape: 'flute', layers: [FIXED] }).grid
  assert.equal(flute.length, 20)
  const glance = picture({ shape: 'highball', palette: 'tavern', size: 'glance', phase: 'finished', layers: [FIXED] }).grid
  assert.equal(glance.length, 12)
  assert.equal(chars(glance[0]), '     ▟▀▙')
})

test('which, on the band: at most 2 fizz (most spawns, ties to the later layer) and 2 swirls (the latest); ° ∘ ~ ▟', () => {
  // Four 4-event layers, 4 px each at 2 px per unit: cells 1–2, 3–4, 5–6, 7–8. All four fan out and compact.
  // Fizz: run (12 spawns), then of the three 9s the latest, layer 3: ° above each layer's first cell, ∘ two on.
  // Swirl: the latest two, layers 2 and 3, at their centre cells 1 + floor(10 / 2) = 6 and 1 + floor(14 / 2) = 8.
  const layers = [['read', 4, [4, 0, 0, 0], 9, 1], ['run', 4, [0, 0, 4, 0], 12, 1], ['edit', 4, [0, 4, 0, 0], 9, 1], ['read', 4, [4, 0, 0, 0], 9, 1, 1]]
  const { grid } = picture({ layers, shape: 'pint', palette: 'tavern', size: 'band', phase: 'finished', name: 'X', archetype: 'y' })
  const plain = picture({ layers: layers.map(l => l.slice(0, 3)), shape: 'pint', palette: 'tavern', size: 'band', phase: 'finished' }).grid
  assert.equal(chars(grid[0]), '╭──°─∘─°─∘' + '─'.repeat(29) + '▟')
  assert.deepEqual(grid[0][3], { ch: '°', fg: { rgb: [0xea, 0xf2, 0xf5], role: 'bandMark', mark: '°' } })
  assert.deepEqual(grid[0][5], { ch: '∘', fg: { rgb: [0xc9, 0xd6, 0xdc], role: 'bandMark', mark: '∘' } })
  assert.deepEqual(grid[0][39], { ch: '▟', fg: RIND })
  const tilde = { rgb: [255, 255, 255], role: 'bandMark', mark: '~' }
  assert.deepEqual(grid[1][6], { ch: '~', fg: tilde, bg: plain[1][6].fg })
  assert.deepEqual(grid[1][8], { ch: '~', fg: tilde, bg: plain[1][8].fg })
  assert.equal(plain[1][6].fg.kind, 'edit')
  assert.deepEqual(grid[1].filter((c, i) => i !== 6 && i !== 8), plain[1].filter((c, i) => i !== 6 && i !== 8))
  assert.deepEqual(grid[2], plain[2])
})

const OPEN = { opened: 0, typed: false, counts: [0, 0, 2, 0], spawns: 9, compacted: 1, fixedStreaks: 0 }

test('live: fizz and swirl wait for their stretch to seal; a fixed streak in the open stretch shows the garnish at once', () => {
  const pouring = extra => full({ phase: 'pouring', layers: [READ16], ...extra })
  const before = pouring({ open: OPEN })
  assert.equal(before.grid.length, 18)
  assert.deepEqual(markedPx(before.grid), [])
  const fixed = pouring({ open: { ...OPEN, fixedStreaks: 1 } })
  assert.equal(chars(fixed.grid[0]), '            ▟▀▙ ')
  const band = picture({ layers: [READ16], open: { ...OPEN, fixedStreaks: 1 }, shape: 'pint', palette: 'tavern', size: 'band', phase: 'pouring' })
  assert.equal(band.grid[0].at(-1).ch, '▟')
  assert.ok(!band.grid[0].some(c => c.ch === '°') && !band.grid[1].some(c => c.ch === '~'))
  const sealed = pouring({ layers: [READ16, ['run', 2, [0, 0, 2, 0], 9, 1]], open: null })
  assert.ok(markedPx(sealed.grid).length > 0)
})
