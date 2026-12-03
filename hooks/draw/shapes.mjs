// §9.1–9.3 Shapes and sizes: interior half-width profiles (top row first), bottoms, stems and feet, and the
// outline drawn from them. Ported from prototype/shelf-view's art.mjs (SHAPES, SIZES, the wall half of glass()).

const rep = (v, n) => Array(n).fill(v)
const STEM_G = ['   ││   ', ' ╶─┴┴─╴ ']
const STEM_F = ['       ││       ', '       ││       ', '    ╶──┴┴──╴    ']

/** Interior half-widths per size, the bottom, and the rows drawn under it. */
export const SHAPES = Object.freeze({
  highball: { glance: { hw: rep(2, 10) }, full: { hw: rep(5, 17) }, bottom: 'heavy' },
  pint: { glance: { hw: [3, 3, 3, ...rep(2, 7)] }, full: { hw: [7, 7, 7, 7, ...rep(6, 6), ...rep(5, 6)] }, bottom: 'round' },
  coupe: { glance: { hw: [3, 3, 3, 3, 2, 1], foot: STEM_G }, full: { hw: [7, 7, 7, 7, 7, 7, 7, 6, 5, 4, 3, 2], foot: STEM_F }, bottom: 'round' },
  hurricane: { glance: { hw: [3, 2, 2, 3, 3, 3, 2], foot: STEM_G.slice(1) }, full: { hw: [6, 5, 4, 4, 4, 5, 6, 7, 7, 7, 7, 6, 5], foot: STEM_F.slice(1) }, bottom: 'round' },
  tiki: { glance: { hw: rep(2, 10) }, full: { hw: rep(5, 16) }, bottom: 'tiki' },
  flute: { glance: { hw: rep(2, 9), foot: STEM_G.slice(1) }, full: { hw: rep(3, 16), foot: STEM_F.slice(1) }, bottom: 'round' },
})

/** Glass width in columns and px per thickness unit (§9.3). */
export const SIZES = Object.freeze({ glance: { W: 8, ppu: 1 }, full: { W: 16, ppu: 2 } })

/** px kept free above the liquid for the foam cap, live and finished alike (§9.6). */
export const FOAM_ROOM = 3

const blank = () => ({ ch: ' ' })

/**
 * The outline of a shape at a size: one row of W cells per interior row (walls only, interior blank), then the
 * bottom and the foot. `left` is each interior row's first interior column.
 * @param {string} shape
 * @param {'glance' | 'full'} size
 * @param {{ glass: object, wood: object }} colours
 */
export function outline(shape, size, colours) {
  const S = SHAPES[shape], P = S[size], { W } = SIZES[size], R = P.hw.length, c0 = W / 2
  const tiki = S.bottom === 'tiki'
  const wall = tiki ? colours.wood : colours.glass
  const cell = ch => ({ ch, fg: wall })
  const rows = []
  for (let r = 0; r < R; r++) {
    const hw = P.hw[r], next = r + 1 < R ? P.hw[r + 1] : hw, L = c0 - hw
    const line = Array.from({ length: W }, blank)
    if (tiki) {
      const ridge = r % 4 === 1
      line[L - 1] = cell(ridge ? '█' : '▐')
      line[c0 + hw] = cell(ridge ? '█' : '▌')
      if (ridge && L - 2 >= 0) { line[L - 2] = cell('▐'); line[c0 + hw + 1] = cell('▌') }
    } else {
      line[L - 1] = cell(next < hw ? '╲' : next > hw ? '╱' : '│')
      line[c0 + hw] = cell(next < hw ? '╱' : next > hw ? '╲' : '│')
    }
    rows.push(line)
  }
  const hwB = P.hw[R - 1], a = c0 - hwB - 1, b = c0 + hwB
  const bottom = Array.from({ length: W }, blank)
  for (let i = a; i <= b; i++) {
    bottom[i] = cell(S.bottom === 'tiki' ? '▀' : S.bottom === 'heavy' ? (i === a ? '╘' : i === b ? '╛' : '═') : i === a ? '╰' : i === b ? '╯' : '─')
  }
  rows.push(bottom)
  for (const f of P.foot || []) rows.push([...f].map(ch => (ch === ' ' ? blank() : cell(ch))))
  return { rows, hw: P.hw, left: P.hw.map(hw => c0 - hw) }
}
