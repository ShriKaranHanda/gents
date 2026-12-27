// "npm run setup -- check": what's connected, what the relay has heard, and what to do about the rest.
const names = { claude: 'Claude Code', codex: 'Codex' }
const apps = { claude: 'Claude Code and the Claude app', codex: 'Codex and the ChatGPT app' }

export function ago(ms) {
  const m = Math.round(ms / 60_000)
  const [n, unit] = m < 60 ? [m, 'minute'] : m < 2880 ? [Math.round(m / 60), 'hour'] : [Math.round(m / 1440), 'day']
  return n < 1 ? 'just now' : `${n} ${unit}${n === 1 ? '' : 's'} ago`
}

/** Lines of [mark, text]. ✓ works, ✗ needs you, ○ is up to you or hasn't happened yet. */
export function findings({ url, source, relay, tools, scheduled, last = {}, now = Date.now() }) {
  if (relay.status !== 200) {
    return [['✗', relay.status === 401 ? `Your relay at ${url} has a different key. Run "npm run setup" to give it this one.`
      : relay.status === 404 ? `Your relay at ${url} is an older version. Run "npm run setup" to update it.`
      : relay.status >= 500 || relay.status === 429 ? `Your relay at ${url} answered ${relay.status}. If you're on Cloudflare's free plan, today's limit may be used up. It resets at midnight UTC.`
      : `Couldn't reach your relay at ${url} (${relay.status}).`]]
  }
  const out = [['✓', `Your relay is up at ${url}${relay.delay ? `, showing how things were ${relay.delay} minutes ago` : ''}.`]]
  for (const [tool, state] of Object.entries(tools)) {
    const at = relay.heard[`${source}/${tool}`]
    if (state === 'elsewhere') out.push(['○', `${names[tool]} already sends its telemetry somewhere else, so its agents won't show live. Its tokens still count, from its logs.`])
    else if (state === 'off') out.push(['✗', `${names[tool]} isn't connected. Run "npm run setup".`])
    else if (at) out.push(['✓', `${names[tool]} is connected. It last reported ${ago(now - at)}.`])
    else out.push(['○', `${names[tool]} is connected but hasn't reported yet. Quit ${apps[tool]} fully, open again, and start something new.`])
  }
  const { at, failed } = last
  if (!scheduled) out.push(['○', 'Missed tokens and other AI tools aren\'t added on their own here. Run "npm run setup" now and then to add them.'])
  else if (failed) out.push(['✗', `The last look for missed tokens didn't work, ${ago(now - failed.at)}: ${failed.why} It tries again every 5 minutes.`])
  else if (!at || now - at > 7_200_000) out.push(['✗', `The last look for missed tokens was ${at ? ago(now - at) : 'never'}. If this computer has been awake for a while, run "npm run setup" to start it again.`])
  else out.push(['✓', `Missed tokens and other AI tools are added on their own. Last look: ${ago(now - at)}.`])
  const cloud = relay.heard['cloud/claude']
  out.push(cloud ? ['✓', `Claude's cloud sessions are connected. They last reported ${ago(now - cloud)}.`]
    : ['○', 'No Claude cloud session has reported yet. If you use them, run "npm run setup -- cloud".'])
  return out
}
