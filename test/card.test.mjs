// §16.2 card v1, §16.3 pouring file v1, §17 "Unknown cards", §18 round-trip, §1 privacy (R-6, B-8).
// Local times are formatted in the process zone (B-8); this file pins it.
process.env.TZ = 'America/New_York'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { idOf, cardOf, cardText, readCard, pouringOf, readPouring } from '../hooks/core/card.mjs'
import { initial, step } from '../hooks/core/pour.mjs'

// The spec's own example card (§16.2), verbatim.
const SPEC_EXAMPLE = '{"format":"layered-pour/card","v":1,"rules":1,"id":"20261111T1800-f8137e9c7456","seed":"f8137e9c7456","poured":"2026-11-11T21:43","shape":"coupe","palette":"berry","archetype":"shooter","name":"The Brisk Heron","layers":[["read",20,[13,7,0,0],3],["fail",6,[3,1,1,1]],["talk",0,[0,0,0,0]]]}'

const glassOf = over => {
  const start = Date.UTC(2026, 10, 11, 23, 0) // 18:00 in New York (EST)
  const seed = 'f8137e9c7456'
  return {
    id: idOf(start, seed), seed, start, shape: 'coupe', palette: 'berry',
    owner: '0b6c9f1e-2a3d-4c5b-8e7f-1a2b3c4d5e6f', heartbeat: start + 60_000,
    archetype: 'shooter', name: 'The Brisk Heron',
    pour: { layers: [['read', 20, [13, 7, 0, 0], 3], ['fail', 6, [3, 1, 1, 1]], ['talk', 0, [0, 0, 0, 0]]], open: null, streaks: {} },
    ...over,
  }
}
const FINISHED = Date.UTC(2026, 10, 12, 2, 43, 59) // 21:43 local

test('the card for the spec example glass is the spec example, one line', () => {
  assert.equal(cardText(cardOf(glassOf(), FINISHED)), SPEC_EXAMPLE + '\n')
})

test('a card\'s keys are a closed set: no session id, path, prompt or timing reaches it', () => {
  const secrets = { owner: 'SECRET-SESSION', cwd: '/home/someone/project', prompt: 'SECRET PROMPT', transcriptPath: '/tmp/SECRET.jsonl', endReason: 'clear', heartbeat: 1234567890123, sweep: 1234567890999, startedAt: 1111111111111 }
  const card = cardOf(glassOf(secrets), FINISHED)
  assert.deepEqual(Object.keys(card), ['format', 'v', 'rules', 'id', 'seed', 'poured', 'shape', 'palette', 'archetype', 'name', 'layers'])
  const text = cardText(card)
  for (const v of Object.values(secrets)) assert.ok(!text.includes(String(v)), `card leaks ${v}`)
  assert.ok(!text.includes(String(glassOf().start)), 'card leaks the start ms')
})

test('layers keep the counts array and drop only trailing zero tallies', () => {
  const layers = [['read', 3, [3, 0, 0, 0], 0, 0, 0], ['edit', 2, [0, 2, 0, 0], 0, 1, 0], ['run', 1, [0, 0, 1, 0], 2], ['talk', 0, [0, 0, 0, 0], 0, 0, 1]]
  assert.deepEqual(cardOf(glassOf({ pour: { layers, open: null, streaks: {} } }), FINISHED).layers,
    [['read', 3, [3, 0, 0, 0]], ['edit', 2, [0, 2, 0, 0], 0, 1], ['run', 1, [0, 0, 1, 0], 2], ['talk', 0, [0, 0, 0, 0], 0, 0, 1]])
})

test('cardOf refuses a glass whose open stretch is not sealed', () => {
  const open = { opened: 0, typed: true, counts: [1, 0, 0, 0], spawns: 0, compacted: 0, fixedStreaks: 0 }
  assert.throws(() => cardOf(glassOf({ pour: { layers: [], open, streaks: {} } }), FINISHED), /sealed/)
})

test('cardOf refuses an empty glass, which is never carded', () => {
  assert.throws(() => cardOf(glassOf({ pour: { layers: [], open: null, streaks: {} } }), FINISHED), /empty/)
})

// The 231 sample sessions, encoded by the prototype card.mjs's own layerOut (fixtures/card-sessions.jsonl).
const sessions = (await readFile(new URL('fixtures/card-sessions.jsonl', import.meta.url), 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l))
const SHAPE_CYCLE = ['highball', 'pint', 'coupe', 'hurricane', 'tiki', 'flute']
const PALETTE_CYCLE = ['tavern', 'tropic', 'berry', 'orchard', 'smoke']

test('readCard round-trips every one of the 231 fixture cards exactly', () => {
  assert.equal(sessions.length, 231)
  sessions.forEach(({ i, layers }) => {
    const start = Date.UTC(2026, 11, 2, 15, 0) - i * 8 * 3600_000
    const seed = i.toString(16).padStart(12, '0')
    const card = cardOf(glassOf({
      id: idOf(start, seed), seed, start, shape: SHAPE_CYCLE[i % 6], palette: PALETTE_CYCLE[i % 5],
      archetype: 'pousse-café', name: 'The Quietly Unravelling Midnight Harbour', pour: { layers, open: null, streaks: {} },
    }), start + 3600_000)
    assert.deepEqual(card.layers, layers, `session ${i}: cardOf keeps the prototype's v1 encoding`)
    const text = cardText(card)
    const read = readCard(text)
    assert.deepEqual(read, { card }, `session ${i}`)
    assert.equal(cardText(read.card), text, `session ${i}: text identity`)
  })
})

test('readCard skips a newer v as newer, never as unreadable', () => {
  const c = JSON.parse(SPEC_EXAMPLE)
  for (const v of [2, 17]) assert.deepEqual(readCard(JSON.stringify({ ...c, v, shape: 'martini', layers: 'whatever' })), { skip: 'newer' })
})

test('readCard skips what is not a readable v1 card as unreadable', () => {
  const c = JSON.parse(SPEC_EXAMPLE)
  const bad = {
    'not JSON': '{"format":"layered-pour/card",',
    'empty file': '',
    'JSON null': 'null',
    'a JSON array': '[1,2]',
    'wrong format': JSON.stringify({ ...c, format: 'layered-pour/pouring' }),
    'no format': JSON.stringify({ ...c, format: undefined }),
    'v 0': JSON.stringify({ ...c, v: 0 }),
    'v -1': JSON.stringify({ ...c, v: -1 }),
    'v as a string': JSON.stringify({ ...c, v: '1' }),
    'v 1.5': JSON.stringify({ ...c, v: 1.5 }),
    'unknown shape': JSON.stringify({ ...c, shape: 'martini' }),
    'unknown palette': JSON.stringify({ ...c, palette: 'neon' }),
    'no layers': JSON.stringify({ ...c, layers: [] }),
    'unknown layer kind': JSON.stringify({ ...c, layers: [['sing', 1, [0, 0, 0, 0]]] }),
    'short counts': JSON.stringify({ ...c, layers: [['read', 1, [1, 0, 0]]] }),
    'negative events': JSON.stringify({ ...c, layers: [['read', -1, [1, 0, 0, 0]]] }),
    'compacted 2': JSON.stringify({ ...c, layers: [['read', 1, [1, 0, 0, 0], 0, 2]] }),
    'missing name': JSON.stringify({ ...c, name: undefined }),
    'bad poured': JSON.stringify({ ...c, poured: 'yesterday' }),
  }
  for (const [why, text] of Object.entries(bad)) assert.deepEqual(readCard(text), { skip: 'unreadable' }, why)
})

test('readCard keeps an archetype it does not know, and ignores keys it does not know', () => {
  const c = JSON.parse(SPEC_EXAMPLE)
  assert.equal(readCard(JSON.stringify({ ...c, archetype: 'nightcap' })).card.archetype, 'nightcap')
  assert.deepEqual(readCard(JSON.stringify({ ...c, extra: 'x' })), { card: c })
  assert.deepEqual(readCard(SPEC_EXAMPLE + '\n'), { card: c })
})

// ---------- the pouring file (§16.3, R-6) ----------

const events = (await readFile(new URL('fixtures/events/long-autonomous.jsonl', import.meta.url), 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l))
const CUT = 32 // after event 31: sealed layers, an open stretch, and a 4-failure Bash streak not yet fixed
const pouringGlass = over => {
  const { archetype, name, ...g } = glassOf({ pour: events.slice(0, CUT).reduce(step, initial()), heartbeat: events[CUT - 1].at, ...over })
  return g
}

test('the pouring file holds the §16.3 fields in order, one line', () => {
  const g = pouringGlass({ sweep: 1764800000000 })
  const text = pouringOf(g)
  assert.ok(text.endsWith('}\n') && !text.slice(0, -1).includes('\n'))
  const f = JSON.parse(text)
  assert.deepEqual(Object.keys(f), ['format', 'v', 'id', 'seed', 'start', 'shape', 'palette', 'owner', 'heartbeat', 'sweep', 'layers', 'open', 'streaks'])
  assert.equal(f.format, 'layered-pour/pouring')
  assert.equal(f.v, 1)
  assert.equal(f.owner, g.owner)
  assert.deepEqual(f.streaks, { '|Bash': 4 })
  assert.deepEqual(Object.keys(f.open), ['opened', 'typed', 'counts', 'spawns', 'compacted', 'fixedStreaks'])
  assert.ok(!('sweep' in JSON.parse(pouringOf(pouringGlass()))), 'sweep is absent until marked')
})

test('readPouring gives back exactly the glass and Pour state written, streak map included', () => {
  for (const g of [pouringGlass(), pouringGlass({ sweep: 1764800000000 }), pouringGlass({ pour: initial() })]) {
    assert.deepEqual(readPouring(pouringOf(g)), { glass: g })
  }
})

test('a glass reloaded from its pouring file pours on exactly as if never written', () => {
  const straight = events.reduce(step, initial())
  const { glass } = readPouring(pouringOf(pouringGlass()))
  const resumed = events.slice(CUT).reduce(step, glass.pour)
  assert.deepEqual(resumed, straight)
  assert.ok(straight.layers.some(l => (l[5] ?? 0) > 0), 'the fixture fixes the streak after the cut')
})

test('readPouring leaves a newer file alone and skips a foreign or broken one', () => {
  const f = JSON.parse(pouringOf(pouringGlass()))
  assert.deepEqual(readPouring(JSON.stringify({ ...f, v: 2, layers: null })), { skip: 'newer' })
  const bad = {
    'not JSON': '{', 'a card': SPEC_EXAMPLE, 'v 0': JSON.stringify({ ...f, v: 0 }),
    'no owner': JSON.stringify({ ...f, owner: undefined }), 'bad open': JSON.stringify({ ...f, open: { opened: 1 } }),
    'bad streak': JSON.stringify({ ...f, streaks: { '|Bash': 'x' } }), 'no streak map': JSON.stringify({ ...f, streaks: undefined }),
    'unknown shape': JSON.stringify({ ...f, shape: 'martini' }), 'bad layer': JSON.stringify({ ...f, layers: [['read']] }),
  }
  for (const [why, text] of Object.entries(bad)) assert.deepEqual(readPouring(text), { skip: 'unreadable' }, why)
})
