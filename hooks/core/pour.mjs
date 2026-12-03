// The Pour module: the layering rule (spec §4, §5) as a reducer.
// Pure: no engine, no Node, no clock. Time arrives on each event as `at` (ms).
//
// Events:
//   {t:'typed', at, text, agentId?}          a prompt starting a turn
//   {t:'tool', at, tool, input, agentId?, outcome}
//       outcome is what tool.call's next(e) resolved to: {result, text?}, {isError:true, text?} or {deny}
//   {t:'spawn', at}  {t:'compact', at}  {t:'tick', at}  {t:'seal', at} (session end)
//
// State (exactly the pouring file's fields, §16.3):
//   { layers: [v1 layer], open: null | {opened, typed, counts:[r,e,run,f], spawns, compacted, fixedStreaks},
//     streaks: { "<agentId>|<tool>": failures } }
// A v1 layer is [kind, events, [read, edit, run, fail], spawns, compacted, fixedStreaks], trailing zero tallies dropped.

/** @typedef {'read'|'edit'|'run'|'fail'|'talk'} Kind */

const READ = new Set(['Read', 'Grep', 'Glob', 'LS', 'WebFetch', 'WebSearch', 'ToolSearch', 'NotebookRead', 'TaskGet', 'TaskOutput', 'ListMcpResourcesTool', 'ReadMcpResourceTool'])
const EDIT = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
// Conversation plumbing and UI: neither colour nor thicken a layer.
const PLUMBING = new Set(['Agent', 'Task', 'SendMessage', 'AskUserQuestion', 'Skill', 'TaskStop', 'ScheduleWakeup', 'Monitor', 'CronCreate', 'CronDelete', 'CronList', 'TodoWrite', 'ExitPlanMode', 'EnterWorktree', 'ExitWorktree', 'SendUserFile', 'Workflow', 'StructuredOutput'])
const READ_WORDS = /^(ls|cat|head|tail|rg|grep|find|fd|wc|tree|pwd|which|file|stat|du|df|jq|bat|eza|less|sed|awk|sort|uniq|diff|echo|printf|date|env|type|command|man|whoami|uname|readlink|realpath|basename|dirname|curl|wget|gh|glab|open|defaults|plutil|mdls|sw_vers|sqlite3|duckdb|psql|ps|lsof|pgrep|test|\[)$/
const MCP_READ = /(get|list|read|search|fetch|query|find|describe|show|view|snapshot|screenshot)/i
// Denials, refusals and user rejections are the human steering, not the work failing.
const STEERING = /^(Permission|The user doesn't want|User rejected|.*denied by|.*classifier|.*hook error)/i

export const SEAL_MS = 5 * 60_000
export const FAIL_WEIGHT = 3
/** The four work kinds in count order (§4); `talk` is a layer with none of them. */
export const WORK_KINDS = Object.freeze(/** @type {const} */ (['read', 'edit', 'run', 'fail']))
const TIE_ORDER = /** @type {const} */ (['fail', 'edit', 'run', 'read'])

/** @param {string} cmd @returns {'read'|'edit'|'run'} */
export function bashKind(cmd) {
  const c = String(cmd || '').trim()
  // Writes to files anywhere in the command make it an edit.
  if (/(^|[^0-9&>])>{1,2}\s*[^&|\s]/.test(c.replace(/2>&1|>\s*\/dev\/null/g, '')) || /\b(sed|perl)\s+-i\b|\btee\b|\b(mv|cp|mkdir|rm|touch|chmod|ln|patch)\s/.test(c)) return 'edit'
  if (/\bgit\s+(add|commit|checkout|switch|worktree|merge|rebase|reset|stash|restore|mv|rm|apply|cherry-pick|tag|branch\s+-[dDmM])\b/.test(c)) return 'edit'
  const first = (c.replace(/^(cd\s+\S+\s*(&&|;)\s*)+/, '').split(/\s+/)[0] ?? '').replace(/^.*\//, '')
  if (READ_WORDS.test(first)) return 'read'
  if (first === 'git') return 'read' // status, log, diff, show
  return 'run' // builds, tests, scripts, servers, tmux, docker...
}

/** 'fail' for an error the work made; null for the human steering (denial, rejection, classifier or hook block). */
export function failureKind(outcome) {
  if (outcome?.deny !== undefined) return null
  if (STEERING.test(String(outcome?.text ?? ''))) return null
  return 'fail'
}

/** The kind one tool event pours, or null when it counts for nothing. */
export function kindOf(e) {
  const outcome = e.outcome ?? {}
  if (outcome.deny !== undefined) return null
  if (outcome.isError) return failureKind(outcome)
  if (READ.has(e.tool)) return 'read'
  if (EDIT.has(e.tool)) return 'edit'
  if (e.tool === 'Bash') return bashKind(e.input?.command)
  if (PLUMBING.has(e.tool)) return null
  if (String(e.tool).startsWith('mcp__')) return MCP_READ.test(e.tool) ? 'read' : 'run'
  return null
}

// ---------- the reducer ----------

/** A fresh glass: nothing sealed, nothing open, no streaks. */
export function initial() {
  return { layers: [], open: null, streaks: {} }
}

const OWN_COMMAND = /^\/(pour|shelf)(\s|$)/
/** R-14 (B-18): the mod's own commands, which neither seal nor begin a glass. @param {string} text */
const openAt = (at, typed) => ({ opened: at, typed, counts: [0, 0, 0, 0], spawns: 0, compacted: 0, fixedStreaks: 0 })
const eventsIn = open => open.counts.reduce((a, b) => a + b, 0)

/** Weighted vote over [read, edit, run, fail], fail ×3, ties fail > edit > run > read; null with no events. */
function dominant(counts) {
  if (counts.every(c => c === 0)) return null
  const w = { read: counts[0], edit: counts[1], run: counts[2], fail: counts[3] * FAIL_WEIGHT }
  return TIE_ORDER.reduce((best, k) => (w[k] > w[best] ? k : best), TIE_ORDER[0])
}

/** The open stretch as a v1 layer, or null when it would be an empty seal. */
function layerOf(open) {
  const n = eventsIn(open)
  if (n === 0 && !open.typed) return null
  const layer = [n === 0 ? 'talk' : dominant(open.counts), n, [...open.counts], open.spawns, open.compacted, open.fixedStreaks]
  while (layer.length > 3 && layer[layer.length - 1] === 0) layer.pop()
  return layer
}

function seal(state) {
  if (!state.open) return state
  const layer = layerOf(state.open)
  return { ...state, layers: layer ? [...state.layers, layer] : state.layers, open: null }
}

/** The 5-minute seal: a stretch holding an event, open for SEAL_MS or more (R-7). */
function sealIfDue(state, at) {
  const o = state.open
  return o && eventsIn(o) > 0 && at - o.opened >= SEAL_MS ? seal(state) : state
}

/** §4 typed prompt: top-level, non-empty text, not the mod's own command (R-14). Live begins a glass on the same test. */
export const isTypedPrompt = e => !e.agentId && typeof e.text === 'string' && e.text.length > 0 && !OWN_COMMAND.test(e.text)

/** One event in, the next state out. Never mutates `state`. */
export function step(state, e) {
  const s = sealIfDue(state, e.at)
  switch (e.t) {
    case 'tick': return s
    case 'seal': return seal(s)
    case 'typed': {
      if (!isTypedPrompt(e)) return s
      return { ...seal(s), open: openAt(e.at, true) }
    }
  }
  const open = s.open ?? openAt(e.at, false)
  if (e.t === 'spawn') return { ...s, open: { ...open, spawns: open.spawns + 1 } }
  if (e.t === 'compact') return { ...s, open: { ...open, compacted: 1 } }
  if (e.t !== 'tool') return { ...s, open }
  const k = kindOf(e)
  if (!k) return { ...s, open } // plumbing, denials and blocks: neither count nor break a streak
  const counts = [...open.counts]
  counts[WORK_KINDS.indexOf(k)]++
  const { streaks, fixed } = streakStep(s.streaks, e, k)
  return { ...s, streaks, open: { ...open, counts, fixedStreaks: open.fixedStreaks + fixed } }
}

/** §5 fixed streaks: per `<agentId>|<tool>`, a run of failures; a success after 3+ is one fix. */
function streakStep(streaks, e, k) {
  if (e.tool === 'Agent') return { streaks, fixed: 0 }
  const key = `${e.agentId || ''}|${e.tool}`
  const run = streaks[key] ?? 0
  if (k === 'fail') return { streaks: { ...streaks, [key]: run + 1 }, fixed: 0 }
  if (!run) return { streaks, fixed: 0 }
  const { [key]: _, ...rest } = streaks
  return { streaks: rest, fixed: run >= 3 ? 1 : 0 }
}

/** Thickness units of a layer with n events: min(3, 1 + floor(log2(n) / 2)), and 1 for talk (n = 0). */
export function rows(n) {
  return n === 0 ? 1 : Math.min(3, 1 + Math.floor(Math.log2(n) / 2))
}

/** A thin layer: non-talk with 2 events or fewer (drawn 1 px at every size). */
export function isThin(layer) {
  return layer[0] !== 'talk' && layer[1] <= 2
}

/** What the seats draw: sealed layers, the open stretch, and its current kind (the stream colour). */
export function view(state) {
  return { layers: state.layers, open: state.open, openKind: state.open ? dominant(state.open.counts) : null }
}
