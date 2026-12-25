#!/usr/bin/env node
// One command. Safe to run again: it updates the relay and sends any history it's missing.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { claudeEnv, connect, disconnect, files } from './connect.js'
import { cloudKey } from '../relay/src/key.js'
import { codexPrices, countTokens, unpriced } from './counts.js'

// The exact version in package-lock.json, not whatever is newest today.
const bin = join(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin/wrangler.js')
const relay = join(dirname(fileURLToPath(import.meta.url)), '../relay')
const home = process.env.GENTS_HOME || join(homedir(), '.gents')
const file = join(home, 'config.json')
const [command, given, day] = process.argv.slice(2)

function wrangler(args, input) {
  const r = spawnSync(process.execPath, [bin, ...args], { cwd: relay, input, encoding: 'utf8', stdio: [input ? 'pipe' : 'inherit', 'pipe', 'inherit'] })
  if (r.status !== 0) throw new Error(`Cloudflare said no to "wrangler ${args[0]}".\n${r.stdout ?? ''}\nIf it's about signing in, run "npx wrangler login" and try again.`)
  return r.stdout
}

const cloudLines = async c => Object.entries(claudeEnv(c.url, await cloudKey(c.key), 'cloud')).map(([k, v]) => `${k}=${v}`).join('\n')

async function main() {
  if (command === 'undo') {
    disconnect()
    console.log('Claude Code and Codex no longer report. Your page keeps the numbers it has. To remove those too, delete the "gents" Worker in Cloudflare.')
    return
  }
  const c = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  const ask = async (path, options = {}) => {
    if (!c.url) throw new Error('Not set up yet. Run "npm run setup" first.')
    const res = await fetch(c.url + path, { ...options, headers: { authorization: `Bearer ${c.key}`, 'content-type': 'application/json' } })
    if (!res.ok) throw new Error(`The relay answered ${res.status}.`)
    return res.json()
  }
  const n = x => x.toLocaleString('en-US')
  if (command === 'sources') {
    for (const [name, s] of Object.entries(await ask('/sources'))) {
      console.log(`${name}${name === c.source ? ' (this computer)' : ''}: ${n(s.tokens)} tokens. Biggest day ${s.biggest.day}, ${n(s.biggest.tokens)} on ${s.biggest.tool}.`)
    }
    return
  }
  if (command === 'forget') {
    if (!given) throw new Error('Say which source: "forget <source> [YYYY-MM-DD]". "sources" lists them.')
    const gone = await ask(`/from/${given}${day ? `?day=${day}` : ''}`, { method: 'DELETE' })
    for (const g of gone) console.log(`${g.day}  ${g.tool}  ${n(g.tokens)}`)
    console.log(`Removed ${gone.length} ${gone.length === 1 ? 'count' : 'counts'}. Run "npm run setup" to send this computer's own history again.`)
    return
  }
  if (command === 'delay') {
    if (!/^\d+$/.test(given ?? '')) throw new Error('Say how many minutes: "delay 60". "delay 0" is live.')
    await ask('/delay', { method: 'POST', body: JSON.stringify({ minutes: +given }) })
    console.log(+given ? `Your page now shows how things were ${given} minutes ago.` : 'Your page is live again.')
    return
  }
  if (command === 'cloud') {
    if (!c.url) throw new Error('Not set up yet. Run "npm run setup" first.')
    const lines = await cloudLines(c)
    const copied = process.platform === 'darwin' && spawnSync('pbcopy', { input: lines }).status === 0
    console.log(`In your cloud environment's settings at claude.ai/code:

  1. Under network access, allow the domain ${new URL(c.url).host}
  2. Under environment variables, ${copied ? 'paste. The lines are on your clipboard.' : `add these lines:\n\n${lines}`}

Cloud sessions you start after that will show. These lines hold a key that can only add
to your cloud numbers. It can't read, change or remove anything.`)
    return
  }
  if (command === 'plan') {
    console.log(`Setup will:
  1. Put a Worker called "gents" on your Cloudflare account, with a small database.
  2. Read your AI tools' logs here with ccusage, and send it dates, tool names, token counts and
     what they'd cost at API prices. Nothing else.
  3. Add telemetry settings for your relay to ${files.claude} and ${files.codex}.
  4. Save the relay's address and key in ${file}.
It starts no background program. "npm run setup -- undo" reverses step 3.`)
    return
  }
  if (command && command !== 'join' && command !== 'new-key') throw new Error('Use no arguments to set up, or one of: plan, cloud, join <address>, sources, forget <source> [day], new-key, delay <minutes>, undo.')

  c.source ??= 'computer-' + randomBytes(4).toString('hex')
  if (command === 'join') {
    c.url = new URL(given).origin
    c.key = process.env.GENTS_KEY ?? c.key
    if (!c.key) throw new Error(`Set GENTS_KEY to the key in ${file} on your first computer.`)
  } else {
    if (!c.key || command === 'new-key') c.key = randomBytes(32).toString('hex')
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
  // After a deploy, the address or the new version can take a few seconds to answer.
  const send = async (path, body) => {
    let res
    for (let i = 0; i < 10 && !res?.ok; i++) {
      if (i) await new Promise(r => setTimeout(r, 3000))
      res = await fetch(c.url + path, { method: 'POST', headers: { authorization: `Bearer ${c.key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(e => ({ status: e.message }))
    }
    return res
  }
  // Prices first: only the new version takes them, so once they're in, the history meets it too.
  const priced = await codexPrices().then(prices => send('/prices', { prices }), e => ({ status: e.message }))
  if (!priced.ok) console.log(`     Couldn't update the prices for live Codex tokens (${priced.status}). Run this again later.`)
  const res = await send(`/from/${c.source}/history`, { days, zone: Intl.DateTimeFormat().resolvedOptions().timeZone })
  if (!res.ok) throw new Error(`The relay is up at ${c.url}, but it answered ${res.status}. Run this again in a minute.`)

  if (unpriced.size) console.log(`     No price known yet for ${[...unpriced].join(', ')}. Run this again in a few days to add it.`)

  console.log('3/3  Connecting your tools')
  const done = connect(c.url, c.key, c.source)
  for (const [tool, ok] of Object.entries(done)) {
    console.log(ok ? `     ${tool}: done. Sessions you start from now on will show.` : `     ${tool}: skipped, because it already sends telemetry somewhere else.`)
  }

  console.log(`
${command === 'new-key' ? 'The old key no longer works. Sessions that are already open need a restart to report again.\n\n' : ''}Copy widget/gents.js and widget/heat.js into your site, side by side, then add this to your page:

  <script type="module" src="gents.js"></script>
  <a-gents src="${c.url}"></a-gents>

To count Claude's cloud sessions too, run "npm run setup -- cloud".
`)
}

main().catch(e => { console.error(e.message); process.exit(1) })
