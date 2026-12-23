// Stands in for the draft voice's model, run by draft.mjs as `node draft-voice-fake.mjs <jobs.json>`:
// each text's lines as tones, 0.2 s a word, with 0.6 s of silence between two lines. It logs each run
// to DRAFT_LOG, { texts, from, to }, and waits while the file DRAFT_HOLD exists, as a read takes time.
// With DRAFT_FAILS there it fails.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

const RATE = 24000
const jobs = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const from = Date.now()
while (existsSync(process.env.DRAFT_HOLD ?? '')) await new Promise(done => setTimeout(done, 50))
if (existsSync(process.env.DRAFT_FAILS ?? '')) {
  console.error('The fake failed.')
  process.exit(1)
}
for (const { text, out } of jobs) {
  const samples = []
  const quiet = seconds => { for (let n = 0; n < seconds * RATE; n++) samples.push(0) }
  quiet(0.2)
  for (const [index, line] of text.split(/(?<=[.!?…]) /).entries()) {
    if (index) quiet(0.6)
    const long = 0.2 * line.split(/\s+/).length * RATE
    for (let n = 0; n < long; n++) samples.push(Math.round(8000 * Math.sin(2 * Math.PI * (220 + 40 * index) * n / RATE)))
  }
  quiet(0.3)
  const head = Buffer.alloc(44)
  const bytes = samples.length * 2
  head.write('RIFF', 0); head.writeUInt32LE(36 + bytes, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 2, 28)
  head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(bytes, 40)
  writeFileSync(out, Buffer.concat([head, Buffer.from(Int16Array.from(samples).buffer)]))
}
appendFileSync(process.env.DRAFT_LOG, `${JSON.stringify({ texts: jobs.map(job => job.text), from, to: Date.now() })}\n`)
