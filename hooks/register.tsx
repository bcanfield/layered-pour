import type { Register } from 'claude-code'
import { onStart, onAttach, onEnd, onTurn, feed, setMotionReduced } from './live'
import { above, beside, pane, pourCommand, shelfCommand, paneClosed, paneReloaded, PANE } from './seats'

// Wiring only (plan.md B-2): each hook hands its event to Live or Seats.

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'pour',
      description: 'Show the live glass in a pane; hide, show or set its colours',
    })
    await $.command.register({
      name: 'shelf',
      description: 'Open the shelf of finished glasses',
    })

    await onStart($)
    await paneReloaded($)
    return next(e)
  })

  on('session.attach', async ($, e, next) => {
    const out = await next(e)
    await onAttach($)
    return out
  })

  // The card first, inside the end's budget (§14.3); then the engine's own end step.
  on('session.end', async ($, e, next) => {
    await onEnd($, e.reason)
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    await onTurn($, e)
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const outcome = await next(e)
    feed($, { t: 'tool', at: await $.clock.now(), tool: e.tool, input: e, agentId: e.agentId, outcome })
    return outcome
  })

  // A spawn or compaction counts once it happened: a denied spawn or a skipped compaction is no tally (§5).
  on('agent.spawn', async ($, e, next) => {
    const out = await next(e)
    if (!out.deny) feed($, { t: 'spawn', at: await $.clock.now() })
    return out
  })

  on('session.compact', async ($, e, next) => {
    const out = await next(e)
    if (!('skip' in out && out.skip)) feed($, { t: 'compact', at: await $.clock.now() })
    return out
  })

  // The motion probe a seat draws (motion.ts) reports the viewer's reduce-motion setting (§14.3).
  on('ui.message', async ($, e, next) => {
    if (e.module.endsWith('motion.ts')) setMotionReduced((e.data as { reduced?: unknown })?.reduced === true)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, above)
  on('ui.render', { component: 'BesidePrompt' }, beside)
  on('ui.render', { component: 'Pane', requestId: PANE }, pane)

  // The pane closed (Escape, its mark, an unload): the seats draw the live glass again (R-4).
  on('ui.close', async ($, e, next) => {
    const out = await next(e)
    if (e.id === PANE) paneClosed($)
    return out
  })

  on('command.run', { command: 'pour' }, pourCommand)
  on('command.run', { command: 'shelf' }, shelfCommand)
}
