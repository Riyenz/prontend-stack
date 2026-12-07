import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// What the models made for a video, kept by shot id, so a shot keeps its clips and VO from round to
// round while it stays the same:
//
//   <video folder>/clips/<shot id>-<pass>-<n>.mp4    a clip from clip.mjs, with .json beside it and
//                                                    -last.png, its last frame, for a continuous shot
//   <video folder>/voice/<shot id>-<n>.mp3           a VO line from voice.mjs, with .json beside it
//
// Nothing is ever overwritten: a new file takes the next n. A clip belongs to the motion prompt and
// start image it was made from, and a VO clip to the words it says: when the shot changes, its old
// ones stay on disk and the studio marks them as made from an earlier version.

export const CLIPS_DIR = 'clips'
export const VOICE_DIR = 'voice'

// The n after the highest file in dir that starts with prefix and then a number.
export function nextNumber(dir, prefix) {
  if (!existsSync(dir)) return 1
  const taken = readdirSync(dir)
    .filter(file => file.startsWith(prefix))
    .map(file => /^(\d+)[.-]/.exec(file.slice(prefix.length))?.[1])
    .filter(Boolean)
    .map(Number)
  return Math.max(0, ...taken) + 1
}

// Every record in dir, by shot id, newest first.
function readRecords(videoDir, dir, media) {
  const folder = join(videoDir, dir)
  const byShot = new Map()
  if (!existsSync(folder)) return byShot
  for (const file of readdirSync(folder).filter(name => name.endsWith('.json'))) {
    let record
    try { record = JSON.parse(readFileSync(join(folder, file), 'utf8')) }
    catch { continue }
    if (!record?.shot || !record.file?.endsWith(media) || !existsSync(join(folder, record.file))) continue
    if (!byShot.has(record.shot)) byShot.set(record.shot, [])
    byShot.get(record.shot).push(record)
  }
  for (const records of byShot.values()) records.sort((a, b) => String(b.created).localeCompare(String(a.created)) || b.file.localeCompare(a.file, undefined, { numeric: true }))
  return byShot
}

export const readClips = videoDir => readRecords(videoDir, CLIPS_DIR, '.mp4')
export const readVoice = videoDir => readRecords(videoDir, VOICE_DIR, '.mp3')

// A shot's VO clip as the studio plays it: the newest made from the words the voice reads now, and
// whether older ones say other words.
export function voiceFor(id, spoken, voice) {
  const records = voice.get(id) ?? []
  const current = records.find(record => record.said === spoken)
  return {
    voice: current ? voiceShown(current) : null,
    voiceStale: !current && records.length > 0,
  }
}

// A VO clip's record as the studio has it: { src, seconds, file, name, took }, took the seconds it
// took to make. voice.mjs sends the same with its result, so the open studio shows it at once.
export function voiceShown(record) {
  return { src: `${VOICE_DIR}/${record.file}`, seconds: record.seconds, file: record.file, name: record.voice, took: record.took ?? null }
}

// A shot's clips as the studio lists them, newest first. A clip made from another motion prompt is
// stale: it shows, marked, but the animatic plays it only when the shot has no other.
export function clipsFor(id, motion, clips) {
  return (clips.get(id) ?? []).map(record => clipShown(record, motion))
}

// A clip's record as the studio lists it; clip.mjs sends the same with its result.
export function clipShown(record, motion) {
  return {
    src: `${CLIPS_DIR}/${record.file}`,
    file: record.file,
    pass: record.pass,
    model: record.model,
    name: record.name,
    seconds: record.seconds,
    cost: record.cost ?? record.estimate ?? null,
    costReported: record.cost !== undefined && record.cost !== null,
    created: record.created,
    start: record.start?.kind ?? null,
    still: record.start?.kind === 'still' ? record.start.file ?? null : null,
    round: record.round ?? null,
    lastFrame: record.lastFrame ? `${CLIPS_DIR}/${record.lastFrame}` : null,
    took: record.took ?? null,
    stale: record.prompt !== motion,
  }
}
