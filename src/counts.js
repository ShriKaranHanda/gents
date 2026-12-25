// Token history. ccusage does the reading: it knows 20 tools' log formats and counts
// each response once. It also looks up what each model's tokens cost at API prices.
// We keep only five numbers per tool per day.
import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
// ccusage 20.1.4 forgets that these models cost double in fast mode (ccusage/ccusage#2783). Drop this once it's fixed.
const prices = join(dirname(fileURLToPath(import.meta.url)), 'prices.json')
const root = dirname(createRequire(import.meta.url).resolve('ccusage/package.json'))

/** { '2026-12-24': { claude: [input, output, cacheWrite, cacheRead, millionths of a dollar] } } */
export async function countTokens({ since, env = process.env } = {}) {
  const args = [join(root, 'src/cli.js'), 'daily', '--json', '--by-agent', '--config', prices]
  if (since) args.push('--since', since)
  // ccusage sends a daily usage ping unless told not to. Ours never does.
  const { stdout } = await run(process.execPath, args, { env: { ...env, DO_NOT_TRACK: '1' }, maxBuffer: 1 << 28 })
  return fromReport(JSON.parse(stdout))
}

/** OpenAI's price list, from the same place ccusage gets it: { model: [input, output, cacheWrite, cacheRead] } in dollars per million tokens. */
export async function codexPrices() {
  const res = await fetch('https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json')
  if (!res.ok) throw new Error(`The price list answered ${res.status}.`)
  return pricesFrom(await res.json())
}

export function pricesFrom(list) {
  const of = (m, k) => Math.round((m[k] ?? m.input_cost_per_token) * 1e10) / 1e4
  return Object.fromEntries(Object.entries(list)
    .filter(([name, m]) => m.litellm_provider === 'openai' && !name.includes('/') && m.input_cost_per_token && m.output_cost_per_token)
    .map(([name, m]) => [name, ['input_cost_per_token', 'output_cost_per_token', 'cache_creation_input_token_cost', 'cache_read_input_token_cost'].map(k => of(m, k))]))
}

/** Models nobody had a price for the last time we counted. */
export const unpriced = new Set()

export function fromReport(report) {
  unpriced.clear()
  const days = {}
  for (const row of report.daily ?? []) {
    for (const a of row.agents ?? []) {
      const n = [a.inputTokens, a.outputTokens, a.cacheCreationTokens, a.cacheReadTokens].map(x => x || 0)
      if (!n.some(Boolean)) continue
      // New models can lack a price for a while. A day that's mostly unpriced gets no cost, not a wrong one.
      const size = m => m.inputTokens + m.outputTokens + m.cacheCreationTokens + m.cacheReadTokens
      const missing = (a.modelBreakdowns ?? []).filter(m => m.missingPricing)
      for (const m of missing) unpriced.add(m.modelName)
      if (missing.reduce((s, m) => s + size(m), 0) <= .02 * n.reduce((x, y) => x + y)) n.push(Math.round((a.totalCost ?? 0) * 1e6))
      ;(days[row.period] ??= {})[a.agent] = n
    }
  }
  return days
}
