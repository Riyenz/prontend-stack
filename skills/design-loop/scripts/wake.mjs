import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readStatus, withoutSendId } from './agent-status.mjs'
import { readConfig, readLabs } from './labs.mjs'

// Wake the agent: each Orca bot the studio sends to can have a webhook, an automation in Orca whose
// secret link starts a run of that bot when it is called. The studio server calls it with each message
// for the bot, when no inbox.mjs waits, and the bot wakes with it. The user pastes each bot's link into
// the studio once, on the Mac; it is kept in the macOS Keychain as a generic password, service
// prontend-orca-webhook, account the bot's address, such as bot:Scout. It goes to Orca in the request
// and nowhere else: not in config.json, a lab, a log, an error, a URL the studio serves or an answer to
// a page, which learns only whether a bot is linked. It is read when a message goes, never kept.
//
// The call, as Orca reads it: a POST of JSON { source: 'prontend-studio', kind, bot, piece, chat, text },
// kind 'note', 'ready-to-post' or 'test', piece the lab's folder on this Mac, chat the Orca chat that
// built it when the piece records one (status.js's chat), text the message. A 2xx answer means
// delivered; anything else, no answer within WAKE_TIMEOUT_MS or no answer at all means not.
//
// In a test, PRONTEND_ATLAS=fake, as every test sets, or under node --test, the Keychain is only the
// stand-in for security that PRONTEND_WAKE_KEYCHAIN names, never macOS's own, and a link reaches this
// Mac alone.
export const WAKE_SERVICE = 'prontend-orca-webhook'
const SECURITY = '/usr/bin/security'
const WAKE_TIMEOUT_MS = () => Number(process.env.PRONTEND_WAKE_TIMEOUT_MS) || 10000
// Whether a bot is linked, as the Keychain said within this long: every open tab asks often.
const LINKED_MS = 30000
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])
const testing = () => process.env.PRONTEND_ATLAS === 'fake' || Boolean(process.env.NODE_TEST_CONTEXT)

// A bot's address as the Keychain's account: one run of visible characters with no quote or backslash,
// so it goes into security's command line as one word.
export const isBotAddress = to => typeof to === 'string' && /^[\x21-\x7e]{1,128}$/.test(to) && !/["'\\]/.test(to)

// "Scout" for bot:Scout.
export const botName = to => to.slice(to.indexOf(':') + 1) || to

// Who gets a lab's messages: the bot that builds it, else config.json's orcaTo, read now, so one set
// there counts from the next message on; else null. One bot's messages never go to another, and none
// is guessed.
export function recipient(lab) {
  return typeof lab.builder?.to === 'string' ? lab.builder.to : readConfig().orcaTo
}

// What a pasted link must be: an http or https address, one run of visible characters.
export function isLinkShaped(link) {
  if (typeof link !== 'string' || !/^https?:\/\/[\x21-\x7e]{1,2040}$/i.test(link)) return false
  try { return Boolean(new URL(link).hostname) }
  catch { return false }
}

function securityTool() {
  if (!testing()) return process.platform === 'darwin' ? SECURITY : null
  const stand = process.env.PRONTEND_WAKE_KEYCHAIN
  if (!stand || !existsSync(stand)) return null
  return realpathSync(stand) === SECURITY ? null : stand
}

function ask(args) {
  const tool = securityTool()
  if (!tool) return null
  try { return execFileSync(tool, args, { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }) }
  catch { return null }
}

const linkedSeen = new Map()

// Whether the Keychain holds a link for the bot: its attributes alone are read, never the link.
export function isLinked(to) {
  const seen = linkedSeen.get(to)
  if (seen && Date.now() - seen.at < LINKED_MS) return seen.linked
  const linked = isBotAddress(to) && ask(['find-generic-password', '-s', WAKE_SERVICE, '-a', to]) !== null
  linkedSeen.set(to, { linked, at: Date.now() })
  return linked
}

// The bot's link, or '' with none. Only for the call itself.
function readLink(to) {
  const link = isBotAddress(to) ? ask(['find-generic-password', '-s', WAKE_SERVICE, '-a', to, '-w'])?.trim() ?? '' : ''
  linkedSeen.set(to, { linked: Boolean(link), at: Date.now() })
  return link
}

// Text from security or an error without anything shaped like a link, or the link as hex.
const scrub = text => String(text).replace(/https?:\/\/\S+/gi, '…').replace(/[0-9a-f]{16,}/gi, '…')

// security with a command on stdin, as -i reads it; resolves once it ran, rejects with its last line,
// never the link.
function security(args, input = '') {
  const tool = securityTool()
  if (!tool) return Promise.reject(new Error(testing() ? 'Tests keep no link in the Keychain.' : 'This Mac has no Keychain the studio can use.'))
  return new Promise((done, failed) => {
    const child = spawn(tool, args, { stdio: ['pipe', 'ignore', 'pipe'] })
    let said = ''
    child.stderr.on('data', (chunk) => { said = (said + chunk).slice(-300) })
    child.on('error', () => failed(new Error('Could not run security.')))
    child.on('close', code => (code ? failed(new Error(`The Keychain refused: ${scrub(said.trim().split('\n').pop() ?? '') || `security stopped with code ${code}`}`)) : done()))
    child.stdin.end(input)
  })
}

// Saves the bot's link over any it had. -i reads the command from stdin and -X takes the link as hex,
// so it is never in a process's arguments, where ps shows it. Read back, so a send finds the same.
export async function saveLink(to, link) {
  if (!isBotAddress(to)) throw new Error('That bot\'s address can\'t be a Keychain account.')
  await security(['-i'], `add-generic-password -U -s ${WAKE_SERVICE} -a ${to} -l ${WAKE_SERVICE} -X ${Buffer.from(link, 'utf8').toString('hex')}\n`)
  if (readLink(to) !== link) throw new Error('The Keychain didn\'t keep the link. Try again.')
}

export async function removeLink(to) {
  for (let left = 10; left && isBotAddress(to) && ask(['find-generic-password', '-s', WAKE_SERVICE, '-a', to]) !== null; left--) await security(['delete-generic-password', '-s', WAKE_SERVICE, '-a', to])
  linkedSeen.delete(to)
}

// The message as the bot reads it, as the studio shows it to copy, with the lab's folder and repo on
// this Mac after its Round: line, so the bot can start the next round there. The send's id is for
// status.js alone.
export function messageText(lab, text) {
  const lines = withoutSendId(text).replace(/\n$/, '').split('\n')
  const at = lines.findIndex(line => line.startsWith('Round: '))
  lines.splice(at < 0 ? lines.length : at + 1, 0, `Lab folder: ${lab.dir}`, `Repo: ${lab.repo}`)
  return `${lines.join('\n')}\n`
}

// What Orca gets: the chat goes with it when the piece recorded the one of this bot. A test from the
// studio's own page is of no piece: lab null.
export function wakeBody(lab, to, kind, text) {
  if (!lab) return { source: 'prontend-studio', kind, bot: to, text }
  const chat = readStatus(lab.dir).chat
  const ours = typeof chat?.id === 'string' && (!chat.bot || chat.bot === to)
  return { source: 'prontend-studio', kind, bot: to, piece: lab.dir, ...(ours ? { chat: chat.id } : {}), text }
}

// The kind of a message the studio made: Ready to post's Approve and send, else a note. Picks, Final,
// approvals and requests are notes too.
export const messageKind = text => (/^Ready to post: /m.test(text) ? 'ready-to-post' : 'note')

// Calls the bot's link with body: { woke: true }, or { woke: false, why: 'unlinked' }, or { woke: false,
// why: 'failed', failure } in a few plain words that never hold the link.
export async function wake(to, body) {
  const link = readLink(to)
  if (!link) return { woke: false, why: 'unlinked' }
  let host = ''
  try { host = new URL(link).hostname }
  catch {}
  if (testing() && !LOCAL_HOSTS.has(host)) return { woke: false, why: 'failed', failure: 'Tests call no link off this Mac' }
  try {
    const response = await fetch(link, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), redirect: 'manual', signal: AbortSignal.timeout(WAKE_TIMEOUT_MS()) })
    await response.body?.cancel().catch(() => {})
    return response.ok ? { woke: true } : { woke: false, why: 'failed', failure: `Orca answered ${response.status}` }
  }
  catch (error) {
    return { woke: false, why: 'failed', failure: error?.name === 'TimeoutError' ? `Orca didn't answer in ${Math.round(WAKE_TIMEOUT_MS() / 1000)} s` : 'Couldn\'t reach Orca' }
  }
}

// The bots the studio sends to, this lab's first: its recipient, config.json's orcaTo and the bot that
// built each lab the server knows. Each { to, name, linked, here }, here for this lab's.
export function wakeBots(here) {
  const addresses = [here, readConfig().orcaTo, ...readLabs().map(lab => lab.builder?.to)].filter(isBotAddress)
  return [...new Set(addresses)].map(to => ({ to, name: botName(to), linked: isLinked(to), here: to === here }))
}

const TEST_TEXT = name => `A test from Prontend Studio: Test under Wake the agent sent this, to check that the studio's link wakes ${name}. There is nothing to do.\n`

// Wake the agent's settings, for one lab's page, or for the studio's own page with lab null: status, the
// bots and whether each is linked; link { bot, link }, which saves it in the Keychain; remove { bot };
// and test { bot }, a call of kind test. link and remove only from this Mac, mac. Each answer is 200 with
// JSON, so the browser logs no failed request: { bots }, { sent: true }, or { error } in plain words with
// no link in it.
export async function wakeRoute(request, action, reply, { lab, mac }) {
  const answer = json => reply(200, JSON.stringify(json), 'application/json')
  if (!['status', 'link', 'remove', 'test'].includes(action)) return reply(404, JSON.stringify({ error: 'not found' }), 'application/json')
  let body = ''
  request.setEncoding('utf8')
  for await (const chunk of request) {
    body += chunk
    if (body.length > 4096) return answer({ error: 'Too long for a link.' })
  }
  let asked = {}
  try { asked = JSON.parse(body || '{}') ?? {} }
  catch {}
  const here = lab ? recipient(lab) : null
  const bots = wakeBots(here)
  if (action === 'status') return answer({ bots })
  const bot = bots.find(item => item.to === asked.bot)
  if (!bot) return answer({ error: 'The studio doesn\'t send to that bot.' })
  if ((action === 'link' || action === 'remove') && !mac) return answer({ error: 'Link it on your Mac.' })
  if (action === 'test') {
    const woke = await wake(bot.to, wakeBody(lab, bot.to, 'test', TEST_TEXT(bot.name)))
    log(`${woke.woke ? 'sent a test to' : 'could not send a test to'} ${bot.to}${woke.woke ? ' through its Orca link' : `: ${woke.why === 'unlinked' ? 'no link' : woke.failure}`}`)
    return answer(woke.woke ? { sent: true } : { error: woke.why === 'unlinked' ? `${bot.name} isn't linked.` : `${woke.failure}.` })
  }
  try {
    if (action === 'remove') await removeLink(bot.to)
    else {
      const link = String(asked.link ?? '').trim()
      if (!isLinkShaped(link)) return answer({ error: 'That isn\'t a link. Copy it from the automation\'s card in Orca.' })
      await saveLink(bot.to, link)
    }
  }
  catch (error) {
    return answer({ error: scrub(error?.message || error) })
  }
  log(`${action === 'remove' ? 'removed the Orca link of' : 'linked'} ${bot.to}`)
  return answer({ bots: wakeBots(here) })
}

const SCRIPTS = dirname(fileURLToPath(import.meta.url))
const script = name => readFileSync(join(SCRIPTS, name), 'utf8')

// The studio's own page for Wake the agent, at <token>/wake: the section as a round's status bar has it,
// built now from this checkout's wake.html, viewer.css, agent-status.css and wake.js, so it works
// whatever round each lab has. mac says whether the page may save and remove a link.
export function wakePage({ mac }) {
  return script('wake.html')
    .replace('__STYLE__', () => `${script('viewer.css')}\n${script('agent-status.css')}`)
    .replace('__WAKE_PAGE__', () => JSON.stringify({ mac: mac === true }))
    .replace('__SCRIPT__', () => script('wake.js'))
}

function log(line) {
  console.log(`${new Date().toISOString()} ${line}`)
}
