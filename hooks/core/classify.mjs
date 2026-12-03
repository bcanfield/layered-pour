// The archetype (spec §7): classify a finished glass once, from its raw v1 layers, first match
// wins. Ported from prototype/archetype-classifier classify.mjs with its default thresholds.
import { rows, WORK_KINDS } from './pour.mjs'

/** @typedef {'neat'|'splash'|'shooter'|'murky'|'long pour'|'sunrise'|'pousse-café'|'highball'|'black & tan'} Archetype */

const T = {
  neat: 0.5,       // talk holds at least this share of all rows
  splash: 2,       // at most this many rows tall
  shooter: 6,      // at most this many rows tall
  murkyFail: 0.1,  // fail holds at least this share of the work rows
  long: 60,        // at least this many rows tall
  drift: 0.2,      // edit+run sit this much higher in the glass than read
  mixedShare: 0.15,    // pousse-café: 3+ kinds each at least this share of the work...
  churn: 0.8,      // ...or 3+ kinds and the kind changing at this rate between work layers
  principal: 0.2,  // highball: every kind but one under this share of the work
}
const WORK = WORK_KINDS

/** @param {Array<[string, number, ...unknown[]]>} layers */
function features(layers) {
  /** @type {Record<string, number>} */
  const R = { read: 0, edit: 0, run: 0, fail: 0, talk: 0 }
  let H = 0
  for (const [k, n] of layers) { R[k] += rows(n); H += rows(n) }
  const work = layers.filter(L => L[0] !== 'talk')
  const workRows = H - R.talk
  let changes = 0
  for (let i = 1; i < work.length; i++) if (work[i][0] !== work[i - 1][0]) changes++
  // height-weighted mean position (0 = bottom, 1 = top) of a set of kinds
  let y = 0
  const mid = layers.map(([, n]) => { const m = (y + rows(n) / 2) / H; y += rows(n); return m })
  /** @param {string[]} ks */
  const pos = ks => {
    let a = 0, w = 0
    layers.forEach(([k, n], i) => { if (ks.includes(k)) { a += mid[i] * rows(n); w += rows(n) } })
    return w ? a / w : null
  }
  const pr = pos(['read']), pm = pos(['edit', 'run'])
  const share = Object.fromEntries(WORK.map(k => [k, workRows ? R[k] / workRows : 0]))
  return {
    height: H,
    talkShare: R.talk / H,
    failShare: share.fail,
    churn: work.length > 1 ? changes / (work.length - 1) : 0,
    kinds: WORK.filter(k => R[k] > 0).length,
    principal: WORK.filter(k => share[k] >= T.principal).length,
    mixedKinds: WORK.filter(k => share[k] >= T.mixedShare).length,
    drift: pr != null && pm != null ? pm - pr : 0,
  }
}

/** @type {Array<[Archetype, (f: ReturnType<typeof features>) => boolean]>} */
const RULES = [
  ['neat', f => f.talkShare >= T.neat],
  ['splash', f => f.height <= T.splash],
  ['shooter', f => f.height <= T.shooter],
  ['murky', f => f.failShare >= T.murkyFail],
  ['long pour', f => f.height >= T.long],
  ['sunrise', f => f.drift >= T.drift],
  ['pousse-café', f => f.mixedKinds >= 3 || (f.kinds >= 3 && f.churn >= T.churn)],
  ['highball', f => f.principal <= 1],
  ['black & tan', () => true],
]

/** The nine stored strings, in rule order. */
export const ARCHETYPES = Object.freeze(RULES.map(r => r[0]))

/**
 * The archetype of a finished glass from its raw (uncompressed) v1 layers, which must be non-empty.
 * @param {Array<[string, number, ...unknown[]]>} layers @returns {Archetype}
 */
export function classify(layers) {
  const f = features(layers)
  return /** @type {[Archetype, unknown]} */ (RULES.find(r => r[1](f)))[0]
}
