// §10 The compression ladder: raw layers -> px bands for a capacity, bottom up.
// Ported from prototype/layer-cap-compression's compress.mjs (native, scaleInto, resampleInto) with fw = 1,
// and the span each raw layer gets on each rung from prototype/rare-signal-marks' marks.mjs (§11 "Where").
import { rows, isThin } from '../core/pour.mjs'

/** @typedef {{ kind: string, thin: boolean, y0: number, h: number }} Band */
/** @typedef {{ rung: 'native' | 'scale' | 'resample', bands: Band[], spans: [number, number][] }} Compressed */

// A layer's thickness units: rows(n), or 1 for thin and talk (§4.4). Thin and talk stay 1 px at every size.
const unitsOf = (l, ppu) => (l[0] === 'talk' || isThin(l) ? 1 : rows(l[1]) * ppu)
const total = (L, ppu) => L.reduce((a, l) => a + unitsOf(l, ppu), 0)
const spansOf = bands => bands.map(b => /** @type {[number, number]} */ ([b.y0, b.y0 + b.h]))

/** Every raw layer at its px height h[i], bottom up. */
function stack(L, h) {
  const out = []
  let y = 0
  L.forEach((l, i) => { out.push({ kind: l[0], thin: isThin(l), y0: y, h: h[i] }); y += h[i] })
  return out
}

/**
 * Compress raw v1 layers ([kind, n, …], oldest first) into `cap` px at `ppu` px per unit.
 * @param {any[][]} layers
 * @param {number} cap
 * @param {number} ppu
 * @returns {Compressed}
 */
export function compress(layers, cap, ppu) {
  if (total(layers, ppu) <= cap) {
    const bands = stack(layers, layers.map(l => unitsOf(l, ppu)))
    return { rung: 'native', bands, spans: spansOf(bands) }
  }
  if (total(layers, 1) <= cap) {
    const bands = stack(layers, scaleInto(layers, cap, ppu))
    return { rung: 'scale', bands, spans: spansOf(bands) }
  }
  return { rung: 'resample', bands: resampleInto(layers, cap), spans: resampledSpans(layers, cap) }
}

/** Scale to fill: every layer at least 1 px, the spare px shared by native size, largest remainder (ties to the older). */
function scaleInto(L, cap, ppu) {
  const u = L.map(l => unitsOf(l, ppu))
  const U = u.reduce((a, b) => a + b, 0)
  const spare = cap - L.length
  const extra = u.map(x => ((x - 1) * spare) / (U - L.length || 1))
  const h = extra.map(e => 1 + Math.floor(e))
  let left = cap - h.reduce((a, b) => a + b, 0)
  extra.map((e, i) => [e - Math.floor(e), i])
    .sort((a, b) => b[0] - a[0] || a[1] - b[1])
    .forEach(([, i]) => { if (left > 0 && u[i] > 1) { h[i]++; left-- } })
  return h
}

const TIES = ['fail', 'edit', 'run', 'read', 'talk']

/**
 * Resample the raw unit column (1 px per unit, bottom up) into cap px: each px takes the kind holding most of
 * its slice (ties fail > edit > run > read > talk) and is thin only if no thick layer touched its slice. Then the
 * failure guarantee, then neighbouring px of one kind and thinness merge into one band.
 */
function resampleInto(L, cap) {
  const segs = []
  let y = 0
  for (const l of L) { const h = unitsOf(l, 1); segs.push({ l, a: y, b: y + h }); y += h }
  const U = y
  const px = []
  for (let i = 0; i < cap; i++) {
    const a = (i * U) / cap, b = ((i + 1) * U) / cap
    /** @type {Record<string, number>} */
    const w = {}
    let thinOnly = true, failW = 0
    for (const s of segs) {
      const o = Math.min(b, s.b) - Math.max(a, s.a)
      if (o <= 0) continue
      const k = s.l[0]
      w[k] = (w[k] || 0) + o
      if (!isThin(s.l) && k !== 'talk') thinOnly = false
      if (k === 'fail') failW += o
    }
    const k = Object.keys(w).sort((x, z) => w[z] - w[x] || TIES.indexOf(x) - TIES.indexOf(z))[0]
    px.push({ k, thin: thinOnly && k !== 'talk', failW })
  }
  if (L.some(l => l[0] === 'fail') && !px.some(p => p.k === 'fail')) {
    let bi = 0
    px.forEach((p, i) => { if (p.failW > px[bi].failW) bi = i })
    px[bi] = { k: 'fail', thin: false, failW: 1 }
  }
  /** @type {Band[]} */
  const out = []
  px.forEach((p, i) => {
    const last = out[out.length - 1]
    if (last && last.kind === p.k && last.thin === p.thin) last.h++
    else out.push({ kind: p.k, thin: p.thin, y0: i, h: 1 })
  })
  return out
}

/** §11 "Where" on the resample rung: [floor(a·cap/U), max(that + 1, floor(b·cap/U))) for raw unit span [a, b). */
function resampledSpans(L, cap) {
  const u = L.map(l => unitsOf(l, 1))
  const U = u.reduce((a, b) => a + b, 0)
  let y = 0
  return u.map(h => {
    const a = Math.floor((y * cap) / U)
    const b = Math.max(a + 1, Math.floor(((y + h) * cap) / U))
    y += h
    return /** @type {[number, number]} */ ([a, Math.min(b, cap)])
  })
}
