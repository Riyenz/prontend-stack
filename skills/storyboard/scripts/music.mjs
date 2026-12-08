import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join, relative, resolve, sep } from 'node:path'
import { atlasClient, NO_KEY, outputsOf, readApiKey, reportedCost } from '../../blockout/scripts/atlas.mjs'
import { MUSIC_LEVELS, MUSIC_LUFS } from './board.mjs'
import { buildRound, readBuiltBoard } from './build.mjs'
import { startJob } from './job.mjs'
import { keepFailure, MUSIC_DIR, musicAttempt, nextNumber, readMusic, writeMusicUse } from './media.mjs'
import { audioSeconds } from './take.mjs'
import { DEFAULT_MUSIC_MODEL, findMusicModel, musicCost, musicRequest, musicSeconds, musicText } from './video-models.mjs'

// The music bed of a film: one instrumental track under it from 0:00, made on Atlas Cloud from the
// board's music line (mood, tempo, instruments, what to avoid, where it lifts), as long as the film and
// a second more. --count makes up to 3 takes side by side, so the user can pick one by ear. Each take
// is evened to MUSIC_LUFS once, as the voice-over is, so Quiet, Normal and Loud mean the same for every
// take, and kept as music/take-<n>.mp3 with a .json, its record: { n, file, model, prompt, seconds,
// price, at } and the line it was made from. The first take to land while none plays is chosen, so the
// first music made plays at once. A take that fails keeps its .json, with the error, so the studio lists
// it with what it cost.
// It costs money each run: run it only when the user presses Make in the studio's music card or asks.
//
// The rest costs nothing: --use picks the take that plays under the film, or none; --level sets how
// loud it sits under the voice; --start where in its file it begins; --file takes a track made
// elsewhere, such as on Suno, as a take of its own, and plays it. All four write music/use.json, which
// the studio and the export read, and build the round again.

const job = startJob(`Usage: node music.mjs <video folder> --round <n> [--variant <board>] [--model <id>] [--count 1-3] [--json]
  Makes the music bed from the board's music line: the film's length and a second more, instrumental.
  These cost nothing:
  --use <n>|none                 plays take n under the film, or no music
  --level quiet|normal|loud      how loud the music sits under the voice
  --start <seconds>              where in the take's file the film's 0:00 falls
  --file <audio> [--name <name>] keeps your own track as a take, and plays it
  e.g. node music.mjs .storyboard/leafy-reel --round 4 --count 2`, {
  variant: { type: 'string' },
  model: { type: 'string' },
  count: { type: 'string' },
  use: { type: 'string' },
  level: { type: 'string' },
  start: { type: 'string' },
  file: { type: 'string' },
  name: { type: 'string' },
})
const { options, videoDir, round, say, fail, cancel } = job

const htmlFile = join(videoDir, `${round}.html`)
const board = readBuiltBoard(htmlFile)
if (!board) fail(`No built storyboard round at ${relative(process.cwd(), htmlFile)}. Build it with round.mjs first.`)
const variants = board.boards.map(item => item.variant)
const variant = options.variant ?? (variants.length === 1 ? variants[0] : null)
if (!variants.includes(variant)) fail(options.variant ? `No board ${options.variant} in ${round}. Its boards: ${variants.join(', ')}` : `Name the board with --variant: ${variants.join(', ')}`)
const film = board.boards.find(item => item.variant === variant)
const musicDir = join(videoDir, MUSIC_DIR)

if (options.use !== undefined || options.level !== undefined || options.start !== undefined) await setUse()
else if (options.file !== undefined) await ownFile(options.file)
else await makeTakes()

// What plays: the take, how loud, and from where in its file. Each option left out stays as it is.
async function setUse() {
  const change = {}
  if (options.use !== undefined) {
    const wanted = /^(?:take-)?(\d+)(?:\.mp3)?$/.exec(options.use)?.[1]
    const { takes } = readMusic(videoDir)
    if (options.use !== 'none' && !takes.some(take => take.n === Number(wanted))) fail(`No take ${options.use} of the music. Its takes: ${takes.map(take => take.file).join(', ') || 'none yet'}`)
    change.use = options.use === 'none' ? null : Number(wanted)
  }
  if (options.level !== undefined) {
    if (!Object.hasOwn(MUSIC_LEVELS, options.level)) fail(`--level is one of ${Object.keys(MUSIC_LEVELS).join(', ')}`)
    change.level = options.level
  }
  if (options.start !== undefined) {
    if (!(Number(options.start) >= 0)) fail('--start is the seconds into the take where the film starts, 0 or more')
    change.startAt = Number(options.start)
  }
  const use = writeMusicUse(videoDir, change)
  await buildRound(join(videoDir, round), { quiet: true })
  if (!options.json) console.log(use.use ? `The film plays take ${use.use} of the music, ${use.level} under the voice${use.startAt ? `, from ${use.startAt} s into it` : ''}` : 'The film plays no music')
  say('done', { files: [], music: use })
}

// A track made elsewhere, kept as a take and played: evened as a made one is, at no cost.
async function ownFile(path) {
  const source = resolve(process.cwd(), path)
  if (!existsSync(source)) fail(`No file at ${path}`)
  needFfmpeg()
  let seconds = 0
  try { seconds = audioSeconds(source) }
  catch {}
  if (!(seconds > 0)) fail(`${basename(path)} is not a sound file ffmpeg can read. Use an MP3, WAV, M4A, AAC, OGG or FLAC file.`)
  mkdirSync(musicDir, { recursive: true })
  const started = Date.now()
  const number = reserveTake()
  const file = `take-${number}.mp3`
  const name = (options.name ?? basename(path)).replace(/[^\w .()'-]+/g, '').trim().slice(0, 80) || 'your file'
  try {
    even(source, join(musicDir, file))
  }
  catch (error) {
    rmSync(join(musicDir, `take-${number}.json`), { force: true })
    fail(`Could not read ${name}: ${error.message}`)
  }
  const record = { n: number, file, model: 'own', name: 'Your file', original: name, prompt: null, line: null, variant, round, seconds: round3(audioSeconds(join(musicDir, file))), price: 0, cost: 0, own: true, at: new Date().toISOString(), took: tookSince(started) }
  writeFileSync(join(musicDir, `take-${number}.json`), `${JSON.stringify(record, null, 2)}\n`)
  // An upload from the studio waits in the video folder's .build/ until it is kept: then it goes.
  if (source.startsWith(join(videoDir, '.build') + sep)) rmSync(source, { force: true })
  const use = writeMusicUse(videoDir, { use: number })
  say('result', { result: record, attempt: musicAttempt(record), music: use })
  await buildRound(join(videoDir, round), { quiet: true })
  if (!options.json) console.log(`${relative(process.cwd(), join(musicDir, file))}  ${record.seconds.toFixed(1)} s, ${name}, plays under the film`)
  say('done', { files: [file] })
}

async function makeTakes() {
  const line = film.music
  if (!line) fail(`${variant} has no music line yet. Write "music": { "mood", "tempo", "instruments", "avoid", "lifts" } in ${variant}.board.json, then build ${round}.`)
  const model = findMusicModel(options.model ?? DEFAULT_MUSIC_MODEL)
  if (!model) fail(`The storyboard does not know the music model ${options.model}.`)
  const count = Number(options.count ?? 1)
  if (![1, 2, 3].includes(count)) fail('--count is 1, 2 or 3.')
  needFfmpeg()
  const key = readApiKey()
  if (!key) fail(NO_KEY)
  job.hideKey(key)
  const atlas = atlasClient({ key, signal: cancel.signal, onStatus: text => say('status', { text }), waitMinutes: 10 })
  const workDir = join(videoDir, '.build', 'music')
  mkdirSync(musicDir, { recursive: true })
  mkdirSync(workDir, { recursive: true })
  const seconds = musicSeconds(film.total)
  const body = musicRequest(model, { line, seconds })
  const estimate = round4(musicCost(model, seconds))
  const about = { model: model.id, name: model.name, prompt: body.prompt ?? body.style ?? musicText(line), line, variant, round, asked: seconds }
  say('status', { text: `Asking ${model.name} for ${count === 1 ? 'a' : count} ${seconds} s ${count === 1 ? 'take' : 'takes'} of the music` })
  const made = []
  const failures = []
  await Promise.all(Array.from({ length: count }, async () => {
    const started = Date.now()
    let prediction = null
    try {
      prediction = await atlas.run('generateAudio', body, model.name)
      const outputs = outputsOf(prediction)
      if (!outputs.length) throw new Error(`${model.name} finished with no music.`)
      const reported = reportedCost(prediction)
      // A model that sends two tracks for one price, as Suno does, splits it between them.
      for (const output of outputs) {
        const raw = join(workDir, `${prediction.id}-${made.length}.audio`)
        writeFileSync(raw, await atlas.download(output, 'the music'))
        if (cancel.signal.aborted) throw new Error('Cancelled.')
        const number = reserveTake()
        const file = `take-${number}.mp3`
        try {
          even(raw, join(musicDir, file))
        }
        catch (error) {
          rmSync(join(musicDir, `take-${number}.json`), { force: true })
          throw new Error(`${model.name} sent something that is not music ffmpeg can read: ${error.message}`)
        }
        finally {
          rmSync(raw, { force: true })
        }
        // price is what the take cost: what Atlas Cloud billed when it says, else the estimate.
        const share = { estimate: round4(estimate / outputs.length), ...(reported === undefined ? {} : { cost: round4(reported / outputs.length) }) }
        const record = {
          n: number,
          file,
          ...about,
          seconds: round3(audioSeconds(join(musicDir, file))),
          price: share.cost ?? share.estimate,
          ...share,
          at: new Date().toISOString(),
          took: tookSince(started),
          prediction: prediction.id,
        }
        writeFileSync(join(musicDir, `take-${number}.json`), `${JSON.stringify(record, null, 2)}\n`)
        made.push(record)
        const chosen = readMusic(videoDir).use === null ? { music: writeMusicUse(videoDir, { use: number }) } : {}
        say('result', { result: record, attempt: musicAttempt(record), ...chosen })
      }
    }
    catch (error) {
      if (cancel.signal.aborted) return
      failures.push(error.message)
      // The take that failed stays listed, under its time and with no number: it cost what Atlas Cloud
      // reported for it, else nothing, as a model that failed made nothing to bill.
      const reported = prediction ? reportedCost(prediction) : undefined
      keepFailure(musicDir, 'take-', '.mp3', { ...about, ...(reported === undefined ? {} : { cost: reported }), ...(prediction ? { prediction: prediction.id } : {}), took: tookSince(started) }, error)
      say('status', { text: `A take did not work: ${error.message}` })
    }
  }))
  if (cancel.signal.aborted && !made.length) fail('Cancelled. Nothing was saved.')
  if (!made.length) fail(failures[0] ?? 'Nothing came back.')
  await buildRound(join(videoDir, round), { quiet: true })
  if (!options.json) {
    for (const record of made) console.log(`${relative(process.cwd(), join(musicDir, record.file))}  ${record.seconds.toFixed(1)} s`)
    for (const failure of failures) console.log(`A take did not work: ${failure}`)
    const { use } = readMusic(videoDir)
    if (made.some(record => record.n === use)) console.log(`Take ${use} plays under the film, as the first take made. Pick another in the studio, or run music.mjs with --use <n>.`)
  }
  say('done', { files: made.map(record => record.file) })
}

function needFfmpeg() {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }) }
  catch { fail('music.mjs evens each take with ffmpeg, which is not installed: brew install ffmpeg') }
}

// Brings a track to MUSIC_LUFS with one gain for all of it, as a mixer's fader would: measured first,
// then raised or lowered, the peaks held under -1.5 dBTP. A compressor would flatten the music's
// lifts and hits.
function even(input, output) {
  const measure = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', input, '-af', `loudnorm=I=${MUSIC_LUFS}:TP=-1.5:LRA=20:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' })
  const found = /\{[^{}]*"input_i"[^{}]*\}/.exec(measure.stderr ?? '')
  if (measure.status !== 0 || !found) throw new Error((measure.stderr ?? '').trim().split('\n').pop() || 'ffmpeg could not read it')
  const loud = JSON.parse(found[0])
  const filter = Number.isFinite(Number(loud.input_i))
    ? `loudnorm=I=${MUSIC_LUFS}:TP=-1.5:LRA=20:measured_I=${loud.input_i}:measured_TP=${loud.input_tp}:measured_LRA=${loud.input_lra}:measured_thresh=${loud.input_thresh}:offset=${loud.target_offset}:linear=true`
    : 'anull'
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', input, '-vn', '-af', filter, '-ar', '48000', '-ac', '2', '-b:a', '192k', output])
}

// The take's number, held by its .json so that takes made at once never share one.
function reserveTake() {
  for (;;) {
    const number = nextNumber(musicDir, 'take-')
    try {
      writeFileSync(join(musicDir, `take-${number}.json`), '', { flag: 'wx' })
      return number
    }
    catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
}

function tookSince(started) {
  return Math.round((Date.now() - started) / 100) / 10
}

function round3(value) {
  return Math.round(value * 1000) / 1000
}

function round4(value) {
  return Math.round(value * 10000) / 10000
}
