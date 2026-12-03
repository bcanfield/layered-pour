import { expect, mock, test } from 'claude-code/testing'
import type { CommandRunInput, On } from 'claude-code'

// What the engine always answers: the environment, the store, the session id, its surfaces.
const world = (on: On) => {
  mock.env(on, {})
  mock.store(on)
  mock.clock(on)
  on('session.id', () => ({ value: 'commands-test' }))
  on('session.surfaces', () => ({ value: [] }))
}

// A command as the person types it at the terminal's prompt.
const typed = (command: string, args = ''): CommandRunInput => ({
  command,
  args,
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 80 },
})

test('/pour and /shelf are registered at session start', async ($, on) => {
  world(on)
  const names: string[] = []
  on('command.register', (_, e) => {
    names.push(e.name)
    return { value: { command: e.name } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect(names.sort()).toEqual(['pour', 'shelf'])
})

test('/pour answers with its usage line', async ($, on) => {
  world(on)
  const ran = await $.command.run(typed('pour', 'nonsense'))

  expect(ran.text).toBe('Usage: /pour [hide | show | colors auto|truecolor|256|16|none]')
})

test('/shelf with an unknown argument answers with its usage line', async ($, on) => {
  world(on)
  const ran = await $.command.run(typed('shelf', 'nonsense'))

  expect(ran.text).toBe('Usage: /shelf [all]')
})
