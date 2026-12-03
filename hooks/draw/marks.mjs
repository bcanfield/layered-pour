// §11 Marks: fizz, swirl and garnish, an overlay drawn after compression that never changes a px's kind.
// Ported from prototype/shelf-view's marks.mjs (marksOf, overlay, withGarnish, the band part of drawBand), with
// the spans compress already returns (B-30) and colour descriptors instead of per-tier fields (B-7).

import { rgbOf } from './liquid.mjs'

export const FANOUT = 8, MAX_PER_KIND = 2

const WHITE = [255, 255, 255]
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
const lum = c => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255
const INK = rgbOf('#3B4A63')

/**
 * Which raw layers carry fizz and swirl (at most 2 each, oldest first), and whether the glass has a garnish.
 * @param {any[][]} layers v1 layers [kind, n, counts, spawns, compacted, fixedStreaks]
 */
export function marksOf(layers) {
  const fizz = [], swirl = []
  layers.forEach((l, i) => {
    if ((l[3] ?? 0) >= FANOUT) fizz.push(i)
    if ((l[4] ?? 0) > 0) swirl.push(i)
  })
  /** @param {number[]} xs @param {(i: number) => number} by */
  const top = (xs, by) => [...xs].sort((a, b) => by(b) - by(a) || b - a).slice(0, MAX_PER_KIND).sort((a, b) => a - b)
  return { fizz: top(fizz, i => layers[i][3]), swirl: top(swirl, i => i), garnish: layers.some(l => (l[5] ?? 0) > 0) }
}

/**
 * Draw fizz and swirl into an upright glass's px map ("py,col" -> descriptor), in place.
 * @param {{ px: Map<string, any>, layers: any[][], spans: [number, number][], top: number, widthAt: (py: number) => number }} g
 */
export function overlay({ px, layers, spans, top, widthAt }) {
  const m = marksOf(layers)
  const set = (py, col, mark, t) => {
    const v = px.get(`${py},${col}`)
    if (!v || (v.role !== 'liquid' && v.role !== 'mark')) return
    const rgb = lum(v.rgb) > 0.72 ? mix(v.rgb, INK, 0.55) : mix(v.rgb, WHITE, t)
    px.set(`${py},${col}`, { rgb, role: 'mark', mark, on: v.on ?? v })
  }
  m.fizz.forEach((i, j) => {
    const [y0] = spans[i]
    const col = Math.max(1, Math.round(widthAt(y0) * (j % 2 ? 0.3 : 0.65)))
    for (let py = y0, n = 0; py < top; py += 2, n++) {
      const c = Math.min(widthAt(py) - 2, Math.max(1, col + (n % 3 === 2 ? 1 : 0)))
      set(py, c, 'bubble', 0.6)
    }
  })
  for (const i of m.swirl) {
    const [a, b] = spans[i], mid = Math.max(0, Math.min(top - 2, Math.floor((a + b - 1) / 2)))
    for (let d = 0; d < 2; d++) {
      const py = mid + d, w = widthAt(py)
      for (let col = 1; col < w - 1; col++) if (((col >> 1) & 1) === d) set(py, col, 'swirl', 0.75)
    }
  }
}

const garnishPart = (h, part) => Object.freeze({ rgb: rgbOf(h), role: 'garnish', part })
export const LIME = garnishPart('#A6D13C', 'rind'), PITH = garnishPart('#F2F0C8', 'pith'), LIME_D = garnishPart('#5E8F22', 'darkRind')

/**
 * Whether the glass wears a garnish: any sealed layer, or the open stretch, ended a 3+ failure streak (§11 "Live").
 * @param {any[][]} layers
 * @param {{ fixedStreaks?: number } | null} [open]
 */
export const hasGarnish = (layers, open) => marksOf(layers).garnish || (open?.fixedStreaks ?? 0) > 0

/**
 * A lime wedge astride the right rim, as one extra row above an upright glass; the rim wall under it becomes ┃.
 * @param {{ ch: string, fg?: object, bg?: object }[][]} rows the glass, top row first
 * @param {number} x the right wall's column
 */
export function withGarnish(rows, x) {
  const W = rows[0].length
  const r = Array.from({ length: W }, () => ({ ch: ' ' }))
  r[x - 1] = { ch: '▟', fg: LIME }
  r[x] = { ch: '▀', fg: PITH, bg: LIME }
  if (x + 1 < W) r[x + 1] = { ch: '▙', fg: LIME_D }
  const rim = rows[0].map((c, k) => (k === x && c.ch === '│' ? { ...c, ch: '┃' } : c))
  return [r, rim, ...rows.slice(1)]
}

const bandMark = (h, mark) => Object.freeze({ rgb: rgbOf(h), role: 'bandMark', mark })
const FIZZ_HI = bandMark('#EAF2F5', '°'), FIZZ_LO = bandMark('#C9D6DC', '∘'), SWIRL = bandMark('#FFFFFF', '~')

/**
 * The band's marks, in place on its 3 rows: fizz as ° above the layer's first cell and ∘ two cells on, on the top
 * edge; swirl as ~ at the layer's centre cell on the liquid; garnish as ▟ replacing the top edge's last cell.
 * @param {{ ch: string, fg?: object, bg?: object }[][]} grid
 * @param {{ layers: any[][], open?: object | null, spans: [number, number][] }} g
 */
export function bandMarks(grid, { layers, open, spans }) {
  const Wb = grid[0].length, m = marksOf(layers)
  const cell = py => 1 + Math.floor(py / 2)
  for (const i of m.fizz) {
    const c = cell(spans[i][0])
    grid[0][c] = { ch: '°', fg: FIZZ_HI }
    if (c + 2 < Wb - 1) grid[0][c + 2] = { ch: '∘', fg: FIZZ_LO }
  }
  for (const i of m.swirl) {
    const c = cell(Math.floor((spans[i][0] + spans[i][1]) / 2)), v = grid[1][c], bg = v.fg || v.bg
    grid[1][c] = bg ? { ch: '~', fg: SWIRL, bg } : { ch: '~', fg: SWIRL }
  }
  if (hasGarnish(layers, open)) grid[0][Wb - 1] = { ch: '▟', fg: LIME }
}
