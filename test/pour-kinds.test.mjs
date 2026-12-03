// §4.3 Activity kinds: the tool sets and Bash patterns, as table tests on kindOf.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { kindOf } from '../hooks/core/pour.mjs'

const call = (tool, input = {}, outcome = {}) => ({ t: 'tool', at: 0, tool, input, outcome })
const bash = (command, outcome) => call('Bash', { command }, outcome)

const table = (name, rows) =>
  test(name, () => {
    for (const [event, kind] of rows) assert.equal(kindOf(event), kind, JSON.stringify(event))
  })

table('reading tools are read', [
  ...['Read', 'Grep', 'Glob', 'LS', 'WebFetch', 'WebSearch', 'ToolSearch', 'NotebookRead',
    'TaskGet', 'TaskOutput', 'ListMcpResourcesTool', 'ReadMcpResourceTool'].map(t => [call(t), 'read']),
])

table('writing tools are edit', [
  ...['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].map(t => [call(t), 'edit']),
])

table('plumbing counts for nothing', [
  ...['Agent', 'Task', 'SendMessage', 'AskUserQuestion', 'Skill', 'TaskStop', 'ScheduleWakeup',
    'Monitor', 'CronCreate', 'CronDelete', 'CronList', 'TodoWrite', 'ExitPlanMode',
    'EnterWorktree', 'ExitWorktree', 'SendUserFile', 'Workflow', 'StructuredOutput'].map(t => [call(t), null]),
  [call('SomeUnknownTool'), null],
])

table('read-ish Bash is read', [
  [bash('ls -la'), 'read'],
  [bash('cat a.txt | head -5'), 'read'],
  [bash('rg foo src'), 'read'],
  [bash('/usr/bin/grep -n x y'), 'read'],
  [bash('git status'), 'read'],
  [bash('git log --oneline -3'), 'read'],
  [bash('git diff HEAD~1'), 'read'],
  [bash('git show abc'), 'read'],
  [bash('cd sub && ls'), 'read'],
  [bash('cd a && cd b; git status'), 'read'],
  [bash('grep x y 2>&1'), 'read'],
  [bash('find . -name z 2>/dev/null'), 'read'],
  [bash('ls > /dev/null'), 'read'],
  [bash('sed -n 1,5p f'), 'read'],
])

table('Bash that writes files is edit', [
  [bash('echo hi > out.txt'), 'edit'],
  [bash('echo hi >> log.txt'), 'edit'],
  [bash('cat a 2>&1 > b.txt'), 'edit'],
  [bash("sed -i '' s/a/b/ f"), 'edit'],
  [bash('perl -i -pe s/a/b/ f'), 'edit'],
  [bash('ls | tee list.txt'), 'edit'],
  [bash('mv a b'), 'edit'],
  [bash('cp a b'), 'edit'],
  [bash('mkdir -p d'), 'edit'],
  [bash('rm f'), 'edit'],
  [bash('touch f'), 'edit'],
  [bash('chmod +x f'), 'edit'],
  [bash('ln -s a b'), 'edit'],
  [bash('patch -p1 < x.diff'), 'edit'],
  [bash('cd sub && mkdir d'), 'edit'],
])

table('mutating git is edit', [
  ...['add .', 'commit -m x', 'checkout main', 'switch -c b', 'worktree add w', 'merge b',
    'rebase main', 'reset --hard', 'stash push', 'restore f', 'mv a b', 'rm f', 'apply p',
    'cherry-pick c', 'tag v1', 'branch -D b'].map(g => [bash(`git ${g}`), 'edit']),
  [bash('cd repo && git commit -m x'), 'edit'],
])

table('other Bash is run', [
  [bash('pnpm test'), 'run'],
  [bash('node script.mjs'), 'run'],
  [bash('cargo build'), 'run'],
  [bash('tmux -L x new -d'), 'run'],
  [bash('cd app && make'), 'run'],
  [bash(''), 'run'],
])

table('MCP tools: read verbs are read, the rest run', [
  [call('mcp__github__get_issue'), 'read'],
  [call('mcp__db__list_tables'), 'read'],
  [call('mcp__browser__take_screenshot'), 'read'],
  [call('mcp__x__search'), 'read'],
  [call('mcp__x__query'), 'read'],
  [call('mcp__browser__click'), 'run'],
  [call('mcp__github__create_issue'), 'run'],
])

table('an error is fail, whatever the tool', [
  [call('Read', {}, { isError: true, text: 'File does not exist.' }), 'fail'],
  [bash('pnpm test', { isError: true, text: 'Exit code 1\nnot ok 1' }), 'fail'],
  [call('Edit', {}, { isError: true, text: 'String to replace not found' }), 'fail'],
])

table('denials, rejections, classifier and hook blocks count nothing', [
  [bash('rm -rf /', { deny: 'blocked by policy' }), null],
  [bash('x', { isError: true, text: 'Permission to use Bash has been denied.' }), null],
  [bash('x', { isError: true, text: "The user doesn't want to proceed with this tool use." }), null],
  [bash('x', { isError: true, text: 'User rejected the edit' }), null],
  [bash('x', { isError: true, text: 'Bash was denied by the auto mode classifier' }), null],
  [bash('x', { isError: true, text: 'Blocked: classifier said no' }), null],
  [bash('x', { isError: true, text: 'PreToolUse:Bash hook error: nope' }), null],
])

table('a benign non-zero exit is plain reading', [
  [bash('grep nothing f', { result: {}, returnCodeInterpretation: 'No matches found' }), 'read'],
])
