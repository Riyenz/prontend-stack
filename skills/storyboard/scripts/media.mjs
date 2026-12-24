import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { jobRecord } from '../../blockout/scripts/atlas.mjs'
import { GENERATED_DIR } from '../../blockout/scripts/generated.mjs'
import { withRoundLock } from '../../design-loop/scripts/studio.mjs'
import { MUSIC_LEVELS, MUSIC_LUFS } from './board.mjs'
import { CAST_DIR } from './people.mjs'
import { faultWords, isStandIn } from './take-check.mjs'

// What the models made for a video, kept by shot id, so a shot keeps its clips and voice from round
// to round while it stays the same:
//
//   <video folder>/clips/<shot id>-clip-<n>.mp4      a take of a shot's clip from clip.mjs, with .json
//                                                    beside it, the model it was made on, and -last.png,
//                                                    its last frame, for a continuous shot. Takes from
//                                                    before, <shot id>-draft-<n> and -final-<n>, are
//                                                    takes like the rest. A take of real footage
//                                                    (own.mjs) has own in its .json, and no model
//   <video folder>/clips/use.json                    the take each shot plays, by shot id
//   <video folder>/voice-takes/take-<n>.mp3          one take of a board's whole voice-over from
//                                                    voice.mjs, with .json beside it: the text, model,
//                                                    voice, cost and where each line was cut
//   <video folder>/voice/<shot id>-take<n>.mp3       a line of take n, cut after its last word
//   <video folder>/voice-takes/use.json              the take each board plays, by variant, and each
//                                                    speaker's, by variant/speaker id
//   <video folder>/voice-takes/<speaker>-take-<n>.mp3  with more than one speaker (speakers.mjs), one
//                                                    speaker's lines in one take, each cut to
//                                                    voice/<speaker>-take<n>-<shot id>-<line>.mp3
//   <video folder>/voice-takes/scene-<key>.mp3       those lines laid in the script's order (scene.mjs)
//   <video folder>/draft-voice/<key>.json            the free draft read of a board's lines (draft.mjs),
//                                                    kept by its words, with each line's cut beside it.
//                                                    It is no take: nothing here lists it or counts it
//   <video folder>/music/take-<n>.mp3                a take of the film's music bed from music.mjs,
//                                                    with .json beside it; music/use.json the one
//                                                    that plays, how loud and from where
//
// Nothing is ever overwritten: a new file takes the next n. A try that failed keeps a .json named by
// its time, <prefix>failed-<time>.json, with error in plain words and no media, and takes no n: the
// studio lists it with the rest, and what was spent counts what Atlas Cloud reported for it. A clip belongs to the motion prompt and
// start image it was made from, and a take to the words it says: when the shot changes, its old ones
// stay on disk and the studio marks them as made from an earlier version. voice/<shot id>-<n>.mp3,
// a line read on its own before takes, stays on disk and counts in what was spent, but never plays:
// read alone, a line sounds unlike the others.

export const CLIPS_DIR = 'clips'
export const VOICE_DIR = 'voice'
export const TAKES_DIR = 'voice-takes'
export const MUSIC_DIR = 'music'
export const DRAFT_DIR = 'draft-voice'
const USE_FILE = 'use.json'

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

// Every JSON record in a folder that parses.
function readJson(folder) {
  if (!existsSync(folder)) return []
  return readdirSync(folder).filter(name => name.endsWith('.json')).flatMap((file) => {
    try { return [JSON.parse(readFileSync(join(folder, file), 'utf8'))] }
    catch { return [] }
  })
}

// Every record in dir, by shot id, newest first.
function readRecords(videoDir, dir, media) {
  const folder = join(videoDir, dir)
  const byShot = new Map()
  for (const record of readJson(folder)) {
    if (!record?.shot || !record.file?.endsWith(media) || !existsSync(join(folder, record.file))) continue
    if (!byShot.has(record.shot)) byShot.set(record.shot, [])
    byShot.get(record.shot).push(record)
  }
  for (const records of byShot.values()) records.sort((a, b) => String(b.created).localeCompare(String(a.created)) || b.file.localeCompare(a.file, undefined, { numeric: true }))
  return byShot
}

export const readClips = videoDir => readRecords(videoDir, CLIPS_DIR, '.mp4')

// The take each shot plays, by shot id: the one picked, else the newest. clip.mjs picks each new take.
export function readClipUse(videoDir) {
  try { return JSON.parse(readFileSync(join(videoDir, CLIPS_DIR, USE_FILE), 'utf8')) ?? {} }
  catch { return {} }
}

// Picks the take a shot plays. Clips made side by side finish together, so each reads and writes the
// picks while it holds their lock, and none is lost.
export const writeClipUse = (videoDir, id, file) => writeClipPicks(videoDir, { [id]: file })

// The same for many shots, { <shot id>: file }.
export function writeClipPicks(videoDir, picks) {
  const dir = join(videoDir, CLIPS_DIR)
  return withRoundLock(dir, USE_FILE, () => {
    const path = join(dir, USE_FILE)
    writeFileSync(`${path}.tmp`, `${JSON.stringify({ ...readClipUse(videoDir), ...picks }, null, 2)}\n`)
    renameSync(`${path}.tmp`, path)
  })
}

// A picture in generated/ by what it shows: a short hash of its bytes, the same for the copy a later
// round carries under its own name, so the studio knows a take started from that picture. null when
// the file is gone.
export function pictureKey(videoDir, file) {
  const path = join(videoDir, GENERATED_DIR, file)
  return existsSync(path) ? createHash('sha1').update(readFileSync(path)).digest('hex').slice(0, 16) : null
}

// The file of the take a shot plays, in the studio, the film and the export alike: of its takes from
// the motion prompt as it is, the one picked; else the newest final an older studio made, as it played
// before takes; else the newest. null when it has none from that prompt. Real footage is of no prompt, and
// plays only while it is the one picked. goes says whether a clip still goes with who speaks in the shot (talking.mjs).
export function chosenClip(id, motion, clips, use, goes = () => true) {
  const records = (clips.get(id) ?? []).filter(goes)
  const picked = records.find(record => record.file === use[id] && (record.own || record.prompt === motion))
  const fresh = records.filter(record => !record.own && record.prompt === motion)
  return (picked ?? fresh.find(record => record.pass === 'final') ?? fresh[0])?.file ?? null
}

// A shot's takes are numbered in the order they were made, older drafts and finals included: Clip 1 is
// the first. records are the shot's, newest first.
function takeNumbers(records) {
  return new Map(records.map((record, index) => [record.file, records.length - index]))
}

// The n of a shot's next take: after every take it has, and after every file of the shot named so.
export function nextClipNumber(videoDir, id) {
  return Math.max(nextNumber(join(videoDir, CLIPS_DIR), `${id}-clip-`), (readClips(videoDir).get(id)?.length ?? 0) + 1)
}

// A take as the storyboard reads it: { file, src, number, variant, voice, seconds, created, took, cost,
// by, note, warnings, fault, missing, standIn, lines }, fault what it leaves out in plain words (take-check.mjs),
// missing the lines left out, { shot, k, said }, which are not in lines, standIn whether an agent put the free
// draft voice in it for a line, lines in shot order, each { shot, said, src, seconds, at, words, cut, unsaid },
// at where its cut starts in the take, in seconds, and words its words timed from there; cut, for a
// take cut by hand, { from, to }, where its line was cut from the whole take. by is 'words' or
// 'pauses', how it was cut (take.mjs).
export function takeOf(record) {
  return {
    file: record.file,
    src: `${TAKES_DIR}/${record.file}`,
    number: record.take ?? null,
    variant: record.variant,
    voice: record.voice,
    seconds: record.seconds ?? null,
    created: record.created,
    took: record.took ?? null,
    cost: record.cost ?? record.estimate ?? null,
    by: record.cut ?? null,
    note: record.note ?? null,
    warnings: record.warnings ?? [],
    words: record.words?.by ?? null,
    fault: faultWords(record),
    missing: record.missing ?? [],
    standIn: isStandIn(record),
    lines: heldLines(record).map(line => ({ shot: line.shot, said: line.said, src: `${VOICE_DIR}/${line.file}`, seconds: line.seconds, at: line.from ?? null, words: line.words ?? [], cut: line.cut ?? null, unsaid: line.unsaid ?? null })),
  }
}

// A take made before missing lines were looked for has a cut for one too, of its neighbour's words: it never plays.
const heldLines = ({ lines, missing = [] }) => lines.filter(line => !missing.some(lost => lost.shot === line.shot && lost.k === line.k && lost.said === line.said))

// A take's fault while it is about words the script still has, said each line as the voice reads it now.
export function faultNow(take, said) {
  const now = line => said.includes(line.said)
  return take.fault && (take.standIn || take.missing.some(now) || take.lines.some(line => line.unsaid && now(line))) ? take.fault : null
}

// Every take of the voice-over, newest first. A take voice.mjs made has its .json in voice-takes/. One
// cut by hand before voice.mjs made takes has none: its lines are voice/ records whose take field
// names its file in voice-takes/, "… voice-takes/whole-1.mp3, cut at 0.00 to 1.68 s", and its cost
// is theirs.
export function readTakes(videoDir) {
  const takes = new Map()
  const here = (dir, file) => existsSync(join(videoDir, dir, String(file)))
  for (const record of readJson(join(videoDir, TAKES_DIR))) {
    if (record?.speaker || record?.scene || !Array.isArray(record?.lines) || !record.file?.endsWith('.mp3') || !here(TAKES_DIR, record.file) || !record.lines.every(line => here(VOICE_DIR, line.file))) continue
    takes.set(record.file, takeOf(record))
  }
  const byHand = new Map()
  for (const record of readJson(join(videoDir, VOICE_DIR))) {
    const file = new RegExp(`${TAKES_DIR}/([\\w.-]+\\.mp3)`).exec(record?.take ?? '')?.[1]
    if (!file || takes.has(file) || !record.shot || !here(TAKES_DIR, file) || !here(VOICE_DIR, record.file)) continue
    if (!byHand.has(file)) byHand.set(file, [])
    byHand.get(file).push(record)
  }
  for (const [file, records] of byHand) {
    records.sort((a, b) => String(a.created).localeCompare(String(b.created)))
    const last = records[records.length - 1]
    takes.set(file, takeOf({
      file,
      variant: String(last.label ?? '').split('--')[0],
      voice: last.voice,
      created: last.created,
      cost: records.reduce((sum, record) => sum + (Number(record.cost ?? record.estimate) || 0), 0),
      lines: records.map(record => ({ shot: record.shot, said: record.said, file: record.file, seconds: record.seconds, cut: handCut(record.take) })),
    }))
  }
  return [...takes.values()].sort((a, b) => String(b.created).localeCompare(String(a.created)) || String(b.file).localeCompare(String(a.file), undefined, { numeric: true }))
}

// Every take of one speaker's lines, newest first, as takeOf has a take, with { speaker, lufs }, how loud it
// is, and for each line k, its place in its shot, and to, where its cut ends in the take.
export function readSpeakerTakes(videoDir) {
  return readJson(join(videoDir, TAKES_DIR))
    .filter(record => record?.speaker?.id && Array.isArray(record.lines) && existsSync(join(videoDir, TAKES_DIR, String(record.file))) && record.lines.every(line => existsSync(join(videoDir, VOICE_DIR, String(line.file)))))
    .map(speakerTake)
    .sort((a, b) => String(b.created).localeCompare(String(a.created)) || b.file.localeCompare(a.file, undefined, { numeric: true }))
}

export function speakerTake(record) {
  const take = takeOf(record)
  return { ...take, speaker: record.speaker, lufs: record.lufs ?? null, lines: heldLines(record).map((line, index) => ({ ...take.lines[index], k: line.k ?? 0, to: line.to })) }
}

// Where a line was cut from a whole take by hand, from its record's "cut at 0.00 to 1.68 s": { from, to }
// in seconds, or null.
function handCut(take) {
  const found = /cut at ([\d.]+) to ([\d.]+) s/.exec(take ?? '')
  return found ? { from: Number(found[1]), to: Number(found[2]) } : null
}

// The music beds made for a video, kept beside its rounds so they outlive them: music/take-<n>.mp3
// with music/take-<n>.json, its record, { n, file, model, prompt, seconds, price, lufs, at }, and
// music/use.json, { use, level, startAt }: the take the film plays, how loud, a key of MUSIC_LEVELS,
// and the second of it the film opens on. use is null with no take there to play. Each take comes
// with gain, the dB that evens it to MUSIC_LUFS, from the loudness its record keeps; a take made
// before records kept it is measured once here, and its record keeps it from then on.
export function readMusic(videoDir) {
  const dir = join(videoDir, MUSIC_DIR)
  const takes = readJson(dir)
    .filter(record => Number.isInteger(record?.n) && typeof record.file === 'string' && existsSync(join(dir, record.file)))
    .sort((a, b) => a.n - b.n)
    .map(record => musicTake(record.lufs === undefined ? keepLufs(dir, record) : record))
  let picked = {}
  try { picked = JSON.parse(readFileSync(join(videoDir, MUSIC_DIR, USE_FILE), 'utf8')) ?? {} }
  catch {}
  return {
    takes,
    use: takes.some(take => take.n === picked.use) ? picked.use : null,
    level: Object.hasOwn(MUSIC_LEVELS, picked.level) ? picked.level : 'normal',
    startAt: Number(picked.startAt) > 0 ? Number(picked.startAt) : 0,
  }
}

function keepLufs(dir, record) {
  const kept = { ...record, lufs: measureLufs(join(dir, record.file)) }
  const path = join(dir, `take-${record.n}.json`)
  writeFileSync(`${path}.tmp`, `${JSON.stringify(kept, null, 2)}\n`)
  renameSync(`${path}.tmp`, path)
  return kept
}

// How loud a sound file is over all of it, in LUFS, by ffmpeg's EBU R128 meter: null when it is
// silent or ffmpeg cannot read it.
export function measureLufs(file) {
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  const found = [...(stderr ?? '').matchAll(/I:\s*(-?[\d.]+) LUFS/g)].pop()
  const lufs = found ? Number(found[1]) : NaN
  return lufs > -70 ? lufs : null
}

// A take as the studio and the export play it: its record, with the gain that evens it.
export function musicTake(record) {
  return { ...record, gain: evenGain(record.lufs) }
}

// The dB that brings a bed measured at lufs to MUSIC_LUFS, at most 24 either way; 0 with no loudness.
export function evenGain(lufs) {
  return typeof lufs === 'number' ? Math.round(Math.max(-24, Math.min(24, MUSIC_LUFS - lufs)) * 10) / 10 : 0
}

// Changes music/use.json: change holds what changes of { use, level, startAt }. Returns it as it is now.
export function writeMusicUse(videoDir, change) {
  const { use, level, startAt } = readMusic(videoDir)
  const next = { use, level, startAt, ...change }
  const path = join(videoDir, MUSIC_DIR, USE_FILE)
  mkdirSync(join(videoDir, MUSIC_DIR), { recursive: true })
  writeFileSync(`${path}.tmp`, `${JSON.stringify(next, null, 2)}\n`)
  renameSync(`${path}.tmp`, path)
  return next
}

// A try at the music as the Make view lists it, made or failed: see attemptsOf.
export function musicAttempt(record) {
  return {
    kind: 'music',
    name: record.error ? 'Failed take' : record.own ? `Take ${record.n} · ${record.original ?? 'your file'}` : `Take ${record.n}`,
    model: record.own ? 'Your file' : record.name ?? record.model ?? null,
    prompt: record.prompt ?? null,
    cost: Number(record.cost ?? record.estimate) || 0,
    reported: record.cost !== undefined && record.cost !== null,
    seconds: record.seconds ?? null,
    took: record.took ?? null,
    created: record.at ?? record.created ?? null,
    error: record.error ?? null,
    src: record.error ? null : `${MUSIC_DIR}/${record.file}`,
  }
}

// The take each board plays, by variant: the one picked, else the newest. voice.mjs picks each new take.
export function readUse(videoDir) {
  try { return JSON.parse(readFileSync(join(videoDir, TAKES_DIR, USE_FILE), 'utf8')) ?? {} }
  catch { return {} }
}

// variant is a board's, or variant/speaker id for a speaker's own take.
export function writeUse(videoDir, variant, file) {
  const path = join(videoDir, TAKES_DIR, USE_FILE)
  writeFileSync(`${path}.tmp`, `${JSON.stringify({ ...readUse(videoDir), [variant]: file }, null, 2)}\n`)
  renameSync(`${path}.tmp`, path)
}

// A board's takes, newest first, and the one it plays.
export function takesFor(takes, use, variant) {
  const own = takes.filter(take => take.variant === variant)
  return { takes: own, chosen: own.find(take => take.file === use[variant]) ?? own[0] ?? null }
}

// The draft voice's reads of these lines, as the voice says them, go by this key: other words, or the same
// in another order, are another read. DRAFT_VOICE changes when the voice does.
// tone is how far a speaker's draft voice is moved from its own, 0 for not at all.
const DRAFT_VOICE = 1
export const draftKey = (lines, tone = 0) => createHash('sha256').update(JSON.stringify([DRAFT_VOICE, lines, ...(tone ? [tone] : [])])).digest('hex').slice(0, 16)

// The draft read of a board's lines kept under key, each line { said, src, seconds, at, words } in their
// order, words timed from its cut's start; null with none, or with a file of it gone.
export function readDraft(videoDir, key, lines) {
  let record = null
  try { record = JSON.parse(readFileSync(join(videoDir, DRAFT_DIR, `${key}.json`), 'utf8')) }
  catch {}
  if (record?.lines?.length !== lines.length || record.lines.some((line, index) => line.said !== lines[index] || !existsSync(join(videoDir, DRAFT_DIR, line.file)))) return null
  return record.lines.map(line => ({ said: line.said, src: `${DRAFT_DIR}/${line.file}`, seconds: line.seconds, at: line.from, words: line.words }))
}

// Whether a take says other words than the board's lines now, { id, spoken } in shot order: a line
// changed, came or went. A take with its cut points plays as one track, so it is older too once the
// board's shots move; a take cut by hand has none, and its lines may be in any order.
export function takeStale(take, lines) {
  const said = line => take.lines.find(item => item.shot === line.id)?.said
  if (take.lines.length !== lines.length || lines.some(line => said(line) !== line.spoken)) return true
  return take.lines.every(line => typeof line.at === 'number') && lines.some((line, index) => take.lines[index].shot !== line.id)
}

// A shot's line in a take as the studio plays it, while the take says its words: { src, seconds, at,
// file, name, took, take }, name the voice's and take the take's src. null otherwise.
export function cutFor(take, id, spoken) {
  const line = take?.lines.find(item => item.shot === id && item.said === spoken)
  return line ? { src: line.src, seconds: line.seconds, at: line.at, file: line.src.split('/').pop(), name: take.voice, took: take.took, take: take.src, words: line.words ?? [] } : null
}

// A take as the studio lists it on the Voice card: its name, length, how it was cut, whether the
// board's words changed since, and its lines by shot id, so the studio can play any take it picks.
export function takeShown(take, lines) {
  return {
    src: take.src,
    file: take.file,
    ...(take.scene ? { scene: true } : {}),
    name: take.scene ? 'The voices' : take.number ? `Take ${take.number}` : `Take of ${String(take.created).slice(0, 10)}`,
    voice: take.voice,
    seconds: take.seconds,
    created: take.created,
    took: take.took,
    cost: take.cost,
    by: take.by,
    note: take.note,
    warnings: take.warnings,
    fault: take.scene ? null : faultNow(take, lines.map(line => line.spoken)),
    stale: takeStale(take, lines),
    words: take.words,
    lines: Object.fromEntries(take.lines.map(line => [line.shot, { src: line.src, seconds: line.seconds, at: line.at, said: line.said, words: line.words ?? [] }])),
  }
}

export const attemptName = take => `Take ${take.number ?? numberOf(take.file)}`

const costOf = record => Number(record.cost ?? record.estimate) || 0
const numberOf = file => Number(/-(\d+)\.\w+$/.exec(file)?.[1]) || null

// The different tries among a folder's records, each the list of its records, the one it was made as
// first. A round carries a picture forward as a copy under its own name, whose record keeps the cost and
// says copiedFrom, or, from older rounds, only the same job: they are one try, paid for once.
function differentTries(records) {
  const byFile = new Map(records.map(record => [record.file, record]))
  const originOf = (record) => {
    const seen = new Set()
    while (record.copiedFrom && !seen.has(record.file)) {
      seen.add(record.file)
      const from = basename(record.copiedFrom)
      if (!byFile.has(from)) return from
      record = byFile.get(from)
    }
    return record.prediction && !record.error ? `${record.prediction} ${numberOf(record.file)}` : record.file
  }
  const tries = new Map()
  for (const record of records) {
    const origin = originOf(record)
    if (!tries.has(origin)) tries.set(origin, [])
    tries.get(origin).push(record)
  }
  return [...tries.values()].map(copies => copies.sort((a, b) => Boolean(a.copiedFrom) - Boolean(b.copiedFrom) || a.file.localeCompare(b.file, undefined, { numeric: true })))
}

// What the video has cost so far, in US dollars: every picture with its check, clip, take, person's
// look and take of the music made for it in any round, failed ones too, and every line read on its own
// before takes, at what Atlas Cloud billed, else the estimate made when it was sent. A take's cuts cost
// nothing of their own, nor does a copy a later round carries. The studio's Make view adds what lands while it is open.
export function spentOn(videoDir) {
  let total = 0
  for (const [dir, media] of [[GENERATED_DIR, '.png'], [CLIPS_DIR, '.mp4'], [VOICE_DIR, '.mp3'], [TAKES_DIR, '.mp3'], [CAST_DIR, '.png'], [MUSIC_DIR, '.mp3']]) {
    const folder = join(videoDir, dir)
    for (const copies of differentTries(readJson(folder).filter(record => record?.file?.endsWith(media)))) {
      total += Math.max(0, ...copies.filter(record => record.error || existsSync(join(folder, record.file))).map(record => costOf(record) + (Number(record.check?.cost) || 0)))
    }
  }
  return Math.round(total * 10000) / 10000
}

// Keeps a try that failed: <prefix>failed-<time>.json in dir, with the error in plain words. fields are
// what a record of the try holds before its media lands; its cost is what Atlas Cloud reported, else 0,
// as a try that failed made nothing to bill.
export function keepFailure(dir, prefix, media, fields, error) {
  mkdirSync(dir, { recursive: true })
  const created = new Date().toISOString()
  const name = `${prefix}failed-${created.replace(/[:.]/g, '-')}`
  const record = jobRecord({ file: `${name}${media}`, cost: 0, ...fields, error: String(error?.message ?? error), created })
  writeFileSync(join(dir, `${name}.json`), `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' })
}

// Every try at a video's pictures, clips and voice-over, failed ones too, newest first, as the Make
// view lists them: { pictures, clips } by shot id, { takes } by board and { music } for the film,
// each try { kind, name, model, prompt, cost, reported, seconds, took, created, src, error }, src null
// for a failed one. cost is what Atlas Cloud billed when reported, else the estimate. A picture or clip
// and its copies in later rounds are one try, files the names of them all.
export function attemptsOf(videoDir) {
  const out = { pictures: new Map(), clips: new Map(), takes: new Map(), music: new Map() }
  const add = (map, key, attempt) => {
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(attempt)
  }
  const tries = (dir, media) => readJson(join(videoDir, dir)).filter(record => record?.file?.endsWith(media) && (record.error || existsSync(join(videoDir, dir, record.file))))
  const named = (record, kind) => record.error ? `Failed ${kind.toLowerCase()}` : `${kind} ${numberOf(record.file)}`
  const shotTries = (dir, media, shotOf) => [...Map.groupBy(tries(dir, media).filter(shotOf), shotOf)].flatMap(([id, records]) => differentTries(records).map((copies) => {
    const paid = copies.reduce((most, record) => costOf(record) > costOf(most) ? record : most)
    return { id, record: copies[0], paid: { cost: costOf(paid), reported: paid.cost !== undefined && paid.cost !== null }, files: copies.filter(record => !record.error).map(record => record.file) }
  }))
  const base = record => ({
    model: record.name ?? record.model ?? null,
    cost: costOf(record),
    reported: record.cost !== undefined && record.cost !== null,
    created: record.created ?? null,
    error: record.error ?? null,
  })
  for (const { id, record, paid, files } of shotTries(GENERATED_DIR, '.png', record => String(record.label ?? '').split('--')[1])) {
    add(out.pictures, id, { ...base(record), ...paid, files, kind: 'picture', name: named(record, 'Picture'), prompt: record.prompt ?? null, seconds: null, took: record.seconds ?? null, src: record.error ? null : `${GENERATED_DIR}/${record.file}` })
  }
  const clipNumbers = new Map([...readClips(videoDir).values()].flatMap(records => [...takeNumbers(records)]))
  for (const { id, record, paid, files } of shotTries(CLIPS_DIR, '.mp4', record => record.shot)) {
    add(out.clips, id, { ...base(record), ...paid, files, kind: 'clip', name: record.error ? 'Failed clip' : `Clip ${clipNumbers.get(record.file) ?? numberOf(record.file)}`, prompt: record.prompt ?? null, own: Boolean(record.own), seconds: record.seconds ?? null, took: record.took ?? null, src: record.error ? null : `${CLIPS_DIR}/${record.file}` })
  }
  for (const record of tries(TAKES_DIR, '.mp3')) {
    if (record.variant && !record.scene) add(out.takes, record.variant, { ...base(record), model: record.voice ? `${record.voice}, ${record.model}` : record.model, kind: 'voice', ...(record.speaker ? { speaker: record.speaker.id } : {}), name: `${record.speaker ? `${record.speaker.name} · ` : ''}${record.error ? 'Failed take' : `Take ${record.take ?? numberOf(record.file)}`}`, prompt: record.text ?? null, seconds: record.seconds ?? null, took: record.took ?? null, src: record.error ? null : `${TAKES_DIR}/${record.file}` })
  }
  for (const record of tries(MUSIC_DIR, '.mp3')) add(out.music, 'film', musicAttempt(record))
  for (const map of Object.values(out)) for (const list of map.values()) list.sort((a, b) => String(b.created).localeCompare(String(a.created)))
  return out
}

// A shot's takes as the studio lists them, newest first. A take made from another motion prompt is
// stale: it shows, marked, but never plays, and so is one that no longer goes with who speaks in the shot, why in words
// from oddly(record), else null.
export function clipsFor(id, motion, clips, oddly = () => null) {
  const records = clips.get(id) ?? []
  const numbers = takeNumbers(records)
  return records.map(record => clipShown(record, motion, numbers.get(record.file), oddly(record)))
}

// A take's record as the studio lists it, take its number; clip.mjs sends the same with its result.
// name is the model's it was made on.
export function clipShown(record, motion, take, odd = null) {
  return {
    src: `${CLIPS_DIR}/${record.file}`,
    file: record.file,
    take,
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
    // The shot whose first frame the clip ends on, for a match: the animatic lines its end up with the cut.
    endsOn: record.end?.shot ?? null,
    took: record.took ?? null,
    stale: (!record.own && record.prompt !== motion) || Boolean(odd),
    // Why, when it is for who speaks in the shot, and whose voice it goes by, 'sound' or 'clip' (talking.mjs).
    ...(odd ? { odd } : {}),
    ...(record.speech ? { speech: record.speech.by } : {}),
    // Real footage: { id, from, x, y, sound, hasSound, photo, name, seconds }, and a stock clip's source, author,
    // page and licence.
    own: record.own ?? null,
    stock: record.stock ?? null,
  }
}
