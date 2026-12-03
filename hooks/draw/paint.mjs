// The Paint module (§12.2–12.5): a Picture grid of colour descriptors -> cells { ch, fg?, bg?, dim? } for one tier.
// Colours come out as '#rrggbb' strings; the element adapter hands them to Raster or Text. Paint never knows a
// glass; Picture never knows the tier (B-7). Descriptors: B-34 (glass, wood, liquid, foam, stream, tip) and B-37
// (mark, garnish, bandMark).

/** @typedef {'truecolor' | '256' | '16' | 'none'} Tier */

const hexOf = rgb => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('')
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
const lum = c => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255
const WHITE = [255, 255, 255], INK = [0x3b, 0x4a, 0x63]

// ---------------------------------------------------------------- 256 (§12.3)

const CUBE = [0, 95, 135, 175, 215, 255]
/** xterm's RGB for each index 16–255. */
export const XTERM = Object.freeze(Array.from({ length: 256 }, (_, i) =>
  i < 16 ? null : i < 232 ? [CUBE[Math.floor((i - 16) / 36)], CUBE[Math.floor((i - 16) / 6) % 6], CUBE[(i - 16) % 6]] : Array(3).fill(8 + 10 * (i - 232))))

/** The 14 indexes Raster's own 256 snap doesn't give back (T12); nothing painted may use them. */
export const EXCLUDED_256 = Object.freeze([59, 145, 188, 232, 234, 237, 239, 242, 244, 245, 246, 249, 251, 254])

const redmean = (a, b) => {
  const r = (a[0] + b[0]) / 2
  return Math.sqrt((2 + r / 256) * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + (2 + (255 - r) / 256) * (a[2] - b[2]) ** 2)
}

/** The nearest xterm entry by redmean (art.mjs's distance), skipping the 14 excluded; ties to the lower index. */
export function snap256(rgb) {
  let best = 16, bd = Infinity
  for (let i = 16; i < 256; i++) {
    if (EXCLUDED_256.includes(i)) continue
    const d = redmean(rgb, XTERM[i])
    if (d < bd) { bd = d; best = i }
  }
  return best
}

/** §12.3, normative (R-2): per family and kind, [body, highlight, thin body, thin highlight]; talk is never thin. */
export const TABLE_256 = Object.freeze({
  tavern: { read: [179, 179, 180, 187], edit: [71, 114, 114, 151], run: [68, 110, 110, 152], fail: [167, 174, 174, 181], talk: [253, 255] },
  tropic: { read: [215, 222, 222, 223], edit: [113, 149, 150, 187], run: [38, 80, 116, 152], fail: [203, 210, 211, 217], talk: [255, 255] },
  berry: { read: [182, 183, 182, 189], edit: [98, 140, 140, 182], run: [68, 110, 110, 152], fail: [167, 168, 174, 217], talk: [255, 255] },
  orchard: { read: [185, 222, 186, 223], edit: [107, 150, 150, 187], run: [73, 109, 250, 252], fail: [167, 174, 174, 181], talk: [255, 255] },
  smoke: { read: [180, 187, 181, 187], edit: [65, 108, 144, 250], run: [67, 110, 248, 250], fail: [131, 174, 174, 181], talk: [252, 253] },
})

/** §12.3 fixed entries. */
const FIXED_256 = { glass: 109, wood: 137, board: 94, tag: 223, notes: 179, foam: 223, foamFirst: 255, foamLast: 187, rind: 149, pith: 230, darkRind: 64, '°': 255, '∘': 252, '~': 231 }

/** A liquid's flat entry: body, or the highlight on column 0; thin entries for thin non-talk layers. */
function liquid256({ family, kind, thin, edge }) {
  const row = TABLE_256[family][kind], hi = edge === 'first' ? 1 : 0
  return thin && kind !== 'talk' ? row[2 + hi] : row[hi]
}

/** §12.3 index for one descriptor. Stream and tip take their kind's body entry (B-41). */
function index256(d) {
  switch (d.role) {
    case 'liquid': return liquid256(d)
    case 'stream': case 'tip': return TABLE_256[d.family][d.kind][0]
    case 'foam': return d.bubbly || d.edge === 'last' ? FIXED_256.foamLast : d.edge === 'first' ? FIXED_256.foamFirst : FIXED_256.foam
    case 'mark': {
      // §11 contrast from the flat colour under it, then the excluding snap
      const c = XTERM[liquid256(d.on)]
      return snap256(lum(c) > 0.72 ? mix(c, INK, 0.55) : mix(c, WHITE, d.mark === 'bubble' ? 0.6 : 0.75))
    }
    case 'garnish': return FIXED_256[d.part]
    case 'bandMark': return FIXED_256[d.mark]
    case 'glass': case 'wood': case 'board': case 'tag': case 'notes': return FIXED_256[d.role]
    default: throw new Error(`paint: no 256 entry for role ${d.role}`)
  }
}

// ---------------------------------------------------------------- 16 (§12.4)

/** Text's anchor hex per ANSI index: a channel at a0 per set bit (1 red, 2 green, 4 blue), ff for 9–15; 0 black. */
export const anchor16 = n => '#' + [1, 2, 4].map(bit => (n & bit ? (n >= 9 ? 'ff' : 'a0') : '00')).join('')

const KIND_16 = { read: 3, edit: 2, run: 6, fail: 1, talk: 7 }
const FIXED_16 = { glass: 7, wood: 3, foam: 15, board: 7, tag: 15, notes: 3, rind: 10, pith: 15, darkRind: 2 }
/** Roles standing in for ANSI 8, which hex can't reach: drawn as 7, dim. */
const DIM_16 = new Set(['glass', 'board'])

/** §12.4 index for one descriptor; marks on talk are ANSI 0 (R-3). */
function index16(d) {
  switch (d.role) {
    case 'liquid': case 'stream': case 'tip': return KIND_16[d.kind]
    case 'mark': return d.on.kind === 'talk' ? 0 : 15
    case 'bandMark': return 15
    case 'garnish': return FIXED_16[d.part]
    default:
      if (d.role in FIXED_16) return FIXED_16[d.role]
      throw new Error(`paint: no 16 entry for role ${d.role}`)
  }
}

// ---------------------------------------------------------------- none (§12.5)

const SHADE = { read: '░', edit: '▒', run: '▓', fail: '█', talk: '┄' }
const HALF = new Set(['▀', '▄', '▌', '▐'])
const shadeOf = d => (d.role === 'foam' ? '▀' : d.role === 'liquid' ? SHADE[d.kind] : null)

/** A half-block cell holding liquid, foam or marks becomes one texture: a mark wins, else the bottom px's. */
function noneGlyph({ ch, fg, bg }) {
  if (!HALF.has(ch)) return ch
  const pxs = [fg, bg].filter(Boolean)
  const mark = pxs.find(d => d.role === 'mark')
  if (mark) return mark.mark === 'bubble' ? '°' : '~'
  // the bottom px: an upright ▀ cell's bg, otherwise (▄, and the band's ▌ ▐ whose left px is the bottom) its fg
  const order = ch === '▀' ? [bg, fg] : [fg, bg]
  for (const d of order) { const g = d && shadeOf(d); if (g) return g }
  return ch
}

// ---------------------------------------------------------------- the grid

const COLOUR = {
  truecolor: d => hexOf(d.rgb),
  256: d => hexOf(XTERM[index256(d)]),
  16: d => anchor16(index16(d)),
}

/**
 * @param {{ ch: string, fg?: any, bg?: any }[][]} grid
 * @param {Tier} tier
 * @returns {{ ch: string, fg?: string, bg?: string, dim?: boolean }[][]}
 */
export function paint(grid, tier) {
  return grid.map(row => row.map(cell => paintCell(cell, tier)))
}

function paintCell(cell, tier) {
  if (tier === 'none') return { ch: noneGlyph(cell) }
  const colour = COLOUR[tier]
  if (!colour) throw new Error(`paint: unknown tier ${tier}`)
  const { ch, fg, bg } = cell, out = { ch }
  if (fg) out.fg = colour(fg)
  if (bg) out.bg = colour(bg)
  if (tier === '16' && fg && DIM_16.has(fg.role)) out.dim = true
  return out
}
