# Pilotlight

A live widget for your website that shows how much AI you use.

- **One dot for every agent working right now**, breathing faster the more tokens it gets through.
- **Every token you've used**, climbing while you work.
- **A heat map of your days.** Move over it and the headline becomes that day. Tap a tool to see it alone.

Nothing runs in the background. Claude Code and Codex can already report their own usage, so Pilotlight points them at a small relay on your Cloudflare account and adds up what they say.

## Set it up

Tell your agent:

> Clone github.com/ShriKaranHanda/pilotlight, follow its README to set it up, and add the widget to my site.

Or do it yourself. You need Node 22 or later and a Cloudflare account; the free plan is enough for a personal site.

```sh
git clone https://github.com/ShriKaranHanda/pilotlight && cd pilotlight
npm ci
npm run setup
```

That puts up the relay, sends the token history already on your computer, connects Claude Code and Codex, and prints the two lines to paste into your page:

```html
<script type="module" src="https://pilotlight.you.workers.dev/pilotlight.js"></script>
<pilot-light></pilot-light>
```

If Cloudflare asks you to sign in, run `npx wrangler login` once, in this folder. Agents: a person has to approve that in their browser.

Sessions you start afterwards will show. Setup is safe to run again: it updates the relay and sends any history it's missing.

- **Claude's cloud sessions:** setup also prints a few variables to add to your cloud environment at claude.ai/code. Anyone who can use that environment can read them, so only do this in one that's yours alone.
- **Another computer:** run `PILOTLIGHT_KEY=... npm run setup -- join https://pilotlight.you.workers.dev`. The key is in `~/.pilotlight/config.json` on the first.
- **Undo:** `npm run setup -- undo`.

For a GitHub README, use the image: `![AI usage](https://pilotlight.you.workers.dev/card.svg)`.

## Make it yours

```css
pilot-light {
  --accent: #1318db; /* the dots and the heat map */
  --pilotlight-display: Georgia, serif; /* the big number */
}
```

It has no box of its own. It takes your page's font and text colour, and follows its `color-scheme` for light and dark.

## What gets sent, and what's public

Claude Code and Codex send their telemetry straight to your relay, not to us. It includes token counts, times, session ids, model and tool names, and your account email. It doesn't include prompts, replies, code or commands, unless you turned those on yourself. [The relay](relay/src/events.js) reads the counts, times and ids and drops the rest.

Your page and `/state` are public. Anyone can see each day's total per tool, and how many agents are working at this moment, which also shows roughly when you're at work. To blur that, run `npm run setup -- delay 60`, and everything public runs an hour behind.

The key that lets your tools report is stored in `~/.pilotlight/config.json` and in the Claude Code and Codex settings files. Someone who gets it can't read anything, but can add false numbers. If that happens:

```sh
npm run setup -- new-key          # the old key stops working
npm run setup -- sources          # who has reported, and their biggest days
npm run setup -- forget <source>  # remove one, or add a date to remove one day
npm run setup                     # send this computer's own history again
```

A day whose logs are already gone from your computer can't be sent again, so forget single days where you can.

Public reads are limited per visitor and cached for a few seconds. A determined flood can still use up Cloudflare's free daily requests, and the widget then waits until midnight UTC. If that matters to you, put the relay on your own domain, with a Cloudflare rate limiting rule in front.

## How it counts

- **Tokens** are input, output, cache writes and cache reads. Agents re-read their context on every step, so most of a big number is cache reads. The widget says how much is new.
- **History** comes from the logs on your computer, counted once by [ccusage](https://github.com/ccusage/ccusage). That covers the 20 tools it reads, Gemini, Antigravity, Grok and Copilot among them. Live reporting covers Claude Code and Codex.
- **Working** is worked out from what an agent did last. It stops about 20 seconds after its final answer. A long command keeps it going for up to 30 minutes.
- **When nothing is working,** the widget shows the most agents that last worked together, and how long ago.
- **Not counted:** the Claude and ChatGPT apps' ordinary chats, and Codex cloud tasks.

## Work on it

`npm run demo` shows the widget with made-up numbers at http://localhost:4173. `npm test` runs the checks.

MIT
