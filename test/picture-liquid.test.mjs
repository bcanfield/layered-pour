// §9.4 liquid colour and §9.5 palettes through Picture. Expected colours are worked by hand from §9.4's five steps
// (each step a per-channel linear mix, rounded) and §9.5's hexes; the working is in the comments.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { picture } from '../hooks/draw/picture.mjs'

const rgb = c => c && c.rgb
const glanceHighball = (layers, palette = 'tavern') =>
  picture({ layers, shape: 'highball', palette, size: 'glance', phase: 'pouring' }).grid
// highball glance: interior rows 0–9, interior columns 2–5 (w = 4); the depth cap is 2 × 10 = 20.
const BOTTOM = 9, cols = row => row.slice(2, 6)

test('a 2 px read layer: base, depth, meniscus on its top px, light from the left (tavern, glance highball)', () => {
  // read n=4 is rows 2 = 2 px at 1 px/unit. Base #E0A030 = (224,160,48).
  // py 0: depth ×0.8 -> (179,128,38); col 0 +30% white -> (202,166,103); col 1 +12% -> (188,143,64); last −18% -> (147,105,31)
  // py 1: depth ×0.81 -> (181,130,39); meniscus +10% -> (188,143,61); col 0 -> (208,177,119); col 1 -> (196,156,84); last -> (154,117,50)
  const row = cols(glanceHighball([['read', 4, [4, 0, 0, 0]]])[BOTTOM])
  assert.deepEqual(row.map(c => c.ch), ['▀', '▀', '▀', '▀'])
  assert.deepEqual(row.map(c => rgb(c.fg)), [[208, 177, 119], [196, 156, 84], [188, 143, 61], [154, 117, 50]])
  assert.deepEqual(row.map(c => rgb(c.bg)), [[202, 166, 103], [188, 143, 64], [179, 128, 38], [147, 105, 31]])
  assert.deepEqual(row[2].fg, { rgb: [188, 143, 61], role: 'liquid', kind: 'read', thin: false, family: 'tavern' })
  assert.equal(row[0].fg.edge, 'first')
  assert.equal(row[3].fg.edge, 'last')
  assert.equal(glanceHighball([['read', 4, [4, 0, 0, 0]]])[BOTTOM - 1].slice(2, 6).every(c => c.ch === ' '), true)
})

test('a thin layer mixes 45% toward the family pale before depth, and is 1 px (▄ with no top px)', () => {
  // edit n=1, tavern: (93,184,74) toward talk (207,221,227) by 0.45 -> (144,201,143); depth ×0.8 -> (115,161,114)
  const c = cols(glanceHighball([['edit', 1, [0, 1, 0, 0]]])[BOTTOM])[2]
  assert.equal(c.ch, '▄')
  assert.deepEqual(c.fg, { rgb: [115, 161, 114], role: 'liquid', kind: 'edit', thin: true, family: 'tavern' })
  assert.equal(c.bg, undefined)
})

test('talk is 1 px of the pale, (col + py) odd darkened 8%, and no other step', () => {
  // tavern talk #CFDDE3 = (207,221,227); darkened 8% -> (190,203,209)
  const row = cols(glanceHighball([['talk', 0]])[BOTTOM])
  assert.deepEqual(row.map(c => rgb(c.fg)), [[207, 221, 227], [190, 203, 209], [207, 221, 227], [190, 203, 209]])
  // one px up the dither flips: a talk layer on top of a 1 px thin layer sits at py 1
  const up = cols(glanceHighball([['run', 1, [0, 0, 1, 0]], ['talk', 0]])[BOTTOM])
  assert.deepEqual(up.map(c => rgb(c.fg)), [[190, 203, 209], [207, 221, 227], [190, 203, 209], [207, 221, 227]])
})

test('every family\'s talk pale is exactly §9.5\'s hex', () => {
  const PALE = { tavern: '#CFDDE3', tropic: '#E6F2EE', berry: '#EEE3EA', orchard: '#EDEBD8', smoke: '#D8D4CC' }
  for (const [family, h] of Object.entries(PALE)) {
    const want = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
    assert.deepEqual(rgb(cols(glanceHighball([['talk', 0]], family)[BOTTOM])[0].fg), want, family)
  }
})
