// <head-count src="https://your-relay"></head-count>
// Whatever the relay sends is shown as text and numbers, never run or parsed as HTML.
import { heat, nameOf, short, totals } from './heat.js'

const HERE = new URL('.', import.meta.url).origin
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`
const date = (day, options) => new Date(day).toLocaleDateString('en', { timeZone: 'UTC', ...options })
const make = (tag, props) => Object.assign(document.createElement(tag), props)

function ago(ms) {
  const m = Math.round(ms / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${plural(m, 'minute')} ago`
  if (m < 36 * 60) return `${plural(Math.round(m / 60), 'hour')} ago`
  return `${plural(Math.round(m / 1440), 'day')} ago`
}

// One accent does everything: the living dots and the four strengths of a day.
const css = `
:host { --accent:light-dark(#0071e3,#2997ff); --soft:light-dark(#6e6e73,#98989d); --empty:light-dark(#f0f0f3,#1f1f22);
  display:block; container-type:inline-size; text-align:left; font-size:17px; line-height:1.4; font-variant-numeric:tabular-nums; }
* { box-sizing:border-box; margin:0; }
.now { display:flex; align-items:center; flex-wrap:wrap; gap:6px 12px; min-height:24px; }
.dots { display:flex; flex-wrap:wrap; gap:6px; }
.dots i { width:12px; height:12px; border-radius:50%; background:var(--accent); animation:breathe var(--t) ease-in-out infinite, arrive .5s cubic-bezier(.2,1.6,.4,1); }
.dots.idle i { background:none; border:1.5px solid var(--soft); animation:none; opacity:.6; }
@keyframes breathe { 50% { opacity:.35; } }
@keyframes arrive { from { transform:scale(0); } }
.total { margin-top:14px; font-size:min(70px,12.1cqi); line-height:1.05; font-weight:600; letter-spacing:-.035em; white-space:nowrap; font-family:var(--headcount-display,inherit); }
.soft { color:var(--soft); }
.caption { margin-top:6px; min-height:1.4em; }
.map { display:grid; grid-auto-flow:column; grid-template-rows:repeat(7,auto); grid-auto-columns:1fr; gap:min(4px,.8cqi); margin-top:32px; touch-action:pan-y; cursor:default; }
.map i { aspect-ratio:1; border-radius:28%; background:var(--empty); transition:background .3s; }
.map .lx { opacity:.5; }
.map .l1 { background:color-mix(in oklab,var(--accent) 22%,var(--empty)); }
.map .l2 { background:color-mix(in oklab,var(--accent) 48%,var(--empty)); }
.map .l3 { background:color-mix(in oklab,var(--accent) 74%,var(--empty)); }
.map .l4 { background:var(--accent); }
.map .on { outline:2px solid currentColor; outline-offset:1px; }
.months { position:relative; height:18px; margin-top:8px; font-size:13px; }
.months span { position:absolute; }
.tools { display:flex; flex-wrap:wrap; gap:0 24px; margin-top:20px; }
button { all:unset; cursor:pointer; padding:8px 0; color:var(--soft); transition:color .2s; }
button b { font-weight:500; color:light-dark(#1d1d1f,#f5f5f7); }
.tools.picked button:not([aria-pressed=true]) { opacity:.45; }
button:focus-visible, .map:focus-visible { outline:2px solid var(--accent); outline-offset:4px; border-radius:4px; }
.off { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
@media (prefers-reduced-motion:reduce) { * { animation:none !important; transition:none !important; } }
`

const html = `<style>${css}</style>
<section aria-label="AI usage">
  <p class="now"><span class="dots" aria-hidden="true"></span><span id="agents"></span></p>
  <p class="total" id="total"></p>
  <p class="soft caption" id="caption"></p>
  <div class="map" tabindex="0" role="img"></div>
  <div class="months soft" aria-hidden="true"></div>
  <div class="tools" role="group" aria-label="Show one tool"></div>
  <span class="off" id="say" aria-live="polite"></span>
</section>`

class HeadCount extends HTMLElement {
  #state; #skew = 0; #sums; #map; #tool; #picked = null; #weeks; #lost = 0
  #shown = 0; #from = 0; #to = 0; #began = 0; #stops = []

  connectedCallback() {
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' })
    root.innerHTML = html
    this.$ = s => root.querySelector(s)
    this.#weeks = null
    const map = this.$('.map')
    const point = e => {
      const i = [...map.children].indexOf(root.elementFromPoint(e.clientX, e.clientY))
      if (i >= 0) this.#pick(i)
    }
    map.addEventListener('pointermove', point)
    map.addEventListener('pointerdown', point)
    map.addEventListener('pointerleave', () => this.#pick(null))
    map.addEventListener('blur', () => this.#pick(null))
    map.addEventListener('keydown', e => {
      const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key]
      if (!step || !this.#map) return
      e.preventDefault()
      const last = this.#map.cells.length - 1
      this.#pick(Math.min(last, Math.max(0, this.#picked == null ? last : this.#picked + step)))
      this.$('#say').textContent = `${this.$('#total').textContent} ${this.$('#caption').textContent}`
    })
    const resized = new ResizeObserver(() => this.#state && this.#render())
    resized.observe(this)
    const clock = setInterval(() => this.#state && this.#now(), 15_000)
    const count = setInterval(() => this.#count(), 100)
    this.#stops = [() => resized.disconnect(), () => clearInterval(clock), () => clearInterval(count)]
    if (this.getAttribute('src') !== 'none') this.#connect()
  }

  disconnectedCallback() { for (const stop of this.#stops) stop() }

  #connect() {
    const base = new URL(this.getAttribute('src') || HERE, location.href) // src, when the script is hosted elsewhere
    let ws, timer, tries = 0, over = false
    const start = () => {
      const url = new URL('/live', base)
      url.protocol = url.protocol.replace('http', 'ws')
      ws = new WebSocket(url)
      ws.onmessage = e => { tries = 0; this.#lost = 0; this.update(JSON.parse(e.data)) }
      ws.onclose = () => { this.#lost ||= Date.now(); if (!over) timer = setTimeout(start, Math.min(60_000, 1000 * 2 ** tries++) * (.7 + Math.random() * .6)) }
    }
    start()
    this.#stops.push(() => { over = true; clearTimeout(timer); ws.close() })
  }

  /** Takes a whole state, or a later one holding only the days that changed. */
  update(state) {
    this.#skew = state.now - Date.now()
    this.#state = { ...state, days: state.part ? { ...this.#state?.days, ...state.days } : state.days }
    this.#render()
  }

  // Without a connection we can't say what's working now, only what was.
  #live() { return !this.#state.delay && (!this.#lost || Date.now() - this.#lost < 60_000) }

  #render() {
    this.#sums = totals(this.#state)
    // The count climbs between two numbers that were both really reported, never past the last one.
    if (this.#sums.fresh !== this.#to) {
      this.#from = this.#to && this.#live() ? this.#shown : this.#sums.fresh
      this.#to = this.#sums.fresh
      this.#began = performance.now()
    }
    this.#now()
    this.#tools()
    this.#days()
    this.#headline()
  }

  #now() {
    const s = this.#state, live = this.#live(), agents = live ? s.agents : []
    const dots = this.$('.dots')
    dots.classList.toggle('idle', !agents.length)
    const last = !live && s.agents.length ? { n: s.agents.length, at: s.at } : s.last
    const n = Math.min(agents.length || last?.n || 1, 40)
    while (dots.children.length > n) dots.lastChild.remove()
    while (dots.children.length < n) dots.append(make('i', {}))
    // Each dot breathes at its agent's pace: 3.6 seconds when slow, 1.2 when racing.
    agents.slice(0, n).forEach((a, i) => {
      const t = `${(3.6 - 2.4 * Math.min(1, Math.max(0, (Math.log10(a.pace + 1) - 3.5) / 3))).toFixed(1)}s`
      if (dots.children[i].style.getPropertyValue('--t') !== t) dots.children[i].style.setProperty('--t', t)
    })
    this.$('#agents').textContent = agents.length ? `${plural(agents.length, 'agent')} working now`
      : last ? `${plural(last.n, 'agent')}, ${ago(Date.now() + this.#skew - last.at)}` : 'No agents yet'
  }

  // One headline for whatever you're looking at: everything, one tool, or one day.
  #headline() {
    const c = this.#map.cells[this.#picked], s = this.#sums, who = this.#tool ? `${nameOf(this.#tool)} ` : ''
    const n = c ? c.n : this.#tool ? s.tools[this.#tool] : this.#shown
    this.$('#total').textContent = n.toLocaleString('en-US')
    this.$('#caption').textContent = c ? `new ${who}tokens on ${date(c.day, { weekday: 'long', month: 'long', day: 'numeric' })}`
      : !s.since ? 'new tokens'
      : this.#tool ? `new ${who}tokens since ${date(s.first[this.#tool], { month: 'long', day: 'numeric' })}`
      : `new tokens since ${date(s.since, { month: 'long', day: 'numeric' })}. ${short(s.all)} with cache. Self-reported.`
  }

  #count() {
    const k = Math.min(1, (performance.now() - this.#began) / 45_000)
    const n = Math.round(this.#from + (this.#to - this.#from) * k)
    if (n === this.#shown || !this.#map) return
    this.#shown = n
    if (this.#picked == null && !this.#tool) this.#headline()
  }

  #tools() {
    const tools = Object.entries(this.#sums.tools).sort((a, b) => b[1] - a[1])
    const row = this.$('.tools')
    row.hidden = tools.length < 2
    if (row.hidden || !this.#sums.tools[this.#tool]) this.#tool = undefined
    if (row.children.length !== tools.length) {
      row.replaceChildren(...tools.map(() => {
        const b = make('button', { onclick: () => { this.#tool = this.#tool === b.dataset.tool ? undefined : b.dataset.tool; this.#render() } })
        b.append(make('b', {}), ' ', make('span', {}))
        return b
      }))
    }
    tools.forEach(([tool, n], i) => {
      const b = row.children[i]
      b.dataset.tool = tool
      b.setAttribute('aria-pressed', String(tool === this.#tool))
      b.firstChild.textContent = nameOf(tool)
      b.lastChild.textContent = short(n)
    })
    row.classList.toggle('picked', !!this.#tool)
  }

  #days() {
    const map = this.#map = heat(this.#state, { tool: this.#tool, weeks: this.clientWidth < 430 ? 20 : undefined })
    const box = this.$('.map'), id = map.cells[0].day + map.cells.length
    if (this.#weeks !== id) {
      this.#weeks = id
      this.#picked = null
      box.replaceChildren(...map.cells.map(() => make('i', {})))
      this.$('.months').replaceChildren(...map.months.map(m => {
        const span = make('span', { textContent: m.name })
        span.style.left = `${m.week / map.weeks * 100}%`
        return span
      }))
    }
    map.cells.forEach((c, i) => { box.children[i].className = `l${c.level}${i === this.#picked ? ' on' : ''}` })
    const best = map.cells.reduce((a, b) => (b.n > a.n ? b : a))
    box.setAttribute('aria-label', `New tokens per day. ${plural(map.cells.filter(c => c.n).length, 'active day')}, the biggest ${date(best.day, { month: 'long', day: 'numeric' })} with ${short(best.n)}. Use the arrow keys to read each day.`)
  }

  #pick(i) {
    if (!this.#map || i === this.#picked) return
    const cells = this.$('.map').children
    cells[this.#picked]?.classList.remove('on')
    this.#picked = i
    cells[i]?.classList.add('on')
    this.#headline()
  }
}

customElements.get('head-count') ?? customElements.define('head-count', HeadCount)
