import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker, { wantsSteps } from '../website/worker.js'

const ask = (accept, agent = '') => wantsSteps(new Headers({ ...(accept && { accept }), 'user-agent': agent }))

test('agents get the steps, people and link previews get the page', () => {
  assert.equal(ask('text/markdown, text/html, */*', 'Claude-User'), true)
  assert.equal(ask('*/*', 'curl/8.5.0'), true)
  assert.equal(ask('text/html,*/*;q=0.8', 'Mozilla/5.0'), false)
  assert.equal(ask('text/html', 'curl/8.5.0'), false)
  assert.equal(ask('*/*', 'Slackbot-LinkExpanding 1.0'), false)
  assert.equal(ask(), false)
})

test('the steps come from the home address, as Markdown', async () => {
  const env = { ASSETS: { fetch: async req => new Response(new URL(req.url).pathname) } }
  const get = accept => worker.fetch(new Request('https://gents.example/', { headers: { accept } }), env)
  const steps = await get('text/markdown'), page = await get('text/html')
  assert.equal(await steps.text(), '/setup.md')
  assert.match(steps.headers.get('content-type'), /^text\/markdown/)
  assert.equal(await page.text(), '/')
  assert.match(page.headers.get('link'), /setup\.md/)
})
