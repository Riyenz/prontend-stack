import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { atlasClient, outputsOf, reportedCost } from '../../blockout/scripts/atlas.mjs'
import { cacheFile } from '../../design-loop/scripts/labs.mjs'
import { measureLufs } from './media.mjs'
import { audioSeconds, hearTake } from './take.mjs'
import { VOICE_MODEL, VOICE_NAMES, voiceCost } from './video-models.mjs'

// Makes the short clips that ship with the skill in voice/samples/, one of each of Gemini's voices saying
// the same neutral words, for Change voice in the studio. The studio never runs this: it costs money, once,
// about half a cent a voice, and only when the owner says so.
//
//   node voice-samples.mjs --most 0.30 [Kore Puck ...]    the voices named, or all with no clip yet
//
// Each voice is sent once: what came back, or why it failed, is kept in ~/.cache/prontend/voice-samples/, and a
// voice tried before is not sent again until its .json there is removed. It stops before the clips made and
// to be made would cost more than --most, and at Atlas Cloud's weekly limit.

const TEXT = 'Say calmly, in a neutral tone: Hi, this is how I sound. Ganito ako magsalita.'
const LUFS = -18
const samples = fileURLToPath(new URL('../voice/samples', import.meta.url))
const kept = cacheFile('voice-samples')
const [flag, most, ...named] = process.argv.slice(2)
if (flag !== '--most' || !(Number(most) > 0) || named.some(name => !VOICE_NAMES.includes(name))) {
  console.error('Usage: node voice-samples.mjs --most <dollars> [voice ...]')
  process.exit(1)
}
mkdirSync(samples, { recursive: true })
mkdirSync(kept, { recursive: true })
const recordOf = (name) => {
  try { return JSON.parse(readFileSync(join(kept, `${name}.json`), 'utf8')) }
  catch { return null }
}
const priceOf = record => record.cost ?? record.estimate ?? 0
const spent = () => VOICE_NAMES.map(recordOf).filter(Boolean).reduce((sum, record) => sum + priceOf(record), 0)
const estimate = voiceCost(TEXT)

const todo = (named.length ? named : VOICE_NAMES).filter(name => !recordOf(name))
if (todo.length) {
  const atlas = atlasClient({ lab: fileURLToPath(new URL('..', import.meta.url)), kind: 'voice', waitMinutes: 6 })
  for (const name of todo) {
    const each = Math.max(estimate, ...VOICE_NAMES.map(recordOf).filter(Boolean).map(priceOf))
    if (spent() + each > Number(most)) {
      console.error(`Stopped before ${name}: it would pass $${most}.`)
      process.exit(1)
    }
    const record = { voice: name, model: VOICE_MODEL.id, text: TEXT, estimate, created: new Date().toISOString() }
    const keep = () => writeFileSync(join(kept, `${name}.json`), `${JSON.stringify(record, null, 2)}\n`)
    keep()
    try {
      const prediction = await atlas.run('generateAudio', { model: VOICE_MODEL.id, voice: name, text: TEXT }, name, estimate)
      Object.assign(record, { prediction: prediction.id, cost: reportedCost(prediction) })
      keep()
      writeFileSync(join(kept, `${name}.wav`), await atlas.download(outputsOf(prediction)[0], name))
    }
    catch (error) {
      record.error = error.message
      keep()
      console.error(`${name}: ${error.message}`)
      process.exit(1)
    }
  }
}

// Trimmed, evened to one loudness and small. Their words are read back as text, not played.
for (const name of (named.length ? named : VOICE_NAMES).filter(name => existsSync(join(kept, `${name}.wav`)))) {
  const raw = join(kept, `${name}.wav`)
  const file = join(samples, `${name}.mp3`)
  const trim = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15,areverse'
  const even = join(kept, `${name}-trimmed.wav`)
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-af', trim, '-ar', '24000', '-ac', '1', even])
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', even, '-map_metadata', '-1', '-af', `volume=${(LUFS - measureLufs(even)).toFixed(2)}dB,alimiter=limit=0.89:level=disabled:latency=1`, '-ar', '24000', '-ac', '1', '-b:a', '40k', file])
  console.log(`${name.padEnd(14)} ${audioSeconds(file).toFixed(1)} s  ${measureLufs(file)} LUFS  $${priceOf(recordOf(name))}  ${hearTake(file)?.words.map(item => item.word).join(' ') ?? 'not heard'}`)
}
console.log(`Spent on the samples so far: $${spent().toFixed(4)}`)
