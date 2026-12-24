import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { DRAFT_DIR, TAKES_DIR, VOICE_DIR } from './media.mjs'

// Lays the lines of a board with more than one speaker into one track, the scene. Each speaker reads all
// their lines in a take of their own, so left to themselves the lines have no order and no space between
// them: here they go in the script's order, the space between two set by the talk and every speaker as
// loud as the others.
//
// The scene is kept as voice-takes/scene-<key>.mp3 and .json, and each shot's part of it as
// voice/scene-<key>-<shot id>.mp3, the way a take and its cuts are, so what plays a take plays it: the
// animatic, the film, the subtitles and the export. key is a hash of all it is made from, so it is laid
// again, for free, only when a line, a take, the order or a pause changed. The draft voice's lines are
// laid the same way, all in draft-voice/.

// The quiet between the end of one line and the start of the next, in seconds: a quick answer when the
// speaker changes, a breath when the same person goes on. A line's pause sets its own, up to PAUSE_MOST.
export const ANSWER = 0.3
export const BREATH = 0.45
export const PAUSE_MOST = 5
export const gapBefore = (part, before) => part.pause ?? (!before ? 0 : before.speaker.id === part.speaker.id ? BREATH : ANSWER)

// planCuts leaves this much round a line when its words' times are not known.
const LEAD = 0.08
const TAIL = 0.15
// A line's words may start this late in its cut, or end this early before its end, at most: a word timed
// further in was heard wrong, and the cut's own edge counts.
const EDGE = 0.4
const LUFS = -16
const LAID = 1

const round3 = value => Math.round(value * 1000) / 1000

// Where every line goes. parts are the lines in play order, { shot, label, k, speaker, vo, spoken, pause,
// clip }, clip { file, from, to, words, lufs } the line's sound: a file and the seconds of it, its words
// timed from there. Returns each with start and end, where its clip lies in the scene, and from and to,
// where its words do.
export function layLines(parts) {
  let before = null
  return parts.map((part) => {
    const { clip } = part
    const long = clip.to - clip.from
    const first = clip.words?.[0]?.start
    const last = clip.words?.at(-1)?.end
    const speaks = Number.isFinite(first) && first >= 0 && first <= EDGE ? first : Math.min(LEAD, long / 4)
    const stops = Number.isFinite(last) && last <= long && last >= long - EDGE && last > speaks ? last : Math.max(speaks, long - Math.min(TAIL, long / 4))
    const gap = gapBefore(part, before)
    const start = before ? Math.max(0, before.to + gap - speaks) : gap
    const laid = { ...part, start: round3(start), end: round3(start + long), from: round3(start + speaks), to: round3(start + stops) }
    before = laid
    return laid
  })
}

// Each shot's part of the scene, in order: { shot, label, line, said, from, to, words, parts }. A shot is
// cut where its first line's clip starts, but never inside the line before.
function shotsOf(laid) {
  const shots = []
  for (const [index, part] of laid.entries()) {
    const before = laid[index - 1]
    if (!before || before.shot !== part.shot) {
      const from = before ? Math.min(part.from, Math.max(part.start, before.to + (part.from - before.to) * 0.6)) : 0
      if (shots.length) shots.at(-1).to = Math.min(before.end, from)
      shots.push({ shot: part.shot, label: part.label, from, parts: [] })
    }
    shots.at(-1).parts.push(part)
  }
  if (shots.length) shots.at(-1).to = laid.at(-1).end
  return shots.map(({ shot, label, from, to, parts }) => ({
    shot,
    label,
    line: parts.map(part => part.vo).join(' '),
    said: parts.map(part => part.spoken).join(' '),
    from: round3(from),
    to: round3(to),
    seconds: round3(to - from),
    words: parts.every(part => part.clip.words?.length) ? parts.flatMap(part => part.clip.words.map(word => ({ word: word.word, start: Math.max(0, round3(part.start + word.start - from)), end: Math.max(0, round3(part.start + word.end - from)) }))) : [],
    parts: parts.map(part => ({ k: part.k, speaker: part.speaker, said: part.spoken, from: round3(part.from - from), to: round3(part.to - from) })),
  }))
}

// The scene of these lines as a take of the board, in takeOf's shape: made now unless it is there. null
// with no line. about is what its record says of it: { variant, voice }.
export function layScene(videoDir, parts, { draft = false, ...about } = {}) {
  if (!parts.length) return null
  const [wholeDir, cutsDir] = draft ? [DRAFT_DIR, DRAFT_DIR] : [TAKES_DIR, VOICE_DIR]
  const key = createHash('sha256').update(JSON.stringify([LAID, parts.map(({ shot, k, speaker, vo, spoken, pause, clip }) => [shot, k, speaker.id, vo, spoken, pause, basename(clip.file), clip.from, clip.to, clip.words, clip.lufs])])).digest('hex').slice(0, 16)
  const name = `scene-${key}`
  const recordFile = join(videoDir, wholeDir, `${name}.json`)
  const kept = readScene(recordFile)
  const here = kept && [join(videoDir, wholeDir, kept.file), ...kept.lines.map(line => join(videoDir, cutsDir, line.file))].every(existsSync)
  const record = here ? kept : make()
  return {
    file: record.file,
    src: `${wholeDir}/${record.file}`,
    number: null,
    scene: true,
    variant: about.variant,
    voice: record.voice,
    seconds: record.seconds,
    created: record.created,
    took: null,
    cost: 0,
    by: 'words',
    note: null,
    warnings: [],
    words: null,
    lines: record.lines.map(line => ({ shot: line.shot, said: line.said, src: `${cutsDir}/${line.file}`, seconds: line.seconds, at: line.from, words: line.words, cut: null, parts: line.parts })),
  }

  function make() {
    const laid = layLines(parts)
    const shots = shotsOf(laid)
    for (const dir of new Set([wholeDir, cutsDir])) mkdirSync(join(videoDir, dir), { recursive: true })
    const work = mkdtempSync(join(tmpdir(), 'storyboard-scene-'))
    try {
      mix(laid, join(work, 'scene.wav'))
      const files = [{ to: join(videoDir, wholeDir, `${name}.mp3`), at: null }, ...shots.map(shot => ({ to: join(videoDir, cutsDir, `${name}-${shot.shot}.mp3`), at: shot }))]
      const made = files.map((_, index) => join(work, `${index}.mp3`))
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(work, 'scene.wav'), ...files.flatMap(({ at }, index) => ['-map', '0:a', ...(at ? ['-af', `atrim=${at.from}:${at.to},asetpts=N/SR/TB`] : []), '-b:a', '160k', made[index]])])
      // Written whole beside its place, then named, as two rounds may lay the same scene at once.
      files.forEach(({ to }, index) => {
        writeFileSync(`${to}.${process.pid}.tmp`, readFileSync(made[index]))
        renameSync(`${to}.${process.pid}.tmp`, to)
      })
      const record = { file: `${name}.mp3`, scene: true, ...about, cost: 0, seconds: laid.at(-1).end, lines: shots.map(shot => ({ ...shot, file: `${name}-${shot.shot}.mp3` })), created: new Date().toISOString() }
      writeFileSync(`${recordFile}.${process.pid}.tmp`, `${JSON.stringify(record, null, 2)}\n`)
      renameSync(`${recordFile}.${process.pid}.tmp`, recordFile)
      return record
    }
    finally {
      rmSync(work, { recursive: true, force: true })
    }
  }
}

function readScene(file) {
  try {
    const record = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(record?.lines) ? record : null
  }
  catch { return null }
}

// Every line's clip at its place, each take brought to the same loudness, with a limit on the peaks.
function mix(laid, out) {
  const files = [...new Set(laid.map(part => part.clip.file))]
  const lines = laid.map(({ clip, start }, index) => {
    const long = clip.to - clip.from
    const gain = Number.isFinite(clip.lufs) ? Math.max(-8, Math.min(8, LUFS - clip.lufs)) : 0
    return `[in${index}]atrim=${clip.from}:${clip.to},asetpts=N/SR/TB,aresample=48000,volume=${gain.toFixed(2)}dB,afade=t=in:d=0.008,afade=t=out:st=${Math.max(0, long - 0.02).toFixed(3)}:d=0.02,adelay=${Math.round(start * 48000)}S:all=1[line${index}]`
  })
  const splits = files.map((file, at) => {
    const own = laid.flatMap((part, index) => part.clip.file === file ? [index] : [])
    return `[${at}:a]aformat=channel_layouts=mono,asplit=${own.length}${own.map(index => `[in${index}]`).join('')}`
  })
  const filter = [...splits, ...lines, `${laid.map((_, index) => `[line${index}]`).join('')}amix=inputs=${laid.length}:duration=longest:normalize=0,alimiter=limit=0.84:level=disabled:latency=1[out]`].join(';')
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...files.flatMap(file => ['-i', file]), '-filter_complex', filter, '-map', '[out]', '-ar', '48000', '-ac', '1', out])
}
