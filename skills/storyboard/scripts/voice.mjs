import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { atlasClient, NO_KEY, outputsOf, readApiKey, reportedCost } from '../../blockout/scripts/atlas.mjs'
import { buildRound, readBuiltBoard } from './build.mjs'
import { startJob } from './job.mjs'
import { nextNumber, VOICE_DIR, voiceShown } from './media.mjs'
import { VOICE_MODEL, voiceCost, voiceText } from './video-models.mjs'

// Reads VO lines of a built storyboard round aloud with Gemini 2.5 Pro TTS on Atlas Cloud, one clip
// per shot: the brief's Voice paragraph as the direction, then the line as the voice says it. Each
// clip is trimmed of silence at both ends and evened to -16 LUFS with ffmpeg, kept as
// voice/<shot id>-<n>.mp3 with a .json of how it was made and its length in seconds, and the round is
// built again: the measured length replaces the estimate in the timing, and the animatic plays it.
// It costs money each run: run it only when the user presses Make the voice or asks.

const job = startJob(`Usage: node voice.mjs <video folder> --round <n> [--shot <label>]... [--json]
  Without --shot, every VO line of the round that has no clip of its words yet.
  e.g. node voice.mjs .storyboard/clocktap-demo --round 2 --shot A-shift--door`, { shot: { type: 'string', multiple: true } })
const { options, videoDir, round, say, fail, cancel } = job

const htmlFile = join(videoDir, `${round}.html`)
const board = readBuiltBoard(htmlFile)
if (!board) fail(`No built storyboard round at ${relative(process.cwd(), htmlFile)}. Build it with round.mjs first.`)
const asked = options.shot ?? []
for (const label of asked) {
  if (!board.shots[label]) fail(`No shot ${label} in ${round}. Its shots: ${Object.keys(board.shots).join(', ')}`)
  if (!board.shots[label].vo) fail(`${label} has no narrator line.`)
}
const targets = asked.length ? asked : Object.keys(board.shots).filter(label => board.shots[label].vo && !board.shots[label].voice)
if (!targets.length) fail(`Every narrator line in ${round} already has a voice. Name a shot with --shot to make another take.`)
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }) }
catch { fail('voice.mjs trims and evens each line with ffmpeg, which is not installed: brew install ffmpeg') }

const key = readApiKey()
if (!key) fail(NO_KEY)
job.hideKey(key)
const atlas = atlasClient({ key, signal: cancel.signal, onStatus: text => say('status', { text }), waitMinutes: 4 })

const dir = join(videoDir, VOICE_DIR)
const workDir = join(videoDir, '.build', 'voice')
mkdirSync(dir, { recursive: true })
mkdirSync(workDir, { recursive: true })
const started = Date.now()
const saved = []
say('status', { text: `Reading ${targets.length} ${targets.length === 1 ? 'line' : 'lines'} with ${board.voice.name}` })
const settled = await Promise.allSettled(targets.map(readLine))
const failures = settled.filter(outcome => outcome.status === 'rejected').map(outcome => outcome.reason)
if (saved.length) await buildRound(join(videoDir, round), { quiet: true }).catch(error => failures.push(error))
if (cancel.signal.aborted) fail(`Cancelled. ${saved.length ? `Kept ${saved.length} that came back first.` : 'Nothing was saved.'}`)
if (failures.length) fail(failures[0]?.message || failures[0])
if (!options.json) for (const file of saved) console.log(relative(process.cwd(), join(dir, file)))
say('done', { files: saved })

async function readLine(label) {
  const shot = board.shots[label]
  const text = voiceText(board.voice.direction, shot.spoken)
  const prediction = await atlas.run('generateAudio', { model: board.voice.model, voice: board.voice.name, text }, `${VOICE_MODEL.name}, shot ${shot.n}`)
  const [output] = outputsOf(prediction)
  if (!output) throw new Error(`${VOICE_MODEL.name} finished with no audio for shot ${shot.n}.`)
  const raw = join(workDir, `${shot.id}-${prediction.id}.wav`)
  writeFileSync(raw, await atlas.download(output, 'the voice'))
  // A new number per line, taken as each one lands: lines of one run never share a file.
  const number = nextNumber(dir, `${shot.id}-`)
  const file = `${shot.id}-${number}.mp3`
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw,
    '-af', 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.12,areverse,loudnorm=I=-16:TP=-1.5:LRA=11',
    '-ar', '48000', '-ac', '1', '-b:a', '160k', join(dir, file)])
  const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(dir, file)], { encoding: 'utf8' }).trim())
  const cost = reportedCost(prediction)
  const record = {
    file,
    shot: shot.id,
    label,
    round,
    line: shot.vo,
    said: shot.spoken,
    voice: board.voice.name,
    model: board.voice.model,
    direction: board.voice.direction,
    characters: text.length,
    estimate: voiceCost(text),
    ...(cost === undefined ? {} : { cost }),
    seconds: Math.round(seconds * 1000) / 1000,
    prediction: prediction.id,
    created: new Date().toISOString(),
    took: Math.round((Date.now() - started) / 100) / 10,
  }
  writeFileSync(join(dir, file.replace(/\.mp3$/, '.json')), `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' })
  saved.push(file)
  say('status', { text: `Shot ${shot.n}: ${record.seconds.toFixed(1)} s of voice` })
  say('result', { result: record, shown: voiceShown(record) })
}
