// Dev-only: prints glasses and bands as truecolor ANSI for evidence. Never imported by the mod (plan.md layout).
//
//   node tools/preview.mjs [--sheet=glasses|states|band|marks|tiers|all] [--session=<fixture index>] [--plain]
//   node tools/preview.mjs --sheet=shelf [--columns=160] [--tier=truecolor|256|16|none] [--all] [--plain]
//     the shelf pane over the prototype's fixture cards (test/fixtures/shelf-cards.mjs), laid out by shelf/layout.mjs
//
// --plain prints glyphs only (no colour), for the .txt beside each .ans. The tiers sheet paints through Paint and
// emits what each tier sends: 38;2 for truecolor, 38;5;n for 256, 30–37 / 90–97 and dim for 16, nothing for none. Sessions come from the structure-only
// fixture test/fixtures/card-sessions.jsonl.
import process from 'node:process'
import { readFileSync } from 'node:fs'
import { picture } from '../hooks/draw/picture.mjs'
import { classify } from '../hooks/core/classify.mjs'
import { seedOf, drawsOf, SHAPE_NAMES, FAMILY_NAMES } from '../hooks/core/seed.mjs'
import { mint } from '../hooks/core/names.mjs'
import { compress } from '../hooks/draw/compress.mjs'
import { rgbOf } from '../hooks/draw/liquid.mjs'
import { outline, SIZES, FOAM_ROOM } from '../hooks/draw/shapes.mjs'
import { paint, XTERM } from '../hooks/draw/paint.mjs'
import { layout, SLOT, GLASS_W } from '../hooks/shelf/layout.mjs'
import { readCard } from '../hooks/core/card.mjs'
import { FILES } from '../test/fixtures/shelf-cards.mjs'

const opt = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]))
const PLAIN = !!opt.plain
const SESSIONS = readFileSync(new URL('../test/fixtures/card-sessions.jsonl', import.meta.url), 'utf8')
  .split('\n').filter(Boolean).map(l => JSON.parse(l))
const session = i => SESSIONS.find(s => s.i === i).layers

// ---------- emit ----------
const sgr = (c, bg) => `${bg ? 48 : 38};2;${c.rgb.join(';')}`
const cellText = c => {
  if (PLAIN || (!c.fg && !c.bg)) return c.ch
  return `\x1b[${[c.fg && sgr(c.fg, false), c.bg && sgr(c.bg, true)].filter(Boolean).join(';')}m${c.ch}\x1b[0m`
}
const dim = s => (PLAIN || !s ? s : `\x1b[2m${s}\x1b[0m`)
const bold = s => (PLAIN ? s : `\x1b[1m${s}\x1b[0m`)
const line = cells => cells.map(cellText).join('')
// ---------- emit painted cells (Paint's '#rrggbb' strings) as each tier would send them ----------
const X256 = new Map(XTERM.map((c, n) => [c && '#' + c.map(v => v.toString(16).padStart(2, '0')).join(''), n]))
const ansi16 = h => { const c = rgbOf(h); return c.reduce((n, v, i) => n + (v ? 1 << i : 0), 0) + (c.some(v => v === 255) ? 8 : 0) }
const painted = (h, bg, tier) => tier === '256' ? `${bg ? 48 : 38};5;${X256.get(h)}`
  : tier === '16' ? `${(bg ? 40 : 30) + (ansi16(h) % 8) + (ansi16(h) >= 8 ? 60 : 0)}` : `${bg ? 48 : 38};2;${rgbOf(h).join(';')}`
const paintedText = (c, tier) => {
  const codes = [c.dim && '2', c.fg && painted(c.fg, false, tier), c.bg && painted(c.bg, true, tier)].filter(Boolean)
  return PLAIN || !codes.length ? c.ch : `\x1b[${codes.join(';')}m${c.ch}\x1b[0m`
}
const paintedLine = (cells, tier) => cells.map(c => paintedText(c, tier)).join('')

const out = []
const say = (s = '') => out.push(s)

/** Lay pictures side by side, bottoms aligned, a caption under each. */
function row(items, gap = 2) {
  const H = Math.max(...items.map(it => it.grid.length))
  const Wd = items.map(it => Math.max(it.grid[0].length, ...(it.caption || []).map(s => [...s].length)))
  const pad = n => ' '.repeat(Math.max(0, n))
  for (let r = 0; r < H; r++) {
    say(items.map((it, i) => {
      const w = it.grid[0].length, lp = Math.floor((Wd[i] - w) / 2), off = H - it.grid.length
      return pad(lp) + (r >= off ? line(it.grid[r - off]) : pad(w)) + pad(Wd[i] - w - lp)
    }).join(pad(gap)))
  }
  const C = Math.max(0, ...items.map(it => (it.caption || []).length))
  for (let j = 0; j < C; j++) {
    say(items.map((it, i) => {
      const s = (it.caption || [])[j] || '', lp = Math.floor((Wd[i] - [...s].length) / 2)
      return pad(lp) + dim(s) + pad(Wd[i] - [...s].length - lp)
    }).join(pad(gap)))
  }
}

// ---------- sheets ----------
async function nameOf(layers, n) {
  const archetype = classify(layers)
  const draws = await drawsOf(await seedOf(`preview-${n}`, 0))
  return { name: mint(draws, archetype), archetype }
}

const sheets = {
  glasses() {
    const i = Number(opt.session ?? 89), layers = session(i)
    say(bold(`Every shape in every family, finished (fixture session ${i}, ${layers.length} layers)`))
    for (const size of ['full', 'glance']) {
      for (const palette of FAMILY_NAMES) {
        say()
        say(bold(`${size} · ${palette}`))
        row(SHAPE_NAMES.map(shape => ({ grid: picture({ layers, shape, palette, size, phase: 'finished' }).grid, caption: [shape] })), size === 'full' ? 2 : 4)
      }
    }
  },
  states() {
    const i = Number(opt.session ?? 40), layers = session(i), half = layers.slice(0, Math.ceil(layers.length / 2))
    const open = { opened: 0, typed: false, counts: [0, 0, 2, 0], spawns: 0, compacted: 0, fixedStreaks: 0 }
    const steps = [
      ['empty', { layers: [], phase: 'empty' }],
      ['pouring, half', { layers: half, phase: 'pouring', open }],
      ['pouring, all', { layers, phase: 'pouring', open }],
      ['typed, no event', { layers, phase: 'pouring', open: { ...open, counts: [0, 0, 0, 0], typed: true } }],
      ['finish 0', { layers, phase: 'finishing', foamStep: 0 }],
      ['foam 1', { layers, phase: 'finishing', foamStep: 1 }],
      ['foam 2', { layers, phase: 'finishing', foamStep: 2 }],
      ['foam 3', { layers, phase: 'finished' }],
    ]
    say(bold(`States: empty, pouring (stream from rim to surface), finish frames 0–3 (fixture session ${i}, ${layers.length} layers)`))
    for (const [shape, palette] of [['pint', 'tavern'], ['coupe', 'berry']]) {
      for (const size of ['glance', 'full']) {
        say()
        say(bold(`${shape} · ${palette} · ${size}`))
        row(steps.map(([caption, s]) => ({ grid: picture({ ...s, shape, palette, size }).grid, caption: [caption] })), size === 'full' ? 2 : 4)
      }
    }
  },
  async band() {
    const i = Number(opt.session ?? 131), layers = session(i), half = layers.slice(0, Math.ceil(layers.length / 2))
    const { name, archetype } = await nameOf(layers, i)
    const open = { opened: 0, typed: false, counts: [0, 1, 0, 0], spawns: 0, compacted: 0, fixedStreaks: 0 }
    say(bold(`The band at 120, 60 and 30 columns (fixture session ${i}, ${layers.length} layers, smoke palette)`))
    for (const columns of [120, 60, 30]) {
      say()
      say(bold(`${columns} columns`))
      say(dim('·'.repeat(columns - 1) + '|'))
      for (const [caption, s] of [
        ['empty', { layers: [], phase: 'empty' }],
        ['pouring, half', { layers: half, phase: 'pouring', open }],
        ['pouring, all', { layers, phase: 'pouring', open }],
        ['finish 0', { layers, phase: 'finishing', foamStep: 0 }],
        ['foam 1', { layers, phase: 'finishing', foamStep: 1 }],
        ['foam 2', { layers, phase: 'finishing', foamStep: 2 }],
        ['finished', { layers, phase: 'finished', name, archetype }],
      ]) {
        const p = picture({ ...s, shape: 'pint', palette: 'smoke', size: 'band', columns })
        say(dim(`${caption}  (Wb ${p.grid[0].length}${p.dropped ? (s.phase === 'finished' ? ', label dropped: the name goes to the bar toast' : ', label dropped') : ''})`))
        p.grid.forEach((r, k) => say(line(r) + (k === 1 && p.label ? ' ' + dim(p.label) : '')))
      }
    }
  },
  marks() {
    const has = layers => [layers.some(l => (l[3] ?? 0) >= 8) && 'fizz', layers.some(l => (l[4] ?? 0) > 0) && 'swirl', layers.some(l => (l[5] ?? 0) > 0) && 'garnish'].filter(Boolean)
    const rungOf = (layers, shape, size) => compress(layers, 2 * outline(shape, size, { glass: {}, wood: {} }).hw.length - FOAM_ROOM, SIZES[size].ppu).rung
    const marked = SESSIONS.filter(s => has(s.layers).some(m => m !== 'garnish'))
    const SH = ['pint', 'highball', 'coupe', 'hurricane', 'tiki', 'flute'], FAM = ['tavern', 'tropic', 'berry', 'orchard', 'smoke']
    say(bold(`Marks on fixture sessions: fizz (8+ spawns in a stretch), swirl (compaction), garnish (a 3+ failure streak fixed)`))
    for (const rung of ['native', 'scale', 'resample']) {
      // one session per mark whose full glass lands on this rung; where no fixture has that mark there, a fixture
      // prefix on the rung with the tally added by hand (captioned "tally added")
      const pick = []
      SESSIONS.forEach((s, k) => { if (!s.shape) s.shape = SH[k % 6] })
      for (const want of ['fizz', 'swirl', 'garnish']) {
        let s = marked.find(s => !pick.includes(s) && has(s.layers).includes(want) && rungOf(s.layers, s.shape, 'full') === rung)
        if (!s) {
          for (const f of SESSIONS) {
            const n = f.layers.findIndex((_, j) => rungOf(f.layers.slice(0, j + 1), f.shape, 'full') === rung && j >= 3)
            if (n < 0) continue
            const layers = f.layers.slice(0, n + 1).map(l => l.slice(0, 3)), at = Math.floor(n / 2)
            const l = [...layers[at], 0, 0, 0]
            if (want === 'fizz') l[3] = 9; else if (want === 'swirl') l[4] = 1; else l[5] = 1
            layers[at] = l
            s = { i: f.i, layers, shape: f.shape, added: true }
            break
          }
        }
        if (s) pick.push(s)
      }
      say()
      say(bold(`full size on the ${rung} rung, glance size beside (its own rung), finished`))
      const items = []
      for (const s of pick) {
        const shape = s.shape, palette = FAM[s.i % 5]
        items.push({ grid: picture({ layers: s.layers, shape, palette, size: 'full', phase: 'finished' }).grid, caption: [has(s.layers).join(' + ') + (s.added ? ' (tally added)' : ''), `${shape} · ${palette}`, `#${s.i}, ${s.layers.length} layers, ${rung}`] })
        items.push({ grid: picture({ layers: s.layers, shape, palette, size: 'glance', phase: 'finished' }).grid, caption: ['glance', rungOf(s.layers, shape, 'glance')] })
      }
      row(items, 2)
      say()
      say(bold('the same sessions on the band (Wb 40), finished'))
      for (const s of pick) {
        const palette = FAM[s.i % 5], spans = compress(s.layers, 73, 2)
        const p = picture({ layers: s.layers, shape: 'pint', palette, size: 'band', phase: 'finished', name: `#${s.i}`, archetype: has(s.layers).join(' + ') })
        p.grid.forEach((r, j) => say(line(r) + (j === 1 ? ' ' + dim(`${p.label} · band ${spans.rung}`) : '')))
      }
    }
    // live: the garnish shows the moment the open stretch fixes a streak; fizz and swirl wait for the seal (R-5)
    const s = marked.find(s => has(s.layers).length >= 2 && s.layers.length >= 4) ?? marked[0]
    const fz = s.layers.findIndex(l => (l[3] ?? 0) >= 8 || (l[4] ?? 0) > 0)
    const base = s.layers.map(l => l.slice(0, 3)), L = [...s.layers[fz].slice(0, 5)], before = base.slice(0, fz)
    const open = { opened: 0, typed: false, counts: [0, 0, 2, 0], spawns: L[3] ?? 0, compacted: L[4] ?? 0, fixedStreaks: 0 }
    const sealed = [...before, [...L, 1]]
    const steps = [
      ['marked stretch open', { layers: before, phase: before.length ? 'pouring' : 'empty', open }],
      ['…and it fixes a streak', { layers: before, phase: 'pouring', open: { ...open, fixedStreaks: 1 } }],
      ['sealed: its marks', { layers: sealed, phase: 'pouring', open: { ...open, counts: [1, 0, 0, 0], spawns: 0, compacted: 0 } }],
      ['finished', { layers: [...sealed, ...base.slice(fz + 1)], phase: 'finished' }],
    ]
    say()
    say(bold(`Live (fixture session ${s.i}, the stretch at layer ${fz + 1} carries ${has([L]).join(' + ')}; other tallies left out; it fixes a streak too)`))
    row(steps.map(([caption, p]) => ({ grid: picture({ ...p, shape: 'pint', palette: 'tavern', size: 'glance' }).grid, caption: [caption] })), 4)
    say()
    for (const [caption, p] of steps) {
      const b = picture({ ...p, shape: 'pint', palette: 'tavern', size: 'band' })
      say(dim(caption))
      b.grid.forEach((r, j) => say(line(r) + (j === 1 && b.label ? ' ' + dim(b.label) : '')))
    }
  },
  async tiers() {
    const i = Number(opt.session ?? 65), base = session(i)
    // fixture 65 has fizz, garnish and talk; one compaction tally is added (layer 11) so a swirl shows too
    const layers = base.map((l, k) => (k === 10 ? [l[0], l[1], l[2], l[3] ?? 0, 1, l[5] ?? 0] : l))
    const { name, archetype } = await nameOf(layers, i)
    const half = layers.slice(0, 12)
    const open = { opened: 0, typed: false, counts: [0, 2, 1, 0], spawns: 0, compacted: 0, fixedStreaks: 0 }
    say(bold(`One glass and one band in all four tiers (fixture session ${i}, ${layers.length} layers, swirl tally added on layer 11)`))
    for (const tier of ['truecolor', '256', '16', 'none']) {
      say()
      say(bold(`${tier}`))
      const glasses = [
        ['full · finished', picture({ layers, shape: 'coupe', palette: 'tropic', size: 'full', phase: 'finished' }).grid],
        ['glance · finished', picture({ layers, shape: 'tiki', palette: 'tavern', size: 'glance', phase: 'finished' }).grid],
        ['glance · pouring', picture({ layers: half, open, shape: 'pint', palette: 'smoke', size: 'glance', phase: 'pouring' }).grid],
      ]
      const H = Math.max(...glasses.map(([, g]) => g.length)), Wd = glasses.map(([c, g]) => Math.max(g[0].length, c.length))
      for (let r = 0; r < H; r++) {
        say(glasses.map(([, g], k) => {
          const off = H - g.length, w = g[0].length, lp = Math.floor((Wd[k] - w) / 2)
          return ' '.repeat(lp) + (r >= off ? paintedLine(paint([g[r - off]], tier)[0], tier) : ' '.repeat(w)) + ' '.repeat(Wd[k] - w - lp)
        }).join('    '))
      }
      say(glasses.map(([c], k) => dim(c.padEnd(Wd[k]))).join('    '))
      for (const [phase, extra] of [['finished', { name, archetype }], ['pouring', { layers: half, open }]]) {
        const p = picture({ layers, shape: 'coupe', palette: 'berry', size: 'band', phase, columns: 100, ...extra })
        paint(p.grid, tier).forEach((r, k) => say(paintedLine(r, tier) + (k === 1 && p.label ? ' ' + dim(p.label) : '')))
      }
    }
  },
}

/** The shelf pane as the seat lays it out (§17): header, then each shelf's glasses, board and labels. */
function shelfSheet() {
  const columns = +(opt.columns ?? 160), tier = opt.tier ?? 'truecolor'
  const skipped = { newer: 0, unreadable: 0 }, cards = []
  for (const [, t] of FILES) { const r = readCard(t); if (r.card) cards.push(r.card); else skipped[r.skip]++ }
  const colour = (s, hex) => (PLAIN || !hex ? s : paintedText({ ch: s, fg: hex }, tier))
  const centre = s => { const l = Math.floor((GLASS_W - s.length) / 2); return ' ' + ' '.repeat(l) + s + ' '.repeat(GLASS_W - s.length - l) + ' ' }
  say(`[shelf preview: fixture cards, ${columns} columns, tier ${tier}${opt.all ? ', all' : ''}]`)
  for (const b of layout(cards, { columns, tier, all: !!opt.all, skipped }).blocks) {
    if (b.type === 'head') {
      say(bold(b.title) + dim('  ' + b.text))
      for (const n of b.notes) say(colour(n, b.notesColour))
      if (b.tally) say(dim(b.tally.slice(0, columns)))
      say()
    } else if (b.type === 'empty') say(dim(b.text))
    else {
      const { glasses, board } = b.draw()
      for (let y = 0; y < b.H; y++) {
        say(glasses.map(g => { const r = y - (b.H - g.length); return ' ' + (r >= 0 ? paintedLine(g[r], tier) : ' '.repeat(GLASS_W)) + ' ' }).join(''))
      }
      say(paintedLine(board, tier))
      say(b.labels.map(l => centre(l.name[0])).join(''))
      say(b.labels.map(l => centre(l.name[1] ?? '')).join(''))
      say(b.labels.map(l => dim(centre(l.archetype))).join(''))
      say()
    }
  }
}
if (opt.sheet === 'shelf') sheets.shelf = shelfSheet

const which = opt.sheet && opt.sheet !== 'all' ? [opt.sheet] : Object.keys(sheets)
for (const [n, s] of which.entries()) {
  if (!sheets[s]) { process.stderr.write(`unknown sheet ${s}; one of ${Object.keys(sheets).join(', ')}, all\n`); process.exit(2) }
  if (n) say()
  await sheets[s]()
}
process.stdout.write(out.join('\n') + '\n')
