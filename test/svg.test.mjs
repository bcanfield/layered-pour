import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cellsSvg, rowSvgs, SVG_MAX } from '../hooks/draw/svg.mjs'
import { layout } from '../hooks/shelf/layout.mjs'
import { readCard } from '../hooks/core/card.mjs'
import { FILES } from './fixtures/shelf-cards.mjs'

// Painted cells off the terminal (§13, §17): one SVG, 8×16 CSS px per cell, half and quadrant blocks as filled
// px, other glyphs as text stretched to their cells. Absent colours draw nothing (the surface shows through).

/** The SVG's filled boxes as [fill, x, y, w, h], from its path data (M x y h w v h h -w z). */
function boxes(source) {
  const out = []
  for (const [, fill, d] of source.matchAll(/<path fill="([^"]+)" d="([^"]+)"/g)) {
    for (const [, x, y, w, h] of d.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)h-\d+z/g)) out.push([fill, +x, +y, +w, +h])
  }
  return out.sort((a, b) => a[2] - b[2] || a[1] - b[1])
}

test('a ▀ cell is two 8×8 px: fg on top, bg below; the SVG is 8 px per column and 16 per row', () => {
  const s = cellsSvg([[{ ch: '▀', fg: '#112233', bg: '#445566' }, { ch: ' ' }]])
  assert.equal(s.width, 16)
  assert.equal(s.height, 16)
  assert.match(s.source, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="16" height="16" viewBox="0 0 16 16"/)
  assert.deepEqual(boxes(s.source), [['#112233', 0, 0, 8, 8], ['#445566', 0, 8, 8, 8]])
})

test('▄ and █ and a coloured space', () => {
  const s = cellsSvg([[{ ch: '▄', fg: '#aaaaaa' }, { ch: '█', fg: '#bbbbbb' }, { ch: ' ', bg: '#cccccc' }]])
  assert.deepEqual(boxes(s.source), [
    ['#bbbbbb', 8, 0, 8, 8], ['#cccccc', 16, 0, 8, 8],
    ['#aaaaaa', 0, 8, 8, 8], ['#bbbbbb', 8, 8, 8, 8], ['#cccccc', 16, 8, 8, 8],
  ])
})

test('equal neighbouring px merge into one run per colour and half-row', () => {
  const c = { ch: '▀', fg: '#010203', bg: '#040506' }
  const s = cellsSvg([[c, c, c]])
  assert.deepEqual(boxes(s.source), [['#010203', 0, 0, 24, 8], ['#040506', 0, 8, 24, 8]])
})

test('▌ ▐ ▟ ▙ fill their quadrants (4×8 px)', () => {
  const f = '#ff0000', b = '#0000ff'
  const s = cellsSvg([[{ ch: '▌', fg: f, bg: b }, { ch: '▐', fg: f, bg: b }, { ch: '▟', fg: f }, { ch: '▙', fg: f }]])
  assert.deepEqual(boxes(s.source), [
    // top half-row: ▌ red|blue, ▐ blue|red, ▟ _|red, ▙ red|_
    [f, 0, 0, 4, 8], [b, 4, 0, 8, 8], [f, 12, 0, 4, 8], [f, 20, 0, 8, 8],
    // bottom half-row: ▌ red|blue, ▐ blue|red, ▟ red red, ▙ red red
    [f, 0, 8, 4, 8], [b, 4, 8, 8, 8], [f, 12, 8, 20, 8],
  ])
})

test('another glyph is text in its fg over its bg, stretched across its cells, escaped', () => {
  const s = cellsSvg([[{ ch: '─', fg: '#8fa6b2' }, { ch: '─', fg: '#8fa6b2' }, { ch: '<', fg: '#ffffff', bg: '#000000' }]])
  assert.match(s.source, /<text x="0" y="13" fill="#8fa6b2" textLength="16" lengthAdjust="spacingAndGlyphs">──<\/text>/)
  assert.match(s.source, /<text x="16" y="13" fill="#ffffff" textLength="8" lengthAdjust="spacingAndGlyphs">&lt;<\/text>/)
  assert.deepEqual(boxes(s.source), [['#000000', 16, 0, 8, 8], ['#000000', 16, 8, 8, 8]])
})

test('short rows are padded; empty cells draw nothing', () => {
  const s = cellsSvg([[{ ch: ' ' }], [{ ch: ' ' }, { ch: ' ' }, { ch: ' ' }]])
  assert.equal(s.width, 24)
  assert.equal(s.height, 32)
  assert.deepEqual(boxes(s.source), [])
})

test('the widest shelf row of the fixture, glasses and board as one grid, fits the Svg element\'s source cap', () => {
  const cards = FILES.map(([, t]) => readCard(t)).filter(r => r.card).map(r => r.card)
  // every card on one row: 320 columns hold 17 slots, more than the fixture's 12 cards
  const { blocks } = layout(cards, { columns: 320, tier: 'truecolor', all: true })
  const row = blocks.find(b => b.type === 'row')
  const { glasses, board } = row.draw()
  const grid = Array.from({ length: row.H }, (_, y) => glasses.flatMap(g => {
    const top = row.H - g.length
    const line = y >= top ? g[y - top] : []
    return [{ ch: ' ' }, ...Array.from({ length: 16 }, (_, x) => line[x] ?? { ch: ' ' }), { ch: ' ' }]
  }))
  const s = cellsSvg([...grid, board])
  assert.ok(s.source.length < SVG_MAX, `${s.source.length} chars`)
  assert.equal(SVG_MAX, 131072)
})

/** The fixture's readable cards, repeated to n. */
function cardsOf(n) {
  const cards = FILES.map(([, t]) => readCard(t)).filter(r => r.card).map(r => r.card)
  return Array.from({ length: n }, (_, i) => ({ ...cards[i % cards.length], id: `${cards[i % cards.length].id}-${i}` }))
}

test('a shelf row is one Svg: its glasses bottom-aligned in 18-column slots, the board under them', () => {
  const { blocks } = layout(cardsOf(3), { columns: 54, tier: 'truecolor', all: true })
  const row = blocks.find(b => b.type === 'row')
  const svgs = rowSvgs(row.draw(), row.H)
  assert.equal(svgs.length, 1)
  assert.equal(svgs[0].width, 3 * 18 * 8)
  assert.equal(svgs[0].height, (row.H + 1) * 16)
  // the board's ▀ wood (#6b4a2e) runs the row's full width on the board's top half-row
  assert.match(svgs[0].source, new RegExp(`<path fill="#6b4a2e" d="[^"]*M0 ${row.H * 16}h${3 * 18 * 8}v8h`))
})

test('a row too big for one Svg splits into one per glass and one for the board, each under the cap', () => {
  const { blocks } = layout(cardsOf(40), { columns: 40 * 18, tier: 'truecolor', all: true })
  const row = blocks.find(b => b.type === 'row')
  const svgs = rowSvgs(row.draw(), row.H)
  assert.equal(svgs.length, 41)
  for (const s of svgs) assert.ok(s.source.length < SVG_MAX)
  for (const s of svgs.slice(0, 40)) assert.equal(s.width, 16 * 8)
  assert.equal(svgs[40].width, 40 * 18 * 8)
})
