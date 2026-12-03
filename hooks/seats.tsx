// Seats (spec §13): which seat draws the live glass on each surface, through Picture, Paint and elements.
//
//   band (AbovePrompt)          terminal on the main screen, and every surface but terminal and desktop
//   glance glass (BesidePrompt) terminal in fullscreen, and the desktop; AbovePrompt passes there.
//                               Text runs on the terminal (the cell refuses Raster, §24 A-1); the desktop's mono
//                               grid (the cell refuses Svg too).
//   the pane (Pane)             one pane, `layered-pour`: glass mode (`/pour`, §13) or shelf mode (`/shelf`, §17).
//                               While it shows the glass, neither seat draws it (R-4).
//
// Off the terminal (§13, §17) the band, the pane's glass and each shelf row are one Svg, in truecolor (§12.1).
// No Spinner hook (§14.2).
import type { CommandRunInput, CommandRunResult, EngineInterface, RenderInput } from 'claude-code'
import { paint } from './draw/paint.mjs'
import type { Tier } from './core/tier.mjs'
import { cellsElement, svgElement, type Via } from './elements'
import { rowSvgs } from './draw/svg.mjs'
import { snapshot, pictureOf, drawnIn, onCommand, setHidden, isHidden, setPaneGlass, paneShowsGlass } from './live'
import { readShelf, type Shelf } from './disk'
import { layout, mounted, GLASS_W, SLOT, type Block, type Row } from './shelf/layout.mjs'

type $ = EngineInterface
type Next = (e: any) => any

/** §13's rule: the band where there is no beside seat. */
export const drawsBand = (e: { surface: string, viewport?: { isFullscreen?: boolean } }) =>
  onTerminal(e.surface) ? e.viewport?.isFullscreen !== true : e.surface !== 'desktop'

const onTerminal = (surface: string) => surface === 'terminal'

/** Off the terminal there is no tier: always truecolor hex (§12.1). */
const tierOn = (surface: string, tier: Tier): Tier => (onTerminal(surface) ? tier : 'truecolor')

/** The band, the pane and the shelf: Raster on the terminal (in truecolor and 256), one Svg elsewhere. */
const wide = (surface: string): Via => (onTerminal(surface) ? 'raster' : 'svg')
const ALT = 'Layered Pour glass'

/**
 * The motion probe (§14.3): a `Client` drawing nothing, whose module posts the viewer's reduce-motion
 * setting to the hooks (`ui.message`). Only where the surface's table has `Client`.
 */
function probe(els: { Client?: any }) {
  const { Client } = els
  return Client ? <Client key="motion" module="./motion.ts" width={0} height={0} /> : null
}

export function above($: $, e: RenderInput<'AbovePrompt'>, next: Next) {
  const s = snapshot()
  if (!s || e.props.hasSurvey || !drawsBand(e) || isHidden() || paneShowsGlass()) return next(e)
  const { grid, label } = pictureOf(s, 'band', e.props.bodyColumns)
  const tier = tierOn(e.surface, s.tier)
  const els = $.ui.resolve(e) as any
  const { Box, Text } = els
  drawnIn({ kind: 'band', columns: e.props.bodyColumns })
  return (
    <Box flexDirection="row">
      {probe(els)}
      {cellsElement(els, paint(grid, tier), tier, { key: 'band', via: wide(e.surface), alt: label || ALT })}
      {label ? (
        <Box flexDirection="column" marginLeft={1}>
          <Text> </Text>
          <Text dimColor wrap="truncate">{label}</Text>
        </Box>
      ) : null}
    </Box>
  )
}

/** Glance width 8 plus one blank: the cell's columns on the footer row (§13, T11). */
export const BESIDE_COLUMNS = 9

export function beside($: $, e: RenderInput<'BesidePrompt'>, next: Next) {
  const s = snapshot()
  if (!s || drawsBand(e) || e.props.maxColumns < BESIDE_COLUMNS || isHidden() || paneShowsGlass()) return next(e)
  const { grid } = pictureOf(s, 'glance')
  const tier = tierOn(e.surface, s.tier)
  // A BesidePrompt cell refuses Raster (engine 2.1.335): Text runs in every tier (§24 A-1); on the desktop the
  // glyphs stand on the mono grid (§13).
  const els = $.ui.resolve(e) as any
  const { Box, Text } = els
  drawnIn({ kind: 'beside' })
  return (
    <Box width={BESIDE_COLUMNS} height={1}>
      {probe(els)}
      <Box position="absolute" bottom={0} right={1} flexDirection="column">
        {cellsElement({ Box, Text }, paint(grid, tier), tier, { key: 'glass', via: onTerminal(e.surface) ? 'runs' : 'mono' })}
      </Box>
    </Box>
  )
}

// ---------------------------------------------------------------- the pane, its two modes (§13, §17)

export const PANE = 'layered-pour'
const SHELF_USAGE = 'Usage: /shelf [all]'
export const POUR_USAGE = 'Usage: /pour [hide | show | colors auto|truecolor|256|16|none]'
const COLORS = ['auto', 'truecolor', '256', '16', 'none']

/**
 * What the open pane shows: the live glass, or the shelf as last read with `all` and the tier the command
 * computed. Module memory (B-4); null while the pane is closed.
 */
let shown: { mode: 'glass' } | { mode: 'shelf', shelf: Shelf, all: boolean, tier: Tier } | null = null
let laid: { key: string, of: Shelf, blocks: Block[] } | null = null

/** Opening one mode while the other is open switches it (R-4): one id, retitled. */
function show($: $, mode: NonNullable<typeof shown>, open: Parameters<$['ui']['open']>[0]) {
  shown = mode
  setPaneGlass(mode.mode === 'glass')
  $.ui.invalidate('ui.render')
  $.ui.open(open).then(() => {}, () => {})
}

/** `ui.close` of the pane, by anyone: the seats draw the glass again. */
export function paneClosed($: $) {
  shown = null
  setPaneGlass(false)
  $.ui.invalidate('ui.render')
}

/** After a module reload the engine may still hold the pane open: it shows the glass (B-4: the mode is not kept). */
export async function paneReloaded($: $) {
  if (shown) return
  const panes = await $.ui.panes().catch(() => [])
  if (!panes.some(p => p.id === PANE)) return
  shown = { mode: 'glass' }
  setPaneGlass(true)
  $.ui.invalidate('ui.render')
}

/**
 * `/pour [hide | show | colors <tier>]` (§15): no argument opens the pane on the live glass with the default
 * placement (§13); the rest are persisted settings. Anything else answers the usage line. Never asks or waits.
 */
export async function pourCommand($: $, e: CommandRunInput): Promise<CommandRunResult> {
  const words = e.args.trim().split(/\s+/).filter(Boolean)
  const [verb, value, ...rest] = words
  if (verb === 'colors' && value !== undefined && COLORS.includes(value) && rest.length === 0) {
    await $.store.set('colors', value)
  } else if ((verb === 'hide' || verb === 'show') && value === undefined) {
    await setHidden($, verb === 'hide')
  } else if (verb !== undefined) {
    await onCommand($, e.presentation?.isColorless)
    return { text: POUR_USAGE }
  }
  await onCommand($, e.presentation?.isColorless)
  if (verb === undefined) show($, { mode: 'glass' }, { id: PANE, title: 'Glass', focus: true, closeOnEscape: true })
  return {}
}

/** `/shelf [all]`: (re-)read the shelf and open the pane full-window (§15, §17). Never awaits the pane. */
export async function shelfCommand($: $, e: CommandRunInput): Promise<CommandRunResult> {
  const args = e.args.trim()
  const tier = await onCommand($, e.presentation?.isColorless)
  if (args !== '' && args !== 'all') return { text: SHELF_USAGE }
  show($, { mode: 'shelf', shelf: await readShelf($), all: args === 'all', tier },
    { id: PANE, title: 'Shelf', placement: 'full', focus: true, closeOnEscape: true })
  return {}
}

function blocksOf(columns: number, tier: Tier): Block[] {
  const s = shown as Extract<typeof shown, { mode: 'shelf' }>
  const key = `${columns}|${tier}|${s.all}`
  if (laid?.key !== key || laid.of !== s.shelf) {
    laid = { key, of: s.shelf, blocks: layout(s.shelf.cards, { columns, tier, all: s.all, skipped: s.shelf.skipped }).blocks }
  }
  return laid.blocks
}

/**
 * One shelf: the glasses bottom-aligned over the board, then the labels. On the terminal one Raster per glass
 * and one for the board (§17); off it the glasses and board as one Svg, or one per glass and one for the board
 * when that passes the Svg's source cap (B-83).
 */
function rowOf(els: any, b: Row, tier: Tier, surface: string) {
  const { Box, Text, Svg } = els
  const drawn = b.draw()
  const { glasses, board } = drawn
  const alt = `Shelf: ${b.labels.map(l => l.name.join(' ')).join(', ')}`
  const svgs = !onTerminal(surface) && Svg ? rowSvgs(drawn, b.H) : null
  const art = svgs?.length === 1 ? svgElement(Svg, svgs[0]!, `r-${b.ids[0]}`, alt) : (
    <Box flexDirection="column">
      <Box flexDirection="row" height={b.H} alignItems="flex-end">
        {glasses.map((g, j) => (
          <Box width={GLASS_W} marginLeft={1} marginRight={1}>
            {svgs ? svgElement(Svg, svgs[j]!, `g-${b.ids[j]}`, b.labels[j]!.name.join(' '))
              : cellsElement(els, g, tier, { key: `g-${b.ids[j]}`, via: 'raster' })}
          </Box>
        ))}
      </Box>
      {svgs ? svgElement(Svg, svgs.at(-1)!, `b-${b.ids[0]}`, 'shelf board')
        : cellsElement(els, [board], tier, { key: `b-${b.ids[0]}`, via: 'raster' })}
    </Box>
  )
  return (
    <Box flexDirection="column" height={b.h}>
      {art}
      <Box mono={!onTerminal(surface)} flexDirection="row">
        {b.labels.map(l => (
          <Box width={GLASS_W} marginLeft={1} marginRight={1} flexDirection="column" alignItems="center">
            <Text wrap="truncate">{l.name[0]}</Text>
            <Text wrap="truncate">{l.name[1] ?? ' '}</Text>
            <Text dimColor wrap="truncate">{l.archetype}</Text>
          </Box>
        ))}
      </Box>
    </Box>
  )
}

/**
 * Glass mode (§13): the full upright live glass, and under it the band's label dimmed; once finished, the name and
 * archetype as on the shelf. The motion probe rides here too, since no seat draws while the pane shows the glass.
 */
function glassPane(els: any, surface: string) {
  const { Box, Text } = els
  const s = snapshot()
  if (!s) return <Text dimColor>No glass is pouring yet.</Text>
  const { grid, label } = pictureOf(s, 'full')
  const tier = tierOn(surface, s.tier)
  const finished = s.phase === 'finished' && s.name && s.archetype
  return (
    <Box flexDirection="column" alignItems="flex-start">
      {probe(els)}
      {cellsElement(els, paint(grid, tier), tier, { key: 'pane-glass', via: wide(surface), alt: s.name ?? label ?? ALT })}
      {finished ? <Text wrap="truncate">{s.name}</Text> : null}
      {finished ? <Text dimColor wrap="truncate">{s.archetype}</Text> : null}
      {!finished && label ? <Text dimColor wrap="truncate">{label}</Text> : null}
    </Box>
  )
}

/**
 * The shelf in the desktop's `widget` seat (§17): the newest glass and the count only, to read at a glance.
 * Folded small pours count, and the newest glass is the newest card whatever its archetype (B-84).
 */
function shelfWidget(els: any, shelf: Shelf) {
  const { Box, Text, Svg } = els
  const n = shelf.cards.length
  if (!n) return <Text dimColor>No glasses yet.</Text>
  const row = layout(shelf.cards, { columns: SLOT, tier: 'truecolor', all: true }).blocks.find(b => b.type === 'row') as Row
  const glass = row.draw().glasses[0]!
  const name = row.labels[0]!.name.join(' ')
  return (
    <Box flexDirection="column" alignItems="flex-start">
      {cellsElement({ Box, Text, Svg }, glass, 'truecolor', { key: 'widget-glass', via: 'svg', alt: name })}
      <Text dimColor wrap="truncate">{n === 1 ? '1 glass' : `${n} glasses`}</Text>
    </Box>
  )
}

export function pane($: $, e: RenderInput<'Pane'>, next: Next) {
  if (!shown) return next(e)
  const els = $.ui.resolve(e) as any
  if (shown.mode === 'glass') return glassPane(els, e.surface)
  const { Box, Text } = els
  const tier = tierOn(e.surface, shown.tier)
  if (e.props.placement === 'widget') return shelfWidget(els, shown.shelf)
  const blocks = blocksOf(Math.max(SLOT, e.props.bodyColumns), tier)
  const near = mounted(blocks, e.props.scroll)
  return (
    <Box flexDirection="column">
      {blocks.map((b, i) => {
        if (b.type === 'head') {
          return (
            <Box flexDirection="column" height={b.h}>
              <Text wrap="truncate"><Text bold>{b.title}</Text><Text dimColor>{'  ' + b.text}</Text></Text>
              {b.notes.map(n => <Text color={b.notesColour} wrap="truncate">{n}</Text>)}
              {b.tally ? <Text dimColor wrap="truncate">{b.tally}</Text> : null}
            </Box>
          )
        }
        if (b.type === 'empty') return <Text dimColor>{b.text}</Text>
        return near[i] ? rowOf(els, b, tier, e.surface) : <Box height={b.h} />
      })}
    </Box>
  )
}
