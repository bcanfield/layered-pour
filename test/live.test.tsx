import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { disk } from './disk'

// The live glass through the plugin seam: events go in through the engine's `$`,
// pictures come out of the seats the terminal mounts (spec §3.1, §4, §13, §14.1).

const SID = 'live-test-session'

/** The engine beneath the plugin: session id, surfaces, commands, tool results, a mocked clock. */
function engine(on: On, { surfaces = ['terminal'] as string[], env = { COLORTERM: 'truecolor' } as Record<string, string>, store = {} as Record<string, unknown>, now = 1_000_000 } = {}) {
  on('session.id', () => ({ value: SID }))
  on('session.surfaces', () => ({ value: surfaces as any }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('tool.call', () => ({ result: {} }))
  on('agent.spawn', (_, e) => ({ model: e.parentModel, agentId: 'a1' }))
  on('session.compact', (_, e) => ({ messages: e.messages }) as any)
  mock.env(on, env)
  mock.store(on, store)
  disk(on)
  return mock.clock(on, { now })
}

const start = ($: any, surface: 'terminal' | null = 'terminal') =>
  $.session.start({ cwd: '/', surface, isInteractive: surface !== null })

const typed = ($: any, text: string) => $.turn.start({ text, turnId: 't-' + text.length })

const ABOVE = (bodyColumns = 80) => ({
  hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns,
  scroll: { offset: 0, bodyRows: 20 }, view: {},
})
const mainScreen = { columns: 85, rows: 40, isFullscreen: false }
const fullscreen = { columns: 85, rows: 40, isFullscreen: true }

const band = ($: any, bodyColumns = 80) =>
  $.ui.mount({ plugin: 'layered-pour', surface: 'terminal', component: 'AbovePrompt', props: ABOVE(bodyColumns), viewport: mainScreen })

type Cell = { ch: string, fg: number, bg: number }
/** A Raster's cells, decoded from the packed little-endian u32 triplets, as rows. */
function cellsOf(raster: { props: Record<string, unknown> }): Cell[][] {
  const { cells, columns, rows } = raster.props as { cells: string, columns: number, rows: number }
  const bin = atob(cells)
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0))
  const w = new Uint32Array(bytes.buffer)
  return Array.from({ length: rows }, (_, y) => Array.from({ length: columns }, (_, x) => {
    const i = (y * columns + x) * 3
    return { ch: String.fromCodePoint(w[i]!), fg: w[i + 1]!, bg: w[i + 2]! }
  }))
}
const text = (rows: Cell[][]) => rows.map(r => r.map(c => c.ch).join(''))

test('the band shows the empty glass from session start on a main-screen terminal', async ($, on) => {
  engine(on)
  await start($)

  const ui = await band($)
  const raster = await ui.find({ type: 'Raster' })
  expect(raster).toBeDefined()
  const rows = text(cellsOf(raster!))
  expect(rows[0]).toBe('╭' + '─'.repeat(38) + '╴')
  expect(rows[1]).toBe('▐' + ' '.repeat(38) + ' ')
  expect(rows[2]).toBe('╰' + '─'.repeat(38) + '╴')
  await ui.unmount()
})

const label = async (ui: any) => (await ui.find({ type: 'Text', text: /pouring|·/ }))?.text

test('tool calls pour: the open stretch shows from its first event, and a typed prompt seals it', async ($, on) => {
  const clock = engine(on)
  await start($)
  const ui = await band($)

  await typed($, 'look around')
  expect(await label(ui)).toBe('pouring · talk')
  expect(text(cellsOf((await ui.find({ type: 'Raster' }))!))[1]).toBe('▐' + ' '.repeat(38) + ' ')

  await clock.advance(1000)
  await $.tool.call({ tool: 'Read', file_path: '/x' })
  await $.tool.call({ tool: 'Read', file_path: '/y' })
  expect(await label(ui)).toBe('pouring · reading')
  // the pour tip, in the first cell, nothing sealed yet
  expect(text(cellsOf((await ui.find({ type: 'Raster' }))!))[1]).toBe('▐╸' + ' '.repeat(37) + ' ')

  await typed($, 'now fix it')
  const mid = text(cellsOf((await ui.find({ type: 'Raster' }))!))[1]!
  // a thin read layer is 1 px: the first cell holds it on its left half; no tip while the new stretch is empty
  expect(mid.slice(0, 3)).toBe('▐▌ ')
  expect(await label(ui)).toBe('pouring · talk')
  await ui.unmount()
})

const BESIDE = { maxColumns: 30, floatRows: 8, floatColumns: 85, isWorking: false, view: {} }
const besideSeat = ($: any, surface: 'terminal' | 'desktop' = 'terminal', viewport: any = fullscreen) =>
  $.ui.mount({ plugin: 'layered-pour', surface, component: 'BesidePrompt', props: BESIDE, viewport })
/** The beside glass's rows as text: the cell draws Text runs (a BesidePrompt cell refuses Raster). */
async function glassRows(ui: any): Promise<string[]> {
  type El = { type: string, props?: Record<string, unknown>, children?: (El | string)[] }
  const textOf = (el: El | string): string => (typeof el === 'string' ? el : (el.children ?? []).map(textOf).join(''))
  const find = (el: El | string, ok: (el: El) => boolean): El | undefined => {
    if (typeof el === 'string') return undefined
    if (ok(el)) return el
    for (const c of el.children ?? []) { const f = find(c, ok); if (f) return f }
  }
  const cell = find(await ui.drawn(), el => el.type === 'Box' && el.props?.width === 9)
  const float = cell && find(cell, el => el.props?.position === 'absolute')
  const column = float && find(float, el => el !== float && el.props?.flexDirection === 'column')
  return (column?.children ?? []).map(textOf)
}
const attach = ($: any, viewport: any = fullscreen) => $.session.attach({ surface: 'terminal', clientId: 'terminal:default', viewport })

test('events before attach are buffered; the glass begins at the first attach, its start the clock there', async ($, on) => {
  // start 1_000_000 would seed a pint (╰─╯); 1_002_000 seeds a highball (╘═╛)
  const clock = engine(on, { surfaces: [] })
  await start($, null)
  await typed($, 'go')
  await $.tool.call({ tool: 'Bash', command: 'pnpm test' })
  expect(await glassRows(await besideSeat($))).toEqual([])

  await clock.advance(2000)
  await attach($)

  const ui = await besideSeat($)
  const rows = await glassRows(ui)
  expect(rows.at(-1)).toBe(' ╘════╛ ')
  // the open stretch's stream, from the rim down: the buffered call is in the glass
  expect(rows.some(r => r.includes('┃'))).toBe(true)
  await ui.unmount()
})

test('a first seal before any attach marks the session headless: nothing is drawn, ever', async ($, on) => {
  const clock = engine(on, { surfaces: [] })
  await start($, null)
  await typed($, 'go')
  await $.tool.call({ tool: 'Read', file_path: '/x' })
  await typed($, 'again')
  await clock.advance(1000)
  await attach($, mainScreen)
  await $.tool.call({ tool: 'Read', file_path: '/y' })

  const ui = await band($)
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  expect(await label(ui)).toBeUndefined()
  await ui.unmount()
})

test('seat rule: fullscreen terminal stands the glance glass beside the prompt and leaves the band to the engine', async ($, on) => {
  engine(on)
  await start($)

  const above = await $.ui.mount({ plugin: 'layered-pour', surface: 'terminal', component: 'AbovePrompt', props: ABOVE(), viewport: fullscreen })
  expect(await above.find({ type: 'Raster' })).toBeUndefined()
  expect(await above.find({ type: 'Box', key: undefined, text: /▐/ })).toBeUndefined()
  await above.unmount()

  const ui = await besideSeat($)
  const tree = JSON.stringify(await ui.drawn())
  // a 9-column cell on the footer row, the glass floating from its foot, never anchored
  expect(tree).toContain('"width":9,"height":1')
  expect(tree).toContain('"position":"absolute","bottom":0')
  expect(tree).not.toContain('anchor')
  expect((await glassRows(ui)).length).toBeGreaterThan(8)
  await ui.unmount()
})

test('seat rule: the band on a main-screen terminal and in VS Code and mobile; no beside glass there', async ($, on) => {
  engine(on)
  await start($)

  const main = await besideSeat($, 'terminal', mainScreen)
  expect(await glassRows(main)).toEqual([])
  await main.unmount()

  for (const surface of ['vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ plugin: 'layered-pour', surface, component: 'AbovePrompt', props: ABOVE(), viewport: mainScreen })
    // one Svg of the band's cells (ticket 15): its top row, the rim, is text stretched over 40 cells
    expect((await ui.find({ type: 'Svg' }))?.props.source).toContain('textLength="320" lengthAdjust="spacingAndGlyphs">╭' + '─'.repeat(38) + '╴</text>')
    await ui.unmount()
  }
  const desk = await $.ui.mount({ plugin: 'layered-pour', surface: 'desktop', component: 'AbovePrompt', props: ABOVE(), viewport: mainScreen })
  expect(await desk.find({ type: 'Text', text: /╭/ })).toBeUndefined()
  await desk.unmount()
})

test('a survey holds the band: the glass yields', async ($, on) => {
  engine(on)
  await start($)
  const ui = await $.ui.mount({ plugin: 'layered-pour', surface: 'terminal', component: 'AbovePrompt', props: { ...ABOVE(), hasSurvey: true }, viewport: mainScreen })
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  await ui.unmount()
})

// xterm's 256 colours from 16 up, as exact RGB words (the cube and the grey ramp).
const LEVEL = [0, 95, 135, 175, 215, 255]
const XTERM = new Set(Array.from({ length: 240 }, (_, j) => {
  const i = j + 16
  if (i >= 232) { const v = 8 + 10 * (i - 232); return (v << 16) | (v << 8) | v }
  const k = i - 16
  return (LEVEL[Math.floor(k / 36)]! << 16) | (LEVEL[Math.floor(k / 6) % 6]! << 8) | LEVEL[k % 6]!
}))
const DEFAULT = 0x01000000

async function poured($: any, clock: any) {
  await typed($, 'go')
  for (const tool of ['Read', 'Read', 'Edit', 'Edit', 'Edit'] as const) await $.tool.call({ tool, file_path: '/x', old_string: 'a', new_string: 'b' })
  await clock.advance(1000)
  await typed($, 'more')
  await $.tool.call({ tool: 'Bash', command: 'pnpm build' })
}

test('truecolor: the band is one Raster in the art\'s own colours', async ($, on) => {
  const clock = engine(on, { env: { COLORTERM: 'truecolor' } })
  await start($)
  await poured($, clock)
  const ui = await band($)
  const cells = cellsOf((await ui.find({ type: 'Raster' }))!)
  expect(cells[0]![0]).toEqual({ ch: '╭', fg: 0x8fa6b2, bg: DEFAULT })
  expect(cells[1]!.some(c => c.ch === '▌' && c.fg !== DEFAULT)).toBe(true)
  await ui.unmount()
})

test('256 (tmux without CLAUDE_CODE_TMUX_TRUECOLOR): a Raster whose every colour is an exact xterm entry', async ($, on) => {
  const clock = engine(on, { env: { COLORTERM: 'truecolor', TMUX: '/tmp/tmux-1/default,1,0' } })
  await start($)
  await poured($, clock)
  const ui = await band($)
  const cells = cellsOf((await ui.find({ type: 'Raster' }))!)
  expect(cells[0]![0]).toEqual({ ch: '╭', fg: 0x87afaf, bg: DEFAULT }) // glass wall, index 109
  const colours = cells.flat().flatMap(c => [c.fg, c.bg]).filter(c => c !== DEFAULT)
  expect(colours.length).toBeGreaterThan(10)
  expect(colours.filter(c => !XTERM.has(c))).toEqual([])
  await ui.unmount()
})

test('16: Text runs with ANSI anchor hexes, the walls 7 dim; no Raster', async ($, on) => {
  const clock = engine(on, { env: { TERM: 'xterm' } })
  await start($)
  await poured($, clock)
  const ui = await band($)
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  const edge = await ui.find({ type: 'Text', text: /^╭─+╴$/ })
  expect(edge?.props).toMatchObject({ color: '#a0a0a0', dimColor: true })
  const colours = (await ui.findAll({ type: 'Text' })).flatMap((t: any) => [t.props.color, t.props.backgroundColor]).filter(Boolean)
  expect(colours.filter((c: string) => !/^#(00|a0|ff)(00|a0|ff)(00|a0|ff)$/.test(c))).toEqual([])
  await ui.unmount()
})

test('none (NO_COLOR): Text runs with no colour at all, shade textures for liquid', async ($, on) => {
  const clock = engine(on, { env: { COLORTERM: 'truecolor', NO_COLOR: '1' } })
  await start($)
  await poured($, clock)
  const ui = await band($)
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  const texts = await ui.findAll({ type: 'Text' })
  expect(texts.filter((t: any) => t.props.color || t.props.backgroundColor)).toEqual([])
  expect(texts.some((t: any) => /[░▒]/.test(t.text))).toBe(true)
  await ui.unmount()
})

const BESIDE_TIERS: [string, Record<string, string>, (c: string[]) => void][] = [
  ['truecolor', { COLORTERM: 'truecolor' }, c => expect(c).toContain('#8fa6b2')],
  ['256', { COLORTERM: 'truecolor', TMUX: 't' }, c => expect(c.filter(h => !XTERM.has(parseInt(h.slice(1), 16)))).toEqual([])],
  ['16', { TERM: 'xterm' }, c => expect(c.filter(h => !/^#(00|a0|ff){3}$/.test(h))).toEqual([])],
  ['none', { NO_COLOR: '1' }, c => expect(c).toEqual([])],
]
for (const [tier, env, check] of BESIDE_TIERS) {
  test(`the beside glass draws Text runs in ${tier}, painted by that tier`, async ($, on) => {
    const clock = engine(on, { env })
    await start($)
    await poured($, clock)
    const ui = await besideSeat($)
    expect(await ui.find({ type: 'Raster' })).toBeUndefined()
    expect((await glassRows(ui)).length).toBeGreaterThan(8)
    check((await ui.findAll({ type: 'Text' })).flatMap((t: any) => [t.props.color, t.props.backgroundColor]).filter(Boolean))
    await ui.unmount()
  })
}

test('the stored colors override wins; a command that sees isColorless draws none', async ($, on) => {
  const clock = engine(on, { env: { COLORTERM: 'truecolor' }, store: { colors: '16' } })
  await start($)
  await poured($, clock)
  const ui = await band($)
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /^╭─+╴$/ }))?.props).toMatchObject({ color: '#a0a0a0', dimColor: true })
  await ui.unmount()
})

test('a command that sees isColorless redraws in none', async ($, on) => {
  const clock = engine(on, { env: { COLORTERM: 'truecolor' } })
  await start($)
  await poured($, clock)
  const ui = await band($)
  expect(await ui.find({ type: 'Raster' })).toBeDefined()
  await $.command.run({ command: 'shelf', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80, isColorless: true } })
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  expect((await ui.findAll({ type: 'Text' })).filter((t: any) => t.props.color)).toEqual([])
  await ui.unmount()
})

test('the band sizes itself to bodyColumns (§9.7): narrower, then the label drops; never wider than the body', async ($, on) => {
  const clock = engine(on)
  await start($)
  await typed($, 'go')
  await clock.advance(1000)
  await $.tool.call({ tool: 'Read', file_path: '/x' })
  // 'pouring · reading' is 17 columns
  for (const [body, Wb, shown] of [[80, 40, true], [50, 32, true], [38, 20, true], [37, 37, false], [12, 12, false]] as const) {
    const ui = await band($, body)
    const raster = await ui.find({ type: 'Raster' })
    expect(raster?.props.columns, `bodyColumns ${body}`).toBe(Wb)
    expect(await label(ui), `bodyColumns ${body}`).toBe(shown ? 'pouring · reading' : undefined)
    expect(Wb + (shown ? 1 + 17 : 0)).toBeLessThanOrEqual(body)
    await ui.unmount()
  }
})

test('subagent tool calls pour into the parent glass; a subagent turn never seals', async ($, on) => {
  const clock = engine(on)
  await start($)
  await typed($, 'delegate')
  await $.agent.spawn({ tool_use_id: 'tu1', prompt: 'p', description: 'd', subagentType: 'Explore', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm' } as any)
  await $.turn.start({ text: 'subagent prompt', turnId: 'sub', agentId: 'a1' })
  await clock.advance(1000)
  await $.tool.call({ tool: 'Edit', file_path: '/x', old_string: 'a', new_string: 'b', agentId: 'a1' })
  const ui = await band($)
  expect(await label(ui)).toBe('pouring · editing')
  // still one open stretch: nothing sealed, the tip in the first cell
  expect(text(cellsOf((await ui.find({ type: 'Raster' }))!))[1]!.slice(0, 2)).toBe('▐╸')
  await ui.unmount()
})

test('the 15 s tick seals a stretch 5 minutes after it opened, idle', async ($, on) => {
  const clock = engine(on)
  await start($)
  await typed($, 'go')
  await $.tool.call({ tool: 'Bash', command: 'pnpm test' })
  const ui = await band($)
  await clock.advance(4 * 60_000 + 45_000)
  expect(text(cellsOf((await ui.find({ type: 'Raster' }))!))[1]!.slice(0, 2)).toBe('▐╸')
  await clock.advance(15_000)
  // sealed by the tick: a thin run layer in the first cell, no tip, label back to the last layer's kind
  expect(text(cellsOf((await ui.find({ type: 'Raster' }))!))[1]!.slice(0, 3)).toBe('▐▌ ')
  expect(await label(ui)).toBe('pouring · running')
  await ui.unmount()
})

test('the mod\'s own commands never seal', async ($, on) => {
  const clock = engine(on)
  await start($)
  await typed($, 'go')
  await clock.advance(1000)
  await $.tool.call({ tool: 'Read', file_path: '/x' })
  await typed($, '/pour')
  await typed($, '/shelf all')
  const ui = await band($)
  expect(await label(ui)).toBe('pouring · reading')
  await ui.unmount()
})

test('band marks go through Raster (B-46): a fizz layer (8 spawns) and a swirl layer (compacted), sealed', async ($, on) => {
  const clock = engine(on)
  await start($)
  await typed($, 'fan out')
  for (let i = 0; i < 8; i++) {
    await $.agent.spawn({ tool_use_id: 'tu' + i, prompt: 'p', description: 'd', subagentType: 'Explore', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm' } as any)
    await $.tool.call({ tool: 'Read', file_path: '/x' + i, agentId: 'a1' })
  }
  await clock.advance(1000)
  await typed($, 'next')
  await $.tool.call({ tool: 'Edit', file_path: '/x', old_string: 'a', new_string: 'b' })
  await $.session.compact({ trigger: 'auto', messages: [{ role: 'user', text: 'hi', toolUses: [] }] } as any)
  await clock.advance(1000)
  await typed($, 'after')
  const ui = await band($)
  const rows = text(cellsOf((await ui.find({ type: 'Raster' }))!))
  expect(rows[0]!.slice(0, 4)).toBe('╭°─∘')
  expect(rows[1]).toContain('~')
  await ui.unmount()
})
