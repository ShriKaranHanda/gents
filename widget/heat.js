// Shared by the widget and the README card.
const DAY = 86_400_000
const iso = t => new Date(t).toISOString().slice(0, 10)

export const names = {
  claude: 'Claude', codex: 'Codex', gemini: 'Gemini', antigravity: 'Antigravity', grok: 'Grok', opencode: 'OpenCode',
  copilot: 'Copilot', amp: 'Amp', droid: 'Droid', kimi: 'Kimi', qwen: 'Qwen', openclaw: 'OpenClaw', cline: 'Cline', goose: 'Goose', kilo: 'Kilo', pi: 'Pi',
}
/** The word Nosecount as in the logo, drawn from Instrument Sans so no font has to load. 1000 units to the em. */
export const brand = { width: 4709, height: 730, d: 'M0 720V0H161L512 626L475 635V0H601V720H440L89 94L126 85V720ZM917 730Q836 730 774 696Q713 662 679 602Q645 541 645 463Q645 385 679 326Q713 267 775 233Q836 200 917 200Q999 200 1060 233Q1121 267 1155 326Q1189 385 1189 463Q1189 541 1155 602Q1120 662 1059 696Q998 730 917 730ZM917 629Q957 629 989 608Q1021 588 1039 550Q1057 513 1057 462Q1057 387 1018 344Q978 301 917 301Q856 301 816 344Q776 387 776 462Q776 513 794 550Q813 588 845 608Q876 629 917 629ZM1432 730Q1326 730 1263 685Q1200 641 1194 562H1309Q1314 601 1346 621Q1378 641 1432 641Q1481 641 1506 626Q1530 610 1530 581Q1530 560 1516 546Q1502 533 1463 524L1381 505Q1297 487 1257 449Q1216 410 1216 352Q1216 281 1271 241Q1325 200 1421 200Q1516 200 1573 240Q1631 281 1637 352H1522Q1517 321 1491 305Q1464 289 1418 289Q1375 289 1353 303Q1331 316 1331 342Q1331 362 1348 376Q1365 389 1405 399L1493 419Q1568 436 1607 478Q1645 520 1645 577Q1645 650 1589 690Q1533 730 1432 730ZM1915 730Q1834 730 1774 696Q1713 662 1679 602Q1646 542 1646 464Q1646 386 1679 326Q1713 267 1773 233Q1833 200 1913 200Q1989 200 2045 232Q2101 263 2132 320Q2163 377 2163 453Q2163 467 2162 479Q2161 491 2159 503H1724V415H2062L2036 439Q2036 367 2003 331Q1970 295 1911 295Q1847 295 1810 339Q1772 383 1772 466Q1772 548 1810 592Q1847 635 1916 635Q1956 635 1986 620Q2016 605 2030 574H2149Q2124 646 2065 688Q2005 730 1915 730ZM2433 730Q2356 730 2298 696Q2239 662 2205 602Q2172 541 2172 464Q2172 387 2205 328Q2239 268 2298 234Q2356 200 2433 200Q2496 200 2547 224Q2598 247 2631 290Q2664 332 2673 388H2552Q2541 347 2510 324Q2479 301 2435 301Q2394 301 2365 321Q2335 341 2319 378Q2303 415 2303 464Q2303 514 2319 551Q2335 588 2365 608Q2395 629 2435 629Q2479 629 2510 606Q2541 583 2552 542H2673Q2664 598 2631 640Q2597 683 2547 706Q2496 730 2433 730ZM2951 730Q2870 730 2808 696Q2747 662 2713 602Q2679 541 2679 463Q2679 385 2713 326Q2747 267 2809 233Q2870 200 2951 200Q3033 200 3094 233Q3155 267 3189 326Q3223 385 3223 463Q3223 541 3189 602Q3154 662 3093 696Q3032 730 2951 730ZM2951 629Q2991 629 3023 608Q3055 588 3073 550Q3091 513 3091 462Q3091 387 3052 344Q3012 301 2951 301Q2890 301 2850 344Q2810 387 2810 462Q2810 513 2828 550Q2847 588 2879 608Q2910 629 2951 629ZM3436 730Q3383 730 3345 707Q3306 685 3285 646Q3265 607 3265 558V210H3391V532Q3391 579 3415 603Q3438 627 3481 627Q3520 627 3550 609Q3579 591 3597 558Q3614 526 3614 485L3627 607Q3602 663 3553 696Q3503 730 3436 730ZM3618 720V600H3614V210H3741V720ZM3830 720V210H3953V330H3956V720ZM4188 720V398Q4188 351 4164 327Q4140 303 4094 303Q4054 303 4023 321Q3991 339 3974 371Q3956 403 3956 445L3943 323Q3969 267 4019 233Q4069 200 4139 200Q4222 200 4269 247Q4315 294 4315 372V720ZM4626 730Q4532 730 4488 686Q4443 641 4443 552V94L4570 47V555Q4570 592 4590 610Q4610 628 4653 628Q4670 628 4684 625Q4697 623 4709 619V717Q4697 723 4675 727Q4653 730 4626 730ZM4345 309V210H4709V309Z' }

export const nameOf = t => names[t] ?? t[0].toUpperCase() + t.slice(1)

/** 1 agent, 20 agents, 20+ agents */
export const crowd = n => `${n > 20 ? '20+' : n} agent${n === 1 ? '' : 's'}`

export function short(n) {
  for (const [size, unit] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
    if (n >= size * 0.9995) return +(n / size).toFixed(n / size < 9.995 ? 2 : n / size < 99.95 ? 1 : 0) + unit
  }
  return String(n)
}

/** Whole weeks ending today, Monday first unless told otherwise. Colour follows the square root of the day's tokens,
 *  so a huge day stands out and a small one still shows. Days before the first are level x. */
export function heat({ days, today }, { tool, weeks: want, sunday } = {}) {
  const count = d => Object.entries(days[d] ?? {}).reduce((a, [t, n]) => a + (!tool || t === tool ? n : 0), 0)
  const end = Date.parse(today)
  const weekOf = t => t - ((new Date(t).getUTCDay() + (sunday ? 0 : 6)) % 7) * DAY
  const first = Math.min(end, ...Object.keys(days).map(Date.parse))
  const span = (weekOf(end) - weekOf(first)) / (7 * DAY) + 1
  const weeks = want ?? Math.min(53, Math.max(26, span))
  const start = weekOf(end) - (weeks - 1) * 7 * DAY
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

/** Tokens overall and per tool, and when each began. */
export function totals({ days }) {
  const out = { all: 0, tools: {}, first: {}, since: Object.keys(days).sort()[0] }
  for (const [day, byTool] of Object.entries(days)) {
    for (const [tool, n] of Object.entries(byTool)) {
      out.all += n
      out.tools[tool] = (out.tools[tool] ?? 0) + n
      if (!(out.first[tool] <= day)) out.first[tool] = day
    }
  }
  return out
}
