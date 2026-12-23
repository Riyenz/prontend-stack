import { execFile, execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { hearTake, localSpeech } from './take.mjs'

// Measures a video on this Mac, for free: its cuts with ffmpeg, the words and their times with the
// speech-to-text take.mjs has, how loud it is between the words, and stills of each shot. What it means
// is for the agent, who looks at the stills.
const exec = promisify(execFile)
// A longer video is studied to here.
export const STUDY_SECONDS = 180
// ffmpeg's scene score, 0 to 100, that counts as a cut, and the shortest shot: a flash is no cut.
const CUT_SCORE = 10
const SHORTEST = 0.25
// A shot this long gets another still each STILL_EVERY seconds: a person talking to the camera has no
// cuts to go by. Never more than MOST_STILLS in all.
const LONG_SHOT = 6
const STILL_EVERY = 4
const MOST_STILLS = 40
const STILL_WIDTH = 240
const SILENT_DB = -50
const UNDER_DB = -45
const RATE = 16000

const round = (value, step = 100) => Math.round(value * step) / step
const ffmpeg = args => exec('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args], { maxBuffer: 1 << 26 })

// { seconds, sound } of a video file, or null for a file with no picture.
export function probeVideo(file) {
  let info
  try { info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,duration:stream_disposition=attached_pic', '-of', 'json', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) }
  catch { return null }
  const picture = info.streams?.find(stream => stream.codec_type === 'video' && !stream.disposition?.attached_pic)
  const seconds = Number(info.format?.duration) || Number(picture?.duration)
  return picture && seconds > 0 ? { seconds, sound: info.streams.some(stream => stream.codec_type === 'audio') } : null
}

async function cutsOf(file, studied) {
  const { stdout } = await ffmpeg(['-loglevel', 'error', '-t', String(studied), '-i', file, '-an', '-vf', `fps=30,scale=320:-2,scdet=threshold=${CUT_SCORE},metadata=mode=print:key=lavfi.scd.time:file=-`, '-f', 'null', '-'])
  const cuts = []
  for (const [, at] of stdout.matchAll(/lavfi\.scd\.time=([\d.]+)/g)) {
    if (Number(at) - (cuts.at(-1) ?? 0) >= SHORTEST && studied - Number(at) >= SHORTEST) cuts.push(round(Number(at)))
  }
  return cuts
}

// Where to take stills: the middle of each shot, and along a long one; evenly thinned to MOST_STILLS.
export function stillTimes(shots) {
  const times = shots.flatMap(({ start, end }) => {
    const count = end - start > LONG_SHOT ? Math.ceil((end - start) / STILL_EVERY) : 1
    return Array.from({ length: count }, (_, index) => round(start + (end - start) * (index + 0.5) / count))
  })
  if (times.length <= MOST_STILLS) return times
  return Array.from({ length: MOST_STILLS }, (_, index) => times[Math.round(index * (times.length - 1) / (MOST_STILLS - 1))])
}

const still = (file, at, to) => ffmpeg(['-loglevel', 'error', '-ss', String(at), '-i', file, '-frames:v', '1', '-vf', `scale=${STILL_WIDTH}:-2`, '-pix_fmt', 'yuvj420p', '-q:v', '5', to])
const sheet = (from, columns, rows, to) => ffmpeg(['-loglevel', 'error', '-framerate', '1', '-i', from, '-vf', `tile=${columns}x${rows}:padding=6`, '-frames:v', '1', '-q:v', '4', to])

// Whether the words heard are speech: over music or noise a speech-to-text makes up a word or two, or
// says one over and over.
export function isSpeech(words, seconds) {
  if (!words || words.length < Math.min(4, Math.max(2, seconds / 3))) return false
  const counts = new Map()
  for (const { word } of words) {
    const key = word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return Math.max(...counts.values()) / words.length < 0.6
}

const decibels = samples => 10 * Math.log10(samples.reduce((sum, value) => sum + (value / 32768) ** 2, 0) / Math.max(1, samples.length) + 1e-12)

// { sound, words }: sound says whether it has any, whether someone talks, how fast, and whether music or
// other sound plays in the gaps between the words.
async function listen(file, studied, hasSound) {
  const none = { sound: { any: false, speech: false }, words: [] }
  if (!hasSound) return none
  const work = mkdtempSync(join(tmpdir(), 'reel-sound-'))
  try {
    const wav = join(work, 'sound.wav')
    await ffmpeg(['-loglevel', 'error', '-t', String(studied), '-i', file, '-vn', '-ac', '1', '-ar', String(RATE), '-map_metadata', '-1', '-fflags', '+bitexact', wav])
    const bytes = readFileSync(wav).subarray(44)
    const samples = new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length - bytes.length % 2))
    if (!samples.length || decibels(samples) < SILENT_DB) return none
    const heard = localSpeech() ? hearTake(wav, { wordsOnly: true })?.words ?? [] : null
    if (heard === null) return { sound: { any: true, speech: null }, words: [] }
    if (!isSpeech(heard, studied)) return { sound: { any: true, speech: false }, words: [] }
    const edges = [0, ...heard.flatMap(item => [item.start, item.end]), studied]
    const gaps = []
    for (let at = 0; at < edges.length; at += 2) if (edges[at + 1] - edges[at] > 0.5) gaps.push(...samples.subarray(Math.round((edges[at] + 0.15) * RATE), Math.round((edges[at + 1] - 0.15) * RATE)))
    const talking = heard.at(-1).end - heard[0].start
    return { sound: { any: true, speech: true, firstWord: heard[0].start, lastWord: heard.at(-1).end, wordsPerSecond: round(heard.length / Math.max(1, talking), 10), ...(gaps.length ? { underTheWords: decibels(gaps) > UNDER_DB } : {}) }, words: heard }
  }
  finally {
    rmSync(work, { recursive: true, force: true })
  }
}

// Studies the video at dir/file and writes its stills there. whole is its full length, when the file is
// only the first part of it. say takes a line for the user as it goes. Returns reel.json's measured part.
export async function studyVideo(dir, file, { whole = null, say = () => {} } = {}) {
  const source = join(dir, file)
  const probed = probeVideo(source)
  if (!probed) return null
  const studied = round(Math.min(probed.seconds, STUDY_SECONDS))
  say('Finding the cuts')
  const cuts = await cutsOf(source, studied)
  const edges = [0, ...cuts, studied]
  const shots = edges.slice(1).map((end, index) => ({ n: index + 1, start: edges[index], end, seconds: round(end - edges[index]) }))
  say('Taking a still of each shot')
  const stills = []
  for (const [index, at] of stillTimes(shots).entries()) {
    const name = `still-${String(index + 1).padStart(2, '0')}.jpg`
    await still(source, at, join(dir, name))
    stills.push({ file: name, at, shot: shots.findLast(shot => shot.start <= at).n })
  }
  const work = mkdtempSync(join(tmpdir(), 'reel-opening-'))
  try {
    const first = [0, 0.5, 1, 1.5, 2, 2.5, 3].filter(at => at < studied - 0.05)
    for (const [index, at] of first.entries()) await still(source, at, join(work, `first-${index + 1}.jpg`))
    await sheet(join(work, 'first-%d.jpg'), first.length, 1, join(dir, 'opening.jpg'))
  }
  finally {
    rmSync(work, { recursive: true, force: true })
  }
  await sheet(join(dir, 'still-%02d.jpg'), Math.min(6, stills.length), Math.ceil(stills.length / 6), join(dir, 'sheet.jpg'))
  const [width, height] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', join(dir, stills[0].file)], { encoding: 'utf8' }).trim().split(',').map(Number)
  say('Listening to the words')
  const { sound, words } = await listen(source, studied, probed.sound)
  return { seconds: round(Math.max(whole ?? 0, probed.seconds)), studied, size: [width, height], pace: { cuts: cuts.length, shot: round(studied / shots.length, 10) }, shots, stills, sound, words }
}
