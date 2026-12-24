// A speaker's take as a tone of their own, so a test hears who speaks and when with no speech in it: each
// line a run of sound at hz, WORD seconds a word, PAUSE of silence between two, as loud as volume, 0 to 1.
// Returns what the fake Atlas gives for a voice (test/atlas-fake.mjs's state.voices): { audio, seconds,
// words }, words as its speech-to-text sends them.
import { execFileSync } from 'node:child_process'

export const WORD = 0.25
const PAUSE = 0.7
const RATE = 24000

export function toneTake(lines, hz, volume = 0.4) {
  const samples = []
  const words = []
  const quiet = seconds => { for (let n = 0; n < seconds * RATE; n++) samples.push(0) }
  quiet(0.3)
  for (const [index, line] of lines.entries()) {
    if (index) quiet(PAUSE)
    for (const text of line.split(/\s+/)) {
      const start = samples.length / RATE
      for (let n = 0; n < WORD * RATE; n++) samples.push(Math.round(32000 * volume * Math.sin(2 * Math.PI * hz * samples.length / RATE)))
      words.push({ text, start, end: samples.length / RATE, type: 'word' })
    }
  }
  quiet(0.3)
  const head = Buffer.alloc(44)
  const bytes = samples.length * 2
  head.write('RIFF', 0); head.writeUInt32LE(36 + bytes, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 2, 28)
  head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(bytes, 40)
  // The studio trims a take to 0.06 s of quiet before its first word.
  const trimmed = 0.3 - 0.06
  return { audio: Buffer.concat([head, Buffer.from(Int16Array.from(samples).buffer)]), seconds: samples.length / RATE - trimmed, words: words.map(word => ({ ...word, start: word.start - trimmed, end: word.end - trimmed })) }
}

// What sounds in a file, in order: [{ hz, from, to, loud }], hz the tone heard to the nearest of tones and
// loud its peak in dB, quiet left out.
export function tonesIn(file, tones) {
  const pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-f', 's16le', '-ac', '1', '-ar', '8000', '-'], { maxBuffer: 1 << 26 })
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2)
  const step = 160
  const heard = []
  for (let at = 0; at + step <= samples.length; at += step) {
    const part = samples.subarray(at, at + step)
    const peak = Math.max(...part.map(Math.abs))
    if (peak < 600) continue
    const power = hz => {
      let [a, b] = [0, 0]
      part.forEach((value, n) => { a += value * Math.cos(2 * Math.PI * hz * n / 8000); b += value * Math.sin(2 * Math.PI * hz * n / 8000) })
      return a * a + b * b
    }
    const hz = tones.map(tone => [tone, power(tone)]).sort((a, b) => b[1] - a[1])[0][0]
    const last = heard.at(-1)
    const from = at / 8000
    if (last && last.hz === hz && from - last.to < 0.05) Object.assign(last, { to: from + step / 8000, peak: Math.max(last.peak, peak) })
    else heard.push({ hz, from, to: from + step / 8000, peak })
  }
  return heard.filter(item => item.to - item.from > 0.05).map(({ peak, ...item }) => ({ ...item, loud: 20 * Math.log10(peak / 32768) }))
}
