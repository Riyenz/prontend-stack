import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, renameSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { alike, bare, pausesIn } from './take.mjs'

// Word times from the take's sound. The words the voice was given are known, so they are laid on its
// sound, not taken from what a speech-to-text heard: Meta's MMS forced-aligner model gives the
// letters heard in every 20 ms (align.py), and a forced alignment finds where each letter of the said
// words falls. A word's first letter falls up to 45 ms after its sound starts and its last 60 to
// 230 ms before its sound stops, so each edge is then moved onto the sound: a start back to where the
// sound comes in, after a silence or a dip in the level, else to the sharpest change in its spectrum;
// an end to where the sound stops before the next word. The model does not hear numbers said in
// English, and hears some words too faintly to be sure of them: a run of such words shares the
// stretch between the sure words either side, by their letters, each break moved onto a dip in the
// level, and never reaches into a sure word.
//
// Free and local: the model, 317 MB, is installed once into ~/.cache/storyboard/aligner by
// `node align.mjs --install`, and align.py runs it with uv, which fetches its Python packages, about
// 50 MB, on the first run. A take's words carry fitted: FITTED once placed this way, and one without
// it is refitted on its next build (subtitles.mjs's refitTakes). 3 since its cuts are checked too: a
// take fitted 2 was placed before, and its cuts are checked on its next build.
export const FITTED = 3

const DIR = join(homedir(), '.cache/storyboard/aligner')
const MODEL = {
  file: join(DIR, 'mms-300m-1130-forced-aligner-int8.onnx'),
  url: 'https://huggingface.co/onnx-community/mms-300m-1130-forced-aligner-ONNX/resolve/2100fb247d8e43962eef24491597fbeb8b469531/onnx/model_int8.onnx',
  bytes: 317341664,
  sha256: '2eb5c3d2f6db2ef476aa7a7e1e5800145973e9064eb5292b1b9b8ada1207712a',
}
const SCRIPT = fileURLToPath(new URL('align.py', import.meta.url))
export const INSTALL = `node ${fileURLToPath(import.meta.url)} --install`

// Why this Mac cannot place words, or null when it can. PRONTEND_ALIGNER=none turns it off.
export function alignerMissing() {
  if (process.env.PRONTEND_ALIGNER === 'none') return 'it is turned off'
  if (spawnSync('uv', ['--version'], { stdio: 'ignore' }).error) return 'uv is not on this Mac'
  if (!existsSync(MODEL.file)) return 'its model is not installed'
  return null
}

// The model's tokens: 0 is the blank, 1 to 3 never said.
const TOKENS = { a: 4, i: 5, e: 6, n: 7, o: 8, u: 9, t: 10, s: 11, r: 12, m: 13, k: 14, l: 15, d: 16, g: 17, h: 18, y: 19, b: 20, p: 21, w: 22, c: 23, v: 24, j: 25, z: 26, f: 27, '\'': 28, q: 29, x: 30 }
const VOCAB = 31
const RATE = 16000
const FRAME = 0.02

// ---- A word as it is said, in letters: numbers spelled out, a domain's dots and the signs said as
// words, so "₱349" is "three hundred forty nine pesos" and "leafy.garden" "leafy dot garden".
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const SIGNS = { '₱': 'pesos', '$': 'dollars', '€': 'euros', '£': 'pounds', '%': 'percent', '&': 'and', '+': 'plus', '@': 'at', '#': 'number', '/': 'slash' }
function spelled(number) {
  if (number < 20) return ONES[number]
  if (number < 100) return `${TENS[Math.floor(number / 10)]}${number % 10 ? ` ${ONES[number % 10]}` : ''}`
  for (const [size, name] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand'], [100, 'hundred']]) {
    if (number >= size) return `${spelled(Math.floor(number / size))} ${name}${number % size ? ` ${spelled(number % size)}` : ''}`
  }
}
const digitsSaid = digits => /^0\d|^\d{13,}/.test(digits) ? [...digits].map(digit => ONES[digit]).join(' ') : spelled(Number(digits))
function spokenForm(word) {
  return String(word).toLowerCase().replace(/[’‘]/g, '\'')
    .replace(/(\p{L})\.(?=\p{L})/gu, '$1 dot ')
    .replace(/([₱$€£])([\d.,]+)/g, '$2 $1')
    .replace(/(\d+)\.(\d+)/g, (_, whole, part) => `${whole} point ${[...part].map(digit => ONES[digit]).join(' ')}`)
    .replace(/\d+(?:,\d{3})*/g, number => ` ${digitsSaid(number.replace(/,/g, ''))} `)
    .replace(/[₱$€£%&+@#/]/g, sign => ` ${SIGNS[sign]} `)
    .normalize('NFKD').replace(/[\u0300-\u036F]/g, '').replace(/[^a-z']+/g, ' ').trim()
}
const lettersOf = word => spokenForm(word).replace(/ /g, '')

// ---- The sound of a take, heard once: { seconds, frames, logProbs, silences, dips, change(t) }.
const floatsOf = file => {
  const bytes = readFileSync(file)
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + Math.floor(bytes.length / 4) * 4))
}

// Each 5 ms, the level of the 10 ms from there, in dB.
const HOP = 0.005
function levelOf(samples) {
  const hop = HOP * RATE
  return Float64Array.from({ length: Math.floor(samples.length / hop) }, (_, at) => {
    let sum = 0
    for (let index = at * hop; index < at * hop + 2 * hop && index < samples.length; index++) sum += samples[index] * samples[index]
    return 10 * Math.log10(sum / (2 * hop) + 1e-12)
  })
}

// Dips in the level: a low at least DEPTH dB under the lower of the highest levels within REACH either
// side, from where the level falls halfway to it to where it is back halfway. Dips closer than JOIN
// are one. { start, end, depth } in seconds.
const DEPTH = 8
const REACH = 0.06
const JOIN = 0.03
function dipsOf(level) {
  const reach = Math.round(REACH / HOP)
  const dips = []
  for (let at = 2; at < level.length - 2; at++) {
    if (!(level[at] <= level[at - 1] && level[at] < level[at + 1])) continue
    let left = level[at]
    let right = level[at]
    for (let near = Math.max(0, at - reach); near <= at; near++) left = Math.max(left, level[near])
    for (let near = at; near <= Math.min(level.length - 1, at + reach); near++) right = Math.max(right, level[near])
    const depth = Math.min(left, right) - level[at]
    if (depth < DEPTH) continue
    const half = level[at] + depth / 2
    let from = at
    let to = at
    while (from > 0 && level[from - 1] < half) from--
    while (to < level.length - 1 && level[to + 1] < half) to++
    const dip = { start: from * HOP + HOP, end: (to + 1) * HOP + HOP, depth }
    const last = dips.at(-1)
    if (last && dip.start <= last.end + JOIN) Object.assign(last, { end: Math.max(last.end, dip.end), depth: Math.max(last.depth, dip.depth) })
    else dips.push(dip)
  }
  return dips
}

// How much the sound's spectrum changes at a time, over W either side: 24 mel bands of a 512-point
// FFT every 5 ms, the RMS of the change in each band's mean.
const W = 0.015
function changeOf(samples) {
  const size = 512
  const hop = HOP * RATE
  const count = 24
  const melOf = hz => 2595 * Math.log10(1 + hz / 700)
  const [low, high] = [melOf(80), melOf(7600)]
  const edges = Array.from({ length: count + 2 }, (_, index) => Math.round(700 * (10 ** ((low + index * (high - low) / (count + 1)) / 2595) - 1) / RATE * size))
  const window = Float64Array.from({ length: size }, (_, index) => 0.5 - 0.5 * Math.cos(2 * Math.PI * index / size))
  const frames = Math.max(0, Math.floor((samples.length - size) / hop) + 1)
  const bands = []
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  const each = Math.max(1, Math.round(W / HOP))
  return (time) => {
    const at = Math.round((time - size / 2 / RATE) / HOP)
    if (at - each < 0 || at + each > frames) return 0
    for (let frame = at - each; frame < at + each; frame++) {
      if (bands[frame]) continue
      for (let index = 0; index < size; index++) [re[index], im[index]] = [samples[frame * hop + index] * window[index], 0]
      fft(re, im)
      bands[frame] = Array.from({ length: count }, (_, band) => {
        let sum = 1e-10
        for (let bin = edges[band]; bin <= edges[band + 2]; bin++) sum += re[bin] * re[bin] + im[bin] * im[bin]
        return 10 * Math.log10(sum)
      })
    }
    let total = 0
    for (let band = 0; band < count; band++) {
      let before = 0
      let after = 0
      for (let frame = at - each; frame < at; frame++) before += bands[frame][band]
      for (let frame = at; frame < at + each; frame++) after += bands[frame][band]
      total += ((after - before) / each) ** 2
    }
    return Math.sqrt(total / count)
  }
}

function fft(re, im) {
  const size = re.length
  for (let index = 1, swap = 0; index < size; index++) {
    let bit = size >> 1
    for (; swap & bit; bit >>= 1) swap ^= bit
    swap ^= bit
    if (index < swap) {
      [re[index], re[swap]] = [re[swap], re[index]];
      [im[index], im[swap]] = [im[swap], im[index]]
    }
  }
  for (let length = 2; length <= size; length <<= 1) {
    const angle = -2 * Math.PI / length
    for (let start = 0; start < size; start += length) {
      for (let index = 0; index < length / 2; index++) {
        const [cos, sin] = [Math.cos(angle * index), Math.sin(angle * index)]
        const [a, b] = [start + index, start + index + length / 2]
        const [real, imag] = [re[b] * cos - im[b] * sin, re[b] * sin + im[b] * cos]
        ;[re[b], im[b]] = [re[a] - real, im[a] - imag]
        ;[re[a], im[a]] = [re[a] + real, im[a] + imag]
      }
    }
  }
}

// Silences of 30 ms or more, quieter than take.mjs's pause level, those closer than JOIN as one.
function silencesOf(file, seconds) {
  const out = []
  for (const silence of pausesIn(file, seconds, JOIN)) {
    const last = out.at(-1)
    if (last && silence.start - last.end < JOIN) last.end = silence.end
    else out.push({ ...silence })
  }
  return out.filter(silence => silence.end - silence.start >= JOIN)
}

// The words of a line as the voice was given them, as take.mjs's cuts count them: "Pro: three
// forty-nine a month." gives Pro:, three, forty-nine, a, month.
export const saidWords = line => String(line ?? '').split(/\s+/).filter(word => bare(word))
// The words placed for lines said one after another, [[{ word, start, end }]], each line's own.
export function byLine(words, lines) {
  let at = 0
  return lines.map(line => words.slice(at, at += saidWords(line).length))
}

// ---- The said words laid on the take's sound: for each span of the take, { words, from, to } in
// seconds, each word { word, start, end, sure } in seconds of the take, in order, or null when under
// half the span's words are heard surely, as in silence, where a short word can pass for heard: too
// little to place the rest by. null when this Mac cannot (alignerMissing). Throws when the aligner
// fails.
export function placeWords(file, spans) {
  if (alignerMissing()) return null
  const work = mkdtempSync(join(tmpdir(), 'storyboard-align-'))
  try {
    // The take at the model's 16 kHz, its silences found there too: the hiss above 8 kHz that a
    // breath leaves is gone, as the model hears it.
    const samplesFile = join(work, 'take.f32')
    const wav = join(work, 'take.wav')
    const heardFile = join(work, 'heard.f32')
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', samplesFile])
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', samplesFile, wav])
    const run = spawnSync('uv', ['run', '--quiet', '--no-project', SCRIPT, MODEL.file, samplesFile, heardFile], { encoding: 'utf8' })
    if (run.status !== 0) throw new Error(`the aligner failed: ${(run.stderr || run.error?.message || 'no reason given').trim().split('\n').at(-1)}`)
    const samples = floatsOf(samplesFile)
    const seconds = samples.length / RATE
    const logProbs = floatsOf(heardFile)
    const sound = { seconds, logProbs, frames: Math.floor(logProbs.length / VOCAB), silences: silencesOf(wav, seconds), dips: dipsOf(levelOf(samples)), change: changeOf(samples) }
    return spans.map(span => placeSpan(sound, span))
  }
  finally {
    rmSync(work, { recursive: true, force: true })
  }
}

// Where each letter of the words falls in frames first to last, by the best path through the model's
// log-probabilities that says them in order, a blank allowed between any two: per word, { frames,
// probs }, the frame and log-probability of each of its letters; or null when the frames are too few.
function letterPath(sound, words, first, last) {
  const tokens = []
  const owner = []
  words.forEach((word, index) => {
    for (const letter of lettersOf(word)) {
      tokens.push(TOKENS[letter])
      owner.push(index)
    }
  })
  const count = last - first
  const states = 2 * tokens.length + 1
  if (!tokens.length || count < tokens.length) return null
  const label = state => state % 2 ? tokens[(state - 1) / 2] : 0
  const prob = (frame, state) => sound.logProbs[(first + frame) * VOCAB + label(state)]
  let before = new Float64Array(states).fill(-Infinity)
  const back = new Uint8Array(count * states)
  before[0] = prob(0, 0)
  before[1] = prob(0, 1)
  for (let frame = 1; frame < count; frame++) {
    const now = new Float64Array(states).fill(-Infinity)
    for (let state = Math.max(0, states - 2 * (count - frame)); state < states; state++) {
      let best = before[state]
      let step = 0
      if (state >= 1 && before[state - 1] > best) [best, step] = [before[state - 1], 1]
      if (state >= 2 && state % 2 && label(state) !== label(state - 2) && before[state - 2] > best) [best, step] = [before[state - 2], 2]
      if (best === -Infinity) continue
      now[state] = best + prob(frame, state)
      back[frame * states + state] = step
    }
    before = now
  }
  let state = before[states - 1] >= before[states - 2] ? states - 1 : states - 2
  if (before[state] === -Infinity) return null
  const path = words.map(() => ({ frames: [], probs: [] }))
  for (let frame = count - 1; frame >= 0; frame--) {
    if (state % 2) {
      const own = path[owner[(state - 1) / 2]]
      own.frames.unshift(first + frame)
      own.probs.unshift(prob(frame, state))
    }
    state -= back[frame * states + state]
  }
  return path
}

// A word is sure when its letters were heard at SURE or better on average; a letter under FAINT may be
// noise before the word. A word that starts with a hiss or a breath starts faint, before its first
// letter is heard.
const SURE = -4
const FAINT = -5
const HISSING = /^(f|s|h|v|z|th|sh|c[eiy])/
// A start is looked for up to EARLIEST before the first letter. An end is where the sound stops for at
// least STOP; a word is at least SHORTEST long.
const EARLIEST = 0.1
const STOP = 0.04
const RELEASE = 0.08
const PAUSE = 0.15
const SHORTEST = 0.02
// An unsure run's breaks go on the dip nearest where its letters put them, within NEAR_DIP, or stay
// there at a cost of UNSNAPPED, a deeper dip a little preferred.
const NEAR_DIP = 0.15
const UNSNAPPED = 0.1

function placeSpan(sound, { words, from = 0, to = sound.seconds }) {
  const count = words.length
  const first = Math.max(0, Math.floor(from / FRAME))
  const last = Math.min(sound.frames, Math.ceil(to / FRAME))
  const path = letterPath(sound, words, first, last) ?? words.map(() => ({ frames: [], probs: [] }))
  const { silences, dips } = sound
  const heardAt = index => path[index].frames[0] * FRAME
  const heardTo = index => (path[index].frames.at(-1) + 1) * FRAME
  // Where its last letter heard surely ends: a faint last letter may be the next word's sound.
  const surelyTo = (index) => {
    const at = path[index].probs.findLastIndex(value => value >= FAINT)
    return at < 0 ? heardTo(index) : (path[index].frames[at] + 1) * FRAME
  }
  const sure = path.map(({ frames, probs }) => frames.length > 0 && probs.reduce((sum, value) => sum + value, 0) / probs.length >= SURE)
  if (sure.filter(Boolean).length < count / 2) return null
  const start = new Array(count).fill(null)
  const end = new Array(count).fill(null)
  const latest = (list, test) => list.filter(test).sort((a, b) => a.end - b.end).at(-1)

  // A sure word starts where its sound comes in before its first letter.
  for (let index = 0; index < count; index++) {
    if (!sure[index]) continue
    const heard = heardAt(index)
    const previous = index ? sure.lastIndexOf(true, index - 1) : -1
    const after = previous >= 0 ? surelyTo(previous) : from
    const low = previous === index - 1 && previous >= 0 ? after : Math.max(after, heard - EARLIEST)
    // Faint letters first, over a silence: the word starts after it.
    const strong = path[index].probs.findIndex(value => value >= FAINT)
    const over = strong > 0 ? latest(silences, silence => silence.start >= heard - 0.01 && silence.end <= path[index].frames[strong] * FRAME + 0.01) : null
    // Its first letter inside a silence, unless it starts with a hiss: the word starts after it.
    const inside = HISSING.test(lettersOf(words[index])) ? null : silences.find(silence => silence.start <= heard + 0.01 && silence.end > heard + 0.01)
    // The last silence or dip that ends since the word before: the word starts as it ends.
    const quiet = latest([...silences, ...dips], item => item.end > low && item.end <= heard + 0.01)
    // Else where the spectrum changes most, up to EARLIEST before it.
    start[index] = (over ?? inside ?? quiet)?.end ?? sharpest(sound, Math.max(low + 0.01, heard - EARLIEST), heard)
  }
  // A stop's release is still its word's: sound for under RELEASE after a quiet stretch, then a pause
  // of PAUSE or more before limit, as "shop" before a breath, ends the word at that pause.
  const released = (quiet, limit) => silences.find(item => item.start >= quiet.end && item.start <= quiet.end + RELEASE && item.end - item.start >= PAUSE && item.start < limit) ?? quiet
  // The first silence after a sure word's last letter, before limit.
  const pauseAfter = (index, limit) => {
    const pause = silences.find(item => item.end > heardTo(index) && item.start >= start[index] + SHORTEST && item.start < limit && item.end - item.start >= STOP)
    return pause && released(pause, limit)
  }
  // Where a sure word's sound stops after its last letter, before limit: a silence or a dip.
  const stopsAt = (index, limit) => {
    const quiet = [pauseAfter(index, limit), dips.find(item => item.start >= heardTo(index) - 0.03 && item.start < limit)].filter(Boolean).sort((a, b) => a.start - b.start)[0]
    return quiet ? released(quiet, limit).start : limit
  }
  // A sure word before a sure word, or the last, ends where its sound stops for a silence, else where
  // the next starts.
  for (let index = 0; index < count; index++) {
    if (!sure[index] || (index < count - 1 && !sure[index + 1])) continue
    const next = index === count - 1 ? to : start[index + 1]
    const pause = pauseAfter(index, next)
    end[index] = pause ? Math.max(start[index] + SHORTEST, pause.start) : next
  }
  // A run of unsure words shares the speech between the sure words either side.
  for (let index = 0; index < count;) {
    if (sure[index]) {
      index++
      continue
    }
    let runEnd = index
    while (runEnd + 1 < count && !sure[runEnd + 1]) runEnd++
    placeRun(sound, words, start, end, index, runEnd, { from, to, stopsAt })
    index = runEnd + 1
  }
  // Each word inside its span, in order, and never into the next: where they cross, the next word's
  // start holds.
  for (let index = 0; index < count; index++) {
    start[index] = Math.min(to, Math.max(from, index ? start[index - 1] : from, start[index]))
    end[index] = Math.min(to, Math.max(start[index], end[index]))
    if (index && end[index - 1] > start[index]) end[index - 1] = Math.max(start[index - 1], start[index])
  }
  return words.map((word, index) => ({ word, start: round(start[index]), end: round(end[index]), sure: sure[index] }))
}

// The time from low to just after heard where the spectrum changes most, every 5 ms; heard when
// there is no time between.
function sharpest(sound, low, heard) {
  let best = { time: heard, change: -1 }
  for (let time = low; time <= heard + 0.01; time += HOP) {
    const change = sound.change(time)
    if (change > best.change) best = { time, change }
  }
  return best.time
}

// Words first to last, unsure, between the sure word before, which ends where its sound stops, and
// the sure word after: each starts where its letters would at a steady pace, moved onto a dip or a
// silence near there, by the cheapest choice of dips that keeps them in order.
function placeRun(sound, words, start, end, first, last, { from, to, stopsAt }) {
  const { silences, dips } = sound
  const before = first - 1
  const after = last + 1
  const next = after < words.length ? start[after] : to
  if (before >= 0) end[before] = Math.max(start[before] + SHORTEST, stopsAt(before, next))
  let low = before >= 0 ? end[before] : from
  low = silences.find(item => item.start <= low + 0.01 && item.end > low)?.end ?? low
  low = Math.min(low, next)
  const high = silences.find(item => item.end >= next - 0.01 && item.start < next && item.start > low)?.start ?? next
  const lengths = words.slice(first, last + 1).map(word => lettersOf(word).length + 2)
  const total = lengths.reduce((sum, value) => sum + value, 0)
  let so = 0
  const paced = lengths.map((length) => {
    const time = low + (high - low) * so / total
    so += length
    return time
  })
  const options = [...dips.filter(dip => dip.start > low + STOP && dip.end < high - STOP), ...silences.filter(item => item.start > low + STOP && item.end < high - STOP).map(item => ({ ...item, depth: 30 }))].sort((a, b) => a.end - b.end)
  start[first] = low
  // ways[k]: the cheapest ways to place breaks 1 to k, by the option the last one is on (-1: none).
  let ways = [{ option: -1, time: low, cost: 0, breaks: [] }]
  for (let at = 1; at <= last - first; at++) {
    const choices = [{ option: -1, start: paced[at], end: paced[at], cost: UNSNAPPED }, ...options.map((dip, option) => ({ option, start: dip.start, end: dip.end, cost: Math.abs(dip.end - paced[at]) > NEAR_DIP ? Infinity : Math.abs(dip.end - paced[at]) - 0.002 * Math.min(dip.depth, 30) }))]
    const now = []
    for (const choice of choices.filter(item => Number.isFinite(item.cost))) {
      const way = ways.filter(item => choice.start > item.time + 0.03 && (choice.option < 0 || choice.option > item.option)).sort((a, b) => a.cost - b.cost)[0]
      if (way) now.push({ option: choice.option, time: choice.end, cost: way.cost + choice.cost, breaks: [...way.breaks, choice] })
    }
    ways = now.length ? now : [{ ...ways[0], breaks: [...ways[0].breaks, { option: -1, start: paced[at], end: paced[at] }] }]
  }
  ways.sort((a, b) => a.cost - b.cost)[0].breaks.forEach((choice, at) => {
    end[first + at] = choice.start
    start[first + at + 1] = choice.option >= 0 && HISSING.test(lettersOf(words[first + at + 1])) ? choice.start : choice.end
  })
  end[last] = high
}

const round = value => Math.round(value * 1000) / 1000

// ---- The words heard, timed from the said words placed on the sound: heard [{ word, start, end }],
// said [{ word, start, end }] as placeWords gives them. The two are matched in blocks, a run of up to
// SAID said words to one of up to HEARD heard words, as "na ang" heard "ng", "Clock Tap dot app"
// heard "clocktop.app." or "ClockTap" heard "clock top", by how alike their letters are with numbers
// spelled out, a word more on either side only while it makes them more alike; words between two
// blocks that match nothing are a block of their own. A block's heard words take the time of its said
// words, letter by letter (timeBlock). A heard word with no said word takes no time, where the words
// before it end. The heard words, their times changed only.
const SAID = 4
const HEARD = 3
const SKIP = -0.4
export function timeHeard(heard, said) {
  const saidLetters = said.map(item => lettersOf(item.word))
  const heardLetters = heard.map(item => lettersOf(item.word))
  const score = Array.from({ length: said.length + 1 }, () => new Array(heard.length + 1).fill(-Infinity))
  const move = Array.from({ length: said.length + 1 }, () => new Array(heard.length + 1).fill(null))
  score[0][0] = 0
  for (let i = 0; i <= said.length; i++) {
    for (let j = 0; j <= heard.length; j++) {
      const take = (total, how) => {
        if (total > score[i][j]) [score[i][j], move[i][j]] = [total, how]
      }
      if (i) take(score[i - 1][j] + SKIP, [1, 0])
      if (j) take(score[i][j - 1] + SKIP, [0, 1])
      // A word more on either side only while it makes the two more alike.
      const likes = []
      for (let a = 1; a <= Math.min(SAID, i); a++) {
        likes[a] = []
        for (let b = 1; b <= Math.min(HEARD, j); b++) {
          const like = alike(saidLetters.slice(i - a, i).join(''), heardLetters.slice(j - b, j).join(''))
          likes[a][b] = like
          if ((a > 1 && like <= likes[a - 1][b]) || (b > 1 && like <= likes[a][b - 1])) continue
          take(score[i - a][j - b] + 2 * like - 1 - 0.05 * (a + b - 2), [a, b])
        }
      }
    }
  }
  const blocks = []
  for (let i = said.length, j = heard.length; i || j;) {
    const [a, b] = move[i][j]
    const block = { said: [i - a, i], heard: [j - b, j], matched: a > 0 && b > 0 }
    // Unmatched words next to each other, said or heard, join one block.
    const later = blocks[0]
    if (!block.matched && later && !later.matched) [later.said[0], later.heard[0]] = [block.said[0], block.heard[0]]
    else blocks.unshift(block)
    i -= a
    j -= b
  }
  const timed = heard.map(item => ({ ...item }))
  let edge = said[0]?.start ?? 0
  for (const { said: [saidFrom, saidTo], heard: [heardFrom, heardTo] } of blocks) {
    const own = said.slice(saidFrom, saidTo)
    if (!own.length) {
      for (let at = heardFrom; at < heardTo; at++) Object.assign(timed[at], { start: edge, end: edge })
      continue
    }
    edge = own.at(-1).end
    timeBlock(heardLetters.slice(heardFrom, heardTo), own).forEach((time, at) => Object.assign(timed[heardFrom + at], time))
  }
  return timed
}

// A block's heard words on the time of its said words, by their letters: the two lined up letter to
// letter with the fewest changes, each said letter an even share of its word's time. A heard word
// ends with the last said letter lined up with one of its own, and starts with the said letter after
// the word before it ends, so letters dropped between two heard words go to the later, as "ng" for
// "na ang" starts with "na". A heard word with no letter lined up takes no time.
function timeBlock(heard, own) {
  const letters = own.flatMap((item) => {
    const spelt = lettersOf(item.word)
    const each = (item.end - item.start) / Math.max(1, spelt.length)
    return [...spelt].map((letter, at) => ({ letter, start: item.start + each * at, end: item.start + each * (at + 1) }))
  })
  if (!letters.length) return heard.map(() => ({ start: own[0].start, end: own[0].start }))
  const said = letters.map(item => item.letter)
  const sound = heard.join('')
  const cost = Array.from({ length: said.length + 1 }, (_, i) => Array.from({ length: sound.length + 1 }, (_, j) => i + j))
  for (let i = 1; i <= said.length; i++) {
    for (let j = 1; j <= sound.length; j++) cost[i][j] = Math.min(cost[i - 1][j - 1] + (said[i - 1] === sound[j - 1] ? 0 : 1), cost[i - 1][j] + 1, cost[i][j - 1] + 1)
  }
  // The said letter each heard letter is lined up with, or -1, a letter to letter step preferred.
  const lined = new Array(sound.length).fill(-1)
  for (let i = said.length, j = sound.length; i && j;) {
    if (cost[i][j] === cost[i - 1][j - 1] + (said[i - 1] === sound[j - 1] ? 0 : 1)) lined[--j] = --i
    else if (cost[i][j] === cost[i - 1][j] + 1) i--
    else j--
  }
  let from = 0
  let next = 0
  return heard.map((word) => {
    const own = lined.slice(from, from += word.length).filter(at => at >= 0)
    const last = own.length ? Math.max(...own) : -1
    const start = next < letters.length ? letters[next].start : letters.at(-1).end
    if (last < next) return { start: round(next ? letters[next - 1].end : start), end: round(next ? letters[next - 1].end : start) }
    next = last + 1
    return { start: round(start), end: round(letters[last].end) }
  })
}

// ---- Installing the model once, for `node align.mjs --install`: downloaded, checked against its
// SHA-256, then uv fetches align.py's packages by running it once on a second of silence.
export function installAligner(log = console.error) {
  if (spawnSync('uv', ['--version'], { stdio: 'ignore' }).error) throw new Error('uv is not on this Mac. Install it with: brew install uv')
  mkdirSync(DIR, { recursive: true })
  if (!existsSync(MODEL.file) || sha256(MODEL.file) !== MODEL.sha256) {
    log(`Downloading the MMS forced-aligner model, ${Math.round(MODEL.bytes / 1e6)} MB, into ${DIR}`)
    const part = `${MODEL.file}.part`
    execFileSync('curl', ['-fL', '--retry', '3', '-C', '-', '-o', part, MODEL.url], { stdio: ['ignore', 2, 2] })
    if (sha256(part) !== MODEL.sha256) {
      rmSync(part, { force: true })
      throw new Error('The model downloaded is not the one expected. Run the install again.')
    }
    renameSync(part, MODEL.file)
  }
  log('Fetching the aligner\'s Python packages with uv, about 50 MB, once')
  const work = mkdtempSync(join(tmpdir(), 'storyboard-align-'))
  try {
    const silence = join(work, 'silence.f32')
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `anullsrc=r=${RATE}:cl=mono`, '-t', '1', '-f', 'f32le', silence])
    execFileSync('uv', ['run', '--quiet', '--no-project', SCRIPT, MODEL.file, silence, join(work, 'heard.f32')], { stdio: ['ignore', 2, 2] })
  }
  finally {
    rmSync(work, { recursive: true, force: true })
  }
  log(`The aligner is ready: ${MODEL.file}`)
}

function sha256(file) {
  const hash = createHash('sha256')
  const handle = openSync(file, 'r')
  const chunk = Buffer.alloc(1 << 20)
  try {
    for (let read; (read = readSync(handle, chunk, 0, chunk.length, null)) > 0;) hash.update(chunk.subarray(0, read))
  }
  finally {
    closeSync(handle)
  }
  return hash.digest('hex')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== '--install') {
    console.error(`Usage: ${INSTALL}\nInstalls the word aligner once: its model, ${Math.round(MODEL.bytes / 1e6)} MB, into ${DIR}, and its Python packages with uv.`)
    process.exit(1)
  }
  try { installAligner() }
  catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
