// Which agents are working right now, read from the end of each tool's own session logs.
// Nothing is asked of the tools themselves, and nothing is changed.
//
// To add a tool, add an entry to `tools`: where its logs live, and a function that turns
// the log's last lines into { working, helper, uses: [[time, tokens]] }.
import { open, readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'

const TAIL = 512 * 1024
const QUIET = 10 * 60_000 // a log silent this long isn't "working", whatever its last line says
const PACE = 2 * 60_000

// Claude is waiting for a person, not working, after it calls one of these.
const ASKS = new Set(['AskUserQuestion', 'ExitPlanMode'])

const claudeDirs = () => (process.env.CLAUDE_CONFIG_DIR ? process.env.CLAUDE_CONFIG_DIR.split(',') : [join(homedir(), '.claude'), join(homedir(), '.config/claude')]).map(d => d.trim())

export const tools = {
  claude: {
    roots: () => claudeDirs().map(d => join(d, 'projects')),
    // Running Claude sessions say whether they're busy. Trust that over the log.
    async status() {
      const out = new Map()
      for (const dir of claudeDirs()) {
        for (const name of await readdir(join(dir, 'sessions')).catch(() => [])) {
          if (!/^\d+\.json$/.test(name)) continue
          try {
            const { pid, sessionId, status } = JSON.parse(await readFile(join(dir, 'sessions', name), 'utf8'))
            if (sessionId && status) out.set(sessionId, alive(pid) && status === 'busy')
          } catch { /* being rewritten */ }
        }
      }
      return out
    },
    read(lines, path) {
      let working = false
      const uses = new Map()
      for (const l of lines) {
        const m = l.message
        if (l.type === 'assistant' && m) {
          const u = m.usage
          if (u && l.timestamp) uses.set(m.id, [Date.parse(l.timestamp), (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0)])
          const asks = Array.isArray(m.content) && m.content.some(c => c.type === 'tool_use' && ASKS.has(c.name))
          working = !asks && !l.isApiErrorMessage && (m.stop_reason === 'tool_use' || m.stop_reason == null)
        } else if (l.type === 'user' && !l.isMeta) {
          const text = typeof m?.content === 'string' ? m.content : m?.content?.find?.(c => c.type === 'text')?.text
          working = !text?.startsWith('[Request interrupted') && !text?.startsWith('<local-command') && !text?.startsWith('<command-name>')
        } else if (l.type === 'system' && l.subtype === 'turn_duration') working = false
      }
      return { working, helper: /[\\/]subagents[\\/]/.test(path), uses: [...uses.values()] }
    },
  },
  codex: {
    roots: () => [join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'sessions')],
    // Codex still writes a few events after a turn closes, so only a start opens one.
    // A turn so long that its start is above the tail is taken as open.
    read(lines, path, cut) {
      let working = cut, helper = false
      const uses = []
      for (const l of lines) {
        const p = l.payload ?? {}
        if (l.type === 'session_meta') helper = typeof p.source === 'object' && p.source !== null && 'subagent' in p.source
        if (l.type !== 'event_msg') continue
        if (/^(task|turn)_started$/.test(p.type)) working = true
        else if (/^(task|turn)_(complete|aborted)$/.test(p.type)) working = false
        const u = p.type === 'token_count' && p.info?.last_token_usage
        if (u) uses.push([Date.parse(l.timestamp), (u.input_tokens || 0) + (u.output_tokens || 0)])
      }
      return { working, helper, uses }
    },
  },
}

function alive(pid) {
  try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' }
}

async function* logs(dir) {
  let entries
  try { entries = await readdir(dir, { withFileTypes: true }) } catch { return }
  for (const e of entries) {
    const path = join(dir, e.name)
    if (e.isDirectory()) yield* logs(path)
    else if (e.name.endsWith('.jsonl')) yield path
  }
}

async function chunk(path, start, length) {
  const f = await open(path)
  try {
    const { buffer, bytesRead } = await f.read(Buffer.alloc(length), 0, length, start)
    return buffer.toString('utf8', 0, bytesRead)
  } finally { await f.close() }
}

function parse(text) {
  const out = []
  for (const line of text.split('\n')) {
    try { out.push(JSON.parse(line)) } catch { /* cut off at the edge, or still being written */ }
  }
  return out
}

async function tail(path, size) {
  const lines = parse(await chunk(path, Math.max(0, size - TAIL), Math.min(size, TAIL)))
  // The first line says what kind of session this is; keep it when the tail starts later.
  if (size > TAIL) lines.unshift(...parse((await chunk(path, 0, 64 * 1024)).split('\n', 1)[0]))
  return lines
}

const cache = new Map()

/** [{ tool, helper, pace }], pace being tokens per minute over the last two minutes. */
export async function workingAgents(now = Date.now()) {
  const agents = []
  for (const [tool, t] of Object.entries(tools)) {
    const status = await t.status?.()
    for (const root of t.roots()) {
      for await (const path of logs(root)) {
        let s
        try { s = await stat(path) } catch { continue }
        const known = status?.get(basename(path, '.jsonl'))
        if (!known && now - s.mtimeMs > QUIET) { cache.delete(path); continue }
        const key = s.size + ':' + s.mtimeMs
        let hit = cache.get(path)
        if (hit?.key !== key) {
          try { hit = { key, ...t.read(await tail(path, s.size), path, s.size > TAIL) } } catch { continue }
          cache.set(path, hit)
        }
        if (!(known ?? hit.working)) continue
        const recent = hit.uses.filter(([at]) => now - at < PACE).reduce((a, [, n]) => a + n, 0)
        agents.push({ tool, helper: hit.helper, pace: Math.round(recent / (PACE / 60_000)) })
      }
    }
  }
  return agents.sort((a, b) => a.tool.localeCompare(b.tool) || a.helper - b.helper || b.pace - a.pace)
}
