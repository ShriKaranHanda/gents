// Puts the website together in dist/: the page, the widget it shows, and its address.
//   SITE=your.domain node website/build.js
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { brand } from '../widget/heat.js'

const here = new URL('./', import.meta.url), dist = new URL('dist/', here)
const site = process.env.SITE ?? 'gents.example'
rmSync(dist, { recursive: true, force: true })
cpSync(new URL('public/', here), dist, { recursive: true })
for (const file of ['gents.js', 'heat.js']) cpSync(new URL(`../widget/${file}`, here), new URL(file, dist))
for (const file of ['index.html', 'setup.md', 'llms.txt']) {
  const url = new URL(file, dist)
  writeFileSync(url, readFileSync(url, 'utf8').replaceAll('{{site}}', site).replaceAll('{{logo}}', brand.d))
}
console.log(`website/dist is ready for ${site}`)
