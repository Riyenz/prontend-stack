import { execFile } from 'node:child_process'
import { createConnection } from 'node:net'
import { request as httpRequest } from 'node:http'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { delimiter, join, relative } from 'node:path'
import { randomBytes } from 'node:crypto'
import { recordSend, withoutSendId } from './agent-status.mjs'
import { labId, readJson, writeCacheFile } from './labs.mjs'

// How a studio send reaches the agent that listens for its lab, never lost on the way.
//
// Every send is written first to the lab's queue, notes/queue/<time>-<random>.md, the message as the
// studio made it. A listener takes it from there: the file moves to notes/<same name>, without its
// Send id line, and status.js records the agent has it. Two takers never get one note: the move is
// one rename, and only one of them makes it.
//
// The listener is the agent that built the round, in one of two ways:
//   a chat in Orca  inbox.mjs, run from the chat, records the chat in labs.json as the lab's listener,
//                   { chat, name, at }. The studio server then sends each note to that chat with
//                   `orca agent send`, which wakes it as a message after its turn has ended. Nothing
//                   runs while it waits.
//   anywhere else   inbox.mjs waits in the background with inbox.js beating, and ends with the notes.
const QUEUE = join('notes', 'queue')
const NOTE = /^[\w.-]+\.md$/

export const queueDir = dir => join(dir, QUEUE)

// Saves a send to the queue; returns its file's name.
export function queueNote(dir, text) {
  mkdirSync(queueDir(dir), { recursive: true })
  const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(3).toString('hex')}.md`
  const temp = join(queueDir(dir), `.${name}.tmp`)
  writeFileSync(temp, text)
  renameSync(temp, join(queueDir(dir), name))
  return name
}

// The queued notes' names, oldest first.
export function queuedNotes(dir) {
  try { return readdirSync(queueDir(dir)).filter(name => NOTE.test(name)).sort() }
  catch { return [] }
}

// Takes every queued note, oldest first: [{ name, text, file }], text as the studio made it and file
// where it is kept now, in notes/. A note another taker moved first is skipped.
export function claimQueued(dir) {
  const claimed = []
  for (const name of queuedNotes(dir)) {
    const file = join(dir, 'notes', name)
    try {
      renameSync(join(queueDir(dir), name), file)
      const text = readFileSync(file, 'utf8')
      writeFileSync(file, withoutSendId(text))
      claimed.push({ name, text, file })
    }
    catch {}
  }
  return claimed
}

// The agent has them now: status.js says so, under its name when it has one.
export function markTaken(dir, claimed, name) {
  for (const note of claimed) recordSend(dir, note.text, { via: 'agent', to: name, took: true })
}

// Notes taken for a chat that could not get them go back to the queue, under the same names.
export function putBack(dir, claimed) {
  for (const note of claimed) {
    try {
      writeFileSync(join(queueDir(dir), note.name), note.text)
      rmSync(note.file, { force: true })
    }
    catch {}
  }
}

// The notes as the agent reads them: each message without its Send id, then the lab's folder and repo,
// as a chat may listen for several labs in other folders, and where the message is kept. from, a folder,
// makes that path relative to it.
export function notesText(lab, claimed, from) {
  return claimed.map((note) => {
    const where = [`Lab folder: ${lab.dir}`, ...(lab.repo ? [`Repo: ${lab.repo}`] : []), `Saved to ${from ? relative(from, note.file) : note.file}`]
    return `${withoutSendId(note.text).replace(/\n$/, '')}\n\n${where.join('\n')}`
  }).join('\n\n---\n\n')
}

// The lab's listening chat in labs.json, { chat, name, at }, or null.
export function readListener(dir) {
  const listener = readJson('labs.json', {}).labs?.[labId(dir)]?.listener
  return typeof listener?.chat === 'string' ? listener : null
}

// Sets the lab's listening chat, or takes it away with null. The lab is in labs.json from its first
// build. Returns whether it changed.
export function writeListener(dir, listener) {
  const labs = readJson('labs.json', {}).labs ?? {}
  const lab = labs[labId(dir)]
  if (!lab) return false
  if (listener) lab.listener = listener
  else if (lab.listener) delete lab.listener
  else return false
  writeCacheFile('labs.json', `${JSON.stringify({ labs }, null, 2)}\n`)
  return true
}

// The orca CLI: ORCA_CLI_COMMAND, as Orca sets it for its terminals, else orca on PATH, which the
// studio server's LaunchAgent has when `serve.mjs start` ran where orca was.
export function orcaCli() {
  const named = process.env.ORCA_CLI_COMMAND
  if (named) return existsSync(named) ? named : null
  for (const folder of (process.env.PATH ?? '').split(delimiter)) {
    if (folder && existsSync(join(folder, 'orca'))) return join(folder, 'orca')
  }
  return null
}

// orca's answer as JSON: { ok, result } or { ok: false, error: { code } }; { ok: false } when it
// could not run or did not answer in time, as when Orca is not open.
function orca(args, timeout = 15000) {
  const cli = orcaCli()
  if (!cli) return Promise.resolve({ ok: false, error: { code: 'no_orca' } })
  return new Promise((done) => {
    execFile(cli, [...args, '--json'], { timeout, maxBuffer: 1 << 20 }, (error, stdout) => {
      try { done(JSON.parse(stdout)) }
      catch { done({ ok: false, error: { code: error?.killed ? 'timeout' : 'no_answer' } }) }
    })
  })
}

// Whether Orca has the chat now: 'chat', 'gone' when Orca says there is no such agent, 'other' for
// an agent that is not a chat, as a terminal, or null when Orca did not answer.
export async function chatState(chat) {
  const answer = await orca(['agent', 'show', `orca_session_id:${chat}`], 5000)
  if (answer.ok) return answer.result?.kind === 'chat' ? 'chat' : 'other'
  return answer.error?.code === 'agent_unknown' ? 'gone' : null
}

// This process's own chat in Orca, its session id, or null when it runs anywhere else: a terminal, or
// outside Orca.
export async function thisChat() {
  const chat = process.env.ORCA_AGENT_SESSION_ID?.trim()
  return chat && await chatState(chat) === 'chat' ? chat : null
}

// Hands text to the chat: queued behind its turn when it is busy, else it starts one. 'sent', 'gone'
// when Orca has no such chat, or 'failed'.
export async function sendToChat(chat, text) {
  const answer = await orca(['agent', 'send', `orca_session_id:${chat}`, text], 30000)
  if (answer.ok && answer.result?.status === 'accepted') return 'sent'
  return answer.error?.code === 'agent_unknown' ? 'gone' : 'failed'
}

// inbox.js while an inbox.mjs waits and still listens: { port, token, agent }, else null. One that
// writes a beat must have written it within BEAT_STALE_MS; one from before beats is asked alone.
const BEAT_STALE_MS = 35000
export async function waitingInbox(dir) {
  let info = null
  try { info = JSON.parse(/designLabInbox\((.*)\)/s.exec(readFileSync(join(dir, 'inbox.js'), 'utf8'))[1]) }
  catch {}
  if (!Number.isInteger(info?.port) || typeof info.token !== 'string') return null
  if (Number.isFinite(info.beat) && Date.now() - info.beat > BEAT_STALE_MS) return null
  const listens = await new Promise((done) => {
    const socket = createConnection({ host: '127.0.0.1', port: info.port, timeout: 500 })
    socket.on('connect', () => {
      socket.destroy()
      done(true)
    })
    socket.on('timeout', () => {
      socket.destroy()
      done(false)
    })
    socket.on('error', () => done(false))
  })
  return listens ? info : null
}

// A POST to a waiting inbox.mjs: /take, to take the queue and end with it, or /stop. Whether it
// answered 200.
export function tellInbox({ port, token }, path) {
  return new Promise((done) => {
    const sending = httpRequest({ host: '127.0.0.1', port, path: `${path}?token=${encodeURIComponent(token)}`, method: 'POST', timeout: 5000 }, (response) => {
      response.resume()
      done(response.statusCode === 200)
    })
    sending.on('timeout', () => sending.destroy())
    sending.on('error', () => done(false))
    sending.end()
  })
}
