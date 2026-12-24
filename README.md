![Headcount: five golden dragons raise their heads from a deep blue wall](art/banner.jpg)

# Headcount

A live widget for your website that shows how much AI you use.

- **One dot for every agent working right now**, breathing faster the more tokens it gets through.
- **Every token you've used**, climbing while you work.
- **A heat map of your days.** Move over it and the headline becomes that day. Tap a tool to see it alone.

The numbers are self-reported: they come from your own tools, and nobody checks them. They show how much you use AI, not what you made with it, so please don't rank people by them.

![The widget with made-up numbers: five dots for five working agents, a large token count and a heat map](art/widget.jpg)

Nothing runs in the background. Claude Code and Codex can already report their own usage, so Headcount points them at a small relay on your Cloudflare account and adds up what they say.

## Set it up

This repo is instructions your agent will follow, so check that you're on github.com/ShriKaranHanda/headcount and not a copy.

Tell your agent:

> Clone github.com/ShriKaranHanda/headcount, follow its README to set it up, and add the widget to my site.

Or do it yourself. You need Node 22 or later and a Cloudflare account; the free plan is enough for a personal site.

```sh
git clone https://github.com/ShriKaranHanda/headcount && cd headcount
npm ci --ignore-scripts
npm run setup
```

That puts up the relay, sends the token history already on your computer, connects Claude Code and Codex, and prints the relay's address. `npm run setup -- plan` says what it will do without doing it.

Then copy `widget/headcount.js` and `widget/heat.js` into your site, side by side, and add:

```html
<script type="module" src="headcount.js"></script>
<head-count src="https://headcount.you.workers.dev"></head-count>
```

Hosting the script yourself means nobody can change what runs on your site, even if they get into your relay. If you'd rather have it update itself, load `https://headcount.you.workers.dev/headcount.js` instead.

If Cloudflare asks you to sign in, run `npx wrangler login` once, in this folder. Agents: a person has to approve that in their browser.

Sessions you start afterwards will show. Setup is safe to run again: it updates the relay and sends any history it's missing.

- **Claude's cloud sessions:** setup also prints a few variables to add to your cloud environment at claude.ai/code. Anyone who can use that environment can read them, so only do this in one that's yours alone.
- **Another computer:** run `HEADCOUNT_KEY=... npm run setup -- join https://headcount.you.workers.dev`. The key is in `~/.headcount/config.json` on the first.
- **Undo:** `npm run setup -- undo`.

For a GitHub README, use the image: `![AI usage](https://headcount.you.workers.dev/card.svg)`.

## Make it yours

It takes its looks from your page. Text is the size, font and colour of the text around it. The number is a real `h2`, so it matches your other headings. The heat map's squares are sized to your text, and it shows as many weeks as fit, up to a year. To adjust it:

```css
head-count { zoom: 1.2; }              /* everything, 20% bigger */
head-count h2 { font-size: 3rem; }     /* just the number */
head-count { --accent: #1318db; }      /* the dots and the heat map */
```

If your CSS strips the style from headings, as Tailwind does, give the number a size yourself.

## What gets sent, and what's public

Claude Code and Codex send their telemetry straight to your relay, not to us. It includes token counts, times, session ids, model and tool names, and your account email. It doesn't include prompts, replies, code or commands, unless you turned those on yourself. [The relay](relay/src/events.js) reads the counts, times and ids and drops the rest.

Your page and `/state` are public. Anyone can see each day's total per tool, and how many agents are working at this moment, which also shows roughly when you're at work. To blur that, run `npm run setup -- delay 60`, and everything public runs an hour behind.

The key that lets your tools report is stored in `~/.headcount/config.json` and in the Claude Code and Codex settings files. Someone who gets it can't read anything, but can add false numbers. If that happens:

```sh
npm run setup -- new-key          # the old key stops working
npm run setup -- sources          # who has reported, and their biggest days
npm run setup -- forget <source>  # remove one, or add a date to remove one day
npm run setup                     # send this computer's own history again
```

A day whose logs are already gone from your computer can't be sent again, so forget single days where you can.

Public reads are limited per visitor and cached for a few seconds. A determined flood can still use up Cloudflare's free daily requests, and the widget then waits until midnight UTC. If that matters to you, put the relay on your own domain, with a Cloudflare rate limiting rule in front.

## How it counts

- **Tokens** are input, output, cache writes and cache reads. Agents re-read their context on every step, so most of any total is cache reads.
- **History** comes from the logs on your computer, counted once by [ccusage](https://github.com/ccusage/ccusage). That covers the 20 tools it reads, Gemini, Antigravity, Grok and Copilot among them. Live reporting covers Claude Code and Codex.
- **Working** is worked out from what an agent did last. It stops about 20 seconds after its final answer, or after a request fails. A long command keeps it going for up to 30 minutes.
- **Subagents count,** each as one agent. A Claude agent also counts while it waits for its subagents. A Codex agent doesn't say it's waiting, so after 20 seconds only its subagents count until it carries on.
- **Above 20,** the widget says "20+ agents", and the relay doesn't publish the exact number.
- **When nothing is working,** the widget shows the most agents that last worked together, and how long ago.
- **Not counted:** the Claude and ChatGPT apps' ordinary chats, and Codex cloud tasks.

## What it can't promise

- **That a number is true.** Anyone who runs their own relay can send it anything.
- **That it stays up in a flood.** See above.
- **That the tools won't change.** Live counts use Claude Code's and Codex's telemetry, and history uses their logs through ccusage. If a tool changes either, counts can stop until this is updated.
- **That dependencies are safe forever.** There are two, ccusage and Cloudflare's wrangler, at exact versions with checksums in `package-lock.json`. They run only when you run setup.

## Work on it

`npm run demo` shows the widget with made-up numbers at http://localhost:4173. `npm test` runs the checks.

MIT
