// Asks the computer's own scheduler to run "setup.js sync" every five minutes: launchd on a Mac, systemd on Linux.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const NAME = 'com.github.shrikaranhanda.gents'
const script = join(dirname(fileURLToPath(import.meta.url)), 'setup.js')
const run = (...args) => spawnSync(args[0], args.slice(1), { stdio: 'ignore' }).status === 0
const wait = ms => new Promise(r => setTimeout(r, ms))

// The scheduler starts with none of your shell's settings, so pass on the ones that say where logs are.
const passed = ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'GENTS_HOME', 'COPILOT_HOME', 'ZCODE_HOME', 'CDSH_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME']
const settings = () => Object.fromEntries(passed.filter(k => process.env[k]).map(k => [k, process.env[k]]))

/** Homebrew's real path to Node changes with every update. The link on the PATH doesn't. */
function node() {
  const real = realpathSync(process.execPath)
  return (process.env.PATH ?? '').split(delimiter).filter(d => d.startsWith('/') && !d.includes('node_modules')).map(d => join(d, 'node'))
    .find(p => p !== real && existsSync(p) && realpathSync(p) === real) ?? process.execPath
}

export function plist({ node, script, env }) {
  const s = x => `<string>${x.replace(/[&<>]/g, c => `&#${c.charCodeAt()};`)}</string>`
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key>${s(NAME)}
  <key>ProgramArguments</key><array>${[node, script, 'sync'].map(s).join('')}</array>
  <key>EnvironmentVariables</key><dict>${Object.entries(env).map(([k, v]) => `<key>${k}</key>${s(v)}`).join('')}</dict>
  <key>StartInterval</key><integer>300</integer>
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Background</string>
</dict></plist>
`
}

export function units({ node, script, env }) {
  const q = x => `"${x.replace(/["\\]/g, '\\$&').replaceAll('%', '%%')}"`
  return {
    'gents.service': `[Unit]
Description=Send gents the token counts it is missing

[Service]
Type=oneshot
Nice=10
${Object.entries(env).map(([k, v]) => `Environment=${q(`${k}=${v}`)}\n`).join('')}ExecStart=${[node, script].map(x => q(x).replaceAll('$', '$$$$')).join(' ')} sync
`,
    'gents.timer': `[Unit]
Description=Run gents every five minutes

[Timer]
OnActiveSec=1
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
`,
  }
}

const mac = () => join(homedir(), 'Library/LaunchAgents', `${NAME}.plist`)
const linux = () => join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'systemd/user')

/** Returns whether it's running. Safe to repeat: it replaces the old schedule. */
export async function schedule() {
  const what = { node: node(), script, env: settings() }
  if (process.platform === 'darwin') {
    mkdirSync(dirname(mac()), { recursive: true })
    writeFileSync(mac(), plist(what))
    const me = `gui/${process.getuid()}`
    run('launchctl', 'bootout', `${me}/${NAME}`)
    // The old one can take a moment to go, and until then the new one is refused.
    for (let i = 0; i < 6; i++) {
      if (run('launchctl', 'bootstrap', me, mac())) return true
      await wait(500)
    }
  } else if (process.platform === 'linux') {
    if (!run('systemctl', '--user', 'show-environment')) return false
    mkdirSync(linux(), { recursive: true })
    for (const [name, text] of Object.entries(units(what))) writeFileSync(join(linux(), name), text)
    if (run('systemctl', '--user', 'daemon-reload') && run('systemctl', '--user', 'enable', 'gents.timer') && run('systemctl', '--user', 'restart', 'gents.timer')) return true
  }
  unschedule()
  return false
}

export function unschedule() {
  if (process.platform === 'darwin' && existsSync(mac())) {
    run('launchctl', 'bootout', `gui/${process.getuid()}/${NAME}`)
    rmSync(mac())
  }
  if (process.platform === 'linux' && existsSync(join(linux(), 'gents.timer'))) {
    run('systemctl', '--user', 'disable', '--now', 'gents.timer')
    for (const name of ['gents.timer', 'gents.service']) rmSync(join(linux(), name), { force: true })
    run('systemctl', '--user', 'daemon-reload')
  }
}

export const scheduled = () => existsSync(process.platform === 'darwin' ? mac() : join(linux(), 'gents.timer'))
