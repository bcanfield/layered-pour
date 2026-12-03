// Spec §18: the layering-rule replay. Each fixture's events, stepped through Pour, give the layers the
// prototype's rule gives with same-kind merge off and no cap (golden made by the prototype's own code,
// see .scratch/layered-pour-build/evidence/03/make-golden.mjs in the build repo).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { initial, step, view } from '../hooks/core/pour.mjs'

const dir = new URL('fixtures/events/', import.meta.url)
const golden = JSON.parse(await readFile(new URL('fixtures/pour-golden.json', import.meta.url), 'utf8'))
const names = (await readdir(dir)).filter(f => f.endsWith('.jsonl')).sort()

test('every event fixture has a golden', () => {
  assert.deepEqual(names.map(n => n.replace(/\.jsonl$/, '')), Object.keys(golden).sort())
})

for (const name of names) {
  test(`replay ${name} gives the prototype's raw layers`, async () => {
    const events = (await readFile(new URL(name, dir), 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l))
    const state = events.reduce(step, initial())
    assert.equal(view(state).open, null, 'every fixture ends with a seal')
    assert.deepEqual(view(state).layers, golden[name.replace(/\.jsonl$/, '')])
  })
}
