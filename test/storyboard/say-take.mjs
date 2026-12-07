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
// spoken alone with say at its rate (words a minute, rates[i]), trimmed of its silence, then the lines
// in order with pauses[i] milliseconds of silence after line i. "[[slnc N]]" inside a line is a
// breath. Its words come back spread evenly over their line, as Seed ASR on the Atlas mock sends
// them: { wav, words: [{ text, start, end, type }], lines: [{ start, end }] } in seconds.
export function sayLines(file, lines, pauses = [], rates = []) {
  const rate = 24000
  const parts = []
  const spans = []
  let at = 0
  for (const [index, line] of lines.entries()) {
    const aiff = `${file}.${index}.aiff`
    execFileSync('say', ['-v', 'Samantha', '-r', String(rates[index] ?? 175), '-o', aiff, line])
    const trim = 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse'
    const pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', aiff, '-af', trim, '-f', 's16le', '-ac', '1', '-ar', String(rate), '-'], { maxBuffer: 1 << 26 })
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
  const data = Buffer.concat(parts)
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
  const wav = Buffer.concat([header, data])
  writeFileSync(file, wav)
  const words = lines.flatMap((line, index) => {
    const own = line.replace(/\[\[[^\]]*\]\]/g, ' ').split(/\s+/).filter(Boolean)
    const { start, end } = spans[index]
    const each = (end - start) / own.length
    return own.map((text, n) => ({ text, start: Math.round((start + n * each) * 1000) / 1000, end: Math.round((start + (n + 1) * each) * 1000) / 1000, type: 'word' }))
  })
  return { wav, words, lines: spans }
}
