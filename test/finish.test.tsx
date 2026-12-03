import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { seedOf, drawsOf } from '../hooks/core/seed.mjs'
import { mint } from '../hooks/core/names.mjs'
import { idOf } from '../hooks/core/card.mjs'
import { disk, type Disk } from './disk'

// The finish through the plugin seam (spec §3.3, §7, §8, §14.3, §16.1, §16.4, R-11): `session.end` in,
// files out through `fs.*` (answered by an in-memory disk), frames out of the seats, toasts out of `ui.toast`.

const SID = 'finish-test-session'
const CONFIG = '/cfg'
const ROOT = `${CONFIG}/layered-pour`

function engine(on: On, { surfaces = ['terminal'] as string[], env = { COLORTERM: 'truecolor', CLAUDE_CONFIG_DIR: CONFIG } as Record<string, string>, now = 1_000_000, files = {} as Record<string, string>, sid = (): string => SID, nowGate }: { surfaces?: string[], env?: Record<string, string>, now?: number, files?: Record<string, string>, sid?: () => string, nowGate?: () => Promise<void> | undefined } = {}) {
  on('session.id', () => ({ value: sid() }))
  on('session.surfaces', () => ({ value: surfaces as any }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('tool.call', () => ({ result: {} }))
  mock.env(on, env)
  mock.store(on, {})
  const d = disk(on, files)
  // `nowGate`: a promise a `$.clock.now()` waits on before the clock answers (holds a read mid-hook)
  const gated = ((event: string, ...rest: any[]) => {
    const hook = rest.at(-1)
    if (event !== 'clock.now' || !nowGate) return (on as any)(event, ...rest)
    return (on as any)(event, ...rest.slice(0, -1), async ($: any, e: any, next: any) => { await nowGate(); return hook($, e, next) })
  }) as On
  const clock = mock.clock(gated, { now })
  return { d, clock }
}

const start = ($: any) => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
const typed = ($: any, text: string, agentId?: string) => $.turn.start({ text, turnId: 't-' + text, agentId })
const end = ($: any, reason: string, sessionId = SID) => $.session.end({ reason, sessionId, resume: { id: sessionId } } as any)

async function pour($: any, clock: any) {
  await typed($, 'go')
  for (const tool of ['Read', 'Read', 'Edit', 'Edit', 'Edit'] as const) await $.tool.call({ tool, file_path: '/x', old_string: 'a', new_string: 'b' })
  await clock.advance(1000)
  await typed($, 'more')
  await $.tool.call({ tool: 'Bash', command: 'pnpm build' })
}

const cards = (d: Disk) => [...d.files.entries()].filter(([p]) => p.startsWith(`${ROOT}/cards/`))

test('/exit writes the card once, create-once, under <config>/layered-pour/cards/<id>.json', async ($, on) => {
  const { d, clock } = engine(on)
  await start($)
  await pour($, clock)
  await end($, 'prompt_input_exit')

  const written = cards(d)
  expect(written).toHaveLength(1)
  const [path, { text }] = written[0]!
  const card = JSON.parse(text)
  expect(path).toBe(`${ROOT}/cards/${card.id}.json`)
  expect(text.endsWith('}\n')).toBe(true)
  expect(card).toMatchObject({ format: 'layered-pour/card', v: 1, rules: 1, archetype: 'shooter' })
  expect(card.name).toMatch(/^The [A-Z][a-z]+ [A-Z][a-z]+$/)
  // the open Bash stretch was sealed into the card: edit (read 2 + edit 3 outvoted), then run
  expect(card.layers.map((l: any[]) => l[0])).toEqual(['edit', 'run'])
  expect(d.writes.filter(w => w.path === path).map(({ path, ifVersion }) => ({ path, ifVersion }))).toEqual([{ path, ifVersion: 0 }])
})

const T0 = 1_000_000
/** The name the seed of a glass begun at T0 draws for a shooter, nothing taken: from the §8 draw, not from Live. */
const drawn = async (taken: string[] = []) => mint(await drawsOf(await seedOf(SID, T0)), 'shooter', new Set(taken))
const cardWith = (id: string, name: string) => JSON.stringify({ format: 'layered-pour/card', v: 1, rules: 1, id, seed: id.slice(-12), poured: '2026-01-01T10:00', shape: 'pint', palette: 'berry', archetype: 'shooter', name, layers: [['edit', 3, [0, 3, 0, 0]]] }) + '\n'

test('the name walks past names already on the shelf; the index is read before the files and never rewritten', async ($, on) => {
  const taken = await drawn()
  const { d, clock } = engine(on, { files: {
    [`${ROOT}/cards/20260101T1000-aaaaaaaaaaaa.json`]: 'half writ',
    [`${ROOT}/shelf-index.json`]: JSON.stringify({ v: 1, cards: { '20260101T1000-aaaaaaaaaaaa.json': cardWith('20260101T1000-aaaaaaaaaaaa', taken) } }),
  } })
  await start($)
  await pour($, clock)
  await end($, 'prompt_input_exit')

  const card = JSON.parse(cards(d).find(([p]) => !p.includes('aaaaaaaaaaaa'))![1].text)
  expect(card.name).not.toBe(taken)
  expect(card.name).toBe(await drawn([taken]))
  expect(d.reads.filter(p => p.includes('/cards/'))).toEqual([])
  expect(d.writes.filter(w => w.path.endsWith('shelf-index.json'))).toEqual([])
})

test('an unindexed card file is read for its name', async ($, on) => {
  const taken = await drawn()
  const { d, clock } = engine(on, { files: { [`${ROOT}/cards/20260101T1000-bbbbbbbbbbbb.json`]: cardWith('20260101T1000-bbbbbbbbbbbb', taken) } })
  await start($)
  await pour($, clock)
  await end($, 'other')
  const card = JSON.parse(cards(d).find(([p]) => !p.includes('bbbbbbbbbbbb'))![1].text)
  expect(card.name).toBe(await drawn([taken]))
})

test('a card from a newer mod still takes its name (§8: every card in cards/)', async ($, on) => {
  const taken = await drawn()
  const newer = JSON.stringify({ ...JSON.parse(cardWith('20260101T1000-cccccccccccc', taken)), v: 2 }) + '\n'
  const { d, clock } = engine(on, { files: { [`${ROOT}/cards/20260101T1000-cccccccccccc.json`]: newer } })
  await start($)
  await pour($, clock)
  await end($, 'other')
  expect(d.files.get(`${ROOT}/cards/20260101T1000-cccccccccccc.json`)!.text).toBe(newer)
  const card = JSON.parse(cards(d).find(([p]) => !p.includes('cccccccccccc'))![1].text)
  expect(card.name).toBe(await drawn([taken]))
})

test('a session that ends while its glass is beginning at the first attach still writes its card (§3.1, §14.3)', async ($, on) => {
  // hold the glass's first clock read (its start) until the end has landed
  let gate: Promise<void> | null = null
  let entered = () => {}
  let release = () => {}
  const inBegin = new Promise<void>(r => { entered = r })
  const { d, clock } = engine(on, { surfaces: [], nowGate: () => { const g = gate; gate = null; if (g) entered(); return g ?? undefined } })
  await start($)
  await typed($, 'go')
  await $.tool.call({ tool: 'Bash', command: 'pnpm test' })
  await clock.advance(1000)
  gate = new Promise<void>(r => { release = r })
  const attaching = $.session.attach({ surface: 'terminal', clientId: 'terminal:default', viewport: { columns: 85, rows: 40, isFullscreen: true } })
  await inBegin
  const ending = end($, 'prompt_input_exit')
  release()
  await ending
  await attaching
  expect(cards(d)).toHaveLength(1)
  expect(JSON.parse(cards(d)[0]![1].text).layers.map((l: any[]) => l[0])).toEqual(['run'])
  expect([...d.files.keys()].filter(p => p.includes('/pouring/'))).toEqual([])
})

test('a session that ends before any surface attached begins no glass afterwards and writes no card', async ($, on) => {
  const { d, clock } = engine(on, { surfaces: [] })
  await start($)
  await typed($, 'go')
  await $.tool.call({ tool: 'Bash', command: 'pnpm test' })
  await clock.advance(1000)
  await end($, 'prompt_input_exit')
  await $.session.attach({ surface: 'terminal', clientId: 'terminal:default', viewport: { columns: 85, rows: 40, isFullscreen: true } })
  expect(cards(d)).toEqual([])
  expect([...d.files.keys()].filter(p => p.includes('/pouring/'))).toEqual([])
})

test('a glass with no sealed layer earns no card', async ($, on) => {
  const { d } = engine(on)
  await start($)
  await end($, 'prompt_input_exit')
  expect(cards(d)).toEqual([])
  expect(d.writes.filter(w => w.path.includes('/cards/'))).toEqual([])
})

test('a card already there is left alone and the finish counts it done (R-11)', async ($, on) => {
  const id = idOf(T0, await seedOf(SID, T0))
  const path = `${ROOT}/cards/${id}.json`
  const { d, clock } = engine(on, { files: { [path]: 'first\n' } })
  await start($)
  await pour($, clock)
  await end($, 'logout')
  expect(d.files.get(path)!.text).toBe('first\n')
  expect(d.writes.filter(w => w.path === path).map(({ path, ifVersion }) => ({ path, ifVersion }))).toEqual([{ path, ifVersion: 0 }])
})

test('with no CLAUDE_CONFIG_DIR the folder is $HOME/.claude/layered-pour', async ($, on) => {
  const { d, clock } = engine(on, { env: { COLORTERM: 'truecolor', HOME: '/home/me' } })
  await start($)
  await pour($, clock)
  await end($, 'unload')
  expect(cards(d)).toEqual([])
  expect([...d.files.keys()].filter(p => p.startsWith('/home/me/.claude/layered-pour/cards/'))).toHaveLength(1)
})

test('with neither CLAUDE_CONFIG_DIR nor HOME (Windows) the folder is $USERPROFILE/.claude/layered-pour', async ($, on) => {
  const { d, clock } = engine(on, { env: { COLORTERM: 'truecolor', USERPROFILE: '/win/me' } })
  await start($)
  await pour($, clock)
  await end($, 'unload')
  expect([...d.files.keys()].filter(p => p.startsWith('/win/me/.claude/layered-pour/cards/'))).toHaveLength(1)
  expect([...d.files.keys()].filter(p => p.startsWith('undefined'))).toEqual([])
})

const ABOVE = (bodyColumns = 80) => ({
  hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns,
  scroll: { offset: 0, bodyRows: 20 }, view: {},
})
const mainScreen = { columns: 85, rows: 40, isFullscreen: false }
const fullscreen = { columns: 85, rows: 40, isFullscreen: true }
const band = ($: any, bodyColumns = 80) =>
  $.ui.mount({ plugin: 'layered-pour', surface: 'terminal', component: 'AbovePrompt', props: ABOVE(bodyColumns), viewport: mainScreen })
const BESIDE = { maxColumns: 30, floatRows: 8, floatColumns: 85, isWorking: false, view: {} }
const beside = ($: any) => $.ui.mount({ plugin: 'layered-pour', surface: 'terminal', component: 'BesidePrompt', props: BESIDE, viewport: fullscreen })

/** The band's Raster as one string per row (packed little-endian u32 triplets: glyph, fg, bg). */
async function bandRows(ui: any): Promise<string[]> {
  const r = await ui.find({ type: 'Raster' })
  const { cells, columns, rows } = r.props
  const w = new Uint32Array(Uint8Array.from(atob(cells), c => c.charCodeAt(0)).buffer)
  return Array.from({ length: rows }, (_, y) => Array.from({ length: columns }, (_, x) => {
    const i = (y * columns + x) * 3
    return `${String.fromCodePoint(w[i]!)}${w[i + 1]!.toString(16)}/${w[i + 2]!.toString(16)}`
  }).join(' '))
}
const bandLabel = async (ui: any) => (await ui.find({ type: 'Text', text: /pouring|·/ }))?.text
const nameOf = (d: Disk) => JSON.parse(cards(d)[0]![1].text) as { name: string, archetype: string }

test('/clear: frame 0 withdraws the stream, three frames raise the foam 180 ms apart, the name lands in the band label', async ($, on) => {
  const { d, clock } = engine(on)
  await start($)
  await pour($, clock)
  const ui = await band($)
  expect(await bandLabel(ui)).toBe('pouring · running')
  expect((await bandRows(ui)).join('')).toContain('╸')

  await end($, 'clear')
  const frames = [await bandRows(ui)]
  expect(frames[0]!.join('')).not.toContain('╸')
  expect(await bandLabel(ui)).toBeUndefined()
  for (const k of [1, 2, 3]) {
    await clock.advance(179)
    expect(await bandRows(ui)).toEqual(frames[k - 1])
    await clock.advance(1)
    frames.push(await bandRows(ui))
    expect(frames[k]).not.toEqual(frames[k - 1])
  }
  const { name, archetype } = nameOf(d)
  expect(await bandLabel(ui)).toBe(`${name} · ${archetype}`)
  await clock.advance(60_000)
  expect(await bandRows(ui)).toEqual(frames[3])
  expect(d.toasts).toEqual([])
  await ui.unmount()
})

const TOAST = { place: 'bar', priority: 'low', key: 'poured', timeoutMs: 8000 }

test('/clear on the beside seat: the name arrives as one bar toast with the cap', async ($, on) => {
  const { d, clock } = engine(on)
  await start($)
  await pour($, clock)
  const ui = await beside($)
  await end($, 'clear')
  await clock.advance(539)
  expect(d.toasts).toEqual([])
  await clock.advance(1)
  const { name, archetype } = nameOf(d)
  expect(d.toasts).toEqual([{ text: `Poured ${name} · ${archetype}  (/shelf)`, ...TOAST }])
  await ui.unmount()
})

test('in-session /resume finishes as /clear does; a band too narrow for the label raises the toast instead', async ($, on) => {
  const { d, clock } = engine(on)
  await start($)
  await pour($, clock)
  const ui = await band($, 30)
  await end($, 'resume')
  await clock.advance(540)
  const { name, archetype } = nameOf(d)
  expect(await bandLabel(ui)).toBeUndefined()
  expect(d.toasts).toEqual([{ text: `Poured ${name} · ${archetype}  (/shelf)`, ...TOAST }])
  await ui.unmount()
})

test('reduced motion, read inside a Client, jumps straight to the last frame', async ($, on) => {
  const { d, clock } = engine(on)
  await start($)
  await pour($, clock)
  const ui = await band($)
  await ui.setMotionReduced(true)
  await end($, 'clear')
  const { name, archetype } = nameOf(d)
  expect(await bandLabel(ui)).toBe(`${name} · ${archetype}`)
  const last = await bandRows(ui)
  await clock.advance(1000)
  expect(await bandRows(ui)).toEqual(last)
  await ui.setMotionReduced(false)
  await ui.unmount()
})

for (const reason of ['prompt_input_exit', 'other', 'logout', 'unload']) {
  test(`${reason}: the card is written and nothing is drawn`, async ($, on) => {
    const { d, clock } = engine(on)
    await start($)
    await pour($, clock)
    const ui = await band($)
    const before = await bandRows(ui)
    await end($, reason)
    expect(cards(d)).toHaveLength(1)
    await clock.advance(1000)
    expect(await bandRows(ui)).toEqual(before)
    expect(await bandLabel(ui)).toBe('pouring · running')
    expect(d.toasts).toEqual([])
    await ui.unmount()
  })
}

test('the finished glass stands until the next typed turn, which begins a new glass under the new session id', async ($, on) => {
  let sid: string = SID
  const { d, clock } = engine(on, { sid: () => sid })
  await start($)
  await pour($, clock)
  const ui = await band($)
  await end($, 'clear')
  sid = 'after-clear-session'
  await clock.advance(540)
  const finished = await bandRows(ui)
  const label = await bandLabel(ui)

  // a second /clear before any turn changes nothing; neither do a background turn, a subagent's or /shelf
  await end($, 'clear', sid)
  await typed($, '')
  await typed($, 'sub', 'a1')
  await typed($, '/shelf')
  await $.tool.call({ tool: 'Read', file_path: '/z' })
  await clock.advance(10 * 60_000)
  expect(cards(d)).toHaveLength(1)
  expect(await bandRows(ui)).toEqual(finished)
  expect(await bandLabel(ui)).toBe(label)

  await typed($, 'hello again')
  expect(await bandLabel(ui)).toBe('pouring · talk')
  await clock.advance(1000)
  await $.tool.call({ tool: 'Edit', file_path: '/x', old_string: 'a', new_string: 'b' })
  await end($, 'prompt_input_exit', sid)
  const [first, second] = cards(d).map(([, f]) => JSON.parse(f.text))
  expect(cards(d)).toHaveLength(2)
  const t1 = 1_000_000 + 1000 + 540 + 10 * 60_000
  expect([first.seed, second.seed].sort()).toEqual([await seedOf(SID, T0), await seedOf('after-clear-session', t1)].sort())
  await ui.unmount()
})

test('after /clear a whitespace-only prompt is a typed prompt (§4: non-empty text): it begins the new glass', async ($, on) => {
  const { d, clock } = engine(on)
  await start($)
  await pour($, clock)
  const ui = await band($)
  await end($, 'clear')
  await clock.advance(540)
  await typed($, '  ')
  expect(await bandLabel(ui)).toBe('pouring · talk')
  await clock.advance(1000)
  await $.tool.call({ tool: 'Edit', file_path: '/x', old_string: 'a', new_string: 'b' })
  await end($, 'prompt_input_exit')
  expect(cards(d)).toHaveLength(2)
  await ui.unmount()
})

test('--resume at startup (same id, same startedAt): a new empty glass under a new seed', async ($, on) => {
  const { d, clock } = engine(on)
  await start($)
  await pour($, clock)
  await end($, 'prompt_input_exit')   // the earlier process carded its glass as it ended
  d.files.forEach((_, p) => { if (p.includes('/cards/')) d.files.delete(p) })
  await clock.advance(60_000)
  const t1 = clock.now()
  await start($)
  const ui = await band($)
  expect(await bandLabel(ui)).toBeUndefined()
  expect((await bandRows(ui))[1]!.includes('▌')).toBe(false)
  await typed($, 'resumed')
  await clock.advance(1000)
  await $.tool.call({ tool: 'Read', file_path: '/x' })
  await end($, 'prompt_input_exit')
  const card = JSON.parse(cards(d)[0]![1].text)
  expect(card.id).toBe(idOf(t1, await seedOf(SID, t1)))
  expect(card.seed).not.toBe(await seedOf(SID, T0))
  await ui.unmount()
})

test('the finish fits the 1.5 s end budget, measured on the wall clock over a shelf of 300 cards', async ($, on) => {
  const files: Record<string, string> = {}
  for (let i = 0; i < 300; i++) {
    const id = `20260101T1000-${String(i).padStart(12, '0')}`
    files[`${ROOT}/cards/${id}.json`] = cardWith(id, `The Card ${i}`)
  }
  const { d, clock } = engine(on, { files })
  await start($)
  await pour($, clock)
  const t = performance.now()
  await end($, 'clear')
  const ms = performance.now() - t
  expect(cards(d)).toHaveLength(301)
  expect(ms).toBeLessThan(1500)
  ;(globalThis as any).console.log(`session.end took ${ms.toFixed(1)} ms over 300 cards`)
})
