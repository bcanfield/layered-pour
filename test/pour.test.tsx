import { expect, mock, test } from 'claude-code/testing'
import type { CommandRunInput, On } from 'claude-code'
import type { Plugin } from 'claude-code/testing'
import { disk } from './disk'

// /pour through the plugin seam (spec §13 "The pane", §15, §12.1, §14.3, R-4): the command in; `ui.open`,
// `ui.close`, `$.store` and its reply out; the pane, band and beside seat as the terminal mounts them.

const SID = 'pour-test-session'
const CONFIG = '/cfg'

function engine(on: On, { panes = [] as any[], surfaces = ['terminal'], store = {} as Record<string, unknown>, env = { COLORTERM: 'truecolor', CLAUDE_CONFIG_DIR: CONFIG } as Record<string, string> } = {}) {
  on('session.id', () => ({ value: SID }))
  on('session.surfaces', () => ({ value: surfaces as any }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('tool.call', () => ({ result: {} }))
  const opened: any[] = []
  const closed: any[] = []
  on('ui.open', (_, e) => { opened.push(e); return { value: { isPlaced: true } } as any })
  on('ui.close', (_, e) => { closed.push(e); return { value: undefined } as any })
  on('ui.panes', () => ({ value: panes }))
  mock.env(on, env)
  // the store, answered from memory and readable by the test
  const kept: Record<string, unknown> = { ...store }
  on('store.get', (_, e) => ({ value: kept[e.key] }) as any)
  on('store.set', (_, e) => { kept[e.key] = e.value; return { value: undefined } as any })
  const d = disk(on)
  const clock = mock.clock(on, { now: 1_000_000 })
  return { d, clock, opened, closed, kept }
}

const start = ($: any) => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
const typed = ($: any, text: string) => $.turn.start({ text, turnId: 't-' + text })
const end = ($: any, reason: string) => $.session.end({ reason, sessionId: SID, resume: { id: SID } } as any)

const command = (name: string, args = '', isColorless?: true): CommandRunInput => ({
  command: name, args, origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 100, ...(isColorless ? { isColorless } : {}) },
})
const run = ($: any, args = '', isColorless?: true) => $.command.run(command('pour', args, isColorless))

async function pour($: any, clock: any) {
  await typed($, 'go')
  for (const tool of ['Read', 'Read', 'Edit', 'Edit', 'Edit'] as const) await $.tool.call({ tool, file_path: '/x', old_string: 'a', new_string: 'b' })
  await clock.advance(1000)
  await typed($, 'more')
  await $.tool.call({ tool: 'Bash', command: 'pnpm build' })
}

const PANE = (title = 'Glass', bodyColumns = 40) => ({
  plugin: 'layered-pour', surface: 'terminal' as const, component: 'Pane' as const, requestId: 'layered-pour',
  props: { title, isFocused: true, bodyColumns, placement: 'inline' as const, scroll: { offset: 0, bodyRows: 30 }, view: {} },
})
const pane = ($: any, title?: string) => $.ui.mount(PANE(title))
const ABOVE = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 80, scroll: { offset: 0, bodyRows: 20 }, view: {} }
const band = ($: any) => $.ui.mount({ plugin: 'layered-pour', surface: 'terminal', component: 'AbovePrompt', props: ABOVE, viewport: { columns: 85, rows: 40, isFullscreen: false } })
const BESIDE = { maxColumns: 30, floatRows: 8, floatColumns: 85, isWorking: false, view: {} }
const beside = ($: any) => $.ui.mount({ plugin: 'layered-pour', surface: 'terminal', component: 'BesidePrompt', props: BESIDE, viewport: { columns: 85, rows: 40, isFullscreen: true } })

/** The person's Escape, as a pane close the engine raises: an inline plugin's `/esc` closes the pane. */
const person: Plugin = {
  name: 'person',
  register: on => {
    on('command.run', { command: 'esc' }, async $ => { await $.ui.close({ id: 'layered-pour' }); return {} })
  },
}
const escape = ($: any) => $.command.run(command('esc'))

const USAGE = 'Usage: /pour [hide | show | colors auto|truecolor|256|16|none]'

test('/pour opens the pane with the default placement: the full live glass, the band label dimmed under it', async ($, on) => {
  const { clock, opened } = engine(on)
  await start($)
  await pour($, clock)

  const ran = await run($)
  expect(ran.text).toBeUndefined()
  expect(opened).toHaveLength(1)
  expect(opened[0]).toMatchObject({ id: 'layered-pour', title: 'Glass', focus: true, closeOnEscape: true })
  expect(opened[0].placement).toBeUndefined()

  const ui = await pane($)
  const raster = await ui.find({ type: 'Raster' })
  // the full size of every shape is 16 columns wide (§9.3)
  expect(raster?.props.columns).toBe(16)
  const label = await ui.find({ type: 'Text', text: 'pouring · running' })
  expect(label?.props.dimColor).toBe(true)
  await ui.unmount()
})

test('while the pane shows the glass neither the band nor the beside glass is drawn; Escape brings them back', { plugins: [person] }, async ($, on) => {
  const { clock, closed } = engine(on)
  await start($)
  await pour($, clock)
  const b = await band($)
  const s = await beside($)
  expect(await b.find({ type: 'Raster' })).toBeDefined()
  expect(await s.find({ type: 'Text' })).toBeDefined()

  await run($)
  expect(await b.find({ type: 'Raster' })).toBeUndefined()
  expect(await s.find({ type: 'Text' })).toBeUndefined()

  await escape($)
  expect(closed).toEqual([{ id: 'layered-pour', origin: { kind: 'plugin' } }])
  expect(await b.find({ type: 'Raster' })).toBeDefined()
  expect(await s.find({ type: 'Text' })).toBeDefined()
  await b.unmount()
  await s.unmount()
})

test('/shelf while the glass pane is open switches it to the shelf, and /pour switches back (R-4)', async ($, on) => {
  const { clock, opened } = engine(on)
  await start($)
  await pour($, clock)
  await run($)
  const b = await band($)

  await $.command.run(command('shelf'))
  expect(opened.map(o => [o.id, o.title])).toEqual([['layered-pour', 'Glass'], ['layered-pour', 'Shelf']])
  const shelf = await pane($, 'Shelf')
  expect(await shelf.find({ type: 'Text', text: /0 glasses/ })).toBeDefined()
  expect(await shelf.find({ type: 'Text', text: 'pouring · running' })).toBeUndefined()
  // the shelf shows no live glass, so the band draws it again
  expect(await b.find({ type: 'Raster' })).toBeDefined()
  await shelf.unmount()

  await run($)
  expect(opened.at(-1)).toMatchObject({ id: 'layered-pour', title: 'Glass' })
  const glass = await pane($)
  expect(await glass.find({ type: 'Text', text: 'pouring · running' })).toBeDefined()
  expect(await b.find({ type: 'Raster' })).toBeUndefined()
  await glass.unmount()
  await b.unmount()
})

test('a glass finished under the open pane shows its name and archetype there, and raises no toast', async ($, on) => {
  const { d, clock } = engine(on)
  await start($)
  await pour($, clock)
  const s = await beside($)
  await run($)
  const ui = await pane($)

  await end($, 'clear')
  await clock.advance(540)
  const card = JSON.parse([...d.files.entries()].find(([p]) => p.startsWith(`${CONFIG}/layered-pour/cards/`))![1].text)
  expect((await ui.find({ type: 'Text', text: card.name }))?.props.dimColor).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: card.archetype }))?.props.dimColor).toBe(true)
  expect(await ui.find({ type: 'Text', text: /pouring/ })).toBeUndefined()
  expect(d.toasts).toEqual([])
  await ui.unmount()
  await s.unmount()
})

test('/pour hide hides the live glass in every seat and its finish toast, persisted; /pour show brings it back', async ($, on) => {
  const { d, clock, kept } = engine(on)
  await start($)
  await pour($, clock)
  const b = await band($)
  const s = await beside($)

  expect((await run($, 'hide')).text).toBeUndefined()
  expect(kept.hide).toBe(true)
  expect(await b.find({ type: 'Raster' })).toBeUndefined()
  expect(await s.find({ type: 'Text' })).toBeUndefined()
  await end($, 'clear')
  await clock.advance(540)
  expect(d.toasts).toEqual([])

  expect((await run($, 'show')).text).toBeUndefined()
  expect(kept.hide).toBe(false)
  expect(await b.find({ type: 'Raster' })).toBeDefined()
  expect(await s.find({ type: 'Text' })).toBeDefined()
  await b.unmount()
  await s.unmount()
})

test('a stored hide is read at session start', async ($, on) => {
  const { clock } = engine(on, { store: { hide: true } })
  await start($)
  await pour($, clock)
  const b = await band($)
  expect(await b.find({ type: 'Raster' })).toBeUndefined()
  await run($, 'show')
  expect(await b.find({ type: 'Raster' })).toBeDefined()
  await b.unmount()
})

test('/pour colors persists the override and the next draw takes it; auto detects again', async ($, on) => {
  const { clock, kept } = engine(on)
  await start($)
  await pour($, clock)
  const b = await band($)
  expect(await b.find({ type: 'Raster' })).toBeDefined()

  expect((await run($, 'colors 16')).text).toBeUndefined()
  expect(kept.colors).toBe('16')
  expect(await b.find({ type: 'Raster' })).toBeUndefined()
  expect((await b.find({ type: 'Text', text: /^╭─+╴$/ }))?.props).toMatchObject({ color: '#a0a0a0', dimColor: true })

  await run($, 'colors none')
  expect((await b.findAll({ type: 'Text' })).filter((t: any) => t.props.color)).toEqual([])

  await run($, 'colors auto')
  expect(kept.colors).toBe('auto')
  expect(await b.find({ type: 'Raster' })).toBeDefined()
  await b.unmount()
})

test('a /pour that sees a colourless presentation draws the none tier', async ($, on) => {
  const { clock } = engine(on)
  await start($)
  await pour($, clock)
  await run($, '', true)
  const ui = await pane($)
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  expect((await ui.findAll({ type: 'Text' })).filter((t: any) => t.props.color)).toEqual([])
  await ui.unmount()
})

test('any other argument answers the one usage line and changes nothing', async ($, on) => {
  const { opened, kept } = engine(on)
  await start($)
  for (const args of ['nonsense', 'colors', 'colors 88', 'colors 16 256', 'hide now', 'show please', 'colors  ']) {
    expect((await run($, args)).text).toBe(USAGE)
  }
  expect(opened).toEqual([])
  expect(kept.colors).toBeUndefined()
  expect(kept.hide).toBeUndefined()
})

test('before any glass begins the pane says so', async ($, on) => {
  engine(on, { surfaces: [] })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false })
  await run($)
  const ui = await pane($)
  expect(await ui.find({ type: 'Text', text: 'No glass is pouring yet.' })).toBeDefined()
  await ui.unmount()
})

test('after a module reload the engine still holds the pane open: it shows the glass and the band stands down', async ($, on) => {
  const { clock } = engine(on, { panes: [{ id: 'layered-pour', title: 'Glass', isShown: true, isFocused: false, isPlaced: true }] })
  await start($)
  await pour($, clock)
  const b = await band($)
  expect(await b.find({ type: 'Raster' })).toBeUndefined()
  const ui = await pane($)
  expect(await ui.find({ type: 'Text', text: 'pouring · running' })).toBeDefined()
  await ui.unmount()
  await b.unmount()
})
