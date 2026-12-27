![gents: five golden dragons raise their heads from a deep blue wall](art/banner.jpg)

# gents

A live widget for your website that shows how much AI you use.

- **One dot for every agent working right now**, breathing faster the more tokens it gets through.
- **What your tokens would cost at API prices**, climbing while you work, with the token count in the small text. Or the other way round.
- **A heat map of your days.** Move over it and the headline becomes that day. Tap a tool to see it alone.

The numbers are self-reported: they come from your own tools, and nobody checks them. They show how much you use AI, not what you made with it, so please don't rank people by them.

![The widget with made-up numbers: five dots for five working agents, what the tokens would cost and a heat map](art/widget.jpg)

Claude Code and Codex can already report their own usage, so gents points them at a small relay on your Cloudflare account and adds up what they say. It also looks through the AI logs on your computer regularly, adds anything that was missed, and stops again.

## Set it up

You need [Node](https://nodejs.org) 22 or later and a Cloudflare account. The free plan is enough for most people.

**The easy way:** on the computer where you use AI, tell Claude Code or Codex:

> Read https://gents.shrikaranhanda.com and add gents to my site.

**Or do it yourself,** in three steps.

**1. Paste this into a terminal.** It asks before it changes anything, and opens Cloudflare for you to sign in.

```sh
git clone https://github.com/ShriKaranHanda/gents ~/.gents/app && cd ~/.gents/app && npm run setup
```

**2. Quit Claude, ChatGPT and Codex fully, and open them again.** They only start reporting then, and only for what you start afterwards.

**3. Add two lines to your page.** Setup prints them with your own address filled in.

```html
<script type="module" src="https://gents.you.workers.dev/gents.js"></script>
<a-gents src="https://gents.you.workers.dev"></a-gents>
```

That's all. This repo is code that runs on your computer and instructions your agent will follow, so check that you're on github.com/ShriKaranHanda/gents and not a copy.

### If you use Claude in the cloud

Cloud sessions run on Claude's computers, so they need the settings too. `npm run setup -- cloud` copies them for you and tells you where to paste them, once. Then pick that environment in the settings of **each** Claude project you use. A project doesn't use it until you do, and there's no one switch for all of them.

### Is it working?

```sh
cd ~/.gents/app && npm run setup -- check
```

It says what's connected, when each tool last reported, and what to do about anything that isn't working.

| If this is missing | It's probably because |
| --- | --- |
| An agent on your computer | It was already open when you ran setup. Quit the app and open it again. |
| An agent in the ChatGPT app | It shows as Codex, because that's what runs it. |
| A Claude cloud session or project | Its environment doesn't have the settings, or the session is older than they are. |
| An agent that just finished | Its dot goes about 20 seconds after its last answer. |
| Gemini, Antigravity, Grok's terminal and others | They don't get dots. Their tokens are added within 5 minutes, or within an hour the first time you use one. |
| Codex cloud tasks, Cursor, and ordinary Claude and ChatGPT chats | gents can't count these. |

### If some tokens were missed

They're added on their own, from the logs on your computer: Claude Code's and Codex's once the day is over, other tools' within 5 minutes. If your computer was off, it catches up when it's back on.

Three things can't be recovered: which agents were working at a moment that was missed, cloud sessions from before you connected them, and logs that are already deleted. Claude Code deletes most of its logs after 30 days. Days gents has already counted stay counted.

### More

All of these run in `~/.gents/app`.

- **Update gents:** `git pull && npm run setup`. Setup is always safe to run again.
- **Show everything an hour late:** `npm run setup -- delay 60`, and `delay 0` to go back.
- **See what setup will do without doing it:** `npm run setup -- plan`.
- **Another computer:** `GENTS_KEY=... npm run setup -- join https://gents.you.workers.dev`. The key is in `~/.gents/config.json` on the first.
- **Undo:** `npm run setup -- undo` disconnects your tools and stops the regular check.
- **Host the script yourself:** copy `widget/gents.js` and `widget/heat.js` into your site, side by side, and load that `gents.js` instead. Then nobody can change what runs on your site, even if they get into your Cloudflare account.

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

Until the first numbers arrive, bars in the `--empty` colour stand where the words will be, over an empty heat map, so nothing on the page moves when they come.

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

**Telemetry** is a tool reporting on itself as it works: a short record each time a reply finishes or a command starts. Claude Code and Codex send theirs straight to your relay, not to us. It's free and uses no tokens. It includes token counts, times, session ids, model and tool names, and your account email. It doesn't include your prompts or the AI's replies, unless you turned those on yourself.

**Codex also sends what it does,** meaning the commands it runs and the edits it makes to your code, and we found no setting that stops it. gents does turn off sending the results, such as what a command prints. Claude Code sends neither, unless you turned that on. [The relay](relay/src/events.js) keeps the counts, costs, times, ids and Codex's model names and drops everything else, commands and code included. The full lists are in [Claude Code's documentation](https://code.claude.com/docs/en/monitoring-usage) and [Codex's](https://learn.chatgpt.com/docs/config-file/config-advanced).

**Logs** are files each tool keeps on your computer. They hold your whole conversations, including any password or key an agent has read. gents reads them on your computer and sends only dates, tool names, token counts and costs.

Your page and `/state` are public. Anyone can see each day's total per tool, and how many agents are working at this moment, which also shows roughly when you're at work. To blur that, run `npm run setup -- delay 60`, and everything public runs an hour behind.

The key that lets your tools report is stored in `~/.gents/config.json` and in the Claude Code and Codex settings files. Someone who gets it can't read anything, but can add false numbers. If that happens:

```sh
npm run setup -- new-key          # the old key stops working
npm run setup -- sources          # who has reported, and their biggest days
npm run setup -- forget <source>  # remove one, or add a date to remove one day
npm run setup                     # send this computer's own history again
```

A day whose logs are already gone from your computer can't be sent again, so forget single days where you can.

Cloudflare's free plan allows [100,000 database writes a day](https://developers.cloudflare.com/durable-objects/platform/pricing/). We estimate that covers several thousand AI replies. Past it you aren't charged, but the relay can stop until midnight UTC, and the missed tokens are added later. The paid plan starts at $5 a month.

Public reads are limited per visitor and cached for a few seconds. A determined flood can still use up Cloudflare's free daily requests, and the widget then waits until midnight UTC. If that matters to you, put the relay on your own domain, with a Cloudflare rate limiting rule in front.

## How it counts

- **Dollars** are what the API would have charged for each model's tokens, not what you paid on a plan. History is priced by ccusage at today's prices, with fast mode at its higher price. Live numbers use Claude Code's own estimates, and OpenAI's price list for Codex.
- **Tokens** are input, output, cache writes and cache reads. Agents re-read their context on every step, so most of any total is cache reads.
- **History** comes from the logs on your computer, counted once by [ccusage](https://github.com/ccusage/ccusage). That covers the 20 tools it reads, Gemini, Antigravity, Grok's terminal and Copilot's among them. Live reporting covers Claude Code and Codex.
- **Working** is worked out from what an agent did last. It stops about 20 seconds after its final answer, or after a request fails. A long command keeps it going for up to 30 minutes.
- **Subagents count,** each as one agent. A Claude agent also counts while it waits for its subagents. A Codex agent doesn't say it's waiting, so after 20 seconds only its subagents count until it carries on.
- **Above 20,** the widget says "20+ agents", and the relay doesn't publish the exact number.
- **When nothing is working,** the widget shows the most agents that last worked together, and how long ago.
- **Catching up** never lowers a day. The larger of the relay's count and the logs' wins, and a tool that reports live only has its finished days checked, so nothing is counted twice.
- **Not counted:** the Claude and ChatGPT apps' ordinary chats, Cowork, Codex cloud tasks, and Cursor.

## Work on it

`npm run demo` shows the widget with made-up numbers at http://localhost:4173. `npm run website` runs the website, which gives people a page and agents [the setup steps](website/public/setup.md) at the same address. `npm test` runs the checks.

MIT
