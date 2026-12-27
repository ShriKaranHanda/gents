#!/usr/bin/env node
// One command. Safe to run again: it updates the relay, sends any history it's missing and says what works.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { findings } from './check.js'
import { claudeEnv, connect, connected, connections, disconnect, files } from './connect.js'
import { cloudKey } from '../relay/src/key.js'
import { codexPrices, countTokens, unpriced } from './counts.js'
import { schedule, scheduled, unschedule } from './schedule.js'
import { lastSync, news, saveSync, sync } from './sync.js'

// The exact version in package-lock.json, not whatever is newest today.
const bin = join(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin/wrangler.js')
const relay = join(dirname(fileURLToPath(import.meta.url)), '../relay')
const home = process.env.GENTS_HOME || join(homedir(), '.gents')
const file = join(home, 'config.json')
const [command, given, day] = process.argv.slice(2)

// A person at a terminal gets asked. An agent gets the same steps as text, and does the asking itself.
const person = process.stdin.isTTY && process.stdout.isTTY
async function ask(question) {
  const lines = createInterface({ input: process.stdin, output: process.stdout })
  try { return (await lines.question(question)).trim() } finally { lines.close() }
}
const yes = answer => /^y/i.test(answer)

function wrangler(args, { input, account } = {}) {
  const env = { ...process.env, WRANGLER_HIDE_BANNER: 'true', ...(account && { CLOUDFLARE_ACCOUNT_ID: account }) }
  const r = spawnSync(process.execPath, [bin, ...args], { cwd: relay, env, input, encoding: 'utf8', stdio: [input ? 'pipe' : 'inherit', 'pipe', 'inherit'] })
  if (r.status !== 0) throw new Error(`Cloudflare said no to "wrangler ${args[0]}".\n${r.stdout ?? ''}\nIf there's a link above, open it, do what it asks, and run "npm run setup" again.`)
  return r.stdout
}

/** Signs in to Cloudflare if needed, and returns which account to use when there are several. */
async function signIn(before) {
  const who = () => {
    const r = spawnSync(process.execPath, [bin, 'whoami', '--json'], { cwd: relay, env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' }, encoding: 'utf8' })
    try { return JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))) } catch { return {} }
  }
  let me = who()
  if (me.loggedIn === false) {
    console.log('     Opening Cloudflare in your browser. Sign in, or make a free account, and choose Allow.')
    const r = spawnSync(process.execPath, [bin, 'login'], { cwd: relay, stdio: 'inherit' })
    if (r.status !== 0) throw new Error('The Cloudflare sign-in didn\'t finish. Run "npm run setup" to try again.')
    me = who()
  }
  const accounts = me.accounts ?? [], chosen = process.env.CLOUDFLARE_ACCOUNT_ID || before
  if (chosen || accounts.length < 2) return chosen
  const list = accounts.map((a, i) => `  ${i + 1}. ${a.name}  ${a.id}`).join('\n')
  if (!person) throw new Error(`You have more than one Cloudflare account:\n${list}\nPick one and run: CLOUDFLARE_ACCOUNT_ID=<its id> npm run setup`)
  const picked = accounts[await ask(`You have more than one Cloudflare account:\n${list}\nWhich number? `) - 1]
  if (!picked) throw new Error('That isn\'t one of them. Run "npm run setup" to try again.')
  return picked.id
}

const plan = () => `Setup will:
  1. Put a small server, your relay, on your own Cloudflare account. The free plan is enough for most people.
  2. Read the AI logs on this computer and send it dates, tool names, token counts and what
     they'd cost at API prices. Your conversations and code in those logs stay here.
  3. Connect Claude Code and Codex, so they report their own usage as they work. That's free and
     uses no tokens. Codex's reports include the commands it runs and the edits it makes, which your
     relay drops. This changes ${files.claude} and ${files.codex}.
  4. Check the logs again regularly, every 5 minutes at most, to add anything missed and your
     other AI tools.
  5. Save the relay's address and key in ${file}.
Anyone who visits your page will see your daily totals and how many agents are working now,
which also shows roughly when you're at work.
"npm run setup -- undo" turns 3 and 4 off again.`

async function cloudSteps(c) {
  const lines = await cloudLines(c)
  const copied = process.platform === 'darwin' && spawnSync('pbcopy', { input: lines }).status === 0
  return `To count Claude's cloud sessions, open claude.ai/code, open the environment menu under the
message box, and click the settings icon beside your environment. Then:

  1. Network access: if it's Full, leave it. Otherwise choose Limited and add this to Allowed domains:
     ${new URL(c.url).host}
  2. Environment variables: ${copied ? 'paste. The lines are on your clipboard.' : `add these lines:\n\n${lines}\n`}
  3. Save changes.
  4. In each Claude project you use, open the project's settings, then Environment, and pick this
     environment. A project doesn't use it until you do, and that goes for new projects too.

Sessions you start after that will show. The lines hold a key that can only add to your cloud
numbers. It can't read, change or remove anything. Anyone who can use the environment can see it.`
}

const cloudLines = async c => Object.entries(claudeEnv(c.url, await cloudKey(c.key), 'cloud')).map(([k, v]) => `${k}=${v}`).join('\n')

async function main() {
  if (command === 'undo') {
    disconnect()
    unschedule()
    console.log('Claude Code and Codex no longer report, and nothing checks the logs any more. Your page keeps the numbers it has. To remove those too, delete the "gents" Worker in Cloudflare.')
    return
  }
  const c = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  const relayed = async (path, options = {}) => {
    if (!c.url) throw new Error('Not set up yet. Run "npm run setup" first.')
    const res = await fetch(c.url + path, { ...options, headers: { authorization: `Bearer ${c.key}`, 'content-type': 'application/json' } })
    if (!res.ok) throw new Error(`The relay answered ${res.status}.`)
    return res.json()
  }
  const n = x => x.toLocaleString('en-US')
  if (command === 'sources') {
    for (const [name, s] of Object.entries(await relayed('/sources'))) {
      console.log(`${name}${name === c.source ? ' (this computer)' : ''}: ${n(s.tokens)} tokens. Biggest day ${s.biggest.day}, ${n(s.biggest.tokens)} on ${s.biggest.tool}.`)
    }
    return
  }
  if (command === 'forget') {
    if (!given) throw new Error('Say which source: "forget <source> [YYYY-MM-DD]". "sources" lists them.')
    const gone = await relayed(`/from/${given}${day ? `?day=${day}` : ''}`, { method: 'DELETE' })
    for (const g of gone) console.log(`${g.day}  ${g.tool}  ${n(g.tokens)}`)
    console.log(`Removed ${gone.length} ${gone.length === 1 ? 'count' : 'counts'}. Run "npm run setup" to send this computer's own history again.`)
    return
  }
  if (command === 'delay') {
    if (!/^\d+$/.test(given ?? '')) throw new Error('Say how many minutes: "delay 60". "delay 0" is live.')
    await relayed('/delay', { method: 'POST', body: JSON.stringify({ minutes: +given }) })
    console.log(+given ? `Your page now shows how things were ${given} minutes ago.` : 'Your page is live again.')
    return
  }
  const send = days => relayed(`/from/${c.source}/history`, { method: 'POST', body: JSON.stringify({ days, zone: Intl.DateTimeFormat().resolvedOptions().timeZone }) })
  if (command === 'sync') {
    if (!c.url) throw new Error('Not set up yet. Run "npm run setup" first.')
    const days = await sync({ home, url: c.url, send }), sent = Object.keys(days ?? {})
    console.log(!days ? 'Nothing to look for yet. Only tools that report live are in use, and today isn\'t over.' : sent.length ? `Sent what was missing for ${sent.join(', ')}.` : 'Nothing was missing.')
    return
  }
  const check = async () => {
    const res = await fetch(c.url + '/heard', { headers: { authorization: `Bearer ${c.key}` } }).catch(e => ({ status: e.cause?.code ?? e.message }))
    const relay = { status: res.status, ...(res.ok && await res.json()) }
    for (const [mark, text] of findings({ url: c.url, source: c.source, relay, tools: connections(c.url), scheduled: scheduled(), last: lastSync(home) })) console.log(`  ${mark} ${text}`)
    return relay
  }
  if (command === 'check') {
    if (!c.url) throw new Error('Not set up yet. Run "npm run setup" first.')
    await check()
    return
  }
  if (command === 'cloud') {
    if (!c.url) throw new Error('Not set up yet. Run "npm run setup" first.')
    console.log(await cloudSteps(c))
    return
  }
  if (command === 'plan') return console.log(plan())
  if (command && command !== 'join' && command !== 'new-key') throw new Error('Use no arguments to set up, or one of: plan, check, cloud, join <address>, sync, sources, forget <source> [day], new-key, delay <minutes>, undo.')

  const before = !!c.url
  let behind = false
  if (!before && person) {
    console.log(plan() + '\n')
    if (/^n/i.test(await ask('Go ahead? [Y/n] '))) return
    behind = yes(await ask('Show everything an hour late, so nobody sees when you\'re at work? [y/N] '))
  }

  c.source ??= 'computer-' + randomBytes(4).toString('hex')
  if (command === 'join') {
    c.url = new URL(given).origin
    c.key = process.env.GENTS_KEY ?? c.key
    if (!c.key) throw new Error(`Set GENTS_KEY to the key in ${file} on your first computer.`)
  } else {
    if (!c.key || command === 'new-key') c.key = randomBytes(32).toString('hex')
    console.log('1/4  Putting your relay on Cloudflare')
    c.account = await signIn(c.account)
    const out = wrangler(['deploy'], { account: c.account })
    c.url = out.match(/https:\/\/\S+\.workers\.dev/)?.[0] ?? c.url
    if (!c.url) throw new Error(`Couldn't find the relay's address in:\n${out}`)
    wrangler(['secret', 'put', 'KEY'], { input: c.key, account: c.account })
  }
  mkdirSync(home, { recursive: true, mode: 0o700 })
  writeFileSync(file, JSON.stringify(c), { mode: 0o600 })

  console.log('2/4  Sending your token history')
  // Tools that already report live have added today themselves. See news() for why it isn't sent again.
  const all = await countTokens(), live = connected(c.url), days = news(all, { live })
  // After a deploy, the address or the new version can take a few seconds to answer.
  const post = async (path, body) => {
    let res
    for (let i = 0; i < 10 && !res?.ok; i++) {
      if (i) await new Promise(r => setTimeout(r, 3000))
      res = await fetch(c.url + path, { method: 'POST', headers: { authorization: `Bearer ${c.key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(e => ({ status: e.message }))
    }
    return res
  }
  // Prices first: only the new version takes them, so once they're in, the history meets it too.
  const priced = await codexPrices().then(prices => post('/prices', { prices }), e => ({ status: e.message }))
  if (!priced.ok) console.log(`     Couldn't update the prices for live Codex tokens (${priced.status}). Run this again later.`)
  if (behind && !(await post('/delay', { minutes: 60 })).ok) throw new Error('Couldn\'t set the hour\'s delay, so nothing was sent. Run "npm run setup" again, then "npm run setup -- delay 60".')
  const res = await post(`/from/${c.source}/history`, { days, zone: Intl.DateTimeFormat().resolvedOptions().timeZone })
  if (!res.ok) throw new Error(`The relay is up at ${c.url}, but it answered ${res.status}. Run this again in a minute.`)

  if (unpriced.size) console.log(`     No price known yet for ${[...unpriced].join(', ')}. Run this again in a few days to add it.`)
  const others = [...new Set(Object.values(all).flatMap(Object.keys))].filter(t => t !== 'claude' && t !== 'codex')
  if (others.length) console.log(`     Also found: ${others.join(', ')}. Their tokens count too, up to 5 minutes late.`)

  console.log('3/4  Connecting Claude Code and Codex')
  connect(c.url, c.key, c.source)
  saveSync(home, { at: Date.now() })

  console.log('4/4  Adding missed tokens on its own from now on')
  if (!await schedule()) console.log('     This computer has no scheduler gents can use, so run "npm run setup" again now and then.')

  console.log('\nHow it stands:')
  const { heard } = await check()
  console.log(`
${before ? 'If you haven\'t already:' : 'What\'s left for you:'}

  1. ${command === 'new-key' ? 'The old key no longer works, so redo the cloud steps if you use them.\n     ' : ''}Quit Claude, ChatGPT and Codex fully and open them again. They only start
     reporting then, and only for what you start afterwards.
  2. Add these two lines to your page:

       <script type="module" src="${c.url}/gents.js"></script>
       <a-gents src="${c.url}"></a-gents>
`)
  if (heard?.['cloud/claude'] && command !== 'new-key') { /* that's done already */ }
  else if (!person) console.log('  3. If you use Claude\'s cloud sessions or projects, run "npm run setup -- cloud".\n')
  else if (yes(await ask('Do you use Claude\'s cloud sessions or projects, at claude.ai/code? [y/N] '))) console.log('\n' + await cloudSteps(c) + '\n')
  console.log('To see whether everything works, at any time: npm run setup -- check')
}

main().catch(e => { console.error(e.message); process.exit(1) })
