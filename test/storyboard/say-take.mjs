// A take of a voice-over spoken on this Mac with say, as the voice model reads one in a go: the lines
// in order with a pause after each, pauses[i] milliseconds after line i, and "[[slnc N]]" inside a
// line for a breath. ffmpeg turns it into the 24 kHz mono WAV Gemini TTS returns, so the take is cut
// from real speech.
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'

export function sayTake(file, lines, pauses = []) {
  const text = lines.map((line, index) => index < lines.length - 1 ? `${line} [[slnc ${pauses[index] ?? 500}]]` : line).join(' ')
  const aiff = `${file}.aiff`
  execFileSync('say', ['-v', 'Samantha', '-o', aiff, `[[slnc 250]] ${text} [[slnc 300]]`])
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', aiff, '-ar', '24000', '-ac', '1', file])
  rmSync(aiff)
  return readFileSync(file)
}
