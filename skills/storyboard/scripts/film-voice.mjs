import { execFileSync } from 'node:child_process'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import { alignerMissing, byLine, placeWords, saidWords } from './align.mjs'
import { heardMatch, hearTake } from './take.mjs'

// The voice in a finished film, read back from the film's own sound, music and all, on this Mac for free.
//
// Two ears. The first lays the take on the film: a tenth of a second of the take, where its line should
// be, is compared with the film's sound there, wave for wave. In five finished films every spoken tenth
// matched at 0.67 or more, 0.99 for most, with the music under it; another take matched under 0.2 for
// most. So a line that is cut, dropped or somewhere else shows, in any language. The second is the
// speech-to-text on this Mac, which hears the film's words, for a line the take itself leaves out or
// says in another order.

const RATE = 8000
const WINDOW = 0.1
const STEP = 0.05
const MATCHED = 0.5
// Quieter than this share of the take's loudest tenth is a pause, not speech to compare.
const SPOKEN = 0.1
// The film's sound may sit this far off the take's, as an encoder pads its start.
const DRIFT = 0.05
// Two windows in a row that do not match are a cut, as a single one may be a loud beat of the music.
const CUT_WINDOWS = 2
const DROP_WINDOWS = 4
const OVERLAP = 0.1
const FOUND_ELSEWHERE = 0.7
// How alike a line and the words heard must be to say it is there, and to trust where it is.
const HEARD = 0.35
const SURELY_HEARD = 0.6

// Runs the check on its own thread, as its ears are programs it waits for, while the rest looks at the
// picture. lines: [{ label, n, vo, said, file, takeAt, at, seconds, words }], file the take on disk, takeAt
// where the line's cut starts in it, at where the film lays that, both in seconds, words the line's
// words timed from its cut's start. Returns { found: [{ id, label, at, text, end }], by }, by what it could use.
export function checkVoice(input, signal) {
  return onThread({ filmVoice: input }, signal)
}

// Where the film's own sound says each line's words: per line, [{ word, start, end, sure }] in seconds of
// the film, sure false where the aligner only shared the time out; null when this Mac cannot place them.
export function filmWords(input, signal) {
  return onThread({ filmWords: input }, signal)
}

function placedLines({ film, lines }) {
  const said = lines.map(line => line.said)
  const [placed] = placeWords(film, [{ words: said.flatMap(saidWords) }]) ?? []
  return placed ? byLine(placed, said) : null
}

function onThread(work, signal) {
  return new Promise((done, fail) => {
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: work })
    const stop = () => worker.terminate()
    signal?.addEventListener('abort', stop, { once: true })
    worker.once('message', done)
    worker.once('error', fail)
    worker.once('exit', () => {
      signal?.removeEventListener('abort', stop)
      fail(new Error('the voice check stopped'))
    })
  })
}

export function readVoice({ film, lines, total }) {
  const found = []
  const laid = layLines(film, lines, total, found)
  const heard = hearTake(film)
  if (heard) listenForLines(lines, heard.words, laid, found)
  return { found, by: { take: true, aligner: !alignerMissing(), speech: Boolean(heard) } }
}

function samplesOf(file) {
  const pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-af', 'highpass=f=250,lowpass=f=3400', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 })
  return new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + Math.floor(pcm.length / 4) * 4))
}

const loudness = (samples, from, count) => {
  let sum = 0
  for (let at = from; at < from + count; at++) sum += samples[at] * samples[at]
  return Math.sqrt(sum / count)
}

// How alike count samples of the take from one place and of the film from another are, 1 the same sound
// at any level.
function match(take, from, film, to, count) {
  if (to < 0 || to + count > film.length || from < 0 || from + count > take.length) return 0
  let both = 0
  let own = 0
  let other = 0
  for (let at = 0; at < count; at++) {
    const [a, b] = [take[from + at], film[to + at]]
    both += a * b
    own += a * a
    other += b * b
  }
  return own && other ? both / Math.sqrt(own * other) : 0
}

function bestNear(take, from, film, to, count, reach) {
  let best = { score: -1, lag: 0 }
  for (let lag = -reach; lag <= reach; lag++) {
    const score = match(take, from, film, to + lag, count)
    if (score > best.score) best = { score, lag }
  }
  return best
}

// Where each line's words start and end in its take: placed on its sound when this Mac can (align.mjs),
// which a cut that chops the line does not change, else as the cut's own words say.
function spansOf(lines) {
  const spans = new Map(lines.map(line => [line, { from: line.takeAt + (line.words[0]?.start ?? 0), to: line.takeAt + (line.words.at(-1)?.end ?? line.seconds) }]))
  for (const file of new Set(lines.map(line => line.file))) {
    const own = lines.filter(line => line.file === file).sort((a, b) => a.takeAt - b.takeAt)
    let placed = null
    try { [placed] = placeWords(file, [{ words: own.flatMap(line => saidWords(line.said)) }]) ?? [] }
    catch {}
    if (placed) byLine(placed, own.map(line => line.said)).forEach((words, index) => words.length && spans.set(own[index], { from: words[0].start, to: words.at(-1).end }))
  }
  return spans
}

function layLines(film, lines, total, found) {
  const sound = samplesOf(film)
  const takes = new Map([...new Set(lines.map(line => line.file))].map(file => [file, samplesOf(file)]))
  const peaks = new Map([...takes].map(([file, take]) => {
    let peak = 0
    const count = WINDOW * RATE
    for (let at = 0; at + count <= take.length; at += count) peak = Math.max(peak, loudness(take, at, count))
    return [file, peak]
  }))
  const spans = spansOf(lines)
  const count = Math.round(WINDOW * RATE)
  const laid = lines.map((line) => {
    const take = takes.get(line.file)
    const { from, to } = spans.get(line)
    const windows = []
    for (let time = from; time + WINDOW <= to + STEP; time += STEP) {
      const at = Math.round(time * RATE)
      if (at + count <= take.length && loudness(take, at, count) >= peaks.get(line.file) * SPOKEN) windows.push({ time, at })
    }
    return { line, take, windows, start: line.at + from - line.takeAt, end: line.at + to - line.takeAt }
  })
  // The film's sound against the take's: the one lag most of the first loud windows agree on.
  const lags = laid.flatMap(({ line, take, windows }) => windows.slice(0, 4).map(({ time, at }) => bestNear(take, at, sound, Math.round((line.at + time - line.takeAt) * RATE), count, DRIFT * RATE))).filter(item => item.score > 0.8).map(item => item.lag).sort((a, b) => a - b)
  const lag = lags.length ? lags[Math.floor(lags.length / 2)] : 0
  for (const item of laid) {
    const { line, take, windows } = item
    for (const window of windows) window.heard = bestNear(take, window.at, sound, Math.round((line.at + window.time - line.takeAt) * RATE) + lag, count, 8).score >= MATCHED
    item.heard = windows.filter(window => window.heard).length / Math.max(1, windows.length)
    if (item.heard >= 0.5 || !windows.length) continue
    const elsewhere = findLine(take, windows, sound)
    if (elsewhere === null) item.missing = true
    else {
      const shift = elsewhere / RATE - (line.at + windows[0].time - line.takeAt)
      item.start += shift
      item.end += shift
      item.moved = true
    }
  }
  report(laid, total, found)
  return laid
}

// The line somewhere else in the film: where its loudest 0.4 s sounds, as the sample its first spoken
// window would then start at, or null.
function findLine(take, windows, sound) {
  const count = Math.round(0.4 * RATE)
  const loudest = windows.filter(({ at }) => at + count <= take.length).sort((a, b) => loudness(take, b.at, count) - loudness(take, a.at, count))[0]
  if (!loudest) return null
  let best = { score: 0, at: 0 }
  for (let at = 0; at + count <= sound.length; at++) {
    const score = match(take, loudest.at, sound, at, count)
    if (score > best.score) best = { score, at }
  }
  return best.score >= FOUND_ELSEWHERE ? best.at - (loudest.at - windows[0].at) : null
}

function report(laid, total, found) {
  const played = laid.filter(item => !item.missing && item.windows.length).sort((a, b) => a.start - b.start)
  const over = new Set()
  played.slice(1).forEach((item, index) => {
    const before = played[index]
    // A cut that ends before its words do stops there, so it does not run into the next line.
    const stops = Math.min(before.end, before.line.at + before.line.seconds)
    if (stops - item.start <= OVERLAP) return
    over.add(before).add(item)
    found.push({ id: 'film-voice-over', label: item.line.label, at: item.start, text: `The voice says two lines at once: “${short(before.line.vo)}” runs on over “${short(item.line.vo)}”.` })
  })
  for (const item of laid) {
    const { line, windows } = item
    if (item.missing) {
      found.push({ id: 'film-voice-missing', label: line.label, at: line.at, text: `The line “${short(line.vo)}” is not heard.` })
      continue
    }
    if (item.moved || over.has(item)) continue
    const timeOf = window => line.at + window.time - line.takeAt
    const first = windows.findIndex(window => window.heard)
    const last = windows.findLastIndex(window => window.heard)
    if (first >= CUT_WINDOWS) found.push({ id: 'film-voice-cut', label: line.label, at: Math.max(0, timeOf(windows[first])), text: `The voice is cut off at the start of “${short(line.vo)}”.` })
    if (windows.length - 1 - last >= CUT_WINDOWS || item.end > total + STEP) found.push({ id: 'film-voice-cut', label: line.label, at: Math.min(total, timeOf(windows[last]) + WINDOW), end: true, text: `The voice is cut off before the end of “${short(line.vo)}”.` })
    let gone = 0
    for (const window of windows.slice(first, last + 1)) {
      gone = window.heard ? 0 : gone + 1
      if (gone !== DROP_WINDOWS) continue
      found.push({ id: 'film-voice-cut', label: line.label, at: timeOf(window) - (DROP_WINDOWS - 1) * STEP, text: `The voice drops out inside “${short(line.vo)}”.` })
      break
    }
  }
}

// The lines as the film's own words say them: a line the take leaves out, and one it says after the line
// that should follow it. A speech-to-text mishears names and mixed languages, so a line counts as there
// when a third of its letter pairs are, and its place counts only when most of them are.
function listenForLines(lines, words, laid, found) {
  const places = lines.map((line) => {
    const size = Math.max(line.vo.split(/\s+/).length, line.said.split(/\s+/).length)
    let best = { score: 0, from: 0 }
    for (let from = 0; from < words.length; from++) {
      for (let to = from + Math.max(1, Math.floor(size / 2)); to <= Math.min(words.length, from + size + 3); to++) {
        const heard = words.slice(from, to).map(item => item.word).join(' ')
        const score = Math.max(heardMatch(line.vo, heard), heardMatch(line.said, heard))
        if (score > best.score) best = { score, from }
      }
    }
    return best
  })
  lines.forEach((line, index) => {
    if (laid[index].missing) return
    const { score, from } = places[index]
    if (score < HEARD) return found.push({ id: 'film-voice-missing', label: line.label, at: line.at, take: true, text: `The line “${short(line.vo)}” is not heard.` })
    const before = places[index - 1]
    if (before && score >= SURELY_HEARD && before.score >= SURELY_HEARD && from < before.from) found.push({ id: 'film-voice-order', label: line.label, at: laid[index].start, take: !laid[index].moved && !laid[index - 1].moved, text: `“${short(line.vo)}” is said before “${short(lines[index - 1].vo)}”.` })
  })
}

// A line's first words, enough to know it by.
function short(line) {
  const words = String(line).replace(/^[“"]|[”"]$/g, '').split(/\s+/)
  return words.length > 7 ? `${words.slice(0, 6).join(' ')}…` : words.join(' ')
}

if (!isMainThread && workerData?.filmVoice) parentPort.postMessage(readVoice(workerData.filmVoice))
if (!isMainThread && workerData?.filmWords) parentPort.postMessage(placedLines(workerData.filmWords))
