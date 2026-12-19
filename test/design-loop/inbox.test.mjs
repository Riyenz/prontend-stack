// inbox.mjs, the listener. Outside an Orca chat it waits, and ends with code 0 when its wait ends: with
// no notes once the wait is over, at once when notes come or were queued before it started, at the
// next beat for a note queued while it waits, and when stopped. A minute lasts 50 ms here
// (PRONTEND_INBOX_MINUTE_MS), so the 110-minute wait is 5.5 s and the caller's 2-hour limit 6 s. The
// Mac's sleep is the helper stopped with SIGSTOP and woken with SIGCONT: after a 5-minute nap it waits
// on to the end; woken from a sleep longer than the time left before the caller's limit, it ends at
// that wake, before the limit comes: a Mac asleep on battery with its lid closed once slept through
// both, and the caller stopped it. Each time it clears inbox.js, so the studio drops it at once.
// In an Orca chat, with the orca mock, it records the chat as the lab's listener and returns at once,
// once per chat; another chat takes over; queued notes print as it arms; --stop ends it.
// studio.test.mjs runs it.
// Run: node test/design-loop/inbox.test.mjs
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { registerLab, readJson } from '../../skills/design-loop/scripts/labs.mjs'
import { queueNote, queuedNotes } from '../../skills/design-loop/scripts/listen.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const inboxScript = resolve(here, '../../skills/design-loop/scripts/inbox.mjs')
const ok = text => console.log(`ok  ${text}`)
const MINUTE_MS = 50
const sleep = ms => new Promise(done => setTimeout(done, ms))

const repo = realpathSync(mkdtempSync(join(tmpdir(), 'studio-inbox-test-')))
const children = new Set()
process.on('exit', () => children.forEach(child => child.kill('SIGKILL')))

function screen(name) {
  const dir = join(repo, '.design-lab', name)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'rounds.js'), 'designLabRounds([])\n')
  return dir
}
const readInbox = dir => JSON.parse(/designLabInbox\((.*)\)/s.exec(readFileSync(join(dir, 'inbox.js'), 'utf8'))[1])

// The helper for a screen, once it listens. ended() is how it ended, or a kill after the time given,
// so a helper that would not end fails the test instead of hanging it.
async function startInbox(name, env = {}) {
  const child = spawn(process.execPath, [inboxScript, `.design-lab/${name}`], { cwd: repo, env: { ...process.env, ...env } })
  children.add(child)
  let out = ''
  child.stdout.on('data', (chunk) => { out += chunk })
  child.stderr.on('data', (chunk) => { out += chunk })
  const exit = new Promise(done => child.on('exit', (code, signal) => {
    children.delete(child)
    done({ code, signal, out, at: Date.now() })
  }))
  while (!out.includes('Waiting up to 110 minutes')) {
    if (child.exitCode !== null) throw new Error(`inbox.mjs ended before it listened:\n${out}`)
    await sleep(10)
  }
  const ended = (within) => {
    const deadline = setTimeout(() => child.kill('SIGKILL'), within)
    return exit.then((result) => {
      clearTimeout(deadline)
      return result.signal === 'SIGKILL' ? { ...result, code: `still running after ${within} ms` } : result
    })
  }
  return { child, ended, listening: Date.now() }
}

function post(port, token, body) {
  return new Promise((done, fail) => {
    const sending = request({ host: '127.0.0.1', port, path: `/notes?token=${token}`, method: 'POST', headers: { Origin: 'null' } }, (response) => {
      response.resume()
      done(response.statusCode)
    })
    sending.on('error', fail)
    sending.end(body)
  })
}

const NO_NOTES = /^No studio notes in (\d+) minutes\. Run inbox\.mjs again in the background to keep listening, and end this turn with only NO_REPLY\.$/m
const fast = { PRONTEND_INBOX_MINUTE_MS: String(MINUTE_MS) }

// ---- The wait ends, after a short nap, and a long sleep ends it at the wake

const napDir = screen('nap')
const sleepDir = screen('asleep')
const [nap, asleep] = await Promise.all([startInbox('nap', fast), startInbox('asleep', fast)])
assert.equal(readInbox(napDir).port > 0, true, 'inbox.js says where the helper listens')

// A 5-minute nap from minute 3: another as long still ends the wait before the limit, so it waits on.
await sleep(3 * MINUTE_MS)
nap.child.kill('SIGSTOP')
asleep.child.kill('SIGSTOP')
await sleep(5 * MINUTE_MS)
nap.child.kill('SIGCONT')
// The other sleeps 70 minutes: woken about 75 minutes in, with 45 left before the limit, it ends at once.
await sleep(65 * MINUTE_MS)
const woke = Date.now()
asleep.child.kill('SIGCONT')

const slept = await asleep.ended(40 * MINUTE_MS)
assert.equal(slept.code, 0, `the helper woken from a long sleep ends with code 0:\n${slept.out}`)
assert.ok(slept.at - woke < 15 * MINUTE_MS, `it ends at the wake, ${slept.at - woke} ms after it`)
const minutes = Number(NO_NOTES.exec(slept.out)?.[1])
assert.ok(minutes >= 70 && minutes < 110, `it says the minutes it waited:\n${slept.out}`)
assert.equal(readInbox(sleepDir), null, 'it clears inbox.js, so the studio drops it at once')
ok(`woken from a 70-minute sleep with 45 minutes left before the caller's limit, inbox.mjs ends at the wake, with code 0, after ${minutes} minutes`)

const waited = await nap.ended(60 * MINUTE_MS)
assert.equal(waited.code, 0, `the helper ends with code 0 when its wait is over:\n${waited.out}`)
assert.equal(NO_NOTES.exec(waited.out)?.[1], '110', `the line is as before:\n${waited.out}`)
assert.ok(waited.at - nap.listening >= 100 * MINUTE_MS, `a short nap does not end the wait early: ${waited.at - nap.listening} ms`)
assert.equal(readInbox(napDir), null, 'it clears inbox.js')
ok(`after a 5-minute nap, inbox.mjs waits the 110 minutes, says so and ends with code 0, ${waited.at - nap.listening} ms in at ${MINUTE_MS} ms a minute`)

// ---- Notes come, with the real minute: it ends at once

const notesDir = screen('notes')
const taking = await startInbox('notes')
const { port, token } = readInbox(notesDir)
assert.equal(await post(port, token, 'Design notes from the design-loop studio.\n\n## General note\n\nThe title reads small.\n'), 200)
const took = await taking.ended(3000)
assert.equal(took.code, 0, `the helper ends with code 0 when notes come:\n${took.out}`)
assert.match(took.out, /## General note\n\nThe title reads small\.\n\nLab folder: .+\/\.design-lab\/notes\nSaved to \.design-lab\/notes\/notes\/[^\n]+\.md\n$/)
assert.deepEqual(readdirSync(join(notesDir, 'notes')).filter(name => name.endsWith('.md')).length, 1, 'it saves the notes')
assert.deepEqual(queuedNotes(notesDir), [], 'and none is left in the queue')
assert.equal(readInbox(notesDir), null, 'it clears inbox.js')
ok(`notes sent: inbox.mjs prints and saves them, clears inbox.js and ends with code 0 in ${took.at - taking.listening} ms`)

// ---- Stopped, with the real minute

const stopDir = screen('stopped')
const stopping = await startInbox('stopped')
stopping.child.kill('SIGTERM')
const stopped = await stopping.ended(3000)
assert.equal(stopped.code, 0, `the helper ends with code 0 when stopped:\n${stopped.out}`)
assert.match(stopped.out, /^Stopped before any notes came\.$/m)
assert.equal(readInbox(stopDir), null, 'it clears inbox.js')
ok('stopped: inbox.mjs says so, clears inbox.js and ends with code 0')

// ---- The queue: a note saved before the helper starts, or while it waits

// inbox.mjs run to its end, for an arm that returns at once: { code, out }.
function runInbox(name, args = [], env = {}) {
  const result = spawnSync(process.execPath, [inboxScript, `.design-lab/${name}`, ...args], { cwd: repo, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 15000 })
  return { code: result.status, out: result.stdout + result.stderr }
}
const NOTE = name => `Design notes from the design-loop studio.\nScreen: .design-lab/${name}\nRound: round-1\nSend id: ${name}-send\n\n## General note\n\nThe ${name} title reads small.\n`

const earlyDir = screen('early')
queueNote(earlyDir, NOTE('early'))
const early = runInbox('early')
assert.equal(early.code, 0, early.out)
assert.match(early.out, /^Design notes from the design-loop studio\.\nScreen: \.design-lab\/early\nRound: round-1\n\n## General note\n\nThe early title reads small\.\n\nLab folder: .+\/\.design-lab\/early\nSaved to \.design-lab\/early\/notes\/[^\n]+\.md\n$/, 'it prints the queued note with its lab folder, without its Send id, and where it is kept')
assert.deepEqual(queuedNotes(earlyDir), [], 'the queue is empty')
assert.ok(!existsSync(join(earlyDir, 'inbox.js')), 'it never waited, so it wrote no inbox.js')
ok('a note queued before inbox.mjs starts: it prints it at once and ends with code 0, the queue empty')

const laterDir = screen('later')
const later = await startInbox('later', fast)
queueNote(laterDir, NOTE('later'))
const laterEnd = await later.ended(30 * MINUTE_MS)
assert.equal(laterEnd.code, 0, laterEnd.out)
assert.match(laterEnd.out, /The later title reads small\.\n\nLab folder: [^\n]+\nSaved to /)
assert.ok(laterEnd.at - later.listening < 20 * MINUTE_MS, `it takes it at the next beat: ${laterEnd.at - later.listening} ms`)
assert.equal(readInbox(laterDir), null, 'it clears inbox.js')
ok('a note queued while inbox.mjs waits, with no word to it: it takes it at its next beat and ends')

// ---- One listener: a second inbox.mjs leaves the first waiting; --stop ends it

const twiceDir = screen('twice')
const first = await startInbox('twice')
const second = runInbox('twice')
assert.deepEqual([second.code, second.out], [0, 'Already listening: an inbox.mjs waits for studio notes on .design-lab/twice.\n'])
assert.equal(first.child.exitCode, null, 'the first still waits')
const stopTwice = runInbox('twice', ['--stop'])
assert.equal(stopTwice.code, 0, stopTwice.out)
assert.match(stopTwice.out, /^Stopped listening for studio notes on \.design-lab\/twice\. A note sent from now on waits in its notes\/queue\/ until an agent listens again\.$/m)
const firstEnd = await first.ended(3000)
assert.equal(firstEnd.code, 0)
assert.match(firstEnd.out, /Stopped listening for studio notes on \.design-lab\/twice: another listener took over, or --stop\. Do not run inbox\.mjs again for it; end this turn with only NO_REPLY\./)
assert.equal(readInbox(twiceDir), null)
ok('a second inbox.mjs for a lab says Already listening and leaves the first; --stop ends the first, which says not to start again')

// ---- In an Orca chat: the chat listens, with nothing left running

const bin = join(repo, 'orca-bin')
mkdirSync(bin, { recursive: true })
writeFileSync(join(bin, 'orca'), `#!/bin/sh\nexec "${process.execPath}" "${join(here, 'serve-mocks/orca-mock.mjs')}" "$@"\n`)
chmodSync(join(bin, 'orca'), 0o755)
const orcaState = join(repo, 'orca-state')
const orcaLog = join(repo, 'orca.jsonl')
const inChat = chat => ({ ORCA_AGENT_SESSION_ID: chat, ORCA_CLI_COMMAND: join(bin, 'orca'), MOCK_ORCA_FILE: orcaState, MOCK_ORCA_LOG: orcaLog })
const listenerOf = dir => readJson('labs.json', {}).labs?.[Object.keys(readJson('labs.json', {}).labs).find(id => readJson('labs.json', {}).labs[id].dir === dir)]?.listener ?? null

const chatDir = screen('chat')
const unbuilt = runInbox('chat', [], inChat('chat-nova'))
assert.deepEqual([unbuilt.code, unbuilt.out], [1, '.design-lab/chat is not in the studio\'s labs.json yet. Build a round first.\n'])
registerLab({ dir: chatDir, repo, folder: '.design-lab/chat' })
const waitingThere = await startInbox('chat')
const armed = runInbox('chat', [], inChat('chat-nova'))
assert.deepEqual([armed.code, armed.out], [0, 'Listening for studio notes on .design-lab/chat in this chat. Prontend Studio sends each note here as a message, also after this turn ends; nothing keeps running meanwhile.\n'])
assert.deepEqual(Object.keys(listenerOf(chatDir)), ['chat', 'at'])
assert.equal(listenerOf(chatDir).chat, 'chat-nova')
const replaced = await waitingThere.ended(3000)
assert.match(replaced.out, /another listener took over/, 'the chat stops the inbox.mjs that waited: a lab has one listener')
ok('in an Orca chat, inbox.mjs records the chat as the lab\'s listener, returns at once and stops a waiting inbox.mjs; with no build yet, it says to build first')

const again = runInbox('chat', [], inChat('chat-nova'))
assert.deepEqual([again.code, again.out], [0, 'Already listening for studio notes on .design-lab/chat in this chat. Prontend Studio sends each note here as a message, also after this turn ends; nothing keeps running meanwhile.\n'])
queueNote(chatDir, NOTE('chat'))
const other = runInbox('chat', [], inChat('chat-scout'))
assert.equal(other.code, 0, other.out)
assert.match(other.out, /The chat title reads small\.\n\nLab folder: [^\n]+\nRepo: [^\n]+\nSaved to \.design-lab\/chat\/notes\/[^\n]+\.md\n\nListening for studio notes on \.design-lab\/chat in this chat now, in place of the chat that listened before\. .+ Apply the notes above as studio notes\.\n$/s)
assert.equal(listenerOf(chatDir).chat, 'chat-scout')
assert.deepEqual(queuedNotes(chatDir), [])
ok('armed again from the same chat, nothing changes; from another chat, it listens in place of the first and gets the queued note at once')

const notMine = runInbox('chat', ['--stop'], inChat('chat-nova'))
assert.equal(notMine.code, 0)
assert.equal(listenerOf(chatDir).chat, 'chat-scout', 'a chat that no longer listens cannot stop the one that does')
const stopChat = runInbox('chat', ['--stop'], inChat('chat-scout'))
assert.equal(stopChat.code, 0)
assert.equal(listenerOf(chatDir), null)
ok('--stop from the listening chat takes it away; from another chat it leaves it')

writeFileSync(orcaState, JSON.stringify({ kind: 'terminal' }))
const terminal = await startInbox('chat', inChat('term-nova'))
assert.equal(listenerOf(chatDir), null, 'a terminal agent is no chat: it waits as anywhere else')
terminal.child.kill('SIGTERM')
await terminal.ended(3000)
writeFileSync(orcaState, JSON.stringify({ down: true }))
const down = await startInbox('chat', inChat('chat-nova'))
assert.equal(listenerOf(chatDir), null, 'with Orca not answering, it waits as anywhere else')
down.child.kill('SIGTERM')
await down.ended(3000)
assert.ok(readFileSync(orcaLog, 'utf8').split('\n').filter(Boolean).every(line => JSON.parse(line).args[1] === 'show'), 'inbox.mjs only asks Orca about its chat: it never sends')
ok('in a terminal agent, or with Orca closed, inbox.mjs waits in the background as anywhere else')
