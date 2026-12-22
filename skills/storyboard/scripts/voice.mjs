import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { atlasClient, jobRecord, outputsOf, reportedCost } from '../../blockout/scripts/atlas.mjs'
import { alignerMissing, byLine, FITTED, INSTALL, placeWords, saidWords, timeHeard } from './align.mjs'
import { buildRound, readBuiltBoard } from './build.mjs'
import { startJob } from './job.mjs'
import { keepFailure, nextNumber, readTakes, takeOf, takeShown, TAKES_DIR, takesFor, VOICE_DIR, writeUse } from './media.mjs'
import { audioSeconds, cutsInSpeech, hearTake, heardMatch, planCuts, strayWords, wordsInCut, wordsOfAtlas } from './take.mjs'
import { findVoiceModel, SPEECH_MODEL, speechCost, takeText, VOICE_MODEL, voiceCost } from './video-models.mjs'

// Reads a board's whole voice-over in one take with Gemini 2.5 Pro TTS on Atlas Cloud, so every line
// has the same tone, pace and level: one request, with the brief's Voice paragraph once as the
// direction, then every narrator line of the board as the voice says it, one a row in shot order,
// with a pause asked for between lines. The take is trimmed of silence at both ends and evened to
// -16 LUFS once, kept as voice-takes/take-<n>.mp3 with a .json of the text, model, voice, cost, the
// time of every word and where each line was cut. The words are heard by whisper-cli on this Mac, for
// free, else by Seed ASR on Atlas Cloud at its small price, and timed from the take's sound by placing
// the lines on it (align.mjs), for free; the take is then cut after each line's last word into
// voice/<shot id>-take<n>.mp3, one per line (take.mjs says how, and the .json and the result say when
// a line runs into the next). Each cut is checked to hold its own line, whole, and no word of
// another. The new take is the one the board plays, and the round is built again: each cut's length
// replaces its line's estimate in the timing, the animatic plays the cuts and the timeline shows the
// words. A take that fails keeps its .json, with the error, so the studio lists it and counts what it
// cost.
// It costs money each run: run it only when the user presses Make in the studio's Sound & voice, or Make all, or asks.
// --use picks an earlier take for the board to play instead, which costs nothing.

const job = startJob(`Usage: node voice.mjs <video folder> --round <n> [--variant <board>] [--model <id>] [--use <take>] [--json]
  Makes one take of every narrator line of the board: the round's only board, or the one --variant names,
  with the voice model --model names, else the one picked for the video in the studio.
  --use <n> plays take n of the board instead, an earlier take. It costs nothing.
  e.g. node voice.mjs .storyboard/acme-demo --round 2 --variant A-tour`, { variant: { type: 'string' }, model: { type: 'string' }, use: { type: 'string' } })
const { options, videoDir, round, say, fail, cancel } = job

const htmlFile = join(videoDir, `${round}.html`)
const board = readBuiltBoard(htmlFile)
if (!board) fail(`No built storyboard round at ${relative(process.cwd(), htmlFile)}. Build it with round.mjs first.`)
const voiceModel = findVoiceModel(options.model ?? board.voice.model ?? VOICE_MODEL.id)
if (!voiceModel) fail(`The storyboard does not know the voice model ${options.model}.`)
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
  let atlas
  try { atlas = atlasClient({ lab: videoDir, kind: 'voice', signal: cancel.signal, onStatus: text => say('status', { text }), waitMinutes: 6 }) }
  catch (error) { fail(error.message) }
  job.hideKey(atlas.key)
  const workDir = join(videoDir, '.build', 'voice')
  mkdirSync(takesDir, { recursive: true })
  mkdirSync(join(videoDir, VOICE_DIR), { recursive: true })
  mkdirSync(workDir, { recursive: true })
  const started = Date.now()
  const text = takeText(board.voice.direction, lines.map(shot => shot.spoken))
  const number = reserveTake()
  const file = `take-${number}.mp3`
  const recordFile = join(takesDir, `take-${number}.json`)
  const about = { round, variant, voice: board.voice.name, model: voiceModel.id, direction: board.voice.direction, text, characters: text.length, estimate: voiceCost(text, voiceModel) }
  say('status', { text: `Reading ${lines.length} ${lines.length === 1 ? 'line' : 'lines'} in one take with ${board.voice.name}` })
  let prediction
  let heard
  let record
  try {
    prediction = await atlas.run('generateAudio', { model: voiceModel.id, voice: board.voice.name, text }, `${voiceModel.name}, the voice-over`, about.estimate)
    const [output] = outputsOf(prediction)
    if (!output) throw new Error(`${voiceModel.name} finished with no audio.`)
    const raw = join(workDir, `take-${prediction.id}.wav`)
    writeFileSync(raw, await atlas.download(output, 'the voice-over'))
    if (cancel.signal.aborted) throw new Error('Cancelled.')
    // Trimmed and evened once, over the whole take, so the lines cut from it match.
    const even = join(workDir, `take-${prediction.id}-even.wav`)
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw,
      '-af', 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.25,areverse,loudnorm=I=-16:TP=-1.5:LRA=11',
      '-ar', '48000', '-ac', '1', even])
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', even, '-b:a', '160k', join(takesDir, file)])
    // The words heard, by the speech-to-text on this Mac, else Atlas Cloud's, timed from the lines
    // as said, placed on the take's sound (align.mjs); as heard when this Mac cannot place them.
    say('status', { text: 'Timing each word' })
    heard = hearTake(even) ?? await askAtlas(atlas, join(takesDir, file))
    const placed = placeSaid(even, lines.map(shot => shot.spoken))
    if (heard?.words && placed) heard = { ...heard, words: timeHeard(heard.words, placed), fitted: FITTED }
    say('status', { text: 'Cutting the take after each line' })
    const plan = planCuts(even, lines.map(shot => shot.spoken), placed ?? heard?.words)
    const byCut = heard?.words ? plan.cuts.map(cut => wordsInCut(heard.words, cut)) : []
    const cuts = lines.map((shot, index) => {
      const { from, to } = plan.cuts[index]
      const cut = `${shot.id}-take${number}.mp3`
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', even, '-af', `atrim=${from}:${to},asetpts=N/SR/TB`, '-b:a', '160k', join(videoDir, VOICE_DIR, cut)])
      const words = heard?.words ? { heard: byCut[index].length ? byCut[index].map(item => item.word).join(' ') : null, words: byCut[index] } : {}
      return { shot: shot.id, label: shot.label, line: shot.vo, said: shot.spoken, file: cut, from, to, seconds: round3(audioSeconds(join(videoDir, VOICE_DIR, cut))), ...words }
    })
    const warnings = cuts.flatMap((cut, index) => heard?.words && heardMatch(cut.said, cut.heard ?? '') < 0.5 ? [`Shot ${lines[index].n}'s cut may not hold its own line: it says "${cut.heard ?? 'nothing'}".`] : [])
    // A cut that holds a word of another line fails its check, however well the rest matches.
    const strays = heard?.words ? strayWords(heard.words, lines.map(shot => shot.spoken), plan.cuts) : []
    strays.forEach((items, index) => {
      for (const other of [...new Set(items.map(item => item.line))]) warnings.push(`Shot ${lines[index].n}'s cut runs into shot ${lines[other].n}'s line: it holds "${items.filter(item => item.line === other).map(item => item.word).join(' ')}". Cut it again at the pause before that word.`)
    })
    // So does a cut through a word, one that starts after its line's first word starts, or one that
    // reaches into a line either side.
    const through = placed ? cutsInSpeech(even, byLine(placed, lines.map(shot => shot.spoken)), plan.cuts) : []
    through.forEach((items, index) => {
      for (const item of items) warnings.push(`Shot ${lines[index].n}'s cut ${item}. Listen to it, and make another take if a word is cut off.`)
    })
    if (heard?.error) warnings.push(`No word times: ${heard.error}`)
    record = jobRecord({
      file,
      take: number,
      ...about,
      estimate: round4(about.estimate + (heard?.estimate ?? 0)),
      ...costOf(prediction, heard),
      seconds: round3(audioSeconds(join(takesDir, file))),
      cut: plan.by,
      note: plan.note,
      checked: Boolean(heard?.words) && !warnings.length,
      // What heard the words: whisper-cli or whisper on this Mac, or Seed ASR on Atlas Cloud, and what
      // that cost, and fitted when they were timed from the take's sound. Each line's words are timed
      // from the start of its cut.
      ...(heard ? { words: { by: heard.by, ...(heard.fitted ? { fitted: heard.fitted } : {}), ...(heard.estimate === undefined ? {} : { estimate: heard.estimate }), ...(heard.cost === undefined ? {} : { cost: heard.cost }) } } : {}),
      warnings,
      lines: cuts,
      prediction: prediction.id,
      created: new Date().toISOString(),
      took: Math.round((Date.now() - started) / 100) / 10,
    })
    writeFileSync(recordFile, `${JSON.stringify(record, null, 2)}\n`)
  }
  catch (error) {
    if (cancel.signal.aborted) {
      rmSync(recordFile, { force: true })
      rmSync(join(takesDir, file), { force: true })
      fail('Cancelled. Nothing was saved.')
    }
    // The take that failed stays listed, under its time and with no number: once the voice model read
    // it, it cost what Atlas Cloud reported, else its estimate.
    rmSync(recordFile, { force: true })
    rmSync(join(takesDir, file), { force: true })
    const spent = prediction ? { cost: costOf(prediction, heard).cost ?? round4(about.estimate + (heard?.estimate ?? 0)), prediction: prediction.id } : {}
    keepFailure(takesDir, 'take-', '.mp3', { ...about, ...spent, took: Math.round((Date.now() - started) / 100) / 10 }, error)
    fail(error.message)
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

// What a take cost as Atlas Cloud reported it: the voice and the word times. {} when it reported none.
function costOf(prediction, heard) {
  const spoken = reportedCost(prediction)
  if (spoken === undefined && heard?.cost === undefined) return {}
  return { cost: round4((spoken ?? 0) + (heard?.cost ?? 0)) }
}

// The word times of a take from Seed ASR on Atlas Cloud, for a Mac with no speech-to-text: { by,
// words, estimate, cost }, or { by, error, estimate } when it fails, and the take is then cut at its
// longest pauses.
async function askAtlas(atlas, takeFile) {
  const seconds = audioSeconds(takeFile)
  const estimate = speechCost(seconds)
  say('status', { text: `No speech-to-text on this Mac: ${SPEECH_MODEL.name} on Atlas Cloud times the words, about ${estimate < 0.01 ? 'under a cent' : `$${estimate.toFixed(2)}`}` })
  try {
    const url = await atlas.upload(readFileSync(takeFile), takeFile.split('/').pop(), 'audio/mpeg')
    const prediction = await atlas.run('generateAudio', { model: SPEECH_MODEL.id, audio_url: url, format: 'mp3', show_utterances: true, enable_punc: true }, `${SPEECH_MODEL.name}, the word times`, estimate)
    const words = wordsOfAtlas(prediction, seconds)
    const cost = reportedCost(prediction)
    if (!words?.length) return { by: SPEECH_MODEL.id, error: `${SPEECH_MODEL.name} sent back no words.`, estimate, ...(cost === undefined ? {} : { cost }) }
    return { by: SPEECH_MODEL.id, words, estimate, ...(cost === undefined ? {} : { cost }) }
  }
  catch (error) {
    if (cancel.signal.aborted) throw error
    return { by: SPEECH_MODEL.id, error: error.message, estimate }
  }
}

// The words of the lines placed on the take's sound, [{ word, start, end }], or null, said in a status
// line, when this Mac cannot place them, the aligner fails or it hears too few of them surely.
function placeSaid(take, lines) {
  const missing = alignerMissing()
  let why = missing && `the word aligner ${missing}. Install it once, for free: ${INSTALL}`
  let placed = null
  if (!missing) {
    try {
      [placed] = placeWords(take, [{ words: lines.flatMap(saidWords) }])
      if (!placed) why = 'too few of the lines\' words were heard surely in the take'
    }
    catch (error) { why = error.message }
  }
  if (!placed) say('status', { text: `Word times as heard, up to half a second off: ${why}` })
  return placed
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

function round4(value) {
  return Math.round(value * 10000) / 10000
}
