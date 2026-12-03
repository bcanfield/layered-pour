// Painted cells as one SVG, for the surfaces with no Raster (§13 VS Code and mobile band, the pane, §17 the shelf
// off the terminal). Ported from prototype/other-surfaces's cellsSvg(): 8×16 CSS px per cell, half blocks as rects.
// Built on: quadrant blocks too (the shelf and glasses use ▌ ▐ ▟ ▙), equal neighbouring px merged into one run and
// each colour's runs in one <path>, so a shelf row fits the Svg element's source cap; other glyphs (walls, marks)
// as monospace text stretched to their cells. Absent colours draw nothing, so the surface shows through.

export const CELL_W = 8, CELL_H = 16
/** SvgProps.source is at most this many characters. */
export const SVG_MAX = 131072

const QW = CELL_W / 2, QH = CELL_H / 2

/** Which quadrants (TL, TR, BL, BR) a block glyph fills with its fg; the rest take its bg. */
const BLOCKS = {
  ' ': [0, 0, 0, 0], '▀': [1, 1, 0, 0], '▄': [0, 0, 1, 1], '█': [1, 1, 1, 1],
  '▌': [1, 0, 1, 0], '▐': [0, 1, 0, 1], '▟': [0, 1, 1, 1], '▙': [1, 0, 1, 1],
  '▛': [1, 1, 1, 0], '▜': [1, 1, 0, 1], '▘': [1, 0, 0, 0], '▝': [0, 1, 0, 0], '▖': [0, 0, 1, 0], '▗': [0, 0, 0, 1],
  '▚': [1, 0, 0, 1], '▞': [0, 1, 1, 0],
}

const escape = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * @param {{ ch: string, fg?: string, bg?: string }[][]} rows painted cells, colours as '#rrggbb'
 * @returns {{ source: string, width: number, height: number }} CSS px
 */
export function cellsSvg(rows) {
  const columns = Math.max(1, ...rows.map(r => r.length))
  const width = columns * CELL_W, height = rows.length * CELL_H
  /** fill -> path data, in first-seen order */
  const paths = new Map()
  const texts = []
  const box = (fill, x, y, w) => paths.set(fill, (paths.get(fill) ?? '') + `M${x} ${y}h${w}v${QH}h-${w}z`)

  rows.forEach((row, y) => {
    // two half-rows of quadrant px
    const half = [[], []]
    for (let x = 0; x < columns; x++) {
      const c = row[x] ?? { ch: ' ' }
      const q = BLOCKS[c.ch]
      for (let i = 0; i < 4; i++) half[i >> 1][x * 2 + (i & 1)] = q ? (q[i] ? c.fg : c.bg) : c.bg
    }
    half.forEach((px, h) => {
      for (let i = 0; i < px.length;) {
        let j = i + 1
        while (j < px.length && px[j] === px[i]) j++
        if (px[i]) box(px[i], i * QW, y * CELL_H + h * QH, (j - i) * QW)
        i = j
      }
    })
    // glyphs that are not blocks: runs of one colour as one stretched text
    for (let x = 0; x < columns;) {
      const c = row[x]
      if (!c || BLOCKS[c.ch]) { x++; continue }
      let run = c.ch, k = x + 1
      while (k < columns && row[k] && !BLOCKS[row[k].ch] && row[k].fg === c.fg) run += row[k++].ch
      texts.push(`<text x="${x * CELL_W}" y="${y * CELL_H + 13}" fill="${c.fg ?? '#8fa6b2'}" textLength="${(k - x) * CELL_W}" lengthAdjust="spacingAndGlyphs">${escape(run)}</text>`)
      x = k
    }
  })

  const body = [...paths].map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join('') + texts.join('')
  const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges" font-family="monospace" font-size="16">${body}</svg>`
  return { source, width, height }
}

const GLASS_W = 16, SLOT = 18
const BLANK = { ch: ' ' }

/**
 * A shelf row off the terminal (§17): its glasses bottom-aligned in 18-column slots (1 blank column each side)
 * over the board, as one Svg. If that passes the source cap, one Svg per glass (16 columns, the glass's own
 * rows) and one for the board, which the caller lays out in the same slots.
 * @param {{ glasses: { ch: string, fg?: string, bg?: string }[][][], board: { ch: string, fg?: string, bg?: string }[] }} drawn
 * @param {number} H the row's glass rows
 */
export function rowSvgs({ glasses, board }, H) {
  const grid = Array.from({ length: H }, (_, y) => glasses.flatMap(g => {
    const line = g[y - (H - g.length)] ?? []
    return [BLANK, ...Array.from({ length: GLASS_W }, (_, x) => line[x] ?? BLANK), BLANK]
  }))
  const one = cellsSvg([...grid, board])
  if (one.source.length < SVG_MAX) return [one]
  return [...glasses.map(g => cellsSvg(g.map(line => Array.from({ length: GLASS_W }, (_, x) => line[x] ?? BLANK)))), cellsSvg([board])]
}
