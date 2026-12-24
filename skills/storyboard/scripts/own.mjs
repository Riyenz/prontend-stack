import { execFile, spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { CLIPS_DIR, nextClipNumber, readClips, writeClipUse } from './media.mjs'

// Real footage in a storyboard: a video or photo the user filmed, or a free stock clip, as one more take
// of a shot's clip. It is made here on this Mac, for free, and never goes to a model.
//
//   <video folder>/own/<id>.<ext>        the file as it came, kept
//   <video folder>/own/<id>.json         what it is: { id, file, name, photo, seconds, width, height, hdr,
//                                        sound, subject, stock, added }, width and height the right way up,
//                                        subject { x, y } where to look, in shares of the picture
//   <video folder>/own/<id>-view.mp4     all of it, small, to pick the seconds from; -view.jpg for a photo
//   <video folder>/own/<id>-strip.jpg    STRIP stills along it, side by side
//   <video folder>/clips/<shot>-clip-<n>.mp4  the take: the seconds the shot uses, at the video's size, as
//                                        the film needs them, cut from the file as it came
//
// The take's record in clips/ has own: { id, from, x, y, sound, hasSound, photo, name, seconds }: from the second it
// starts on, x and y where the frame sits over the picture, 0 to 1 as CSS object-position has them, and
// sound whether its own sound is used, hasSound whether it has any. Fitting it again cuts a new file, -clip-<n>-fit<k>.mp4, and the
// record names it: the cut before stays on disk, as an older round's page plays it.

export const OWN_DIR = 'own'
export const STRIP = 12
const ID = /^[0-9a-f]{12}$/
const PHOTOS = new Set(['.jpg', '.png', '.webp', '.heic'])
const FPS = 30
const VIEW_SHORT = 480
const HDR = new Set(['arib-std-b67', 'smpte2084'])
// How far a photo moves in over its shot, so it does not stand still.
const PHOTO_PUSH = 0.06
const SIPS = '/usr/bin/sips'
const run = promisify(execFile)
const round = value => Math.round(value * 1000) / 1000
const share = (value, otherwise) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : otherwise)

export function readOwn(videoDir, id) {
  if (!ID.test(String(id))) return null
  try { return JSON.parse(readFileSync(join(videoDir, OWN_DIR, `${id}.json`), 'utf8')) }
  catch { return null }
}

// What a file is, the right way up: { photo, seconds, width, height, hdr, sound }, or null for one with
// no picture.
export async function probe(file) {
  let info
  try { info = JSON.parse((await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { maxBuffer: 1 << 24 })).stdout) }
  catch { return null }
  const picture = info.streams?.find(stream => stream.codec_type === 'video' && !stream.disposition?.attached_pic)
  if (!picture?.width) return null
  const photo = PHOTOS.has(extname(file).toLowerCase())
  const seconds = photo ? 0 : Number(info.format?.duration) || Number(picture.duration)
  if (!photo && !(seconds > 0)) return null
  const turned = Math.abs(Number(picture.side_data_list?.find(data => data.rotation !== undefined)?.rotation ?? 0)) % 180 === 90
  const [width, height] = turned ? [picture.height, picture.width] : [picture.width, picture.height]
  return { photo, seconds: round(seconds), width, height, hdr: HDR.has(picture.color_transfer), sound: !photo && info.streams.some(stream => stream.codec_type === 'audio') }
}

// Runs ffmpeg; onShare hears how much of seconds it has written, 0 to 1. The end of what it said is the
// error's words, for the log.
function ffmpeg(args, { signal, seconds = 0, onShare = () => {} } = {}) {
  return new Promise((done, fail) => {
    const child = spawn('ffmpeg', ['-y', '-nostdin', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats', ...args], { signal, stdio: ['ignore', 'pipe', 'pipe'] })
    let said = ''
    child.stdout.on('data', (chunk) => {
      const at = Number([...String(chunk).matchAll(/out_time_us=(\d+)/g)].at(-1)?.[1])
      if (at && seconds) onShare(Math.min(1, at / 1e6 / seconds))
    })
    child.stderr.on('data', (chunk) => { said = (said + chunk).slice(-2000) })
    child.on('error', fail)
    child.on('close', code => (code ? fail(new Error(`ffmpeg stopped: ${said.trim().split('\n').slice(-2).join(' ')}`)) : done()))
  })
}

// The input arguments and the first filters that give a file's frames the right way up in the colours a
// film has: an iPhone's HDR goes through this Mac's own conversion, as QuickTime shows it.
function opened(file, own) {
  if (!own.hdr) return { input: ['-hwaccel', 'videotoolbox', '-i', file], colours: [] }
  return {
    input: ['-init_hw_device', 'videotoolbox=mac', '-filter_hw_device', 'mac', '-hwaccel', 'videotoolbox', '-i', file],
    colours: ['format=p010le', 'hwupload', 'scale_vt=color_matrix=bt709:color_primaries=bt709:color_transfer=bt709', 'hwdownload', 'format=p010le'],
  }
}

const H264 = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-movflags', '+faststart']

// Takes a file into the lab: copies it to own/, makes what the studio picks from, and finds the subject.
// say(text, share) hears how far it is. Throws, in plain words, for a file this Mac cannot read, and
// leaves nothing behind.
export async function addOwn(videoDir, { path, name, stock = null }, { say = () => {}, signal } = {}) {
  const found = await probe(path)
  if (!found) throw new Error('This Mac could not read that file. Send it again, or save it as a normal video or photo first.')
  const dir = join(videoDir, OWN_DIR)
  mkdirSync(dir, { recursive: true })
  const id = randomBytes(6).toString('hex')
  const at = suffix => join(dir, `${id}${suffix}`)
  const ext = extname(path).toLowerCase()
  const own = { id, file: `${id}${ext}`, name: String(name).slice(0, 120), ...found, subject: { x: 0.5, y: 0.5 }, ...(stock ? { stock } : {}), added: new Date().toISOString() }
  try {
    copyFileSync(path, at(ext))
    const what = found.photo ? 'photo' : 'video'
    say(`Getting the ${what} ready`, 0)
    const work = mkdtempSync(join(tmpdir(), 'own-'))
    try {
      if (found.photo) {
        await uprightPhoto(at(ext), at('-view.jpg'), signal)
        Object.assign(own, await sizeOf(at('-view.jpg')))
        say('Finding the subject', 0.9)
        own.subject = await subjectOf([at('-view.jpg')])
      }
      else {
        const { input, colours } = opened(at(ext), own)
        const small = own.width < own.height ? `scale=${VIEW_SHORT}:-2` : `scale=-2:${VIEW_SHORT}`
        await ffmpeg([...input, '-map', '0:V:0', '-map', '0:a:0?', '-vf', [...colours, `fps=${FPS}`, small, 'setsar=1', 'format=yuv420p'].join(','), ...H264, '-preset', 'veryfast', '-crf', '25', '-g', '15', '-c:a', 'aac', '-b:a', '96k', '-ac', '2', at('-view.mp4')], { signal, seconds: own.seconds, onShare: done => say(`Getting the ${what} ready`, done * 0.9) })
        // The seconds of what was made are the ones there are to pick from.
        own.seconds = (await probe(at('-view.mp4'))).seconds
        say('Finding the subject', 0.92)
        const stills = Array.from({ length: STRIP }, (_, index) => join(work, `${String(index + 1).padStart(2, '0')}.jpg`))
        await Promise.all(stills.map((still, index) => ffmpeg(['-ss', String(round(own.seconds * (index + 0.5) / STRIP)), '-i', at('-view.mp4'), '-frames:v', '1', '-q:v', '4', still], { signal })))
        // A still past the last frame is not written: the one before stands for it.
        for (const [index, still] of stills.entries()) if (!existsSync(still) && index) copyFileSync(stills[index - 1], still)
        await ffmpeg(['-framerate', '1', '-i', join(work, '%02d.jpg'), '-vf', `scale=-2:120,tile=${STRIP}x1`, '-frames:v', '1', '-q:v', '5', at('-strip.jpg')], { signal })
        own.subject = await subjectOf(stills)
      }
    }
    finally {
      rmSync(work, { recursive: true, force: true })
    }
    writeJson(at('.json'), own)
    return own
  }
  catch (error) {
    for (const suffix of [ext, '-view.mp4', '-view.jpg', '-strip.jpg', '.json']) rmSync(at(suffix), { force: true })
    if (signal?.aborted) throw error
    throw /ENOSPC|No space left/.test(error.message) ? new Error('The Mac has no room left for that file.') : new Error('This Mac could not convert that file. Send it again, or save it as a normal video or photo first.', { cause: error })
  }
}

async function sizeOf(file) {
  const { width, height } = await probe(file)
  return { width, height }
}

// A photo as a JPEG the right way up: sips reads what an iPhone saves, and ffmpeg draws its turn in.
async function uprightPhoto(from, to, signal) {
  const work = mkdtempSync(join(tmpdir(), 'own-photo-'))
  try {
    await run(SIPS, ['-s', 'format', 'jpeg', '-s', 'formatOptions', '95', from, '--out', join(work, 'photo.jpg')], { signal })
    await ffmpeg(['-i', join(work, 'photo.jpg'), '-frames:v', '1', '-map_metadata', '-1', '-q:v', '2', to], { signal })
  }
  finally {
    rmSync(work, { recursive: true, force: true })
  }
}

function writeJson(path, value) {
  writeFileSync(`${path}.tmp`, `${JSON.stringify(value, null, 2)}\n`)
  renameSync(`${path}.tmp`, path)
}

// The middle of the subject over some stills, { x, y } in shares of the picture: of the faces, else of the
// people, else of what stands out, else of where the eye goes. The middle of the picture when this Mac cannot say.
export async function subjectOf(files) {
  let seen
  try { seen = (await run('/usr/bin/osascript', ['-l', 'JavaScript', fileURLToPath(new URL('./subject.js', import.meta.url)), ...files], { timeout: 60000 })).stdout.trim().split('\n').map(line => JSON.parse(line)) }
  catch { return { x: 0.5, y: 0.5 } }
  for (const kind of ['faces', 'people', 'things', 'eyes']) {
    const boxes = seen.flatMap(each => each[kind])
    // One in a single still of many may be a mistake.
    if (seen.filter(each => each[kind].length).length < Math.min(2, files.length)) continue
    const weight = boxes.reduce((sum, box) => sum + box.w * box.h, 0)
    if (!weight) continue
    const middle = (from, size) => round(boxes.reduce((sum, box) => sum + (box[from] + box[size] / 2) * box.w * box.h, 0) / weight)
    return { x: middle('x', 'w'), y: middle('y', 'h') }
  }
  return { x: 0.5, y: 0.5 }
}

// Where the frame, [width, height], sits over a picture so its subject is in the middle, as far as the
// picture goes: { x, y }, 0 to 1.
export function centredOn(own, [width, height]) {
  const scale = Math.max(width / own.width, height / own.height)
  const along = (at, size, frame) => {
    const room = size * scale - frame
    return room < 1 ? 0.5 : round(share((at * size * scale - frame / 2) / room, 0.5))
  }
  return { x: along(own.subject.x, own.width, width), y: along(own.subject.y, own.height, height) }
}

// The seconds of footage a shot shows in a built board, itself and the join into the next one, under
// which it still plays: the most of any board that has the shot.
export function shotNeeds(board, id) {
  return round(Math.max(0, ...board.boards.flatMap(({ labels }) => labels.map((label, index) => (board.shots[label].id === id ? board.shots[label].duration + (board.shots[labels[index + 1]]?.transitionIn.seconds || 0) : 0)))))
}

// Cuts the take from the file as it came: need seconds from fit.from at size, the frame at fit.x and fit.y,
// with its sound or silent. A photo moves in slowly for need seconds.
async function cutTake(videoDir, own, fit, { need, size: [width, height], out, signal, onShare }) {
  const source = join(videoDir, OWN_DIR, own.photo ? `${own.id}-view.jpg` : own.file)
  const place = `(iw-ow)*${fit.x}:(ih-oh)*${fit.y}`
  if (own.photo) {
    // Moved at twice the size, so it glides rather than steps.
    const [w, h] = [width * 2, height * 2]
    const grow = `(1+${PHOTO_PUSH}*t/${need})`
    await ffmpeg(['-loop', '1', '-framerate', String(FPS), '-i', source, '-t', String(need), '-vf', `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}:${place},scale=w='2*trunc(${w}*${grow}/2)':h='2*trunc(${h}*${grow}/2)':eval=frame,crop=${w}:${h},scale=${width}:${height}:flags=area,setsar=1,format=yuv420p`, ...H264, '-preset', 'fast', '-crf', '17', out], { signal, seconds: need, onShare })
    return need
  }
  const seconds = round(Math.min(need, own.seconds - fit.from))
  const { input, colours } = opened(source, own)
  await ffmpeg(['-ss', String(fit.from), ...input, '-map', '0:V:0', ...(fit.sound ? ['-map', '0:a:0?', '-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-ar', '48000'] : []), '-t', String(seconds), '-vf', [...colours, `fps=${FPS}`, `scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos`, `crop=${width}:${height}:${place}`, 'setsar=1', 'format=yuv420p'].join(','), ...H264, '-preset', 'fast', '-crf', '17', out], { signal, seconds, onShare })
  return seconds
}

// A fit as asked, made to hold: inside the file, and with sound only from a file that has some.
function heldFit(own, need, { from, x, y, sound }) {
  const last = Math.max(0, own.seconds - need)
  return { from: own.photo ? 0 : round(Math.min(last, Math.max(0, Number.isFinite(from) ? from : last / 2))), x: share(x, 0.5), y: share(y, 0.5), sound: own.sound && sound === true }
}

// Makes a take of a shot from a file in own/, or fits the take again when it is one already. ask is
// { shot, label, round, need, size, fit, take }: take the record to fit again, or null. A new take starts
// on the subject, in the middle of the file, silent. Returns the take's record; the shot plays it.
export async function makeOwnTake(videoDir, own, { shot, label, round: roundName, need, size, fit = null, take = null, said = null }, { signal, onShare = () => {}, choose = true } = {}) {
  const dir = join(videoDir, CLIPS_DIR)
  mkdirSync(dir, { recursive: true })
  const held = heldFit(own, need, fit ?? centredOn(own, size))
  const started = Date.now()
  const work = randomBytes(6).toString('hex')
  const [temp, tempLast] = [join(dir, `.${work}.part.mp4`), join(dir, `.${work}.part.png`)]
  try {
    const seconds = await cutTake(videoDir, own, held, { need, size, out: temp, signal, onShare })
    await ffmpeg(['-sseof', '-0.1', '-i', temp, '-frames:v', '1', '-update', '1', tempLast], { signal })
    // Named once it is whole: another take of the shot may have come while it was cut.
    const n = take ? Number(/-clip-(\d+)/.exec(take.file)[1]) : nextClipNumber(videoDir, shot)
    const name = `${shot}-clip-${n}`
    const file = take ? `${name}-fit${Number(/-fit(\d+)\./.exec(take.file)?.[1] ?? 1) + 1}.mp4` : `${name}.mp4`
    const lastFrame = file.replace(/\.mp4$/, '-last.png')
    renameSync(temp, join(dir, file))
    renameSync(tempLast, join(dir, lastFrame))
    const record = {
      file, shot, label, round: roundName,
      name: own.stock ? `${own.stock.source} · ${own.stock.author}` : 'Your clip',
      seconds, shotSeconds: need, cost: 0,
      own: { id: own.id, ...held, hasSound: own.sound, photo: own.photo, name: own.name, seconds: own.seconds },
      ...(own.stock ? { stock: own.stock } : {}),
      // The line someone says in it on camera, as it was then (talking.mjs).
      ...(said ? { said } : {}),
      lastFrame,
      created: take?.created ?? new Date().toISOString(),
      took: Math.round((Date.now() - started) / 100) / 10,
    }
    writeJson(join(dir, `${name}.json`), record)
    if (choose) await writeClipUse(videoDir, shot, file)
    return record
  }
  finally {
    rmSync(temp, { force: true })
    rmSync(tempLast, { force: true })
  }
}

// A shot often gets longer once its voice is made: a take of real footage it plays, cut shorter than the
// shot now shows and with more in its file, is cut again from the same second. result is the analysed
// round. Returns whether any was, and the round is then read again.
export async function lengthenOwn(videoDir, result) {
  const clips = readClips(videoDir)
  let cut = false
  const seen = new Set()
  for (const shot of Object.values(result.board.shots)) {
    if (seen.has(shot.id) || !shot.clipChosen) continue
    seen.add(shot.id)
    const take = clips.get(shot.id)?.find(record => record.file === shot.clipChosen && record.own)
    const own = take && readOwn(videoDir, take.own.id)
    const need = shotNeeds(result.board, shot.id)
    if (!own || need <= take.seconds + 0.05 || (!own.photo && own.seconds < need && take.seconds >= own.seconds - 0.05)) continue
    try {
      await makeOwnTake(videoDir, own, { shot: shot.id, label: take.label, round: take.round, need, size: result.board.frame, fit: take.own, take, said: take.said })
      cut = true
    }
    // The take it has still plays, and the film check says where it runs out.
    catch (error) { console.error(`Shot ${shot.n}'s clip could not be cut longer: ${error.message}`) }
  }
  return cut
}
