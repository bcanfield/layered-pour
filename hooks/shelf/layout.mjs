// The Shelf layout module (§17): readable cards + body columns + tier + all -> blocks the pane draws top to bottom.
// Ported from prototype/shelf-view's shelf.mjs (layout, wrap, BOARD, TAG); glasses draw through Picture + Paint.
//
//   layout(cards, { columns, tier, all, skipped }) -> { blocks, per }
//     blocks[0]  { type: 'head', h, title, text, notes, notesColour, tally }
//     then       { type: 'empty', h, text } on an empty shelf, else one { type: 'row', … } per shelf:
//                h (rows the block takes), H (glass rows), ids, labels [{ name: [l1, l2?], archetype }],
//                tags (the month tag under each glass, or null), and a lazy draw() -> { glasses, board }
//   mounted(blocks, scroll) -> which blocks lie within one window above and below scroll.offset
//   wrap(name) -> the name's two 16-column lines
import { picture } from '../draw/picture.mjs'
import { paint } from '../draw/paint.mjs'
import { SHAPES } from '../draw/shapes.mjs'
import { rgbOf } from '../draw/liquid.mjs'
import { drawsRaster } from '../core/tier.mjs'

export const GLASS_W = 16, SLOT = 18
const SMALL = new Set(['splash', 'neat'])
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthOf = poured => `${MONTHS[+poured.slice(5, 7) - 1]} ${poured.slice(0, 4)}`

/** §9.5 shelf colours as descriptors; Paint picks the tier's value (B-44). */
const BOARD = { rgb: rgbOf('#6B4A2E'), role: 'board' }
const TAG = { rgb: rgbOf('#EEDDBB'), role: 'tag' }
const NOTES = { rgb: rgbOf('#D0A040'), role: 'notes' }

/** A descriptor's painted fg in a tier (undefined in none). */
const painted = (d, tier) => paint([[{ ch: ' ', fg: d }]], tier)[0][0].fg

/** One board cell, and a month-tag cell: ▀ wood in truecolor and 256, ▔ in 16 and none; the tag cream on wood. */
function boardCell(tier) {
  const plank = drawsRaster(tier)
  return paint([[{ ch: plank ? '▀' : '▔', fg: BOARD }]], tier)[0][0]
}
function tagCell(ch, tier) {
  const plank = drawsRaster(tier)
  return paint([[plank ? { ch, fg: TAG, bg: BOARD } : { ch, fg: TAG }]], tier)[0][0]
}

/** A full glass's rows from the shape table alone: the garnish row (kept for every glass), body, bottom, foot. */
export const heightOf = shape => 1 + SHAPES[shape].full.hw.length + 1 + (SHAPES[shape].full.foot || []).length

/** The name wrapped at word breaks into at most two lines of `w`, with … when it still doesn't fit. */
export function wrap(name, w = GLASS_W) {
  const lines = []
  let line = ''
  for (const word of name.split(' ')) {
    if (!line) line = word
    else if ((line + ' ' + word).length <= w) line += ' ' + word
    else { lines.push(line); line = word }
  }
  if (line) lines.push(line)
  if (lines.length > 2) lines.splice(1, lines.length, lines.slice(1).join(' '))
  return lines.map(l => (l.length > w ? l.slice(0, w - 1) + '…' : l))
}

/** Each card's painted drawing, for the session, by id and tier (§17): a card never changes. */
const drawn = new Map()
function glassOf(card, tier) {
  const key = `${card.id}|${tier}`
  let out = drawn.get(key)
  if (!out) {
    const { grid } = picture({ layers: card.layers, shape: card.shape, palette: card.palette, size: 'full', phase: 'finished', name: card.name, archetype: card.archetype })
    out = paint(grid, tier)
    drawn.set(key, out)
  }
  return out
}

const newestFirst = (a, b) => (a.poured !== b.poured ? (a.poured < b.poured ? 1 : -1) : a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/**
 * @param {object[]} cards readable cards (readCard's form), any order
 * @param {{ columns: number, tier: 'truecolor' | '256' | '16' | 'none', all?: boolean, skipped?: { newer?: number, unreadable?: number } }} o
 */
export function layout(cards, { columns, tier, all = false, skipped = {} }) {
  const per = Math.max(1, Math.floor(columns / SLOT))
  const sorted = [...cards].sort(newestFirst)
  const shown = all ? sorted : sorted.filter(c => !SMALL.has(c.archetype))
  const folded = sorted.length - shown.length

  let text = plural(sorted.length, 'glass', 'glasses')
  if (sorted.length) text += ` since ${monthOf(sorted.at(-1).poured)}`
  if (folded) text += ` · ${folded} small pours folded · /shelf all`
  const notes = []
  if (skipped.newer) notes.push(`${plural(skipped.newer, 'card', 'cards')} from a newer Layered Pour not shown · update the mod to see ${skipped.newer === 1 ? 'it' : 'them'}`)
  if (skipped.unreadable) notes.push(`${plural(skipped.unreadable, 'unreadable file', 'unreadable files')} in cards/ ignored`)
  const counts = new Map()
  for (const c of sorted) counts.set(c.archetype, (counts.get(c.archetype) ?? 0) + 1)
  const tally = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([k, n]) => `${k} ${n}`).join(' · ')
  const blocks = [{ type: 'head', h: 1 + notes.length + (tally ? 1 : 0) + 1, title: 'Layered Pour', text, notes, notesColour: painted(NOTES, tier), tally }]
  if (!sorted.length) {
    blocks.push({ type: 'empty', h: 1, text: 'No glasses yet. Each session you finish pours one here.' })
    return { blocks, per }
  }

  let month = null
  for (let i = 0; i < shown.length; i += per) {
    const row = shown.slice(i, i + per)
    const H = Math.max(...row.map(c => heightOf(c.shape)))
    const tags = row.map(c => {
      const m = monthOf(c.poured)
      if (m === month) return null
      month = m
      return ` ${m} `
    })
    const draw = () => {
      const board = Array.from({ length: row.length * SLOT }, () => boardCell(tier))
      tags.forEach((tag, j) => tag && [...tag].forEach((ch, k) => { board[j * SLOT + 1 + k] = tagCell(ch, tier) }))
      return { glasses: row.map(c => glassOf(c, tier)), board }
    }
    blocks.push({
      type: 'row', h: H + 1 + 3 + 1, H, ids: row.map(c => c.id), tags, draw,
      labels: row.map(c => ({ name: wrap(c.name), archetype: c.archetype })),
    })
  }
  return { blocks, per }
}

/** Which blocks to mount: those within one window above and below the scroll offset (§17). */
export function mounted(blocks, { offset, bodyRows }) {
  const lo = offset - bodyRows, hi = offset + 2 * bodyRows
  let top = 0
  return blocks.map(b => {
    const t = top
    top += b.h
    return t + b.h > lo && t < hi
  })
}
