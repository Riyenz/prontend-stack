import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { jobEnded, jobSays, jobStarted } from './agent-status.mjs'

// What the studio runs on this Mac: Generate in a blockout round, and in a storyboard round Make clip,
// Make the voice, the music card, Cast, Render the film and each step's Model, through the blockout
// skill's generate.mjs and the storyboard skill's clip.mjs, voice.mjs, music.mjs, cast.mjs, render.mjs
// and pick-model.mjs; and the Connect Atlas Cloud card's key, through the blockout skill's atlas.mjs.
// serve.mjs, the studio server, runs every job, for its served pages and for the file pages of every
// lab it serves; an agent's inbox.mjs only passes on a job from a page built before that. A reply is
// reply(status, text, type), with reply.response the Node response and reply.headers the headers
// every answer carries.
const script = name => fileURLToPath(new URL(name, import.meta.url))
const SCRIPTS = {
  generate: script('../../blockout/scripts/generate.mjs'),
  clip: script('../../storyboard/scripts/clip.mjs'),
  voice: script('../../storyboard/scripts/voice.mjs'),
  render: script('../../storyboard/scripts/render.mjs'),
  cast: script('../../storyboard/scripts/cast.mjs'),
  music: script('../../storyboard/scripts/music.mjs'),
  model: script('../../storyboard/scripts/pick-model.mjs'),
  camera: script('../../storyboard/scripts/on-camera.mjs'),
  told: script('../../storyboard/scripts/told-as.mjs'),
  design: script('../../blockout/scripts/design.mjs'),
  post: script('./post.mjs'),
}
export const ATLAS_SCRIPT = script('../../blockout/scripts/atlas.mjs')
// Where each script keeps what it makes, in the screen folder.
const FOLDERS = { 'generate.mjs': 'generated', 'clip.mjs': 'clips', 'voice.mjs': 'voice-takes', 'render.mjs': 'final', 'cast.mjs': 'cast', 'music.mjs': 'music', 'design.mjs': 'final' }
// A sound file of the user's own for the music, sent in the request as base64: these kinds, this big
// at most. A request is never longer than one such file.
const OWN_AUDIO = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac']
const OWN_BYTES = 40 * 1024 * 1024
const MAX_BODY = Math.ceil(OWN_BYTES / 3) * 4 + 4096
export const NAME = /^[\w.-]+$/
const isLabel = label => String(label ?? '').split('--').length <= 2 && String(label ?? '').split('--').every(part => NAME.test(part))

export const JOBS = Object.keys(SCRIPTS)

// This file as it is on disk now. The studio server keeps running while the skills update, so each job
// reads it again once it changed: a job added since it started runs, with the arguments the scripts
// take now.
export function jobsNow() {
  const url = import.meta.url.split('?')[0]
  return import(`${url}?v=${statSync(fileURLToPath(url)).mtimeMs}`)
}

// The command line of one job from the studio, or null for a job it cannot be.
const ARGS = {
  // One Generate: { round, label, model, count, follows }, follows the picture in generated/ of the shot
  // a storyboard shot continues from, or none for its newest.
  generate(job, screenDir) {
    const [variant, screen] = String(job.label ?? '').split('--')
    if (!NAME.test(String(job.round)) || !isLabel(job.label) || !/^[\w./-]+$/.test(String(job.model)) || ![1, 2, 3, 4].includes(job.count) || (job.follows != null && !/^[\w.-]+\.png$/.test(String(job.follows)))) return null
    return [SCRIPTS.generate, screenDir, '--round', job.round, '--variant', variant, ...(screen === undefined ? [] : ['--screen', screen]), '--model', job.model, '--count', String(job.count), ...(job.follows ? ['--follows', job.follows] : [])]
  },
  // A take of one clip: { round, label, model, still, sound }, model the video model's id, still a
  // file in generated/ or null, sound true or false to override the shot's clipSound. A page built
  // before models were picked sends pass, draft or final, and no model: the clip is made on the model
  // picked for the video. ownFrame true lets it start from the last frame of real footage. { round, label,
  // use }, use a take's file in clips/, plays that take, and 'none' goes back from real footage to what a
  // model made; both cost nothing.
  clip(job, screenDir) {
    if (!NAME.test(String(job.round)) || !isLabel(job.label)) return null
    if (job.use != null) return job.use === 'none' || /^[\w.-]+\.mp4$/.test(String(job.use)) ? [SCRIPTS.clip, screenDir, '--round', job.round, '--shot', job.label, '--use', job.use] : null
    if ((job.model != null && !/^[\w./-]+$/.test(String(job.model))) || (job.still != null && !/^[\w.-]+\.png$/.test(String(job.still))) || (job.sound != null && typeof job.sound !== 'boolean')) return null
    return [SCRIPTS.clip, screenDir, '--round', job.round, '--shot', job.label, ...(job.model ? ['--model', job.model] : []), ...(job.still ? ['--still', job.still] : []), ...(typeof job.sound === 'boolean' ? ['--sound', job.sound ? 'on' : 'off'] : []), ...(job.ownFrame === true ? ['--own-frame'] : [])]
  },
  // A take of a board's whole voice-over: { round, variant, model }, or with use a take's file, that
  // take to play, which costs nothing. On a board with more than one speaker, speaker is the id of the one
  // to make again or whose take to play, and with voice, the name of a voice, whose voice to change, for
  // free. A page built before takes sends { round, labels }: its board's.
  voice(job, screenDir) {
    const variant = job.variant ?? (Array.isArray(job.labels) ? String(job.labels[0] ?? '').split('--')[0] : null)
    if (!NAME.test(String(job.round)) || !NAME.test(String(variant)) || (job.use != null && !/^[\w.-]+\.mp3$/.test(String(job.use))) || (job.model != null && !/^[\w./-]+$/.test(String(job.model)))) return null
    if ((job.speaker != null && !/^[a-z0-9-]+$/.test(String(job.speaker))) || (job.voice != null && (!/^[A-Za-z]+$/.test(String(job.voice)) || job.speaker == null))) return null
    return [SCRIPTS.voice, screenDir, '--round', job.round, '--variant', variant, ...(job.speaker ? ['--speaker', job.speaker] : []), ...(job.voice ? ['--voice', job.voice] : job.use ? ['--use', job.use] : job.model ? ['--model', job.model] : [])]
  },
  // The model a step of the video is made with from now on: { round, step, model }. It costs nothing.
  model(job, screenDir) {
    if (!NAME.test(String(job.round)) || !['voice', 'picture', 'clip', 'speaking', 'music'].includes(job.step) || !/^[\w./-]+$/.test(String(job.model))) return null
    return [SCRIPTS.model, screenDir, '--round', job.round, '--step', job.step, '--model', job.model]
  },
  // Who speaks on camera in a shot: { round, label, who }, who a speaker's id, true for its one speaker or
  // false for no one; or { round, shots }, shots { <label>: who } for many at once. It costs nothing.
  camera(job, screenDir) {
    if (job.shots != null) {
      const shots = typeof job.shots === 'object' ? Object.entries(job.shots) : []
      if (!NAME.test(String(job.round)) || !shots.length || shots.some(([label, who]) => !isLabel(label) || !(typeof who === 'boolean' || /^[a-z0-9-]+$/.test(String(who))))) return null
      return [SCRIPTS.camera, screenDir, '--round', job.round, ...shots.flatMap(([label, who]) => ['--set', `${label}=${who === true ? 'yes' : who === false ? 'no' : who}`])]
    }
    if (!NAME.test(String(job.round)) || !isLabel(job.label) || !(typeof job.who === 'boolean' || /^[a-z0-9-]+$/.test(String(job.who)))) return null
    return [SCRIPTS.camera, screenDir, '--round', job.round, '--shot', job.label, '--who', job.who === true ? 'yes' : job.who === false ? 'no' : job.who]
  },
  // How the video is told: { round, as }, as voice-over, ugc or drama, with pick when an idea was used with it
  // untouched; { round, undo }; or { round, look }, what each other kind would change. It costs nothing.
  told(job, screenDir) {
    if (!NAME.test(String(job.round))) return null
    const base = [SCRIPTS.told, screenDir, '--round', job.round]
    if (job.look === true) return [...base, '--look']
    if (job.undo === true) return [...base, '--undo']
    return ['voice-over', 'ugc', 'drama'].includes(job.as) ? [...base, '--as', job.as, ...(job.pick === true ? ['--pick'] : [])] : null
  },
  // The whole film of a board: { round, variant, quality, pictures }, pictures the start picture each
  // shot with no clip shows, by label, a file in generated/. anyway renders a voice with a line missing.
  render(job, screenDir) {
    const pictures = Object.entries(job.pictures ?? {})
    if (!NAME.test(String(job.round)) || !NAME.test(String(job.variant)) || !['draft', 'final'].includes(job.quality) || typeof job.pictures !== 'object' || pictures.some(([label, file]) => !isLabel(label) || !/^[\w.-]+\.(?:png|jpe?g|webp)$/i.test(String(file)))) return null
    return [SCRIPTS.render, screenDir, '--round', job.round, '--variant', job.variant, '--quality', job.quality, ...(job.anyway === true ? ['--anyway'] : []), ...pictures.flatMap(([label, file]) => ['--picture', `${label}=${file}`])]
  },
  // A person's look: { round, person, model, count } makes options, { round, person, approve } approves
  // one, a file in cast/, and { round, person, fromPicture } approves a picture made, a file in
  // generated/.
  cast(job, screenDir) {
    if (!NAME.test(String(job.round)) || !/^[a-z0-9-]+$/.test(String(job.person))) return null
    if (job.approve != null) return /^[\w.-]+\.png$/.test(String(job.approve)) ? [SCRIPTS.cast, screenDir, '--round', job.round, '--person', job.person, '--approve', job.approve] : null
    if (job.fromPicture != null) return /^[\w.-]+\.png$/.test(String(job.fromPicture)) ? [SCRIPTS.cast, screenDir, '--round', job.round, '--person', job.person, '--from-picture', job.fromPicture] : null
    if (!/^[\w./-]+$/.test(String(job.model)) || ![1, 2, 3, 4].includes(job.count)) return null
    return [SCRIPTS.cast, screenDir, '--round', job.round, '--person', job.person, '--model', job.model, '--count', String(job.count)]
  },
  // The film's music: { round, variant, model, count } makes count takes. These cost nothing: { use },
  // the take that plays, n or null for none; { level }, how loud; { own: { name, data } }, a sound file
  // of the user's own, data its bytes in base64, kept as a take and played. music.mjs checks the rest.
  music(job, screenDir) {
    if (!NAME.test(String(job.round)) || !NAME.test(String(job.variant))) return null
    const base = [SCRIPTS.music, screenDir, '--round', job.round, '--variant', job.variant]
    if ('use' in job) return job.use === null || (Number.isInteger(job.use) && job.use > 0) ? [...base, '--use', job.use === null ? 'none' : String(job.use)] : null
    if ('level' in job) return /^[a-z]+$/.test(String(job.level)) ? [...base, '--level', job.level] : null
    if ('own' in job) {
      const file = keepUpload(job.own, screenDir)
      return file ? [...base, '--file', file, `--name=${String(job.own.name).slice(0, 120)}`] : null
    }
    if (!/^[\w./-]+$/.test(String(job.model)) || ![1, 2, 3].includes(job.count)) return null
    return [...base, '--model', job.model, '--count', String(job.count)]
  },
  // A Design's own edits and Export, through the blockout skill's design.mjs: { round, action: 'words',
  // label, region, html }, the words typed into one region; { round, action: 'background', label,
  // colour }, its --bg as #RRGGBB; { round, action: 'export', variant }, every screen of it to final/.
  design(job, screenDir) {
    if (!NAME.test(String(job.round))) return null
    const base = [SCRIPTS.design, screenDir, '--round', job.round]
    if (job.action === 'export') return NAME.test(String(job.variant)) ? [...base, '--export', job.variant] : null
    // A Design's screen may name its variant, its screen and its size: A-paper--1-cover--1080x1350.
    const parts = String(job.label ?? '').split('--')
    if (parts.length > 3 || !parts.every(part => NAME.test(part))) return null
    if (job.action === 'words') return NAME.test(String(job.region)) && typeof job.html === 'string' && job.html.length <= 8000 ? [...base, '--label', job.label, '--words', job.region, `--html=${job.html}`] : null
    if (job.action === 'background') return /^#[0-9a-f]{6}$/i.test(String(job.colour)) ? [...base, '--label', job.label, '--background', job.colour] : null
    return null
  },
  // Ready to post's Approve and send: { round, variant, captions, film }, captions { place: { language:
  // text } } as approved, film the rendered film in final/ for a storyboard, none for a Design.
  post(job, screenDir) {
    const captions = JSON.stringify(job.captions ?? null)
    const places = Object.entries(job.captions ?? {})
    if (!NAME.test(String(job.round)) || !NAME.test(String(job.variant)) || typeof job.captions !== 'object' || job.captions === null || Array.isArray(job.captions) || captions.length > 20000) return null
    if (places.some(([place, texts]) => !/^[a-z0-9][a-z0-9-]*$/.test(place) || !texts || typeof texts !== 'object' || Object.values(texts).some(text => typeof text !== 'string'))) return null
    if (job.film != null && !/^film-(?:draft|final)\.mp4$/.test(String(job.film))) return null
    return [SCRIPTS.post, screenDir, '--round', job.round, '--variant', job.variant, `--captions=${captions}`, ...(job.film ? ['--film', job.film] : [])]
  },
}

// Writes a file sent for the music to the screen folder's .build/music/, where music.mjs takes it from;
// null for one that is not a sound file of a known kind and size.
function keepUpload(own, screenDir) {
  const ext = extname(String(own?.name ?? '')).toLowerCase()
  if (!OWN_AUDIO.includes(ext) || typeof own.data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(own.data)) return null
  const bytes = Buffer.from(own.data, 'base64')
  if (!bytes.length || bytes.length > OWN_BYTES) return null
  const folder = join(screenDir, '.build', 'music')
  mkdirSync(folder, { recursive: true })
  const file = join(folder, `upload-${randomUUID()}${ext}`)
  writeFileSync(file, bytes)
  return file
}

// Jobs that send nothing to Atlas Cloud, so they need no key: picking a take to play, approving a look
// or a picture made as one, rendering the film on this Mac, picking a step's model, the music's take,
// how loud it is, or a file of the user's own, a Design's edits and Export, and Ready to post's files.
const keyless = (kind, job) => (kind === 'music' ? ['use', 'level', 'own'].some(field => field in job) : Boolean(job.use)) || (kind === 'voice' && job.voice != null) || kind === 'render' || kind === 'model' || kind === 'camera' || kind === 'told' || kind === 'design' || kind === 'post' || (kind === 'cast' && (job.approve != null || job.fromPicture != null))

// A job from the studio as JSON. Once it is a job this can run, the answer starts at once with a
// started line, so the page knows its press arrived; then it runs the script with --json and streams
// its lines back, one JSON object a line, as they come. When the studio cancels, the request closes and
// the script stops. cwd is where the script runs and what the "Generated" line it prints is relative
// to. running, when given, holds each job while it runs, for stopJobs, and as job what serve.mjs
// says of it before it stops the server.
export function runJob(kind, request, reply, { screenDir, cwd, running }) {
  let body = ''
  let tooLong = false
  request.setEncoding('utf8')
  request.on('data', (chunk) => {
    body += chunk
    if (body.length <= MAX_BODY || tooLong) return
    tooLong = true
    body = ''
    reply(413, 'too long')
  })
  request.on('end', async () => {
    if (tooLong) return
    let job
    try { job = JSON.parse(body) }
    catch { return reply(400, 'not JSON') }
    const args = ARGS[kind](job, screenDir)
    if (!args) return reply(400, 'bad request')
    if (!existsSync(args[0])) return reply(404, `${args[0].split('/').pop()} is not here`)
    const { response } = reply
    response.writeHead(200, { ...reply.headers, 'Content-Type': 'application/x-ndjson; charset=utf-8' })
    response.write(`${JSON.stringify({ type: 'started' })}\n`)
    // A lab in a temporary folder is never paid for, and with no key the script could only fail: the
    // studio says why, or shows its Connect Atlas Cloud card. The folder is checked before the key.
    const atlas = !keyless(kind, job) && existsSync(ATLAS_SCRIPT) ? await import(ATLAS_SCRIPT) : null
    const problem = atlas?.paidCallProblem(screenDir)
    if (problem === 'tempLab') return response.end(`${JSON.stringify({ type: 'error', tempLab: true, text: atlas.TEMP_LAB })}\n`)
    if (problem === 'noKey') return response.end(`${JSON.stringify({ type: 'error', noKey: true, text: 'No Atlas Cloud API key yet. Connect Atlas Cloud in the panel, then try again.' })}\n`)
    if (response.destroyed) return
    run(args, response, { screenDir, cwd, running, kind, shown: shownJob(kind, job) })
  })
}

// A job the status bar's queue shows while it runs, with its shot and how it goes, and once it ended:
// { kind, label, round, variant, person }, or null for one that takes no time, such as picking
// the take that plays.
function shownJob(kind, job) {
  if (keyless(kind, job) && kind !== 'render' && kind !== 'design' && kind !== 'post') return null
  const fields = { kind: kind === 'design' ? job.action : kind, round: job.round, label: job.label, variant: job.variant ?? (kind === 'voice' && Array.isArray(job.labels) ? String(job.labels[0] ?? '').split('--')[0] : undefined), person: job.person }
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => typeof value === 'string' && value))
}

// How often a running job's word goes into status.js at most.
const SAY_MS = 2000

function run(args, response, { screenDir, cwd, running, kind, shown }) {
  const child = spawn(process.execPath, [...args, '--json'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
  const name = args[0].split('/').pop()
  const live = { child, response, job: { folder: relative(cwd, screenDir), repo: cwd, kind, ...shown, started: Date.now() } }
  running?.add(live)
  const send = (line) => {
    if (!response.writableEnded) response.write(`${line}\n`)
  }
  const id = randomUUID()
  if (shown) jobStarted(screenDir, { id, ...shown })
  let said = 0
  let lastWord = ''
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
      if (event?.type === 'error') {
        failed = true
        lastWord = String(event.text ?? '')
      }
      if (shown && event?.type === 'status' && event.text) {
        lastWord = String(event.text)
        if (Date.now() - said >= SAY_MS) {
          said = Date.now()
          jobSays(screenDir, id, lastWord)
        }
      }
      // A result names its file; Ready to post's saves many, and says so in its text.
      if (event?.type === 'result') console.log(typeof event.result?.file === 'string' ? `${event.result.model ? 'Generated' : 'Rendered'} ${relative(cwd, join(screenDir, FOLDERS[name], event.result.file))}${event.result.model ? ` with ${event.result.model}` : ''}` : String(event.text ?? `${name} done`))
      send(line)
    }
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk) => {
    errors = (errors + chunk).slice(-2000)
  })
  child.on('close', (code, signal) => {
    running?.delete(live)
    const crashed = code && !failed ? errors.trim().split('\n').slice(-3).join(' ') || `${name} stopped with code ${code}` : null
    if (crashed) send(JSON.stringify({ type: 'error', text: crashed }))
    if (shown) jobEnded(screenDir, id, { failed: failed || Boolean(code) || Boolean(signal), text: signal ? 'Stopped' : crashed ?? (failed ? lastWord : null) })
    response.end()
  })
  response.on('close', () => {
    if (child.exitCode === null) child.kill('SIGTERM')
  })
}

// The studio server stops, as on a restart: each job it runs tells its page so, with stopped, ends,
// and its script stops. Nothing runs it again by itself, so it is never paid for twice: the page shows
// it stopped, with Try again. Resolves once every page has its answer, or after a second.
export function stopJobs(running) {
  const jobs = [...running]
  running.clear()
  const ended = jobs.map(({ child, response }) => new Promise((done) => {
    if (child.exitCode === null) child.kill('SIGTERM')
    if (response.writableEnded) return done()
    response.on('finish', done)
    response.end(`${JSON.stringify({ type: 'error', stopped: true, text: 'The studio on this Mac stopped before this finished.' })}\n`)
  }))
  return Promise.race([Promise.all(ended), new Promise(done => setTimeout(done, 1000))])
}

// The Atlas Cloud key, for the studio's Connect Atlas Cloud card. status says whether there is a key,
// key checks a pasted one with Atlas Cloud and saves it in the Keychain, remove deletes the Keychain
// item, limit sets the key's weekly limit, { limit } in US dollars or null for none. A reply names the
// key by its last 4 characters at most: { key: 'none' }; { key: 'saved' or 'env', ending, balance },
// balance { amount, currency } or null when Atlas Cloud cannot say; { key: 'refused', ending }, a saved
// key Atlas Cloud no longer takes. Each also has week, what this Mac's paid jobs cost this week as
// atlasWeek counts it: { spent, limit, resets }. limit saves the weekly limit and answers { week } alone,
// asking Atlas Cloud nothing. key answers { refused: true } for a key Atlas Cloud
// does not take, and saves nothing; any failure is { error }, with no key in it. Both come with 200, as
// the studio's answers, so the browser logs no failed request.
export async function atlasRoute(request, action, reply) {
  const answer = (status, json) => reply(status, JSON.stringify(json), 'application/json')
  if (!['status', 'key', 'remove', 'limit'].includes(action)) return answer(404, { error: 'not found' })
  if (!existsSync(ATLAS_SCRIPT)) return answer(404, { error: 'The blockout skill\'s atlas.mjs is not here.' })
  const atlas = await import(ATLAS_SCRIPT)
  // The labs this server knows and its settings, imported here so this file stays one a running helper
  // can read again on its own, as cast.test.mjs does.
  const labs = await import('./labs.mjs')
  let body = ''
  request.setEncoding('utf8')
  for await (const chunk of request) {
    body += chunk
    if (body.length > 4096) return answer(413, { error: 'Too long for a key.' })
  }
  let pasted = ''
  try {
    if (action === 'remove') await atlas.removeApiKey()
    if (action === 'limit') {
      let limit
      try { limit = JSON.parse(body).limit }
      catch {}
      if (!(limit === null || (typeof limit === 'number' && limit > 0 && limit <= 100000))) return answer(200, { error: 'The weekly limit is an amount in US dollars, such as 10.' })
      labs.writeConfig({ atlasLimit: limit === null ? null : Math.round(limit * 100) / 100 })
      return answer(200, { week: weekOf(atlas, labs) })
    }
    if (action !== 'key') return answer(200, await atlasStatus(atlas, labs))
    try { pasted = String(JSON.parse(body).key ?? '').trim() }
    catch {}
    if (!atlas.isKeyShaped(pasted)) return answer(200, { refused: true })
    const checked = await atlas.checkApiKey(pasted)
    if (checked.refused) return answer(200, { refused: true })
    await atlas.saveApiKey(pasted)
    return answer(200, { key: 'saved', ending: atlas.keyEnding(pasted), balance: checked.balance, week: weekOf(atlas, labs) })
  }
  catch (error) {
    return answer(200, { error: atlas.scrubKeys(error?.message || error, pasted) })
  }
}

async function atlasStatus(atlas, labs) {
  const week = weekOf(atlas, labs)
  const { key, from } = atlas.findApiKey()
  if (!key) return { key: 'none', week }
  const ending = atlas.keyEnding(key)
  const checked = await atlas.checkApiKey(key).catch(() => ({ balance: null }))
  if (checked.refused && from === 'keychain') return { key: 'refused', ending, week }
  return { key: from === 'env' ? 'env' : 'saved', ending, balance: checked.balance ?? null, week }
}

// This week's spend from the gate's ledger, filled the first time from the labs this server knows, and
// the weekly limit the user set.
function weekOf(atlas, labs) {
  atlas.backfillSpend(labs.readLabs().map(lab => lab.dir))
  const { spent, resets } = atlas.weekSpend()
  return { spent, limit: labs.readConfig().atlasLimit, resets }
}
