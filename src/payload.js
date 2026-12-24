// The only thing that ever leaves your computer is what `clean` lets through:
// tool names from a fixed pattern, true/false, dates and whole numbers.
// The relay runs the same function on what it receives.
const TOOL = /^[a-z][a-z0-9-]{0,23}$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
const int = n => (Number.isSafeInteger(n) && n >= 0 ? n : 0)

export function clean(p) {
  if (!/^[0-9a-f]{16}$/.test(p?.machine) || !DAY.test(p?.today)) throw new TypeError('Not a Pilotlight update')
  const days = {}
  for (const [day, byTool] of Object.entries(p.days ?? {}).slice(0, 5000)) {
    if (!DAY.test(day)) continue
    for (const [tool, n] of Object.entries(byTool ?? {})) {
      if (TOOL.test(tool) && Array.isArray(n)) (days[day] ??= {})[tool] = [0, 1, 2, 3].map(i => int(n[i]))
    }
  }
  return {
    machine: p.machine,
    today: p.today,
    agents: (Array.isArray(p.agents) ? p.agents : []).slice(0, 500)
      .filter(a => TOOL.test(a?.tool))
      .map(a => ({ tool: a.tool, helper: a.helper === true, pace: int(a.pace) })),
    days,
  }
}
