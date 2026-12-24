import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const SECRET = 'do-not-leak'
const iso = t => new Date(t).toISOString()

/** A home folder with Claude and Codex logs. Every private field holds SECRET. */
export function fakeHome(now = Date.now()) {
  const home = mkdtempSync(join(tmpdir(), 'pilotlight-'))
  const put = (path, lines) => {
    const file = join(home, path)
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, lines.map(l => JSON.stringify(l) + '\n').join(''))
  }
  const claude = (id, t, stop, output) => ({
    type: 'assistant', sessionId: SECRET, requestId: 'r' + id, timestamp: iso(t), cwd: `/${SECRET}`, gitBranch: SECRET,
    message: { id: 'm' + id, role: 'assistant', model: 'claude-opus-5-6', stop_reason: stop, content: [{ type: 'text', text: SECRET }],
      usage: { input_tokens: 10, output_tokens: output, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000 } },
  })
  const codex = (t, type, payload) => ({ timestamp: iso(t), type, payload })
  const p = `.claude/projects/-${SECRET}/`
  // One response written twice, as Claude Code does when it streams.
  put(p + 'busy.jsonl', [claude(1, now - 3 * 864e5, 'tool_use', 5), claude(1, now - 3 * 864e5, 'tool_use', 5), claude(2, now - 5000, 'tool_use', 50)])
  put(p + 'busy/subagents/agent-1.jsonl', [claude(3, now - 4000, 'tool_use', 7)])
  put(p + 'done.jsonl', [claude(4, now - 5000, 'end_turn', 9)])
  put(p + 'stopped.jsonl', [claude(5, now - 5000, 'tool_use', 9), { type: 'user', timestamp: iso(now), message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] } }])
  put(p + 'asking.jsonl', [{ ...claude(6, now - 5000, 'tool_use', 9), message: { ...claude(6, now, 'tool_use', 9).message, content: [{ type: 'tool_use', name: 'AskUserQuestion', input: SECRET }] } }])
  const usage = { input_tokens: 500, cached_input_tokens: 400, output_tokens: 20, reasoning_output_tokens: 2, total_tokens: 520 }
  const rollout = (name, end) => put(`.codex/sessions/2026/12/24/rollout-${name}.jsonl`, [
    codex(now - 9000, 'session_meta', { id: name, cwd: `/${SECRET}`, source: 'cli' }),
    codex(now - 8500, 'turn_context', { model: 'gpt-5.5-codex' }),
    codex(now - 8000, 'event_msg', { type: 'task_started', turn_id: 't' }),
    codex(now - 3000, 'event_msg', { type: 'token_count', info: { total_token_usage: usage, last_token_usage: usage } }),
    ...(end ? [codex(now - 1000, 'event_msg', { type: end, turn_id: 't', last_agent_message: SECRET })] : []),
  ])
  rollout('2026-12-24T10-00-00-00000000-0000-0000-0000-000000000001')
  rollout('2026-12-24T10-00-01-00000000-0000-0000-0000-000000000002', 'task_complete')
  return home
}
