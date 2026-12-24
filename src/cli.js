#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { collect, config, sync } from './collector.js'
import { sum, writeJson } from './ledger.js'
import { workingAgents } from './live.js'
import { clean } from './payload.js'
import { install, uninstall } from './service.js'

const relay = join(dirname(fileURLToPath(import.meta.url)), '../relay')
const n = x => x.toLocaleString('en-US')

function wrangler(args, input) {
  const r = spawnSync('npx', ['--yes', 'wrangler@4', ...args], {
    cwd: relay, input, encoding: 'utf8', stdio: [input ? 'pipe' : 'inherit', 'pipe', 'inherit'],
  })
  if (r.status !== 0) throw new Error(`wrangler ${args[0]} failed.\n${r.stdout ?? ''}`)
  return r.stdout
}

const commands = {
  async status() {
    const { ledger } = await sync()
    const totals = {}
    for (const day of Object.values(ledger)) for (const [tool, c] of Object.entries(day)) totals[tool] = (totals[tool] ?? 0) + sum(c)
    const agents = await workingAgents()
    console.log(`${agents.length} working now${agents.length ? ': ' + agents.map(a => a.tool + (a.helper ? ' (helper)' : '')).join(', ') : ''}`)
    for (const [tool, t] of Object.entries(totals).sort((a, b) => b[1] - a[1])) console.log(`${tool.padEnd(12)} ${n(t).padStart(18)}`)
    console.log(`${'total'.padEnd(12)} ${n(Object.values(totals).reduce((a, b) => a + b, 0)).padStart(18)}  since ${Object.keys(ledger).sort()[0] ?? 'today'}`)
  },

  async show() {
    const { ledger } = await sync()
    console.log(JSON.stringify(clean({
      machine: (await config()).machine, today: new Date().toLocaleDateString('en-CA'), agents: await workingAgents(), days: ledger,
    }), null, 2))
  },

  async init() {
    const c = await config()
    const given = process.argv[3]
    if (given) { // joining a relay that another computer set up
      c.url = new URL(given).origin
      c.key = process.env.PILOTLIGHT_KEY
      if (!c.key) throw new Error('Set PILOTLIGHT_KEY to the key in ~/.pilotlight/config.json on your first computer.')
    } else {
      c.key ??= randomBytes(32).toString('hex')
      const out = wrangler(['deploy'])
      c.url = out.match(/https:\/\/[^\s]+\.workers\.dev/)?.[0] ?? c.url
      if (!c.url) throw new Error(`Couldn't find the relay's address in:\n${out}`)
      wrangler(['secret', 'put', 'INGEST_KEY'], c.key)
    }
    await writeJson('config.json', c)
    install()
    console.log(`\nLit. Paste this where you want it:\n\n  <script type="module" src="${c.url}/pilotlight.js"></script>\n  <pilot-light></pilot-light>\n`)
  },

  run: () => collect(m => console.log(new Date().toISOString(), m)),
  stop: () => { uninstall(); console.log('Stopped. Your ledger is still in ~/.pilotlight.') },
}

const name = process.argv[2] ?? 'status'
if (!Object.hasOwn(commands, name)) {
  console.log(`pilotlight          what's running and what you've used
pilotlight init     put up your relay and start the collector
pilotlight show     print exactly what gets sent
pilotlight stop     stop the collector`)
  process.exit(name === 'help' || name === '--help' ? 0 : 1)
}
try { await commands[name]() } catch (e) { console.error(e.message); process.exit(1) }
