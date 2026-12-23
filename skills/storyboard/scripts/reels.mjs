import { existsSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join, sep } from 'node:path'

// A video the user likes, to start from: reels/reel-<n>/ in the video folder, made by reel.mjs.
//
//   source.<ext>   the video as it came, from its link or from the user's file. It never leaves here.
//   reel.json      what this Mac measured: where it came from, its length and size, each shot with its
//                  stills, the words heard with their times, the sound, and the state of the study
//   still-<n>.jpg  a still or more a shot; sheet.jpg has them all in order, opening.jpg the first 3 s
//   learned.json   what the agent wrote down from them: checkLearned says its fields
//
// Ideas take its shape alone. fromReel and copiedWords hold a board to that: a file of a reel in a
// shot, or a line that repeats its words, is a problem.
export const REELS_DIR = 'reels'
export const UPLOADS_DIR = 'uploads'
const REEL = /^reel-(\d+)$/
// This many words in a row, the same as in the video, is copying.
const COPIED_RUN = 6

const readJson = (file) => {
  try { return JSON.parse(readFileSync(file, 'utf8')) }
  catch { return null }
}

export function writeReel(dir, reel) {
  const temp = join(dir, '.reel.json.tmp')
  writeFileSync(temp, `${JSON.stringify(reel, null, 2)}\n`)
  renameSync(temp, join(dir, 'reel.json'))
}

// The reels of a video, oldest first, by id.
export function reelIds(videoDir) {
  const root = join(videoDir, REELS_DIR)
  if (!existsSync(root)) return []
  return readdirSync(root).filter(name => REEL.test(name) && existsSync(join(root, name, 'reel.json'))).sort((a, b) => REEL.exec(a)[1] - REEL.exec(b)[1])
}

export function nextReelId(videoDir) {
  const root = join(videoDir, REELS_DIR)
  const taken = existsSync(root) ? readdirSync(root).map(name => Number(REEL.exec(name)?.[1] ?? 0)) : []
  return `reel-${Math.max(0, ...taken) + 1}`
}

function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  }
  catch (error) { return error.code === 'EPERM' }
}

// One reel with its folder, or null. A study whose process is gone, as when the Mac restarted, failed.
export function readReel(videoDir, id) {
  if (!REEL.test(String(id))) return null
  const dir = join(videoDir, REELS_DIR, id)
  const reel = readJson(join(dir, 'reel.json'))
  if (!reel) return null
  if (reel.state === 'working' && !isAlive(reel.pid)) Object.assign(reel, { state: 'failed', text: 'It stopped before it finished. Try again.' })
  return { ...reel, id, dir }
}

export const newestReel = videoDir => readReel(videoDir, reelIds(videoDir).at(-1))

// The reel the ideas start from: the newest, but one that could not be studied leaves the one before it.
export function reelInUse(videoDir) {
  const reels = reelIds(videoDir).map(id => readReel(videoDir, id)).filter(Boolean)
  return reels.findLast(reel => ['studied', 'working'].includes(reel.state)) ?? reels.at(-1) ?? null
}

// ---- What the agent wrote down.

const LINES = { opening: 'what the first 3 seconds do', cuts: 'how fast it cuts', text: 'how text and subtitles are used', sound: 'the voice and the music in general terms', ending: 'how it ends', why: 'why it works' }

// learned.json of a studied reel: { learned, problems }, learned null while there is none or it is broken.
export function readLearned(reel) {
  const file = join(reel.dir, 'learned.json')
  if (!existsSync(file)) return { learned: null, problems: [] }
  const raw = readJson(file)
  const problems = checkLearned(raw, reel.studied)
  return { learned: problems.length ? null : raw, problems: problems.map(line => `${REELS_DIR}/${reel.id}/learned.json: ${line}`) }
}

export function checkLearned(raw, seconds) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return ['not valid JSON']
  const problems = []
  const isText = value => typeof value === 'string' && value.trim() !== ''
  for (const [key, what] of Object.entries(LINES)) if (!isText(raw[key])) problems.push(`needs "${key}": ${what}, in a sentence`)
  const parts = Array.isArray(raw.parts) ? raw.parts : []
  if (!parts.length) problems.push('needs "parts": [{ "name": "Hook", "from": 0, "to": 2.5, "what": "..." }], the parts of the video in order')
  parts.forEach((part, index) => {
    if (!isText(part?.name) || !isText(part?.what)) problems.push(`part ${index + 1} needs its name and what happens in it`)
    if (!(part?.from >= 0) || !(part?.to > part?.from)) problems.push(`part ${index + 1} needs "from" and "to" in seconds`)
    else if (index && Math.abs(part.from - parts[index - 1].to) > 0.11) problems.push(`part ${index + 1} starts at ${part.from} s, but part ${index} ends at ${parts[index - 1].to} s`)
  })
  if (parts.length && parts[0]?.from > 0.11) problems.push('part 1 starts at 0')
  if (parts.length && Math.abs(parts.at(-1)?.to - seconds) > 0.6) problems.push(`the last part ends at ${parts.at(-1)?.to} s, but ${seconds} s were studied`)
  for (const [key, most, what] of [['keep', 6, 'what the ideas keep of its shape'], ['change', 5, 'what becomes the user\'s own']]) {
    const lines = raw[key]
    if (!Array.isArray(lines) || lines.length < 2 || lines.length > most || !lines.every(isText)) problems.push(`needs "${key}": 2 to ${most} short lines, ${what}`)
    else if (new Set(lines).size < lines.length) problems.push(`"${key}" says a line twice`)
  }
  return problems
}

// ---- What the studio shows of the reel in use, or null. The words heard stay on disk. failed is why
// the newest could not be studied.
export function reelShown(videoDir) {
  const reel = reelInUse(videoDir)
  if (!reel) return null
  const { id, state, text, from, seconds, studied, size, pace } = reel
  const newest = newestReel(videoDir)
  const shown = { id, state, text: text ?? null, failed: newest.state === 'failed' ? newest.text : null, from: { kind: from.kind, name: from.kind === 'link' ? from.site : from.name } }
  if (state !== 'studied') return shown
  const { learned } = readLearned(reel)
  const stills = reel.stills.map(still => ({ at: still.at, src: `data:image/jpeg;base64,${readFileSync(join(reel.dir, still.file)).toString('base64')}` }))
  return { ...shown, seconds, studied, size, pace, stills, learned }
}

// The shots of a board standing in for the ideas on a page that has none yet: the video's own parts, so
// the page opens on what was learned.
export const reelShots = learned => learned.parts.map((part, index) => ({ id: `part-${index + 1}`, beat: part.name, action: part.what, duration: Math.round((part.to - part.from) * 10) / 10 }))

// ---- Never copy.

const bare = text => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036F’']/g, '').match(/[\p{L}\p{N}]+/gu) ?? []

// The words of every reel studied for this video, one list each.
export const heardIn = videoDir => reelIds(videoDir).map(id => bare((readReel(videoDir, id)?.words ?? []).map(item => item.word).join(' '))).filter(words => words.length)

// The first run of COPIED_RUN words or more a text shares with a video, as written there, or null.
export function copiedWords(text, heard) {
  const said = bare(text)
  for (const words of heard) {
    const runs = new Set(words.map((_, at) => words.slice(at, at + COPIED_RUN).join(' ')))
    const at = said.findIndex((_, index) => index + COPIED_RUN <= said.length && runs.has(said.slice(index, index + COPIED_RUN).join(' ')))
    if (at >= 0) return said.slice(at, at + COPIED_RUN).join(' ')
  }
  return null
}

function filesUnder(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true, recursive: true }).filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name))
}

// Whether a file a board names is the liked video's: in its folder, or a copy of a file there.
export function fromReel(videoDir, file) {
  let real
  try { real = realpathSync(file) }
  catch { return false }
  const roots = [REELS_DIR, UPLOADS_DIR].map(name => join(realpathSync(videoDir), name))
  if (roots.some(root => real.startsWith(root + sep))) return true
  const { size } = statSync(real)
  const same = filesUnder(roots[0]).filter(one => statSync(one).size === size)
  if (!same.length) return false
  const bytes = readFileSync(real)
  return same.some(one => readFileSync(one).equals(bytes))
}

// What in a round is copied from a video the user likes, or says it is shaped on one that is not there:
// a problem a line. files are those the round takes from the video folder, by who names them.
export function copyProblems(videoDir, boards, files) {
  const problems = []
  const heard = heardIn(videoDir)
  const ids = reelIds(videoDir)
  for (const board of boards) {
    if (board.like && !ids.includes(board.like.reel)) problems.push(`${board.variant}: like names ${board.like.reel}, which is not in ${REELS_DIR}/`)
    for (const shot of heard.length ? board.shots : []) {
      for (const [field, text] of [['vo', shot.vo], ['super', shot.super], ['caption', shot.caption], ...shot.headlines.map(line => ['headline', line])]) {
        const run = copiedWords(text, heard)
        if (run) problems.push(`${board.variant}--${shot.id}: the ${field} says "${run}", as the video the user likes does. Take its shape, never its words: write the line anew`)
      }
    }
  }
  if (ids.length) for (const { name, file } of files) if (fromReel(videoDir, file)) problems.push(`${name} is taken from the video the user likes. It only shows the shape: use the user's own picture, sound or screen`)
  return problems
}
