import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { disk } from './disk'
import { seedOf } from '../hooks/core/seed.mjs'
import { idOf } from '../hooks/core/card.mjs'

// The pouring file, its heartbeat and the sweep through the plugin seam (spec §3.3, §16.3, §16.5, R-6, R-12,
// R-13): session events in, `fs.*` out on an in-memory disk, time from a mocked clock.

const SID = 'pouring-test-session'
const ROOT = '/cfg/layered-pour'
const T0 = 1_000_000_000_000

function engine(on: On, { surfaces = ['terminal'] as string[], files = {} as Record<string, string>, now = T0, sid = (): string => SID, listDelay = undefined as undefined | (() => Promise<void>) } = {}) {
  on('session.id', () => ({ value: sid() }))
  on('session.surfaces', () => ({ value: surfaces as any }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('tool.call', () => ({ result: {} }))
  mock.env(on, { COLORTERM: 'truecolor', CLAUDE_CONFIG_DIR: '/cfg' })
  mock.store(on, {})
  const clock = mock.clock(on, { now })
  const d = disk(on, files, { listDelay: listDelay && (() => listDelay()) })
  return { d, clock }
}

const start = ($: any, surface: 'terminal' | null = 'terminal') => $.session.start({ cwd: '/', surface, isInteractive: surface !== null })
const typed = ($: any, text: string) => $.turn.start({ text, turnId: 't-' + text })
const end = ($: any, reason: string, sessionId = SID) => $.session.end({ reason, sessionId, resume: { id: sessionId } } as any)
const tool = ($: any, name: string) => $.tool.call({ tool: name, file_path: '/x', old_string: 'a', new_string: 'b', command: 'pnpm build' })

const pouring = (d: ReturnType<typeof disk>) => [...d.files.entries()].filter(([p]) => p.startsWith(`${ROOT}/pouring/`)).map(([p, f]) => ({ path: p, version: f.version, ...JSON.parse(f.text) }))
const cards = (d: ReturnType<typeof disk>) => [...d.files.entries()].filter(([p]) => p.startsWith(`${ROOT}/cards/`)).map(([, f]) => JSON.parse(f.text))
const writesTo = (d: ReturnType<typeof disk>, dir: string) => d.writes.filter(w => w.path.startsWith(`${ROOT}/${dir}/`))

test('begin writes pouring/<id>.json (create-once); each seal rewrites it at the version it holds; the card removes it', async ($, on) => {
  const { d, clock } = engine(on)
  await start($)
  await clock.settle()
  const id = idOf(T0, await seedOf(SID, T0))
  const [f0] = pouring(d)
  expect(f0).toMatchObject({ path: `${ROOT}/pouring/${id}.json`, format: 'layered-pour/pouring', v: 1, id, owner: SID, heartbeat: T0, start: T0, layers: [], open: null, streaks: {} })
  expect(f0.sweep).toBeUndefined()
  expect(writesTo(d, 'pouring').map(w => w.ifVersion)).toEqual([0])

  await typed($, 'go')
  await tool($, 'Edit')
  await clock.advance(1000)
  await typed($, 'more')   // seals the edit layer
  await clock.settle()
  const [f1] = pouring(d)
  expect(f1.layers.map((l: any[]) => l[0])).toEqual(['edit'])
  expect(f1.heartbeat).toBe(T0 + 1000)
  expect(writesTo(d, 'pouring').map(w => w.ifVersion)).toEqual([0, f0.version])

  await tool($, 'Bash')
  await end($, 'prompt_input_exit')
  expect(cards(d)).toHaveLength(1)
  expect(pouring(d)).toEqual([])
})

test('an empty glass at its end removes its pouring file and earns no card', async ($, on) => {
  const { d, clock } = engine(on)
  await start($)
  await clock.settle()
  expect(pouring(d)).toHaveLength(1)
  await end($, 'clear')
  expect(pouring(d)).toEqual([])
  expect(cards(d)).toEqual([])
})

test('the heartbeat rewrites the pouring file every 60 s, conditionally', async ($, on) => {
  const { d, clock } = engine(on)
  await start($)
  await clock.settle()
  await clock.advance(60_000)
  expect(pouring(d)[0].heartbeat).toBe(T0 + 60_000)
  await clock.advance(60_000)
  expect(pouring(d)[0].heartbeat).toBe(T0 + 120_000)
  expect(writesTo(d, 'pouring').every(w => w.ifVersion !== undefined)).toBe(true)
  expect(writesTo(d, 'pouring')).toHaveLength(3)
})

test('a headless session never writes, lists or sweeps', async ($, on) => {
  const old = `${ROOT}/pouring/20000101T0000-aaaaaaaaaaaa.json`
  const { d, clock } = engine(on, { surfaces: [], files: { [old]: 'x' } })
  await start($, null)
  await typed($, 'go')
  await tool($, 'Edit')
  await clock.advance(1000)
  await typed($, 'seal')
  await clock.advance(10 * 60_000)
  await end($, 'other')
  expect(d.writes).toEqual([])
  expect(d.lists).toEqual([])
  expect(d.removes).toEqual([])
})

/** A pouring file a killed session left: another owner, its last heartbeat `heartbeat`. */
const KILLED = 'killed-session'
async function leftBehind(heartbeat: number, layers: any[] = [['edit', 3, [0, 3, 0, 0]], ['read', 2, [2, 0, 0, 0]]], open: any = { opened: heartbeat - 5000, typed: true, counts: [0, 0, 1, 0], spawns: 0, compacted: 0, fixedStreaks: 0 }, sweep?: number) {
  const start = heartbeat - 30 * 60_000
  const seed = await seedOf(KILLED, start)
  const id = idOf(start, seed)
  const text = JSON.stringify({ format: 'layered-pour/pouring', v: 1, id, seed, start, shape: 'pint', palette: 'berry', owner: KILLED, heartbeat, ...(sweep === undefined ? {} : { sweep }), layers, open, streaks: {} }) + '\n'
  return { id, path: `${ROOT}/pouring/${id}.json`, text }
}
const localMinute = (ms: number) => { const d = new Date(ms), p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}` }

test('kill, mark, finish: a file dead 10 min is marked when a glass begins, and carded 3 min later at its fixed id', async ($, on) => {
  const hb = T0 - 11 * 60_000
  const dead = await leftBehind(hb)
  const { d, clock } = engine(on, { files: { [dead.path]: dead.text } })
  await start($)
  await clock.settle()
  const marked = pouring(d).find(f => f.id === dead.id)
  expect(marked).toMatchObject({ owner: KILLED, heartbeat: hb, sweep: T0 })
  expect(cards(d)).toEqual([])

  await clock.advance(3 * 60_000 - 1)
  expect(cards(d)).toEqual([])
  await clock.advance(1)
  const [card] = cards(d)
  expect(card).toMatchObject({ id: dead.id, poured: localMinute(hb), shape: 'pint', palette: 'berry' })
  // its open stretch was sealed into a last layer
  expect(card.layers.map((l: any[]) => l[0])).toEqual(['edit', 'read', 'run'])
  expect(pouring(d).map(f => f.id)).toEqual([idOf(T0, await seedOf(SID, T0))])
})

test('a mark 3 min old, left by any sweeper, is finished at once; an empty dead glass is only deleted', async ($, on) => {
  const full = await leftBehind(T0 - 20 * 60_000, undefined, undefined, T0 - 3 * 60_000)
  const empty = await leftBehind(T0 - 21 * 60_000, [], null, T0 - 4 * 60_000)
  const { d, clock } = engine(on, { files: { [full.path]: full.text, [empty.path]: empty.text } })
  await start($)
  await clock.settle()
  expect(cards(d).map(c => c.id)).toEqual([full.id])
  expect(pouring(d).map(f => f.owner)).toEqual([SID])
  expect(d.removes).toContain(empty.path)
})

test('the sweep never delays a hook: session.start resolves while pouring/ is still being listed', async ($, on) => {
  let clockRef: any
  const { d, clock } = engine(on, { listDelay: () => clockRef.sleep(5_000) })
  clockRef = clock
  let started = false
  void start($).then(() => { started = true })
  await clock.settle()
  expect(started).toBe(true)
  expect(d.lists).toEqual([`${ROOT}/pouring`])
  expect(pouring(d)).toEqual([])
  await clock.advance(5_000)
  expect(pouring(d)).toHaveLength(1)
})

/** This session's own pouring file as an earlier load of the module left it, with a streak open. */
async function own(heartbeat: number, start = T0 - 20 * 60_000) {
  const seed = await seedOf(SID, start)
  const id = idOf(start, seed)
  const text = JSON.stringify({ format: 'layered-pour/pouring', v: 1, id, seed, start, shape: 'coupe', palette: 'tropic', owner: SID, heartbeat, layers: [['edit', 4, [0, 4, 0, 0]]], open: { opened: heartbeat - 1000, typed: true, counts: [0, 0, 0, 2], spawns: 0, compacted: 0, fixedStreaks: 0 }, streaks: { '|Bash': 2 } }) + '\n'
  return { id, path: `${ROOT}/pouring/${id}.json`, text }
}

test('hot reload: its own file, heartbeat under 90 s, is adopted and keeps pouring, streaks included', async ($, on) => {
  const mine = await own(T0 - 89_000)
  const { d, clock } = engine(on, { files: { [mine.path]: mine.text } })
  await start($)
  await clock.settle()
  expect(pouring(d)).toHaveLength(1)
  expect(pouring(d)[0]).toMatchObject({ id: mine.id, heartbeat: T0, streaks: { '|Bash': 2 } })
  // the adopted glass keeps its layers, open stretch and streak map, and pours on into the same card
  await $.tool.call({ tool: 'Edit', file_path: '/x', old_string: 'a', new_string: 'b' })
  await end($, 'prompt_input_exit')
  const [card] = cards(d)
  expect(card.id).toBe(mine.id)
  expect(card.layers[0]).toEqual(['edit', 4, [0, 4, 0, 0]])
  expect(pouring(d)).toEqual([])
})

test('R-12: its own file 90 s old is an earlier process (a resume after a kill): carded, then a new glass begins', async ($, on) => {
  const mine = await own(T0 - 90_000)
  const { d, clock } = engine(on, { files: { [mine.path]: mine.text } })
  await start($)
  await clock.settle()
  expect(cards(d).map(c => c.id)).toEqual([mine.id])
  expect(cards(d)[0].poured).toBe(localMinute(T0 - 90_000))
  expect(pouring(d).map(f => f.id)).toEqual([idOf(T0, await seedOf(SID, T0))])
})

test('a live owner whose heartbeat misses on a sweeper\'s mark re-reads, clears the mark and carries on', async ($, on) => {
  const { d, clock } = engine(on)
  await start($)
  await clock.settle()
  const [f] = pouring(d)
  d.put(f.path, d.files.get(f.path)!.text.replace('"heartbeat"', `"sweep":${T0 + 1},"heartbeat"`))
  await clock.advance(60_000)
  const [g] = pouring(d)
  expect(g.id).toBe(f.id)
  expect(g.sweep).toBeUndefined()
  expect(g.heartbeat).toBe(T0 + 60_000)
})

test('an owner that finds its file gone begins a fresh glass', async ($, on) => {
  const { d, clock } = engine(on)
  await start($)
  await clock.settle()
  const [f] = pouring(d)
  d.files.delete(f.path)   // a sweeper carded it
  await clock.advance(60_000)
  const [g] = pouring(d)
  expect(g.id).toBe(idOf(T0 + 60_000, await seedOf(SID, T0 + 60_000)))
  expect(g.layers).toEqual([])
})

test('two adopters: the one whose claim misses begins a fresh glass and leaves the other\'s file alone', async ($, on) => {
  const mine = await own(T0 - 10_000)
  const { d, clock } = engine(on, { files: { [mine.path]: mine.text } })
  // the other process writes its claim between this one's read and its write
  d.before(mine.path, () => d.put(mine.path, mine.text.replace(`"heartbeat":${T0 - 10_000}`, `"heartbeat":${T0}`)))
  await start($)
  await clock.settle()
  const files = pouring(d)
  expect(files).toHaveLength(2)
  expect(files.find(f => f.id === mine.id)!.heartbeat).toBe(T0)
  const fresh = files.find(f => f.id !== mine.id)!
  expect(fresh).toMatchObject({ id: idOf(T0, await seedOf(SID, T0)), layers: [] })
  await end($, 'prompt_input_exit')
  expect(pouring(d).map(f => f.id)).toEqual([mine.id])
})
