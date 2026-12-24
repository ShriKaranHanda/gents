// One address, two readers: people get the page, agents get the setup steps.
/** Agents ask for Markdown, or are a bare curl or wget. Link previews say neither, so they get the page. */
export function wantsSteps(headers) {
  const accept = headers.get('accept') ?? ''
  if (/text\/markdown/i.test(accept)) return true
  return /^(curl|wget)\//i.test(headers.get('user-agent') ?? '') && !/text\/html/i.test(accept)
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), steps = url.pathname === '/' && wantsSteps(req.headers)
    if (steps) url.pathname = '/setup.md'
    const res = await env.ASSETS.fetch(steps ? new Request(url, { method: req.method }) : req)
    const out = new Response(res.body, res)
    out.headers.set('vary', 'accept, user-agent')
    if (steps) { out.headers.set('content-type', 'text/markdown; charset=utf-8'); out.headers.set('cache-control', 'no-store') }
    else out.headers.set('link', '</setup.md>; rel="alternate"; type="text/markdown"')
    return out
  },
}
