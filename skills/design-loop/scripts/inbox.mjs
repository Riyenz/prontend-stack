import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { join, relative, resolve } from 'node:path'
import { recordSend, withoutSendId } from './agent-status.mjs'
import { atlasRoute } from './jobs.mjs'
import { labId, readConfig, readToken, runningAgent, setBuilder } from './labs.mjs'

// Waits for the studio's Send notes or the step's primary, saves and prints its message as it came, then
// exits: the notes, and the decision on a line after the Round: line, for the skill to act on: Pick: for
// a concept used or a variant to carry forward, Approve script: or Approve frames: in a storyboard, or a
// final, whose message opens with its own title and in a storyboard has a Final export: line. Run it in the
// background: a harness that wakes the agent when a background command ends hands it the message.
// It runs no Make or Generate: the studio server, serve.mjs, runs every job, whether or not a helper
// waits, so a press in the gap between two helpers is never lost and no job runs twice. A page built
// before that still sends its jobs here: they go on to the studio server, and its answer streams back.
// Such a page's Connect Atlas Cloud card also asks here whether there is an Atlas Cloud key, and saves
// or removes the one in the Keychain, through the blockout skill's atlas.mjs, as jobs.mjs has it.
// The notes it takes go into the lab's status.js as the agent's, so the studio shows them picked up.
// A minute, shorter in tests (PRONTEND_INBOX_MINUTE_MS), so a wait ends in seconds.
const MINUTE_MS = Number(process.env.PRONTEND_INBOX_MINUTE_MS) || 60000
const WAIT_MINUTES = 110
// The longest a background command runs in Claude Code (a timeout of 7200000, as SKILL.md has it):
// past it, the caller stops the command and tells the agent not to start it again.
const LIMIT_MINUTES = 120
// While it waits it writes the time into inbox.js every 10 s, so a tab knows it still listens: one
// whose beat is older than the studio's limit, 35 s, was stopped or its Mac slept.
const BEAT_MS = MINUTE_MS / 6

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
// The Orca bot waiting here, by name, so the studio says who gets the notes; it builds the lab too.
const agent = runningAgent()
if (agent) setBuilder(screenDir, agent)

function writeInbox(info) {
  const temp = join(screenDir, '.inbox.js.tmp')
  writeFileSync(temp, `designLabInbox(${JSON.stringify(info)})\n`)
  renameSync(temp, inboxFile)
}

// What inbox.js says while this helper listens, and again with a fresh beat, while it is still its own.
let listening = null
function beat() {
  if (existsSync(inboxFile) && readFileSync(inboxFile, 'utf8').includes(token)) writeInbox({ ...listening, beat: Date.now() })
}

function finish(message) {
  console.log(message)
  if (existsSync(inboxFile) && readFileSync(inboxFile, 'utf8').includes(token)) writeInbox(null)
  process.exit(0)
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1')
  // A page opened from a file sends Origin: null. Any other origin is a web page, which may never read
  // a reply: only null is allowed to, never *.
  const origin = request.headers.origin
  const headers = { 'Cache-Control': 'no-store', ...(origin === 'null' ? { 'Access-Control-Allow-Origin': 'null' } : {}) }
  const reply = (status, text, type = 'text/plain') => {
    response.writeHead(status, { ...headers, 'Content-Type': `${type}; charset=utf-8` })
    response.end(text)
  }
  reply.response = response
  reply.headers = headers
  if (url.searchParams.get('token') !== token || (origin && origin !== 'null')) return reply(403, 'forbidden')
  // The studio asks again here before it lets a helper go that did not answer once.
  if (request.method === 'GET' && url.pathname === '/ping') return reply(200, 'waiting')
  // The key's routes take POST from the studio alone, which a browser always sends with its Origin.
  if (url.pathname.startsWith('/atlas/')) return request.method === 'POST' && origin === 'null' ? atlasRoute(request, url.pathname.slice('/atlas/'.length), reply) : reply(403, 'forbidden')
  const job = url.pathname.slice(1)
  if (request.method === 'POST' && job !== 'notes' && /^[a-z]+$/.test(job)) return passJob(job, request, reply)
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
    writeFileSync(file, withoutSendId(body))
    // The studio shows the notes as the agent's now: this helper hands them over as it ends.
    recordSend(screenDir, body, { via: 'agent', to: agent?.name, took: true })
    response.on('finish', () => finish(`${withoutSendId(body)}\nSaved to ${relative(process.cwd(), file)}`))
    reply(200, 'sent')
  })
})

// A job from a page built before the studio server ran them all, to the studio server on this Mac, as
// its own page on 127.0.0.1 sends it, and its answer back as it comes. Closing either side closes the
// other, so a Cancel still stops the job.
function passJob(job, request, reply) {
  const token = readToken()
  const { port } = readConfig()
  const unreachable = () => reply(200, `${JSON.stringify({ type: 'error', unreachable: true, text: 'Couldn\'t reach the studio on this Mac. Ask your agent to start it: serve.mjs start.' })}\n`, 'application/x-ndjson')
  if (!token) return unreachable()
  const passing = httpRequest({ host: '127.0.0.1', port, path: `/${token}/${labId(screenDir)}/api/${job}`, method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' } }, (answer) => {
    reply.response.writeHead(answer.statusCode, { ...reply.headers, 'Content-Type': answer.headers['content-type'] ?? 'text/plain; charset=utf-8' })
    answer.pipe(reply.response)
  })
  passing.on('error', () => {
    if (!reply.response.headersSent) unreachable()
    else reply.response.end()
  })
  reply.response.on('close', () => passing.destroy())
  request.pipe(passing)
}

// The wait ends after WAIT_MINUTES, or sooner at a beat from which a sleep as long as the Mac's longest
// in this wait would carry it past the caller's limit. Nothing runs while the Mac sleeps: a sleep over
// both the wait's end and the limit wakes them together, and the caller stops the command first.
const started = Date.now()
let lastBeat = started
let longestGap = 0
function tick() {
  const now = Date.now()
  longestGap = Math.max(longestGap, now - lastBeat)
  lastBeat = now
  const waited = now - started
  if (waited >= WAIT_MINUTES * MINUTE_MS || waited + longestGap >= LIMIT_MINUTES * MINUTE_MS) {
    return finish(`No studio notes in ${Math.min(WAIT_MINUTES, Math.floor(waited / MINUTE_MS))} minutes. Run inbox.mjs again to keep waiting.`)
  }
  beat()
}

server.listen(0, '127.0.0.1', () => {
  listening = { port: server.address().port, token, ...(agent ? { agent: agent.name } : {}) }
  writeInbox({ ...listening, beat: Date.now() })
  setInterval(tick, BEAT_MS)
  console.log(`Waiting up to ${WAIT_MINUTES} minutes for studio notes for ${relative(process.cwd(), screenDir) || '.'}`)
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => finish('Stopped before any notes came.'))
