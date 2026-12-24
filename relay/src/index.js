// Listens to your agents, keeps the numbers, and pushes them to everyone looking.
import { DurableObject } from 'cloudflare:workers'
import { card } from './card.js'
import { add, clean, combine, larger } from './days.js'
import { follow, pace, read } from './events.js'

const open = { 'access-control-allow-origin': '*' }

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url)
    const site = env.SITE.getByName('main')

    // /from/<source>/v1/logs is where Claude Code and Codex report. A source is one computer, or the cloud.
    const [, source, what] = pathname.match(/^\/from\/([a-z0-9-]{1,40})\/(v1\/logs|history)$/) ?? []
    if (source && req.method === 'POST') {
      if (!env.KEY || !(await same(req.headers.get('authorization') ?? '', `Bearer ${env.KEY}`))) return new Response('Wrong key', { status: 401 })
      let body
      try { body = await req.json() } catch { return new Response('JSON only', { status: 400 }) }
      if (what === 'history') await site.history(source, clean(body.days), body.zone)
      else {
        const events = read(body)
        if (events.length) await site.hear(source, events)
      }
      return Response.json({})
    }
    if (pathname === '/live') {
      if (req.headers.get('upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 })
      return site.fetch(req)
    }
    if (pathname === '/state') return Response.json(await site.state(), { headers: { ...open, 'cache-control': 'public, max-age=10' } })
    if (pathname === '/card.svg') {
      return new Response(card(await site.state()), { headers: { ...open, 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=300' } })
    }
    return new Response('Not found', { status: 404 })
  },
}

async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))
  return crypto.subtle.timingSafeEqual(x, y)
}

export class Site extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = (q, ...v) => ctx.storage.sql.exec(q, ...v).toArray()
    this.sql(`CREATE TABLE IF NOT EXISTS days (source TEXT, day TEXT, tool TEXT, n TEXT, PRIMARY KEY (source, day, tool))`)
    this.sql(`CREATE TABLE IF NOT EXISTS agents (id TEXT PRIMARY KEY, until INTEGER, a TEXT)`)
    this.sql(`CREATE TABLE IF NOT EXISTS seen (id TEXT PRIMARY KEY, at INTEGER)`)
    this.sql(`CREATE TABLE IF NOT EXISTS about (k TEXT PRIMARY KEY, v TEXT)`)
  }

  get(k) { const [row] = this.sql('SELECT v FROM about WHERE k = ?', k); return row && JSON.parse(row.v) }
  set(k, v) { this.sql('INSERT OR REPLACE INTO about VALUES (?, ?)', k, JSON.stringify(v)) }
  day(t) { return new Date(t).toLocaleDateString('en-CA', { timeZone: this.get('zone') ?? 'UTC' }) }

  tokens(source, day, tool, change) {
    const [row] = this.sql('SELECT n FROM days WHERE source = ? AND day = ? AND tool = ?', source, day, tool)
    this.sql('INSERT OR REPLACE INTO days VALUES (?, ?, ?, ?)', source, day, tool, JSON.stringify(change(row && JSON.parse(row.n))))
  }

  async hear(source, events) {
    const now = Date.now(), changed = new Set()
    for (const e of events) {
      if (now - e.at > 86_400_000 || e.at - now > 300_000) continue // a clock we can't trust
      if (e.tokens) {
        if (this.sql('SELECT 1 FROM seen WHERE id = ?', e.id).length) continue // sent twice
        this.sql('INSERT INTO seen VALUES (?, ?)', e.id, now)
        const day = this.day(e.at)
        this.tokens(source, day, e.tool, n => add(n, e.tokens))
        changed.add(day)
      }
      const id = `${source}/${e.agent}`
      const [row] = this.sql('SELECT a FROM agents WHERE id = ?', id)
      const a = follow(row && JSON.parse(row.a), e)
      this.sql('INSERT OR REPLACE INTO agents VALUES (?, ?, ?)', id, a.until, JSON.stringify(a))
    }
    this.sql('DELETE FROM seen WHERE at < ?', now - 2 * 86_400_000)
    this.sql('DELETE FROM agents WHERE until < ?', now - 3_600_000)
    await this.tell([...changed])
  }

  async history(source, days, zone) {
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); if (zone) this.set('zone', zone) } catch { /* keep the old one */ }
    for (const [day, tools] of Object.entries(days)) for (const [tool, n] of Object.entries(tools)) this.tokens(source, day, tool, old => larger(old, n))
    await this.tell(Object.keys(days))
  }

  state(now = Date.now()) {
    const agents = this.sql('SELECT a FROM agents WHERE until > ?', now).map(r => JSON.parse(r.a))
      .sort((a, b) => a.tool.localeCompare(b.tool) || a.helper - b.helper)
      .map(a => ({ tool: a.tool, helper: a.helper, pace: pace(a, now) }))
    return { v: 2, now, today: this.day(now), agents, last: this.get('last') ?? null, days: combine(this.sql('SELECT day, tool, n FROM days')) }
  }

  /** Send everyone the present, plus only the days that changed. */
  async tell(changed) {
    const now = Date.now(), last = this.get('last')
    const working = this.sql('SELECT until FROM agents WHERE until > ? ORDER BY until', now)
    // Remember the most agents that worked together in the latest stretch, for when it's over.
    if (working.length) this.set('last', { n: last && now - last.at < 1_800_000 ? Math.max(last.n, working.length) : working.length, at: now })
    if (working.length) await this.ctx.storage.setAlarm(working[0].until + 500)
    const sockets = this.ctx.getWebSockets()
    if (!sockets.length) return
    const s = this.state(now)
    const message = JSON.stringify({ ...s, days: Object.fromEntries(changed.map(d => [d, s.days[d]])) })
    for (const ws of sockets) { try { ws.send(message) } catch { /* it just left */ } }
  }

  alarm() { return this.tell([]) }

  fetch() {
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    server.send(JSON.stringify(this.state()))
    return new Response(null, { status: 101, webSocket: client })
  }

  webSocketMessage() {}
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code) } catch { /* already closed */ } }
}
