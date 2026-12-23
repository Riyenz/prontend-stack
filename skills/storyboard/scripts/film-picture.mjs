import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'

// The picture and the opening of a finished film, from every frame of it, small and in greys, and the
// level of its first two seconds. The limits are set from finished films, looked at frame by frame:
// their longest stretch with nothing moving was 2.4 s, an end card held for its address, and a white
// flash of 0.1 s between two graphics was meant.

const LONG_SIDE = 240
const FPS = 30
// A pixel moved when its grey changed by more than MOVED of 255, over the coding's own shimmer; the
// frame is still when fewer than STILL of them moved.
const MOVED = 6
const STILL = 0.0004
export const STILL_SECONDS = 3
export const OPENING = 2
// A black frame is a fault however short, but any other plain colour only once it is held.
const BLACK = 12
const BLACK_SPREAD = 6
const PLAIN_SPREAD = 3
const PLAIN_SECONDS = 0.2
const COVER_SPREAD = 6
const HELD_SECONDS = 0.3
const SILENT_DB = -45

const run = promisify(execFile)

// [{ id, label, at, text }], label when it knows the shot. joins are the film's transitions, [{ at, seconds }], where a dip
// or a zoom may pass through a plain colour; mask the subtitles' box in percent, as words that change
// are not the picture moving; clips [{ label, n, from, to }], the stretch of a shot its clip was
// too short for, held on its last frame; overlaid when graphics go on over it.
export async function checkPicture({ film, size, total, joins, mask, clips, hasSound }, signal) {
  const [width, height] = size[0] >= size[1] ? [LONG_SIDE, 2 * Math.round(LONG_SIDE * size[1] / size[0] / 2)] : [2 * Math.round(LONG_SIDE * size[0] / size[1] / 2), LONG_SIDE]
  const [frames, silent] = await Promise.all([readFrames(film, [width, height], mask, signal), hasSound ? openingSilent(film, signal) : false])
  const found = []
  const last = frames.length - 1
  const time = frame => frame / FPS
  const inJoin = at => joins.some(join => at >= join.at - 0.1 && at <= join.at + join.seconds + 0.1)
  // Runs of frames that pass a test, as [first, last].
  const runs = (test, from = 0) => {
    const out = []
    for (let at = from; at <= last; at++) {
      if (!test(at)) continue
      if (out.at(-1)?.[1] === at - 1) out.at(-1)[1] = at
      else out.push([at, at])
    }
    return out
  }
  const black = at => frames[at].mean < BLACK && frames[at].spread < BLACK_SPREAD
  const emptyCover = frames[0].spread < COVER_SPREAD
  if (emptyCover) found.push({ id: 'film-open-empty', at: 0, text: 'The first frame is empty, and it is the picture people see before they press play.' })
  const plain = [
    ...runs(black).map(([from, to]) => ({ from, to, colour: 'black' })),
    ...runs(at => frames[at].spread < PLAIN_SPREAD && !black(at)).filter(([from, to]) => time(to - from + 1) >= PLAIN_SECONDS).map(([from, to]) => ({ from, to, colour: 'empty' })),
  ]
  for (const { from, to, colour } of plain.sort((a, b) => a.from - b.from)) {
    if (from === 0 && emptyCover) continue
    if (inJoin(time(from)) && inJoin(time(to))) continue
    found.push({ id: 'film-blank', at: time(from), text: `The picture is ${colour} for ${seconds(time(to - from + 1))}.` })
  }
  // A frame is still when it is the one before it.
  const still = runs(at => frames[at].moved < STILL, 1).map(([from, to]) => [from - 1, to])
  const held = clips.filter(clip => clip.to - clip.from > HELD_SECONDS && (clip.overlaid || still.some(([from, to]) => time(from) <= clip.from + 0.15 && time(to) >= clip.to - 0.15)))
  for (const clip of held) found.push({ id: 'film-clip-held', label: clip.label, at: clip.from, short: clip.to - clip.from, text: `The clip ran out, so its last frame is held for ${seconds(clip.to - clip.from)}.` })
  const opening = still.some(([from, to]) => from === 0 && time(to) >= Math.min(OPENING, total) - 1.5 / FPS)
  if (opening) found.push({ id: 'film-open-still', at: 0, text: `Nothing moves in the first ${OPENING} seconds, when people decide to stay.` })
  for (const [from, to] of still) {
    const long = time(to - from + 1)
    if (long < STILL_SECONDS || (from === 0 && opening) || held.some(clip => clip.from < time(to) && clip.to > time(from))) continue
    found.push({ id: 'film-still', at: time(from), text: `Nothing moves for ${seconds(long)}.` })
  }
  if (silent) found.push({ id: 'film-open-silent', at: 0, text: `There is no sound in the first ${OPENING} seconds.` })
  return found
}

const seconds = value => `${Math.round(value * 10) / 10} s`

// Every frame's mean grey, its spread, and the share of it that moved since the one before.
function readFrames(film, [width, height], mask, signal) {
  const inMask = new Uint8Array(width * height)
  if (mask) {
    for (let y = Math.floor(mask.y / 100 * height); y < Math.ceil((mask.y + mask.h) / 100 * height); y++) inMask.fill(1, y * width + Math.floor(mask.x / 100 * width), y * width + Math.ceil((mask.x + mask.w) / 100 * width))
  }
  return new Promise((done, fail) => {
    const size = width * height
    const frames = []
    const errors = []
    let before = null
    let frame = Buffer.alloc(size)
    let filled = 0
    const child = spawn('ffmpeg', ['-loglevel', 'error', '-i', film, '-an', '-vf', `fps=${FPS},scale=${width}:${height}:flags=area`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { signal, stdio: ['ignore', 'pipe', 'pipe'] })
    child.stderr.on('data', chunk => errors.push(chunk))
    child.stdout.on('data', (chunk) => {
      for (let at = 0; at < chunk.length;) {
        const some = Math.min(size - filled, chunk.length - at)
        chunk.copy(frame, filled, at, at + some)
        filled += some
        at += some
        if (filled < size) continue
        frames.push(measure(frame, before, inMask))
        ;[before, frame] = [frame, before ?? Buffer.alloc(size)]
        filled = 0
      }
    })
    child.on('error', fail)
    child.on('close', code => (code === 0 && frames.length ? done(frames) : fail(new Error(`the film could not be read: ${Buffer.concat(errors).toString().trim().split('\n').at(-1) || 'it has no picture'}`))))
  })
}

function measure(frame, before, inMask) {
  let sum = 0
  let squares = 0
  let moved = 0
  let seen = 0
  for (let at = 0; at < frame.length; at++) {
    const value = frame[at]
    sum += value
    squares += value * value
    if (!before || inMask[at]) continue
    seen++
    if (Math.abs(value - before[at]) > MOVED) moved++
  }
  const mean = sum / frame.length
  return { mean, spread: Math.sqrt(Math.max(0, squares / frame.length - mean * mean)), moved: seen ? moved / seen : 1 }
}

// A tenth short of the opening, as a coded sound that starts right after it is heard a little before.
async function openingSilent(film, signal) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostats', '-t', String(OPENING - 0.1), '-i', film, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { signal })
  const loudest = /max_volume: (-?[\d.]+|-inf) dB/.exec(stderr)
  return Boolean(loudest) && (loudest[1] === '-inf' || Number(loudest[1]) < SILENT_DB)
}
