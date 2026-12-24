/** Add up every computer into the one public picture. Machine ids stay behind. */
export function combine({ days, machines }, now, silent) {
  const total = {}
  for (const { day, tools } of days) {
    const into = (total[day] ??= {})
    for (const [tool, n] of Object.entries(JSON.parse(tools))) into[tool] = into[tool] ? into[tool].map((x, i) => x + n[i]) : n
  }
  const awake = machines.filter(m => now - m.at < silent)
  return {
    v: 1,
    now,
    live: awake.length > 0,
    seen: Math.max(0, ...machines.map(m => m.at)) || null,
    worked: Math.max(0, ...machines.map(m => m.worked ?? 0)) || null,
    today: machines.map(m => m.today).sort().at(-1) ?? null,
    agents: awake.flatMap(m => JSON.parse(m.agents)),
    days: total,
  }
}
