// Shared by the widget and the README card.
const DAY = 86_400_000
const iso = t => new Date(t).toISOString().slice(0, 10)

export const names = {
  claude: 'Claude', codex: 'Codex', gemini: 'Gemini', antigravity: 'Antigravity', grok: 'Grok', opencode: 'OpenCode',
  copilot: 'Copilot', amp: 'Amp', droid: 'Droid', kimi: 'Kimi', qwen: 'Qwen', openclaw: 'OpenClaw', cline: 'Cline', goose: 'Goose', kilo: 'Kilo', pi: 'Pi',
}
export const nameOf = t => names[t] ?? t[0].toUpperCase() + t.slice(1)

/** 1 agent, 20 agents, 20+ agents */
export const crowd = n => `${n > 20 ? '20+' : n} agent${n === 1 ? '' : 's'}`

export function short(n) {
  for (const [size, unit] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
    if (n >= size * 0.9995) return +(n / size).toFixed(n / size < 9.995 ? 2 : n / size < 99.95 ? 1 : 0) + unit
  }
  return String(n)
}

/** Whole weeks ending today, Monday first. Colour follows the square root of the day's tokens,
 *  so a huge day stands out and a small one still shows. Days before the first are level x. */
export function heat({ days, today }, { tool, weeks: want } = {}) {
  const count = d => Object.entries(days[d] ?? {}).reduce((a, [t, n]) => a + (!tool || t === tool ? n : 0), 0)
  const end = Date.parse(today)
  const monday = t => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY
  const first = Math.min(end, ...Object.keys(days).map(Date.parse))
  const span = (monday(end) - monday(first)) / (7 * DAY) + 1
  const weeks = want ?? Math.min(53, Math.max(26, span))
  const start = monday(end) - (weeks - 1) * 7 * DAY
  const cells = []
  for (let t = start; t <= end; t += DAY) cells.push({ day: iso(t), n: count(iso(t)), week: Math.floor((t - start) / (7 * DAY)), row: ((t - start) / DAY) % 7 })
  const active = cells.map(c => c.n).filter(Boolean).sort((a, b) => a - b)
  const top = active[Math.floor(.98 * (active.length - 1))] // one freak day shouldn't dim the rest
  for (const c of cells) c.level = c.n ? 1 + [.14, .36, .68].filter(x => Math.sqrt(c.n / top) >= x).length : Date.parse(c.day) < first ? 'x' : 0
  const months = []
  for (const c of cells) {
    if (c.day.endsWith('-01') || c === cells[0]) months.push({ week: c.week + (c.row > 0 && c !== cells[0] ? 1 : 0), name: new Date(c.day).toLocaleString('en', { month: 'short', timeZone: 'UTC' }) })
  }
  if (months[1]?.week - months[0]?.week < 3) months.shift()
  return { cells, weeks, months: months.filter(m => m.week < weeks - 1) }
}

/** New tokens, overall and per tool. `all` also counts context re-read from cache. */
export function totals({ days, all }) {
  const out = { fresh: 0, all, tools: {}, first: {}, since: Object.keys(days).sort()[0] }
  for (const [day, byTool] of Object.entries(days)) {
    for (const [tool, n] of Object.entries(byTool)) {
      out.fresh += n
      out.tools[tool] = (out.tools[tool] ?? 0) + n
      if (!(out.first[tool] <= day)) out.first[tool] = day
    }
  }
  return out
}
