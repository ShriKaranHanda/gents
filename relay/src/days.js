// Per source (a computer, or the cloud), day and tool: four token counts, then what they'd cost at API
// prices in millionths of a dollar. The cost is left off when nobody could say.
export const sum = n => n[0] + n[1] + n[2] + n[3]
const TOOL = /^[a-z][a-z0-9-]{0,23}$/
const TOO_MANY = 1e12 // nobody uses a trillion tokens in a day
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** Keep only dates, tool names and whole numbers from an uploaded history. */
export function clean(days) {
  const out = {}
  for (const [day, tools] of Object.entries(days ?? {}).slice(0, 5000)) {
    if (!DAY.test(day)) continue
    for (const [tool, n] of Object.entries(tools ?? {})) {
      if (!TOOL.test(tool) || !Array.isArray(n)) continue
      const fine = x => Number.isSafeInteger(x) && x >= 0 && x < TOO_MANY
      const row = (out[day] ??= {})[tool] = [0, 1, 2, 3].map(i => (fine(n[i]) ? n[i] : 0))
      if (fine(n[4])) row.push(n[4])
    }
  }
  return out
}

/** A history upload replaces a day only when it knows of more, so deleted logs lose nothing
 *  and anything already reported live isn't counted again. At the same size, its prices are newer. */
export function larger(now, upload) {
  const [best, other] = !now || sum(upload) >= sum(now) ? [upload, now] : [now, upload]
  const cost = best[4] ?? other?.[4]
  return cost == null ? best : [...best.slice(0, 4), cost]
}

/** What the public gets: tokens and dollars per tool per day. The finer split stays here. */
export function combine(rows) {
  const days = {}, micros = {}
  for (const { day, tool, n } of rows) {
    const row = JSON.parse(n), into = (days[day] ??= {}), cost = (micros[day] ??= {})
    into[tool] = (into[tool] ?? 0) + sum(row)
    if (row[4] != null) cost[tool] = (cost[tool] ?? 0) + row[4]
  }
  const dollars = tools => Object.fromEntries(Object.entries(tools).map(([t, m]) => [t, Math.round(m / 1e4) / 100]))
  return { days, cost: Object.fromEntries(Object.entries(micros).map(([d, tools]) => [d, dollars(tools)])) }
}

export const add = (now, use) => (now ? [0, 1, 2, 3, 4].map(i => (now[i] ?? 0) + (use[i] ?? 0)) : use)
