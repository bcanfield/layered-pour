// §9.7 the sideways band, its label (R-10) and the narrow-band rule, through Picture.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { picture } from '../hooks/draw/picture.mjs'

const GREY = { rgb: [0x8f, 0xa6, 0xb2], role: 'glass' }
const open = counts => ({ opened: 0, typed: false, counts, spawns: 0, compacted: 0, fixedStreaks: 0 })
const band = extra => picture({ layers: [], shape: 'coupe', palette: 'tavern', size: 'band', phase: 'empty', ...extra })
const chars = row => row.map(c => c.ch).join('')
const liquid = (rgb, kind, thin = false) => ({ rgb, role: 'liquid', kind, thin, family: 'tavern' })

test('band at 80 columns, pouring: bottom on the left, ▌ cells, depth along the band, talk flat, ╸ tip one cell past', () => {
  // label "pouring · running" is 17 long: Wb = min(40, 80 − 1 − 17) = 40; capacity 2 × 38 = 76 (73 of liquid)
  // read n=4 -> 4 px (x 0–3), talk 1 px (x 4); surface at x 5, so the tip sits in cell ceil(5 / 2) = 3.
  // read (224,160,48) darkened 0.2 × (1 − x/76): x0 (179,128,38), x1 (180,128,39), x2 (180,129,39), x3 (181,129,39)
  const { grid, label, dropped } = band({ layers: [['read', 4, [4, 0, 0, 0]], ['talk', 0]], phase: 'pouring', open: open([0, 0, 3, 0]), columns: 80 })
  assert.equal(label, 'pouring · running')
  assert.equal(dropped, false)
  assert.equal(grid.length, 3)
  assert.equal(chars(grid[0]), '╭' + '─'.repeat(38) + '╴')
  assert.equal(chars(grid[1]), '▐▌▌▌╸' + ' '.repeat(35))
  assert.equal(chars(grid[2]), '╰' + '─'.repeat(38) + '╴')
  assert.ok([...grid[0], ...grid[2], grid[1][0]].every(c => JSON.stringify(c.fg) === JSON.stringify(GREY)))
  assert.deepEqual(grid[1].slice(1, 5), [
    { ch: '▌', fg: liquid([179, 128, 38], 'read'), bg: liquid([180, 128, 39], 'read') },
    { ch: '▌', fg: liquid([180, 129, 39], 'read'), bg: liquid([181, 129, 39], 'read') },
    { ch: '▌', fg: liquid([207, 221, 227], 'talk') },
    { ch: '╸', fg: { rgb: [63, 143, 224], role: 'tip', kind: 'run', family: 'tavern' } },
  ])
  assert.deepEqual(grid[1][39], { ch: ' ' })
})

const FINISHED = { layers: [['edit', 8, [0, 8, 0, 0]]], phase: 'finished', name: 'The Amber Lantern', archetype: 'sunrise' }

test('band at 30 columns, finished: the 27-long label leaves under 20, so it drops and the band takes the row', () => {
  // 30 − 1 − 27 = 2 < 20: label dropped, Wb = min(40, 30) = 30; capacity 56. edit n=8 -> 4 px; foam x 4–6, x6 −8%.
  // edit (93,184,74) darkened 0.2 × (1 − x/56): x0 (74,147,59), x1 (75,148,59), x2 (75,149,60), x3 (75,149,60)
  const { grid, label, dropped } = band({ ...FINISHED, columns: 30 })
  assert.equal(label, '')
  assert.equal(dropped, true)
  assert.ok(grid.every(row => row.length === 30))
  assert.equal(chars(grid[1]), '▐▌▌▌▌' + ' '.repeat(25))
  const foam = { rgb: [241, 223, 184], role: 'foam' }
  assert.deepEqual(grid[1].slice(1, 5), [
    { ch: '▌', fg: liquid([74, 147, 59], 'edit'), bg: liquid([75, 148, 59], 'edit') },
    { ch: '▌', fg: liquid([75, 149, 60], 'edit'), bg: liquid([75, 149, 60], 'edit') },
    { ch: '▌', fg: foam, bg: foam },
    { ch: '▌', fg: { rgb: [222, 205, 169], role: 'foam', bubbly: true } },
  ])
})

test('band at 80 and 120 columns, finished: the label is <Name> · <archetype>, the band 40, no tip', () => {
  for (const columns of [80, 120]) {
    const { grid, label, dropped } = band({ ...FINISHED, columns, open: open([1, 0, 0, 0]) })
    assert.equal(label, 'The Amber Lantern · sunrise')
    assert.equal(dropped, false)
    assert.ok(grid.every(row => row.length === 40))
    assert.ok(!grid[1].some(c => c.ch === '╸'))
  }
})

test('the narrow rule\'s threshold: Wb = columns − 1 − L when that is at least 20', () => {
  const pour = columns => band({ layers: [['read', 4, [4, 0, 0, 0]]], phase: 'pouring', open: open([1, 0, 0, 0]), columns })
  assert.deepEqual([pour(38).grid[0].length, pour(38).label], [20, 'pouring · reading'])
  assert.deepEqual([pour(37).grid[0].length, pour(37).label, pour(37).dropped], [37, '', true])
  assert.deepEqual([pour(59).grid[0].length, pour(59).label], [40, 'pouring · reading'])
  assert.equal(band({ columns: 30 }).grid[0].length, 30) // an empty label takes no room
  assert.equal(band({}).grid[0].length, 40) // no columns given: room assumed
})

test('label words (R-10): empty while empty or finishing, pouring · <kind word>, the name once finished', () => {
  const L = extra => band({ layers: [['read', 4, [4, 0, 0, 0]]], columns: 120, ...extra }).label
  assert.equal(L({ phase: 'empty' }), '')
  assert.equal(L({ phase: 'finishing', foamStep: 2 }), '')
  const words = { read: 'reading', edit: 'editing', run: 'running', fail: 'failure' }
  Object.entries(words).forEach(([k, w], i) => {
    const counts = [0, 0, 0, 0]; counts[i] = 1
    assert.equal(L({ phase: 'pouring', open: open(counts) }), `pouring · ${w}`, k)
  })
  // no event in the open stretch: a typed prompt is talk; between stretches, the last sealed layer's kind
  assert.equal(L({ phase: 'pouring', open: { ...open([0, 0, 0, 0]), typed: true } }), 'pouring · talk')
  assert.equal(L({ phase: 'pouring' }), 'pouring · reading')
  // every size carries the label, so the pane can show it under the full glass
  assert.equal(picture({ ...FINISHED, shape: 'flute', palette: 'berry', size: 'full' }).label, 'The Amber Lantern · sunrise')
})

test('band foam steps 1–3 raise the foam a px at a time; empty draws the outline only', () => {
  const at = n => chars(band({ ...FINISHED, phase: 'finishing', foamStep: n, columns: 120 }).grid[1]).slice(0, 6)
  assert.deepEqual([0, 1, 2, 3].map(at), ['▐▌▌   ', '▐▌▌▌  ', '▐▌▌▌  ', '▐▌▌▌▌ '])
  assert.equal(chars(band({ ...FINISHED, phase: 'empty' }).grid[1]), '▐' + ' '.repeat(39))
})
