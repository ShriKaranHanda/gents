# Set up gents

gents is a live widget for a person's website. It shows how many of their agents are working right now, what their tokens would cost at API prices, and a heat map of their days, from Claude Code and Codex.

These steps are for you, the agent. Follow them if the person you work for asked for gents. The source is https://github.com/ShriKaranHanda/gents.

## Before you start

**Be on the right computer.** Setup reads the Claude Code and Codex logs on the computer where the person uses them, and changes those tools' settings there. If you're in a cloud session or a container, stop and ask the person to run you on that computer. You can still do step 3 from here.

**You'll need the person once,** at the end of step 1, for a yes and a Cloudflare sign-in in their browser. They need a Cloudflare account, and the free plan is enough. Work out the rest yourself.

**Check these:**

- `node --version` is 22 or later, and `git` works.
- If `~/.gents/config.json` exists, gents is already set up. The file also holds a private key, so don't print it. Find the folder gents was cloned into, usually `~/.gents/app`, and run `npm run setup -- check` there. It prints the relay's address and what works. If it doesn't know `check`, run `git pull` and `npm run setup` first. Then skip to step 3.
- Find the site's source: the current folder, if it's a website, or where the person said. Ask only if you can't find it.

## 1. Get gents

```sh
git clone https://github.com/ShriKaranHanda/gents ~/.gents/app
cd ~/.gents/app
npm run setup -- plan
```

`plan` changes nothing. Send the person one short message with:

- what it says setup will do, in a few sentences, including that anyone can see their daily totals and roughly when they're at work
- that Codex's reports include the commands it runs and the edits it makes, which their own relay receives and drops
- two questions: is that all right, and should the page be live or an hour behind?
- that a Cloudflare sign-in may open next, and they should choose Allow

Wait for the answer.

## 2. Set it up

```sh
npm run setup
```

It opens the Cloudflare sign-in if it's needed, and waits for the person. Then it puts up the relay on their account, sends their token history, connects Claude Code and Codex, and starts a regular check of the logs. It ends with the relay's address, like `https://gents.THEIR-NAME.workers.dev`, and a list of what works. It's safe to run again. If it asks you something, answer with what the person told you.

It saves a private key in `~/.gents/config.json`: never put that key in the site, a commit or your reply.

If they chose an hour behind, run `npm run setup -- delay 60` now, before you touch the site.

In the list, ✓ works, ✗ needs fixing and says how, and ○ hasn't happened yet or is optional. Right after setup, "hasn't reported yet" is normal.

- **It lists several Cloudflare accounts:** ask the person which one, and run it again the way it says.
- **It shows a link about a workers.dev subdomain:** ask the person to open it and pick a name, then run it again.
- **The relay answered with an error:** wait a minute and run it again.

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

- `npm run setup -- check` has no ✗.
- The widget on the page shows their total within a few seconds. If it stays on its blank placeholders, look in the console for a blocked script or connection. The total is the `h2` inside `<a-gents>`; everything else is in its `shadowRoot`.
- The page has no new errors in its console.

Commit or publish the site only if the person asked you to, or that's how you already work together. Then tell them where the widget is, and these, in your own words and only where they apply:

1. **Do this now: quit Claude, ChatGPT and Codex fully and open them again.** They start reporting only then, and only for what's started afterwards. Agents in the ChatGPT app show as Codex.
2. **If you use Claude's cloud sessions or projects:** run `npm run setup -- cloud` in `~/.gents/app` and follow its steps. Each project needs its environment picked once. Have the person run this one themselves, because it can print a key.
3. **Missed tokens come back on their own:** Claude Code's and Codex's once the day is over, other tools' within 5 minutes.
4. **It can't count** ordinary Claude and ChatGPT chats, Codex cloud tasks or Cursor.
5. **If something looks wrong,** run `npm run setup -- check`. `delay 60` puts the page an hour behind, `delay 0` makes it live, and `undo` disconnects everything.
