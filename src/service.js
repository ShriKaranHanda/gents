// Keeps the collector running after a restart: launchd on macOS, systemd on Linux.
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, userInfo } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { home } from './ledger.js'

const cli = join(dirname(fileURLToPath(import.meta.url)), 'cli.js')
const mac = process.platform === 'darwin'
const label = 'dev.pilotlight.collector'
const file = mac
  ? join(homedir(), 'Library/LaunchAgents', `${label}.plist`)
  : join(homedir(), '.config/systemd/user/pilotlight.service')
const xml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const quiet = (cmd, args) => { try { execFileSync(cmd, args, { stdio: 'ignore' }) } catch { /* wasn't loaded */ } }

export function install() {
  if (process.platform === 'win32') throw new Error('Windows has no background service here yet. Keep `pilotlight run` open instead.')
  mkdirSync(dirname(file), { recursive: true })
  if (mac) {
    writeFileSync(file, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array><string>${xml(process.execPath)}</string><string>${xml(cli)}</string><string>run</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>LowPriorityIO</key><true/>
  <key>StandardOutPath</key><string>${xml(join(home(), 'collector.log'))}</string>
  <key>StandardErrorPath</key><string>${xml(join(home(), 'collector.log'))}</string>
</dict></plist>
`)
    quiet('launchctl', ['bootout', `gui/${userInfo().uid}/${label}`])
    execFileSync('launchctl', ['bootstrap', `gui/${userInfo().uid}`, file])
  } else {
    writeFileSync(file, `[Unit]\nDescription=Pilotlight collector\n\n[Service]\nExecStart="${process.execPath}" "${cli}" run\nRestart=always\nNice=10\n\n[Install]\nWantedBy=default.target\n`)
    execFileSync('systemctl', ['--user', 'daemon-reload'])
    execFileSync('systemctl', ['--user', 'enable', '--now', 'pilotlight'])
  }
  return file
}

export function uninstall() {
  if (mac) quiet('launchctl', ['bootout', `gui/${userInfo().uid}/${label}`])
  else quiet('systemctl', ['--user', 'disable', '--now', 'pilotlight'])
  rmSync(file, { force: true })
}
