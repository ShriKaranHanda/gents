// ---- Copy the sentence ----
for (const button of document.querySelectorAll('.say')) {
  const words = button.querySelector('span'), hint = document.querySelector('.hint'), said = hint.textContent
  let timer
  button.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(words.textContent) } catch { getSelection().selectAllChildren(words); return }
    button.classList.add('done')
    hint.textContent = 'Copied. Paste it into Claude Code or Codex.'
    clearTimeout(timer)
    timer = setTimeout(() => { button.classList.remove('done'); hint.textContent = said }, 4000)
  })
}

// ---- Made-up numbers for the widgets ----
const today = new Date().toLocaleDateString('en-CA'), days = {}
let seed = 7
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
for (let i = 0; i < 300; i++) {
  const day = new Date(Date.parse(today) - i * 864e5).toISOString().slice(0, 10)
  const burst = random() ** 4 * 7e8 * (.4 + Math.sin(i / 23) ** 2)
  if (random() > .22) days[day] = { claude: Math.round(burst), codex: Math.round(burst * random()) }
}
days[today] = { claude: 124000000, codex: 36000000 }
const PRICE = { claude: 1e-6, codex: 9e-7 } // dollars a token
const worth = Object.values(days).reduce((sum, t) => sum + t.claude * PRICE.claude + t.codex * PRICE.codex, 0)
for (const t of Object.values(days)) for (const tool in t) t[tool] = Math.round(t[tool] * 495e3 / worth)
const worker = (tool, i) => ({ tool, pace: Math.round(10 ** (4 + ((i * 7) % 5) / 2)) })
const crowd = n => Array.from({ length: n }, (_, i) => worker(i < n * .6 ? 'claude' : 'codex', i))
const show = (widget, agents) => {
  const now = Date.now()
  const cost = Object.fromEntries(Object.entries(days).map(([d, t]) => [d, { claude: t.claude * PRICE.claude, codex: t.codex * PRICE.codex }]))
  widget.update({ v: 5, now, at: now, last: { n: 3, at: now - 18e6 }, today, agents, days, cost })
}

// The first widget lives. It opens with 17 agents and climbs to 20+, then they come and go. Together they
// take the total from $495,000 to $500,000 in about 45 seconds, and on from there. The widget
// spreads each report over 45 seconds, so the first one holds that much, and the count runs at full pace at once.
const FEWEST = 19, MOST = 25, EACH = 5000 / 45 / 20 // dollars an agent gets through in a second
customElements.whenDefined('a-gents').then(() => {
  const [first, ...rest] = document.querySelectorAll('a-gents')
  rest.forEach((widget, i) => show(widget, crowd([3, 4, 2][i])))
  let agents = crowd(17), made = agents.length, climbing = true, last = Date.now() - 45e3
  const spend = () => {
    const now = Date.now(), seconds = Math.min(45, (now - last) / 1000)
    last = now
    for (const { tool } of agents) days[today][tool] += Math.round(EACH / PRICE[tool] * seconds * (.8 + Math.random() * .4))
    show(first, agents)
  }
  show(first, agents)
  spend() // so the dollars move from the first moment
  const work = () => {
    if (!document.hidden) {
      if (agents.length > 21) climbing = false
      const more = climbing || agents.length <= FEWEST || (agents.length < MOST && Math.random() < .55)
      if (more) agents = [...agents, worker(Math.random() < .6 ? 'claude' : 'codex', made++)]
      else {
        const gone = Math.floor(Math.random() * agents.length)
        agents = agents.filter((_, i) => i !== gone)
      }
      spend()
    }
    setTimeout(work, climbing ? 1700 : 2000 + Math.random() * 2500)
  }
  setTimeout(work, 1000)
})

// ---- The dragon ----
// The pictures stay unless WebGL works. Then one canvas draws the dragon behind the card, and a
// second copies the part of it that comes round in front.
const still = matchMedia('(prefers-reduced-motion: reduce)')
// The card is taller where its lines wrap, so the dragon's lower half drops to stay just under it.
const W = 1000, R = 37, CARD = 933 // in the picture's own pixels; CARD is where the card's bottom edge was drawn
const stage = document.querySelector('.stage'), card = stage.querySelector('.card')
let drop = 0
const lower = y => y + drop * Math.min(1, Math.max(0, (y - 350) / (CARD - 350)))
const fit = () => {
  const k = stage.clientWidth / W, top = stage.querySelector('.dragon').offsetTop
  drop = Math.max(0, (card.offsetTop + card.offsetHeight - top) / k - CARD)
  stage.style.setProperty('--drop', drop.toFixed(1))
  stage.style.marginBottom = `${drop * k}px`
}
new ResizeObserver(fit).observe(card)
const route = document.createElementNS('http://www.w3.org/2000/svg', 'path')
route.setAttribute('d', 'M1300 500C1150 560 960 650 895 760C840 860 800 960 620 1000C440 1040 210 1040 190 890C170 740 330 690 520 590C740 480 880 420 850 300C825 200 740 185 660 185C580 185 520 210 440 235')

async function wake() {
  const { createDragons } = await import('./dragon/dragon.js')
  const [behind, before] = document.querySelectorAll('img.dragon')
  const back = Object.assign(document.createElement('canvas'), { className: 'dragon' })
  const front = Object.assign(document.createElement('canvas'), { className: 'dragon front' })
  back.style.visibility = front.style.visibility = 'hidden'
  stage.append(back, front)
  const long = route.getTotalLength(), dots = []
  for (let d = 0; d <= long; d += 2) dots.push(route.getPointAtLength(d))
  const at = u => { // past either end it carries straight on
    const i = Math.min(dots.length - 2, Math.max(0, Math.floor(u / 2))), f = u / 2 - i, a = dots[i], b = dots[i + 1]
    return [a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f]
  }
  let time = 40
  const dragons = await createDragons(back, () => {
    const k = back.clientWidth / W
    return [{ path: u => { const [x, y] = at(u); return { x: x * k, y: lower(y) * k, z: 0 } }, head: long - 3 * R + 12 * Math.sin((time - 40) * .35), tiny: 3, r: R * k, time, gold: [1.7, 1.5, .8], bold: 1.15 }]
  })
  if (!dragons) { back.remove(); front.remove(); return }
  const pen = front.getContext('2d')
  const draw = () => {
    dragons.render()
    if (front.width !== back.width || front.height !== back.height) { front.width = back.width; front.height = back.height }
    pen.clearRect(0, 0, front.width, front.height)
    const k = back.width / W, split = Math.round(lower(850) * k)
    const copy = (left, y, end) => { const x = Math.round(left * k), w = back.width - x, h = end - y; pen.drawImage(back, x, y, w, h, x, y, w, h) }
    copy(700, Math.round(lower(600) * k), split) // the tuft
    copy(560, split, back.height) // and the tail, from before it reaches the card
  }
  draw()
  back.style.visibility = front.style.visibility = ''
  behind.remove(); before.remove()

  let seen = true, moving = false, last = 0, tick = 0, drew = false
  const swim = now => {
    moving = seen && !document.hidden && !still.matches
    if (!moving) { tick = 0; return }
    requestAnimationFrame(swim)
    if (tick) dragons.pace(now - tick, drew)
    tick = now
    drew = now - last >= 30 // a restful 30 frames a second
    if (!drew) return
    time += Math.min(now - last, 60) / 1000
    last = now
    draw()
  }
  const go = () => { if (!moving) { moving = true; requestAnimationFrame(swim) } }
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; go() }).observe(stage)
  document.addEventListener('visibilitychange', go)
  still.addEventListener('change', go)
  addEventListener('resize', draw)
}
if (!still.matches) wake().catch(() => {})
