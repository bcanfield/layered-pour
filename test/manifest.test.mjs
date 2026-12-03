import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const json = async path =>
  JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), 'utf8'))

test('the repo root is a one-entry marketplace for layered-pour 0.1.0', async () => {
  const plugin = await json('.claude-plugin/plugin.json')
  const market = await json('.claude-plugin/marketplace.json')

  assert.equal(plugin.name, 'layered-pour')
  assert.equal(plugin.version, '0.1.0')
  assert.deepEqual(market.plugins, [{ name: 'layered-pour', source: './' }])
})
