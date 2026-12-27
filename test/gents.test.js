import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { card } from '../relay/src/card.js'
import { add, clean, cleanPrices, combine, larger, price, sum } from '../relay/src/days.js'
import { follow, read } from '../relay/src/events.js'
import { connect, connected, connections, disconnect } from '../src/connect.js'
import { cloudKey } from '../relay/src/key.js'
import { countTokens, fromReport, pricesFrom } from '../src/counts.js'
import { ago, findings } from '../src/check.js'
import { plist, units } from '../src/schedule.js'
import { lastSync, news, saveSync, sync } from '../src/sync.js'
import { beneath, big, brand, crowd, heat, money, short, totals } from '../widget/heat.js'
import { fakeHome, SECRET } from './fixture.js'

const home = process.env.HOME = fakeHome()
delete process.env.CLAUDE_CONFIG_DIR
delete process.env.CODEX_HOME

// Recorded from Claude Code 2.1.358 and Codex 0.180.0, each running one command and then answering.
const recorded = JSON.parse(readFileSync(new URL('./telemetry.json', import.meta.url)))
const events = tool => recorded.flatMap(read).filter(e => e.tool === tool).sort((a, b) => a.at - b.at)

for (const tool of ['claude', 'codex']) {
  test(`${tool}: tokens and working time come out of its real telemetry`, () => {
    const all = events(tool)
    const each = tool === 'claude' ? [11, 44, 22, 33] : [100, 20, 0, 400]
    assert.deepEqual(all.filter(e => e.tokens && sum(e.tokens)).map(e => e.tokens.slice(0, 4)), [each, each])
    assert.equal(new Set(all.map(e => e.id).filter(Boolean)).size, 2)
    let a
    const result = all.findIndex(e => e.kind === 'result')
    assert.ok(result > 0)
    for (const e of all.slice(0, result)) a = follow(a, e)
    assert.ok(a.until - a.last > 20 * 60_000, 'a long command keeps it working')
    for (const e of all.slice(result)) a = follow(a, e)
    assert.ok(a.until - a.last <= 20_000, 'it stops soon after its answer')
  })
}

// Recorded the same way: Claude Code running two subagents, and Codex running one.
test('every subagent counts as an agent, in both tools', () => {
  const all = JSON.parse(readFileSync(new URL('./subagents.json', import.meta.url))).flatMap(read).sort((a, b) => a.at - b.at)
  const most = tool => {
    const agents = {}
    return Math.max(...all.filter(e => e.tool === tool).map(e => {
      agents[e.agent] = follow(agents[e.agent], e)
      return Object.values(agents).filter(a => a.until > e.at).length
    }))
  }
  assert.equal(most('claude'), 3)
  assert.equal(most('codex'), 2)
  assert.deepEqual([1, 20, 21].map(n => crowd(n)), ['1 agent', '20 agents', '20+ agents'])
})

// Recorded from a refused Claude Code request and a signed-out Codex.
test('a run that fails stops counting within seconds', () => {
  const at = '2026-12-24T14:57:48.000Z', later = '2026-12-24T14:57:49.000Z'
  const lines = [
    { 'session.id': 's', 'event.name': 'user_prompt', 'event.timestamp': at },
    { 'session.id': 's', 'event.name': 'api_error', 'event.timestamp': later, error: 'nope', status_code: '400' },
    { 'conversation.id': 'c', 'event.name': 'codex.user_prompt', 'event.timestamp': at },
    { 'conversation.id': 'c', 'event.name': 'codex.api_request', 'event.timestamp': later, 'http.response.status_code': '401', 'error.message': 'http 401' },
  ].map(a => ({ attributes: Object.entries(a).map(([key, stringValue]) => ({ key, value: { stringValue } })) }))
  const agents = {}
  for (const e of read({ resourceLogs: [{ scopeLogs: [{ logRecords: lines }] }] })) agents[e.agent] = follow(agents[e.agent], e)
  assert.deepEqual(Object.values(agents).map(a => a.until - Date.parse(later)), [20_000, 20_000])
})

test('nothing but ids, times and counts is read from telemetry', () => {
  const raw = structuredClone(recorded)
  for (const b of raw) for (const r of b.resourceLogs ?? []) for (const s of r.scopeLogs) for (const l of s.logRecords) {
    l.attributes.push({ key: 'prompt', value: { stringValue: SECRET } }, { key: 'user.email', value: { stringValue: SECRET } })
  }
  const all = raw.flatMap(read)
  assert.ok(all.length && !JSON.stringify(all).includes(SECRET))
  const allowed = ['at', 'tool', 'agent', 'helper', 'kind', 'call', 'id', 'tokens', 'model', 'fast']
  assert.ok(all.every(e => Object.keys(e).every(k => allowed.includes(k))))
  assert.deepEqual(read({}), [])
})

test('a history upload keeps only dates, tool names and whole numbers', () => {
  assert.deepEqual(clean({ [SECRET]: { claude: [1] }, '2026-12-24': { claude: [SECRET, 2, -3, 9e15], [`/${SECRET}`]: [1] } }), { '2026-12-24': { claude: [0, 2, 0, 0] } })
})

test('history never shrinks a day, and live tokens are added on top', () => {
  assert.deepEqual(larger([5, 0, 0, 0], [3, 0, 0, 0]), [5, 0, 0, 0])
  assert.deepEqual(add(larger(undefined, [3, 0, 0, 0]), [1, 1, 1, 1]), [4, 1, 1, 1])
  const row = n => ({ day: '2026-12-24', tool: 'claude', n: JSON.stringify(n) })
  assert.deepEqual(combine([row([1, 2, 3, 4]), row([1, 1, 1, 1])]).days, { '2026-12-24': { claude: 14 } }, 'the public sees totals, not the split')
})

test('dollars: Claude says what it cost, Codex is worked out, and a newer history corrects it', () => {
  const log = a => read({ resourceLogs: [{ scopeLogs: [{ logRecords: [{ attributes: Object.entries({ 'event.timestamp': '2026-12-24T14:57:48.000Z', ...a }).map(([key, stringValue]) => ({ key, value: { stringValue } })) }] }] }] })[0]
  const claude = log({ 'session.id': 's', 'event.name': 'api_request', input_tokens: '1', cost_usd: '0.0421' })
  assert.deepEqual(claude.tokens, [1, 0, 0, 0, 42_100])
  const codex = log({ 'conversation.id': 'c', 'event.name': 'codex.sse_event', 'event.kind': 'response.completed', input_token_count: '1000', cached_token_count: '900', output_token_count: '10', model: 'gpt-x', service_tier: 'priority' })
  const list = cleanPrices(pricesFrom({ 'gpt-x': { litellm_provider: 'openai', input_cost_per_token: 8e-6, output_cost_per_token: 4e-5, cache_read_input_token_cost: 4e-7 }, 'azure/gpt-x': { litellm_provider: 'azure', input_cost_per_token: 1 } }))
  assert.deepEqual(list, { 'gpt-x': [8, 40, 8, .4] })
  assert.equal(price(codex.tokens, codex.model, codex.fast, list), 2 * (100 * 8 + 10 * 40 + 900 * .4))
  assert.equal(price(codex.tokens, 'constructor', false, list), undefined)
  assert.deepEqual(cleanPrices({ 'a b': [1, 1, 1, 1], ok: [1, 1, 1], bad: [1, 1, 1, -1] }), {})
  assert.deepEqual(larger([48, 0, 0, 0, 0], [46, 0, 0, 0, 56]), [48, 0, 0, 0, 56], 'a day already counted live still takes its price')
  assert.deepEqual(add([1, 0, 0, 0], [1, 0, 0, 0]), [2, 0, 0, 0])
  assert.deepEqual(add([5, 0, 0, 0, 7], [1, 1, 1, 1, 1]), [6, 1, 1, 1, 8])
  assert.deepEqual(larger([5, 0, 0, 0], [5, 0, 0, 0, 9]), [5, 0, 0, 0, 9], 'days from before dollars get theirs')
  assert.deepEqual(larger([5, 0, 0, 0, 9], [5, 0, 0, 0]), [5, 0, 0, 0, 9], 'a history without prices takes none away')
  assert.deepEqual(clean({ '2026-12-24': { claude: [1, 0, 0, 0, 5], codex: [1, 0, 0, 0, -5] } }), { '2026-12-24': { claude: [1, 0, 0, 0, 5], codex: [1, 0, 0, 0] } })
  assert.deepEqual(combine([{ day: 'd', tool: 'claude', n: '[1,0,0,0,1500000]' }, { day: 'd', tool: 'claude', n: '[1,0,0,0]' }]).cost, { d: { claude: 1.5 } })
  assert.deepEqual([money(0), money(.4), money(12.345), money(9876.5), big(12.345, { dollars: true, cents: true }), big(1234.5)], ['$0', '<$1', '$12', '$9,877', '$12.35', '1,235'])
  const report = missing => ({ daily: [{ period: 'd', agents: [{ agent: 'claude', inputTokens: 100, totalCost: .5, modelBreakdowns: [{ modelName: 'new', missingPricing: missing, inputTokens: 100, outputTokens: 0, cacheCreationTokens: 0, cacheReadTokens: 0 }] }] }] })
  assert.deepEqual([fromReport(report(false)).d.claude, fromReport(report(true)).d.claude], [[100, 0, 0, 0, 500_000], [100, 0, 0, 0]])
})

test('the cloud key is not the main key', async () => {
  assert.match(await cloudKey('k'), /^[0-9a-f]{64}$/)
  assert.notEqual(await cloudKey('k'), await cloudKey('l'))
})

test('a response written to the log twice is counted once', async () => {
  const days = await countTokens()
  assert.equal(Object.values(days).reduce((a, d) => a + sum(d.claude ?? [0]), 0), 6 * 1110 + 5 + 50 + 7 + 9 * 3)
})

test('connecting keeps your other settings, can be repeated, and can be undone', () => {
  const claude = join(home, '.claude/settings.json'), codex = join(home, '.codex/config.toml')
  mkdirSync(join(home, '.codex'), { recursive: true })
  const before = [JSON.stringify({ model: 'opus', env: { FOO: '1' } }, null, 2) + '\n', 'model = "gpt-5.5-codex"\n\n[tui]\ntheme = "x"\n']
  writeFileSync(claude, before[0])
  writeFileSync(codex, before[1])
  assert.deepEqual(connect('https://a.dev', 'k', 'computer-1'), { claude: true, codex: true })
  const once = [claude, codex].map(f => readFileSync(f, 'utf8'))
  assert.ok(once.every(t => t.includes('https://a.dev/from/computer-1/v1/logs')))
  assert.equal(JSON.parse(once[0]).env.FOO, '1')
  assert.match(once[1], /^tool_result = \{ max_bytes = 0 \}$/m, 'what Codex\'s commands print stays on the computer')
  assert.deepEqual([connected('https://a.dev'), connected('https://b.dev')], [['claude', 'codex'], []])
  connect('https://a.dev', 'k', 'computer-1')
  assert.deepEqual([claude, codex].map(f => readFileSync(f, 'utf8')), once)
  disconnect()
  assert.deepEqual([claude, codex].map(f => readFileSync(f, 'utf8')), before)
  writeFileSync(claude, JSON.stringify({ env: { OTEL_EXPORTER_OTLP_ENDPOINT: 'https://work' } }))
  writeFileSync(codex, '[otel]\nexporter = "none"\n')
  assert.deepEqual(connect('https://a.dev', 'k', 'computer-1'), { claude: false, codex: false })
  assert.deepEqual(connections('https://a.dev'), { claude: 'elsewhere', codex: 'elsewhere' })
  writeFileSync(claude, before[0])
  writeFileSync(codex, before[1])
  assert.deepEqual(connections('https://a.dev'), { claude: 'off', codex: 'off' })
})

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime()

test('a tool that reports live only has its finished days sent, so nothing is counted twice', () => {
  const days = { '2026-12-24': { claude: [9, 0, 0, 0], gemini: [2, 0, 0, 0] }, '2026-12-25': { claude: [5, 0, 0, 0], gemini: [3, 0, 0, 0] } }
  const at = (h, min) => news(days, { live: ['claude'], now: local(2026, 12, 25, h, min) })
  assert.deepEqual(at(12, 0), { '2026-12-24': days['2026-12-24'], '2026-12-25': { gemini: [3, 0, 0, 0] } })
  assert.deepEqual(at(0, 5)['2026-12-24'], { gemini: [2, 0, 0, 0] }, 'the last replies before midnight get time to arrive')
  assert.deepEqual(news(days, { now: local(2026, 12, 25, 12) }), days, 'without live reports, today counts too')
  assert.deepEqual(news(days, { sent: { '2026-12-24': { claude: 9, gemini: 1 }, '2026-12-25': { claude: 5, gemini: 3 } } }), { '2026-12-24': { gemini: [2, 0, 0, 0] } })
})

test('missed days are caught up on, sent once, and tried again after a failure', async () => {
  const asked = [], sent = []
  let days = { '2026-12-20': { gemini: [9, 0, 0, 0] }, '2026-12-22': { gemini: [1, 0, 0, 0] } }, down = false
  const go = now => sync({ home, url: 'https://a.dev', now, count: async o => { asked.push(o); return days }, send: async d => { if (down) throw new Error('The relay answered 503.'); sent.push(d) } })
  saveSync(home, { at: local(2026, 12, 22, 12) })
  await go(local(2026, 12, 25, 12))
  assert.deepEqual(sent[0], { '2026-12-22': { gemini: [1, 0, 0, 0] } }, 'it looks back to just before it last worked')
  assert.deepEqual([asked.length, sent.length], [2, 1])
  await go(local(2026, 12, 22, 13))
  assert.deepEqual([asked.length, sent.length], [3, 1], 'nothing new, so no prices are fetched and nothing is sent')
  days = { '2026-12-22': { gemini: [4, 0, 0, 0] } }
  down = true
  await assert.rejects(go(local(2026, 12, 22, 14)))
  assert.equal(lastSync(home).failed.why, 'The relay answered 503.')
  assert.equal(lastSync(home).at, local(2026, 12, 22, 13))
  down = false
  await go(local(2026, 12, 22, 15))
  assert.deepEqual(sent[1], days)
  assert.equal(lastSync(home).failed, undefined)
})

test('the logs are left alone while there can be nothing to find in them', async () => {
  connect('https://a.dev', 'k', 'computer-1')
  let looks = 0, days = { '2026-12-25': { claude: [5, 0, 0, 0] } }
  const go = (h, min) => sync({ home, url: 'https://a.dev', now: local(2026, 12, 25, h, min), count: async () => { looks++; return days }, send: async () => {} })
  saveSync(home, { at: local(2026, 12, 25, 12) })
  await go(12, 5)
  assert.equal(looks, 1, 'the first round after setup always looks')
  assert.equal(await go(12, 10), null)
  assert.equal(looks, 1)
  days = { '2026-12-25': { claude: [5, 0, 0, 0], gemini: [1, 0, 0, 0] } }
  assert.deepEqual(await go(13, 1), { '2026-12-25': { gemini: [1, 0, 0, 0] } })
  looks = 0
  await go(13, 6)
  assert.equal(looks, 1, 'with a tool that only leaves logs, it looks every time')
  days = { '2026-12-25': { claude: [5, 0, 0, 0] } }
  await go(23, 50)
  assert.deepEqual(await go(24, 16), days, 'a finished day is sent as soon as it is over')
  disconnect()
})

test('the schedule survives odd paths', () => {
  const what = { node: '/a b/node', script: '/x&<y>/100%/$z/setup.js', env: { CODEX_HOME: '/c "d"' } }
  assert.match(plist(what), /<string>\/x&#38;&#60;y&#62;\/100%\/\$z\/setup\.js<\/string><string>sync<\/string>/)
  assert.match(units(what)['gents.service'], /^Environment="CODEX_HOME=\/c \\"d\\""\nExecStart="\/a b\/node" "\/x&<y>\/100%%\/\$\$z\/setup\.js" sync$/m)
})

test('the check says what works and what to do about the rest', () => {
  const now = 1e12, base = { url: 'https://a.dev', source: 'computer-1', scheduled: true, last: { at: now - 120_000 }, now }
  const marks = f => f.map(([mark]) => mark).join('')
  const good = findings({ ...base, relay: { status: 200, heard: { 'computer-1/claude': now, 'computer-2/codex': now, 'cloud/claude': now } }, tools: { claude: 'on', codex: 'on' } })
  assert.equal(marks(good), '✓✓○✓✓')
  assert.match(good[2][1], /ChatGPT app/)
  assert.equal(marks(findings({ ...base, scheduled: false, relay: { status: 200, heard: {} }, tools: { claude: 'elsewhere', codex: 'off' } })), '✓○✗○○')
  assert.match(findings({ ...base, last: { at: now, failed: { at: now, why: 'No.' } }, relay: { status: 200, heard: {} }, tools: {} })[1][1], /No\./)
  for (const [status, words] of [[401, /different key/], [404, /older version/], [503, /midnight UTC/], ['ENOTFOUND', /reach/]]) assert.match(findings({ ...base, relay: { status }, tools: {} })[0][1], words)
  assert.deepEqual([0, 60_000, 90 * 60_000, 72 * 3_600_000].map(ago), ['just now', '1 minute ago', '2 hours ago', '3 days ago'])
})

test('the heat map ends today, and its days add up to the total', () => {
  const state = { now: Date.now(), agents: [], last: { n: 3, at: 1 }, today: '2026-12-24', days: { '2026-08-18': { codex: 6 }, '2026-12-17': { codex: 900, claude: 100 }, '2026-12-24': { claude: 20 } } }
  const { cells, weeks } = heat(state)
  assert.equal(weeks, 26)
  assert.equal(cells.at(-1).day, '2026-12-24')
  assert.equal(cells[0].row, 0)
  assert.equal(cells.reduce((a, c) => a + c.n, 0), totals(state).all)
  assert.equal(cells.find(c => c.day === '2026-12-17').level, 4)
  assert.equal(heat(state, { tool: 'claude' }).cells.find(c => c.day === '2026-12-17').n, 100)
  assert.equal(new Date(heat(state, { sunday: true }).cells[0].day).getUTCDay(), 0)
  assert.equal(short(11_179_402_526), '11.2B')
  assert.equal(short(999_999_999), '1B')
  assert.match(card(state), /^<svg[\s\S]*1,026<[\s\S]*tokens consumed<[\s\S]*<\/svg>$/)
  assert.match(card({ ...state, cost: { '2026-12-24': { claude: 1234.5 } } }), />\$1,235<[\s\S]*worth of AI, from 1.03K tokens</)
  assert.match(card({ ...state, cost: { '2026-12-24': { claude: 1234.5 } } }, null, 'tokens'), />1,026<[\s\S]*tokens consumed, worth \$1,235</)
  assert.equal(beneath({ tokens: 1026, since: ' since Aug 18' }), 'tokens consumed since Aug 18')
  assert.ok(card(state).includes(brand.d))
  assert.match(card(state, '1318db'), /fill:#1318db/)
  assert.doesNotMatch(card(state, 'red}</style><script>'), /script/)
  assert.match(card({ ...state, days: {}, last: null }), /^<svg/)
})
