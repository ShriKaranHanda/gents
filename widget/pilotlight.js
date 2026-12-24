// <pilot-light src="https://your-relay"></pilot-light>
import { Flames } from './flames.js'
import { heat, nameOf, short, totals } from './heat.js'

const HERE = new URL('.', import.meta.url).origin
const full = n => Math.round(n).toLocaleString('en-US')
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`

function ago(ms) {
  const m = Math.round(ms / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${plural(m, 'minute')} ago`
  if (m < 36 * 60) return `${plural(Math.round(m / 60), 'hour')} ago`
  return `${plural(Math.round(m / 1440), 'day')} ago`
}

const css = `
:host { --ink:#f3f6ff; --soft:#a3abd6; --panel:#090b26; --h0:rgb(150 165 255/.10); --h1:#232da6; --h2:#3250f2; --h3:#6f9bff; --h4:#d9ecff;
  display:block; container-type:inline-size; color:var(--ink); font-size:15px; line-height:1.45; font-weight:400; font-family:var(--pilotlight-font,inherit); font-variant-numeric:tabular-nums; text-align:left; }
:host([theme=paper]) { --ink:#0d0f2b; --soft:#5b5e7c; --panel:transparent; --h0:#e9ebf5; --h1:#b9c6ff; --h2:#7690ff; --h3:#3547ee; --h4:#10138f; }
* { box-sizing:border-box; margin:0; }
.box { position:relative; background:var(--panel); border-radius:var(--pilotlight-radius,12px); padding:0 24px 20px; overflow:hidden; }
:host([theme=paper]) .box { padding-inline:0; }
.fire { position:relative; margin-inline:-24px; height:176px; transition:height .9s cubic-bezier(.3,0,.1,1); }
.fire.idle { height:112px; }
:host([theme=paper]) .fire { margin-inline:0; }
canvas { position:absolute; inset:0; width:100%; height:100%; }
.bar { position:absolute; left:24px; right:24px; bottom:19px; height:1px; background:linear-gradient(90deg,transparent,rgb(140 160 255/.5) 8%,rgb(140 160 255/.5) 92%,transparent); }
:host([theme=paper]) .bar { background:linear-gradient(90deg,transparent,rgb(20 26 215/.35) 8%,rgb(20 26 215/.35) 92%,transparent); }
.big { font-size:30px; line-height:1.15; font-weight:500; font-family:var(--pilotlight-display,inherit); letter-spacing:-.015em; text-wrap:balance; }
.soft { color:var(--soft); }
.now .soft { margin-top:4px; }
.sum { margin-top:26px; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:flex-end; gap:4px 24px; }
.sum .big b { font-weight:inherit; }
.pick { display:flex; flex-wrap:wrap; gap:0 18px; margin:20px 0 10px -1px; }
button { all:unset; cursor:pointer; color:var(--soft); padding:5px 1px; border-bottom:1.5px solid transparent; }
button b { font-weight:500; color:inherit; }
button:hover, button[aria-pressed=true] { color:var(--ink); }
button[aria-pressed=true] { border-color:currentColor; }
button:focus-visible, svg:focus-visible { outline:2px solid var(--h3); outline-offset:3px; border-radius:3px; }
svg { display:block; width:100%; height:auto; overflow:visible; touch-action:pan-y; }
rect { transition:fill .4s; }
.lx{fill:var(--h0);opacity:.45} .l0{fill:var(--h0)} .l1{fill:var(--h1)} .l2{fill:var(--h2)} .l3{fill:var(--h3)} .l4{fill:var(--h4)}
.on { stroke:var(--ink); stroke-width:1.5; }
.foot { display:flex; justify-content:space-between; gap:16px; margin-top:12px; font-size:13px; min-height:19px; }
.key { display:flex; align-items:center; gap:3px; flex:none; }
.key i { width:10px; height:10px; border-radius:2px; } .key i:first-of-type { margin-left:5px; } .key i:last-of-type { margin-right:5px; }
.k0{background:var(--h0)} .k1{background:var(--h1)} .k2{background:var(--h2)} .k3{background:var(--h3)} .k4{background:var(--h4)}
.off { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
@container (max-width:430px) { .box { padding-inline:18px; } .fire { margin-inline:-18px; height:150px; } .fire.idle { height:100px; } .bar { left:18px; right:18px; } .big { font-size:23px; } }
@media (prefers-reduced-motion:reduce) { rect, .fire { transition:none; } }
`

const html = `<style>${css}</style>
<section class="box" aria-label="AI usage">
  <div class="fire" aria-hidden="true"><canvas></canvas><div class="bar"></div></div>
  <div class="now"><p class="big" id="agents">&nbsp;</p><p class="soft" id="which">&nbsp;</p></div>
  <div class="sum"><p class="big"><b id="total"></b> tokens</p><p class="soft" id="today"></p></div>
  <p class="soft" id="fresh"></p>
  <div class="pick" role="group" aria-label="Show"></div>
  <svg tabindex="0" role="img"></svg>
  <div class="foot soft"><span id="read" aria-live="polite"></span><span class="key" aria-hidden="true">Less<i class="k0"></i><i class="k1"></i><i class="k2"></i><i class="k3"></i><i class="k4"></i>More</span></div>
</section>`

class PilotLight extends HTMLElement {
  #state; #skew = 0; #tool; #picked; #shown = 0; #from = 0; #to = 0; #began = 0; #stops = []; #weeks; #map

  connectedCallback() {
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' })
    root.innerHTML = html
    this.$ = s => root.querySelector(s)
    this.flames = new Flames(this.$('canvas'))
    const still = matchMedia('(prefers-reduced-motion: reduce)')
    const svg = this.$('svg')

    svg.addEventListener('pointermove', e => this.#point(e))
    svg.addEventListener('pointerdown', e => this.#point(e))
    svg.addEventListener('pointerleave', e => e.pointerType === 'mouse' && this.#pick(null))
    svg.addEventListener('blur', () => this.#pick(null))
    svg.addEventListener('keydown', e => {
      const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key]
      if (!step || !this.#map) return
      e.preventDefault()
      const last = this.#map.cells.length - 1
      this.#pick(Math.min(last, Math.max(0, this.#picked == null ? last : this.#picked + step)))
    })

    let frame, before
    const tick = ms => {
      const dt = before ? Math.min((ms - before) / 1000, .1) : 0
      before = ms
      this.#count(ms)
      this.flames.draw(ms / 1000, dt, this.getAttribute('theme') === 'paper')
      frame = requestAnimationFrame(tick)
    }
    const redraw = this.redraw = () => { if (still.matches) { this.#count(Infinity); this.flames.draw(4, Infinity, this.getAttribute('theme') === 'paper') } }
    const seen = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(frame)
      before = 0
      if (e.isIntersecting && !still.matches) frame = requestAnimationFrame(tick)
      else redraw()
    })
    seen.observe(this)
    const resized = new ResizeObserver(() => { this.#state && this.#render(); redraw() })
    resized.observe(this)
    const clock = setInterval(() => this.#state && this.#words(), 15_000)
    this.#stops = [() => cancelAnimationFrame(frame), () => seen.disconnect(), () => resized.disconnect(), () => clearInterval(clock)]
    if (this.getAttribute('src') !== 'none') this.#connect()
  }

  disconnectedCallback() { for (const stop of this.#stops) stop() }

  #connect() {
    const base = new URL(this.getAttribute('src') || HERE, location.href)
    let ws, timer, tries = 0, over = false
    const start = () => {
      const url = new URL('/live', base)
      url.protocol = url.protocol.replace('http', 'ws')
      ws = new WebSocket(url)
      ws.onmessage = e => { tries = 0; this.update(JSON.parse(e.data)) }
      ws.onclose = () => { if (!over) timer = setTimeout(start, Math.min(60_000, 1000 * 2 ** tries++) * (.7 + Math.random() * .6)) }
    }
    start()
    this.#stops.push(() => { over = true; clearTimeout(timer); ws.close() })
  }

  /** Takes a whole state, or a later one holding only the days that changed. */
  update(state) {
    this.#skew = state.now - Date.now()
    this.#state = { ...state, days: { ...this.#state?.days, ...state.days } }
    this.#render()
    this.redraw()
  }

  // The relay says so, or we've heard nothing for too long ourselves.
  #live() { return this.#state.live && Date.now() + this.#skew - this.#state.seen < 100_000 }

  #render() {
    const s = this.#state
    const sums = totals(s)
    // The count climbs between two numbers that were both really reported, never past the last one.
    if (sums.all !== this.#to) {
      this.#from = this.#to && this.#live() ? this.#shown : sums.all
      this.#to = sums.all
      this.#began = performance.now()
    }
    this.#words(sums)
    this.#burner()
    this.#grid(sums)
  }

  #count(ms) {
    if (!this.#to) return
    const k = Math.min(1, Math.max(0, (ms - this.#began) / 45_000))
    const n = Math.round(this.#from + (this.#to - this.#from) * k)
    if (n === this.#shown && this.$('#total').textContent) return
    this.#shown = n
    this.$('#total').textContent = full(n)
  }

  #words(sums = totals(this.#state)) {
    const s = this.#state, live = this.#live(), agents = live ? s.agents : []
    const by = Object.groupBy(agents, a => a.tool)
    const helpers = agents.filter(a => a.helper).length
    const since = s.worked ? ago(s.now + (Date.now() + this.#skew - s.now) - s.worked) : null
    this.$('#agents').textContent = agents.length ? `${plural(agents.length, 'agent')} working right now` : live ? 'No agents working right now' : 'The computer is asleep'
    this.$('#which').textContent = agents.length
      ? Object.entries(by).map(([t, a]) => `${a.length} ${nameOf(t)}`).join(', ') + (helpers ? `, including ${plural(helpers, 'helper')} started by other agents` : '')
      : since ? `The last one finished ${since}` : 'Waiting for the first one'
    this.$('#today').textContent = sums.today ? `${short(sums.today)} today` : ''
    this.$('#fresh').textContent = sums.since
      ? `Since ${new Date(sums.since).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}. ${short(sums.fresh)} new, the rest re-read from cache.` : ''
    if (!live && this.flames.lit.length > 1) this.#burner()
  }

  #burner() {
    const agents = this.#live() ? this.#state.agents.slice(0, 24) : []
    const box = this.$('.fire'), width = box.clientWidth, high = width < 430 ? 130 : 156
    box.classList.toggle('idle', !agents.length)
    if (!agents.length) return this.flames.set([{ key: 'pilot', x: width / 2, h: 44, w: 8 }])
    // Agents of one tool stand together, with a gap before the next tool.
    const seats = []
    let at = 0
    agents.forEach((a, i) => { if (i) at += a.tool === agents[i - 1].tool ? 1 : 1.5; seats.push(at) })
    const pitch = Math.min(74, (width - 90) / Math.max(1, at)), left = (width - at * pitch) / 2
    const seen = {}
    this.flames.set(agents.map((a, i) => {
      const n = seen[a.tool] = (seen[a.tool] ?? 0) + 1
      // Pace spans thousands to millions of tokens a minute, so height follows its logarithm.
      const pace = Math.min(1, Math.max(0, (Math.log10(a.pace + 1) - 3.5) / 3))
      const h = high * (.46 + .42 * pace) * (a.helper ? .8 : 1)
      return { key: a.tool + n, x: left + seats[i] * pitch, h, w: Math.min(h * .19, pitch * .46) }
    }))
  }

  #grid(sums) {
    const tools = Object.entries(sums.tools).sort((a, b) => b[1] - a[1])
    if (this.#tool && !sums.tools[this.#tool]) this.#tool = undefined
    const row = this.$('.pick')
    const wanted = tools.length > 1 ? [[undefined, sums.all], ...tools] : []
    if (row.children.length !== wanted.length) {
      row.replaceChildren(...wanted.map(([tool]) => {
        const b = document.createElement('button')
        b.dataset.tool = tool ?? ''
        b.onclick = () => { this.#tool = tool; this.#render() }
        return b
      }))
    }
    row.hidden = !wanted.length
    for (const b of row.children) {
      const tool = b.dataset.tool
      b.setAttribute('aria-pressed', String((this.#tool ?? '') === tool))
      b.textContent = tool ? `${nameOf(tool)} ${short(sums.tools[tool])}` : 'All'
    }

    const narrow = this.clientWidth < 430
    const map = this.#map = heat(this.#state, { tool: this.#tool, weeks: narrow ? 20 : undefined })
    const pitch = 100, size = 82, top = 95 * (map.weeks / 26)
    const svg = this.$('svg')
    const make = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e }
    const W = map.weeks * pitch - (pitch - size), H = top + 7 * pitch - (pitch - size)
    if (this.#weeks !== map.weeks + map.cells[0].day + map.cells.length) {
      this.#weeks = map.weeks + map.cells[0].day + map.cells.length
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
      svg.replaceChildren(
        ...map.months.map(m => { const t = make('text', { x: m.week * pitch, y: top * .62, fill: 'var(--soft)' }); t.textContent = m.name; return t }),
        ...map.cells.map(c => make('rect', { x: c.week * pitch, y: top + c.row * pitch, width: size, height: size, rx: 16 })))
    }
    const scale = W / (svg.clientWidth || 528)
    for (const t of svg.querySelectorAll('text')) t.setAttribute('font-size', 12.5 * scale)
    this.rects = svg.querySelectorAll('rect')
    map.cells.forEach((c, i) => this.rects[i].setAttribute('class', `l${c.level}${i === this.#picked ? ' on' : ''}`))
    this.rects.forEach(r => r.style.setProperty('stroke-width', 1.5 * scale))
    const best = map.cells.reduce((a, b) => (b.n > a.n ? b : a))
    const active = map.cells.filter(c => c.n).length
    svg.setAttribute('aria-label', `Tokens per day. ${plural(active, 'active day')}. The biggest was ${this.#say(best)}. Use the arrow keys to read each day.`)
    this.#pick(this.#picked, best)
  }

  #say(c) {
    const day = new Date(c.day).toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    return `${day}: ${c.n ? `${short(c.n)} tokens` : 'none'}`
  }

  #pick(i, best) {
    if (!this.#map) return
    if (this.#picked != null) this.rects[this.#picked]?.classList.remove('on')
    this.#picked = i ?? null
    if (i != null) this.rects[i]?.classList.add('on')
    best ??= this.#map.cells.reduce((a, b) => (b.n > a.n ? b : a))
    const c = this.#map.cells[i]
    this.$('#read').textContent = c ? this.#say(c) : best.n ? `Biggest day: ${this.#say(best).replace(':', ',')}` : ''
  }

  #point(e) {
    if (!this.#map) return
    const r = this.$('svg').getBoundingClientRect(), pitch = r.width / (this.#map.weeks - .18)
    const week = Math.floor((e.clientX - r.left) / pitch), row = Math.floor((e.clientY - (r.bottom - 6.82 * pitch)) / pitch)
    const i = row < 0 || row > 6 ? -1 : week * 7 + row
    this.#pick(this.#map.cells[i] ? i : null)
  }
}

customElements.get('pilot-light') ?? customElements.define('pilot-light', PilotLight)
