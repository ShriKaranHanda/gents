// Token history. ccusage does the reading: it knows 20 tools' log formats and counts
// each response once. We keep only four numbers per tool per day.
import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const root = dirname(createRequire(import.meta.url).resolve('ccusage/package.json'))

/** { '2026-12-24': { claude: [input, output, cacheWrite, cacheRead] } } */
export async function countTokens({ since, env = process.env } = {}) {
  const args = [join(root, 'src/cli.js'), 'daily', '--json', '--by-agent', '--offline', '--no-cost']
  if (since) args.push('--since', since)
  // ccusage sends a daily usage ping unless told not to. Ours never does.
  const { stdout } = await run(process.execPath, args, { env: { ...env, DO_NOT_TRACK: '1' }, maxBuffer: 1 << 28 })
  return fromReport(JSON.parse(stdout))
}

export function fromReport(report) {
  const days = {}
  for (const row of report.daily ?? []) {
    for (const a of row.agents ?? []) {
      const n = [a.inputTokens, a.outputTokens, a.cacheCreationTokens, a.cacheReadTokens].map(x => x || 0)
      if (n.some(Boolean)) (days[row.period] ??= {})[a.agent] = n
    }
  }
  return days
}
