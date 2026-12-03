// §2 Packaging: what a stranger reads (README), the manifest, and what `claude plugin validate` lists for the user.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const root = new URL('../', import.meta.url)
const text = path => readFile(new URL(path, root), 'utf8')

test('the README says what §2 asks a stranger be told', async () => {
  const readme = await text('README.md')
  for (const must of [
    '/plugin install layered-pour --marketplace bcanfield/layered-pour',
    '2.1.275',
    '2.1.334',
    '/pour hide',
    '/pour show',
    '/pour colors',
    '/shelf all',
    '<config>/layered-pour/',
    'rm -r <config>/layered-pour',
    'uninstall',
    'headless',
    'managed',
    'MIT',
  ]) assert.ok(readme.toLowerCase().includes(must.toLowerCase()), `README mentions ${must}`)
  assert.match(readme, /!\[[^\]]+\]\([^)]+\.(png|svg)\)/, 'README shows a picture of the glass')
  assert.doesNotMatch(readme, /work in progress/i)
})

test('the manifest names the author, licence and minimum engine (B-10)', async () => {
  const plugin = JSON.parse(await text('.claude-plugin/plugin.json'))
  assert.deepEqual(plugin.author, { name: 'Brandin Canfield' })
  assert.equal(plugin.license, 'MIT')
  assert.deepEqual(plugin.engines, { 'claude-code': '>=2.1.334' })
  assert.match(await text('LICENSE'), /^MIT License/)
})

test('no prototype scaffolding is left in the mod', async () => {
  const files = (await readdir(new URL('hooks/', root), { recursive: true })).filter(f => /\.(mjs|ts|tsx)$/.test(f))
  for (const f of files) {
    const src = await text(`hooks/${f}`)
    for (const bad of ['LP_SHELF_DIR', "'/glass'", '/edges', 'diagnostic', 'console.'])
      assert.ok(!src.includes(bad), `hooks/${f} has ${bad}`)
  }
})

test('validate lists exactly the events, commands and env reads §2 allows', async () => {
  const { stdout } = await promisify(execFile)('claude', ['plugin', 'validate', '.'], { cwd: root })
  const line = label => stdout.split('\n').find(l => l.includes(`register.tsx ${label}`))?.split(`${label} `)[1]
  assert.match(stdout, /Validation passed/)

  const events = new Set(line('hooks:').match(/(?<=^|, )[a-z]+\.[a-z]+/g))
  // §2's list, plus ui.message (the reduce-motion probe, §14.3) and ui.close (the pane closing, §13 R-4): §24 A-3.
  assert.deepEqual([...events].sort(), [
    'agent.spawn', 'command.run', 'session.attach', 'session.compact', 'session.end', 'session.start',
    'tool.call', 'turn.start', 'ui.close', 'ui.message', 'ui.render',
  ])
  assert.match(line('hooks:'), /ui\.render\{component=AbovePrompt\}.*ui\.render\{component=BesidePrompt\}.*ui\.render\{component=Pane/)
  assert.equal(line('spelled at $.command.register:'), 'pour, shelf')
  assert.equal(line('env reads:'),
    'CLAUDE_CODE_TMUX_TRUECOLOR, CLAUDE_CONFIG_DIR, COLORTERM, FORCE_COLOR, HOME, NO_COLOR, TERM, TERM_PROGRAM, TMUX, USERPROFILE')
  assert.equal(line('env writes:'), 'nothing')
  assert.doesNotMatch(line('calls:'), /\$\.(state|process|model|agent|tool)\./)
})
