![gents: five golden dragons raise their heads from a deep blue wall](art/banner.jpg)

# gents

A live widget for your website that shows how much AI you use.

- **One dot for every agent working right now**, breathing faster the more tokens it gets through.
- **What your tokens would cost at API prices**, climbing while you work, with the token count in the small text. Or the other way round.
- **A heat map of your days.** Move over it and the headline becomes that day. Tap a tool to see it alone.

The numbers are self-reported: they come from your own tools, and nobody checks them. They show how much you use AI, not what you made with it, so please don't rank people by them.

![The widget with made-up numbers: five dots for five working agents, what the tokens would cost and a heat map](art/widget.jpg)

Nothing runs in the background. Claude Code and Codex can already report their own usage, so gents points them at a small relay on your Cloudflare account and adds up what they say.

## Set it up

This repo is instructions your agent will follow, so check that you're on github.com/ShriKaranHanda/gents and not a copy.

Tell your agent:

> Clone github.com/ShriKaranHanda/gents, follow its README to set it up, and add the widget to my site.

Or do it yourself. You need Node 22 or later and a Cloudflare account; the free plan is enough for a personal site.

```sh
git clone https://github.com/ShriKaranHanda/gents && cd gents
npm ci --ignore-scripts
npm run setup
```

That puts up the relay, sends the token history already on your computer, connects Claude Code and Codex, and prints the relay's address. `npm run setup -- plan` says what it will do without doing it.

Then copy `widget/gents.js` and `widget/heat.js` into your site, side by side, and add:

```html
<script type="module" src="gents.js"></script>
<a-gents src="https://gents.you.workers.dev"></a-gents>
```

Hosting the script yourself means nobody can change what runs on your site, even if they get into your relay. If you'd rather have it update itself, load `https://gents.you.workers.dev/gents.js` instead.

If Cloudflare asks you to sign in, run `npx wrangler login` once, in this folder. Agents: a person has to approve that in their browser.

Sessions you start afterwards will show. Setup is safe to run again: it updates the relay and sends any history it's missing.

- **Claude's cloud sessions:** run `npm run setup -- cloud`, and follow its two steps in your cloud environment's settings at claude.ai/code. For a project's threads, that's the environment picked in the project's settings. Anyone who can use the environment can use the key you add, but it can only add to your cloud numbers.
- **Another computer:** run `GENTS_KEY=... npm run setup -- join https://gents.you.workers.dev`. The key is in `~/.gents/config.json` on the first.
- **Undo:** `npm run setup -- undo`.

For a GitHub README, use the image: `[![AI usage](https://gents.you.workers.dev/card.svg)](https://github.com/ShriKaranHanda/gents)`.

## Make it match your site

Out of the box it takes its looks from the page. Text has the size, font and colour of the text around it. The number is a real `h2`, so it looks like your other headings. The heat map's squares are sized to your text, and it shows as many weeks as fit, up to a year. There's no box or background.

**Agents, do this after adding it:**

1. Put `<a-gents>` in the same container as the page's other sections, and give it the same space above and below as they have.
2. Set `--accent` to the site's main colour, using the site's own variable if it has one: `a-gents { --accent: var(--brand); }`. If the site has a dark theme, check the colour there too.
3. Compare the number with the page's section headings. If they aren't `h2`s, or the CSS strips the style from headings as Tailwind's does, style `a-gents h2` the way the site styles its headings.
4. If the site has square or very round corners, set `--radius` to suit.
5. Look at it beside the section next to it, on a wide screen and a phone, in light and dark. It should look no bigger or louder than its neighbours. Change only what looks wrong.

Everything below is ordinary CSS on `a-gents`, and all of it is optional.

| To change | Use | Normally |
| --- | --- | --- |
| Main colour | `--accent` | blue |
| Agent dots | `--dot` | the main colour |
| Quieter text | `--soft` | your text colour, faded |
| Days with nothing | `--empty` | your text colour, very faint |
| Each strength of the heat map | `--level-1` to `--level-4` | mixed from the main colour |
| Text colour, font, size | `color`, `font-family`, `font-size` | your page's |
| The number | `a-gents h2 { … }` | your page's `h2` |
| Everything's size at once | `zoom: 1.2` | `1` |
| Left, centred or right | `--align: center` | `start` |
| Squares: size, space, corners | `--cell`, `--gap`, `--radius` | `.72em`, `.18em`, `28%` |
| Any one piece | `a-gents::part(agents)`, `caption`, `map`, `months` or `tools` | |

On a dark or strongly coloured background, `--accent: #fff` and a light `color` are usually all it needs, because the rest is mixed from those.

Hide a piece with `display: none`, as in `a-gents::part(tools) { display: none; }`. The small gents name isn't one of the pieces: it stays, in its own lettering and your text colour, with a star beside it, and links here.

Five things are attributes: `show="tokens"` leads with the token count and puts the dollars in the small text, instead of the other way round, `cost="off"` leaves dollars out altogether, `cents="on"` adds cents to the big number, `weeks="26"` limits how far back the heat map goes, and `week-start="sunday"` starts weeks on Sunday.

```css
/* Green squares like GitHub's, a serif number and a card around it */
a-gents {
  --level-1: #9be9a8; --level-2: #40c463; --level-3: #30a14e; --level-4: #216e39;
  --dot: #30a14e; --radius: 2px;
  padding: 1.5rem; border: 1px solid #d0d7de; border-radius: 12px;
}
a-gents h2 { font: 500 3rem/1.1 Georgia, serif; }
```

The words are in English and can't be changed yet. The GitHub README image takes three settings, the main colour, what it leads with and cents: `card.svg?accent=1318db&show=tokens` or `card.svg?cents=on`.

## What gets sent, and what's public

Claude Code and Codex send their telemetry straight to your relay, not to us. It includes token counts, times, session ids, model and tool names, and your account email. It doesn't include prompts, replies, code or commands, unless you turned those on yourself. [The relay](relay/src/events.js) reads the counts, costs, times, ids and Codex's model names and drops the rest.

Your page and `/state` are public. Anyone can see each day's total per tool, and how many agents are working at this moment, which also shows roughly when you're at work. To blur that, run `npm run setup -- delay 60`, and everything public runs an hour behind.

The key that lets your tools report is stored in `~/.gents/config.json` and in the Claude Code and Codex settings files. Someone who gets it can't read anything, but can add false numbers. If that happens:

```sh
npm run setup -- new-key          # the old key stops working
npm run setup -- sources          # who has reported, and their biggest days
npm run setup -- forget <source>  # remove one, or add a date to remove one day
npm run setup                     # send this computer's own history again
```

A day whose logs are already gone from your computer can't be sent again, so forget single days where you can.

Public reads are limited per visitor and cached for a few seconds. A determined flood can still use up Cloudflare's free daily requests, and the widget then waits until midnight UTC. If that matters to you, put the relay on your own domain, with a Cloudflare rate limiting rule in front.

## How it counts

- **Dollars** are what the API would have charged for each model's tokens, not what you paid on a plan. History is priced by ccusage at today's prices, with fast mode at its higher price. Live numbers use Claude Code's own estimates, and OpenAI's price list for Codex.
- **Tokens** are input, output, cache writes and cache reads. Agents re-read their context on every step, so most of any total is cache reads.
- **History** comes from the logs on your computer, counted once by [ccusage](https://github.com/ccusage/ccusage). That covers the 20 tools it reads, Gemini, Antigravity, Grok and Copilot among them. Live reporting covers Claude Code and Codex.
- **Working** is worked out from what an agent did last. It stops about 20 seconds after its final answer, or after a request fails. A long command keeps it going for up to 30 minutes.
- **Subagents count,** each as one agent. A Claude agent also counts while it waits for its subagents. A Codex agent doesn't say it's waiting, so after 20 seconds only its subagents count until it carries on.
- **Above 20,** the widget says "20+ agents", and the relay doesn't publish the exact number.
- **When nothing is working,** the widget shows the most agents that last worked together, and how long ago.
- **Not counted:** the Claude and ChatGPT apps' ordinary chats, and Codex cloud tasks.

## Work on it

`npm run demo` shows the widget with made-up numbers at http://localhost:4173. `npm run website` runs the website, which gives people a page and agents [the setup steps](website/public/setup.md) at the same address. `npm test` runs the checks.

MIT
