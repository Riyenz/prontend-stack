import { join, relative } from 'node:path'
import { buildRound, readBuiltBoard } from './build.mjs'
import { startJob } from './job.mjs'
import { writeCamera } from './talking.mjs'

// « Speaks on camera » of a shot, from the studio: who says the line in the picture, or no one, kept in
// on-camera.json (talking.mjs) over what the shot's board and how the video is told say. The round is built again with
// it. It costs nothing. --set, once for each shot, does it for many in one build.

const job = startJob(`Usage: node on-camera.mjs <video folder> --round <n> --shot <label> --who yes|no|<speaker id> [--json]
       node on-camera.mjs <video folder> --round <n> --set <label>=<who> [--set <label>=<who>] [--json]
  e.g. node on-camera.mjs .storyboard/acme-demo --round 2 --shot A-shift--door --who mara`, { shot: { type: 'string' }, who: { type: 'string' }, set: { type: 'string', multiple: true } })
const { options, videoDir, round, say, fail } = job
const htmlFile = join(videoDir, `${round}.html`)
const built = readBuiltBoard(htmlFile)
const asked = options.set ? options.set.map(each => each.split('=')) : [[options.shot, options.who]]
const picks = {}
const lines = []
for (const [label, answer] of asked) {
  const shot = built?.shots[label]
  if (!shot) fail(`No shot ${label} in ${relative(process.cwd(), htmlFile)}.`)
  if (!shot.speakable?.length) fail(`Shot ${shot.n} has no line for someone in the picture to say.`)
  if (!answer) fail('Say who speaks on camera with --who.')
  const who = answer === 'yes' ? true : answer === 'no' ? false : answer
  if (who === true && shot.speakable.length > 1) fail(`Say who, one of ${shot.speakable.map(person => person.id).join(', ')}.`)
  if (typeof who === 'string' && !shot.speakable.some(person => person.id === who)) fail(`${who} says no line in shot ${shot.n}. Name one with --who: yes, no, ${shot.speakable.map(person => person.id).join(', ')}.`)
  picks[shot.id] = who
  lines.push(`Shot ${shot.n}: ${who === false ? 'no one speaks on camera' : 'speaks on camera'}`)
}
writeCamera(videoDir, picks)
await buildRound(join(videoDir, round), { quiet: true })
if (!options.json) console.log(lines.join('\n'))
say('done', { files: [] })
