import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plan, ADOPT_MS, MARK_MS, DEAD_MS } from '../hooks/core/sweep.mjs'

// The sweep planner (spec §16.5, R-12, R-13): the pouring files a sweep read, the time and who is asking,
// in; the actions, out. Values from the spec: adopt under 90 s, mark past 10 min, finish a mark 3 min old.

const NOW = 10_000_000_000
const ME = 'me'
const glass = (over = {}) => ({ id: 'g', seed: 's', start: 1, shape: 'pint', palette: 'berry', owner: 'other', heartbeat: NOW, pour: { layers: [], open: null, streaks: {} }, ...over })
const file = (over = {}, name = 'g.json', version = 7) => ({ name, version, glass: glass(over) })
const kinds = (files, opts = {}) => plan(files, { now: NOW, owner: ME, holdsGlass: false, ...opts }).map(a => a.do)

test('the constants are the spec\'s', () => {
  assert.equal(ADOPT_MS, 90_000)
  assert.equal(MARK_MS, 10 * 60_000)
  assert.equal(DEAD_MS, 3 * 60_000)
})

const table = [
  ['own file, heartbeat under 90 s, memory empty: adopted (hot reload)', { owner: ME, heartbeat: NOW - 89_999 }, {}, ['adopt']],
  ['own file, heartbeat 90 s old: an earlier process of this id, finished (R-12)', { owner: ME, heartbeat: NOW - 90_000 }, {}, ['finish']],
  ['own file, heartbeat old and marked: finished', { owner: ME, heartbeat: NOW - MARK_MS - 1, sweep: NOW - 1 }, {}, ['finish']],
  ['own file, fresh, while memory holds a glass: another live process, left alone', { owner: ME, heartbeat: NOW - 1000 }, { holdsGlass: true }, []],
  ['own file, stale, while memory holds a glass: finished', { owner: ME, heartbeat: NOW - 90_000 }, { holdsGlass: true }, ['finish']],
  ['foreign file, heartbeat over 10 min, no mark: marked', { heartbeat: NOW - MARK_MS - 1 }, {}, ['mark']],
  ['foreign file, heartbeat exactly 10 min: left', { heartbeat: NOW - MARK_MS }, {}, []],
  ['foreign file, live: left', { heartbeat: NOW - 30_000 }, {}, []],
  ['foreign file, mark under 3 min: left', { heartbeat: NOW - MARK_MS - 1, sweep: NOW - DEAD_MS + 1 }, {}, []],
  ['foreign file, mark 3 min old: finished', { heartbeat: NOW - MARK_MS - 1, sweep: NOW - DEAD_MS }, {}, ['finish']],
]
for (const [name, over, opts, want] of table) test(name, () => assert.deepEqual(kinds([file(over)], opts), want))

test('the file Live is pouring is never planned', () => {
  assert.deepEqual(kinds([file({ id: 'mine', owner: ME, heartbeat: 0 }, 'mine.json')], { mine: 'mine', holdsGlass: true }), [])
})

test('unreadable and newer files are left alone', () => {
  assert.deepEqual(plan([{ name: 'x.json', version: 1, skip: 'unreadable' }, { name: 'y.json', version: 1, skip: 'newer' }], { now: NOW, owner: ME, holdsGlass: false }), [])
})

test('only one own file is adopted, the freshest; another fresh one is left', () => {
  const actions = plan([file({ owner: ME, heartbeat: NOW - 50_000 }, 'a.json'), file({ owner: ME, heartbeat: NOW - 10_000 }, 'b.json')], { now: NOW, owner: ME, holdsGlass: false })
  assert.deepEqual(actions.map(a => [a.do, a.name]), [['adopt', 'b.json']])
})

test('a mark carries the time and the version it must be written over; a finish its poured time, the last heartbeat', () => {
  const [mark] = plan([file({ heartbeat: NOW - MARK_MS - 5 })], { now: NOW, owner: ME, holdsGlass: false })
  assert.deepEqual({ do: mark.do, version: mark.version, sweep: mark.glass.sweep }, { do: 'mark', version: 7, sweep: NOW })
  const [fin] = plan([file({ heartbeat: 12345, sweep: NOW - DEAD_MS })], { now: NOW, owner: ME, holdsGlass: false })
  assert.deepEqual({ do: fin.do, version: fin.version, poured: fin.poured }, { do: 'finish', version: 7, poured: 12345 })
})
