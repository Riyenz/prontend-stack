import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { atlasClient, NO_KEY, outputsOf, readApiKey, reportedCost } from '../../blockout/scripts/atlas.mjs'
import { buildRound, readBuiltBoard } from './build.mjs'
import { startJob } from './job.mjs'
import { nextNumber, readTakes, takeOf, takeShown, TAKES_DIR, takesFor, VOICE_DIR, writeUse } from './media.mjs'
import { audioSeconds, hearCuts, heardMatch, planCuts } from './take.mjs'
import { takeText, VOICE_MODEL, voiceCost } from './video-models.mjs'

// Reads a board's whole voice-over in one take with Gemini 2.5 Pro TTS on Atlas Cloud, so every line
// has the same tone, pace and level: one request, with the brief's Voice paragraph once as the
// direction, then every narrator line of the board as the voice says it, one a row in shot order,
// with a pause asked for between lines. The take is trimmed of silence at both ends and evened to
// -16 LUFS once, kept as voice-takes/take-<n>.mp3 with a .json of the text, model, voice, cost and where
// each line was cut, then cut at its pauses into voice/<shot id>-take<n>.mp3, one per line (take.mjs
// says how, and when it falls back to each line's share of the words, the .json and the result say
// so). When whisper-cli is on this Mac, it checks that each cut holds its own line. The new take is
// the one the board plays, and the round is built again: each cut's length replaces its line's
// estimate in the timing, and the animatic plays the cuts.
// It costs money each run: run it only when the user presses Make the voice-over or asks.
// --use picks an earlier take for the board to play instead, which costs nothing.

const job = startJob(`Usage: node voice.mjs <video folder> --round <n> [--variant <board>] [--use <take>] [--json]
  Makes one take of every narrator line of the board: the round's only board, or the one --variant names.
  --use <n> plays take n of the board instead, an earlier take. It costs nothing.
  e.g. node voice.mjs .storyboard/clocktap-demo --round 2 --variant A-tour`, { variant: { type: 'string' }, use: { type: 'string' } })
const { options, videoDir, round, say, fail, cancel } = job

const htmlFile = join(videoDir, `${round}.html`)
const board = readBuiltBoard(htmlFile)
if (!board) fail(`No built storyboard round at ${relative(process.cwd(), htmlFile)}. Build it with round.mjs first.`)
const variants = board.boards.map(item => item.variant)
const variant = options.variant ?? (variants.length === 1 ? variants[0] : null)
if (!variants.includes(variant)) fail(options.variant ? `No board ${options.variant} in ${round}. Its boards: ${variants.join(', ')}` : `Name the board with --variant: ${variants.join(', ')}`)
const lines = board.boards.find(item => item.variant === variant).labels.map(label => board.shots[label]).filter(shot => shot.vo)
if (!lines.length) fail(`${variant} has no narrator line.`)
const current = lines.map(shot => ({ id: shot.id, spoken: shot.spoken }))
const takesDir = join(videoDir, TAKES_DIR)

if (options.use !== undefined) await useTake(options.use)
else await makeTake()

async function useTake(wanted) {
  const { takes } = takesFor(readTakes(videoDir), {}, variant)
  const take = takes.find(item => [wanted, `take-${wanted}.mp3`].includes(item.file))
  if (!take) fail(`No take ${wanted} of ${variant}. Its takes: ${takes.map(item => item.file).join(', ') || 'none yet'}`)
  writeUse(videoDir, variant, take.file)
  await buildRound(join(videoDir, round), { quiet: true })
  const shown = takeShown(take, current)
  if (!options.json) console.log(`${variant} plays ${shown.name}${shown.stale ? ', made before its words changed' : ''}`)
  say('done', { files: [], use: shown.src })
}

async function makeTake() {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }) }
  catch { fail('voice.mjs trims, evens and cuts the take with ffmpeg, which is not installed: brew install ffmpeg') }
  const key = readApiKey()
  if (!key) fail(NO_KEY)
  job.hideKey(key)
  const atlas = atlasClient({ key, signal: cancel.signal, onStatus: text => say('status', { text }), waitMinutes: 6 })
  const workDir = join(videoDir, '.build', 'voice')
  mkdirSync(takesDir, { recursive: true })
  mkdirSync(join(videoDir, VOICE_DIR), { recursive: true })
  mkdirSync(workDir, { recursive: true })
  const started = Date.now()
  const text = takeText(board.voice.direction, lines.map(shot => shot.spoken))
  say('status', { text: `Reading ${lines.length} ${lines.length === 1 ? 'line' : 'lines'} in one take with ${board.voice.name}` })
  let prediction
  let raw
  try {
    prediction = await atlas.run('generateAudio', { model: board.voice.model, voice: board.voice.name, text }, `${VOICE_MODEL.name}, the voice-over`)
    const [output] = outputsOf(prediction)
    if (!output) throw new Error(`${VOICE_MODEL.name} finished with no audio.`)
    raw = join(workDir, `take-${prediction.id}.wav`)
    writeFileSync(raw, await atlas.download(output, 'the voice-over'))
  }
  catch (error) {
    fail(cancel.signal.aborted ? 'Cancelled. Nothing was saved.' : error.message)
  }
  if (cancel.signal.aborted) fail('Cancelled. Nothing was saved.')

  // Trimmed and evened once, over the whole take, so the lines cut from it match.
  say('status', { text: 'Cutting the take at its pauses' })
  const even = join(workDir, `take-${prediction.id}-even.wav`)
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw,
    '-af', 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.25,areverse,loudnorm=I=-16:TP=-1.5:LRA=11',
    '-ar', '48000', '-ac', '1', even])
  const plan = planCuts(even, lines.map(shot => shot.spoken.length))
  const number = reserveTake()
  const file = `take-${number}.mp3`
  const recordFile = join(takesDir, `take-${number}.json`)
  let record
  try {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', even, '-b:a', '160k', join(takesDir, file)])
    const cuts = lines.map((shot, index) => {
      const { from, to } = plan.cuts[index]
      const cut = `${shot.id}-take${number}.mp3`
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', even, '-af', `atrim=${from}:${to},asetpts=N/SR/TB`, '-b:a', '160k', join(videoDir, VOICE_DIR, cut)])
      return { shot: shot.id, label: shot.label, line: shot.vo, said: shot.spoken, file: cut, from, to, seconds: round3(audioSeconds(join(videoDir, VOICE_DIR, cut))), expected: plan.expected[index] }
    })
    const heard = hearCuts(cuts.map(cut => join(videoDir, VOICE_DIR, cut.file)))
    const warnings = heard ? cuts.flatMap((cut, index) => heard[index] !== null && heardMatch(cut.said, heard[index]) < 0.5 ? [`Shot ${lines[index].n}'s cut may not hold its own line: it says "${heard[index]}".`] : []) : []
    const cost = reportedCost(prediction)
    record = {
      file,
      take: number,
      round,
      variant,
      voice: board.voice.name,
      model: board.voice.model,
      direction: board.voice.direction,
      text,
      characters: text.length,
      estimate: voiceCost(text),
      ...(cost === undefined ? {} : { cost }),
      seconds: round3(audioSeconds(join(takesDir, file))),
      cut: plan.by,
      note: plan.note,
      checked: Boolean(heard),
      warnings,
      lines: heard ? cuts.map((cut, index) => ({ ...cut, heard: heard[index] })) : cuts,
      prediction: prediction.id,
      created: new Date().toISOString(),
      took: Math.round((Date.now() - started) / 100) / 10,
    }
    writeFileSync(recordFile, `${JSON.stringify(record, null, 2)}\n`)
  }
  catch (error) {
    rmSync(recordFile, { force: true })
    throw error
  }
  writeUse(videoDir, variant, file)
  for (const line of [record.note, ...record.warnings].filter(Boolean)) say('status', { text: line })
  const shown = takeShown(takeOf(record), current)
  say('result', { result: record, shown })
  await buildRound(join(videoDir, round), { quiet: true })
  if (!options.json) {
    console.log(relative(process.cwd(), join(takesDir, file)))
    for (const cut of record.lines) console.log(`  ${relative(process.cwd(), join(videoDir, VOICE_DIR, cut.file))}  ${cut.seconds.toFixed(1)} s`)
    for (const line of [record.note, ...record.warnings].filter(Boolean)) console.log(line)
  }
  say('done', { files: [file, ...record.lines.map(cut => cut.file)] })
}

// The take's number, held by its .json so that two takes made at once never share one.
function reserveTake() {
  for (;;) {
    const number = nextNumber(takesDir, 'take-')
    try {
      writeFileSync(join(takesDir, `take-${number}.json`), '', { flag: 'wx' })
      return number
    }
    catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
}

function round3(value) {
  return Math.round(value * 1000) / 1000
}
