# Set up gents

gents is a live widget for a person's website. It shows how many of their agents are working right now, what their tokens would cost at API prices, and a heat map of their days, from Claude Code and Codex.

These steps are for you, the agent. Follow them if the person you work for asked for gents. The source is https://github.com/ShriKaranHanda/gents.

## Before you start

**Be on the right computer.** Setup reads the Claude Code and Codex logs on the computer where the person uses them, and changes those tools' settings there. If you're in a cloud session or a container, stop and ask the person to run you on that computer. You can still do step 3 from here.

**You'll need the person once,** at the end of step 1, for a yes and a Cloudflare sign-in in their browser. They need a Cloudflare account, and the free plan is enough. Work out the rest yourself.

**Check these:**

- `node --version` is 22 or later, and `git` works.
- If `~/.gents/config.json` exists, gents is already set up. The file also holds a private key, so don't print it. This prints only the relay's address: `node -p 'JSON.parse(require("fs").readFileSync(require("os").homedir()+"/.gents/config.json")).url'`. Skip to step 3, unless they asked you to update.
- Find the site's source: the current folder, if it's a website, or where the person said. Ask only if you can't find it.

## 1. Get gents

Clone it outside the person's site.

```sh
git clone https://github.com/ShriKaranHanda/gents ~/.gents/app
cd ~/.gents/app
npm ci --ignore-scripts
npm run setup -- plan
```

`plan` changes nothing. Tell the person in a few sentences what it says setup will do, and that anyone will be able to see their daily totals in tokens and dollars and how many agents are working, which also shows roughly when they're at work. Ask for a yes, and whether they want it live or an hour behind. Wait for the answer. In the same message, say that a Cloudflare sign-in may open next.

## 2. Put up the relay

```sh
npx wrangler whoami
```

If that says they aren't signed in, run `npx wrangler login`, ask the person to approve it in the browser that opens, and wait. Then:

```sh
npm run setup
```

It's safe to run again. It puts up the relay on their Cloudflare account, sends their token history, connects Claude Code and Codex, and ends by printing the relay's address, like `https://gents.THEIR-NAME.workers.dev`. It saves a private key in `~/.gents/config.json`: never put that key in the site, a commit or your reply.

If they chose an hour behind, run `npm run setup -- delay 60` now, before you touch the site.

- **A tool is "skipped, because it already sends telemetry somewhere else":** leave that tool's settings alone and tell the person. Its history still counts.
- **The relay answered with an error:** wait a minute and run it again.

Check it before you go on. This should print JSON with `days` in it:

```sh
curl -s https://RELAY-ADDRESS/state
```

## 3. Add it to the site

**If you can add files to the site,** copy `widget/gents.js` and `widget/heat.js` from the clone into the folder the site serves as it is, side by side. That's `public/` in Next.js, Vite and Astro, `static/` in SvelteKit and Hugo, and next to the page on a plain HTML site. Then, on the page:

```html
<script type="module" src="/gents.js"></script>
<a-gents src="https://RELAY-ADDRESS"></a-gents>
```

Use a relative path, `src="gents.js"`, if the site links its other files that way or lives in a subfolder.

**If you can't,** as on Webflow, Framer, Squarespace or WordPress.com, use an embed or custom HTML block and load the script from the relay:

```html
<script type="module" src="https://RELAY-ADDRESS/gents.js"></script>
<a-gents src="https://RELAY-ADDRESS"></a-gents>
```

- **Where:** wherever the person said. Otherwise, their home or about page, as a section of its own after the introduction.
- **React and Next.js:** `<a-gents>` works in JSX as it is. Load the script with a plain `<script type="module" src="/gents.js" />`. For TypeScript, declare `a-gents` in `JSX.IntrinsicElements`.
- **Vue:** set `compilerOptions.isCustomElement` for `a-gents`.
- **Content Security Policy:** if the site has one, add `https://RELAY-ADDRESS` and `wss://RELAY-ADDRESS` to `connect-src`.

## 4. Make it match

It already takes its font, size and colour from the page, and has no box or background.

1. Put it in the same container as the page's other sections, with the same space above and below.
2. Set the main colour, using the site's own variable if it has one: `a-gents { --accent: var(--brand); }`. On a dark or strongly coloured background, `--accent: #fff` with a light `color` usually works.
3. The big number is an `h2`. If it doesn't look like the page's other headings, style `a-gents h2` the way they are styled. Tailwind strips heading styles, so there you'll need to.
4. Set `--radius: 0` if the site has square corners.
5. Serve the site over http, because browsers block module scripts on `file://`. Look at it in a browser, on a wide screen and a phone, in light and dark. It should be no louder than the sections beside it.

`--align: center` centres it, `show="tokens"` leads with the token count instead of the dollars, `cost="off"` leaves dollars out altogether, `cents="on"` adds cents, and `weeks="26"` limits how far back it goes. Every other option is under "Make it match your site" in the README. Keep the small gents name: it's part of the widget.

## 5. Finish

Done means all of these are true:

- `/state` on the relay returns their days.
- The widget on the page shows their total within a few seconds. If it stays empty, look in the console for a blocked script or connection. The total is the `h2` inside `<a-gents>`; everything else is in its `shadowRoot`.
- The page has no new errors in its console.

Commit or publish the site only if the person asked you to, or that's how you already work together. Then tell them:

- where the widget is, and the relay's address
- that sessions they start from now on will show as working agents, but ones already open won't
- that in `~/.gents/app`, `npm run setup -- delay 60` puts the public numbers an hour behind, `delay 0` makes them live, and `npm run setup -- undo` disconnects their tools
- that to count Claude's cloud sessions too, they can run `npm run setup -- cloud` there themselves and follow its two steps
