import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Waits for the studio's Send to agent, saves and prints its message as it came, then exits: the notes,
// the pick (a Pick: line after the Round: line) or both, for the skill to act on. Run it in the
// background: a harness that wakes the agent when a background command ends hands it the message.
// Meanwhile, in a blockout or storyboard round, the studio's Generate runs the blockout skill's
// generate.mjs here, and in a storyboard round its Make a preview, Make the final and Make the voice
// run the storyboard skill's clip.mjs and voice.mjs; none of them ends the wait. The studio's Connect
// Atlas Cloud card asks here whether there is an Atlas Cloud key, and saves or removes the one in the
// Keychain, through the blockout skill's atlas.mjs.
const WAIT_MINUTES = 110
const script = name => fileURLToPath(new URL(name, import.meta.url))
const GENERATE_SCRIPT = script('../../blockout/scripts/generate.mjs')
const CLIP_SCRIPT = script('../../storyboard/scripts/clip.mjs')
const VOICE_SCRIPT = script('../../storyboard/scripts/voice.mjs')
const ATLAS_SCRIPT = script('../../blockout/scripts/atlas.mjs')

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
  // The key's routes take POST from the studio alone, which a browser always sends with its Origin.
  if (url.pathname.startsWith('/atlas/')) return request.method === 'POST' && origin === 'null' ? atlasRoute(request, url.pathname.slice('/atlas/'.length), reply) : reply(403, 'forbidden')
  if (request.method === 'POST' && url.pathname === '/generate') return readJob(request, reply, generateArgs)
  if (request.method === 'POST' && url.pathname === '/clip') return readJob(request, reply, clipArgs)
  if (request.method === 'POST' && url.pathname === '/voice') return readJob(request, reply, voiceArgs)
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

// Where each script keeps what it makes, in the screen folder.
const FOLDERS = { 'generate.mjs': 'generated', 'clip.mjs': 'clips', 'voice.mjs': 'voice' }
const NAME = /^[\w.-]+$/
const isLabel = label => String(label ?? '').split('--').length <= 2 && String(label ?? '').split('--').every(part => NAME.test(part))

// One Generate from the studio: { round, label, model, count }.
function generateArgs(job) {
  const [variant, screen] = String(job.label ?? '').split('--')
  if (!NAME.test(String(job.round)) || !isLabel(job.label) || !/^[\w./-]+$/.test(String(job.model)) || ![1, 2, 3, 4].includes(job.count)) return null
  return [GENERATE_SCRIPT, screenDir, '--round', job.round, '--variant', variant, ...(screen === undefined ? [] : ['--screen', screen]), '--model', job.model, '--count', String(job.count)]
}

// One clip from the storyboard studio: { round, label, pass, still }, still a file in generated/ or null.
function clipArgs(job) {
  if (!NAME.test(String(job.round)) || !isLabel(job.label) || !['draft', 'final'].includes(job.pass) || (job.still != null && !/^[\w.-]+\.png$/.test(String(job.still)))) return null
  return [CLIP_SCRIPT, screenDir, '--round', job.round, '--shot', job.label, '--pass', job.pass, ...(job.still ? ['--still', job.still] : [])]
}

// VO from the storyboard studio: { round, labels }, an empty list for every line with no clip yet.
function voiceArgs(job) {
  if (!NAME.test(String(job.round)) || !Array.isArray(job.labels) || !job.labels.every(isLabel)) return null
  return [VOICE_SCRIPT, screenDir, '--round', job.round, ...job.labels.flatMap(label => ['--shot', label])]
}

// A job from the studio as JSON. It runs the script with --json and streams its lines back, one JSON
// object a line, as they come. When the studio cancels, the request closes and the script stops.
function readJob(request, reply, argsFor) {
  let body = ''
  request.setEncoding('utf8')
  request.on('data', (chunk) => {
    body += chunk
  })
  request.on('end', async () => {
    let job
    try { job = JSON.parse(body) }
    catch { return reply(400, 'not JSON') }
    const args = argsFor(job)
    if (!args) return reply(400, 'bad request')
    if (!existsSync(args[0])) return reply(404, `${args[0].split('/').pop()} is not here`)
    // With no key the script could only fail: the studio shows its Connect Atlas Cloud card instead.
    if (existsSync(ATLAS_SCRIPT) && !(await import(ATLAS_SCRIPT)).readApiKey()) return reply(200, `${JSON.stringify({ type: 'error', noKey: true, text: 'No Atlas Cloud API key yet. Connect Atlas Cloud in the panel, then try again.' })}\n`, 'application/x-ndjson')
    run(args, reply)
  })
}

function run(args, reply) {
  const { response } = reply
  const child = spawn(process.execPath, [...args, '--json'], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] })
  const name = args[0].split('/').pop()
  response.writeHead(200, { ...reply.headers, 'Content-Type': 'application/x-ndjson; charset=utf-8' })
  let lines = ''
  let errors = ''
  let failed = false
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk) => {
    lines += chunk
    const complete = lines.slice(0, lines.lastIndexOf('\n') + 1)
    lines = lines.slice(complete.length)
    for (const line of complete.split('\n').filter(Boolean)) {
      let event = null
      try { event = JSON.parse(line) }
      catch {}
      if (event?.type === 'error') failed = true
      if (event?.type === 'result') console.log(`Generated ${relative(process.cwd(), join(screenDir, FOLDERS[name], event.result.file))} with ${event.result.model}`)
      response.write(`${line}\n`)
    }
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk) => {
    errors = (errors + chunk).slice(-2000)
  })
  child.on('close', (code) => {
    if (code && !failed) response.write(`${JSON.stringify({ type: 'error', text: errors.trim().split('\n').slice(-3).join(' ') || `${name} stopped with code ${code}` })}\n`)
    response.end()
  })
  response.on('close', () => {
    if (child.exitCode === null) child.kill('SIGTERM')
  })
}

// The Atlas Cloud key, for the studio's Connect Atlas Cloud card. status says whether there is a key,
// key checks a pasted one with Atlas Cloud and saves it in the Keychain, remove deletes the Keychain
// item. A reply names the key by its last 4 characters at most: { key: 'none' }; { key: 'saved' or
// 'env', ending, balance }, balance { amount, currency } or null when Atlas Cloud cannot say; { key:
// 'refused', ending }, a saved key Atlas Cloud no longer takes. key answers { refused: true } for a key
// Atlas Cloud does not take, and saves nothing; any failure is { error }, with no key in it. Both come
// with 200, as the studio's answers, so the browser logs no failed request.
async function atlasRoute(request, action, reply) {
  const answer = (status, json) => reply(status, JSON.stringify(json), 'application/json')
  if (!['status', 'key', 'remove'].includes(action)) return answer(404, { error: 'not found' })
  if (!existsSync(ATLAS_SCRIPT)) return answer(404, { error: 'The blockout skill\'s atlas.mjs is not here.' })
  const atlas = await import(ATLAS_SCRIPT)
  let body = ''
  request.setEncoding('utf8')
  for await (const chunk of request) {
    body += chunk
    if (body.length > 4096) return answer(413, { error: 'Too long for a key.' })
  }
  let pasted = ''
  try {
    if (action === 'remove') await atlas.removeApiKey()
    if (action !== 'key') return answer(200, await atlasStatus(atlas))
    try { pasted = String(JSON.parse(body).key ?? '').trim() }
    catch {}
    if (!atlas.isKeyShaped(pasted)) return answer(200, { refused: true })
    const checked = await atlas.checkApiKey(pasted)
    if (checked.refused) return answer(200, { refused: true })
    await atlas.saveApiKey(pasted)
    return answer(200, { key: 'saved', ending: atlas.keyEnding(pasted), balance: checked.balance })
  }
  catch (error) {
    return answer(200, { error: atlas.scrubKeys(error?.message || error, pasted) })
  }
}

async function atlasStatus(atlas) {
  const { key, from } = atlas.findApiKey()
  if (!key) return { key: 'none' }
  const ending = atlas.keyEnding(key)
  const checked = await atlas.checkApiKey(key).catch(() => ({ balance: null }))
  if (checked.refused && from === 'keychain') return { key: 'refused', ending }
  return { key: from === 'env' ? 'env' : 'saved', ending, balance: checked.balance ?? null }
}

server.listen(0, '127.0.0.1', () => {
  writeInbox({ port: server.address().port, token })
  console.log(`Waiting up to ${WAIT_MINUTES} minutes for studio notes for ${relative(process.cwd(), screenDir) || '.'}`)
})
setTimeout(() => finish(`No studio notes in ${WAIT_MINUTES} minutes. Run inbox.mjs again to keep waiting.`), WAIT_MINUTES * 60 * 1000)
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => finish('Stopped before any notes came.'))
