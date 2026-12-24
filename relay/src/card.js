// The same picture as an image, for places that only take images, like a GitHub README.
import { heat, nameOf, short, totals } from '../../widget/heat.js'

const shade = { x: '#0d1030', 0: '#181b3b', 1: '#232da6', 2: '#3250f2', 3: '#6f9bff', 4: '#d9ecff' }

export function card(state) {
  const s = { ...state, today: state.today ?? new Date(state.now).toISOString().slice(0, 10) }
  const map = heat(s, { weeks: 53 }), sums = totals(s), n = s.agents.length
  const flames = (n ? s.agents.slice(0, 16) : [0]).map((_, i, all) => {
    const x = 696 - (all.length - 1 - i) * 19, k = n ? 1 : .55
    return `<g transform="translate(${x} 66) scale(${k})"><g>
<path d="M0 0C-9 0-9-13-5-20C-3-25-1-29 1-37C3-29 9-22 8-12C8-4 5 0 0 0Z" fill="url(#f)"/><path d="M0 0C-5 0-5-8 0-17C5-8 5 0 0 0Z" fill="#d9ecff" opacity=".9"/>
<animateTransform attributeName="transform" type="scale" values="1 1;.94 1.1;1.03 .95;1 1" dur="${1.1 + (i % 4) * .17}s" repeatCount="indefinite"/></g></g>`
  }).join('')
  const cells = map.cells.map(c => `<rect x="${24 + c.week * 12.8}" y="${116 + c.row * 12.8}" width="10.4" height="10.4" rx="2.2" fill="${shade[c.level]}"/>`).join('')
  const tools = Object.entries(sums.tools).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, x]) => `${nameOf(t)} ${short(x)}`).join('   ')
  const title = `${sums.all.toLocaleString('en-US')} tokens`
  const now = n ? `${n} agent${n === 1 ? '' : 's'} working right now` : s.live ? 'No agents working right now' : 'The computer is asleep'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 724 246" width="724" height="246" role="img" aria-label="${now}. ${title}." font-family="-apple-system,Segoe UI,Helvetica,Arial,sans-serif">
<defs><linearGradient id="f" x1="0" y1="1" x2="0" y2="0"><stop stop-color="#5f9bff"/><stop offset=".5" stop-color="#2436f5"/><stop offset="1" stop-color="#6a48ff" stop-opacity=".35"/></linearGradient></defs>
<rect width="724" height="246" rx="12" fill="#090b26"/><text x="24" y="47" font-size="24" font-weight="600" fill="#f3f6ff">${title}</text>
<text x="24" y="72" font-size="14" fill="#a3abd6">${now}</text>${flames}${cells}
<text x="24" y="228" font-size="13" fill="#a3abd6" xml:space="preserve">${tools}</text></svg>`
}
