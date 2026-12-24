// Tells Claude Code and Codex to report to your relay, using their own settings files.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const claudeFile = () => join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'settings.json')
const codexFile = () => join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'config.toml')
export const files = { get claude() { return claudeFile() }, get codex() { return codexFile() } }
const OPEN = '# nosecount: report token counts to your own relay', CLOSE = '# /nosecount'
const BLOCK = new RegExp(`\\n*${OPEN}[\\s\\S]*?${CLOSE}\\n?`)

export const claudeEnv = (url, key, source) => ({
  CLAUDE_CODE_ENABLE_TELEMETRY: '1',
  OTEL_LOGS_EXPORTER: 'otlp',
  OTEL_EXPORTER_OTLP_LOGS_PROTOCOL: 'http/json',
  OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: `${url}/from/${source}/v1/logs`,
  OTEL_EXPORTER_OTLP_LOGS_HEADERS: `Authorization=Bearer ${key}`,
})

const text = file => (existsSync(file) ? readFileSync(file, 'utf8') : '')
function save(file, content) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file + '.nosecount', content, { mode: 0o600 })
  renameSync(file + '.nosecount', file)
}

/** Returns what was connected. Never touches telemetry you already send elsewhere. */
export function connect(url, key, source) {
  const done = {}
  if (existsSync(dirname(claudeFile()))) {
    const settings = JSON.parse(text(claudeFile()) || '{}')
    const env = settings.env ?? {}, ours = claudeEnv(url, key, source)
    const other = env.OTEL_EXPORTER_OTLP_ENDPOINT || (env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT && !env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT.includes('/from/'))
    if (!other) save(claudeFile(), JSON.stringify({ ...settings, env: { ...env, ...ours } }, null, 2) + '\n')
    done.claude = !other
  }
  if (existsSync(dirname(codexFile()))) {
    const rest = text(codexFile()).replace(BLOCK, '\n')
    const other = /^\s*(\[otel[\].]|otel\s*[.=])/m.test(rest)
    if (!other) {
      save(codexFile(), `${rest.trimEnd()}\n\n${OPEN}
[otel]
log_user_prompt = false
log_sse_deltas = false
exporter = { otlp-http = { endpoint = "${url}/from/${source}/v1/logs", protocol = "json", headers = { Authorization = "Bearer ${key}" } } }
${CLOSE}\n`.trimStart())
    }
    done.codex = !other
  }
  return done
}

export function disconnect() {
  if (existsSync(claudeFile())) {
    const settings = JSON.parse(text(claudeFile()) || '{}')
    if (settings.env?.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT?.includes('/from/')) {
      for (const k of Object.keys(claudeEnv('', '', ''))) delete settings.env[k]
      if (!Object.keys(settings.env).length) delete settings.env
      save(claudeFile(), JSON.stringify(settings, null, 2) + '\n')
    }
  }
  const codex = text(codexFile())
  if (BLOCK.test(codex)) save(codexFile(), codex.replace(BLOCK, '\n').trimEnd() + '\n')
}
