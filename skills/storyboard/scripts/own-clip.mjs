import { existsSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { buildRound, readFreshBoard } from './build.mjs'
import { startJob } from './job.mjs'
import { clipShown, readClips } from './media.mjs'
import { hearTake } from './take.mjs'
import { addOwn, centredOn, makeOwnTake, OWN_DIR, readOwn, shotNeeds } from './own.mjs'

// Puts a video or photo of the user's own, or a stock clip the studio fetched, on a shot as one more take
// of its clip, which the shot then plays, and fits a take again: which seconds it uses, where the frame
// sits over the picture, and whether its own sound plays. All on this Mac, for free; nothing goes to a
// model. own.mjs does the work, the studio server's own-route.mjs runs this.

const job = startJob(`Usage: node own-clip.mjs <video folder> --round <n> --shot <label> --file <video or photo> [--name <its name>]
  --take <file in clips/> [--from <seconds>] [--x <0 to 1>] [--y <0 to 1>] [--sound on|off] fits that take again
  e.g. node own-clip.mjs .storyboard/acme-demo --round 2 --shot A-shift--door --file ~/Movies/door.mov`, { shot: { type: 'string' }, file: { type: 'string' }, name: { type: 'string' }, stock: { type: 'string' }, take: { type: 'string' }, from: { type: 'string' }, x: { type: 'string' }, y: { type: 'string' }, sound: { type: 'string' } })
const { options, videoDir, round, say, fail, cancel } = job
const board = await readFreshBoard(join(videoDir, round))
if (!board) fail(`No built storyboard round ${round} in ${relative(process.cwd(), videoDir)}. Build it with round.mjs first.`)
const shot = board.shots[options.shot]
if (!shot) fail(`No shot ${options.shot} in ${round}. Its shots: ${Object.keys(board.shots).join(', ')}`)
if (shot.kind === 'motion') fail(`Shot ${shot.n} is motion graphics, which have no footage.`)
if (Boolean(options.file) === Boolean(options.take)) fail('Name the video or photo with --file, or the take to fit again with --take.')

const where = { shot: shot.id, label: shot.label, round, need: shotNeeds(board, shot.id), size: board.frame }
const said = shot.onCamera ? shot.spoken : null
const { signal } = cancel
let record
try {
  if (options.take) {
    const take = readClips(videoDir).get(shot.id)?.find(each => each.file === options.take && each.own)
    const own = take && readOwn(videoDir, take.own.id)
    if (!own) fail(`No real footage ${options.take} on shot ${shot.n}.`)
    const number = name => options[name] === undefined ? take.own[name] : Number(options[name])
    const fit = { from: number('from'), x: number('x'), y: number('y'), sound: options.sound === undefined ? take.own.sound : options.sound === 'on' }
    record = await makeOwnTake(videoDir, own, { ...where, fit, take, said }, { signal, onShare: share => say('status', { text: 'Fitting it to the shot', share }) })
  }
  else {
    const file = resolve(process.cwd(), options.file)
    if (!existsSync(file)) fail(`No file ${options.file}.`)
    const own = await addOwn(videoDir, { path: file, name: options.name ?? file.split('/').pop(), stock: options.stock ? JSON.parse(options.stock) : null }, { signal, say: (text, share) => say('status', { text, share: share * 0.8 }) })
    // Someone who says the line on camera is heard, from their first word.
    const speaks = shot.onCamera && own.sound
    const heard = speaks ? hearTake(join(videoDir, OWN_DIR, `${own.id}-view.mp4`))?.words[0]?.start ?? 0 : 0
    const fit = speaks ? { ...centredOn(own, board.frame), sound: true, from: Math.max(0, heard - 0.2) } : null
    record = await makeOwnTake(videoDir, own, { ...where, fit, said }, { signal, onShare: share => say('status', { text: 'Fitting it to the shot', share: 0.8 + share * 0.2 }) })
  }
  const takes = readClips(videoDir).get(shot.id)
  say('result', { result: record, shown: clipShown(record, null, takes.length - takes.findIndex(each => each.file === record.file)) })
  await buildRound(join(videoDir, round), { quiet: true })
}
catch (error) {
  fail(signal.aborted ? 'Stopped. Nothing was added.' : error?.message || error)
}
if (!options.json) console.log(relative(process.cwd(), join(videoDir, 'clips', record.file)))
say('done', { files: [record.file] })
