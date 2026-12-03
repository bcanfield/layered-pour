// §8 Name: mint() draws and the duplicate walk (the /shelf label's wrap is in shelf/layout.mjs).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mint } from '../hooks/core/names.mjs'
import { drawsOf } from '../hooks/core/seed.mjs'

test('the drawn name is "The <adjective[adj]> <noun[noun]>" from the archetype\'s table', () => {
  assert.equal(mint({ adj: 0, noun: 0 }, 'murky'), 'The Stormy Lantern')
  assert.equal(mint({ adj: 23, noun: 63 }, 'neat'), 'The Tranquil Almanac')
  assert.equal(mint({ adj: 1, noun: 17 }, 'shooter'), 'The Brisk Heron')
})

test('a taken name walks to the next noun, keeping the adjective', () => {
  assert.equal(mint({ adj: 0, noun: 0 }, 'murky', new Set(['The Stormy Lantern'])), 'The Stormy Compass')
  assert.equal(mint({ adj: 0, noun: 0 }, 'murky', new Set(['The Stormy Lantern', 'The Stormy Compass'])), 'The Stormy Lighthouse')
})

test('the adjective advances when the noun wraps past 63', () => {
  assert.equal(mint({ adj: 3, noun: 63 }, 'neat', new Set(['The Gentle Almanac'])), 'The Chatty Lantern')
  // and the adjective index wraps past 23 too
  assert.equal(mint({ adj: 23, noun: 63 }, 'neat', new Set(['The Tranquil Almanac'])), 'The Quiet Lantern')
})

test('names taken under another archetype do not block this one', () => {
  assert.equal(mint({ adj: 0, noun: 0 }, 'neat', new Set(['The Stormy Lantern'])), 'The Quiet Lantern')
})

test('with all 1,536 names taken, the drawn name is accepted', () => {
  const taken = new Set()
  for (let i = 0; i < 1536; i++) taken.add(mint({ adj: 5, noun: 9 }, 'highball', taken))
  assert.equal(taken.size, 1536)
  assert.equal(mint({ adj: 5, noun: 9 }, 'highball', taken), 'The Loyal Ferry')
})

test('seed to name matches the prototype\'s names.mjs', async () => {
  // golden from prototype/name-word-tables names.mjs mint(seed, archetype[, taken])
  for (const [seed, archetype, drawn, next] of [
    ['0ed32d3352f0', 'murky', 'The Misty Ember', 'The Misty Willow'],
    ['deadbeef0123', 'pousse-café', 'The Ribboned Valley', 'The Ribboned Grove'],
    ['000000000000', 'black & tan', 'The Mahogany Sparrow', 'The Mahogany Finch'],
  ]) {
    const d = await drawsOf(seed)
    assert.equal(mint(d, archetype), drawn)
    assert.equal(mint(d, archetype, new Set([drawn])), next)
  }
})
