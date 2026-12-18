// A stand-in for the Orca webhooks the studio wakes a bot with (wake.mjs), for the studio server's
// tests: an HTTP server on 127.0.0.1 in the test's own process that keeps every call and answers as the
// test says, 200 unless told 500, 404 or hang, which never answers. Never a real Orca webhook. Each link
// holds a random secret, for a test to search for where it must never show.
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

export async function startWebhookFake() {
  const calls = []
  const answers = new Map()
  const server = createServer((request, response) => {
    let raw = ''
    request.setEncoding('utf8')
    request.on('data', (chunk) => { raw += chunk })
    request.on('end', () => {
      let body = null
      try { body = JSON.parse(raw) }
      catch {}
      calls.push({ path: request.url, method: request.method, type: request.headers['content-type'], body })
      const answer = answers.get(request.url) ?? 200
      if (answer === 'hang') return
      response.writeHead(answer, { 'Content-Type': 'application/json' })
      response.end('{"ok":true}')
    })
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  server.unref()
  const base = `http://127.0.0.1:${server.address().port}`
  return {
    // A new link for a bot's automation, as Orca's card would show one.
    link: name => `${base}/hooks/${name.toLowerCase()}/${randomBytes(18).toString('hex')}`,
    // How the link answers from now on: a status, or 'hang'.
    answer: (link, status) => answers.set(new URL(link).pathname, status),
    // Every call so far, oldest first: { path, method, type, body }, body the JSON it sent.
    calls: () => calls,
    callsTo: link => calls.filter(call => call.path === new URL(link).pathname),
    close: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}
