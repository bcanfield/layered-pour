// §8 / §18 The name-table test: check.mjs's rules (prototype/name-word-tables) over the tables
// and every one of the 13,824 names they can mint.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADJECTIVES, NOUNS } from '../hooks/core/names.mjs'
import { wrap } from '../hooks/shelf/layout.mjs'
import { ARCHETYPES } from '../hooks/core/classify.mjs'

// Never in a name: intoxication slang, insults and judgements of the user, mental-health and
// disability terms, violence and death, the body and sexual slang, skin-colour words, religion,
// and the mod's reserved names (archetypes, shapes, palette families, marks, "layered").
const BLOCK = `drunk wasted tipsy hammered sloshed plastered smashed loaded toasted lit buzzed stoned high
baked blitzed trashed pickled stewed tight boozy hangover shot
bad failed failing failure broken stupid dumb lazy sloppy messy useless pointless lame crazy insane mad
psycho manic loony nuts dead dying death kill killer bloody blood gun knife war bomb grave
hot sexy naked stacked busty dusky ebony exotic oriental straight gay queer holy god devil hell damn
neat splash shooter murky long pour sunrise pousse café highball black tan pint coupe hurricane tiki
flute tavern tropic berry orchard smoke smoky fizz swirl garnish foam layered`.split(/\s+/)

const adjectives = Object.values(ADJECTIVES).flat()
const words = [...adjectives, ...NOUNS]

test('one adjective table of 24 per archetype, and 64 nouns', () => {
  assert.deepEqual(Object.keys(ADJECTIVES), [...ARCHETYPES])
  for (const a of ARCHETYPES) assert.equal(ADJECTIVES[a].length, 24, a)
  assert.equal(NOUNS.length, 64)
})

test('every entry is one Title Case ASCII word of at most 12 characters', () => {
  assert.deepEqual(words.filter(w => !/^[A-Z][a-z]{0,11}$/.test(w)), [])
})

test('no word repeats within or across tables', () => {
  assert.deepEqual(words.filter((w, i) => words.indexOf(w) !== i), [])
})

test('no word is on the blocklist, whole or as a prefix', () => {
  assert.deepEqual(words.filter(w => BLOCK.includes(w.toLowerCase())), [])
  assert.deepEqual(words.filter(w => BLOCK.some(b => b.length >= 4 && w.toLowerCase().startsWith(b))), [])
})

test('the blocklist catches what it should', () => {
  // guards the two filters above against a typo that would make them pass vacuously
  const hit = w => BLOCK.includes(w.toLowerCase()) || BLOCK.some(b => b.length >= 4 && w.toLowerCase().startsWith(b))
  for (const w of ['Drunken', 'Smokey', 'Tipsy', 'Murky', 'Layered', 'Hot']) assert.ok(hit(w), w)
  assert.ok(!hit('Lantern'))
})

test('all 13,824 names fit two 16-column lines at word breaks', () => {
  let names = 0
  const over = []
  for (const a of ARCHETYPES) for (const adj of ADJECTIVES[a]) for (const noun of NOUNS) {
    const name = `The ${adj} ${noun}`, lines = wrap(name)
    names++
    if (lines.length > 2 || lines.some(l => l.length > 16 || l.includes('…'))) over.push(name) // the shelf's wrap never needs its ellipsis
  }
  assert.equal(names, 13_824)
  assert.deepEqual(over, [])
})
