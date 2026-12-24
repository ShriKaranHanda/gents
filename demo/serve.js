// The widget with made-up numbers: npm run demo, then http://localhost:4173
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
const type = { js: 'text/javascript', html: 'text/html', json: 'application/json' }
const page = new URL('./index.html', import.meta.url)
createServer(async (req, res) => {
  const name = new URL(req.url, 'http://x').pathname.slice(1)
  try {
    const file = /^[a-z]+\.js$/.test(name) ? new URL(`../widget/${name}`, import.meta.url) : page
    res.writeHead(200, { 'content-type': type[file.pathname.split('.').pop()] + '; charset=utf-8' }).end(await readFile(file))
  } catch { res.writeHead(404).end() }
}).listen(4173, '127.0.0.1', () => console.log('http://localhost:4173'))
