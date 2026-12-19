import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { join, relative, resolve } from 'node:path'
import { recordSend } from './agent-status.mjs'
import { atlasRoute } from './jobs.mjs'
import { labId, readConfig, readJson, readToken, runningAgent, setBuilder } from './labs.mjs'
import { claimQueued, markTaken, notesText, queueNote, queuedNotes, readListener, tellInbox, thisChat, waitingInbox, writeListener } from './listen.mjs'

// Makes this agent the one that listens for a lab's studio notes, so a Send, a pick, a final or a Ready
// to post reaches it, also after its turn has ended. The studio saves every send in the lab's
// notes/queue/ first (listen.mjs); a listener takes it from there.
//
//   node inbox.mjs <lab folder>          listen
//   node inbox.mjs <lab folder> --stop   stop listening, once the piece is final or handed off
//
// In a chat in Orca it records the chat as the lab's listener and returns at once: the studio server
// sends each note to the chat with `orca agent send`, which wakes it. Run again from the same chat, it
// changes nothing; from another, that chat listens in place of the first.
// Anywhere else it waits up to 110 minutes on a private port, writing inbox.js, and ends with the
// notes, or with none: run it where a background command that ends wakes the agent.
// Either way it first takes the notes already queued and prints them. A lab has one listener: a chat
// that listens stops a waiting inbox.mjs, and an inbox.mjs that waits takes over from a chat.
// It runs no Make or Generate: the studio server, serve.mjs, runs every job. A page built before that
// still sends its jobs here: they go on to the studio server, and its answer streams back. Such a
// page's Connect Atlas Cloud card also asks here whether there is an Atlas Cloud key, and saves or
// removes the one in the Keychain, through the blockout skill's atlas.mjs, as jobs.mjs has it.
// A minute, shorter in tests (PRONTEND_INBOX_MINUTE_MS), so a wait ends in seconds.
const MINUTE_MS = Number(process.env.PRONTEND_INBOX_MINUTE_MS) || 60000
const WAIT_MINUTES = 110
// The longest a background command runs in Claude Code (a timeout of 7200000, as SKILL.md has it):
// past it, the caller stops the command and tells the agent not to start it again.
const LIMIT_MINUTES = 120
// While it waits it writes the time into inbox.js every 10 s, so a tab knows it still listens: one
// whose beat is older than the studio's limit, 35 s, was stopped or its Mac slept. At each beat it
// also takes any note queued since.
const BEAT_MS = MINUTE_MS / 6

const args = process.argv.slice(2)
const stopping = args.includes('--stop')
const folderArg = args.find(arg => !arg.startsWith('--'))
if (!folderArg) {
  console.error(`Usage: node ${process.argv[1]} <lab folder> [--stop], e.g. .design-lab/settings`)
  process.exit(1)
}
const screenDir = resolve(process.cwd(), folderArg)
if (!existsSync(join(screenDir, 'rounds.js'))) {
  console.error(`No rounds.js in ${screenDir}. Build a round with round.mjs first.`)
  process.exit(1)
}
const where = relative(process.cwd(), screenDir) || '.'
const lab = { dir: screenDir, ...readJson('labs.json', {}).labs?.[labId(screenDir)] }
// The Orca bot listening, by name, so the studio says who gets the notes; it builds the lab too.
const agent = runningAgent()
if (agent) setBuilder(screenDir, agent)
const chat = await thisChat()
const waiting = await waitingInbox(screenDir)

// The notes queued now, printed as the agent reads them, and recorded as its own. Whether there were any.
function takeQueued() {
  const claimed = claimQueued(screenDir)
  if (!claimed.length) return false
  markTaken(screenDir, claimed, agent?.name)
  console.log(notesText(lab, claimed, process.cwd()))
  return true
}

if (stopping) {
  const listener = readListener(screenDir)
  if (listener && (!chat || listener.chat === chat)) writeListener(screenDir, null)
  if (waiting) await tellInbox(waiting, '/stop')
  console.log(`Stopped listening for studio notes on ${where}. A note sent from now on waits in its notes/queue/ until an agent listens again.`)
  process.exit(0)
}

if (chat) {
  const before = readListener(screenDir)
  if (!writeListener(screenDir, { chat, ...(agent ? { name: agent.name } : {}), at: new Date().toISOString() })) {
    console.error(`${where} is not in the studio's labs.json yet. Build a round first.`)
    process.exit(1)
  }
  if (waiting) await tellInbox(waiting, '/stop')
  const took = takeQueued()
  const state = before?.chat === chat ? `Already listening for studio notes on ${where} in this chat.` : `Listening for studio notes on ${where} in this chat${before ? ' now, in place of the chat that listened before' : ''}.`
  console.log(`${took ? '\n' : ''}${state} Prontend Studio sends each note here as a message, also after this turn ends; nothing keeps running meanwhile.${took ? ' Apply the notes above as studio notes.' : ''}`)
  process.exit(0)
}

if (waiting) {
  console.log(`Already listening: an inbox.mjs waits for studio notes on ${where}.`)
  process.exit(0)
}
// This agent listens now, not the chat that did before.
writeListener(screenDir, null)
if (takeQueued()) process.exit(0)

// The studio reads inbox.js like rounds.js. Only a local file can read the token, so a web page
// cannot send notes here.
const inboxFile = join(screenDir, 'inbox.js')
const token = randomBytes(16).toString('hex')

function writeInbox(info) {
  const temp = join(screenDir, '.inbox.js.tmp')
  writeFileSync(temp, `designLabInbox(${JSON.stringify(info)})\n`)
  renameSync(temp, inboxFile)
}

// What inbox.js says while this helper listens, and again with a fresh beat, while it is still its own.
let listening = null
const ownsInbox = () => existsSync(inboxFile) && readFileSync(inboxFile, 'utf8').includes(token)
function beat() {
  if (ownsInbox()) writeInbox({ ...listening, beat: Date.now() })
}

function finish(message) {
  console.log(message)
  if (ownsInbox()) writeInbox(null)
  process.exit(0)
}

// The queue taken, the wait ends with it. Nothing queued, it waits on.
function takeAndFinish(response) {
  const claimed = claimQueued(screenDir)
  if (!claimed.length) return false
  markTaken(screenDir, claimed, agent?.name)
  const text = notesText(lab, claimed, process.cwd())
  if (response) response.on('finish', () => finish(text))
  else finish(text)
  return true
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
  if (request.method !== 'POST') return reply(404, 'not found')
  // The studio server queued a note and asks this helper to take it.
  if (url.pathname === '/take') {
    if (!takeAndFinish(response)) return reply(409, 'nothing queued')
    return reply(200, 'taken')
  }
  // inbox.mjs --stop, or a chat that listens now in place of this helper.
  if (url.pathname === '/stop') {
    response.on('finish', () => finish(`Stopped listening for studio notes on ${where}: another listener took over, or --stop. Do not run inbox.mjs again for it; end this turn with only NO_REPLY.`))
    return reply(200, 'stopped')
  }
  const job = url.pathname.slice(1)
  if (job !== 'notes' && /^[a-z]+$/.test(job)) return passJob(job, request, reply)
  if (url.pathname !== '/notes') return reply(404, 'not found')
  // A send from a file page: queued first, as the studio server does, then taken with the rest.
  let body = ''
  request.setEncoding('utf8')
  request.on('data', (chunk) => {
    body += chunk
  })
  request.on('end', () => {
    queueNote(screenDir, body)
    recordSend(screenDir, body, { via: 'queue', to: agent?.name })
    takeAndFinish(response)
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
  if (queuedNotes(screenDir).length && takeAndFinish()) return
  const waited = now - started
  if (waited >= WAIT_MINUTES * MINUTE_MS || waited + longestGap >= LIMIT_MINUTES * MINUTE_MS) {
    return finish(`No studio notes in ${Math.min(WAIT_MINUTES, Math.floor(waited / MINUTE_MS))} minutes. Run inbox.mjs again in the background to keep listening, and end this turn with only NO_REPLY.`)
  }
  beat()
}

server.listen(0, '127.0.0.1', () => {
  listening = { port: server.address().port, token, ...(agent ? { agent: agent.name } : {}) }
  writeInbox({ ...listening, beat: Date.now() })
  setInterval(tick, BEAT_MS)
  console.log(`Waiting up to ${WAIT_MINUTES} minutes for studio notes for ${where}`)
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => finish('Stopped before any notes came.'))
