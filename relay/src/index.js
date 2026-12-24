// Receives numbers from your computers, keeps them, and pushes them to everyone looking.
import { DurableObject } from 'cloudflare:workers'
import { clean } from '../../src/payload.js'
import { card } from './card.js'
import { combine } from './combine.js'

const open = { 'access-control-allow-origin': '*' }
const SILENT = 90_000 // three missed beats

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url)
    const flame = env.FLAME.getByName('main')
    if (pathname === '/ingest' && req.method === 'POST') {
      if (!(await sameKey(req.headers.get('authorization') ?? '', `Bearer ${env.INGEST_KEY}`)) || !env.INGEST_KEY) return new Response('Wrong key', { status: 401 })
      let update
      try { update = clean(await req.json()) } catch { return new Response('Not a Pilotlight update', { status: 400 }) }
      await flame.ingest(update)
      return new Response(null, { status: 204 })
    }
    if (pathname === '/live') {
      if (req.headers.get('upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 })
      return flame.fetch(req)
    }
    if (pathname === '/state') return Response.json(await flame.state(), { headers: { ...open, 'cache-control': 'public, max-age=10' } })
    if (pathname === '/card.svg') {
      return new Response(card(await flame.state()), { headers: { ...open, 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=300' } })
    }
    return new Response('Not found', { status: 404 })
  },
}

async function sameKey(a, b) {
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))
  return crypto.subtle.timingSafeEqual(x, y)
}

export class Flame extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS days (machine TEXT, day TEXT, tools TEXT, PRIMARY KEY (machine, day));
      CREATE TABLE IF NOT EXISTS machines (id TEXT PRIMARY KEY, at INTEGER, today TEXT, agents TEXT, worked INTEGER);`)
  }

  rows() {
    const sql = this.ctx.storage.sql
    return { days: sql.exec('SELECT * FROM days').toArray(), machines: sql.exec('SELECT * FROM machines').toArray() }
  }

  state() { return combine(this.rows(), Date.now(), SILENT) }

  async ingest({ machine, today, agents, days }) {
    const sql = this.ctx.storage.sql, now = Date.now()
    for (const [day, tools] of Object.entries(days)) {
      sql.exec('INSERT OR REPLACE INTO days VALUES (?, ?, ?)', machine, day, JSON.stringify(tools))
    }
    sql.exec(`INSERT INTO machines VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (id) DO UPDATE SET
      at = ?2, today = ?3, agents = ?4, worked = max(coalesce(worked, 0), coalesce(?5, 0))`,
    machine, now, today, JSON.stringify(agents), agents.length ? now : null)
    this.tell(Object.keys(days))
    await this.ctx.storage.setAlarm(now + SILENT + 1000)
  }

  // Nobody has written for a while: let the pages know the computer went quiet.
  alarm() { this.tell([]) }

  /** Send everyone the present, plus only the days that changed. */
  tell(changed) {
    const sockets = this.ctx.getWebSockets()
    if (!sockets.length) return
    const s = this.state()
    const message = JSON.stringify({ ...s, days: Object.fromEntries(changed.map(d => [d, s.days[d]])) })
    for (const ws of sockets) { try { ws.send(message) } catch { /* it just left */ } }
  }

  fetch() {
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    server.send(JSON.stringify(this.state()))
    return new Response(null, { status: 101, webSocket: client })
  }

  webSocketMessage() {}
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code) } catch { /* already closed */ } }
}
