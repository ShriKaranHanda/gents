import assert from 'node:assert/strict'
import { mkdirSync, utimesSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { combine } from '../relay/src/combine.js'
import { card } from '../relay/src/card.js'
import { sync } from '../src/collector.js'
import { countTokens } from '../src/counts.js'
import { merge, sum } from '../src/ledger.js'
import { tools, workingAgents } from '../src/live.js'
import { clean } from '../src/payload.js'
import { heat, short, totals } from '../widget/heat.js'
import { fakeHome, SECRET } from './fixture.js'

const home = process.env.HOME = fakeHome()
process.env.PILOTLIGHT_HOME = join(home, '.pilotlight')
delete process.env.CLAUDE_CONFIG_DIR
delete process.env.CODEX_HOME
assert.equal(homedir(), home)

test('a response written to the log twice is counted once', async () => {
  const days = await countTokens()
  const claude = Object.values(days).reduce((a, d) => a + sum(d.claude ?? [0]), 0)
  assert.equal(claude, 6 * 1110 + 5 + 50 + 7 + 9 * 3)
})

test('only agents in the middle of a turn count as working', async () => {
  const agents = await workingAgents()
  assert.deepEqual(agents.map(a => [a.tool, a.helper]), [['claude', false], ['claude', true], ['codex', false]])
  assert.ok(agents.every(a => a.pace > 0))
})

test("a session's own status beats its log, and a dead process never counts", async () => {
  const dir = join(home, '.claude/sessions')
  mkdirSync(dir, { recursive: true })
  const say = (pid, status) => writeFileSync(join(dir, `${pid}.json`), JSON.stringify({ pid, sessionId: 'busy', status }))
  say(process.pid, 'idle')
  assert.equal((await workingAgents()).filter(a => a.tool === 'claude' && !a.helper).length, 0)
  say(process.pid, 'busy')
  const log = join(home, `.claude/projects/-${SECRET}/busy.jsonl`), old = new Date(Date.now() - 3600_000)
  utimesSync(log, old, old)
  assert.equal((await workingAgents()).filter(a => a.tool === 'claude' && !a.helper).length, 1, 'an hour-long command is still work')
})

test('a finished Codex turn stays finished until the next one starts', () => {
  const event = type => ({ type: 'event_msg', timestamp: '2026-12-24T10:00:00Z', payload: { type } })
  const working = (types, cut = false) => tools.codex.read(types.map(event), '', cut).working
  assert.equal(working(['task_started', 'task_complete', 'thread_settings_applied', 'item_completed']), false)
  assert.equal(working(['task_started', 'turn_aborted', 'task_started', 'item_completed']), true)
  assert.equal(working(['thread_settings_applied']), false, 'open, but not asked anything yet')
  assert.equal(working(['item_completed'], true), true, 'the start is above the tail')
  assert.equal(working(['item_completed', 'task_complete', 'item_completed'], true), false)
})

test('the ledger keeps a day after its logs are deleted', () => {
  const ledger = { '2026-01-01': { claude: [1, 2, 3, 4] } }
  assert.deepEqual(merge(ledger, { '2026-01-01': { claude: [1, 0, 0, 0] } }), {})
  assert.deepEqual(ledger['2026-01-01'].claude, [1, 2, 3, 4])
  assert.deepEqual(Object.keys(merge(ledger, { '2026-01-01': { codex: [1, 0, 0, 0] } })), ['2026-01-01'])
  assert.deepEqual(ledger['2026-01-01'], { claude: [1, 2, 3, 4], codex: [1, 0, 0, 0] })
})

test('nothing private survives, from real logs or a hostile update', async () => {
  const { ledger } = await sync()
  const base = { machine: '0123456789abcdef', today: '2026-12-24' }
  const sent = JSON.stringify(clean({ ...base, agents: await workingAgents(), days: ledger }))
  assert.ok(!sent.includes(SECRET))
  assert.match(sent.replace(/"(machine|today|agents|days|tool|helper|pace|claude|codex|0123456789abcdef|\d{4}-\d\d-\d\d)"/g, ''), /^[\d\[\]{}:,truefals]+$/)
  const hostile = clean({ ...base, project: SECRET, agents: [{ tool: 'claude', cwd: SECRET, pace: SECRET }, { tool: `<img ${SECRET}>` }], days: { [SECRET]: { claude: [1] }, '2026-12-24': { claude: [SECRET, 2, -3, 1.5], [`/${SECRET}`]: [1] } } })
  assert.deepEqual(hostile, { ...base, agents: [{ tool: 'claude', helper: false, pace: 0 }], days: { '2026-12-24': { claude: [0, 2, 0, 0] } } })
})

test('computers add up, and a silent one has no working agents', () => {
  const now = 1e12, agent = JSON.stringify([{ tool: 'claude', helper: false, pace: 5 }])
  const row = (id, at) => ({ id, at, today: '2026-12-24', agents: agent, worked: at })
  const days = ['a', 'b'].map(machine => ({ machine, day: '2026-12-24', tools: '{"claude":[1,2,3,4]}' }))
  const s = combine({ days, machines: [row('a', now - 1000), row('b', now - 200_000)] }, now, 90_000)
  assert.equal(s.agents.length, 1)
  assert.deepEqual(s.days, { '2026-12-24': { claude: [2, 4, 6, 8] } })
  assert.equal(combine({ days, machines: [row('b', now - 200_000)] }, now, 90_000).live, false)
  assert.equal(combine({ days: [], machines: [] }, now, 90_000).live, false)
})

test('the heat map ends today, and its days add up to the total', () => {
  const state = { now: Date.now(), live: true, seen: 1, worked: 1, agents: [], today: '2026-12-24', days: { '2026-08-18': { codex: [1, 2, 0, 3] }, '2026-12-17': { codex: [900, 0, 0, 0], claude: [100, 0, 0, 0] }, '2026-12-24': { claude: [5, 5, 5, 5] } } }
  const { cells, weeks } = heat(state)
  assert.equal(weeks, 26)
  assert.equal(cells.at(-1).day, '2026-12-24')
  assert.equal(cells[0].row, 0)
  assert.equal(cells.reduce((a, c) => a + c.n, 0), totals(state).all)
  assert.equal(cells.find(c => c.day === '2026-12-17').level, 4)
  assert.equal(heat(state, { tool: 'claude' }).cells.find(c => c.day === '2026-12-17').n, 100)
  assert.equal(short(11_179_402_526), '11.2B')
  assert.equal(short(999_999_999), '1B')
  assert.match(card(state), /^<svg[\s\S]*1,026 tokens[\s\S]*<\/svg>$/)
  assert.match(card({ ...state, days: {}, today: null }), /^<svg/)
})
