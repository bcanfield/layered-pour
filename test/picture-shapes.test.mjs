// §9.1–9.3 through Picture: every shape's outline at glance and full, walls, bottoms, stems, feet and heights.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { picture } from '../hooks/draw/picture.mjs'

const chars = grid => grid.map(row => row.map(c => c.ch).join(''))
const empty = (shape, size) => picture({ layers: [], shape, palette: 'tavern', size, phase: 'empty' })

// Drawn by hand from §9.2's profiles: │ straight, ╲ ╱ where the next row narrows, ╱ ╲ where it widens.
const OUTLINE = {
  glance: {
    highball: [...Array(10).fill(' │    │ '), ' ╘════╛ '],
    pint: ['│      │', '│      │', '╲      ╱', ...Array(7).fill(' │    │ '), ' ╰────╯ '],
    coupe: ['│      │', '│      │', '│      │', '╲      ╱', ' ╲    ╱ ', '  │  │  ', '  ╰──╯  ', '   ││   ', ' ╶─┴┴─╴ '],
    hurricane: ['╲      ╱', ' │    │ ', ' ╱    ╲ ', '│      │', '│      │', '╲      ╱', ' │    │ ', ' ╰────╯ ', ' ╶─┴┴─╴ '],
    tiki: [' ▐    ▌ ', '▐█    █▌', ' ▐    ▌ ', ' ▐    ▌ ', ' ▐    ▌ ', '▐█    █▌', ' ▐    ▌ ', ' ▐    ▌ ', ' ▐    ▌ ', '▐█    █▌', ' ▀▀▀▀▀▀ '],
    flute: [...Array(9).fill(' │    │ '), ' ╰────╯ ', ' ╶─┴┴─╴ '],
  },
  full: {
    highball: [...Array(17).fill('  │          │  '), '  ╘══════════╛  '],
    pint: [...Array(3).fill('│              │'), '╲              ╱', ...Array(5).fill(' │            │ '), ' ╲            ╱ ',
      ...Array(6).fill('  │          │  '), '  ╰──────────╯  '],
    coupe: [...Array(6).fill('│              │'), '╲              ╱', ' ╲            ╱ ', '  ╲          ╱  ', '   ╲        ╱   ',
      '    ╲      ╱    ', '     │    │     ', '     ╰────╯     ', '       ││       ', '       ││       ', '    ╶──┴┴──╴    '],
    hurricane: [' ╲            ╱ ', '  ╲          ╱  ', '   │        │   ', '   │        │   ', '   ╱        ╲   ', '  ╱          ╲  ',
      ' ╱            ╲ ', '│              │', '│              │', '│              │', '╲              ╱', ' ╲            ╱ ',
      '  │          │  ', '  ╰──────────╯  ', '       ││       ', '    ╶──┴┴──╴    '],
    tiki: Array.from({ length: 16 }, (_, r) => (r % 4 === 1 ? ' ▐█          █▌ ' : '  ▐          ▌  ')).concat('  ▀▀▀▀▀▀▀▀▀▀▀▀  '),
    flute: [...Array(16).fill('    │      │    '), '    ╰──────╯    ', '       ││       ', '    ╶──┴┴──╴    '],
  },
}

for (const size of ['glance', 'full']) {
  for (const [shape, want] of Object.entries(OUTLINE[size])) {
    test(`${shape} at ${size}: the empty glass is §9.2's outline`, () => {
      const { grid, label } = empty(shape, size)
      assert.deepEqual(chars(grid), want)
      assert.equal(label, '')
    })
  }
}

test('§9.3 sizes: glance is 8 wide and at most 12 rows, full is 16 wide and 16–19 rows', () => {
  for (const shape of Object.keys(OUTLINE.full)) {
    const g = empty(shape, 'glance').grid, f = empty(shape, 'full').grid
    assert.ok(g.every(r => r.length === 8) && g.length <= 12, shape)
    assert.ok(f.every(r => r.length === 16) && f.length >= 16 && f.length <= 19, shape)
  }
})

test('walls are glass grey #8FA6B2, the tiki is wood #A86F3A, and blank cells carry no colour', () => {
  for (const shape of Object.keys(OUTLINE.full)) {
    for (const row of empty(shape, 'full').grid) {
      for (const c of row) {
        if (c.ch === ' ') { assert.equal(c.fg, undefined); assert.equal(c.bg, undefined); continue }
        const want = shape === 'tiki' ? { rgb: [0xa8, 0x6f, 0x3a], role: 'wood' } : { rgb: [0x8f, 0xa6, 0xb2], role: 'glass' }
        assert.deepEqual(c.fg, want, `${shape} ${c.ch}`)
      }
    }
  }
})
