import { join, relative } from 'node:path'
import { buildRound, readBuiltBoard } from './build.mjs'
import { startJob } from './job.mjs'
import { writeCamera } from './talking.mjs'

// « Speaks on camera » of a shot, from the studio: who says the line in the picture, or no one, kept in
// on-camera.json (talking.mjs) over what the shot's board and the kind of video say. The round is built again with
// it. It costs nothing.

const job = startJob(`Usage: node on-camera.mjs <video folder> --round <n> --shot <label> --who yes|no|<speaker id> [--json]
  e.g. node on-camera.mjs .storyboard/acme-demo --round 2 --shot A-shift--door --who mara`, { shot: { type: 'string' }, who: { type: 'string' } })
const { options, videoDir, round, say, fail } = job
const htmlFile = join(videoDir, `${round}.html`)
const shot = readBuiltBoard(htmlFile)?.shots[options.shot]
if (!shot) fail(`No shot ${options.shot} in ${relative(process.cwd(), htmlFile)}.`)
if (!shot.speakable?.length) fail(`Shot ${shot.n} has no line for someone in the picture to say.`)
const who = options.who === 'yes' ? true : options.who === 'no' ? false : options.who
if (who === true && shot.speakable.length > 1) fail(`Say who, one of ${shot.speakable.map(person => person.id).join(', ')}.`)
if (typeof who === 'string' && !shot.speakable.some(person => person.id === who)) fail(`${who ?? 'No one'} says no line in shot ${shot.n}. Name one with --who: yes, no, ${shot.speakable.map(person => person.id).join(', ')}.`)
if (who === undefined) fail('Say who speaks on camera with --who.')
writeCamera(videoDir, shot.id, who)
await buildRound(join(videoDir, round), { quiet: true })
if (!options.json) console.log(`Shot ${shot.n}: ${who === false ? 'no one speaks on camera' : 'speaks on camera'}`)
say('done', { files: [] })
