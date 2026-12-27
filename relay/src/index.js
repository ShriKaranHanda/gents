// Listens to your agents, keeps the numbers, and pushes them to everyone looking.
import { DurableObject } from 'cloudflare:workers'
import { card } from './card.js'
import { add, clean, cleanPrices, combine, larger, price, sum } from './days.js'
import { cloudKey } from './key.js'
import { follow, pace, read } from './events.js'

const open = { 'access-control-allow-origin': '*' }

const FRESH = 5_000
const MOST = 21 // past 20 the page says "20+", so that's all it's told
let cached // each Cloudflare machine asks for the numbers about once every five seconds

async function picture(site) {
  if (!cached || Date.now() - cached.at > FRESH) cached = { state: await site.state(), at: Date.now() }
  return cached.state
}

export default {
  async fetch(req, env) {
    const { pathname, searchParams } = new URL(req.url)
    const site = env.SITE.getByName('main')

    // Writing, or reading more than the public may, takes the key.
    const [, source, what] = pathname.match(/^\/from\/([a-z0-9-]{1,40})(?:\/(v1\/logs|history))?$/) ?? []
    if (source || pathname === '/sources' || pathname === '/heard' || pathname === '/delay' || pathname === '/prices') {
      const given = req.headers.get('authorization') ?? ''
      const owner = env.KEY && await same(given, `Bearer ${env.KEY}`)
      // Cloud agents get a lesser key, made from yours. All it can do is report as "cloud".
      const cloud = !owner && env.KEY && source === 'cloud' && what === 'v1/logs' && req.method === 'POST' && await same(given, `Bearer ${await cloudKey(env.KEY)}`)
      if (!owner && !cloud) return new Response('Wrong key', { status: 401 })
      if (pathname === '/sources') return Response.json(await site.sources())
      if (pathname === '/heard') return Response.json(await site.whoReported())
      if (source && req.method === 'DELETE') return Response.json(await site.forget(source, searchParams.get('day')))
      if (req.method !== 'POST') return new Response('Not found', { status: 404 })
      let body
      try { body = await req.json() } catch { return new Response('JSON only', { status: 400 }) }
      if (pathname === '/delay') await site.delay(body.minutes)
      else if (pathname === '/prices') await site.prices(cleanPrices(body.prices))
      else if (what === 'history') await site.history(source, clean(body.days), body.zone)
      else if (what) {
        const events = read(body)
        if (events.length) await site.hear(source, events)
      }
      return Response.json({})
    }

    if (!['/live', '/state', '/card.svg'].includes(pathname)) return new Response('Not found', { status: 404 })
    const { success } = await env.READS.limit({ key: req.headers.get('cf-connecting-ip') ?? '' })
    if (!success) return new Response('Slow down', { status: 429, headers: { ...open, 'retry-after': '60' } })
    if (pathname === '/live') {
      if (req.headers.get('upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 })
      return site.fetch(req)
    }
    if (pathname === '/state') return Response.json(await picture(site), { headers: { ...open, 'cache-control': 'public, max-age=10' } })
    return new Response(card(await picture(site), searchParams.get('accent'), searchParams.get('show'), searchParams.get('cents')), { headers: { ...open, 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=300' } })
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
    this.sql(`CREATE TABLE IF NOT EXISTS past (at INTEGER PRIMARY KEY, state TEXT)`)
  }

  get(k) { const [row] = this.sql('SELECT v FROM about WHERE k = ?', k); return row && JSON.parse(row.v) }
  set(k, v) { this.sql('INSERT OR REPLACE INTO about VALUES (?, ?)', k, JSON.stringify(v)) }
  day(t) { return new Date(t).toLocaleDateString('en-CA', { timeZone: this.get('zone') ?? 'UTC' }) }

  tokens(source, day, tool, change) {
    const [row] = this.sql('SELECT n FROM days WHERE source = ? AND day = ? AND tool = ?', source, day, tool)
    this.sql('INSERT OR REPLACE INTO days VALUES (?, ?, ?, ?)', source, day, tool, JSON.stringify(change(row && JSON.parse(row.n))))
    this.days = null
  }

  async hear(source, events) {
    const now = Date.now(), changed = new Set()
    for (const e of events) {
      if (now - e.at > 86_400_000 || e.at - now > 300_000) continue // a clock we can't trust
      if (e.tokens) {
        if (this.sql('SELECT 1 FROM seen WHERE id = ?', e.id).length) continue // sent twice
        this.sql('INSERT INTO seen VALUES (?, ?)', e.id, now)
        const day = this.day(e.at)
        const use = e.tokens.length > 4 ? e.tokens : this.priced(e)
        this.tokens(source, day, e.tool, n => add(n, use))
        changed.add(day)
      }
      const id = `${source}/${e.agent}`
      const [row] = this.sql('SELECT a FROM agents WHERE id = ?', id)
      const a = follow(row && JSON.parse(row.a), e)
      this.sql('INSERT OR REPLACE INTO agents VALUES (?, ?, ?)', id, a.until, JSON.stringify(a))
    }
    this.note(source, events, now)
    if (now - (this.swept ?? 0) > 3_600_000) {
      this.swept = now
      this.sql('DELETE FROM seen WHERE at < ?', now - 2 * 86_400_000)
      this.sql('DELETE FROM agents WHERE until < ?', now - 3_600_000)
    }
    await this.tell([...changed])
  }

  /** Remember when each tool last reported, to the nearest five minutes, so setup can say what works. */
  note(source, events, now) {
    const heard = this.get('heard') ?? {}
    const stale = [...new Set(events.map(e => `${source}/${e.tool}`))].filter(k => now - (heard[k] ?? 0) > 300_000)
    if (stale.length) this.set('heard', { ...heard, ...Object.fromEntries(stale.map(k => [k, now])) })
  }
  whoReported() { return { heard: this.get('heard') ?? {}, delay: this.get('delay') ?? 0 } }

  prices(prices) { if (Object.keys(prices).length) this.set('prices', prices) }

  /** Codex doesn't say what a reply cost, so work it out. A model too new to have a price costs what this tool's tokens usually do. */
  priced({ tool, tokens, model, fast }) {
    let cost = price(tokens, model, fast, this.get('prices'))
    if (cost == null) {
      const known = this.sql('SELECT n FROM days WHERE tool = ?', tool).map(r => JSON.parse(r.n)).filter(n => n[4])
      if (known.length) cost = Math.round(sum(tokens) * known.reduce((s, n) => s + n[4], 0) / known.reduce((s, n) => s + sum(n), 0))
    }
    return cost == null ? tokens : [...tokens, cost]
  }

  async history(source, days, zone) {
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); if (zone) this.set('zone', zone) } catch { /* keep the old one */ }
    for (const [day, tools] of Object.entries(days)) for (const [tool, n] of Object.entries(tools)) this.tokens(source, day, tool, old => larger(old, n))
    await this.tell(Object.keys(days))
  }

  /** Who has reported, so a stranger's numbers can be found. */
  sources() {
    const out = {}
    for (const { source, day, tool, n } of this.sql('SELECT * FROM days ORDER BY day')) {
      const s = (out[source] ??= { tokens: 0, days: 0, biggest: { tokens: 0 } }), tokens = sum(JSON.parse(n))
      s.tokens += tokens
      s.days++
      if (tokens > s.biggest.tokens) s.biggest = { day, tool, tokens }
    }
    return out
  }

  /** Drop a source, or one day of it. Returns what was dropped. */
  async forget(source, day) {
    const where = `WHERE source = ?1 AND (?2 IS NULL OR day = ?2)`
    const gone = this.sql(`SELECT day, tool, n FROM days ${where}`, source, day)
    this.sql(`DELETE FROM days ${where}`, source, day)
    if (!day) this.sql(`DELETE FROM agents WHERE substr(id, 1, ?) = ?`, source.length + 1, source + '/')
    if (!day) this.set('heard', Object.fromEntries(Object.entries(this.get('heard') ?? {}).filter(([k]) => !k.startsWith(source + '/'))))
    this.sql('DELETE FROM past')
    this.days = null
    await this.tell(null)
    return gone.map(g => ({ day: g.day, tool: g.tool, tokens: sum(JSON.parse(g.n)) }))
  }

  async delay(minutes) {
    this.set('delay', Math.min(1440, Math.max(0, Math.trunc(minutes) || 0)))
    this.sql('DELETE FROM past')
    await this.tell(null)
  }

  /** What the public sees: the present, or with a delay, a picture taken that long ago. */
  state(now = Date.now()) {
    const delay = this.get('delay') ?? 0
    if (!delay) return this.present(now)
    const [row] = this.sql('SELECT state FROM past WHERE at <= ? ORDER BY at DESC LIMIT 1', now - delay * 60_000)
    if (row) return { ...JSON.parse(row.state), now, delay }
    // Nothing old enough yet, so say nothing about today.
    const s = this.present(now), { [s.today]: _, ...days } = s.days, { [s.today]: __, ...cost } = s.cost
    return { ...s, delay, agents: [], last: null, days, cost }
  }

  present(now) {
    const agents = this.sql('SELECT a FROM agents WHERE until > ?', now).map(r => JSON.parse(r.a))
      .sort((a, b) => a.tool.localeCompare(b.tool) || a.helper - b.helper)
      .slice(0, MOST).map(a => ({ tool: a.tool, helper: a.helper, pace: pace(a, now) }))
    this.days ??= combine(this.sql('SELECT day, tool, n FROM days'))
    return { v: 5, now, at: now, today: this.day(now), agents, last: this.get('last') ?? null, ...this.days }
  }

  /** Send everyone the news, with only the days that changed. Null means send every day afresh. */
  async tell(changed) {
    const now = Date.now(), last = this.get('last')
    const working = this.sql('SELECT until FROM agents WHERE until > ? ORDER BY until', now)
    // Remember the most agents that worked together in the latest stretch, for when it's over.
    if (working.length) this.set('last', { n: last && now - last.at < 1_800_000 ? Math.max(last.n, Math.min(working.length, MOST)) : Math.min(working.length, MOST), at: now })
    let next = working.length ? working[0].until + 500 : Infinity
    const delay = (this.get('delay') ?? 0) * 60_000
    if (delay) {
      const [newest] = this.sql('SELECT max(at) AS at FROM past')
      if (now - (newest.at ?? 0) >= 60_000) this.sql('INSERT OR REPLACE INTO past VALUES (?, ?)', now, JSON.stringify(this.present(now)))
      else next = Math.min(next, newest.at + 60_000)
      this.sql('DELETE FROM past WHERE at < (SELECT max(at) FROM past WHERE at <= ?)', now - delay)
      const [due] = this.sql('SELECT min(at) AS at FROM past WHERE at > ?', now - delay)
      if (due.at) next = Math.min(next, due.at + delay + 500)
      changed = null
    }
    if (next < Infinity) await this.ctx.storage.setAlarm(Math.max(next, now + 1000))
    const sockets = this.ctx.getWebSockets()
    if (!sockets.length) return
    const s = this.state(now)
    const only = all => Object.fromEntries(changed.map(d => [d, all[d]]))
    const message = JSON.stringify(changed ? { ...s, part: true, days: only(s.days), cost: only(s.cost) } : s)
    for (const ws of sockets) { try { ws.send(message) } catch { /* it just left */ } }
  }

  alarm() { return this.tell([]) }

  fetch() {
    if (this.ctx.getWebSockets().length >= 5000) return new Response('Full', { status: 503 })
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    server.send(JSON.stringify(this.state()))
    return new Response(null, { status: 101, webSocket: client })
  }

  webSocketMessage() {}
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code) } catch { /* already closed */ } }
}
