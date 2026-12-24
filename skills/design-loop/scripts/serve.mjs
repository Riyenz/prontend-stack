import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, timingSafeEqual } from 'node:crypto'
import { accessSync, closeSync, constants, createReadStream, existsSync, mkdirSync, openSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { homedir } from 'node:os'
import { basename, delimiter, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { endRunningJobs, readSend, readStatus, recordSend } from './agent-status.mjs'
import { brandAnswer } from './brand-api.mjs'
import { ATLAS_SCRIPT, atlasRoute, jobsNow, NAME, stopJobs } from './jobs.mjs'
import { cacheFile, fileKey, labId, readConfig, readJson, readLabs, readToken, writeCacheFile, writeStudioScript } from './labs.mjs'
import { chatState, claimQueued, markTaken, notesText, orcaCli, putBack, queuedNotes, queueNote, sendToChat, tellInbox, waitingInbox } from './listen.mjs'
import { MAX_IMAGE_BYTES, MEDIA_DIR, MEDIA_FILE, MediaRefusal, readBytes, renderMotionStill, saveNoteImage } from './notes-media.mjs'
import { ownRoute, ownRunning, stockRoute, stopOwn } from './own-route.mjs'
import { reelRoute, stopStudies, studiesRunning, uploadRoute } from './reel-route.mjs'

// Prontend Studio's server, for the phone. It serves every lab an agent built a round for, as
// labs.json lists them, to this Mac's Tailscale address and to 127.0.0.1, never to 0.0.0.0 or a LAN
// address. Every URL starts with a long random token; a wrong one gets 404. Round pages, rounds.js,
// so an open tab follows new rounds, status.js, what the agent and the jobs are doing, and the images
// and clips are files; inbox.js says whether an agent listens; under api/, Send, Pick and Final are saved
// in the lab's notes/queue/ and handed to the agent that listens, a waiting inbox.mjs or the chat in
// Orca that inbox.mjs recorded, else kept there till one listens (listen.mjs); and every Make and
// Generate runs here with the Keychain key, whether or not an agent listens: a job has this one owner. api/media takes an image pasted
// into a note, checks its first bytes, keeps it as <lab>/notes-media/<random id>.<ext> and serves it
// back as an image only; api/still draws a held motion shot's moment with the note's box in red, with
// the network off; api/upload takes a video in pieces (upload.mjs); api/reel studies one the user likes
// for a storyboard's ideas (reel-route.mjs); api/own makes a take of a shot from a video or photo of the
// owner's or a free stock clip, and api/stock searches those (own-route.mjs); api/words writes the words the
// owner changed into the round's board file and builds it again (words-build.mjs); and api/brand lists, saves, edits and removes the owner's
// rules in the repo's brand file (brand-file.mjs). The key itself is saved and
// removed only from a page served on 127.0.0.1, never over Tailscale. On 127.0.0.1 alone, file/<lab>/
// takes the same Send from the lab's file pages when no inbox.mjs answers them, and every Make, Generate
// and Atlas Cloud key from them, with the key in the lab's studio.js, and hands them the rendered film to
// save. A media file asked for with ?download=<name> comes as an attachment, to save rather than play.
//
//   node serve.mjs start                 run it under launchd, from now and at every login, once Tailscale is up
//   node serve.mjs stop                  stop it, and at login too
//        start and stop --wait          wait until no job runs, then go on
//        start and stop --anyway        cut the running jobs off
//   node serve.mjs status [lab folder]   whether launchd runs it, and the phone link to each lab's latest round
//   node serve.mjs open <lab folder>     open the lab's latest round on this Mac from the server, at 127.0.0.1;
//                                        exits 1 when the server does not run, so the file is opened instead
//
// start installs a LaunchAgent, ~/Library/LaunchAgents/dev.prontend.studio.plist, that runs
// `serve.mjs run` with KeepAlive: launchd starts it at login and again whenever it stops, so it
// outlives the agent session that started it. Run from another checkout or another node, start
// rewrites the plist. When the code on disk is not the code the server started with, as after a
// merge, start has launchd start it again. A stop or a restart cuts off the jobs the server runs, so while
// one runs, stop and start change nothing, name it and exit 1, unless told --wait or --anyway. The plist holds paths and settings only, never the token or
// a key.
const SELF = fileURLToPath(import.meta.url)
const PID_FILE = 'serve.pid'
const STATE_FILE = 'serve.json'
const LOG_FILE = 'serve.log'
const LABEL = 'dev.prontend.studio'
// PRONTEND_LAUNCH_AGENTS and PRONTEND_LAUNCHCTL name a temp folder and a mock launchctl in tests.
const PLIST = join(process.env.PRONTEND_LAUNCH_AGENTS || join(homedir(), 'Library/LaunchAgents'), `${LABEL}.plist`)
const LAUNCHCTL = process.env.PRONTEND_LAUNCHCTL || '/bin/launchctl'
const DOMAIN = `gui/${process.getuid()}`
// The settings the server reads that the plist carries when set. None is a secret.
const CARRIED = ['ORCA_CLI_COMMAND', 'PRONTEND_CACHE', 'PRONTEND_PORT', 'PRONTEND_TAILSCALE']
// How often a server waiting for Tailscale asks again; PRONTEND_TAILSCALE_RETRY_MS shortens it in tests.
const RETRY_MS = Number(process.env.PRONTEND_TAILSCALE_RETRY_MS) || 10000
const TAILSCALE_APP = '/Applications/Tailscale.app/Contents/MacOS/Tailscale'
const FIX_INSTALL = 'Install Tailscale from https://tailscale.com/download, sign in, then run start again.'
const FIX_UP = 'Open Tailscale on this Mac and sign in, then run start again.'
const FILE = /^[\w-][\w.-]*$/
const MEDIA = { '.zip': 'application/zip', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4' }
const MEDIA_FOLDERS = ['generated', 'clips', 'voice', 'voice-takes', 'draft-voice', 'final', 'cast', 'music']
// What the studio picks a clip's seconds from, in own/: never the file as it came, which stays unserved.
const OWN_VIEW = /^[0-9a-f]{12}-(?:view\.mp4|view\.jpg|strip\.jpg)$/
// The renders of a storyboard's film, final/film-<quality>.mp4.
const FILMS = ['draft', 'final']
// What the server sends, by extension: the rounds, the media, and a storyboard's motion graphics, each
// composition with the kit, GSAP, fonts, screens and pictures it loads, in motion/ at any depth.
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.gif': 'image/gif', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', ...MEDIA }
const MOTION_DEPTH = 8
// A composition elsewhere in the project, and what it loads, under project/: any name but . and .., as
// a motion kit's own folder may start with a dot; motion.mjs's servedFolders says which files.
const PROJECT_PART = /^(?!\.{1,2}$)[\w.-]+$/
const PROJECT_DEPTH = 16
// The jobs running now, for stopJobs when the server stops, and for start and stop to ask about.
const runningJobs = new Set()

// reason says what is wrong, the message also how to fix it.
class Refusal extends Error {
  constructor(reason, fix) {
    super(`${reason}. ${fix}`)
    this.reason = reason
  }
}

function onPath(name) {
  for (const dir of (process.env.PATH ?? '').split(delimiter).filter(Boolean)) {
    try {
      accessSync(join(dir, name), constants.X_OK)
      return join(dir, name)
    }
    catch {}
  }
  return null
}

const sleep = ms => new Promise(done => setTimeout(done, ms))

async function until(test, ms) {
  const started = Date.now()
  while (!(await test()) && Date.now() - started < ms) await sleep(100)
}

// Tailscale gives its devices addresses in 100.64.0.0/10.
function isTailscaleIp(ip) {
  const parts = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip)?.slice(1).map(Number)
  return Boolean(parts) && parts.every(part => part <= 255) && parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127
}

// PRONTEND_TAILSCALE names the CLI in tests.
const tailscaleCli = () => process.env.PRONTEND_TAILSCALE || onPath('tailscale') || (existsSync(TAILSCALE_APP) ? TAILSCALE_APP : null)

// This Mac's Tailscale address, and its MagicDNS name when Tailscale has one. Throws a Refusal, one
// line on how to fix it, when Tailscale is not installed or not up. It only reads: it never changes
// Tailscale.
function readTailscale() {
  const cli = tailscaleCli()
  if (!cli) throw new Refusal('Tailscale is not installed', FIX_INSTALL)
  const ask = args => execFileSync(cli, args, { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'] })
  let ip
  try {
    ip = ask(['ip', '-4']).trim().split('\n')[0].trim()
  }
  catch (error) {
    throw error.code === 'ENOENT' ? new Refusal('Tailscale is not installed', FIX_INSTALL) : new Refusal('Tailscale is not up', FIX_UP)
  }
  if (!isTailscaleIp(ip)) throw new Refusal(`Tailscale gave no 100.x address (${ip || 'nothing'})`, FIX_UP)
  let status = null
  try {
    status = JSON.parse(ask(['status', '--json']))
  }
  catch {}
  if (status?.BackendState && status.BackendState !== 'Running') throw new Refusal(`Tailscale is not up (${status.BackendState})`, FIX_UP)
  return { ip, name: String(status?.Self?.DNSName ?? '').replace(/\.$/, '').toLowerCase() || null }
}

const running = () => {
  const state = readJson(STATE_FILE, null)
  return state && isAlive(state.pid) ? state : null
}

function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  }
  catch (error) {
    return error.code === 'EPERM'
  }
}

// The server's answer to a health check, { pid, jobs }, or null with none. Its pid is there so a pid
// reused after a restart is never taken for it.
function health(state, token) {
  return new Promise((done) => {
    const asking = httpRequest({ host: '127.0.0.1', port: state.port, path: `/${token}/health`, timeout: 1500 }, (response) => {
      let body = ''
      response.on('data', (chunk) => {
        body += chunk
      })
      response.on('end', () => {
        try { done(JSON.parse(body)) }
        catch { done(null) }
      })
    })
    asking.on('timeout', () => asking.destroy())
    asking.on('error', () => done(null))
    asking.end()
  })
}

async function liveServer() {
  const state = running()
  const token = readToken()
  return state && token && (await health(state, token))?.pid === state.pid ? state : null
}

// ---- The jobs a stop would cut off

// The jobs the server runs now: { folder, repo, kind, round, label, variant, person, started }. A server
// that does not say, as one from before it could, or one too busy to answer, is asked through each lab's
// status.js.
async function jobsRunning() {
  const state = running()
  if (!state) return []
  const answer = await health(state, readToken())
  if (Array.isArray(answer?.jobs)) return answer.jobs
  return readLabs().flatMap(lab => readStatus(lab.dir).jobs.filter(job => job.state === 'running').map(job => ({ ...job, folder: lab.folder, repo: lab.repo })))
}

const JOB_WORDS = { generate: 'making a picture', clip: 'making a clip', voice: 'making the voice-over', music: 'making the music', cast: 'making a person\'s look', render: 'rendering the film', export: 'exporting a design', post: 'saving the files to post', reel: 'studying a video the user likes', own: 'adding the user\'s own clip' }

function jobLine({ folder, repo, kind, round, label, variant, person, started }) {
  const seconds = Math.max(0, Math.round((Date.now() - started) / 1000))
  const what = [round, label ?? variant, person].filter(Boolean).join(', ')
  return `  ${folder} in ${repo}: ${JOB_WORDS[kind] ?? kind}${what ? ` (${what})` : ''}, for ${seconds < 90 ? `${seconds} s` : `${Math.round(seconds / 60)} min`} so far`
}

// How long no job must run before --wait goes on: Make all starts a clip a moment after its picture.
const QUIET_MS = 3000

// Lets a stop or a restart go on only when it cuts off no job, or when told to. With a job running it
// says which and exits 1; with --wait it waits, and answers true, as what it was about to do may have
// changed meanwhile.
async function jobsAllow(command, { wait, anyway }) {
  if (anyway) return false
  let jobs = await jobsRunning()
  if (!jobs.length) return false
  const stopping = command === 'stop'
  if (!wait) {
    console.error(`${stopping ? 'Not stopped' : 'Not restarted'}: the studio server is running ${jobs.length === 1 ? 'a job' : `${jobs.length} jobs`}, which a ${stopping ? 'stop' : 'restart'} would cut off.
${jobs.map(jobLine).join('\n')}
To wait until no job runs and then ${stopping ? 'stop' : 'restart'}: node ${SELF} ${command} --wait
To cut ${jobs.length === 1 ? 'it' : 'them'} off, only when the user says so: node ${SELF} ${command} --anyway`)
    process.exit(1)
  }
  let said = ''
  for (let quiet = Date.now(); Date.now() - quiet < QUIET_MS;) {
    const now = jobs.map(job => `${job.folder} ${job.kind} ${job.started}`).join()
    if (jobs.length && now !== said) console.log(`Waiting for ${jobs.length === 1 ? 'a job' : `${jobs.length} jobs`} to end:\n${jobs.map(jobLine).join('\n')}`)
    if (jobs.length) {
      said = now
      quiet = Date.now()
    }
    await sleep(500)
    jobs = await jobsRunning()
  }
  console.log('No job runs now.')
  return true
}

// The host a phone reaches: the MagicDNS name, else the Tailscale address.
function phoneBase(state, token) {
  return `http://${state.name || state.ip}:${state.port}/${token}`
}

// ---- launchd

// launchctl with args, never throwing: { ok, out }.
function launchctl(...args) {
  const result = spawnSync(LAUNCHCTL, args, { encoding: 'utf8', timeout: 15000 })
  return { ok: result.status === 0, out: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() }
}

// The job launchd has loaded, { pid } with pid null while it does not run, or null when none is.
function launchdJob() {
  const { ok, out } = launchctl('print', `${DOMAIN}/${LABEL}`)
  if (!ok) return null
  const pid = /^\tpid = (\d+)$/m.exec(out)?.[1]
  return { pid: pid ? Number(pid) : null }
}

// Boots the job out, and waits for its server to stop.
async function unload(job) {
  if (!launchctl('bootout', `${DOMAIN}/${LABEL}`).ok) launchctl('unload', '-w', PLIST)
  if (job.pid) await until(() => !isAlive(job.pid), 5000)
}

const xml = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// The LaunchAgent for this node and this serve.mjs. Its PATH has the folders of the CLIs the server runs
// as found now (tailscale, orca, ffmpeg for clips and voice, uv for the word times, node, yt-dlp and whisper-cli to study a
// video), then the system's.
function plistText() {
  const tools = [tailscaleCli(), orcaCli(), onPath('ffmpeg'), onPath('uv'), process.execPath, onPath('yt-dlp'), onPath('whisper-cli')].filter(Boolean)
  const env = { PATH: [...new Set([...tools.map(tool => dirname(tool)), '/usr/bin', '/bin', '/usr/sbin', '/sbin'])].join(delimiter) }
  for (const name of CARRIED) {
    if (process.env[name]) env[name] = process.env[name]
  }
  const log = xml(cacheFile(LOG_FILE))
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key>
	<string>${LABEL}</string>
	<key>ProgramArguments</key>
	<array>
		<string>${xml(process.execPath)}</string>
		<string>${xml(SELF)}</string>
		<string>run</string>
	</array>
	<key>EnvironmentVariables</key>
	<dict>
${Object.entries(env).map(([name, value]) => `\t\t<key>${name}</key>\n\t\t<string>${xml(value)}</string>`).join('\n')}
	</dict>
	<key>RunAtLoad</key>
	<true/>
	<key>KeepAlive</key>
	<true/>
	<key>StandardOutPath</key>
	<string>${log}</string>
	<key>StandardErrorPath</key>
	<string>${log}</string>
</dict>
</plist>
`
}

function readText(file) {
  try { return readFileSync(file, 'utf8') }
  catch { return null }
}

const lastLogLines = count => (readText(cacheFile(LOG_FILE)) ?? '').trim().split('\n').slice(-count).join('\n')

// The code the server runs, as a hash: serve.mjs, the files it imports, theirs in turn, and atlas.mjs,
// which jobs.mjs loads for the key. The server keeps the hash it started with in serve.json, and start
// compares it with the files on disk. Round pages need no restart: the server reads them at each request.
function codeHash() {
  const hash = createHash('sha256')
  const seen = new Set()
  const add = (file) => {
    const text = seen.has(file) ? null : readText(file)
    seen.add(file)
    if (text === null) return
    hash.update(`${file}\0${text}\0`)
    for (const [, name] of text.matchAll(/^import [^'\n]* from '(\.\.?\/[^']+)'$/gm)) add(resolve(dirname(file), name))
  }
  add(SELF)
  add(ATLAS_SCRIPT)
  return hash.digest('hex').slice(0, 16)
}

async function stopProcess(pid) {
  process.kill(pid, 'SIGTERM')
  await until(() => !isAlive(pid), 5000)
}

// ---- The commands

async function start(how) {
  const plist = plistText()
  const job = launchdJob()
  const live = await liveServer()
  const current = job && live?.pid === job.pid && readText(PLIST) === plist
  // A server of this checkout that started on other code, as before a merge, starts again on this code.
  const stale = current && live.code !== codeHash()
  if (current && !stale) return status()
  try {
    readTailscale()
  }
  catch (error) {
    if (!(error instanceof Refusal)) throw error
    console.error(error.message)
    process.exit(1)
  }
  if (await jobsAllow('start', how)) return start(how)
  readToken({ create: true })
  // Every lab's file pages learn where the server listens and their key.
  for (const lab of readLabs()) writeStudioScript(lab.dir)
  // What runs now gives way: a job of another checkout or another node, or a server started before
  // launchd ran it.
  if (job) await unload(job)
  if (live && isAlive(live.pid)) await stopProcess(live.pid)
  closeSync(openSync(cacheFile(LOG_FILE), 'a', 0o600))
  mkdirSync(dirname(PLIST), { recursive: true })
  writeFileSync(PLIST, plist)
  const loaded = launchctl('bootstrap', DOMAIN, PLIST)
  if (loaded.ok || launchctl('load', '-w', PLIST).ok) {
    let up = null
    await until(async () => {
      up = await liveServer()
      return up
    }, 10000)
    if (up) {
      if (stale) console.log('Restarted the studio server on the new code: its code changed since it started.')
      return status()
    }
  }
  // Nothing is left behind, so launchd does not start a failing server again and again.
  const tail = loaded.ok ? lastLogLines(3) : `launchctl bootstrap: ${loaded.out}`
  const failed = launchdJob()
  if (failed) await unload(failed)
  rmSync(PLIST, { force: true })
  console.error(`The studio server did not start.\n${tail}`)
  process.exit(1)
}

async function stop(how) {
  await jobsAllow('stop', how)
  const job = launchdJob()
  const live = await liveServer()
  const installed = existsSync(PLIST)
  if (job) await unload(job)
  rmSync(PLIST, { force: true })
  if (live && isAlive(live.pid)) await stopProcess(live.pid)
  removeState()
  console.log(job || live || installed ? 'Stopped the studio server.' : 'The studio server is not running.')
}

function removeState() {
  for (const name of [PID_FILE, STATE_FILE]) rmSync(cacheFile(name), { force: true })
}

// Prints whether launchd runs the server, where it listens and the phone link to the latest round of
// each lab, or of the lab in folder alone, newest build first. Exits 1 when it does not serve.
async function status(folder) {
  const state = await liveServer()
  const job = launchdJob()
  if (!state) {
    console.log(`The studio server is not running. ${job ? `launchd runs it, but it does not serve yet: ${lastLogLines(1)}` : `Start it with: node ${SELF} start`}`)
    process.exit(1)
  }
  let fresh = state
  try { fresh = { ...state, ...readTailscale() } }
  catch {}
  const token = readToken()
  const wanted = folder ? labId(resolve(process.cwd(), folder)) : null
  const labs = readLabs().filter(lab => !wanted || lab.id === wanted)
  if (folder && !labs.length) {
    console.log(`No round of ${folder} is served yet: build one with round.mjs first.`)
    process.exit(1)
  }
  const keeper = job?.pid === state.pid ? ' launchd keeps it running, and starts it at login, until stop.' : ` launchd does not run it, so it stops when the session that started it ends: run node ${SELF} start.`
  if (!folder) console.log(`The studio server is running (pid ${state.pid}) on ${state.ip}:${state.port} and 127.0.0.1:${state.port}, for your Tailscale devices only.${keeper}${labs.length ? ' Phone links:' : ' No lab has a round yet.'}`)
  for (const lab of labs) console.log(`${folder ? '' : `  ${lab.folder} in ${lab.repo}\n    `}${phoneBase(fresh, token)}/${lab.id}/${encodeURIComponent(lab.latest)}`)
}

// The latest round of a lab from the server on this Mac: a served page always has the server to send its
// notes to and to run Generate with the Keychain key.
const macLink = (state, token, lab) => `http://127.0.0.1:${state.port}/${token}/${lab.id}/${encodeURIComponent(lab.latest)}`

// Opens the lab's latest round on this Mac from the server. Exits 1, saying so, when the server does not
// serve it, so the skill opens the round's file instead.
async function openOnMac(folder) {
  if (!folder) {
    console.error(`Usage: node ${SELF} open <lab folder>`)
    process.exit(1)
  }
  const state = await liveServer()
  const lab = readLabs().find(item => item.id === labId(resolve(process.cwd(), folder)))
  if (!state || !lab) {
    console.error(state ? `No round of ${folder} is served yet: open its round file.` : 'The studio server is not running: open the round file.')
    process.exit(1)
  }
  const link = macLink(state, readToken(), lab)
  const opener = process.env.PRONTEND_OPEN || '/usr/bin/open'
  if (spawnSync(opener, [link], { stdio: 'ignore', timeout: 15000 }).status !== 0) {
    console.error(`Could not open ${lab.latest}: open its round file.`)
    process.exit(1)
  }
  console.log(`Opened ${lab.folder}/${lab.latest} from the studio server on this Mac.`)
}

// ---- The server

// Tailscale, once it is up. Right after login launchd starts the server before Tailscale is up: it waits
// and says so once, as an exit would only have launchd start it again and again.
async function waitForTailscale() {
  let said = false
  for (;;) {
    try {
      return readTailscale()
    }
    catch (error) {
      if (!(error instanceof Refusal)) throw error
      if (!said) console.log(`${new Date().toISOString()} waiting for Tailscale, trying again every ${RETRY_MS / 1000} s: ${error.reason}`)
      said = true
    }
    await sleep(RETRY_MS)
  }
}

async function serveForever() {
  // Hashed first, as close as can be to when the code was loaded.
  const code = codeHash()
  const servers = []
  // A stop says so in the log, so a server that went away shows how.
  // A job running then tells its page it stopped, so the page offers Try again and nothing runs twice.
  const quit = async (signal) => {
    console.log(`${new Date().toISOString()} stopped on ${signal}${runningJobs.size ? `, with ${runningJobs.size} ${runningJobs.size === 1 ? 'job' : 'jobs'} running` : ''}`)
    for (const server of servers) server.close()
    if (readJson(STATE_FILE, null)?.pid === process.pid) removeState()
    await Promise.all([stopJobs(runningJobs), stopStudies(), stopOwn()])
    process.exit(0)
  }
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, quit)
  const token = readToken({ create: true })
  const tailscale = await waitForTailscale()
  const { port } = readConfig()
  const state = { pid: process.pid, port, ...tailscale, started: new Date().toISOString(), code }
  // The Host a request may name: an attacker's DNS name pointed at this Mac never matches. Read again from
  // Tailscale, at most every 30 s, when an unknown one comes, in case the Mac was renamed.
  let hosts = hostsOf(state)
  let checked = Date.now()
  const knownHost = (host) => {
    if (hosts.has(String(host).toLowerCase())) return true
    if (Date.now() - checked < 30000) return false
    checked = Date.now()
    try {
      Object.assign(state, readTailscale())
      hosts = hostsOf(state)
    }
    catch {}
    return hosts.has(String(host).toLowerCase())
  }
  const handler = (request, response) => handle(request, response, { token, knownHost }).catch((error) => {
    console.error(error)
    if (!response.headersSent) response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end()
  })
  for (const host of [state.ip, '127.0.0.1']) {
    const server = createServer(handler)
    await new Promise((done, fail) => {
      server.once('error', fail)
      server.listen(port, host, done)
    })
    servers.push(server)
  }
  writeCacheFile(PID_FILE, `${process.pid}\n`)
  writeCacheFile(STATE_FILE, `${JSON.stringify(state)}\n`)
  // A job still running in a lab's status.js stopped with the server before this one.
  for (const lab of readLabs()) endRunningJobs(lab.dir, 'The studio on this Mac stopped before this finished.')
  console.log(`${state.started} serving on ${state.ip}:${port} and 127.0.0.1:${port}`)
  deliverWaiting()
  setInterval(deliverWaiting, DELIVER_MS).unref()
}

function hostsOf({ ip, name, port }) {
  const names = [ip, '127.0.0.1', 'localhost', name, name?.split('.')[0]].filter(Boolean)
  return new Set(names.map(host => `${host}:${port}`.toLowerCase()))
}

// Whether a request came in on 127.0.0.1, from this Mac: by the socket's own addresses, which no header
// can change. A phone's comes in on the Tailscale address.
function onMac(request) {
  const { localAddress, remoteAddress } = request.socket
  return localAddress === '127.0.0.1' && ['127.0.0.1', '::ffff:127.0.0.1'].includes(remoteAddress)
}

function sameToken(given, token) {
  const a = Buffer.from(String(given))
  const b = Buffer.from(token)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function handle(request, response, { token, knownHost }) {
  // The token is in every URL, so no page may pass it on in a Referer.
  const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' }
  const reply = (status, text, type = 'text/plain') => {
    response.writeHead(status, { ...headers, 'Content-Type': `${type}; charset=utf-8` })
    response.end(request.method === 'HEAD' ? undefined : text)
  }
  reply.response = response
  reply.headers = headers
  const json = value => reply(200, JSON.stringify(value), 'application/json')
  let parts
  try { parts = new URL(request.url, 'http://studio').pathname.split('/').slice(1).map(decodeURIComponent) }
  catch { return reply(404, 'not found') }
  if (parts[0] === 'file') return fileRoute(request, response, parts.slice(1), { token })
  if (!sameToken(parts[0], token)) return reply(404, 'not found')
  // Only the served pages themselves: their requests name this server as Host and, when a browser
  // sends an Origin, the same. A page from anywhere else, a file:// page included, is refused, and no
  // answer carries a CORS header.
  const origin = request.headers.origin
  if (!knownHost(request.headers.host) || (origin !== undefined && origin !== `http://${request.headers.host}`)) return reply(403, 'forbidden')
  const [, labPart = '', ...rest] = parts
  const reading = request.method === 'GET' || request.method === 'HEAD'
  if (labPart === 'health') return json({ pid: process.pid, jobs: [...[...runningJobs].map(live => live.job), ...studiesRunning(), ...ownRunning()] })
  const labs = readLabs()
  const latestOf = lab => `/${token}/${lab.id}/${encodeURIComponent(lab.latest)}`
  if (!labPart && reading) return labs.length ? redirect(response, headers, latestOf(labs[0])) : reply(404, 'No lab has a round yet.')
  const lab = labs.find(item => item.id === labPart)
  if (!lab) return reply(404, 'not found')
  const [first = '', second, third] = rest
  if (rest.length <= 1 && !first && reading) return redirect(response, headers, latestOf(lab))
  if (first === 'api' && request.method === 'POST') return api(request, reply, json, lab, rest.slice(1))
  if (!reading) return reply(404, 'not found')
  // mac tells the page whether it may save and remove the key.
  if (rest.length === 1 && first === 'inbox.js') return reply(200, `designLabInbox(${JSON.stringify({ served: true, mac: onMac(request), ...await labStatus(lab) })})\n`, 'text/javascript')
  if (rest.length === 1 && (first === 'rounds.js' || first === 'status.js' || (FILE.test(first) && first.endsWith('.html')))) return sendFile(request, response, headers, lab.dir, [first])
  if (rest.length === 2 && MEDIA_FOLDERS.includes(first) && FILE.test(second) && MEDIA[extname(second).toLowerCase()] && third === undefined) return sendFile(request, response, { ...headers, ...saveAs(request, second) }, lab.dir, [first, second])
  if (rest.length === 2 && first === 'own' && OWN_VIEW.test(second)) return sendFile(request, response, headers, lab.dir, [first, second])
  // A note's images, as images alone: random names of the four kinds the upload takes.
  if (rest.length === 2 && first === MEDIA_DIR && MEDIA_FILE.test(second)) return sendFile(request, response, { ...headers, 'Content-Security-Policy': "default-src 'none'; sandbox" }, lab.dir, [first, second])
  if (first === 'motion' && rest.length >= 2 && rest.length <= MOTION_DEPTH && rest.slice(1).every(part => FILE.test(part)) && TYPES[extname(rest.at(-1)).toLowerCase()]) return sendFile(request, response, headers, lab.dir, rest)
  if (first === 'project' && rest.length >= 2 && rest.length <= PROJECT_DEPTH && rest.slice(1).every(part => PROJECT_PART.test(part)) && TYPES[extname(rest.at(-1)).toLowerCase()]) return sendProjectFile(request, response, headers, lab.dir, rest.slice(1))
  return reply(404, 'not found')
}

// A media file asked for with ?download=<name>, as the studio's Download film asks: sent to be saved as
// that name, not played, so a phone's Safari keeps it in Files. The name is a plain file name of the
// same kind, never anything that could break the header.
function saveAs(request, file) {
  const name = new URL(request.url, 'http://studio').searchParams.get('download')
  return name && FILE.test(name) && extname(name).toLowerCase() === extname(file).toLowerCase() ? { 'Content-Disposition': `attachment; filename="${name}"` } : {}
}

// A lab's file page on this Mac: GET file/<lab>/status, what labStatus says; GET file/<lab>/film/<draft or
// final>, the rendered film, for Download film to save, as Chrome saves no file a page opened from a
// file links to; GET file/<lab>/final/<png or zip>, a Design's export, the same way; POST file/<lab>/notes, Send
// as from a served page, when no inbox.mjs answers it; POST file/<lab>/<job>, a Make or Generate; and
// POST file/<lab>/atlas/<status, key or remove>, the Atlas Cloud key, as a served page on 127.0.0.1 has
// them. Only on 127.0.0.1, only from a page opened from a file, whose Origin is null, and only with the
// lab's key from its studio.js. The answer is for that page alone: it allows Origin null, never *.
async function fileRoute(request, response, parts, { token }) {
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': 'null' }
  const reply = (status, text, type = 'text/plain') => {
    response.writeHead(status, { ...headers, 'Content-Type': `${type}; charset=utf-8` })
    response.end(text)
  }
  reply.response = response
  reply.headers = headers
  const json = value => reply(200, JSON.stringify(value), 'application/json')
  if (!onMac(request) || request.headers.host !== `127.0.0.1:${request.socket.localPort}` || request.headers.origin !== 'null') return reply(403, 'forbidden')
  const [labPart, action, extra, more] = parts
  const lab = readLabs().find(item => item.id === labPart)
  const key = new URL(request.url, 'http://studio').searchParams.get('key') ?? ''
  if (!lab || more !== undefined || !sameToken(key, fileKey(token, lab.id))) return reply(404, 'not found')
  if (action === 'atlas' && request.method === 'POST' && ['status', 'key', 'remove', 'limit'].includes(extra)) return atlasRoute(request, extra, reply)
  if (action === 'film' && (request.method === 'GET' || request.method === 'HEAD') && FILMS.includes(extra)) return sendFile(request, response, { ...headers, 'Content-Disposition': `attachment; filename="film-${extra}.mp4"` }, lab.dir, ['final', `film-${extra}.mp4`])
  // A Design's export, a PNG or a zip in final/, for Export to save, as for the film.
  if (action === 'final' && (request.method === 'GET' || request.method === 'HEAD') && FILE.test(extra ?? '') && ['.png', '.zip'].includes(extname(extra).toLowerCase())) return sendFile(request, response, { ...headers, 'Content-Disposition': `attachment; filename="${extra}"` }, lab.dir, ['final', extra])
  if (action === 'upload' && request.method === 'POST') return uploadRoute(request, reply, lab, extra)
  if (action === 'stock' && request.method === 'POST') return stockRoute(request, extra, reply)
  if (extra !== undefined) return reply(404, 'not found')
  if (action === 'own' && request.method === 'POST') return ownRoute(request, reply, lab)
  if (action === 'reel' && request.method === 'POST') return reelRoute(request, reply, lab, text => sendNote(lab, text))
  if (action === 'status' && request.method === 'GET') return json(await labStatus(lab))
  if (action === 'notes' && request.method === 'POST') return deliverNotes(request, reply, json, lab)
  if (action === 'media' && request.method === 'POST') return takeImage(request, reply, json, lab)
  if (action === 'still' && request.method === 'POST') return drawStill(request, reply, json, lab)
  if (action === 'brand' && request.method === 'POST') return askBrand(request, reply, lab)
  if (action === 'draft' && request.method === 'POST') return draftVoice(request, reply, json, lab)
  if (action === 'words' && request.method === 'POST') return changeWords(request, reply, lab)
  if (request.method === 'POST') {
    const jobs = await jobsNow()
    if (jobs.JOBS.includes(action)) return jobs.runJob(action, request, reply, { screenDir: lab.dir, cwd: lab.repo, running: runningJobs })
  }
  return reply(404, 'not found')
}

// Whether an agent listens for the lab's notes now, for the line under Send and the status bar:
// { listening, agent, queued }. It listens while its inbox.mjs waits, or while the chat recorded as the
// lab's listener is in Orca, as asked at most every CHAT_CHECK_MS. agent is its name when it has one;
// queued how many sends wait for it in notes/queue/.
async function labStatus(lab) {
  const inbox = await waitingInbox(lab.dir)
  const chat = !inbox && lab.listener && await chatListens(lab.listener)
  return { listening: Boolean(inbox || chat), agent: inbox?.agent ?? (chat ? lab.listener.name : null) ?? lab.builder?.name ?? null, queued: queuedNotes(lab.dir).length }
}

// Notes queued while none could take them, as when Orca was closed, go out every DELIVER_MS, for each
// lab with a queue and a listener. A chat Orca said it does not have is not asked again, until a chat
// listens anew.
const DELIVER_MS = Number(process.env.PRONTEND_DELIVER_MS) || 60000
const CHAT_CHECK_MS = Math.min(30000, DELIVER_MS / 2)
const chatChecks = new Map()
const goneChats = new Set()
const listenerKey = listener => `${listener.chat} ${listener.at}`
async function chatListens(listener) {
  if (goneChats.has(listenerKey(listener))) return false
  const known = chatChecks.get(listener.chat)
  if (known && Date.now() - known.at < CHAT_CHECK_MS) return known.listens
  const state = await chatState(listener.chat)
  if (state === 'gone') goneChats.add(listenerKey(listener))
  chatChecks.set(listener.chat, { at: Date.now(), listens: state === 'chat' })
  return state === 'chat'
}

function redirect(response, headers, location) {
  response.writeHead(302, { ...headers, Location: location })
  response.end()
}

// A file of the lab, never one outside it, also through a link. Videos and sounds come in ranges, as
// Safari asks for them.
// A file of the project a composition loads: only inside the folders motion graphics may load from,
// each composition's own, the Motion kit and the brief's Motion assets, and never a dotfile there.
async function sendProjectFile(request, response, headers, videoDir, segments) {
  const { insideFolders, projectRoot, servedFolders } = await import('../../storyboard/scripts/motion.mjs')
  let file = null
  try { file = realpathSync(join(projectRoot(videoDir), ...segments)) }
  catch {}
  if (!file || !insideFolders(file, servedFolders(videoDir))) {
    response.writeHead(404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' })
    return response.end('not found')
  }
  return sendFile(request, response, headers, dirname(file), [basename(file)])
}

function sendFile(request, response, headers, dir, segments) {
  let file
  try {
    file = realpathSync(join(dir, ...segments))
    if (!file.startsWith(realpathSync(dir) + sep) || !statSync(file).isFile()) throw new Error('outside')
  }
  catch {
    response.writeHead(404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' })
    return response.end('not found')
  }
  const size = statSync(file).size
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '')
  let [first, last, status] = [0, size - 1, 200]
  if (range && (range[1] || range[2])) {
    first = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    last = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    if (first > last || first >= size) {
      response.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}` })
      return response.end()
    }
    status = 206
  }
  response.writeHead(status, { ...headers, 'Content-Type': TYPES[extname(file).toLowerCase()], 'Content-Length': last - first + 1, 'Accept-Ranges': 'bytes', ...(status === 206 ? { 'Content-Range': `bytes ${first}-${last}/${size}` } : {}) })
  if (request.method === 'HEAD' || !size) return response.end()
  createReadStream(file, { start: first, end: last }).pipe(response)
}

async function api(request, reply, json, lab, path) {
  const [first, second] = path
  if (path.length === 1 && first === 'notes') return deliverNotes(request, reply, json, lab)
  if (path.length === 1 && first === 'media') return takeImage(request, reply, json, lab)
  if (path.length === 1 && first === 'still') return drawStill(request, reply, json, lab)
  if (first === 'upload' && path.length <= 2) return uploadRoute(request, reply, lab, second)
  if (path.length === 1 && first === 'reel') return reelRoute(request, reply, lab, text => sendNote(lab, text))
  if (path.length === 1 && first === 'own') return ownRoute(request, reply, lab)
  // A free stock source's key, as the Atlas Cloud one below: saved and removed on the Mac alone.
  if (path.length === 2 && first === 'stock') return ['key', 'remove'].includes(second) && !onMac(request) ? reply(403, JSON.stringify({ error: 'Save the key on your Mac.' }), 'application/json') : stockRoute(request, second, reply)
  if (path.length === 1 && first === 'brand') return askBrand(request, reply, lab)
  if (path.length === 1 && first === 'draft') return draftVoice(request, reply, json, lab)
  if (path.length === 1 && first === 'words') return changeWords(request, reply, lab)
  if (path.length === 1 && first !== 'notes') {
    const jobs = await jobsNow()
    if (jobs.JOBS.includes(first)) return jobs.runJob(first, request, reply, { screenDir: lab.dir, cwd: lab.repo, running: runningJobs })
  }
  if (path.length === 2 && first === 'atlas' && second === 'status') return atlasRoute(request, 'status', reply)
  // The key goes into this Mac's Keychain from a page on the Mac alone, never over Tailscale: in the
  // POST body, to security on stdin, as from the file page, and never logged or sent back.
  if (path.length === 2 && first === 'atlas') return onMac(request) ? atlasRoute(request, second, reply) : reply(403, JSON.stringify({ error: 'Save the key on your Mac.' }), 'application/json')
  return reply(404, 'not found')
}

function readBody(request, limit) {
  return new Promise((done) => {
    let body = ''
    request.setEncoding('utf8')
    request.on('data', (chunk) => {
      body += chunk
      if (body.length > limit) {
        done(null)
        request.destroy()
      }
    })
    request.on('end', () => done(body))
    request.on('error', () => done(null))
  })
}

// An image pasted, dropped or added to a note, as the request's body: saved in the lab's notes-media/
// under a random name when its first bytes say PNG, JPEG, WebP or GIF, or HEIC, turned into a JPEG,
// and 10 MB at most. The answer is { file, path, type }, or { error } in plain words.
async function takeImage(request, reply, json, lab) {
  try {
    return json(await saveNoteImage(lab.dir, await readBytes(request, MAX_IMAGE_BYTES)))
  }
  catch (error) {
    if (!(error instanceof MediaRefusal)) throw error
    return reply(error.status, JSON.stringify({ error: error.message }), 'application/json')
  }
}

// A still for a note on motion graphics: { round, label, t, box }, the shot, the seconds into its
// composition and the note's box in frame pixels. It is drawn from the composition the round names,
// never a file the page names, and saved beside the images: { file, path, type }, or { error }.
async function drawStill(request, reply, json, lab) {
  let ask = null
  try { ask = JSON.parse(await readBody(request, 4096)) }
  catch {}
  const label = String(ask?.label ?? '')
  const box = ask?.box
  const numbers = box && ['x', 'y', 'w', 'h'].every(side => Number.isFinite(box[side]) && Math.abs(box[side]) < 100000)
  if (!NAME.test(String(ask?.round)) || label.split('--').length > 2 || !label.split('--').every(part => NAME.test(part)) || !(Number(ask.t) >= 0) || !numbers) return reply(400, 'bad request')
  try {
    return json(await renderMotionStill({ labDir: lab.dir, repo: lab.repo, round: ask.round, label, t: Number(ask.t), box: { x: box.x, y: box.y, w: box.w, h: box.h } }))
  }
  catch (error) {
    if (!(error instanceof MediaRefusal)) throw error
    return reply(error.status, JSON.stringify({ error: error.message }), 'application/json')
  }
}

// The owner's rules, from « Always do this » and « Your rules »: brand-api.mjs answers.
async function askBrand(request, reply, lab) {
  let ask = null
  try { ask = JSON.parse(await readBody(request, 16384)) }
  catch {}
  if (!NAME.test(String(ask?.round))) return reply(400, 'bad request')
  const { status, answer } = brandAnswer(lab, ask)
  return reply(status, JSON.stringify(answer), 'application/json')
}

// A storyboard round's free draft voice, asked for by the page that shows the round: { round }. It starts
// what is missing, on its own beside the server, and says at once where it stands (draft.mjs's draftsNow).
async function draftVoice(request, reply, json, lab) {
  let round = null
  try { round = String(JSON.parse(await readBody(request, 4096)).round) }
  catch {}
  if (!NAME.test(round ?? '')) return reply(400, 'bad request')
  const { draftsNow } = await import('../../storyboard/scripts/draft.mjs')
  return json(draftsNow(lab.dir, round))
}

// The words the owner changes in a storyboard round, a line, how it is said or a headline, and where they
// stand: words-build.mjs's wordsAnswer answers.
async function changeWords(request, reply, lab) {
  let ask = null
  try { ask = JSON.parse(await readBody(request, 16384)) }
  catch {}
  const change = ask?.what !== undefined
  if (!NAME.test(String(ask?.round)) || (change && !(['line', 'said', 'headline'].includes(ask.what) && typeof ask.text === 'string' && NAME.test(String(ask.variant)) && NAME.test(String(ask.shot)) && Number.isInteger(ask.k) && ask.k >= 0))) return reply(400, 'bad request')
  const { wordsAnswer } = await import('../../storyboard/scripts/words-build.mjs')
  const { status, answer } = await wordsAnswer(lab.dir, ask)
  return reply(status, JSON.stringify(answer), 'application/json')
}

// Send, Pick and Final from a served page, or a file page through file/: { round, text }, the message the
// studio made. It goes into the lab's notes/queue/ first, so it is never lost, and status.js has it as
// saved; then to the agent that listens, if one does. The answer says which: { via: 'agent', to },
// to by name when known, or { via: 'queue' }, saved for when an agent listens again. A send with an id
// status.js has already, as the request for captions from a second page, is not saved again.
async function deliverNotes(request, reply, json, lab) {
  const body = await readBody(request, 1 << 20)
  let note = null
  try { note = JSON.parse(body) }
  catch {}
  if (typeof note?.text !== 'string' || !note.text.trim() || !NAME.test(String(note.round))) return reply(400, 'bad request')
  return json(await sendNote(lab, note.text))
}

async function sendNote(lab, text) {
  const id = readSend(text)?.id
  const known = id && readStatus(lab.dir).sends.find(send => send.id === id)
  if (known) return known.took ? { via: 'agent', ...(known.to ? { to: known.to } : {}) } : { via: 'queue' }
  const name = queueNote(lab.dir, text)
  recordSend(lab.dir, text, { via: 'queue' })
  const to = await deliverQueued(lab)
  return to !== false && !queuedNotes(lab.dir).includes(name) ? { via: 'agent', ...(to ? { to } : {}) } : { via: 'queue' }
}

// Hands the lab's queued notes to the agent that listens: a waiting inbox.mjs takes them all and ends
// with them; else they go to the listening chat in Orca as one message, and back to the queue when it
// could not take them. One lab's deliveries run one at a time, in order. The listener's name, null
// for one with none, or false when none took them.
const delivering = new Map()
function deliverQueued(lab) {
  const next = (delivering.get(lab.id) ?? Promise.resolve()).then(() => deliverNow(lab))
  delivering.set(lab.id, next.catch(() => false))
  return next
}

async function deliverNow(lab) {
  if (!queuedNotes(lab.dir).length) return false
  const inbox = await waitingInbox(lab.dir)
  if (inbox) return await tellInbox(inbox, '/take') ? inbox.agent ?? lab.builder?.name ?? null : false
  const listener = lab.listener
  if (!listener?.chat || goneChats.has(listenerKey(listener))) return false
  const claimed = claimQueued(lab.dir)
  if (!claimed.length) return false
  const sent = await sendToChat(listener.chat, notesText(lab, claimed))
  if (sent === 'sent') {
    const name = listener.name ?? lab.builder?.name ?? null
    markTaken(lab.dir, claimed, name)
    chatChecks.set(listener.chat, { at: Date.now(), listens: true })
    console.log(`${new Date().toISOString()} sent ${claimed.length} ${claimed.length === 1 ? 'note' : 'notes'} of ${relative(lab.repo, lab.dir)} to its chat in Orca`)
    return name
  }
  putBack(lab.dir, claimed)
  chatChecks.set(listener.chat, { at: Date.now(), listens: false })
  if (sent === 'gone') goneChats.add(listenerKey(listener))
  console.error(`${new Date().toISOString()} could not send the notes of ${relative(lab.repo, lab.dir)} to its chat in Orca: ${sent === 'gone' ? 'Orca has no such chat' : 'Orca did not take them'}; they wait in notes/queue/`)
  return false
}

async function deliverWaiting() {
  for (const lab of readLabs()) {
    if (queuedNotes(lab.dir).length && (lab.listener || existsSync(join(lab.dir, 'inbox.js')))) await deliverQueued(lab)
  }
}

const { positionals: [asked, argument], values: how } = parseArgs({ allowPositionals: true, strict: false, options: { wait: { type: 'boolean' }, anyway: { type: 'boolean' } } })
// A flag it does not know, or one of the two where it says nothing, runs nothing.
const flags = Object.keys(how)
const command = !flags.length || (flags.length === 1 && ['wait', 'anyway'].includes(flags[0]) && ['start', 'stop'].includes(asked)) ? asked : null
if (command === 'start') await start(how)
else if (command === 'stop') await stop(how)
else if (command === 'status') await status(argument)
else if (command === 'open') await openOnMac(argument)
else if (command === 'run') {
  try {
    await serveForever()
  }
  catch (error) {
    console.error(`${new Date().toISOString()} could not start: ${error.message}`)
    process.exit(1)
  }
}
else {
  console.error(`Usage: node ${SELF} start [--wait | --anyway] | stop [--wait | --anyway] | status [lab folder] | open <lab folder>`)
  process.exit(1)
}
