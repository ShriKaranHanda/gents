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
const worker = (tool, i) => ({ tool, pace: Math.round(10 ** (4 + ((i * 7) % 5) / 2)) })
const crowd = n => Array.from({ length: n }, (_, i) => worker(i < n * .6 ? 'claude' : 'codex', i))
const show = (widget, agents) => {
  const now = Date.now()
  const cost = Object.fromEntries(Object.entries(days).map(([d, t]) => [d, { claude: t.claude * 45e-8, codex: t.codex * 9e-7 }]))
  widget.update({ v: 5, now, at: now, last: { n: 3, at: now - 18e6 }, today, agents, days, cost })
}

// The first widget lives: agents start and finish every few seconds, and the total climbs as they work.
customElements.whenDefined('a-gents').then(() => {
  const [first, ...rest] = document.querySelectorAll('a-gents')
  rest.forEach((widget, i) => show(widget, crowd([3, 4, 2][i])))
  const most = innerWidth < 700 ? 5 : 8 // what fits on one line
  let agents = crowd(5), made = 5
  show(first, agents)
  const work = () => {
    if (!document.hidden) {
      const more = agents.length < 3 || (agents.length < most && Math.random() < .5)
      if (more) agents = [...agents, worker(Math.random() < .6 ? 'claude' : 'codex', made++)]
      else {
        const gone = Math.floor(Math.random() * agents.length)
        agents = agents.filter((_, i) => i !== gone)
      }
      for (const { tool } of agents) days[today][tool] += Math.round(3e6 + Math.random() * 4e6)
      show(first, agents)
    }
    setTimeout(work, 3500 + Math.random() * 4000)
  }
  setTimeout(work, 1500)
})

// ---- The dragon ----
// The pictures stay unless WebGL works. Then one canvas draws the dragon behind the card, and a
// second copies the part of it that comes round in front.
const still = matchMedia('(prefers-reduced-motion: reduce)')
const W = 1000, H = 1080, R = 37, FRONT = [700, 620] // in the picture's own pixels
const route = document.createElementNS('http://www.w3.org/2000/svg', 'path')
route.setAttribute('d', 'M1300 500C1150 560 960 650 895 760C840 860 800 960 620 1000C440 1040 210 1040 190 890C170 740 330 690 520 590C740 480 880 420 850 300C825 200 740 185 660 185C580 185 520 210 440 235')

async function wake() {
  const { createDragons } = await import('./dragon/dragon.js')
  const [behind, before] = document.querySelectorAll('img.dragon'), stage = behind.parentNode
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
    return [{ path: u => { const [x, y] = at(u); return { x: x * k, y: y * k, z: 0 } }, head: long - 3 * R + 12 * Math.sin((time - 40) * .35), tiny: 3, r: R * k, time, gold: [1.7, 1.5, .8], bold: 1.15 }]
  })
  if (!dragons) { back.remove(); front.remove(); return }
  const pen = front.getContext('2d')
  const draw = () => {
    dragons.render()
    if (front.width !== back.width || front.height !== back.height) { front.width = back.width; front.height = back.height }
    const k = back.width / W, x = Math.round(FRONT[0] * k), y = Math.round(FRONT[1] * k), w = back.width - x, h = back.height - y
    pen.clearRect(0, 0, front.width, front.height)
    pen.drawImage(back, x, y, w, h, x, y, w, h)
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
