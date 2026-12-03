// §9.4–9.6 Colour: palette families, fixed colours, the five liquid steps, foam and the pour stream.
// Ported from prototype/shelf-view's art.mjs (liquidPx, the foam and stream parts of glass(), band's pxAt), with
// colour descriptors { rgb, role, … } instead of per-tier fields (B-7): Paint picks the tier.

/** '#rrggbb' -> [r, g, b]. */
export const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
const WHITE = [255, 255, 255], BLACK = [0, 0, 0]
export const lighten = (c, t) => mix(c, WHITE, t)
export const darken = (c, t) => mix(c, BLACK, t)

/** §9.5 palette families, normative. */
export const FAMILIES = Object.freeze({
  tavern: { read: '#E0A030', edit: '#5DB84A', run: '#3F8FE0', fail: '#E0453A', talk: '#CFDDE3' },
  tropic: { read: '#FFB238', edit: '#9ACD32', run: '#1FB5C8', fail: '#F0386B', talk: '#E6F2EE' },
  berry: { read: '#D9A6E8', edit: '#7A5CC7', run: '#3F7FD6', fail: '#E2343B', talk: '#EEE3EA' },
  orchard: { read: '#E8D25A', edit: '#8FBF3F', run: '#6FA8A0', fail: '#D23C3C', talk: '#EDEBD8' },
  smoke: { read: '#DDB477', edit: '#6E8F55', run: '#6C8CB0', fail: '#BE3C3C', talk: '#D8D4CC' },
})

/** §9.5 fixed colours used by the picture (marks' colours live with the marks). */
export const FIXED = Object.freeze({ glass: rgbOf('#8FA6B2'), wood: rgbOf('#A86F3A'), foam: rgbOf('#F1DFB8') })

export const kindRgb = (family, kind) => rgbOf(FAMILIES[family][kind])

export const WALLS = Object.freeze({ glass: Object.freeze({ rgb: FIXED.glass, role: 'glass' }), wood: Object.freeze({ rgb: FIXED.wood, role: 'wood' }) })

const edgeOf = (col, w) => (col === 0 ? { edge: 'first' } : col === w - 1 ? { edge: 'last' } : {})

/**
 * §9.4 One liquid px of an upright glass: `band` from compress, `py` its height (0 = bottom), `col` its column in
 * an interior row `w` px wide, `cap` = 2 × the shape's rows (the depth scale).
 */
export function liquidPx(family, band, py, col, w, cap) {
  const F = FAMILIES[family]
  const id = { role: 'liquid', kind: band.kind, thin: band.thin, family, ...edgeOf(col, w) }
  let c = rgbOf(F[band.kind])
  if (band.kind === 'talk') return { rgb: (col + py) % 2 ? darken(c, 0.08) : c, ...id }
  if (band.thin) c = mix(c, rgbOf(F.talk), 0.45)
  c = darken(c, 0.2 * (1 - py / cap))
  if (band.h >= 2 && py === band.y0 + band.h - 1) c = lighten(c, 0.1)
  if (col === 0) c = lighten(c, 0.3)
  else if (col === 1 && w > 3) c = lighten(c, 0.12)
  else if (col === w - 1) c = darken(c, 0.18)
  return { rgb: c, ...id }
}

/** §9.6 Foam px `i` above the surface (0, 1 solid; 2 the bubbly row, only where col mod 3 ≠ 2), or null. */
export function foamPx(i, col, w) {
  if (i === 2) return col % 3 === 2 ? null : { rgb: darken(FIXED.foam, 0.05), role: 'foam', bubbly: true }
  const rgb = col === 0 ? lighten(FIXED.foam, 0.4) : col === w - 1 ? darken(FIXED.foam, 0.12) : FIXED.foam
  return { rgb, role: 'foam', ...edgeOf(col, w) }
}

/** §9.6 The pour stream: the open stretch's dominant kind lightened 10%. */
export const streamColour = (family, kind) => ({ rgb: lighten(kindRgb(family, kind), 0.1), role: 'stream', kind, family })

/** §9.7 One liquid px of the band at `x` (0 = bottom, on the left): base, thin mix and depth; talk flat pale. */
export function bandPx(family, band, x, cap) {
  const F = FAMILIES[family]
  const id = { role: 'liquid', kind: band.kind, thin: band.thin, family }
  let c = rgbOf(F[band.kind])
  if (band.kind === 'talk') return { rgb: c, ...id }
  if (band.thin) c = mix(c, rgbOf(F.talk), 0.45)
  return { rgb: darken(c, 0.2 * (1 - x / cap)), ...id }
}

/** §9.7 Band foam px `i` past the surface: 3 px, the third darkened 8%. */
export const bandFoamPx = i => (i === 2 ? { rgb: darken(FIXED.foam, 0.08), role: 'foam', bubbly: true } : { rgb: FIXED.foam, role: 'foam' })

/** §9.7 The band's pour tip: the open stretch's colour. */
export const tipColour = (family, kind) => ({ rgb: kindRgb(family, kind), role: 'tip', kind, family })
