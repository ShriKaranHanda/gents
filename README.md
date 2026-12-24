# Pilotlight

A live widget for your website that shows how much AI you use.

- **One flame for every agent working right now.** The more tokens it gets through, the taller it burns. When nothing is running, the pilot light stays on.
- **Every token you've used**, climbing while you work.
- **A heat map of your days**, for all your tools or one at a time.

It reads the logs Claude Code and Codex already keep on your computer. Token history also covers the other tools [ccusage](https://github.com/ccusage/ccusage) can read, including Gemini, Antigravity, Grok, OpenCode and Copilot.

## Set it up

You need Node 22 or later and a Cloudflare account. The free plan is enough for one person's site.

```sh
git clone https://github.com/ShriKaranHanda/pilotlight && cd pilotlight
npm install
node src/cli.js init
```

`init` puts a small relay on your Cloudflare account, starts a collector that survives restarts (macOS and Linux), and prints the two lines to paste into your page:

```html
<script type="module" src="https://pilotlight.you.workers.dev/pilotlight.js"></script>
<pilot-light></pilot-light>
```

More than one computer? On the next one, run `PILOTLIGHT_KEY=... node src/cli.js init https://pilotlight.you.workers.dev`. The key is in `~/.pilotlight/config.json` on the first. Their numbers are added together.

For a GitHub README, use the image: `![AI usage](https://pilotlight.you.workers.dev/card.svg)`.

## Make it yours

```css
pilot-light {
  --pilotlight-display: Georgia, serif; /* the two big lines */
  --pilotlight-font: system-ui;
  --pilotlight-radius: 8px;
}
```

Add `theme="paper"` for flames on a light page with no panel. The colours are custom properties too: `--ink`, `--soft`, `--panel` and `--h0` to `--h4`.

## What leaves your computer

Tool names, dates, token counts, and for each working agent its tool, its pace and whether another agent started it. That's all. No prompts, code, file paths, project names or session ids. `node src/cli.js show` prints exactly what gets sent, [one short function](src/payload.js) enforces it at both ends, and a test runs it on logs full of planted secrets.

What you do send is public: anyone can see it on your page.

## How it counts

- **Tokens** are input, output, cache writes and cache reads, counted by ccusage. Agents re-read their context on every step, so most of a big number is cache reads. The widget says how much is new.
- **History is kept for good** in `~/.pilotlight/ledger.json`. Claude Code deletes old logs, so a day here can go up but never down.
- **Working** means in the middle of a turn. An agent that has finished, or is waiting for your answer, doesn't count. Neither does one whose log has been silent for ten minutes, unless Claude Code itself says it's busy.
- **Only this computer's agents** are seen. Sessions that run in Claude's or Codex's cloud leave no logs here.
- If your computer sleeps, the page says so within about two minutes.

## Add a tool

If ccusage reads it, its tokens already show up. For its flames, add one entry to `tools` in [src/live.js](src/live.js): where its logs are, and how to tell from the last lines whether it's working.

## Work on it

`npm run demo` shows the widget with made-up numbers at http://localhost:4173. `npm test` runs the checks.

MIT
