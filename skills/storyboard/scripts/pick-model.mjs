import { join, relative } from 'node:path'
import { buildRound, readBuiltBoard } from './build.mjs'
import { startJob } from './job.mjs'
import { STEPS, writePick } from './picks.mjs'

// Picks the model a step of the video is made with, for every Make of that step from then on: the
// voice-over, the pictures, the clips, the clips where someone speaks on camera, or the music. It keeps the pick in models.json (picks.mjs) and
// builds the round again, so each page of the video, on the Mac or a phone, offers the same one. It
// costs nothing.

const job = startJob(`Usage: node pick-model.mjs <video folder> --round <n> --step voice|picture|clip|speaking|music --model <id> [--json]
  e.g. node pick-model.mjs .storyboard/leafy-reel --round 4 --step clip --model bytedance/seedance-2.0/image-to-video`, { step: { type: 'string' }, model: { type: 'string' } })
const { options, videoDir, round, say, fail } = job
if (!Object.hasOwn(STEPS, options.step ?? '')) fail(`Name the step with --step: ${Object.keys(STEPS).join(', ')}.`)
const htmlFile = join(videoDir, `${round}.html`)
if (!readBuiltBoard(htmlFile)) fail(`No built storyboard round at ${relative(process.cwd(), htmlFile)}. Build it with round.mjs first.`)
let picks
try { picks = writePick(videoDir, options.step, options.model) }
catch (error) { fail(error.message) }
await buildRound(join(videoDir, round), { quiet: true })
if (!options.json) console.log(`${options.step}: ${options.model}`)
say('done', { files: [], picks })
