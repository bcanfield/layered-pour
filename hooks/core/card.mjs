// Card v1 and pouring-file v1 (spec §16.2, §16.3, §17 "Unknown cards", R-6, B-8).
// Pure: time arrives as ms; local strings use the process's zone through Date.
//
// A glass, as Live holds it and the pouring file stores it:
//   { id, seed, start, shape, palette, owner, heartbeat, sweep?, pour: {layers, open, streaks},
//     archetype?, name? }   (archetype and name are set at the finish, before cardOf)

import { SHAPE_NAMES, FAMILY_NAMES } from './seed.mjs'
import { WORK_KINDS } from './pour.mjs'

const pad = n => String(n).padStart(2, '0')

/** The card and pouring-file id: `<local glass start YYYYMMDDTHHMM>-<seed12>`. Fixed when the glass begins. */
export function idOf(startMs, seed12) {
  const d = new Date(startMs)
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}-${seed12}`
}

/** Local date and minute, `YYYY-MM-DDTHH:MM`. */
function localMinute(ms) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** A v1 layer with its trailing zero tallies dropped (the counts array is always kept). */
function trimmed(layer) {
  const out = [layer[0], layer[1], [...layer[2]], ...layer.slice(3)]
  while (out.length > 3 && out[out.length - 1] === 0) out.pop()
  return out
}

/**
 * The card for a finished glass. Its keys are a closed set: nothing from the glass but the fields
 * listed here can reach it (§1 privacy).
 */
export function cardOf(glass, finishedAtMs) {
  if (glass.pour.open) throw new Error('cardOf: the open stretch is not sealed')
  if (glass.pour.layers.length === 0) throw new Error('cardOf: an empty glass is never carded')
  return {
    format: 'layered-pour/card', v: 1, rules: 1,
    id: glass.id, seed: glass.seed,
    poured: localMinute(finishedAtMs),
    shape: glass.shape, palette: glass.palette,
    archetype: glass.archetype, name: glass.name,
    layers: glass.pour.layers.map(trimmed),
  }
}

/** The card file's text: one line of JSON and a newline. */
export function cardText(card) {
  return JSON.stringify(card) + '\n'
}

const KINDS = new Set([...WORK_KINDS, 'talk'])
const isCount = x => Number.isInteger(x) && x >= 0
const isStr = x => typeof x === 'string' && x.length > 0

/** A stored v1 layer: [kind, events, [r,e,run,f], spawns?, compacted?, fixedStreaks?], tallies non-negative ints, compacted 0|1. */
function isLayer(l) {
  return Array.isArray(l) && l.length >= 3 && l.length <= 6 && KINDS.has(l[0]) && isCount(l[1]) &&
    Array.isArray(l[2]) && l[2].length === 4 && l[2].every(isCount) &&
    l.slice(3).every(isCount) && (l[4] ?? 0) <= 1
}

/**
 * Reads a card file's text. `{card}` for a readable v1 card (in its canonical key order, ready to draw);
 * `{skip: 'newer'}` for a card from a newer mod (counted, never touched); `{skip: 'unreadable'}` for
 * anything else: not JSON, not a card, v < 1, an unknown shape or palette, malformed fields.
 * An archetype name this mod doesn't know is still readable (it is only ever shown as text).
 * @param {string} text
 * @returns {{card: object} | {skip: 'newer' | 'unreadable'}}
 */
export function readCard(text) {
  let c
  try { c = JSON.parse(text) } catch { return { skip: 'unreadable' } }
  if (!c || typeof c !== 'object' || c.format !== 'layered-pour/card' || !Number.isInteger(c.v) || c.v < 1) return { skip: 'unreadable' }
  if (c.v > 1) return { skip: 'newer' }
  const ok = isCount(c.rules) && isStr(c.id) && isStr(c.seed) && typeof c.poured === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(c.poured) &&
    SHAPE_NAMES.includes(c.shape) && FAMILY_NAMES.includes(c.palette) && isStr(c.archetype) && isStr(c.name) &&
    Array.isArray(c.layers) && c.layers.length > 0 && c.layers.every(isLayer)
  if (!ok) return { skip: 'unreadable' }
  const { format, v, rules, id, seed, poured, shape, palette, archetype, name, layers } = c
  return { card: { format, v, rules, id, seed, poured, shape, palette, archetype, name, layers } }
}

// ---------- the pouring file (§16.3, R-6) ----------

/**
 * The pouring file's text for a glass in progress: the only file holding a session id (`owner`).
 * `sweep` is written only once a sweeper has marked the glass.
 */
export function pouringOf(glass) {
  const { layers, open, streaks } = glass.pour
  const f = {
    format: 'layered-pour/pouring', v: 1,
    id: glass.id, seed: glass.seed, start: glass.start, shape: glass.shape, palette: glass.palette,
    owner: glass.owner, heartbeat: glass.heartbeat,
    ...(glass.sweep === undefined ? {} : { sweep: glass.sweep }),
    layers, open, streaks,
  }
  return JSON.stringify(f) + '\n'
}

const isMs = x => Number.isFinite(x) && x >= 0
const isOpen = o => o === null || (!!o && typeof o === 'object' && isMs(o.opened) && typeof o.typed === 'boolean' &&
  Array.isArray(o.counts) && o.counts.length === 4 && o.counts.every(isCount) &&
  isCount(o.spawns) && (o.compacted === 0 || o.compacted === 1) && isCount(o.fixedStreaks))
const isStreaks = s => !!s && typeof s === 'object' && !Array.isArray(s) && Object.values(s).every(n => Number.isInteger(n) && n > 0)

/**
 * Reads a pouring file's text back into the glass it was written from.
 * `{skip: 'newer'}` for a newer mod's file (left alone); `{skip: 'unreadable'}` for anything else.
 * @param {string} text
 * @returns {{glass: object} | {skip: 'newer' | 'unreadable'}}
 */
export function readPouring(text) {
  let f
  try { f = JSON.parse(text) } catch { return { skip: 'unreadable' } }
  if (!f || typeof f !== 'object' || f.format !== 'layered-pour/pouring' || !Number.isInteger(f.v) || f.v < 1) return { skip: 'unreadable' }
  if (f.v > 1) return { skip: 'newer' }
  const ok = isStr(f.id) && isStr(f.seed) && isMs(f.start) && SHAPE_NAMES.includes(f.shape) && FAMILY_NAMES.includes(f.palette) &&
    isStr(f.owner) && isMs(f.heartbeat) && (f.sweep === undefined || isMs(f.sweep)) &&
    Array.isArray(f.layers) && f.layers.every(isLayer) && isOpen(f.open) && isStreaks(f.streaks)
  if (!ok) return { skip: 'unreadable' }
  const { id, seed, start, shape, palette, owner, heartbeat, sweep, layers, open, streaks } = f
  return { glass: { id, seed, start, shape, palette, owner, heartbeat, ...(sweep === undefined ? {} : { sweep }), pour: { layers, open, streaks } } }
}
