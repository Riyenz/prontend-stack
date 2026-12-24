import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { atlasClient, jobRecord, outputsOf, reportedCost } from '../../blockout/scripts/atlas.mjs'
import { alignerMissing, byLine, FITTED, INSTALL, placeWords, saidWords, timeHeard } from './align.mjs'
import { buildRound, readFreshBoard } from './build.mjs'
import { startJob } from './job.mjs'
import { keepFailure, measureLufs, nextNumber, readTakes, takeOf, takeShown, TAKES_DIR, takesFor, VOICE_DIR, writeUse } from './media.mjs'
import { useKey, writeVoiceName } from './speakers.mjs'
import { lineFaults, missingLines } from './take-check.mjs'
import { audioSeconds, cutsInSpeech, evenTake, hearTake, heardMatch, planCuts, strayWords, wordsInCut, wordsOfAtlas } from './take.mjs'
import { findVoiceModel, SPEECH_MODEL, speechCost, takeText, VOICE_MODEL, VOICE_NAMES, voiceCost } from './video-models.mjs'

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
// another. A line the voice left out (take-check.mjs) gets no cut: the take says which in its missing, as a
// line it stopped short in has unsaid, and the voice-over is not done until it is made again. The new take
// is the one the board plays, and the round is built again: each cut's length replaces its line's
// estimate in the timing, the animatic plays the cuts and the timeline shows the words. A take that fails
// keeps its .json, with the error, so the studio lists it and counts what it cost.
// It costs money each run: run it only when the user presses Make in the studio's Sound & voice, or Make all, or asks.
// --use picks an earlier take for the board to play instead, which costs nothing.
//
// A board with more than one speaker (speakers.mjs) has a take a speaker, each all of that person's lines in
// their own voice, made side by side, and the build lays the lines as one scene. --speaker names one of them,
// to make theirs again, to pick their take with --use, or to give them another voice with --voice.

const job = startJob(`Usage: node voice.mjs <video folder> --round <n> [--variant <board>] [--model <id>] [--speaker <id>] [--use <take>] [--voice <name>] [--json]
  Makes one take of every narrator line of the board: the round's only board, or the one --variant names,
  with the voice model --model names, else the one picked for the video in the studio.
  --use <n> plays take n of the board instead, an earlier take. It costs nothing.
  A board with more than one speaker gets a take for each who needs one, or all when none does.
  --speaker <id> makes that one's again; with --use <n> it plays their take n, and with --voice <name> it
  gives them another voice in brief.md. Those two cost nothing.
  e.g. node voice.mjs .storyboard/acme-demo --round 2 --variant A-tour`, { variant: { type: 'string' }, model: { type: 'string' }, use: { type: 'string' }, speaker: { type: 'string' }, voice: { type: 'string' } })
const { options, videoDir, round, say, fail, cancel } = job

const htmlFile = join(videoDir, `${round}.html`)
const board = await readFreshBoard(join(videoDir, round))
if (!board) fail(`No built storyboard round at ${relative(process.cwd(), htmlFile)}. Build it with round.mjs first.`)
const voiceModel = findVoiceModel(options.model ?? board.voice.model ?? VOICE_MODEL.id)
if (!voiceModel) fail(`The storyboard does not know the voice model ${options.model}.`)
const variants = board.boards.map(item => item.variant)
const variant = options.variant ?? (variants.length === 1 ? variants[0] : null)
if (!variants.includes(variant)) fail(options.variant ? `No board ${options.variant} in ${round}. Its boards: ${variants.join(', ')}` : `Name the board with --variant: ${variants.join(', ')}`)
const lines = board.boards.find(item => item.variant === variant).labels.map(label => board.shots[label]).filter(shot => shot.vo && !shot.speech?.leftOut)
if (!lines.length) fail(`${variant} has no line for the voice-over to read.`)
const current = lines.map(shot => ({ id: shot.id, spoken: shot.spoken }))
const takesDir = join(videoDir, TAKES_DIR)

const { speakers } = board.boards.find(item => item.variant === variant)
if (options.speaker !== undefined && !speakers) fail(`${variant} has one voice for every line, so no --speaker.`)

if (options.voice !== undefined) {
  if (options.speaker === undefined) fail('Name whose voice it is with --speaker.')
  await changeVoice()
}
else if (options.use !== undefined) await (options.speaker === undefined ? useTake(options.use) : useSpeakerTake())
else await (speakers ? makeSpeakers() : makeTake())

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

// Every speaker that needs a take, or all of them when none does, or the one --speaker names. They are read
// side by side; one that fails keeps the others'.
async function makeSpeakers() {
  const needs = speakers.filter(item => item.needs)
  const todo = options.speaker === undefined ? (needs.length ? needs : speakers) : [speakerNamed(options.speaker)]
  const atlas = openAtlas()
  if (todo.length > 1) say('status', { text: `Making ${todo.length} voices: ${todo.map(item => item.name).join(', ')}` })
  const made = await Promise.allSettled(todo.map(async (item) => {
    const own = linesOf(item)
    const record = await readTake(atlas, own, { voice: item.voice, direction: item.direction, speaker: { id: item.id, name: item.name } })
    writeUse(videoDir, useKey(variant, item.id), record.file)
    for (const line of notesOf(record)) say('status', { text: `${item.name}: ${line}` })
    say('result', { result: record, speaker: item.id, fault: takeOf(record).fault })
    return record
  }))
  const files = made.flatMap(({ value }) => value ? [value.file, ...value.lines.map(cut => cut.file)] : [])
  if (files.length) await buildRound(join(videoDir, round), { quiet: true })
  if (!options.json) for (const { value } of made) if (value) console.log([`${value.speaker.name}: ${relative(process.cwd(), join(takesDir, value.file))}`, takeOf(value).fault].filter(Boolean).join('\n'))
  const failed = made.flatMap(({ reason }, index) => reason ? [{ name: todo[index].name, reason }] : [])
  if (cancel.signal.aborted) fail(files.length ? 'Cancelled. The voices that were done are kept.' : 'Cancelled. Nothing was saved.')
  if (failed.length) fail(failed.map(({ name, reason }) => `${name}: ${reason.message}`).join('\n'))
  say('done', { files })
}

function speakerNamed(wanted) {
  const found = speakers.find(item => [item.id, item.name.toLowerCase()].includes(String(wanted).toLowerCase()))
  if (!found) fail(`${wanted} says no line of ${variant}. Its speakers: ${speakers.map(item => item.id).join(', ')}`)
  return found
}

// A speaker's lines as readTake reads them, from the built board.
function linesOf(item) {
  return item.lines.map(({ label, k }) => {
    const shot = board.shots[label]
    const line = shot.lines[k]
    return { shot: shot.id, label, n: shot.n, k, line: line.vo, said: line.spoken, cut: number => `${item.id}-take${number}-${shot.id}-${k + 1}.mp3` }
  })
}

// Another voice for a speaker, written to brief.md. A take of theirs in that voice that says the words now
// plays again, for free; else the studio offers to make one.
async function changeVoice() {
  const item = speakerNamed(options.speaker)
  if (!VOICE_NAMES.includes(options.voice)) fail(`${options.voice} is not one of the voices: ${VOICE_NAMES.join(', ')}`)
  const taken = speakers.find(other => other !== item && other.voice === options.voice)
  if (taken) fail(`${options.voice} is ${taken.name}'s voice. Two people in one video never share a voice.`)
  writeVoiceName(videoDir, item, options.voice)
  const before = item.takes.find(take => take.voice === options.voice && !take.stale)
  if (before) writeUse(videoDir, useKey(variant, item.id), before.file)
  await buildRound(join(videoDir, round), { quiet: true })
  if (!options.json) console.log(`${item.name} speaks in ${options.voice}${before ? `, in ${before.name}` : '. Make their voice to hear it'}`)
  say('done', { files: [] })
}

// An earlier take of one speaker, for the scene to play. Their voice is then the one it was made in.
async function useSpeakerTake() {
  const item = speakerNamed(options.speaker)
  const take = item.takes.find(each => [options.use, `${item.id}-take-${options.use}.mp3`].includes(each.file))
  if (!take) fail(`No take ${options.use} of ${item.name}. Their takes: ${item.takes.map(each => each.file).join(', ') || 'none yet'}`)
  const taken = speakers.find(other => other !== item && other.voice === take.voice)
  if (taken) fail(`${take.voice}, the voice of that take, is ${taken.name}'s now. Two people in one video never share a voice.`)
  writeUse(videoDir, useKey(variant, item.id), take.file)
  if (take.voice !== item.voice) writeVoiceName(videoDir, item, take.voice)
  await buildRound(join(videoDir, round), { quiet: true })
  if (!options.json) console.log(`${item.name} plays ${take.name}`)
  say('done', { files: [], use: take.src })
}

async function makeTake() {
  const { name: voice, direction } = board.boards.find(item => item.variant === variant).voice ?? board.voice
  const own = lines.map(shot => ({ shot: shot.id, label: shot.label, n: shot.n, line: shot.vo, said: shot.spoken, cut: number => `${shot.id}-take${number}.mp3` }))
  let record
  try { record = await readTake(openAtlas(), own, { voice, direction }) }
  catch (error) { fail(cancel.signal.aborted ? 'Cancelled. Nothing was saved.' : error.message) }
  const { file } = record
  writeUse(videoDir, variant, file)
  for (const line of notesOf(record)) say('status', { text: line })
  const shown = takeShown(takeOf(record), current)
  say('result', { result: record, shown })
  await buildRound(join(videoDir, round), { quiet: true })
  if (!options.json) {
    console.log(relative(process.cwd(), join(takesDir, file)))
    for (const cut of record.lines) console.log(`  ${relative(process.cwd(), join(videoDir, VOICE_DIR, cut.file))}  ${cut.seconds.toFixed(1)} s`)
    for (const line of notesOf(record)) console.log(line)
  }
  say('done', { files: [file, ...record.lines.map(cut => cut.file)] })
}

// What to say of a take: what it leaves out, which hides nothing else, else how it was cut.
function notesOf(record) {
  const { fault } = takeOf(record)
  return fault ? [fault] : [record.note, ...record.warnings].filter(Boolean)
}

function openAtlas() {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }) }
  catch { fail('voice.mjs trims, evens and cuts the take with ffmpeg, which is not installed: brew install ffmpeg') }
  let atlas
  try { atlas = atlasClient({ lab: videoDir, kind: 'voice', signal: cancel.signal, onStatus: text => say('status', { text }), waitMinutes: 6 }) }
  catch (error) { fail(error.message) }
  job.hideKey(atlas.key)
  mkdirSync(takesDir, { recursive: true })
  mkdirSync(join(videoDir, VOICE_DIR), { recursive: true })
  return atlas
}

// One take: own lines, { shot, label, n, k, line, said, cut }, cut the file name of its cut in take n, read
// in one go in this voice, and cut after each. speaker, { id, name }, is whose they are on a board with more
// than one. Its record, kept beside it. Throws when it fails, with the try kept, or when cancelled.
async function readTake(atlas, asked, { voice, direction, speaker = null }) {
  const workDir = join(videoDir, '.build', 'voice')
  mkdirSync(workDir, { recursive: true })
  const started = Date.now()
  const prefix = speaker ? `${speaker.id}-take-` : 'take-'
  const text = takeText(direction, asked.map(line => line.said))
  const number = reserveTake(prefix)
  const file = `${prefix}${number}.mp3`
  const recordFile = join(takesDir, `${prefix}${number}.json`)
  const about = { round, variant, ...(speaker ? { speaker } : {}), voice, model: voiceModel.id, direction, text, characters: text.length, estimate: voiceCost(text, voiceModel) }
  if (!speaker) say('status', { text: `Reading ${asked.length} ${asked.length === 1 ? 'line' : 'lines'} in one take with ${voice}` })
  const whose = speaker ? `${speaker.name}'s voice` : 'the voice-over'
  let prediction
  let heard
  try {
    prediction = await atlas.run('generateAudio', { model: voiceModel.id, voice, text }, `${voiceModel.name}, ${whose}`, about.estimate)
    const [output] = outputsOf(prediction)
    if (!output) throw new Error(`${voiceModel.name} finished with no audio.`)
    const raw = join(workDir, `take-${prediction.id}.wav`)
    writeFileSync(raw, await atlas.download(output, whose))
    if (cancel.signal.aborted) throw new Error('Cancelled.')
    const even = join(workDir, `take-${prediction.id}-even.wav`)
    evenTake(raw, even)
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', even, '-b:a', '160k', join(takesDir, file)])
    // The words heard, by the speech-to-text on this Mac, else Atlas Cloud's, timed from the lines
    // as said, placed on the take's sound (align.mjs); as heard when this Mac cannot place them.
    say('status', { text: 'Timing each word' })
    heard = hearTake(even) ?? await askAtlas(atlas, join(takesDir, file))
    // Only the lines the take holds are placed and cut, so none gets its neighbour's words.
    const faults = heard?.words ? lineFaults(even, asked.map(line => line.said), heard.words) : []
    const lost = new Set(faults.filter(fault => fault.unsaid === null).map(fault => fault.index))
    const own = asked.map((line, index) => ({ ...line, index, unsaid: faults.find(fault => fault.index === index)?.unsaid })).filter(line => !lost.has(line.index))
    if (!own.length) throw new Error(`${voiceModel.name} sent a take with none of the lines in it. Make another.`)
    const said = own.map(line => line.said)
    const placed = placeSaid(even, said)
    if (heard?.words && placed) heard = { ...heard, words: timeHeard(heard.words, placed), fitted: FITTED }
    say('status', { text: 'Cutting the take after each line' })
    const plan = planCuts(even, said, placed ?? heard?.words)
    const byCut = heard?.words ? plan.cuts.map(cut => wordsInCut(heard.words, cut)) : []
    const cuts = own.map(({ shot, label, k, line, said, unsaid, cut: cutName }, index) => {
      const { from, to } = plan.cuts[index]
      const cut = cutName(number)
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', even, '-af', `atrim=${from}:${to},asetpts=N/SR/TB`, '-b:a', '160k', join(videoDir, VOICE_DIR, cut)])
      const words = heard?.words ? { heard: byCut[index].length ? byCut[index].map(item => item.word).join(' ') : null, words: byCut[index] } : {}
      return { shot, ...(speaker ? { k } : {}), label, line, said, file: cut, from, to, seconds: round3(audioSeconds(join(videoDir, VOICE_DIR, cut))), ...words, ...(unsaid ? { unsaid } : {}) }
    })
    const warnings = cuts.flatMap((cut, index) => heard?.words && heardMatch(cut.said, cut.heard ?? '') < 0.5 ? [`Shot ${own[index].n}'s cut may not hold its own line: it says "${cut.heard ?? 'nothing'}".`] : [])
    // A cut that holds a word of another line fails its check, however well the rest matches.
    const strays = heard?.words ? strayWords(heard.words, said, plan.cuts) : []
    strays.forEach((items, index) => {
      for (const other of [...new Set(items.map(item => item.line))]) warnings.push(`Shot ${own[index].n}'s cut runs into shot ${own[other].n}'s line: it holds "${items.filter(item => item.line === other).map(item => item.word).join(' ')}". Cut it again at the pause before that word.`)
    })
    // So does a cut through a word, one that starts after its line's first word starts, or one that
    // reaches into a line either side.
    const through = placed ? cutsInSpeech(even, byLine(placed, said), plan.cuts) : []
    through.forEach((items, index) => {
      for (const item of items) warnings.push(`Shot ${own[index].n}'s cut ${item}. Listen to it, and make another take if a word is cut off.`)
    })
    if (heard?.error) warnings.push(`No word times: ${heard.error}`)
    if (cancel.signal.aborted) throw new Error('Cancelled.')
    const record = jobRecord({
      file,
      take: number,
      ...about,
      estimate: round4(about.estimate + (heard?.estimate ?? 0)),
      ...costOf(prediction, heard),
      seconds: round3(audioSeconds(join(takesDir, file))),
      // How loud it came out, for the scene to bring every speaker to the same.
      ...(speaker ? { lufs: measureLufs(join(takesDir, file)) } : {}),
      cut: plan.by,
      note: plan.note,
      checked: Boolean(heard?.words) && !warnings.length && !faults.length,
      missing: missingLines(asked, lost),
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
    return record
  }
  catch (error) {
    rmSync(recordFile, { force: true })
    rmSync(join(takesDir, file), { force: true })
    if (cancel.signal.aborted) throw error
    // The take that failed stays listed, under its time and with no number: once the voice model read
    // it, it cost what Atlas Cloud reported, else its estimate.
    const spent = prediction ? { cost: costOf(prediction, heard).cost ?? round4(about.estimate + (heard?.estimate ?? 0)), prediction: prediction.id } : {}
    keepFailure(takesDir, prefix, '.mp3', { ...about, ...spent, took: Math.round((Date.now() - started) / 100) / 10 }, error)
    throw error
  }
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
function reserveTake(prefix) {
  for (;;) {
    const number = nextNumber(takesDir, prefix)
    try {
      writeFileSync(join(takesDir, `${prefix}${number}.json`), '', { flag: 'wx' })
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
