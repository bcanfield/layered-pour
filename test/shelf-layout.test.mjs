// §17 /shelf layout: header, order, folding, slots, labels, month tags, board, heights, the mounted window.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layout, wrap, mounted, SLOT } from '../hooks/shelf/layout.mjs'
import { readCard } from '../hooks/core/card.mjs'
import { FILES } from './fixtures/shelf-cards.mjs'

// The prototype fixture: 12 readable cards (2 neat, 2 splash), 1 newer, 1 unreadable.
const read = FILES.map(([, t]) => readCard(t))
const CARDS = read.filter(r => 'card' in r).map(r => r.card)
const SKIPPED = { newer: 1, unreadable: 1 }
const head = out => out.blocks[0]
const rows = out => out.blocks.filter(b => b.type === 'row')
const card = (id, poured, over = {}) => ({ ...CARDS[1], id, poured, ...over })

test('the header counts every readable card, folded ones too, since the oldest card\'s month', () => {
  const h = head(layout(CARDS, { columns: 160, tier: 'truecolor', skipped: SKIPPED }))
  assert.equal(h.title, 'Layered Pour')
  assert.equal(h.text, '12 glasses since Nov 2026 · 4 small pours folded · /shelf all')
})

test('/shelf all shows the small pours in place and drops the fold note', () => {
  const out = layout(CARDS, { columns: 160, tier: 'truecolor', all: true, skipped: SKIPPED })
  assert.equal(head(out).text, '12 glasses since Nov 2026')
  assert.equal(rows(out).flatMap(r => r.ids).length, 12)
})

test('one glass reads "1 glass"; no fold note when nothing is small', () => {
  const h = head(layout([CARDS[1]], { columns: 160, tier: 'truecolor' }))
  assert.equal(h.text, '1 glass since Nov 2026')
})

test('amber notes only when needed, singular and plural', () => {
  assert.deepEqual(head(layout(CARDS, { columns: 160, tier: 'truecolor' })).notes, [])
  assert.deepEqual(head(layout(CARDS, { columns: 160, tier: 'truecolor', skipped: SKIPPED })).notes, [
    '1 card from a newer Layered Pour not shown · update the mod to see it',
    '1 unreadable file in cards/ ignored',
  ])
  assert.deepEqual(head(layout(CARDS, { columns: 160, tier: 'truecolor', skipped: { newer: 3, unreadable: 2 } })).notes, [
    '3 cards from a newer Layered Pour not shown · update the mod to see them',
    '2 unreadable files in cards/ ignored',
  ])
})

test('the notes are amber #D0A040 in truecolor, 179 in 256, 3 in 16, uncoloured in none', () => {
  const colour = tier => head(layout(CARDS, { columns: 160, tier, skipped: SKIPPED })).notesColour
  assert.equal(colour('truecolor'), '#d0a040')
  assert.equal(colour('256'), '#d7af5f')
  assert.equal(colour('16'), '#a0a000')
  assert.equal(colour('none'), undefined)
})

test('the tally covers every readable card, by count descending', () => {
  const h = head(layout(CARDS, { columns: 160, tier: 'truecolor' }))
  assert.equal(h.tally, 'highball 2 · neat 2 · splash 2 · sunrise 2 · black & tan 1 · murky 1 · pousse-café 1 · shooter 1')
})

test('an empty shelf says so', () => {
  const out = layout([], { columns: 160, tier: 'truecolor' })
  assert.equal(head(out).text, '0 glasses')
  assert.deepEqual(out.blocks.slice(1).map(b => [b.type, b.text]), [['empty', 'No glasses yet. Each session you finish pours one here.']])
})

test('a shelf holds max(1, floor(bodyColumns / 18)) glasses, every shelf full', () => {
  const per = c => layout(CARDS, { columns: c, tier: 'truecolor', all: true }).per
  assert.deepEqual([per(10), per(35), per(36), per(60), per(160)], [1, 1, 2, 3, 8])
  assert.deepEqual(rows(layout(CARDS, { columns: 60, tier: 'truecolor', all: true })).map(r => r.ids.length), [3, 3, 3, 3])
})

test('newest first by poured, the later id first on a tie', () => {
  const cs = [card('20261101T0900-aaaaaaaaaaaa', '2026-11-02T10:00'), card('20261101T0800-bbbbbbbbbbbb', '2026-11-03T10:00'),
    card('20261101T0700-cccccccccccc', '2026-11-02T10:00')]
  assert.deepEqual(rows(layout(cs, { columns: 160, tier: 'truecolor' }))[0].ids,
    ['20261101T0800-bbbbbbbbbbbb', '20261101T0900-aaaaaaaaaaaa', '20261101T0700-cccccccccccc'])
  const shown = rows(layout(CARDS, { columns: 160, tier: 'truecolor' })).flatMap(r => r.ids)
  assert.deepEqual(shown.slice(0, 3), ['20261202T1530-f88e5a70e9a2', '20261201T0941-5f62d8576fb2', '20261127T1012-8f99553baa1f'])
  assert.equal(shown.length, 8)
})

test('a name wraps at word breaks into two 16-column lines, with … when it still does not fit', () => {
  assert.deepEqual(wrap('The Bitter Tavern'), ['The Bitter', 'Tavern'])
  assert.deepEqual(wrap('The Harbour Lighthouse'), ['The Harbour', 'Lighthouse'])
  assert.deepEqual(wrap('The Slow'), ['The Slow'])
  assert.deepEqual(wrap('The Incomprehensible Lighthouse Keeper'), ['The', 'Incomprehensibl…'])
  assert.deepEqual(wrap('The Amber Lighthouse Keeper'), ['The Amber', 'Lighthouse Keep…'])
})

test('labels: the wrapped name, then the archetype', () => {
  const r = rows(layout(CARDS, { columns: 160, tier: 'truecolor' }))[0]
  assert.deepEqual(r.labels[0], { name: ['The Bitter', 'Tavern'], archetype: 'murky' })
})

test('a month tag sits on the board under the newest glass of each month', () => {
  const rs = rows(layout(CARDS, { columns: 54, tier: 'truecolor' }))
  assert.deepEqual(rs.map(r => r.tags), [[' Dec 2026 ', null, ' Nov 2026 '], [null, null, null], [null, null]])
  const board = rs[0].draw().board
  assert.equal(board.length, 3 * SLOT)
  assert.equal(board.slice(1, 11).map(c => c.ch).join(''), ' Dec 2026 ')
  assert.deepEqual(board[1], { ch: ' ', fg: '#eeddbb', bg: '#6b4a2e' })
  assert.deepEqual(board[0], { ch: '▀', fg: '#6b4a2e' })
  assert.equal(board.slice(37, 47).map(c => c.ch).join(''), ' Nov 2026 ')
})

test('the board is ▀ wood in truecolor and 256, ▔ in 16 (7 dim) and none; the tag is cream on wood, 15 in 16', () => {
  const at = (tier, x) => rows(layout(CARDS, { columns: 54, tier }))[0].draw().board[x]
  assert.deepEqual(at('256', 0), { ch: '▀', fg: '#875f00' })
  assert.deepEqual(at('256', 1), { ch: ' ', fg: '#ffd7af', bg: '#875f00' })
  assert.deepEqual(at('16', 0), { ch: '▔', fg: '#a0a0a0', dim: true })
  assert.deepEqual(at('16', 2), { ch: 'D', fg: '#ffffff' })
  assert.deepEqual(at('none', 0), { ch: '▔' })
  assert.deepEqual(at('none', 2), { ch: 'D' })
})

test('each glass is the finished full picture, painted in the tier, cached by id and tier', () => {
  const r = rows(layout(CARDS, { columns: 54, tier: 'truecolor' }))[0]
  const { glasses } = r.draw()
  assert.equal(glasses.length, 3)
  for (const g of glasses) for (const line of g) assert.equal(line.length, 16)
  assert.ok(glasses[0].flat().some(c => c.fg === '#f1dfb8' || c.bg === '#f1dfb8'), 'foam-capped')
  assert.strictEqual(r.draw().glasses[0], glasses[0])
  const again = rows(layout(CARDS, { columns: 160, tier: 'truecolor' }))[0].draw().glasses[0]
  assert.strictEqual(again, glasses[0])
  assert.notStrictEqual(rows(layout(CARDS, { columns: 54, tier: '256' }))[0].draw().glasses[0], glasses[0])
})

test('a row\'s height comes from the shape table alone and holds every glass', () => {
  for (const r of rows(layout(CARDS, { columns: 54, tier: 'truecolor', all: true }))) {
    const { glasses } = r.draw()
    assert.ok(glasses.every(g => g.length <= r.H), `${r.H}`)
    assert.equal(r.h, r.H + 1 + 3 + 1)
  }
  // tiki 16 rows + bottom, plus the garnish row kept for every glass
  const tiki = rows(layout([CARDS[11]], { columns: 54, tier: 'truecolor' }))[0]
  assert.equal(tiki.H, 18)
  const coupe = rows(layout([card('20261101T0900-aaaaaaaaaaaa', '2026-11-02T10:00', { shape: 'coupe' })], { columns: 54, tier: 'truecolor' }))[0]
  assert.equal(coupe.H, 1 + 12 + 1 + 3)
})

test('only rows within one window above and below the scroll offset are mounted', () => {
  const blocks = [{ h: 3 }, { h: 10 }, { h: 10 }, { h: 10 }, { h: 10 }, { h: 10 }]
  // tops 0, 3, 13, 23, 33, 43; window [offset - rows, offset + 2 rows]
  assert.deepEqual(mounted(blocks, { offset: 0, bodyRows: 10 }), [true, true, true, false, false, false])
  assert.deepEqual(mounted(blocks, { offset: 33, bodyRows: 10 }), [false, false, false, true, true, true])
})
