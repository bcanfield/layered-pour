import { expect, mock, test } from 'claude-code/testing'
import type { CommandRunInput, On } from 'claude-code'
import { disk } from './disk'
import { FILES } from './fixtures/shelf-cards.mjs'

// /shelf through the plugin seam (§17, §15): the command opens the pane, which reads `cards/` the way §17 says
// (memory, then the index, then the files) and draws one Raster per glass plus one per board in truecolor and 256,
// Text runs in 16 and none. The shelf is the prototype's fixture (B-5): 12 cards, 1 newer, 1 unreadable.

/** Each test its own config dir, so module memory from another test can't stand in for a read. */
let n = 0
function engine(on: On, { env = { COLORTERM: 'truecolor' } as Record<string, string>, files = FILES, index, failRead }: { env?: Record<string, string>, files?: [string, string][], index?: string, failRead?: (path: string) => boolean } = {}) {
  const home = `/home${++n}`
  const dir = `${home}/.claude/layered-pour`
  on('session.id', () => ({ value: 'shelf-test' }))
  on('session.surfaces', () => ({ value: [] }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const opened: any[] = []
  on('ui.open', (_, e) => { opened.push(e); return { value: { isPlaced: true } } as any })
  mock.env(on, { HOME: home, ...env })
  mock.store(on)
  mock.clock(on, { now: 1_000_000 })
  const seed: Record<string, string> = {}
  for (const [name, text] of files) seed[`${dir}/cards/${name}`] = text
  if (index !== undefined) seed[`${dir}/shelf-index.json`] = index
  return { d: disk(on, seed, { failRead }), dir, opened }
}

const typed = (args = '', isColorless?: true): CommandRunInput => ({
  command: 'shelf', args, origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160, ...(isColorless ? { isColorless } : {}) },
})

const PANE = (bodyColumns = 160, offset = 0, bodyRows = 40) => ({
  plugin: 'layered-pour', surface: 'terminal' as const, component: 'Pane' as const, requestId: 'layered-pour',
  props: { title: 'Shelf', isFocused: true, bodyColumns, placement: 'full' as const, scroll: { offset, bodyRows }, view: {} },
})

const shelf = async ($: any, args = '', o: { bodyColumns?: number, isColorless?: true, offset?: number, bodyRows?: number } = {}) => {
  await $.session.start({ cwd: '/', surface: null, isInteractive: false })
  const ran = await $.command.run(typed(args, o.isColorless))
  const ui = await $.ui.mount(PANE(o.bodyColumns, o.offset, o.bodyRows))
  return { ran, ui }
}

test('/shelf opens the full-window pane with the keys and Escape to close', async ($, on) => {
  const { opened } = engine(on)
  const { ran } = await shelf($)

  expect(ran.text).toBeUndefined()
  expect(opened).toHaveLength(1)
  expect(opened[0]).toMatchObject({ id: 'layered-pour', title: 'Shelf', placement: 'full', focus: true, closeOnEscape: true })
})

test('the header counts the cards, folds the small pours and notes the newer and unreadable files', async ($, on) => {
  engine(on)
  const { ui } = await shelf($)

  expect((await ui.find({ type: 'Text', text: /12 glasses since Nov 2026 · 4 small pours folded · \/shelf all/ }))).toBeTruthy()
  const newer = await ui.find({ type: 'Text', text: '1 card from a newer Layered Pour not shown · update the mod to see it' })
  expect(newer?.props.color).toBe('#d0a040')
  expect((await ui.find({ type: 'Text', text: '1 unreadable file in cards/ ignored' }))).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: /^highball 2 · neat 2/ }))).toBeTruthy()
})

test('truecolor: one Raster per glass and one per board; labels as Text', async ($, on) => {
  engine(on)
  const { ui } = await shelf($)

  // 8 shown glasses on one 160-column shelf (8 per shelf), plus its board
  const rasters = await ui.findAll({ type: 'Raster' })
  expect(rasters).toHaveLength(9)
  for (const r of rasters.slice(0, 8)) expect(r.props.columns).toBe(16)
  expect(rasters[8]!.props).toMatchObject({ columns: 8 * 18, rows: 1 })
  expect((await ui.find({ type: 'Text', text: 'The Bitter' }))).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: 'murky' }))?.props.dimColor).toBe(true)
})

test('/shelf all shows the splash and neat glasses in place', async ($, on) => {
  engine(on)
  const { ui } = await shelf($, 'all')

  expect(await ui.findAll({ type: 'Raster' })).toHaveLength(12 + 2)
  expect((await ui.find({ type: 'Text', text: /small pours folded/ }))).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: 'Lighthouse' }))).toBeTruthy()
})

test('16 colours and none draw Text runs, no Raster', async ($, on) => {
  engine(on, { env: { TERM: 'xterm' } })
  const { ui } = await shelf($)
  expect(await ui.findAll({ type: 'Raster' })).toHaveLength(0)
  expect((await ui.find({ type: 'Text', text: /▔▔▔/ }))?.props.dimColor).toBe(true)
})

test('a command that saw a colourless presentation draws the none tier', async ($, on) => {
  engine(on)
  const { ui } = await shelf($, '', { isColorless: true })
  expect(await ui.findAll({ type: 'Raster' })).toHaveLength(0)
  expect((await ui.find({ type: 'Text', text: /▔▔▔/ }))?.props.color).toBeUndefined()
})

test('an empty shelf says so', async ($, on) => {
  engine(on, { files: [] })
  const { ui } = await shelf($)
  expect((await ui.find({ type: 'Text', text: 'No glasses yet. Each session you finish pours one here.' }))).toBeTruthy()
})

test('only rows near the scroll window are mounted', async ($, on) => {
  engine(on)
  // 60 columns: 3 per shelf, 4 shelves of all 12; a 20-row window at the top mounts the header and two shelves
  const { ui } = await shelf($, 'all', { bodyColumns: 60, bodyRows: 20 })
  expect(await ui.findAll({ type: 'Raster' })).toHaveLength(2 * (3 + 1))
})

test('the first open reads each card once and writes the index through tmp/; the next open reads nothing new', async ($, on) => {
  const { d, dir } = engine(on)
  await shelf($)

  const cardReads = d.reads.filter(p => p.includes('/cards/'))
  expect(cardReads).toHaveLength(14)
  expect(d.renames).toEqual([{ from: `${dir}/tmp/shelf-index.json`, to: `${dir}/shelf-index.json` }])
  const index = JSON.parse(d.files.get(`${dir}/shelf-index.json`)!.text)
  expect(index.v).toBe(1)
  expect(Object.keys(index.cards)).toHaveLength(12) // only text that parses as a card

  await $.command.run(typed())
  expect(d.reads.filter(p => p.includes('/cards/'))).toHaveLength(14 + 2) // the two unparseable files, again
  expect(d.renames).toHaveLength(1) // unchanged: no rewrite
})

test('a fresh load takes the cards from the index, drops entries whose file is gone, and rewrites it', async ($, on) => {
  const cards = Object.fromEntries(FILES.slice(0, 3))
  const { d, dir } = engine(on, { files: FILES.slice(1, 3), index: JSON.stringify({ v: 1, cards }) })
  const { ui } = await shelf($, 'all')

  expect(d.reads.filter(p => p.includes('/cards/'))).toHaveLength(0)
  expect(await ui.findAll({ type: 'Raster' })).toHaveLength(2 + 1)
  expect(Object.keys(JSON.parse(d.files.get(`${dir}/shelf-index.json`)!.text).cards)).toEqual(FILES.slice(1, 3).map(f => f[0]))
})

test('a foreign index is ignored and rebuilt', async ($, on) => {
  const { d, dir } = engine(on, { files: FILES.slice(1, 3), index: '{"v":7,"stuff":1}' })
  await shelf($)
  expect(d.reads.filter(p => p.includes('/cards/'))).toHaveLength(2)
  expect(JSON.parse(d.files.get(`${dir}/shelf-index.json`)!.text).v).toBe(1)
})

test('a card file that cannot be read is counted unreadable, not skipped silently', async ($, on) => {
  const { d } = engine(on, { files: FILES.slice(1, 3), failRead: p => p.endsWith(`/cards/${FILES[2]![0]}`) })
  const { ui } = await shelf($)
  expect(d.reads.filter(p => p.includes('/cards/'))).toHaveLength(2)
  expect((await ui.find({ type: 'Text', text: / 1 glass since/ }))).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: '1 unreadable file in cards/ ignored' }))).toBeTruthy()
})

test('an index entry that does not parse as a card is ignored: the file is read instead', async ($, on) => {
  const cards = { [FILES[1]![0]]: 'corrupt', [FILES[2]![0]]: FILES[2]![1] }
  const { d, dir } = engine(on, { files: FILES.slice(1, 3), index: JSON.stringify({ v: 1, cards }) })
  const { ui } = await shelf($)
  expect(d.reads.filter(p => p.includes('/cards/'))).toEqual([`${dir}/cards/${FILES[1]![0]}`])
  expect((await ui.find({ type: 'Text', text: / 2 glasses since/ }))).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: /unreadable/ }))).toBeFalsy()
  expect(JSON.parse(d.files.get(`${dir}/shelf-index.json`)!.text).cards[FILES[1]![0]]).toBe(FILES[1]![1])
})

test('running /shelf again re-reads: a card written meanwhile appears', async ($, on) => {
  const { d, dir } = engine(on, { files: FILES.slice(1, 2) })
  const { ui } = await shelf($)
  expect((await ui.find({ type: 'Text', text: / 1 glass since/ }))).toBeTruthy()

  d.put(`${dir}/cards/${FILES[3]![0]}`, FILES[3]![1])
  await $.command.run(typed())
  expect((await ui.find({ type: 'Text', text: / 2 glasses since/ }))).toBeTruthy()
})

test('other /shelf arguments answer the usage line', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/', surface: null, isInteractive: false })
  expect((await $.command.run(typed('nonsense'))).text).toBe('Usage: /shelf [all]')
})
