// Shared by the widget and the README card.
const DAY = 86_400_000
const iso = t => new Date(t).toISOString().slice(0, 10)

export const names = {
  claude: 'Claude', codex: 'Codex', gemini: 'Gemini', antigravity: 'Antigravity', grok: 'Grok', opencode: 'OpenCode',
  copilot: 'Copilot', amp: 'Amp', droid: 'Droid', kimi: 'Kimi', qwen: 'Qwen', openclaw: 'OpenClaw', cline: 'Cline', goose: 'Goose', kilo: 'Kilo', pi: 'Pi',
}
/** The word Headcount as in the logo, drawn from Instrument Sans so no font has to load. 1000 units to the em. */
export const brand = { width: 4797, height: 730, d: 'M0 720V0H130V720ZM471 720V0H601V720ZM62 294H530V396H62ZM914 730Q833 730 773 696Q712 662 678 602Q645 542 645 464Q645 386 678 326Q712 267 772 233Q832 200 912 200Q988 200 1044 232Q1100 263 1131 320Q1162 377 1162 453Q1162 467 1161 479Q1160 491 1158 503H723V415H1061L1035 439Q1035 367 1002 331Q969 295 910 295Q846 295 809 339Q771 383 771 466Q771 548 809 592Q846 635 915 635Q955 635 985 620Q1015 605 1029 574H1148Q1123 646 1064 688Q1004 730 914 730ZM1529 720Q1524 700 1522 676Q1519 652 1519 618H1515V376Q1515 336 1493 316Q1470 295 1424 295Q1379 295 1353 311Q1326 328 1320 359H1199Q1207 288 1267 244Q1327 200 1428 200Q1533 200 1587 248Q1641 295 1641 387V618Q1641 642 1644 667Q1648 692 1655 720ZM1352 730Q1275 730 1230 692Q1184 653 1184 588Q1184 518 1235 477Q1286 436 1379 422L1538 398V478L1400 499Q1355 506 1332 524Q1310 542 1310 574Q1310 603 1331 619Q1352 634 1389 634Q1443 634 1479 607Q1515 580 1515 541L1529 618Q1509 673 1463 701Q1418 730 1352 730ZM2088 720V605L2098 607Q2085 663 2035 697Q1985 730 1916 730Q1846 730 1795 697Q1743 665 1715 606Q1687 547 1687 467Q1687 386 1716 326Q1745 266 1797 233Q1850 200 1920 200Q1992 200 2039 235Q2086 269 2097 330L2084 331V0H2211V720ZM1953 627Q2014 627 2051 584Q2087 542 2087 465Q2087 388 2050 346Q2013 304 1952 304Q1892 304 1855 346Q1818 389 1818 466Q1818 543 1855 585Q1892 627 1953 627ZM2521 730Q2444 730 2386 696Q2327 662 2293 602Q2260 541 2260 464Q2260 387 2293 328Q2327 268 2386 234Q2444 200 2521 200Q2584 200 2635 224Q2686 247 2719 290Q2752 332 2761 388H2640Q2629 347 2598 324Q2567 301 2523 301Q2482 301 2453 321Q2423 341 2407 378Q2391 415 2391 464Q2391 514 2407 551Q2423 588 2453 608Q2483 629 2523 629Q2567 629 2598 606Q2629 583 2640 542H2761Q2752 598 2719 640Q2685 683 2635 706Q2584 730 2521 730ZM3039 730Q2958 730 2896 696Q2835 662 2801 602Q2767 541 2767 463Q2767 385 2801 326Q2835 267 2897 233Q2958 200 3039 200Q3121 200 3182 233Q3243 267 3277 326Q3311 385 3311 463Q3311 541 3277 602Q3242 662 3181 696Q3120 730 3039 730ZM3039 629Q3079 629 3111 608Q3143 588 3161 550Q3179 513 3179 462Q3179 387 3140 344Q3100 301 3039 301Q2978 301 2938 344Q2898 387 2898 462Q2898 513 2916 550Q2935 588 2967 608Q2998 629 3039 629ZM3524 730Q3471 730 3433 707Q3394 685 3373 646Q3353 607 3353 558V210H3479V532Q3479 579 3503 603Q3526 627 3569 627Q3608 627 3638 609Q3667 591 3685 558Q3702 526 3702 485L3715 607Q3690 663 3641 696Q3591 730 3524 730ZM3706 720V600H3702V210H3829V720ZM3918 720V210H4041V330H4044V720ZM4276 720V398Q4276 351 4252 327Q4228 303 4182 303Q4142 303 4111 321Q4079 339 4062 371Q4044 403 4044 445L4031 323Q4057 267 4107 233Q4157 200 4227 200Q4310 200 4357 247Q4403 294 4403 372V720ZM4714 730Q4620 730 4576 686Q4531 641 4531 552V94L4658 47V555Q4658 592 4678 610Q4698 628 4741 628Q4758 628 4772 625Q4785 623 4797 619V717Q4785 723 4763 727Q4741 730 4714 730ZM4433 309V210H4797V309Z' }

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
