// The permanent record. Tools delete their old logs (Claude Code does so after 30 days
// by default), so a day's count here can grow but never shrink.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const home = () => process.env.PILOTLIGHT_HOME || join(homedir(), '.pilotlight')
export const sum = n => n.reduce((a, b) => a + b, 0)

/** Fold `fresh` into `ledger`. Returns only the days that changed. */
export function merge(ledger, fresh) {
  const changed = {}
  for (const [day, tools] of Object.entries(fresh)) {
    for (const [tool, n] of Object.entries(tools)) {
      const old = ledger[day]?.[tool]
      if (old && sum(old) >= sum(n)) continue
      ;(ledger[day] ??= {})[tool] = n
      changed[day] = ledger[day]
    }
  }
  return changed
}

export async function readJson(name, fallback) {
  let text
  try { text = await readFile(join(home(), name), 'utf8') } catch (e) {
    if (e.code === 'ENOENT') return fallback
    throw e
  }
  return JSON.parse(text) // a damaged ledger must stop us, never be replaced by an empty one
}

export async function writeJson(name, value) {
  await mkdir(home(), { recursive: true, mode: 0o700 })
  const file = join(home(), name)
  await writeFile(file + '.tmp', JSON.stringify(value), { mode: 0o600 })
  await rename(file + '.tmp', file)
}
