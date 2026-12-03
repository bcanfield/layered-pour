import { expect, mock, test } from 'claude-code/testing'
import type { CommandRunInput, On } from 'claude-code'
import { disk } from './disk'
import { FILES } from './fixtures/shelf-cards.mjs'

// Every seat on every element table (§13, §17, §18): BesidePrompt, AbovePrompt and both Pane modes mounted as
// the terminal, the desktop app, VS Code and the mobile apps would, each tree checked by that surface's table
// (`drawn()` rejects what the surface refuses). Off the terminal there is no tier (§12.1): always truecolor hex.

const SID = 'surfaces-test-session'
const CARDS = '/cfg/layered-pour/cards'

function engine(on: On, { env = { COLORTERM: 'truecolor', CLAUDE_CONFIG_DIR: '/cfg' } as Record<string, string>, store = {} as Record<string, unknown>, files = FILES } = {}) {
  on('session.id', () => ({ value: SID }))
  on('session.surfaces', () => ({ value: ['terminal'] as any }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('tool.call', () => ({ result: {} }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as any)
  on('ui.panes', () => ({ value: [] }))
  mock.env(on, env)
  mock.store(on, store)
  const seed: Record<string, string> = {}
  for (const [name, text] of files) seed[`${CARDS}/${name}`] = text
  disk(on, seed)
  return mock.clock(on, { now: 1_000_000 })
}

async function pouring($: any, clock: any) {
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  for (const tool of ['Read', 'Read', 'Edit', 'Edit', 'Edit'] as const) await $.tool.call({ tool, file_path: '/x', old_string: 'a', new_string: 'b' })
  await clock.advance(1000)
  await $.turn.start({ text: 'more', turnId: 't2' })
  await $.tool.call({ tool: 'Bash', command: 'pnpm build' })
}

const command = (name: string, args = ''): CommandRunInput => ({
  command: name, args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 160 },
})

type Surface = 'terminal' | 'desktop' | 'vscode' | 'mobile'
const VIEW = (isFullscreen: boolean) => ({ columns: 160, rows: 48, isFullscreen })
const viewport = (surface: Surface, fullscreen: boolean) => (surface === 'terminal' ? VIEW(fullscreen) : undefined)

const BESIDE = { maxColumns: 30, floatRows: 8, floatColumns: 160, isWorking: false, view: {} }
const ABOVE = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 12, bodyColumns: 100, scroll: { offset: 0, bodyRows: 11 }, view: {} }
const PANE = (title: string, placement: string, bodyColumns = 100) =>
  ({ title, isFocused: true, bodyColumns, placement, scroll: { offset: 0, bodyRows: 40 }, view: {} })

const mount = ($: any, surface: Surface, component: string, props: object, fullscreen = true) =>
  $.ui.mount({ plugin: 'layered-pour', surface, component, props, viewport: viewport(surface, fullscreen), ...(component === 'Pane' ? { requestId: 'layered-pour' } : {}) })

/** How the glass came out: a Raster, an Svg, the desktop's mono grid, Text half-blocks, or nothing of ours. */
async function what(ui: any) {
  const tree = JSON.stringify(await ui.drawn()) // rejects when the surface's table refuses the tree
  const kind = (await ui.find({ type: 'Raster' })) ? 'Raster'
    : (await ui.find({ type: 'Svg' })) ? 'Svg'
    : tree.includes('"mono":true') ? 'mono'
    : (await ui.find({ type: 'Text', text: /[▀▄▌▐]/ })) ? 'Text'
    : 'none'
  await ui.unmount()
  return kind
}

const SEATS: { surface: Surface, fullscreen: boolean, beside: string, above: string }[] = [
  { surface: 'terminal', fullscreen: true, beside: 'Text', above: 'none' },
  { surface: 'terminal', fullscreen: false, beside: 'none', above: 'Raster' },
  { surface: 'desktop', fullscreen: false, beside: 'mono', above: 'none' },
  { surface: 'vscode', fullscreen: false, beside: 'none', above: 'Svg' },
  { surface: 'mobile', fullscreen: false, beside: 'none', above: 'Svg' },
]

for (const s of SEATS) {
  test(`${s.surface}${s.surface === 'terminal' ? (s.fullscreen ? ' fullscreen' : ' main screen') : ''}: beside → ${s.beside}, band → ${s.above}`, async ($, on) => {
    const clock = engine(on)
    await pouring($, clock)
    expect(await what(await mount($, s.surface, 'BesidePrompt', BESIDE, s.fullscreen))).toBe(s.beside)
    expect(await what(await mount($, s.surface, 'AbovePrompt', ABOVE, s.fullscreen))).toBe(s.above)
  })
}

const PANES: { surface: Surface, placement: string, glass: string, shelf: string }[] = [
  { surface: 'terminal', placement: 'dock', glass: 'Raster', shelf: 'Raster' },
  { surface: 'desktop', placement: 'dock', glass: 'Svg', shelf: 'Svg' },
  { surface: 'desktop', placement: 'widget', glass: 'Svg', shelf: 'Svg' },
  { surface: 'vscode', placement: 'dock', glass: 'Svg', shelf: 'Svg' },
  { surface: 'mobile', placement: 'full', glass: 'Svg', shelf: 'Svg' },
]

for (const p of PANES) {
  test(`${p.surface} pane (${p.placement}): glass → ${p.glass}, shelf → ${p.shelf}`, async ($, on) => {
    const clock = engine(on)
    await pouring($, clock)
    await $.command.run(command('pour'))
    expect(await what(await mount($, p.surface, 'Pane', PANE('Glass', p.placement)))).toBe(p.glass)
    await $.command.run(command('shelf'))
    expect(await what(await mount($, p.surface, 'Pane', PANE('Shelf', p.placement)))).toBe(p.shelf)
  })
}

const ANCHORS_16 = /#(a0|00|ff)(a0|00|ff)(a0|00|ff)/

test('off the terminal the colours are truecolor hex whatever the tier settings say', async ($, on) => {
  // NO_COLOR and a stored /pour colors 16: the terminal draws 16 (the override wins, B-81), the others truecolor
  const clock = engine(on, { env: { NO_COLOR: '1', CLAUDE_CONFIG_DIR: '/cfg' }, store: { colors: '16' } })
  await pouring($, clock)

  const term = await mount($, 'terminal', 'AbovePrompt', ABOVE, false)
  expect(await term.find({ type: 'Raster' })).toBeUndefined()
  expect(JSON.stringify(await term.drawn())).toContain('"color":"#a0a0a0","dimColor":true')
  await term.unmount()

  // the glass wall's truecolor #8FA6B2 (§9.5), never a 256 entry (109 = #87afaf) or a 16 anchor
  const band = await mount($, 'vscode', 'AbovePrompt', ABOVE)
  const source: string = (await band.find({ type: 'Svg' }))!.props.source as string
  expect(source).toContain('fill="#8fa6b2"')
  expect(source).not.toContain('#87afaf')
  expect(source).not.toMatch(ANCHORS_16)
  await band.unmount()

  const desk = await mount($, 'desktop', 'BesidePrompt', BESIDE)
  const colours = (await desk.findAll({ type: 'Text' })).flatMap((t: any) => [t.props.color, t.props.backgroundColor]).filter(Boolean)
  expect(colours).toContain('#8fa6b2')
  for (const c of colours) expect(c).toMatch(/^#[0-9a-f]{6}$/)
  expect((await desk.findAll({ type: 'Text' })).some((t: any) => t.props.dimColor)).toBe(false)
  await desk.unmount()
})

test('the VS Code band is one Svg 3 rows tall, inside its 12-row seat', async ($, on) => {
  const clock = engine(on)
  await pouring($, clock)
  const band = await mount($, 'vscode', 'AbovePrompt', ABOVE)
  const svgs = await band.findAll({ type: 'Svg' })
  expect(svgs).toHaveLength(1)
  expect(svgs[0]!.props.height).toBe(3 * 16)
  expect(svgs[0]!.props.height as number).toBeLessThanOrEqual(ABOVE.maxRows * 16)
  expect(svgs[0]!.props.alt).toBe('pouring · running')
  // the label still stands beside it as Text, dimmed
  expect((await band.find({ type: 'Text', text: 'pouring · running' }))?.props.dimColor).toBe(true)
})

test('the desktop beside glass: a mono Box, each glyph its own width-1 Box', async ($, on) => {
  const clock = engine(on)
  await pouring($, clock)
  const desk = await mount($, 'desktop', 'BesidePrompt', BESIDE)
  type El = { type: string, props?: any, children?: El[] | string }
  const find = (el: El): El | undefined => el.props?.mono ? el : (Array.isArray(el.children) ? el.children.map(find).find(Boolean) : undefined)
  const grid = find(await desk.drawn() as any)!
  expect(grid).toBeTruthy()
  const rows = grid.children as El[]
  expect(rows.length).toBeGreaterThan(8)
  for (const row of rows) {
    for (const cell of row.children as El[]) {
      expect(cell.type).toBe('Box')
      expect(cell.props.width).toBe(1)
      const [t] = cell.children as El[]
      expect(t!.type).toBe('Text')
      expect([...JSON.stringify(t!.children).replace(/^\["?|"?\]$/g, '').replace(/^"|"$/g, '')]).toHaveLength(1)
    }
  }
  // the glance glass is 8 columns wide (§9.3)
  expect((rows[rows.length - 1]!.children as El[]).length).toBe(8)
})

test('the shelf off the terminal: one Svg per shelf row, the labels as Text', async ($, on) => {
  const clock = engine(on)
  await pouring($, clock)
  await $.command.run(command('shelf'))
  // 100 columns hold 5 slots: the 8 shown glasses stand on 2 shelves
  const ui = await mount($, 'mobile', 'Pane', PANE('Shelf', 'full', 100))
  const svgs = await ui.findAll({ type: 'Svg' })
  expect(svgs).toHaveLength(2)
  expect(svgs[0]!.props.width).toBe(5 * 18 * 8)
  expect(svgs[0]!.props.alt).toMatch(/^Shelf: /)
  expect(await ui.find({ type: 'Text', text: 'The Bitter' })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /12 glasses since Nov 2026/ })).toBeTruthy()
})

test('the shelf in the desktop widget: the newest glass and the count only', async ($, on) => {
  const clock = engine(on)
  await pouring($, clock)
  await $.command.run(command('shelf'))
  const ui = await mount($, 'desktop', 'Pane', PANE('Shelf', 'widget', 30))
  const svgs = await ui.findAll({ type: 'Svg' })
  expect(svgs).toHaveLength(1)
  expect(svgs[0]!.props.width).toBe(16 * 8)
  const texts = (await ui.findAll({ type: 'Text' })).map((t: any) => t.text)
  expect(texts).toEqual(['12 glasses'])
})

test('the glass pane in the desktop widget is still the full glass, its label under it', async ($, on) => {
  const clock = engine(on)
  await pouring($, clock)
  await $.command.run(command('pour'))
  const ui = await mount($, 'desktop', 'Pane', PANE('Glass', 'widget', 30))
  const svg = await ui.find({ type: 'Svg' })
  expect(svg?.props.width).toBe(16 * 8)
  expect((await ui.find({ type: 'Text', text: 'pouring · running' }))?.props.dimColor).toBe(true)
})
