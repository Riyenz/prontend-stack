// A take of a voice-over spoken on this Mac with say, as the voice model reads one in a go: the lines
// in order with a pause after each, pauses[i] milliseconds after line i, and "[[slnc N]]" inside a
// line for a breath. ffmpeg turns it into the 24 kHz mono WAV Gemini TTS returns, so the take is cut
// from real speech.
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'

export function sayTake(file, lines, pauses = []) {
  const text = lines.map((line, index) => index < lines.length - 1 ? `${line} [[slnc ${pauses[index] ?? 500}]]` : line).join(' ')
  const aiff = `${file}.aiff`
  execFileSync('say', ['-v', 'Samantha', '-o', aiff, `[[slnc 250]] ${text} [[slnc 300]]`])
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', aiff, '-ar', '24000', '-ac', '1', file])
  rmSync(aiff)
  return readFileSync(file)
}

// A take made line by line, so where each word is said is known without a speech-to-text: each line
// spoken alone with say at its rate (words a minute, rates[i]), trimmed of its silence, sound quieter
// than trim dB, then the lines in order with pauses[i] milliseconds of silence after line i.
// "[[slnc N]]" inside a line is a breath. Its words come back spread evenly over their line, as Seed
// ASR on the Atlas mock sends them: { wav, words: [{ text, start, end, type }], lines: [{ start, end }] }
// in seconds.
export function sayLines(file, lines, pauses = [], rates = [], trim = -50) {
  const rate = 24000
  const parts = []
  const spans = []
  let at = 0
  for (const [index, line] of lines.entries()) {
    const aiff = `${file}.${index}.aiff`
    execFileSync('say', ['-v', 'Samantha', '-r', String(rates[index] ?? 175), '-o', aiff, line])
    const pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', aiff, '-af', trimmed(trim), '-f', 's16le', '-ac', '1', '-ar', String(rate), '-'], { maxBuffer: 1 << 26 })
    rmSync(aiff)
    parts.push(pcm)
    spans.push({ start: at, end: at + pcm.length / 2 / rate })
    at += pcm.length / 2 / rate
    if (index < lines.length - 1) {
      const gap = Buffer.alloc(Math.round((pauses[index] ?? 500) / 1000 * rate) * 2)
      parts.push(gap)
      at += gap.length / 2 / rate
    }
  }
  const wav = wavOf(Buffer.concat(parts), rate)
  writeFileSync(file, wav)
  const words = lines.flatMap((line, index) => {
    const own = line.replace(/\[\[[^\]]*\]\]/g, ' ').split(/\s+/).filter(Boolean)
    const { start, end } = spans[index]
    const each = (end - start) / own.length
    return own.map((text, n) => ({ text, start: Math.round((start + n * each) * 1000) / 1000, end: Math.round((start + (n + 1) * each) * 1000) / 1000, type: 'word' }))
  })
  return { wav, words, lines: spans }
}

// A take whose every word's sound is known: each word spoken alone with say, in voices[i] for line i,
// Samantha by default, trimmed of sound quieter than trim dB, then laid end to end, gaps[i %
// gaps.length] seconds of silence after word i of a line, none for running speech, and pauses[i]
// seconds after line i. { wav, words: [{ word, start, end }] } in seconds, each word where its sound
// starts and stops, the words as written. A word with a dot inside, as a domain, is said with it.
// released are the indexes of words, counted over all lines, that end on a stop's closure and release.
export function sayWords(file, lines, { pauses = [], gaps = [0.06, 0.08, 0.1], lead = 0.25, tail = 0.3, trim = -38, voices = [], released = [] } = {}) {
  const rate = 24000
  const parts = [Buffer.alloc(Math.round(lead * rate) * 2)]
  const words = []
  let at = lead
  let n = 0
  for (const [index, line] of lines.entries()) {
    const own = line.split(/\s+/).filter(Boolean)
    for (const [place, word] of own.entries()) {
      const aiff = `${file}.${n++}.aiff`
      execFileSync('say', ['-v', voices[index] ?? 'Samantha', '-r', '190', '-o', aiff, word.replace(/[^\p{L}\p{N}'.-]|\.+$/gu, '')])
      const pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', aiff, '-af', trimmed(trim), '-f', 's16le', '-ac', '1', '-ar', String(rate), '-'], { maxBuffer: 1 << 26 })
      rmSync(aiff)
      const start = at
      // A word in released ends on a stop's closure and release, as its own sound.
      for (const part of released.includes(words.length) ? [pcm, releaseOf(rate)] : [pcm]) {
        parts.push(part)
        at += part.length / 2 / rate
      }
      words.push({ word, start: round(start), end: round(at) })
      const after = place < own.length - 1 ? gaps[words.length % gaps.length] : index < lines.length - 1 ? pauses[index] ?? 0.5 : tail
      parts.push(Buffer.alloc(Math.round(after * rate) * 2))
      at += Math.round(after * rate) / rate
    }
  }
  writeFileSync(file, wavOf(Buffer.concat(parts), rate))
  return { wav: readFileSync(file), words }
}

const round = value => Math.round(value * 1000) / 1000

// A stop's closure and release, as a voice ends "shop." before a breath: CLOSURE of silence, then
// RELEASE of falling noise as loud as speech, the word's own sound to its end.
const CLOSURE = 0.06
const RELEASE = 0.05
function releaseOf(rate) {
  const closure = Math.round(CLOSURE * rate)
  const release = Math.round(RELEASE * rate)
  const out = Buffer.alloc((closure + release) * 2)
  let seed = 7
  for (let at = 0; at < release; at++) {
    seed = (seed * 1103515245 + 12345) % 2147483648
    out.writeInt16LE(Math.round((seed / 2147483648 - 0.5) * 2 * 6000 * (1 - at / release)), (closure + at) * 2)
  }
  return out
}
const trimmed = db => `silenceremove=start_periods=1:start_threshold=${db}dB,areverse,silenceremove=start_periods=1:start_threshold=${db}dB,areverse`

// 16-bit mono PCM as a WAV file.
function wavOf(data, rate) {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}
