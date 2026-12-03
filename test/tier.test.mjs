// §12.1 The colour-tier rule. The 19 environments are the live matrix of T12 (prototype/colour-tier,
// evidence/glass-*.txt): each row is what engine 2.1.334 itself drew in that environment.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tierOf } from '../hooks/core/tier.mjs'

const TMUX = '/private/tmp/tmux-502/afk-mod,1,0'
const LIVE = [
  ['tc-tmuxtc', { COLORTERM: 'truecolor', TERM: 'xterm-256color', TMUX, CLAUDE_CODE_TMUX_TRUECOLOR: '1' }, 'truecolor'],
  ['tc-tmux', { COLORTERM: 'truecolor', TERM: 'xterm-256color', TMUX }, '256'],
  ['force3-tmux', { FORCE_COLOR: '3', TERM: 'xterm-256color', TMUX }, '256'],
  ['kitty-tmux', { TERM: 'xterm-kitty', TMUX }, '256'],
  ['256 (tmux)', { TERM: 'xterm-256color', TMUX }, '256'],
  ['apple-notmux', { TERM: 'xterm-256color', TERM_PROGRAM: 'Apple_Terminal' }, '256'],
  ['ghostty-prog-notmux', { TERM: 'xterm-256color', TERM_PROGRAM: 'ghostty' }, '256'],
  ['wezterm-notmux', { TERM: 'xterm-256color', TERM_PROGRAM: 'WezTerm' }, '256'],
  ['iterm-notmux', { TERM: 'xterm-256color', TERM_PROGRAM: 'iTerm.app' }, 'truecolor'],
  ['vscode-only-notmux', { TERM: 'xterm-256color', TERM_PROGRAM: 'vscode' }, 'truecolor'],
  ['kitty-notmux', { TERM: 'xterm-kitty' }, 'truecolor'],
  ['ghostty-notmux', { TERM: 'xterm-ghostty' }, 'truecolor'],
  ['wezterm-term-notmux', { TERM: 'wezterm' }, 'truecolor'],
  ['alacritty-notmux', { TERM: 'alacritty' }, 'truecolor'],
  ['16 (tmux)', { TERM: 'xterm', TMUX }, '16'],
  ['direct-notmux', { TERM: 'xterm-direct' }, '16'],
  ['nocolor', { COLORTERM: 'truecolor', TERM: 'xterm-256color', NO_COLOR: '1', TMUX, CLAUDE_CODE_TMUX_TRUECOLOR: '1' }, 'none'],
  ['force0', { COLORTERM: 'truecolor', TERM: 'xterm-256color', FORCE_COLOR: '0', TMUX, CLAUDE_CODE_TMUX_TRUECOLOR: '1' }, 'none'],
  ['dumb', { TERM: 'dumb', TMUX }, 'none'],
]

test('the 19 live environments of T12 get the tier the engine drew', () => {
  assert.equal(LIVE.length, 19)
  for (const [name, env, want] of LIVE) assert.equal(tierOf(env), want, name)
})

test('the tmux clamp lowers truecolor to 256, FORCE_COLOR=3 included, and never raises 16', () => {
  assert.equal(tierOf({ FORCE_COLOR: '3' }), 'truecolor')
  assert.equal(tierOf({ FORCE_COLOR: '3', TMUX }), '256')
  assert.equal(tierOf({ COLORTERM: '24bit', TMUX }), '256')
  assert.equal(tierOf({ TERM_PROGRAM: 'iTerm.app', TMUX }), '256')
  assert.equal(tierOf({ TERM: 'xterm', TMUX }), '16')
  assert.equal(tierOf({ TERM: 'xterm-direct', TMUX }), '16')
  assert.equal(tierOf({ TERM: 'xterm', TMUX, CLAUDE_CODE_TMUX_TRUECOLOR: '1' }), '16')
  assert.equal(tierOf({ FORCE_COLOR: '2', TMUX }), '256')
})

test('none: NO_COLOR non-empty, FORCE_COLOR=0, TERM=dumb, or a command saw isColorless', () => {
  assert.equal(tierOf({ NO_COLOR: '', COLORTERM: 'truecolor' }), 'truecolor', 'an empty NO_COLOR is unset')
  assert.equal(tierOf({ COLORTERM: 'truecolor' }, { isColorless: true }), 'none')
  assert.equal(tierOf({ COLORTERM: 'truecolor' }, { isColorless: false }), 'truecolor')
  assert.equal(tierOf({}), '16')
})

test('the /pour colors override wins; auto (or none given) detects', () => {
  const env = { COLORTERM: 'truecolor', TMUX }
  for (const t of ['truecolor', '256', '16', 'none']) assert.equal(tierOf(env, { override: t }), t)
  assert.equal(tierOf({ NO_COLOR: '1' }, { override: 'truecolor', isColorless: true }), 'truecolor')
  assert.equal(tierOf(env, { override: 'auto' }), '256')
  assert.equal(tierOf(env, { override: 'bogus' }), '256', 'an unknown stored value reads as auto')
})
