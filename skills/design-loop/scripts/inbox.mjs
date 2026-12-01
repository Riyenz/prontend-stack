import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, relative, resolve } from 'node:path'

// Waits for the studio's Send to agent, saves and prints the notes, then exits. Run it in the
// background: a harness that wakes the agent when a background command ends hands it the notes.
const WAIT_MINUTES = 110

const folderArg = process.argv[2]
if (!folderArg) {
  console.error(`Usage: node ${process.argv[1]} <screen folder>, e.g. .design-lab/settings`)
  process.exit(1)
}
const screenDir = resolve(process.cwd(), folderArg)
if (!existsSync(join(screenDir, 'rounds.js'))) {
  console.error(`No rounds.js in ${screenDir}. Build a round with round.mjs first.`)
  process.exit(1)
}

// The studio reads inbox.js like rounds.js. Only a local file can read the token, so a web page
// cannot send notes here.
const inboxFile = join(screenDir, 'inbox.js')
const token = randomBytes(16).toString('hex')

function writeInbox(info) {
  const temp = join(screenDir, '.inbox.js.tmp')
  writeFileSync(temp, `designLabInbox(${JSON.stringify(info)})\n`)
  renameSync(temp, inboxFile)
}

function finish(message) {
  console.log(message)
  if (existsSync(inboxFile) && readFileSync(inboxFile, 'utf8').includes(token)) writeInbox(null)
  process.exit(0)
}

const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1')
  const reply = (status, text) => {
    response.writeHead(status, { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/plain; charset=utf-8' })
    response.end(text)
  }
  // A page opened from a file sends Origin: null. Any other origin is a web page.
  const origin = request.headers.origin
  if (url.searchParams.get('token') !== token || (origin && origin !== 'null')) return reply(403, 'forbidden')
  if (request.method !== 'POST' || url.pathname !== '/notes') return reply(404, 'not found')
  let body = ''
  request.setEncoding('utf8')
  request.on('data', (chunk) => {
    body += chunk
  })
  request.on('end', () => {
    const notesDir = join(screenDir, 'notes')
    mkdirSync(notesDir, { recursive: true })
    const file = join(notesDir, `${new Date().toISOString().replace(/[:.]/g, '-')}.md`)
    writeFileSync(file, body)
    response.on('finish', () => finish(`${body}\nSaved to ${relative(process.cwd(), file)}`))
    reply(200, 'sent')
  })
})

server.listen(0, '127.0.0.1', () => {
  writeInbox({ port: server.address().port, token })
  console.log(`Waiting up to ${WAIT_MINUTES} minutes for studio notes for ${relative(process.cwd(), screenDir) || '.'}`)
})
setTimeout(() => finish(`No studio notes in ${WAIT_MINUTES} minutes. Run inbox.mjs again to keep waiting.`), WAIT_MINUTES * 60 * 1000)
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => finish('Stopped before any notes came.'))
