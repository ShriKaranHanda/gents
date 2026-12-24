import { randomBytes } from 'node:crypto'
import { countTokens } from './counts.js'
import { merge, readJson, writeJson } from './ledger.js'
import { workingAgents } from './live.js'
import { clean } from './payload.js'

const LOOK = 3_000 // how often to look for working agents
const BEAT = 30_000 // how often to say "still here" when nothing changed
const COUNT = 60_000 // how often to recount recent tokens while agents work
const FULL = 6 * 3600_000 // how often to recount and resend everything

const localDay = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA')
const wait = ms => new Promise(r => setTimeout(r, ms))

export async function config() {
  const c = await readJson('config.json', {})
  if (!c.machine) await writeJson('config.json', Object.assign(c, { machine: randomBytes(8).toString('hex') }))
  return c
}

/** Bring the ledger up to date. Returns it with the days that changed. */
export async function sync({ since } = {}) {
  const ledger = await readJson('ledger.json', {})
  const changed = merge(ledger, await countTokens({ since }))
  if (Object.keys(changed).length) await writeJson('ledger.json', ledger)
  return { ledger, changed }
}

export async function send({ url, key }, update) {
  const res = await fetch(new URL('/ingest', url), {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify(clean(update)),
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) throw new Error(`The relay answered ${res.status}: ${(await res.text()).slice(0, 200)}`)
}

/** Runs until stopped. Network trouble is retried; days not yet delivered stay queued. */
export async function collect(log = console.log) {
  const c = await config()
  if (!c.url || !c.key) throw new Error('No relay yet. Run `pilotlight init` first.')
  let queue = {}, lastFull = 0, lastCount = 0, lastSent = 0, lastShape = '', wasWorking = false, failures = 0

  for (;;) {
    try {
      const now = Date.now()
      const agents = await workingAgents(now)
      const working = agents.length > 0
      if (now - lastFull > FULL) {
        queue = (await sync()).ledger
        lastFull = lastCount = now
      } else if ((working && now - lastCount > COUNT) || (wasWorking && !working) || now - lastCount > 10 * COUNT) {
        Object.assign(queue, (await sync({ since: localDay(now - 86_400_000) })).changed)
        lastCount = now
      }
      wasWorking = working

      const shape = agents.map(a => a.tool + a.helper).join()
      if (shape !== lastShape || Object.keys(queue).length || now - lastSent > BEAT) {
        await send(c, { machine: c.machine, today: localDay(), agents, days: queue })
        queue = {}
        lastShape = shape
        lastSent = now
      }
      if (failures) log('Connected again.')
      failures = 0
    } catch (e) {
      if (!failures++) log(`Will keep trying: ${e.message}`)
    }
    await wait(failures ? Math.min(LOOK * 2 ** failures, 300_000) : LOOK)
  }
}
