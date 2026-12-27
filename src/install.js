// Runs before setup, so that setup is one command: checks Node, and fetches ccusage and wrangler if they're missing.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const have = (name, version) => { try { return json(`../node_modules/${name}/package.json`).version === version } catch { return false } }

if (parseInt(process.versions.node) < 22) {
  console.error(`gents needs Node 22 or later, and this is ${process.versions.node}. Get it from nodejs.org, then run this again.`)
  process.exit(1)
}
if (!Object.entries(json('../package.json').dependencies).every(([name, version]) => have(name, version))) {
  console.log('Fetching what setup needs. This takes a minute the first time.')
  const windows = process.platform === 'win32' // npm is a script there, which only a shell can start
  const r = spawnSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'inherit', shell: windows })
  if (r.status !== 0) process.exit(1)
}
