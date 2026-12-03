// §12.2–12.5 Paint: a Picture grid of colour descriptors (B-34, B-37) -> cells {ch, fg?, bg?, dim?} per tier.
// Expected values come from the spec's tables and xterm's 256 palette, worked by hand.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paint } from '../hooks/draw/paint.mjs'

const liquid = (kind, extra = {}) => ({ rgb: [1, 2, 3], role: 'liquid', kind, thin: false, family: 'tavern', ...extra })
const GLASS = { rgb: [143, 166, 178], role: 'glass' }
const WOOD = { rgb: [168, 111, 58], role: 'wood' }
const one = (cell, tier) => paint([[cell]], tier)[0][0]

test('truecolor: every descriptor becomes its own rgb as #rrggbb; glyphs and blanks pass through', () => {
  const g = paint([[{ ch: '▀', fg: { ...liquid('read'), rgb: [224, 160, 48] }, bg: { ...liquid('edit'), rgb: [5, 6, 255] } }, { ch: ' ' }, { ch: '│', fg: GLASS }]], 'truecolor')
  assert.deepEqual(g, [[{ ch: '▀', fg: '#e0a030', bg: '#0506ff' }, { ch: ' ' }, { ch: '│', fg: '#8fa6b2' }]])
})

// §12.3, copied cell for cell: [body, highlight, thin body, thin highlight] per kind; talk has no thin.
const TABLE_256 = {
  tavern: { read: [179, 179, 180, 187], edit: [71, 114, 114, 151], run: [68, 110, 110, 152], fail: [167, 174, 174, 181], talk: [253, 255] },
  tropic: { read: [215, 222, 222, 223], edit: [113, 149, 150, 187], run: [38, 80, 116, 152], fail: [203, 210, 211, 217], talk: [255, 255] },
  berry: { read: [182, 183, 182, 189], edit: [98, 140, 140, 182], run: [68, 110, 110, 152], fail: [167, 168, 174, 217], talk: [255, 255] },
  orchard: { read: [185, 222, 186, 223], edit: [107, 150, 150, 187], run: [73, 109, 250, 252], fail: [167, 174, 174, 181], talk: [255, 255] },
  smoke: { read: [180, 187, 181, 187], edit: [65, 108, 144, 250], run: [67, 110, 248, 250], fail: [131, 174, 174, 181], talk: [252, 253] },
}
const CUBE = [0, 95, 135, 175, 215, 255]
/** xterm's own RGB for index n (16–255), as '#rrggbb'. */
const X = n => '#' + (n >= 232 ? Array(3).fill(8 + 10 * (n - 232)) : [CUBE[Math.floor((n - 16) / 36)], CUBE[Math.floor((n - 16) / 6) % 6], CUBE[(n - 16) % 6]])
  .map(v => v.toString(16).padStart(2, '0')).join('')

test('xterm RGB helper agrees with known entries', () => {
  assert.deepEqual([179, 109, 137, 223, 253, 248].map(X), ['#d7af5f', '#87afaf', '#af875f', '#ffd7af', '#dadada', '#a8a8a8'])
})

test('256: each liquid px is its family/kind/thin entry, the body or (column 0) the highlight, as exact xterm RGB', () => {
  for (const [family, kinds] of Object.entries(TABLE_256)) {
    for (const [kind, [body, hi, tBody, tHi]] of Object.entries(kinds)) {
      const at = (thin, edge) => one({ ch: '▄', fg: liquid(kind, { family, thin, ...(edge ? { edge } : {}) }) }, '256').fg
      assert.equal(at(false), X(body), `${family} ${kind}`)
      assert.equal(at(false, 'first'), X(hi), `${family} ${kind} highlight`)
      assert.equal(at(false, 'last'), X(body), `${family} ${kind} last column is body`)
      if (kind !== 'talk') {
        assert.equal(at(true), X(tBody), `${family} ${kind} thin`)
        assert.equal(at(true, 'first'), X(tHi), `${family} ${kind} thin highlight`)
      }
    }
  }
})

test('256: fixed colours: glass 109, tiki wood 137, foam 223 (column 0: 255, last column and bubbly row: 187)', () => {
  assert.equal(one({ ch: '│', fg: GLASS }, '256').fg, X(109))
  assert.equal(one({ ch: '▐', fg: WOOD }, '256').fg, X(137))
  const foam = extra => one({ ch: '▀', fg: { rgb: [241, 223, 184], role: 'foam', ...extra } }, '256').fg
  assert.deepEqual([foam({}), foam({ edge: 'first' }), foam({ edge: 'last' }), foam({ bubbly: true })], [X(223), X(255), X(187), X(187)])
})

test('256: garnish 149 / 230 / 64; band marks ° 255, ∘ 252, ~ 231 with the liquid entry as its bg', () => {
  const garnish = part => one({ ch: '▟', fg: { rgb: [0, 0, 0], role: 'garnish', part } }, '256').fg
  assert.deepEqual(['rind', 'pith', 'darkRind'].map(garnish), [X(149), X(230), X(64)])
  const bandMark = mark => one({ ch: mark, fg: { rgb: [0, 0, 0], role: 'bandMark', mark } }, '256').fg
  assert.deepEqual(['°', '∘'].map(bandMark), [X(255), X(252)])
  assert.deepEqual(one({ ch: '~', fg: { rgb: [255, 255, 255], role: 'bandMark', mark: '~' }, bg: liquid('edit') }, '256'), { ch: '~', fg: X(231), bg: X(71) })
})

test('256: the pour stream and the band tip take their kind\'s body entry', () => {
  assert.equal(one({ ch: '┃', fg: { rgb: [0, 0, 0], role: 'stream', kind: 'run', family: 'smoke' } }, '256').fg, X(67))
  assert.equal(one({ ch: '╸', fg: { rgb: [0, 0, 0], role: 'tip', kind: 'read', family: 'tropic' } }, '256').fg, X(215))
})

test('256: a mark px is recomputed from its liquid\'s flat entry, contrasted (§11) and snapped excluding the 14', () => {
  // bubble on tavern run body 68 (95,135,215): luminance 0.52, so 60% toward white -> (191,207,239) -> 153 (#afd7ff)
  assert.equal(one({ ch: '▄', fg: { rgb: [0, 0, 0], role: 'mark', mark: 'bubble', on: liquid('run') } }, '256').fg, X(153))
  // bubble on tavern talk 253 (218,218,218): luminance 0.85, so 55% toward ink #3B4A63 -> (131,139,153); the nearest
  // entry by redmean is 245, which Raster doesn't give back, so 102 (#878787)
  assert.equal(one({ ch: '▄', fg: { rgb: [0, 0, 0], role: 'mark', mark: 'bubble', on: liquid('talk') } }, '256').fg, X(102))
  // on the highlight column the mark starts from the highlight entry: tavern edit 114 (135,215,135), luminance 0.73,
  // so a swirl is 55% toward ink: (93,137,115), exactly as far from 65 (95,135,95) as from 66 (95,135,135); the
  // lower index wins the tie, as in the prototype's snap256 -> 65 (#5f875f)
  assert.equal(one({ ch: '▀', fg: { rgb: [0, 0, 0], role: 'mark', mark: 'swirl', on: liquid('edit', { edge: 'first' }) } }, '256').fg, X(65))
})

test('256: the table is §12.3\'s rule applied to §9.5: redmean nearest, excluding the 14, highlight = lightened 30%, thin = 45% toward talk', async () => {
  const { snap256 } = await import('../hooks/draw/paint.mjs')
  const { FAMILIES } = await import('../hooks/draw/liquid.mjs')
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
  const lit = c => mix(c, [255, 255, 255], 0.3)
  for (const [family, kinds] of Object.entries(FAMILIES)) {
    for (const [kind, h] of Object.entries(kinds)) {
      const c = hex(h), t = mix(c, hex(kinds.talk), 0.45)
      const want = kind === 'talk' ? [c, lit(c)] : [c, lit(c), t, lit(t)]
      assert.deepEqual(want.map(snap256), TABLE_256[family][kind], `${family} ${kind}`)
    }
  }
})

test('256 and 16: shelf colours: board 94 / ▔ 7 dim, month tag 223 / 15, header notes 179 / 3', () => {
  const at = (role, tier) => one({ ch: 'x', fg: { rgb: [1, 2, 3], role } }, tier)
  assert.deepEqual(['board', 'tag', 'notes'].map(r => at(r, '256').fg), [X(94), X(223), X(179)])
  assert.deepEqual(['board', 'tag', 'notes'].map(r => at(r, '16')), [{ ch: 'x', fg: '#a0a0a0', dim: true }, { ch: 'x', fg: '#ffffff' }, { ch: 'x', fg: '#a0a000' }])
})

// §12.4: index i is a channel at a0 per set bit (1 red, 2 green, 4 blue), ff for the bright 9–15; 0 is black.
const A16 = { 0: '#000000', 1: '#a00000', 2: '#00a000', 3: '#a0a000', 6: '#00a0a0', 7: '#a0a0a0', 10: '#00ff00', 15: '#ffffff' }

test('16: kinds read 3, edit 2, run 6, fail 1, talk 7, in every family, thin alike, as anchor hexes', () => {
  for (const family of Object.keys(TABLE_256)) {
    for (const [kind, n] of [['read', 3], ['edit', 2], ['run', 6], ['fail', 1], ['talk', 7]]) {
      for (const thin of [false, true]) {
        assert.deepEqual(one({ ch: '▀', fg: liquid(kind, { family, thin, edge: 'first' }), bg: liquid(kind, { family, thin }) }, '16'), { ch: '▀', fg: A16[n], bg: A16[n] })
      }
    }
  }
  assert.equal(one({ ch: '┃', fg: { rgb: [0, 0, 0], role: 'stream', kind: 'fail', family: 'berry' } }, '16').fg, A16[1])
  assert.equal(one({ ch: '╸', fg: { rgb: [0, 0, 0], role: 'tip', kind: 'run', family: 'berry' } }, '16').fg, A16[6])
})

test('16: foam 15; glass walls 7 dim; tiki wood 3', () => {
  assert.deepEqual(one({ ch: '▀', fg: { rgb: [0, 0, 0], role: 'foam', edge: 'first' }, bg: liquid('read') }, '16'), { ch: '▀', fg: A16[15], bg: A16[3] })
  assert.deepEqual(one({ ch: '│', fg: GLASS }, '16'), { ch: '│', fg: A16[7], dim: true })
  assert.deepEqual(one({ ch: '█', fg: WOOD }, '16'), { ch: '█', fg: A16[3] })
})

test('16: marks 15, but ANSI 0 on talk (R-3); garnish 10 / 15 / 2; band marks 15 with the liquid as the ~ bg', () => {
  const mark = on => one({ ch: '▄', fg: { rgb: [0, 0, 0], role: 'mark', mark: 'bubble', on } }, '16').fg
  assert.equal(mark(liquid('edit')), A16[15])
  assert.equal(mark(liquid('talk')), A16[0])
  const garnish = part => one({ ch: '▟', fg: { rgb: [0, 0, 0], role: 'garnish', part } }, '16').fg
  assert.deepEqual(['rind', 'pith', 'darkRind'].map(garnish), [A16[10], A16[15], A16[2]])
  assert.deepEqual(one({ ch: '~', fg: { rgb: [0, 0, 0], role: 'bandMark', mark: '~' }, bg: liquid('run') }, '16'), { ch: '~', fg: A16[15], bg: A16[6] })
  assert.deepEqual(one({ ch: '°', fg: { rgb: [0, 0, 0], role: 'bandMark', mark: '°' } }, '16'), { ch: '°', fg: A16[15] })
})

const mk = (mark, on) => ({ rgb: [0, 0, 0], role: 'mark', mark, on })
const FOAM = { rgb: [0, 0, 0], role: 'foam' }

test('none: no colour props; a half-block cell takes its liquid\'s shade, bottom px first', () => {
  const none = cell => one(cell, 'none')
  assert.deepEqual(none({ ch: '▀', fg: liquid('read'), bg: liquid('edit') }), { ch: '▒' }, 'upright: bg is the bottom px')
  assert.deepEqual(none({ ch: '▀', fg: liquid('read') }), { ch: '░' })
  assert.deepEqual(none({ ch: '▄', fg: liquid('run') }), { ch: '▓' })
  assert.deepEqual(none({ ch: '▀', fg: FOAM, bg: liquid('fail') }), { ch: '█' })
  assert.deepEqual(none({ ch: '▀', fg: liquid('talk', { edge: 'first' }) }), { ch: '┄' })
  assert.deepEqual(none({ ch: '▀', fg: FOAM, bg: FOAM }), { ch: '▀' }, 'foam')
  assert.deepEqual(none({ ch: '▀', fg: { ...FOAM, bubbly: true } }), { ch: '▀' })
  assert.deepEqual(none({ ch: '▌', fg: liquid('read'), bg: liquid('edit') }), { ch: '░' }, 'band: fg is the left, bottom px')
  assert.deepEqual(none({ ch: '▐', fg: liquid('edit') }), { ch: '▒' })
})

test('none: bubbles °, swirls ~; walls, garnish, stream, tip and band marks keep their glyphs', () => {
  const none = cell => one(cell, 'none')
  assert.deepEqual(none({ ch: '▀', fg: liquid('read'), bg: mk('bubble', liquid('read')) }), { ch: '°' })
  assert.deepEqual(none({ ch: '▀', fg: mk('swirl', liquid('edit')), bg: liquid('edit') }), { ch: '~' })
  for (const [ch, fg] of [['│', GLASS], ['╰', GLASS], ['█', WOOD], ['▐', WOOD], ['▀', WOOD], ['▟', { rgb: [0, 0, 0], role: 'garnish', part: 'rind' }],
    ['▀', { rgb: [0, 0, 0], role: 'garnish', part: 'pith' }], ['┃', { rgb: [0, 0, 0], role: 'stream', kind: 'read', family: 'tavern' }],
    ['╸', { rgb: [0, 0, 0], role: 'tip', kind: 'read', family: 'tavern' }], ['∘', { rgb: [0, 0, 0], role: 'bandMark', mark: '∘' }]]) {
    assert.deepEqual(none({ ch, fg }), { ch })
  }
  assert.deepEqual(none({ ch: '~', fg: { rgb: [0, 0, 0], role: 'bandMark', mark: '~' }, bg: liquid('run') }), { ch: '~' })
  assert.deepEqual(none({ ch: ' ' }), { ch: ' ' })
})
