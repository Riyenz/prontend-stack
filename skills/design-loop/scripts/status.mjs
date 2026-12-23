import { existsSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { agentDone, agentSays, answerNote, isOpen } from './agent-status.mjs'
import { runningAgent } from './labs.mjs'

// What the agent tells the studio, for its status bar and the notes it sent:
//
//   node status.mjs <lab folder> '<what you are doing now>'        right after notes come, and at each new step
//   node status.mjs <lab folder> --answered <note> '<one line>'    a note that needs no new round: your reply
//   node status.mjs <lab folder> --not-done <note> '<reason>'      a note you did not apply, and why
//   node status.mjs <lab folder> --done                            done for now, with no round to build
//
// <note> is general, pick, final, post (Ready to post's Approve and send), captions (the captions it asks for), a pin's number such as 3, or
// all, for every note of the newest send.
// The line is plain words for the user, such as "retiming the subtitles to the voice". A round build
// marks the notes it carries by itself, and clears the line.
const usage = `Usage: node ${process.argv[1]} <lab folder> '<what you are doing now>' | --answered <note> '<one line>' | --not-done <note> '<reason>' | --done`
const [folder, ...rest] = process.argv.slice(2)
if (!folder || !rest.length) {
  console.error(usage)
  process.exit(1)
}
const dir = resolve(process.cwd(), folder)
if (!existsSync(join(dir, 'rounds.js'))) {
  console.error(`No rounds.js in ${dir}. Name the lab folder, such as .storyboard/<video>.`)
  process.exit(1)
}
const where = relative(process.cwd(), dir) || '.'
const line = text => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 240)
// The Orca bot that runs this, by name, so a tab with no other word knows who is working.
const agent = runningAgent()?.name ?? null

if (rest[0] === '--done') {
  if (!agentDone(dir)) fail('Could not write status.js.')
  console.log(`Status for ${where}: done for now.`)
}
else if (rest[0] === '--answered' || rest[0] === '--not-done') {
  const text = line(rest[2])
  if (!rest[1] || !text) fail(usage)
  const answered = answerNote(dir, rest[1], rest[0] === '--answered' ? 'answered' : 'not-done', text, { agent })
  if (answered.error) fail(answered.error)
  console.log(`Status for ${where}: ${answered.refs.join(', ')} of ${answered.round ?? 'the newest send'} ${rest[0] === '--answered' ? 'answered' : 'not done'}: ${text}`)
}
else {
  const text = line(rest.join(' '))
  if (!text || text.startsWith('--')) fail(usage)
  const status = agentSays(dir, text, { agent })
  if (!status) fail('Could not write status.js.')
  const open = status.sends.filter(isOpen).reduce((count, send) => count + send.notes.filter(ref => !send.answers?.[ref]).length, 0)
  console.log(`Status for ${where}: ${text}${open ? ` (on ${open} ${open === 1 ? 'note' : 'notes'})` : ''}`)
}

function fail(text) {
  console.error(text)
  process.exit(1)
}
