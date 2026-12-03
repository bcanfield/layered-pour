// §4.2 sealing, §4.4 the sealed layer, §5 mark tallies: through the reducer's public interface.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initial, step, view, rows, isThin } from '../hooks/core/pour.mjs'

const MIN = 60_000
const typed = (at, text = 'fix it', extra = {}) => ({ t: 'typed', at, text, ...extra })
const tool = (at, tool, extra = {}) => ({ t: 'tool', at, tool, input: {}, outcome: { result: {} }, ...extra })
const read = at => tool(at, 'Read')
const edit = at => tool(at, 'Edit')
const run = at => tool(at, 'Bash', { input: { command: 'pnpm test' } })
const fail = (at, name = 'Bash', agentId) => tool(at, name, { agentId, input: { command: 'pnpm test' }, outcome: { isError: true, text: 'Exit code 1' } })
const ok = (at, name = 'Bash', agentId) => tool(at, name, { agentId, input: { command: 'pnpm test' } })
const deny = (at, name = 'Bash', agentId) => tool(at, name, { agentId, outcome: { deny: 'no' } })
const pour = events => events.reduce(step, initial())
const kinds = s => view(s).layers.map(L => L[0])

test('a fresh glass is empty', () => {
  assert.deepEqual(view(initial()), { layers: [], open: null, openKind: null })
})

test('a typed prompt seals the open stretch and opens the next', () => {
  const s = pour([typed(0), read(1), read(2), typed(3), edit(4)])
  assert.deepEqual(view(s).layers, [['read', 2, [2, 0, 0, 0]]])
  assert.equal(view(s).open.opened, 3)
  assert.equal(view(s).open.typed, true)
})

test('a typed prompt with no events in between seals a talk layer', () => {
  assert.deepEqual(view(pour([typed(0), typed(5)])).layers, [['talk', 0, [0, 0, 0, 0]]])
})

test('/pour and /shelf typed prompts neither seal nor open (R-14)', () => {
  for (const text of ['/pour', '/pour hide', '/shelf', '/shelf all']) {
    const s = pour([typed(0), read(1), typed(2, text), read(3)])
    assert.deepEqual(view(s).layers, [], text)
    assert.deepEqual(view(s).open.counts, [2, 0, 0, 0], text)
    assert.equal(view(pour([typed(0, text)])).open, null, text)
  }
})

test('other slash commands seal like any typed prompt', () => {
  assert.deepEqual(kinds(pour([read(0), typed(1, '/clear-ish'), typed(2, '/pourover')])), ['read', 'talk'])
})

test('subagent turns and empty prompts do not seal', () => {
  const s = pour([read(0), typed(1, 'sub task', { agentId: 'a1' }), typed(2, ''), read(3)])
  assert.deepEqual(view(s).layers, [])
  assert.deepEqual(view(s).open.counts, [2, 0, 0, 0])
})

test('five minutes after opening, a stretch with an event seals on tick', () => {
  const s1 = pour([read(0), { t: 'tick', at: 5 * MIN - 1 }])
  assert.deepEqual(view(s1).layers, [])
  const s2 = step(s1, { t: 'tick', at: 5 * MIN })
  assert.deepEqual(view(s2).layers, [['read', 1, [1, 0, 0, 0]]])
  assert.equal(view(s2).open, null)
})

test('the five-minute seal is also checked before each event', () => {
  const s = pour([typed(0), read(1), edit(6 * MIN)])
  assert.deepEqual(view(s).layers, [['read', 1, [1, 0, 0, 0]]])
  assert.equal(view(s).open.opened, 6 * MIN)
  assert.equal(view(s).open.typed, false)
})

test('the stretch is timed from the typed prompt that opened it', () => {
  const s = pour([typed(0), read(4 * MIN), { t: 'tick', at: 5 * MIN }])
  assert.deepEqual(kinds(s), ['read'])
})

test('a talk stretch never seals on the timer, and no empty seals', () => {
  assert.deepEqual(view(pour([typed(0), { t: 'tick', at: 60 * MIN }])).layers, [])
  // opened by a plumbing call, no kind: dropped at the next typed prompt
  assert.deepEqual(view(pour([tool(0, 'TodoWrite'), typed(1)])).layers, [])
  assert.deepEqual(view(pour([tool(0, 'TodoWrite'), { t: 'tick', at: 9 * MIN }])).layers, [])
})

test('session end seals the open stretch', () => {
  assert.deepEqual(view(pour([typed(0), edit(1), { t: 'seal', at: 2 }])), {
    layers: [['edit', 1, [0, 1, 0, 0]]], open: null, openKind: null,
  })
  assert.deepEqual(kinds(pour([typed(0), { t: 'seal', at: 2 }])), ['talk'])
  assert.deepEqual(kinds(pour([{ t: 'seal', at: 2 }])), [])
})

test('the vote weighs a failure three times and breaks ties fail > edit > run > read', () => {
  const layerFrom = events => view(pour([typed(0), ...events, { t: 'seal', at: 99 }])).layers[0][0]
  assert.equal(layerFrom([read(1), read(2), read(3), fail(4)]), 'fail') // read 3, fail 1×3: tie goes to fail
  assert.equal(layerFrom([read(1), read(2), read(3), read(4), fail(5)]), 'read')
  assert.equal(layerFrom([read(1), edit(2)]), 'edit')
  assert.equal(layerFrom([read(1), run(2)]), 'run')
  assert.equal(layerFrom([edit(1), run(2)]), 'edit')
  assert.equal(layerFrom([run(1), run(2), edit(3)]), 'run')
})

test('counts are [read, edit, run, fail] over the events that mapped to a kind', () => {
  const s = pour([typed(0), read(1), edit(2), run(3), fail(4), tool(5, 'TodoWrite'), deny(6), { t: 'seal', at: 7 }])
  assert.deepEqual(view(s).layers, [['fail', 4, [1, 1, 1, 1]]])
})

test('rows(n) is min(3, 1 + floor(log2(n) / 2)), 1 for talk; thin is a non-talk layer with n <= 2', () => {
  const expected = { 0: 1, 1: 1, 2: 1, 3: 1, 4: 2, 8: 2, 15: 2, 16: 3, 1000: 3 }
  for (const [n, r] of Object.entries(expected)) assert.equal(rows(+n), r, `rows(${n})`)
  assert.equal(isThin(['read', 2, [2, 0, 0, 0]]), true)
  assert.equal(isThin(['read', 3, [3, 0, 0, 0]]), false)
  assert.equal(isThin(['talk', 0, [0, 0, 0, 0]]), false)
})

test('spawns and compaction are tallied on the stretch, never as a kind', () => {
  const s = pour([typed(0), { t: 'spawn', at: 1 }, { t: 'spawn', at: 2 }, { t: 'compact', at: 3 }, read(4), { t: 'seal', at: 5 }])
  assert.deepEqual(view(s).layers, [['read', 1, [1, 0, 0, 0], 2, 1]])
  // a spawn alone opens a stretch, but it seals empty and is dropped
  assert.deepEqual(view(pour([{ t: 'spawn', at: 0 }, typed(1)])).layers, [])
  // a talk layer keeps its tallies
  assert.deepEqual(view(pour([typed(0), { t: 'compact', at: 1 }, typed(2)])).layers, [['talk', 0, [0, 0, 0, 0], 0, 1]])
})

test('a fixed streak is 3+ failures of one tool, then its success', () => {
  const s = pour([typed(0), fail(1), fail(2), fail(3), ok(4), { t: 'seal', at: 5 }])
  assert.deepEqual(view(s).layers, [['fail', 4, [0, 0, 1, 3], 0, 0, 1]])
  // two failures then success: no fixed streak
  assert.deepEqual(view(pour([typed(0), fail(1), fail(2), ok(3), { t: 'seal', at: 4 }])).layers[0].length, 3)
})

test('streaks are kept per agentId and tool; denials neither count nor break them', () => {
  const s = pour([
    typed(0), fail(1), fail(2, 'Bash', 'a1'), deny(3), fail(4), fail(5, 'Read'), fail(6), ok(7, 'Bash', 'a1'),
    { t: 'seal', at: 8 },
  ])
  assert.equal(view(s).layers[0][5] ?? 0, 0)
  assert.deepEqual(s.streaks, { '|Bash': 3, '|Read': 1 })
  const s2 = pour([typed(0), fail(1), deny(2), fail(3), tool(4, 'Bash', { outcome: { isError: true, text: 'Permission denied' } }), fail(5), ok(6), { t: 'seal', at: 7 }])
  assert.equal(view(s2).layers[0][5], 1)
})

test('the streak map persists across seals', () => {
  const s = pour([typed(0), fail(1), fail(2), typed(3), fail(4), typed(5), ok(6), { t: 'seal', at: 7 }])
  assert.deepEqual(view(s).layers.map(L => L[5] ?? 0), [0, 0, 1])
  assert.deepEqual(s.streaks, {})
})

test('the state is exactly the pouring file fields and survives a JSON round-trip', () => {
  const events = [typed(0), fail(1), fail(2), read(3), { t: 'spawn', at: 4 }]
  const s = pour(events)
  assert.deepEqual(Object.keys(s).sort(), ['layers', 'open', 'streaks'])
  assert.deepEqual(Object.keys(s.open).sort(), ['compacted', 'counts', 'fixedStreaks', 'opened', 'spawns', 'typed'])
  const later = [fail(5), ok(6), { t: 'seal', at: 7 }]
  assert.deepEqual(pour([...events, ...later]), later.reduce(step, JSON.parse(JSON.stringify(s))))
})

test('view gives the open stretch its current weighted-dominant kind', () => {
  assert.equal(view(pour([typed(0)])).openKind, null)
  assert.equal(view(pour([typed(0), read(1)])).openKind, 'read')
  assert.equal(view(pour([typed(0), read(1), read(2), fail(3)])).openKind, 'fail')
  assert.equal(view(pour([typed(0), read(1), read(2), edit(3)])).openKind, 'read')
})
