// Tells Claude Code and Codex to report to your relay, using their own settings files.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const claudeFile = () => join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'settings.json')
const codexFile = () => join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'config.toml')
export const files = { get claude() { return claudeFile() }, get codex() { return codexFile() } }
const OPEN = '# gents: report token counts to your own relay', CLOSE = '# /gents'
const BLOCK = new RegExp(`\\n*${OPEN}[\\s\\S]*?${CLOSE}\\n?`)

export const claudeEnv = (url, key, source) => ({
  CLAUDE_CODE_ENABLE_TELEMETRY: '1',
  OTEL_LOGS_EXPORTER: 'otlp',
  OTEL_EXPORTER_OTLP_LOGS_PROTOCOL: 'http/json',
  OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: `${url}/from/${source}/v1/logs`,
  OTEL_EXPORTER_OTLP_LOGS_HEADERS: `Authorization=Bearer ${key}`,
})

const claudeSettings = () => {
  try { return JSON.parse(text(claudeFile()) || '{}') } catch { throw new Error(`${claudeFile()} isn't valid JSON, so gents left it alone. Fix it and try again.`) }
}
const text = file => (existsSync(file) ? readFileSync(file, 'utf8') : '')
function save(file, content) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file + '.gents', content, { mode: 0o600 })
  renameSync(file + '.gents', file)
}

const claudeElsewhere = env => !!(env.OTEL_EXPORTER_OTLP_ENDPOINT || (env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT && !env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT.includes('/from/')))
const codexElsewhere = config => /^\s*(\[otel[\].]|otel\s*[.=])/m.test(config)

/** What each tool on this computer does now: "on" reports to this relay, "elsewhere" to someone else, "off" to nobody. */
export function connections(url) {
  const out = {}
  if (existsSync(dirname(claudeFile()))) {
    const env = claudeSettings().env ?? {}
    out.claude = env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT?.startsWith(`${url}/from/`) ? 'on' : claudeElsewhere(env) ? 'elsewhere' : 'off'
  }
  if (existsSync(dirname(codexFile()))) {
    const [ours] = text(codexFile()).match(BLOCK) ?? []
    out.codex = ours?.includes(`"${url}/from/`) ? 'on' : codexElsewhere(text(codexFile()).replace(BLOCK, '\n')) ? 'elsewhere' : 'off'
  }
  return out
}
export const connected = url => Object.entries(connections(url)).filter(([, is]) => is === 'on').map(([tool]) => tool)

/** Returns what was connected. Never touches telemetry you already send elsewhere. */
export function connect(url, key, source) {
  const done = {}
  if (existsSync(dirname(claudeFile()))) {
    const settings = claudeSettings()
    const env = settings.env ?? {}, ours = claudeEnv(url, key, source)
    const other = claudeElsewhere(env)
    if (!other) save(claudeFile(), JSON.stringify({ ...settings, env: { ...env, ...ours } }, null, 2) + '\n')
    done.claude = !other
  }
  if (existsSync(dirname(codexFile()))) {
    const rest = text(codexFile()).replace(BLOCK, '\n')
    const other = codexElsewhere(rest)
    if (!other) {
      save(codexFile(), `${rest.trimEnd()}\n\n${OPEN}
[otel]
log_user_prompt = false
log_sse_deltas = false
tool_result = { max_bytes = 0 }
exporter = { otlp-http = { endpoint = "${url}/from/${source}/v1/logs", protocol = "json", headers = { Authorization = "Bearer ${key}" } } }
${CLOSE}\n`.trimStart())
    }
    done.codex = !other
  }
  return done
}

export function disconnect() {
  if (existsSync(claudeFile())) {
    const settings = claudeSettings()
    if (settings.env?.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT?.includes('/from/')) {
      for (const k of Object.keys(claudeEnv('', '', ''))) delete settings.env[k]
      if (!Object.keys(settings.env).length) delete settings.env
      save(claudeFile(), JSON.stringify(settings, null, 2) + '\n')
    }
  }
  const codex = text(codexFile())
  if (BLOCK.test(codex)) save(codexFile(), codex.replace(BLOCK, '\n').trimEnd() + '\n')
}
