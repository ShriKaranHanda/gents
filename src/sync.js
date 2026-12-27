// Keeps the relay right on its own. Every few minutes the schedule runs this once: it reads the logs,
// sends what the relay is missing, and exits. Most runs find nothing new and send nothing.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { connected } from './connect.js'
import { countTokens } from './counts.js'
import { sum } from '../relay/src/days.js'

const DAY = 86_400_000
const day = t => new Date(t).toLocaleDateString('en-CA') // the same days ccusage uses: this computer's
const file = home => join(home, 'sync.json')

/** When it last worked, what it sent then, and what went wrong if the latest try didn't work. */
export const lastSync = home => { try { return JSON.parse(readFileSync(file(home), 'utf8')) } catch { return {} } }
export function saveSync(home, state) {
  writeFileSync(file(home) + '.new', JSON.stringify(state), { mode: 0o600 })
  renameSync(file(home) + '.new', file(home))
}

/** The counts the relay may be missing. Tools that report live add to today themselves, and a reply can be in
 *  the log before its report arrives. Sending today for them too would count it twice, so their days wait until they're over. */
export function news(days, { live = [], sent = {}, now = Date.now() } = {}) {
  const open = day(now - 15 * 60_000), out = {}
  for (const [d, tools] of Object.entries(days)) for (const [tool, n] of Object.entries(tools)) {
    if (live.includes(tool) && d >= open) continue
    if (sent[d]?.[tool] === sum(n)) continue
    ;(out[d] ??= {})[tool] = n
  }
  return out
}

/** One round. `send` takes the days and throws if the relay didn't. Returns the days it sent. */
export async function sync({ home, url, send, count = countTokens, now = Date.now() }) {
  const before = lastSync(home)
  try {
    const since = day((before.at ?? now) - DAY)
    const what = { live: connected(url), sent: before.sent, now }
    // Count every day, as setup does, because a day read on its own can come out bigger: a forked Codex
    // conversation repeats its parent's replies. Without prices it needs no network, so look first and
    // only fetch prices for something new.
    const recent = days => Object.fromEntries(Object.entries(days).filter(([d]) => d >= since))
    let days = news(recent(await count({ offline: true })), what)
    if (Object.keys(days).length) {
      days = news(recent(await count()), what)
      await send(days)
    }
    const sent = Object.fromEntries(Object.entries(before.sent ?? {}).filter(([d]) => d >= since))
    for (const [d, tools] of Object.entries(days)) for (const [tool, n] of Object.entries(tools)) (sent[d] ??= {})[tool] = sum(n)
    saveSync(home, { at: now, sent })
    return days
  } catch (e) {
    if (existsSync(home)) saveSync(home, { ...before, failed: { at: now, why: e.message } })
    throw e
  }
}
