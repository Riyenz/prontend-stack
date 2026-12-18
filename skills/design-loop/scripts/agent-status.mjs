import { closeSync, existsSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// A lab's status.js, next to its rounds.js: what its agent is doing now, each send of notes and where
// its notes stand, the round being made, and the studio's jobs. Open tabs read it as they read
// rounds.js, from the file or from the studio server, and show it in the status bar. inbox.mjs, the
// studio server, the round builds and the agent's status.mjs write it, one at a time, under a lock.
//
//   sends   [{ id, round, at, via, to, notes, took, working, built, answers }], oldest first. id is the
//           message's "Send id:" line; round the round it was sent from; at when it reached an inbox or
//           the studio server; via 'agent', taken by a waiting inbox.mjs, or 'orca', handed to the
//           agent's chat; notes its refs, 'general', 'pin 3', 'pick', 'final', 'post' or 'request'; took when
//           the agent had it; working when the agent last said it works on it; built the round built
//           after it; answers by ref, { state: 'answered' or 'not-done', text, at }.
//   now     { text, at, since }: the agent's own line, when it last said it, and since when it says it.
//   agent   the agent's name, as the last send or status.mjs gave it, for a tab that has no other.
//   making  { round, started, at, done, total, unit }: a round being built, as far as its build can tell.
//   jobs    [{ id, kind, label, round, variant, person, text, started, at, state, ended }]: the
//           studio's Make and Generate jobs, state 'running', 'done' or 'failed'.
//   chat    { id, bot, at }: the Orca chat that builds the piece, as its agent gave it to a round
//           build in PRONTEND_CHAT, and the bot it is a chat of, or null when the build could not
//           tell. The studio sends it with each message that wakes that bot, so it lands there.
export const STATUS_FILE = 'status.js'
const LOCK = '.status.lock'
const KEEP_SENDS = 20
const KEEP_ENDED_JOBS = 20
const ENDED_JOB_MS = 6 * 60 * 60 * 1000
const STALE_LOCK_MS = 5000

const empty = () => ({ sends: [], now: null, making: null, jobs: [] })

export function readStatus(dir) {
  try {
    const info = JSON.parse(/^designLabStatus\((.*)\)\s*$/s.exec(readFileSync(join(dir, STATUS_FILE), 'utf8'))[1])
    return info && typeof info === 'object' ? { ...empty(), ...info } : empty()
  }
  catch { return empty() }
}

// An empty status.js, so an open tab never asks for a missing file. A build calls it.
export function ensureStatus(dir) {
  if (!existsSync(join(dir, STATUS_FILE))) writeFileSync(join(dir, STATUS_FILE), 'designLabStatus(null)\n')
}

const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

// Reads status.js, lets change edit it, and writes it back, while it holds the lab's lock: the writers
// are separate processes. A lock older than a few seconds is from one that died. Never throws: the
// status is a courtesy, and no build, send or job fails on it.
export function updateStatus(dir, change) {
  const lock = join(dir, LOCK)
  try {
    for (let tries = 0; ; tries++) {
      try {
        closeSync(openSync(lock, 'wx'))
        break
      }
      catch (error) {
        if (error.code !== 'EEXIST' || tries > 300) throw error
        try {
          if (Date.now() - statSync(lock).mtimeMs > STALE_LOCK_MS) rmSync(lock, { force: true })
        }
        catch {}
        pause(10)
      }
    }
    try {
      const status = readStatus(dir)
      change(status)
      status.sends = status.sends.slice(-KEEP_SENDS)
      const now = Date.now()
      const ended = status.jobs.filter(job => job.state !== 'running' && now - job.ended < ENDED_JOB_MS).slice(-KEEP_ENDED_JOBS)
      status.jobs = status.jobs.filter(job => job.state === 'running' || ended.includes(job))
      status.updated = now
      const temp = join(dir, `.${STATUS_FILE}.${process.pid}.tmp`)
      writeFileSync(temp, `designLabStatus(${JSON.stringify(status)})\n`)
      renameSync(temp, join(dir, STATUS_FILE))
      return status
    }
    finally {
      rmSync(lock, { force: true })
    }
  }
  catch {
    return null
  }
}

// A studio message's send: { id, round, notes }, from its "Send id:" and "Round:" lines and the notes
// in it, or null for a message with no id, as from a page built before the studio tracked notes.
export function readSend(text) {
  const id = /^Send id: ([\w-]{4,40})$/m.exec(text)?.[1]
  if (!id) return null
  const notes = []
  if (/^## General note$/m.test(text)) notes.push('general')
  for (const [, number] of text.matchAll(/^- Pin (\d+)\b/gm)) {
    if (!notes.includes(`pin ${number}`)) notes.push(`pin ${number}`)
  }
  if (/^(?:Pick|Approve script|Approve frames|Use picture): /m.test(text)) notes.push('pick')
  if (/^Variant: /m.test(text)) notes.push('final')
  if (/^Ready to post: /m.test(text)) notes.push('post')
  return { id, round: /^Round: ([\w.-]+)/m.exec(text)?.[1] ?? null, notes: notes.length ? notes : ['request'] }
}

// The message as the agent reads it: the send's id is for status.js alone.
export const withoutSendId = text => text.replace(/^Send id: [\w-]+\n/m, '')

// A send reached the agent: through a waiting inbox.mjs, which took it, or to its chat in Orca. The
// inbox and the studio server may both record one send: the first time it came stays.
export function recordSend(dir, text, { via, to = null, took = false }) {
  const send = readSend(text)
  if (!send) return null
  return updateStatus(dir, (status) => {
    const at = Date.now()
    let known = status.sends.find(item => item.id === send.id)
    if (!known) {
      known = { ...send, at, via, ...(to ? { to } : {}), took: null, working: null, built: null, answers: {} }
      status.sends.push(known)
    }
    if (took) {
      known.took ??= at
      known.via = 'agent'
    }
    if (to) status.agent = to
  })
}

// A send the agent has not finished: nothing built since, and a note in it not answered.
export const isOpen = send => !send.built && send.notes.some(ref => !send.answers?.[ref])

// The agent's line, what it is doing now: every open send is the agent's then, and in work. agent is its
// name, when it has one.
export function agentSays(dir, text, { agent = null } = {}) {
  return updateStatus(dir, (status) => {
    const at = Date.now()
    if (agent) status.agent = agent
    status.now = { text, at, since: status.now?.text === text ? status.now.since : at }
    for (const send of status.sends.filter(isOpen)) {
      send.took ??= at
      send.working = at
    }
  })
}

// The agent is done for now, with no round to build: its line goes.
export function agentDone(dir) {
  return updateStatus(dir, (status) => {
    status.now = null
  })
}

// 'general', 'pick', 'final', 'post', 'pin 3' from what an agent types: general, pin 3, 3, post, or all.
export function noteRef(given) {
  const text = String(given ?? '').trim().toLowerCase()
  const number = /^(?:pin\s*)?(\d+)$/.exec(text)?.[1]
  if (number) return `pin ${Number(number)}`
  return ['general', 'pick', 'final', 'post', 'request', 'all'].includes(text) ? text : null
}

// The agent answers a note, or says it did not do it, in one line: the newest send that holds it. all
// answers every note of the newest send. Returns { send, refs }, or { error } naming the notes it could
// answer. The line goes once nothing is left open.
export function answerNote(dir, given, state, text, { agent = null } = {}) {
  const ref = noteRef(given)
  let found = null
  const status = updateStatus(dir, (status) => {
    if (agent) status.agent = agent
    const holder = [...status.sends].reverse().find(send => ref === 'all' || send.notes.includes(ref))
    if (!holder) return
    const at = Date.now()
    const refs = ref === 'all' ? holder.notes : [ref]
    holder.answers ??= {}
    for (const one of refs) holder.answers[one] = { state, text, at }
    holder.took ??= at
    found = { send: holder.id, round: holder.round, refs }
    if (!status.sends.some(isOpen)) status.now = null
  })
  if (found) return found
  const sends = readStatus(dir).sends
  const known = sends.at(-1)?.notes ?? []
  if (!status) return { error: 'Could not write status.js.' }
  return { error: ref ? `No sent note "${given}" to answer.${known.length ? ` The newest send has: ${known.join(', ')}.` : ' The studio has no send on record.'}` : `"${given}" is not a note: name general, pick, final, post, a pin's number such as 3, or all.` }
}

// Where a round comes in the loop: concepts 0, round-<n> n.
const rank = round => Number(/^round-(\d+)$/.exec(String(round))?.[1] ?? 0)

// A round build starts, and as it goes, how far it got.
export function startMaking(dir, round, { total = null, unit = null } = {}) {
  return updateStatus(dir, (status) => {
    const at = Date.now()
    status.making = { round, started: at, at, done: 0, total, unit }
  })
}

export function makingProgress(dir, done, total) {
  return updateStatus(dir, (status) => {
    if (!status.making) return
    Object.assign(status.making, { at: Date.now(), done, ...(total ? { total } : {}) })
  })
}

// The build ended. Built, every send the agent had before it started that came from this round or an
// earlier one is in it, unless the agent answered its notes otherwise, and the agent's line goes.
export function finishMaking(dir, round, { built }) {
  return updateStatus(dir, (status) => {
    const started = status.making?.round === round ? status.making.started : Date.now()
    status.making = null
    if (!built) return
    // The Review page of Improve mode is built from the screen as it was, not from what was sent.
    if (round !== 'now') for (const send of status.sends) {
      if (send.built || send.at > started || rank(send.round) > rank(round)) continue
      if (!send.notes.some(ref => !send.answers?.[ref])) continue
      send.built = round
      send.builtAt = Date.now()
    }
    status.now = null
  })
}

// A round build records the Orca chat its agent works in, from PRONTEND_CHAT: an id as \`orca bot chats\`
// prints it. A build without one keeps the chat recorded before.
export function recordChat(dir, id, bot) {
  const chat = String(id ?? '').trim()
  if (!/^[\w.:-]{1,128}$/.test(chat)) return null
  return updateStatus(dir, (status) => {
    status.chat = { id: chat, bot: typeof bot === 'string' ? bot : null, at: Date.now() }
  })
}

// The studio's jobs: one starts, says how it goes, and ends.
export function jobStarted(dir, job) {
  return updateStatus(dir, (status) => {
    const at = Date.now()
    status.jobs.push({ ...job, text: 'Starting', started: at, at, state: 'running' })
  })
}

export function jobSays(dir, id, text) {
  return updateStatus(dir, (status) => {
    const job = status.jobs.find(item => item.id === id)
    if (job?.state === 'running') Object.assign(job, { text, at: Date.now() })
  })
}

export function jobEnded(dir, id, { failed, text }) {
  return updateStatus(dir, (status) => {
    const job = status.jobs.find(item => item.id === id)
    if (job?.state === 'running') Object.assign(job, { state: failed ? 'failed' : 'done', ...(text ? { text } : {}), at: Date.now(), ended: Date.now() })
  })
}

// The studio server starts: a job it was running when it stopped ran out with it.
export function endRunningJobs(dir, text) {
  if (!readStatus(dir).jobs.some(job => job.state === 'running')) return null
  return updateStatus(dir, (status) => {
    for (const job of status.jobs.filter(item => item.state === 'running')) Object.assign(job, { state: 'failed', text, at: Date.now(), ended: Date.now() })
  })
}
