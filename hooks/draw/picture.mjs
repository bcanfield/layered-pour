// The Picture module: a glass spec -> a grid of cells { ch, fg?, bg? } and its label (§9, §14.1).
// Ported from prototype/shelf-view's art.mjs glass() and band(); colours are descriptors (B-7).
import { outline, SIZES, FOAM_ROOM } from './shapes.mjs'
import { WALLS, liquidPx, foamPx, streamColour, bandPx, bandFoamPx, tipColour } from './liquid.mjs'
import { compress } from './compress.mjs'
import { overlay, hasGarnish, withGarnish, bandMarks } from './marks.mjs'
import { view } from '../core/pour.mjs'

/** px of foam drawn at each finish step (§14.3 step 2); finished glasses show all 3. */
const foamPxAt = (phase, foamStep) => (phase === 'finished' ? 3 : phase === 'finishing' ? Math.max(0, Math.min(3, foamStep ?? 0)) : 0)

const WORDS = { read: 'reading', edit: 'editing', run: 'running', fail: 'failure', talk: 'talk' }
const BAND_MAX = 40, BAND_MIN_LABELLED = 20, BAND_MIN = 4

/** The open stretch's weighted-dominant kind, or null when it holds no event (R-8). */
const openKindOf = (layers, open) => (open ? view({ layers, open, streaks: {} }).openKind : null)

/** §9.7 label text (R-10); the pane shows the same text under the full glass. */
function labelOf({ layers, open, phase, name, archetype }) {
  if (phase === 'finished') return name ? `${name} · ${archetype}` : ''
  if (phase !== 'pouring') return ''
  const kind = openKindOf(layers, open) ?? (open?.typed ? 'talk' : layers.at(-1)?.[0] ?? 'talk')
  return `pouring · ${WORDS[kind]}`
}

/**
 * Draw a glass (glance or full, upright) or the band (on its side).
 * @param {{ layers: any[][], open?: object | null, shape: string, palette: string, size: 'glance' | 'full' | 'band',
 *   phase: 'empty' | 'pouring' | 'finishing' | 'finished', foamStep?: number, columns?: number, name?: string,
 *   archetype?: string }} spec
 * @returns {{ grid: { ch: string, fg?: object, bg?: object }[][], label: string, dropped: boolean }} `label` is the
 *   text to draw dimmed (one space after the band, or under a glass); `dropped` says the band's label didn't fit.
 */
export function picture(spec) {
  const label = labelOf(spec)
  return spec.size === 'band' ? band(spec, label) : { grid: glass(spec), label, dropped: false }
}

/** §9.7 narrow rule: the band's width and whether its label still fits beside it. */
function bandWidth(columns, label) {
  if (columns == null) return { Wb: BAND_MAX, keep: true }
  const L = [...label].length
  if (L > 0 && Math.min(BAND_MAX, columns - 1 - L) >= BAND_MIN_LABELLED) return { Wb: Math.min(BAND_MAX, columns - 1 - L), keep: true }
  return { Wb: Math.max(BAND_MIN, Math.min(BAND_MAX, columns)), keep: L === 0 }
}

function band({ layers, open = null, palette, phase, foamStep = 0, columns }, label) {
  const { Wb, keep } = bandWidth(columns, label)
  const cap = 2 * (Wb - 2)
  const { bands, spans } = phase === 'empty' ? { bands: [], spans: [] } : compress(layers, cap - FOAM_ROOM, 2)
  const top = bands.length ? bands[bands.length - 1].y0 + bands[bands.length - 1].h : 0
  const foam = top > 0 ? foamPxAt(phase, foamStep) : 0
  const pxAt = x => {
    const b = bands.find(b => x >= b.y0 && x < b.y0 + b.h)
    if (b) return bandPx(palette, b, x, cap)
    return x >= top && x < top + foam ? bandFoamPx(x - top) : null
  }
  const glass = ch => ({ ch, fg: WALLS.glass })
  const edge = (l, r) => [glass(l), ...Array.from({ length: Wb - 2 }, () => glass('─')), glass(r)]
  const mid = [glass('▐')]
  for (let i = 0; i < Wb - 2; i++) {
    const a = pxAt(2 * i), b = pxAt(2 * i + 1)
    mid.push(a && b ? { ch: '▌', fg: a, bg: b } : a ? { ch: '▌', fg: a } : b ? { ch: '▐', fg: b } : { ch: ' ' })
  }
  mid.push({ ch: ' ' })
  const kind = phase === 'pouring' ? openKindOf(layers, open) : null
  const tip = Math.ceil(top / 2)
  if (kind && tip < Wb - 2) mid[1 + tip] = { ch: '╸', fg: tipColour(palette, kind) }
  const grid = [edge('╭', '╴'), mid, edge('╰', '╴')]
  if (phase !== 'empty') bandMarks(grid, { layers, open, spans })
  return { grid, label: keep ? label : '', dropped: !keep }
}

function glass({ layers, open = null, shape, palette, size, phase, foamStep = 0 }) {
  const { rows, hw, left } = outline(shape, size, WALLS)
  const R = hw.length, cap = 2 * R, { ppu } = SIZES[size]
  const { bands, spans } = phase === 'empty' ? { bands: [], spans: [] } : compress(layers, cap - FOAM_ROOM, ppu)
  const top = bands.length ? bands[bands.length - 1].y0 + bands[bands.length - 1].h : 0
  const rowOf = py => R - 1 - Math.floor(py / 2)
  const widthAt = py => 2 * hw[rowOf(py)]
  /** @type {Map<string, object>} px "py,col" -> colour, col counted from the row's first interior column */
  const px = new Map()
  for (const b of bands) {
    for (let py = b.y0; py < b.y0 + b.h; py++) {
      const w = widthAt(py)
      for (let col = 0; col < w; col++) px.set(`${py},${col}`, liquidPx(palette, b, py, col, w, cap))
    }
  }
  const foam = top > 0 ? foamPxAt(phase, foamStep) : 0
  for (let i = 0; i < foam && top + i < cap; i++) {
    const py = top + i, w = widthAt(py)
    for (let col = 0; col < w; col++) { const f = foamPx(i, col, w); if (f) px.set(`${py},${col}`, f) }
  }
  if (bands.length) overlay({ px, layers, spans, top, widthAt })
  const kind = phase === 'pouring' ? openKindOf(layers, open) : null
  const stream = kind && streamColour(palette, kind)
  for (let r = 0; r < R; r++) {
    const pyT = 2 * (R - 1 - r) + 1, pyB = pyT - 1
    for (let col = 0; col < 2 * hw[r]; col++) {
      const t = px.get(`${pyT},${col}`), b = px.get(`${pyB},${col}`)
      if (t || b) rows[r][left[r] + col] = t && b ? { ch: '▀', fg: t, bg: b } : t ? { ch: '▀', fg: t } : { ch: '▄', fg: b }
      else if (stream && col === hw[r] - 1 && pyB >= top) rows[r][left[r] + col] = { ch: '┃', fg: stream }
    }
  }
  return phase !== 'empty' && hasGarnish(layers, open) ? withGarnish(rows, SIZES[size].W / 2 + hw[0]) : rows
}
