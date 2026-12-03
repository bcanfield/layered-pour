// The Live module (plan.md; spec §3.1, §3.2, §4, §6, §12.1, §14.1): the live glass in module memory.
//
// From `session.start` the module pours into a Pour state (R-6). The glass *begins* when a surface is
// attached: at `session.start` if `$.session.surfaces()` is non-empty, else at the first `session.attach`.
// Beginning fixes the glass start (`$.clock.now()`), seed, shape and palette. If the first layer seals before
// any surface attached, the session is headless: everything is dropped and nothing more is recorded or drawn.
//
// At `session.end` the glass is finished (§14.3): carded inside the end's budget, then, only where the
// process goes on (`clear`, `resume`), foamed over four frames and named. The finished glass stands until
// the next top-level typed turn, which begins a new glass owned by the new session id (§3.3).
//
// The glass is also held in its pouring file (§16.3): written when it begins, at each seal and every 60 s, always
// compare-and-set, and removed once its card is written. Every write for one glass goes through one queue
// (`Memory.q`), so they land in order and the finish waits for the last. Beginning a glass also runs the sweep
// (§16.5) in the background: its own fresh file is adopted (hot reload), killed glasses are marked and finished.
//
// Never in `$.state` (§3.2). Redrawn with `$.ui.invalidate('ui.render')`.
import type { EngineInterface } from 'claude-code'
import { initial, step, isTypedPrompt, type PourState, type PourEvent } from './core/pour.mjs'
import { seedOf, drawsOf } from './core/seed.mjs'
import { idOf, cardOf } from './core/card.mjs'
import { plan, DEAD_MS, type SweepAction, type PouringGlass } from './core/sweep.mjs'
import { classify } from './core/classify.mjs'
import { mint } from './core/names.mjs'
import { tierOf, type Tier } from './core/tier.mjs'
import { createCard, takenNames, writePouring, readPouringFile, listPouring, removePouring } from './disk'
import { picture } from './draw/picture.mjs'

type $ = EngineInterface

export type Glass = { id: string, seed: string, start: number, shape: string, palette: string, owner: string, heartbeat: number }

type Memory = {
  owner: string | null
  pour: PourState
  glass: Glass | null
  beginning: Promise<void> | null
  headless: boolean
  /** The session ended: the glass is finished (or was empty) and takes no more events. */
  ended: boolean
  /** The finish being drawn (§14.3 steps 2 and 3), only after `clear` or `resume`. */
  finish: Finish | null
  tier: Tier
  /** The version the glass's pouring file stands at, as this module last wrote or read it; null before the first write. */
  version: number | null
  /** The glass's disk work, in order: the opening sweep and first write, then each seal's and heartbeat's write. */
  q: Promise<void>
  /** Events fed while the opening sweep decides whether to adopt a file: replayed onto an adopted glass. */
  pending: PourEvent[] | null
}

export type Finish = { phase: 'finishing' | 'finished', foamStep: number, name: string, archetype: string }

/** Where the live glass was last drawn: the band (with its body's columns) or the beside seat. */
type Seat = { kind: 'band', columns?: number } | { kind: 'beside' }
let seat: Seat | null = null
/** What a `Client` last read of the viewer's reduce-motion setting (§14.3); unknown means animate. */
let reduced = false
/** `/pour hide` (§13), global and persisted in `$.store`; mirrored here so a draw reads it at once. */
let hidden = false
/** The pane shows the live glass (glass mode, open): no seat draws it and no toast is raised (§13, R-4). */
let paneGlass = false

export const FOAM_MS = 180

const fresh = (): Memory => ({
  owner: null, pour: initial(), glass: null, beginning: null, headless: false, ended: false, finish: null, tier: 'truecolor',
  version: null, q: Promise.resolve(), pending: null,
})
let M: Memory = fresh()
let ticking = false

export const TICK_MS = 15_000
/** The pouring file's heartbeat (§16.3). */
export const HEARTBEAT_MS = 60_000

/** The terminal's colour tier (§12.1), from the environment (literal names, §2) and the stored override. */
export async function readTier($: $, isColorless?: boolean): Promise<Tier> {
  const env = {
    COLORTERM: await $.env.get('COLORTERM'),
    TERM: await $.env.get('TERM'),
    TERM_PROGRAM: await $.env.get('TERM_PROGRAM'),
    NO_COLOR: await $.env.get('NO_COLOR'),
    FORCE_COLOR: await $.env.get('FORCE_COLOR'),
    TMUX: await $.env.get('TMUX'),
    CLAUDE_CODE_TMUX_TRUECOLOR: await $.env.get('CLAUDE_CODE_TMUX_TRUECOLOR'),
  }
  const override = await $.store.get('colors')
  return tierOf(env, { override: typeof override === 'string' ? override : undefined, isColorless })
}

/** `session.start`: a fresh pour owned by this session; begin at once when a surface is attached. */
export async function onStart($: $) {
  M = fresh()
  M.owner = await $.session.id()
  M.tier = await readTier($)
  hidden = (await $.store.get('hide')) === true
  if (!ticking) {
    ticking = true
    $.clock.every(TICK_MS, async () => feed($, { t: 'tick', at: await $.clock.now() }))
    $.clock.every(HEARTBEAT_MS, () => persist($))
  }
  if ((await $.session.surfaces()).length > 0) await begin($)
}

/** `session.attach`: the first surface begins the glass, unless the session already proved headless. */
export async function onAttach($: $) {
  await begin($)
}

/** A command saw the presentation: recompute the tier (§12.1). */
export async function onCommand($: $, isColorless?: boolean): Promise<Tier> {
  M.tier = await readTier($, isColorless)
  $.ui.invalidate('ui.render')
  return M.tier
}

/**
 * Begins the glass (§3.1): fixes its start, seed, shape and palette and draws it. Its pouring file and the sweep
 * follow in the background (`opening`), never delaying the hook. `adopt` false: a glass begun afresh after its
 * file was lost, which must not adopt the file another process holds (§16.5 step 1).
 */
async function begin($: $, adopt = true) {
  if (M.glass || M.headless || M.ended) return
  const m = M
  m.beginning ??= (async () => {
    const owner = m.owner ?? (await $.session.id())
    m.owner = owner
    const start = await $.clock.now()
    const seed = await seedOf(owner, start)
    const { shape, palette } = await drawsOf(seed)
    if (m.headless || M !== m) return
    m.glass = { id: idOf(start, seed), seed, start, shape, palette, owner, heartbeat: start }
    m.pending = []
    enqueue(m, () => opening($, m, adopt))
    $.ui.invalidate('ui.render')
  })()
  await m.beginning
}

/** Runs `f` after the glass's earlier disk work; a failure is dropped (the next write tries again). */
function enqueue(m: Memory, f: () => Promise<void>) {
  m.q = m.q.then(f).catch(() => {})
}

/** Waits for every write queued for the glass, including any a fresh restart queued meanwhile. */
async function drain(m: Memory) {
  let q: Promise<void>
  do {
    q = m.q
    await q
  } while (q !== m.q)
}

/**
 * The opening sweep (§16.5): read `pouring/`, adopt this session's fresh file if memory has nothing poured from
 * it yet (hot reload, R-12), write the glass's file, then carry out marks and finishes off the queue.
 */
async function opening($: $, m: Memory, adopt: boolean) {
  const files = await listPouring($)
  const now = await $.clock.now()
  if (M !== m || !m.glass || !m.owner) return
  const actions = plan(files, { now, owner: m.owner, holdsGlass: !adopt, mine: m.glass.id })
  const take = actions.find(a => a.do === 'adopt')
  const pending = m.pending ?? []
  m.pending = null
  if (take && !m.ended) {
    const { id, seed, start, shape, palette, owner, heartbeat, pour } = take.glass
    m.glass = { id, seed, start, shape, palette, owner, heartbeat }
    m.pour = pending.reduce(step, pour)
    m.version = take.version
    $.ui.invalidate('ui.render')
  }
  await save($, m)
  void carryOut($, actions.filter(a => a !== take))
}

/** Rewrites the glass's pouring file now (a seal, or the heartbeat). */
function persist($: $) {
  const m = M
  if (!m.glass || m.ended || m.pending) return
  enqueue(m, () => save($, m))
}

/**
 * One conditional write of the pouring file, its heartbeat now (§16.3). On a miss (§16.5 step 4): a file a
 * sweeper marked is re-read and written again without the mark; a file that is gone, or that another process
 * took (two adopters), leaves this one to begin a fresh glass.
 */
async function save($: $, m: Memory, retry = true): Promise<void> {
  if (M !== m || m.ended || !m.glass) return
  const glass = { ...m.glass, heartbeat: await $.clock.now() }
  const version = await writePouring($, { ...glass, pour: m.pour }, m.version ?? 0)
  if (M !== m) return
  if (version !== null) {
    m.glass = glass
    m.version = version
    return
  }
  const cur = await readPouringFile($, glass.id)
  if (retry && cur && 'glass' in cur && cur.glass.owner === glass.owner && cur.glass.sweep !== undefined) {
    m.version = cur.version
    return save($, m, false)
  }
  await restart($, m)
}

/** Drops the glass whose file was lost and begins a fresh one (§16.5 step 4). */
async function restart($: $, m: Memory) {
  if (M !== m || m.ended) return
  m.glass = null
  m.pour = initial()
  m.version = null
  m.beginning = null
  m.pending = null
  $.ui.invalidate('ui.render')
  await begin($, false)
}

/** The sweep's marks and finishes, one file at a time; a sweep that marked runs again 3 minutes later. */
async function carryOut($: $, actions: SweepAction[]) {
  let marked = false
  for (const a of actions) {
    try {
      if (a.do === 'mark') marked = (await writePouring($, a.glass, a.version)) !== null || marked
      else if (a.do === 'finish') await finishSwept($, a.glass, a.version, a.poured)
    } catch {
      // the next sweep sees the file again
    }
  }
  if (marked) $.clock.after(DEAD_MS, () => resweep($))
}

/** The sweep 3 minutes on (§16.5): Live holds a glass by then, or has finished it, so nothing is adopted. */
async function resweep($: $) {
  const owner = M.owner ?? (await $.session.id())
  const files = await listPouring($)
  await carryOut($, plan(files, { now: await $.clock.now(), owner, holdsGlass: true, mine: M.glass?.id }))
}

/**
 * Finishes a dead owner's glass (§16.5 step 3, R-13): seal its open stretch; an empty one is just deleted;
 * otherwise classify, name, card at its fixed id with `poured` its last heartbeat, then delete.
 */
async function finishSwept($: $, glass: PouringGlass, version: number, poured: number) {
  await cardGlass($, glass, step(glass.pour, { t: 'seal', at: poured }), poured)
  await removePouring($, glass.id, version)
}

/**
 * A sealed glass's card (§7, §8, §16.4): classified, named against the names taken, created once. A glass with no
 * sealed layer earns none (null).
 */
async function cardGlass($: $, glass: Glass, pour: PourState, poured: number): Promise<{ name: string, archetype: string } | null> {
  if (pour.layers.length === 0) return null
  const archetype = classify(pour.layers)
  const name = mint(await drawsOf(glass.seed), archetype, await takenNames($))
  await createCard($, cardOf({ ...glass, pour, archetype, name }, poured))
  return { name, archetype }
}

/** One Pour event in (§4). Before the glass begins, a sealed layer means the session is headless (§3.1). */
export function feed($: $, e: PourEvent) {
  if (M.headless || M.ended) return
  M.pending?.push(e)
  const before = M.pour
  M.pour = step(before, e)
  if (M.pour === before) return
  if (!M.glass && !M.beginning && M.pour.layers.length > 0) {
    M.headless = true
    M.pour = initial()
    return
  }
  if (!M.glass) return
  $.ui.invalidate('ui.render')
  if (M.pour.layers.length > before.layers.length) persist($)
}

export type Snapshot = {
  glass: Glass, pour: PourState, phase: 'empty' | 'pouring' | 'finishing' | 'finished', tier: Tier,
  foamStep?: number, name?: string, archetype?: string,
}

/** What the seats draw, or null when there is no glass to show (not begun, or headless). */
export function snapshot(): Snapshot | null {
  if (!M.glass) return null
  const p = M.pour
  if (M.finish) return { glass: M.glass, pour: p, tier: M.tier, ...M.finish }
  const phase = p.layers.length > 0 || p.open ? 'pouring' : 'empty'
  return { glass: M.glass, pour: p, phase, tier: M.tier }
}

/** The snapshot's picture at a size (§9), the one way a seat or the finish draws the live glass. */
export function pictureOf(s: Snapshot, size: 'glance' | 'full' | 'band', columns?: number) {
  return picture({
    layers: s.pour.layers, open: s.pour.open, shape: s.glass.shape, palette: s.glass.palette,
    size, phase: s.phase, foamStep: s.foamStep, columns, name: s.name, archetype: s.archetype,
  })
}

/**
 * `session.end`, every reason (§14.3 step 1): seal the open stretch; a glass with a sealed layer is classified,
 * named against the names taken and carded once, then its pouring file is removed; an empty glass's file is just
 * removed. It waits for the glass's queued writes first. All of it inside the end's 1.5 s budget.
 */
export async function onEnd($: $, reason: string) {
  if (M.ended || M.headless) return
  const m = M
  m.ended = true
  await m.beginning
  if (!m.glass) return
  await drain(m)
  const glass = m.glass
  if (!glass) return
  const at = await $.clock.now()
  m.pour = step(m.pour, { t: 'seal', at })
  const carded = await cardGlass($, glass, m.pour, at)
  await removePouring($, glass.id)
  if (carded && (reason === 'clear' || reason === 'resume')) foam($, { phase: 'finishing', foamStep: 0, ...carded })
}

/**
 * Frames 0–3 (§14.3 step 2): frame 0 (now) withdraws the stream, frames 1–3 raise the foam FOAM_MS apart;
 * the last is drawn `finished` and brings the name (B-35). Reduced motion jumps to the last frame.
 */
function foam($: $, first: Finish) {
  const mem = M
  const frame = (k: number) => {
    if (M !== mem) return
    M.finish = k < 3 ? { ...first, foamStep: k } : { ...first, phase: 'finished', foamStep: 3 }
    $.ui.invalidate('ui.render')
    if (k === 3) announce($, first)
  }
  if (reduced) return frame(3)
  frame(0)
  for (const k of [1, 2, 3]) $.clock.after(FOAM_MS * k, () => frame(k))
}

/**
 * The name's toast (§14.3 step 3, R-10): on the beside seat, or when the band is too narrow for the label.
 * The band otherwise carries the name in its label.
 */
function announce($: $, { name, archetype }: Finish) {
  const s = snapshot()
  if (!seat || !s || hidden || paneGlass) return
  const dropped = seat.kind === 'band' && pictureOf(s, 'band', seat.columns).dropped
  if (seat.kind === 'beside' || dropped) {
    $.ui.toast(`Poured ${name} · ${archetype}  (/shelf)`, { place: 'bar', priority: 'low', key: 'poured', timeoutMs: 8000 })
  }
}

/**
 * `turn.start`. After a `clear` or `resume` the first top-level typed turn (non-empty, not the mod's own
 * command) begins a new glass under the new session id, with a new seed (§3.3); then the turn pours.
 */
export async function onTurn($: $, e: { text: string, agentId?: string }) {
  if (M.ended && !M.headless && isTypedPrompt(e)) {
    const tier = M.tier
    M = fresh()
    M.tier = tier
    M.owner = await $.session.id()
    if ((await $.session.surfaces()).length > 0) await begin($)
  }
  feed($, { t: 'typed', at: await $.clock.now(), text: e.text, agentId: e.agentId })
}

/** A seat drew the live glass (seats.tsx): the finish's toast depends on which. */
export function drawnIn(s: Seat) {
  seat = s
}

/** A `Client` reported the viewer's reduce-motion setting. */
export function setMotionReduced(isReduced: boolean) {
  reduced = isReduced
}

/** `/pour hide` and `/pour show` (§13): persisted, global; every seat redraws. */
export async function setHidden($: $, isHidden: boolean) {
  await $.store.set('hide', isHidden)
  hidden = isHidden
  $.ui.invalidate('ui.render')
}

/** Whether the live glass is hidden from the seats and the finish toast (`/pour hide`). */
export const isHidden = () => hidden

/** The pane opened or closed in glass mode (seats.tsx). */
export function setPaneGlass(isShown: boolean) {
  paneGlass = isShown
}

/** Whether the pane shows the live glass now, so the band and beside seat stand down (R-4). */
export const paneShowsGlass = () => paneGlass
