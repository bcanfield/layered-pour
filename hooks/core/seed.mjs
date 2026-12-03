// The Seed module (spec §6, §8, R-1, B-3): the glass seed and its four draws.
// sha256 comes from globalThis.crypto.subtle, which the hooks environment and Node 24 both
// provide, so the draws are async. The only users of sha256 in the mod.

/** @typedef {'highball'|'pint'|'coupe'|'hurricane'|'tiki'|'flute'} Shape */
/** @typedef {'tavern'|'tropic'|'berry'|'orchard'|'smoke'} Family */

/** @type {readonly Shape[]} */
export const SHAPE_NAMES = Object.freeze(['highball', 'pint', 'coupe', 'hurricane', 'tiki', 'flute'])
/** @type {readonly Family[]} */
export const FAMILY_NAMES = Object.freeze(['tavern', 'tropic', 'berry', 'orchard', 'smoke'])

/** @param {string} text @returns {Promise<DataView>} */
async function sha256(text) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return new DataView(buf)
}

/**
 * The glass seed: the first 12 lowercase hex chars (48 bits) of sha256(sessionId + ":" + glassStartMs).
 * @param {string} sessionId @param {number} startMs @returns {Promise<string>}
 */
export async function seedOf(sessionId, startMs) {
  const d = await sha256(`${sessionId}:${startMs}`)
  let hex = ''
  for (let i = 0; i < 6; i++) hex += d.getUint8(i).toString(16).padStart(2, '0')
  return hex
}

/**
 * The seed's independent draws, each from its own salted digest: the shape and palette family
 * (names), and the name's adjective and noun indexes (for mint()).
 * @param {string} seed12
 * @returns {Promise<{shape: Shape, palette: Family, adj: number, noun: number}>}
 */
export async function drawsOf(seed12) {
  const [s, p, n] = await Promise.all(['shape', 'palette', 'name'].map(salt => sha256(`layered-pour/${salt}:${seed12}`)))
  return {
    shape: SHAPE_NAMES[s.getUint32(0) % SHAPE_NAMES.length],
    palette: FAMILY_NAMES[p.getUint32(0) % FAMILY_NAMES.length],
    adj: n.getUint32(0) % 24,
    noun: n.getUint32(4) % 64,
  }
}
