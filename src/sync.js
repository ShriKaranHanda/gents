// Keeps the relay right on its own. Every 5 minutes the schedule runs this once: it reads the logs if
// there can be something to find, sends what the relay is missing, and exits.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { connected } from './connect.js'
import { countTokens } from './counts.js'
import { sum } from '../relay/src/days.js'

const HOUR = 3_600_000, DAY = 24 * HOUR
const day = t => new Date(t).toLocaleDateString('en-CA') // the same days ccusage uses: this computer's
// A day is over for tools that report live once its last replies have had time to arrive.
const openDay = now => day(now - 15 * 60_000)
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
  const open = openDay(now), out = {}
  for (const [d, tools] of Object.entries(days)) for (const [tool, n] of Object.entries(tools)) {
    if (live.includes(tool) && d >= open) continue
    if (sent[d]?.[tool] === sum(n)) continue
    ;(out[d] ??= {})[tool] = n
  }
  return out
}

/** One round. `send` takes the days and throws if the relay didn't. Returns the days it sent, or null if it was too soon to look. */
export async function sync({ home, url, send, count = countTokens, now = Date.now() }) {
  const before = lastSync(home), open = openDay(now)
  // Reading months of logs takes real work. When every tool in use reports live, there's nothing to send
  // until the day is over, so look about once an hour, in case another tool has turned up.
  if (before.others === false && before.open === open && !before.failed && now - before.at < HOUR - 5 * 60_000) return null
  try {
    const since = day((before.at ?? now) - DAY)
    const live = connected(url), what = { live, sent: before.sent, now }
    // Count every day, as setup does, because a day read on its own can come out bigger: a forked Codex
    // conversation repeats its parent's replies. Without prices it needs no network, so look first and
    // only fetch prices for something new.
    const recent = days => Object.fromEntries(Object.entries(days).filter(([d]) => d >= since))
    const counted = recent(await count({ offline: true }))
    const others = Object.values(counted).some(tools => Object.keys(tools).some(t => !live.includes(t)))
    let days = news(counted, what)
    if (Object.keys(days).length) {
      days = news(recent(await count()), what)
      await send(days)
    }
    const sent = Object.fromEntries(Object.entries(before.sent ?? {}).filter(([d]) => d >= since))
    for (const [d, tools] of Object.entries(days)) for (const [tool, n] of Object.entries(tools)) (sent[d] ??= {})[tool] = sum(n)
    saveSync(home, { at: now, open, others, sent })
    return days
  } catch (e) {
    if (existsSync(home)) saveSync(home, { ...before, failed: { at: now, why: e.message } })
    throw e
  }
}
