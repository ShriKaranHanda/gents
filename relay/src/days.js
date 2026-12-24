// Token counts per source (a computer, or the cloud), day and tool.
export const sum = n => n.reduce((a, b) => a + b, 0)
const plus = (a, b) => a.map((x, i) => x + b[i])
const TOOL = /^[a-z][a-z0-9-]{0,23}$/
const TOO_MANY = 1e12 // nobody uses a trillion tokens in a day
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** Keep only dates, tool names and whole numbers from an uploaded history. */
export function clean(days) {
  const out = {}
  for (const [day, tools] of Object.entries(days ?? {}).slice(0, 5000)) {
    if (!DAY.test(day)) continue
    for (const [tool, n] of Object.entries(tools ?? {})) {
      if (TOOL.test(tool) && Array.isArray(n)) (out[day] ??= {})[tool] = [0, 1, 2, 3].map(i => (Number.isSafeInteger(n[i]) && n[i] > 0 && n[i] < TOO_MANY ? n[i] : 0))
    }
  }
  return out
}

/** A history upload replaces a day only when it knows of more, so deleted logs lose nothing
 *  and anything already reported live isn't counted again. */
export const larger = (now, upload) => (!now || sum(upload) > sum(now) ? upload : now)

/** What the public gets: one total per tool per day, and how much of everything was new.
 *  The split of a day into input, output and cache stays here. */
export function combine(rows) {
  const days = {}
  let fresh = 0
  for (const { day, tool, n } of rows) {
    const four = JSON.parse(n)
    const into = (days[day] ??= {})
    into[tool] = (into[tool] ?? 0) + sum(four)
    fresh += sum(four) - four[3]
  }
  return { days, fresh }
}

export const add = (now, tokens) => (now ? plus(now, tokens) : tokens)
