import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'

// How voice.mjs cuts one take of a board's whole voice-over into a clip per line. The voice model
// reads every line in one go, so the lines share one tone, pace and level; the breaks between them
// are pauses in that one recording, or none where a line runs into the next. A speech-to-text model
// gives the time of each word, and the words are matched to the lines, so each break goes after its
// line's last word: in the pause there, at its middle, or for a line that runs on with no pause, at
// the quietest 10 ms where the two words meet. Neither the longest pauses nor each line's share of the
// characters say where a break is: a breath inside a line can be longer than the pause between two,
// and a line read fast ends long before its share.

// A pause is quieter than PAUSE_DB for at least PAUSE_SECONDS. Measured on real Gemini takes, whose
// pauses between lines ran 0.4 to 0.6 s and whose breaths inside a line up to 0.45 s. Silences closer
// than JOIN_SECONDS count as one.
const PAUSE_DB = -38
const PAUSE_SECONDS = 0.12
const JOIN_SECONDS = 0.03
// A run-on break is looked for this far either side of where the words meet, in windows of QUIET.
const RUN_ON_REACH = 0.2
const QUIET = 0.01
// A cut starts LEAD before its first word and ends at the middle of the pause after its line, at
// most TAIL after its last word: a short natural tail.
const LEAD = 0.08
const TAIL = 0.15
// Speech-to-text times a word to about this much, so a break may sit this far into the next line's
// first word and the cut still hold its own line only.
const SLACK = 0.06

export function audioSeconds(file) {
  return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim())
}

// Every pause in an audio file, as ffmpeg's silencedetect hears it: { start, end } in seconds.
export function pausesIn(file, seconds, min = PAUSE_SECONDS) {
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', `silencedetect=noise=${PAUSE_DB}dB:d=${min}`, '-f', 'null', '-'], { encoding: 'utf8' })
  const starts = [...stderr.matchAll(/silence_start: (-?[\d.]+)/g)].map(match => Math.max(0, Number(match[1])))
  const ends = [...stderr.matchAll(/silence_end: ([\d.]+)/g)].map(match => Number(match[1]))
  return starts.map((start, index) => ({ start, end: Math.min(seconds, ends[index] ?? seconds) }))
}

const middle = pause => (pause.start + pause.end) / 2
const round = value => Math.round(value * 1000) / 1000

// A word as the matching compares it: lower case, its letters and digits only.
export const bare = word => String(word).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036F]/g, '').replace(/[^\p{L}\p{N}]+/gu, '')
const wordsOf = line => String(line).split(/\s+/).map(bare).filter(Boolean)

// How alike two words are, 0 to 1: the same, or for longer ones the share of letter pairs in common.
export function alike(said, heard) {
  if (said === heard) return 1
  if (said.length < 3 || heard.length < 3) return 0
  return heardMatch(said, heard)
}

// Which heard word each word of the lines is, by a global alignment of the two lists, so a misheard
// or merged word keeps the rest in place: an index into heard, or -1, for every word of the lines.
export function alignWords(said, heard) {
  const SKIP = -0.4
  const score = Array.from({ length: said.length + 1 }, (_, i) => Array.from({ length: heard.length + 1 }, (_, j) => (i + j) * SKIP))
  for (let i = 1; i <= said.length; i++) {
    for (let j = 1; j <= heard.length; j++) {
      score[i][j] = Math.max(score[i - 1][j - 1] + 2 * alike(said[i - 1], heard[j - 1]) - 1, score[i - 1][j] + SKIP, score[i][j - 1] + SKIP)
    }
  }
  const match = new Array(said.length).fill(-1)
  for (let i = said.length, j = heard.length; i > 0 && j > 0;) {
    if (score[i][j] === score[i - 1][j - 1] + 2 * alike(said[i - 1], heard[j - 1]) - 1) {
      match[i - 1] = j - 1
      i--
      j--
    }
    else if (score[i][j] === score[i - 1][j] + SKIP) i--
    else j--
  }
  return match
}

// The breaks between lines from the words heard: [{ start, end, runOn }] in seconds, a pause, or for a
// line that runs on, the one point quiet(from, to) finds. words are [{ word, start, end }]; lines
// the lines as said; pauses the take's silences of PAUSE_SECONDS or more. Each break sits after its
// line's last word and before the next line's first word starts: of the pauses from where that word
// starts to where the next line's starts, the one nearest where the words meet, a longer one
// preferred. A pause just after the next line's first word, as after a short "at" heard early, is
// not one: the cut would end on that word. null when no word of a line was heard.
export function breaksFromWords(words, lines, pauses, quiet) {
  const heard = words.map(item => bare(item.word))
  const said = lines.map(wordsOf)
  const match = alignWords(said.flat(), heard)
  const breaks = []
  let start = 0
  for (let index = 0; index < lines.length - 1; index++) {
    const own = match.slice(start, start + said[index].length).filter(at => at >= 0)
    start += said[index].length
    const nextAt = match.slice(start, start + said[index + 1].length)
    const next = nextAt.filter(at => at >= 0)
    if (!own.length || !next.length) return null
    const last = Math.max(...own)
    // The next line starts at its first word heard, or for words of its start that matched none, at
    // as many words heard before it.
    const first = Math.max(last + 1, Math.min(...next) - nextAt.findIndex(at => at >= 0))
    const latest = words[Math.min(first, words.length - 1)].start + SLACK
    // Words heard between the two lines' own belong to one or the other: the break is where they meet
    // in the best pause.
    const options = []
    for (let at = last; at < Math.max(first, last + 1); at++) {
      const before = words[at]
      const after = words[Math.min(at + 1, words.length - 1)]
      const meet = (before.end + after.start) / 2
      const near = pauses.filter(pause => pause.end > before.start && pause.start < Math.min(after.end, latest) && pause.start >= (breaks.at(-1)?.end ?? 0))
      for (const pause of near) options.push({ pause, cost: Math.abs(middle(pause) - meet) - 2 * (pause.end - pause.start) })
      if (!near.length) options.push({ meet, cost: Infinity })
    }
    const best = options.filter(option => option.pause).sort((a, b) => a.cost - b.cost)[0]
    if (best) breaks.push({ start: best.pause.start, end: best.pause.end, runOn: false })
    else {
      const meet = round(options[0].meet)
      const point = quiet(round(Math.max(meet - RUN_ON_REACH, breaks.at(-1)?.end ?? 0)), round(Math.max(meet, Math.min(meet + RUN_ON_REACH, latest))), meet)
      breaks.push({ start: point, end: point, runOn: true })
    }
  }
  return breaks
}

// The quietest QUIET-long stretch of a take between two times, as its middle: the decoded samples'
// loudness, every 5 ms; of two as quiet, the one nearer meet.
export function quietPoint(file) {
  const rate = 16000
  const pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-f', 's16le', '-ac', '1', '-ar', String(rate), '-'], { maxBuffer: 1 << 28 })
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.length / 2))
  const span = Math.round(QUIET * rate)
  return (from, to, meet) => {
    let best = null
    for (let at = Math.max(0, Math.round(from * rate)); at + span <= Math.min(samples.length, Math.round(to * rate)); at += span / 2) {
      let sum = 0
      for (let index = at; index < at + span; index++) sum += samples[index] * samples[index]
      const time = (at + span / 2) / rate
      if (!best || sum < best.sum || (sum === best.sum && Math.abs(time - meet) < Math.abs(best.time - meet))) best = { sum, time }
    }
    return round(best ? best.time : meet)
  }
}

// Each line's cut from its breaks: { from, to } in seconds of the take. speech is where the first
// word starts and the last ends.
function cutsAt(breaks, speech, seconds) {
  return Array.from({ length: breaks.length + 1 }, (_, index) => {
    const before = breaks[index - 1]
    const after = breaks[index]
    const first = before ? before.end : speech.start
    const last = after ? after.start : speech.end
    const from = Math.max(before ? middle(before) : 0, first - LEAD)
    const to = Math.min(after ? middle(after) : seconds, last + TAIL)
    return { from: round(from), to: round(to) }
  })
}

// Silences closer than JOIN_SECONDS as one, the long ones only.
function joined(pauses) {
  const out = []
  for (const pause of pauses) {
    const last = out.at(-1)
    if (last && pause.start - last.end < JOIN_SECONDS) last.end = pause.end
    else out.push({ ...pause })
  }
  return out.filter(pause => pause.end - pause.start >= PAUSE_SECONDS)
}

// How to cut a take of lines, as the voice says them, words the time of each word heard in it:
// { cuts, by, note }. by is 'words'; note names the lines that run on into the next with no pause,
// cut at their quietest point, to listen to. With no words the take is cut at its longest pauses, in
// order, by 'pauses', and the note says so; with too few pauses for that it cannot be cut, and planCuts
// throws.
export function planCuts(file, lines, words) {
  const seconds = audioSeconds(file)
  const all = joined(pausesIn(file, seconds, JOIN_SECONDS))
  const lead = all.find(pause => pause.start <= 0.01)
  const tail = all.find(pause => pause.end >= seconds - 0.01 && pause !== lead)
  const speech = { start: lead ? lead.end : 0, end: tail ? tail.start : seconds }
  const inner = all.filter(pause => pause !== lead && pause !== tail)
  if (lines.length < 2) return { cuts: cutsAt([], speech, seconds), by: words?.length ? 'words' : 'pauses', note: null }
  const breaks = words?.length ? breaksFromWords(words, lines, inner, quietPoint(file)) : null
  if (breaks) {
    const runOn = breaks.map((item, index) => item.runOn ? index : -1).filter(index => index >= 0)
    const numbers = runOn.map(index => index + 1)
    const note = runOn.length === 1
      ? `Line ${numbers[0]} runs into line ${numbers[0] + 1} with no pause, so it is cut at the quietest point between the two words. Listen to that cut.`
      : runOn.length ? `Lines ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)} run into the next with no pause, so they are cut at the quietest point between the words. Listen to those cuts.` : null
    return { cuts: cutsAt(breaks, speech, seconds), by: 'words', note }
  }
  if (inner.length < lines.length - 1) throw new Error(`The take could not be cut: ${words ? 'the words heard did not match the lines' : 'no word times came back'}, and it has ${inner.length} ${inner.length === 1 ? 'pause' : 'pauses'} for ${lines.length - 1} breaks. Make another take.`)
  const longest = [...inner].sort((a, b) => (b.end - b.start) - (a.end - a.start)).slice(0, lines.length - 1).sort((a, b) => a.start - b.start)
  return { cuts: cutsAt(longest, speech, seconds), by: 'pauses', note: `Cut at the take's ${lines.length - 1} longest pauses, since ${words ? 'the words heard did not match the lines' : 'no word times came back'}. Listen to each line.` }
}

// A read trimmed of its silence at both ends and evened to -16 LUFS once, over the whole of it, so the lines
// cut from it match.
export function evenTake(raw, even) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw,
    '-af', 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.25,areverse,loudnorm=I=-16:TP=-1.5:LRA=11',
    '-ar', '48000', '-ac', '1', even])
}

// The whole take as a speech-to-text model on this Mac hears it: { by, words }, words [{ word, start,
// end }] in seconds of the take, as it times them, a tenth of a second off or worse (align.mjs times
// them from the sound); null when this Mac has none, or it heard nothing. wordsOnly keeps whisper-cli
// from writing "(speaking in foreign language)" in place of the words, as it does for Taglish.
export function hearTake(file, { wordsOnly = false } = {}) {
  const speech = localSpeech()
  if (!speech) return null
  const work = mkdtempSync(join(tmpdir(), 'voice-words-'))
  try {
    const wav = join(work, 'take.wav')
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-ar', '16000', '-ac', '1', wav])
    const words = speech.words(wav, join(work, 'take'), wordsOnly)
    return words?.length ? { by: speech.by, words } : null
  }
  finally {
    rmSync(work, { recursive: true, force: true })
  }
}

// The speech-to-text on this Mac: whisper.cpp's whisper-cli with a ggml model, from WHISPER_MODEL or
// a usual place, else OpenAI's whisper. WHISPER_CLI names the whisper-cli to run, or "none" for none.
// { by, words(wav, out, wordsOnly) } or null.
const GGML_MODELS = [join(homedir(), 'models', 'ggml-small.bin'), join(homedir(), 'models', 'ggml-base.bin'), join(homedir(), '.cache', 'hyperframes', 'whisper', 'models', 'ggml-small.bin')]
export function localSpeech() {
  const named = process.env.WHISPER_CLI
  if (named === 'none') return null
  const cpp = named || 'whisper-cli'
  const model = process.env.WHISPER_MODEL || GGML_MODELS.find(file => existsSync(file))
  if (model && existsSync(model) && !spawnSync(cpp, ['--help'], { stdio: 'ignore' }).error) {
    return {
      by: 'whisper-cli',
      words(wav, out, wordsOnly) {
        const run = spawnSync(cpp, ['-m', model, '-f', wav, '-l', 'auto', '-ml', '1', '-sow', ...(wordsOnly ? ['-sns'] : []), '-oj', '-np', '-of', out], { encoding: 'utf8' })
        return run.status === 0 && existsSync(`${out}.json`) ? wordsOfWhisperCpp(JSON.parse(readFileSync(`${out}.json`, 'utf8'))) : null
      },
    }
  }
  if (!named && !spawnSync('whisper', ['--help'], { stdio: 'ignore' }).error) {
    return {
      by: 'whisper',
      words(wav, out) {
        const run = spawnSync('whisper', [wav, '--model', 'small', '--word_timestamps', 'True', '--output_format', 'json', '--output_dir', dirname(out)], { encoding: 'utf8' })
        const json = join(dirname(out), `${basename(wav, '.wav')}.json`)
        return run.status === 0 && existsSync(json) ? wordsOfWhisper(JSON.parse(readFileSync(json, 'utf8'))) : null
      },
    }
  }
  return null
}

const roundTime = value => Math.round(value * 100) / 100
const hasLetters = text => /[\p{L}\p{N}]/u.test(text)

// Words in order, each { word, start, end }; a token of punctuation alone joins the word before it.
function wordList(tokens) {
  const words = []
  for (const { text, start, end } of tokens) {
    const word = String(text ?? '').trim()
    if (!word || /^[[(].*[\])]$/.test(word) || !Number.isFinite(start) || !Number.isFinite(end)) continue
    if (!hasLetters(word)) {
      if (words.length) words[words.length - 1].word += word
      continue
    }
    words.push({ word, start: roundTime(start), end: roundTime(Math.max(start, end)) })
  }
  return words
}

// whisper-cli's JSON with -ml 1 -sow: a segment a word, its offsets in milliseconds.
export function wordsOfWhisperCpp(json) {
  return wordList((json?.transcription ?? []).map(item => ({ text: item.text, start: item.offsets?.from / 1000, end: item.offsets?.to / 1000 })))
}

// OpenAI whisper's JSON with --word_timestamps: segments, each with its words in seconds.
export function wordsOfWhisper(json) {
  return wordList((json?.segments ?? []).flatMap(segment => segment.words ?? []).map(item => ({ text: item.word, start: item.start, end: item.end })))
}

// Atlas Cloud's speech-to-text (Seed ASR) result: stt_result.words, each { text, start, end }, on the
// prediction or in its first output. Times come in seconds; a list whose times run past the take by
// tenfold is in milliseconds.
export function wordsOfAtlas(prediction, seconds) {
  const found = [prediction?.stt_result, prediction?.output?.stt_result, ...(prediction?.outputs ?? []).map(output => {
    if (output && typeof output === 'object') return output.stt_result ?? output
    try { return JSON.parse(output)?.stt_result ?? JSON.parse(output) }
    catch { return null }
  })].find(result => Array.isArray(result?.words))
  if (!found) return null
  const tokens = found.words.filter(item => (item.type ?? 'word') === 'word')
  const scale = tokens.some(item => Number(item.end) > seconds * 10) ? 1000 : 1
  return wordList(tokens.map(item => ({ text: item.text ?? item.word, start: Number(item.start) / scale, end: Number(item.end) / scale })))
}

// The words heard inside each cut that another line says, [[{ line, word }]] in the order of cuts,
// line the other line's index: a cut holds a word that starts in it, more than SLACK before its end.
// Speech-to-text times where a word starts well, and stretches where it ends to the next word. A
// cut that holds one ends on the next line's first word, or starts before the last line's last: its
// check fails.
export function strayWords(words, lines, cuts) {
  const said = lines.map(wordsOf)
  const match = alignWords(said.flat(), words.map(item => bare(item.word)))
  const lineOf = new Map()
  let at = 0
  said.forEach((line, index) => line.forEach(() => {
    if (match[at] >= 0) lineOf.set(match[at], index)
    at++
  }))
  return cuts.map(({ from, to }, index) => words.flatMap((item, heardAt) => {
    const line = lineOf.get(heardAt)
    return line !== undefined && line !== index && item.start >= from && item.start < to - SLACK ? [{ line, word: item.word }] : []
  }))
}

// Where each cut of a take goes through speech, as words for each cut, as 'ends inside "forty-nine"'.
// A cut holds the whole of its line and nothing of the lines either side: it starts after the line
// before's last word ends and by its own first word's start, and ends after its last word's end and by
// the next line's first word's start, NEAR either way, and neither edge falls inside a word, NEAR in
// from its edges, outside a pause. lineWords are each line's words placed on the take's sound
// (align.mjs's placeWords).
const NEAR = 0.05
export function cutsInSpeech(file, lineWords, cuts) {
  const pauses = pausesIn(file, audioSeconds(file))
  const words = lineWords.flat()
  const inside = (time, edge) => {
    const word = !pauses.some(pause => pause.start <= time && time <= pause.end) && words.find(item => item.start + NEAR < time && time < item.end - NEAR)
    return word && `${edge} inside "${word.word}"`
  }
  return cuts.map(({ from, to }, index) => {
    const own = lineWords[index]
    if (!own?.length) return []
    const [first, last] = [own[0], own.at(-1)]
    const [before, after] = [lineWords[index - 1]?.at(-1), lineWords[index + 1]?.[0]]
    const starts = from > first.start + NEAR ? `starts after its first word, "${first.word}", starts`
      : inside(from, 'starts') || (before && from < before.end - NEAR && `starts before the line before's last word, "${before.word}", ends`)
    const ends = to < last.end - NEAR ? `ends before its last word, "${last.word}", ends`
      : inside(to, 'ends') || (after && to > after.start + NEAR && `ends after the next line's first word, "${after.word}", starts`)
    return [starts, ends].filter(Boolean)
  })
}

// Where a cut of a take starts in it, in seconds: the cut's sound laid along the take's from up to a
// second after where the cut's record says it starts, at the offset where the two match best, first by
// their loudness a millisecond at a time, then sample by sample. A cut made by hand was trimmed of its
// silence after it was cut, so its sound starts some tenths of a second after its record says. null
// when the best match is under MATCHED, 1 being the cut's loudness exactly as in the take: cuts of
// their own take matched 0.94 or more, cuts from other takes 0.72 or less.
const MATCHED = 0.85
export function cutStart(takeFile, cutFile, hint) {
  const rate = 8000
  const take = samplesOf(takeFile, rate)
  const cut = samplesOf(cutFile, rate)
  const step = rate / 1000
  const loudness = samples => Float32Array.from({ length: Math.floor(samples.length / step) }, (_, at) => {
    let sum = 0
    for (let index = at * step; index < (at + 1) * step; index++) sum += Math.abs(samples[index])
    return sum / step
  })
  const [heard, own] = [loudness(take), loudness(cut)]
  const ownPower = own.reduce((sum, value) => sum + value * value, 0)
  const match = (lag) => {
    let sum = 0
    let power = 0
    for (let index = 0; index < own.length && lag + index < heard.length; index++) {
      sum += own[index] * heard[lag + index]
      power += heard[lag + index] * heard[lag + index]
    }
    return power ? sum / Math.sqrt(power * ownPower) : 0
  }
  let best = null
  for (let lag = Math.max(0, Math.round((hint.from - 0.1) * 1000)); lag <= Math.round((hint.from + 1) * 1000) && lag < heard.length; lag++) {
    const score = match(lag)
    if (!best || score > best.score) best = { lag, score }
  }
  if (!best || best.score < MATCHED) return null
  let fine = null
  for (let lag = best.lag * step - 2 * step; lag <= best.lag * step + 2 * step; lag++) {
    let sum = 0
    for (let index = 0; index < cut.length && lag + index < take.length; index++) if (lag + index >= 0) sum += cut[index] * take[lag + index]
    if (!fine || sum > fine.sum) fine = { lag, sum }
  }
  return round(Math.max(0, fine.lag) / rate)
}

function samplesOf(file, rate) {
  const pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(rate), '-'], { maxBuffer: 1 << 28 })
  return new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + Math.floor(pcm.length / 4) * 4))
}

// The words of a whole take that one cut of it, { from, to }, holds, timed from the cut's start. A
// word is in the cut that holds its middle: a cut through a word gives it to the side with more of
// it, and no word is in two cuts.
export function wordsInCut(words, { from, to }) {
  return words.filter(item => (item.start + item.end) / 2 >= from && (item.start + item.end) / 2 < to).map(item => ({ word: item.word, start: roundTime(Math.max(0, item.start - from)), end: roundTime(Math.max(0, item.end - from)) }))
}

// The letter pairs of a text, its words run together: "On a clock" gives on, na, ac, cl, lo, oc, ck.
function pairsOf(text) {
  const letters = String(text).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036F]/g, '').replace(/[^\p{L}\p{N}]+/gu, '')
  return Array.from({ length: Math.max(0, letters.length - 1) }, (_, index) => letters.slice(index, index + 2))
}

// How well what was heard matches a line, 0 to 1: the share of letter pairs they have in common. A
// misheard word keeps most of its letters ("Ana clocks in" heard as "On o'clock's end" is 0.68), while
// another line, or two lines in one cut, shares few.
export function heardMatch(line, heard) {
  const said = pairsOf(line)
  const left = pairsOf(heard)
  const total = said.length + left.length
  let common = 0
  for (const pair of said) {
    const at = left.indexOf(pair)
    if (at >= 0) {
      common++
      left.splice(at, 1)
    }
  }
  return total ? 2 * common / total : 0
}
