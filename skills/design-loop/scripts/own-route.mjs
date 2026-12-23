import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { jobEnded, jobStarted } from './agent-status.mjs'
import { readBytes } from './notes-media.mjs'
import { fetchStock, findStockKey, removeStockKey, saveStockKey, searchStock, StockProblem, stockStatus } from './stock.mjs'
import { dropUpload, takeUpload, UPLOADS_DIR } from './upload.mjs'

// The studio server's side of real footage in a storyboard (own.js): a video or photo of the owner's, or
// a free stock clip, becomes a take of a shot with the storyboard skill's own-clip.mjs.
//
//   POST own     { round, label, upload }                  adds an upload (upload.mjs) to the shot
//                { round, label, stock }                   adds the video a search found, by its id
//                { round, label, take, from, x, y, sound } fits a take again
//                { stop: id }                              stops one
//                { look: true }                            asks alone
//                The answer is { jobs }, the lab's now and those that ended a short while ago: { id, label,
//                round, kind: 'add', 'stock' or 'fit', name, state: 'waiting', 'running', 'done', 'failed'
//                or 'stopped', text, share, shown, ago }, shown the take as the studio lists it and ago the
//                milliseconds since it ended
//   POST stock/status, stock/key { key }, stock/remove     the source's free key, as the Atlas Cloud one
//   POST stock/search { query, size }                      { videos }, or { none: true } with no key
//
// A job is the server's, not the page's: a phone that sleeps, or a page that closes, changes nothing. No
// file leaves this Mac here, and the page never names an address to fetch.
const SCRIPT = fileURLToPath(new URL('../../storyboard/scripts/own-clip.mjs', import.meta.url))
// Each converts video, so few at once; the rest wait.
const AT_ONCE = 2
const KEEP_MS = 10 * 60 * 1000
const NAME = /^[\w.-]+$/
const jobs = new Map()
// The videos the last searches found, by id: { video, at }.
const found = new Map()
const KEEP_FOUND = 200

const share = value => Number.isFinite(value) && value >= 0 && value <= 1

// The job a body asks for, or null: { kind, name, args } with prepare(job) → more args, and after().
function asked(lab, ask) {
  const label = String(ask.label ?? '').split('--')
  if (!NAME.test(String(ask.round)) || label.length !== 2 || !label.every(part => NAME.test(part))) return null
  const base = ['--round', ask.round, '--shot', ask.label]
  if (typeof ask.upload === 'string') {
    const upload = takeUpload(lab.dir, ask.upload)
    if (!upload) return { gone: 'That upload is gone. Choose the file again.' }
    return { kind: 'add', name: upload.name, args: [...base, `--file=${upload.path}`, `--name=${upload.name}`], after: () => dropUpload(lab.dir, ask.upload) }
  }
  if (typeof ask.stock === 'string') {
    const video = found.get(ask.stock)
    if (!video) return { gone: 'That search is old. Search again.' }
    const dir = join(lab.dir, UPLOADS_DIR)
    const file = join(dir, `stock-${randomUUID()}.mp4`)
    return {
      kind: 'stock',
      name: `${video.stock.source} · ${video.stock.author}`,
      args: [...base, `--file=${file}`, `--name=${video.stock.source} ${video.id}`, `--stock=${JSON.stringify({ ...video.stock, fetched: new Date().toISOString() })}`],
      prepare: (job) => {
        mkdirSync(dir, { recursive: true })
        job.text = 'Fetching the clip from Pexels'
        return fetchStock(video, file, { signal: job.stop.signal, onShare: part => { job.share = part * 0.3 } })
      },
      after: () => rmSync(file, { force: true }),
    }
  }
  if (/^[\w.-]+\.mp4$/.test(String(ask.take)) && Number.isFinite(ask.from) && ask.from >= 0 && share(ask.x) && share(ask.y) && typeof ask.sound === 'boolean') {
    return { kind: 'fit', name: null, args: [...base, '--take', ask.take, '--from', String(ask.from), '--x', String(ask.x), '--y', String(ask.y), '--sound', ask.sound ? 'on' : 'off'] }
  }
  return null
}

const shown = ({ id, label, round, kind, name, state, text, share: part, shown: take, ended }) => ({ id, label, round, kind, name, state, text, share: Math.round(part * 100) / 100, shown: take, ago: ended ? Date.now() - ended : null })

function jobsOf(lab) {
  for (const job of jobs.values()) if (job.ended && Date.now() - job.ended > KEEP_MS) jobs.delete(job.id)
  return { jobs: [...jobs.values()].filter(job => job.lab.id === lab.id).map(shown) }
}

// A job whose take is made only builds the round again, one after another, so the next goes on meanwhile.
const cutting = job => job.state === 'running' && !job.shown

function next() {
  const all = [...jobs.values()]
  let free = AT_ONCE - all.filter(cutting).length
  for (const job of all) {
    if (free <= 0) return
    if (job.state !== 'waiting') continue
    // One at a time on a shot: each picks the take it plays, and the last asked for is the one.
    if (all.some(other => cutting(other) && other.lab.id === job.lab.id && other.label === job.label)) continue
    free--
    work(job)
  }
}

async function work(job) {
  Object.assign(job, { state: 'running', text: 'Starting', started: Date.now() })
  jobStarted(job.lab.dir, { id: job.id, kind: 'own', round: job.round, label: job.label })
  let words = null
  try {
    await job.prepare?.(job)
    words = await runScript(job, job.kind === 'stock' ? 0.3 : 0)
  }
  catch (error) {
    words = error instanceof StockProblem ? error.message : 'The file could not be added. Try again.'
    if (!(error instanceof StockProblem) && !job.stop.signal.aborted) console.error(error)
  }
  end(job, job.shown ? 'done' : job.stop.signal.aborted ? 'stopped' : 'failed', words)
  next()
}

// Runs own-clip.mjs for the job; null, or why it failed. done is the part of the job behind it already.
function runScript(job, done) {
  if (job.stop.signal.aborted) return null
  return new Promise((ended) => {
    const child = spawn(process.execPath, [SCRIPT, job.lab.dir, ...job.args, '--json'], { cwd: job.lab.repo, stdio: ['ignore', 'pipe', 'pipe'] })
    const kill = () => child.kill('SIGTERM')
    job.stop.signal.addEventListener('abort', kill, { once: true })
    let [lines, errors, problem] = ['', '', null]
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      const all = (lines + chunk).split('\n')
      lines = all.pop()
      for (const line of all) {
        let event = null
        try { event = JSON.parse(line) }
        catch { continue }
        if (event.type === 'status') Object.assign(job, { text: event.text, ...(Number.isFinite(event.share) ? { share: done + event.share * (1 - done) } : {}) })
        if (event.type === 'result') {
          job.shown = event.shown
          cleanUp(job)
          next()
        }
        if (event.type === 'error') problem = event.text
      }
    })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => { errors = (errors + chunk).slice(-2000) })
    child.on('close', (code) => {
      job.stop.signal.removeEventListener('abort', kill)
      if (errors && code) console.error(errors.trim())
      ended(code || problem ? problem ?? 'The file could not be added. Try again.' : null)
    })
  })
}

// The file it came in is in the lab's own/ by now, or not wanted.
function cleanUp(job) {
  job.after?.()
  job.after = null
}

function end(job, state, text) {
  cleanUp(job)
  if (job.started) jobEnded(job.lab.dir, job.id, { failed: state === 'failed', text: state === 'stopped' ? 'Stopped' : text })
  Object.assign(job, { state, text, share: state === 'done' ? 1 : job.share, ended: Date.now() })
}

export async function ownRoute(request, reply, lab) {
  const json = (status, value) => reply(status, JSON.stringify(value), 'application/json')
  if (!existsSync(SCRIPT)) return reply(404, 'not found')
  const ask = await readAsk(request)
  if (!ask) return reply(400, 'bad request')
  if (ask.look) return json(200, jobsOf(lab))
  if (ask.stop) {
    const job = jobs.get(ask.stop)
    if (job?.lab.id === lab.id && !job.ended) {
      job.stop.abort()
      if (job.state === 'waiting') end(job, 'stopped', null)
    }
    return json(200, jobsOf(lab))
  }
  const job = asked(lab, ask)
  if (!job) return reply(400, 'bad request')
  if (job.gone) return json(200, { error: job.gone })
  const id = randomUUID()
  jobs.set(id, { id, lab, label: ask.label, round: ask.round, at: Date.now(), state: 'waiting', text: 'Waiting in line', share: 0, shown: null, stop: new AbortController(), ...job })
  next()
  return json(200, { id, ...jobsOf(lab) })
}

async function readAsk(request) {
  try {
    const ask = JSON.parse((await readBytes(request, 8192)).toString('utf8'))
    return ask && typeof ask === 'object' ? ask : null
  }
  catch { return null }
}

// status and search come from anywhere the studio is served; key and remove only from a page on this Mac,
// which the caller checks. Failures come with 200, as { error }, with no key in them.
export async function stockRoute(request, action, reply) {
  const json = (status, value) => reply(status, JSON.stringify(value), 'application/json')
  const ask = await readAsk(request) ?? {}
  try {
    if (action === 'status') return json(200, await stockStatus())
    if (action === 'key') return json(200, await saveStockKey(ask.key))
    if (action === 'remove') {
      await removeStockKey()
      return json(200, await stockStatus())
    }
    if (action !== 'search') return reply(404, 'not found')
    const query = String(ask.query ?? '').trim()
    if (!query || query.length > 100 || !Array.isArray(ask.size) || ask.size.length !== 2 || !ask.size.every(side => side > 0 && side < 10000)) return reply(400, 'bad request')
    const { key } = await findStockKey()
    if (!key) return json(200, { none: true })
    const videos = await searchStock({ query, size: ask.size, key })
    if (videos.refused) return json(200, { refused: true })
    for (const video of videos) {
      found.delete(video.id)
      found.set(video.id, video)
    }
    for (const id of [...found.keys()].slice(0, Math.max(0, found.size - KEEP_FOUND))) found.delete(id)
    return json(200, { videos: videos.map(({ file: _file, ...video }) => video) })
  }
  catch (error) {
    if (!(error instanceof StockProblem)) console.error(error.message)
    return json(200, { error: error instanceof StockProblem || /Keychain/.test(error.message) ? error.message : 'That did not work. Try again.' })
  }
}

const working = () => [...jobs.values()].filter(job => !job.ended)

// What runs or waits now, as serve.mjs says its jobs before a stop or a restart.
export const ownRunning = () => working().map(job => ({ folder: job.lab.folder, repo: job.lab.repo, kind: 'own', label: job.label, round: job.round, started: job.at }))

// The server stops: so do its jobs, and their files stay as they were.
export async function stopOwn() {
  for (const job of working()) {
    job.stop.abort()
    if (job.state === 'waiting') end(job, 'stopped', null)
  }
  for (const until = Date.now() + 1000; working().length && Date.now() < until;) await new Promise(done => setTimeout(done, 20))
}
