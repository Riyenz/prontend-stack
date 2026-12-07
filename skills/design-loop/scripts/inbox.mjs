import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, relative, resolve } from 'node:path'
import { atlasRoute, jobsNow } from './jobs.mjs'
import { runningAgent, setBuilder } from './labs.mjs'

// Waits for the studio's Send notes or the step's primary, saves and prints its message as it came, then
// exits: the notes, and the decision on a line after the Round: line, for the skill to act on: Pick: for
// a concept used or a variant to carry forward, Approve script: or Approve frames: in a storyboard, or a
// final, whose message opens with its own title and in a storyboard has a Final export: line. Run it in the
// background: a harness that wakes the agent when a background command ends hands it the message.
// Meanwhile, in a blockout or storyboard round, the studio's Generate runs the blockout skill's
// generate.mjs here, and in a storyboard round its Make a preview, Make the final and Make the voice
// run the storyboard skill's clip.mjs and voice.mjs; none of them ends the wait. The studio's Connect
// Atlas Cloud card asks here whether there is an Atlas Cloud key, and saves or removes the one in the
// Keychain, through the blockout skill's atlas.mjs. jobs.mjs holds both.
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
// The Orca bot waiting here, by name, so the studio says who gets the notes; it builds the lab too.
const agent = runningAgent()
if (agent) setBuilder(screenDir, agent)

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
  if (request.method === 'POST' && job !== 'notes') {
    const jobs = await jobsNow()
    if (jobs.JOBS.includes(job)) return jobs.runJob(job, request, reply, { screenDir, cwd: process.cwd() })
  }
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
  writeInbox({ port: server.address().port, token, ...(agent ? { agent: agent.name } : {}) })
  console.log(`Waiting up to ${WAIT_MINUTES} minutes for studio notes for ${relative(process.cwd(), screenDir) || '.'}`)
})
setTimeout(() => finish(`No studio notes in ${WAIT_MINUTES} minutes. Run inbox.mjs again to keep waiting.`), WAIT_MINUTES * 60 * 1000)
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => finish('Stopped before any notes came.'))
