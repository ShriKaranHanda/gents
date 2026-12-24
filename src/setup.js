#!/usr/bin/env node
// One command. Safe to run again: it updates the relay and sends any history it's missing.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { claudeEnv, connect, disconnect } from './connect.js'
import { countTokens } from './counts.js'

const relay = join(dirname(fileURLToPath(import.meta.url)), '../relay')
const home = process.env.PILOTLIGHT_HOME || join(homedir(), '.pilotlight')
const file = join(home, 'config.json')
const [command, given] = process.argv.slice(2)

function wrangler(args, input) {
  const r = spawnSync('npx', ['--yes', 'wrangler@4', ...args], { cwd: relay, input, encoding: 'utf8', stdio: [input ? 'pipe' : 'inherit', 'pipe', 'inherit'] })
  if (r.status !== 0) throw new Error(`Cloudflare said no to "wrangler ${args[0]}".\n${r.stdout ?? ''}\nIf it's about signing in, run "npx wrangler login" and try again.`)
  return r.stdout
}

async function main() {
  if (command === 'undo') {
    disconnect()
    console.log('Claude Code and Codex no longer report. Your page keeps the numbers it has. To remove those too, delete the "pilotlight" Worker in Cloudflare.')
    return
  }
  if (command && command !== 'join') throw new Error('Use no arguments to set up, "join <address>" on another computer, or "undo".')

  const c = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  c.source ??= 'computer-' + randomBytes(4).toString('hex')
  if (command === 'join') {
    c.url = new URL(given).origin
    c.key = process.env.PILOTLIGHT_KEY ?? c.key
    if (!c.key) throw new Error(`Set PILOTLIGHT_KEY to the key in ${file} on your first computer.`)
  } else {
    c.key ??= randomBytes(32).toString('hex')
    console.log('1/3  Putting your relay on Cloudflare')
    const out = wrangler(['deploy'])
    c.url = out.match(/https:\/\/\S+\.workers\.dev/)?.[0] ?? c.url
    if (!c.url) throw new Error(`Couldn't find the relay's address in:\n${out}`)
    wrangler(['secret', 'put', 'KEY'], c.key)
  }
  mkdirSync(home, { recursive: true, mode: 0o700 })
  writeFileSync(file, JSON.stringify(c), { mode: 0o600 })

  console.log('2/3  Sending your token history')
  const days = await countTokens()
  const send = () => fetch(`${c.url}/from/${c.source}/history`, {
    method: 'POST',
    headers: { authorization: `Bearer ${c.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ days, zone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
  }).catch(e => ({ status: e.message }))
  let res
  for (let i = 0; i < 10 && !(res = await send()).ok; i++) await new Promise(r => setTimeout(r, 3000)) // a new address takes a moment
  if (!res.ok) throw new Error(`The relay is up at ${c.url}, but it answered ${res.status}. Run this again in a minute.`)

  console.log('3/3  Connecting your tools')
  const done = connect(c.url, c.key, c.source)
  for (const [tool, ok] of Object.entries(done)) {
    console.log(ok ? `     ${tool}: done. Sessions you start from now on will show.` : `     ${tool}: skipped, because it already sends telemetry somewhere else.`)
  }

  console.log(`
Paste this into your page:

  <script type="module" src="${c.url}/pilotlight.js"></script>
  <pilot-light></pilot-light>

To count Claude's cloud sessions too, open the cloud environment's settings at claude.ai/code,
allow the domain ${new URL(c.url).host}, and add these variables:

${Object.entries(claudeEnv(c.url, c.key, 'cloud')).map(([k, v]) => `  ${k}=${v}`).join('\n')}
`)
}

main().catch(e => { console.error(e.message); process.exit(1) })
