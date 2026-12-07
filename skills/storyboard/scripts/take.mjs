import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

// How voice.mjs cuts one take of a board's whole voice-over into a clip per line. The voice model
// reads every line in one go, so the lines share one tone, pace and level; the breaks between them
// are pauses in that one recording. A breath inside a line can be longer than the pause between two
// lines, so the longest pauses alone are not the breaks: each break is the pause nearest where it
// should fall by the share of the characters before it, preferring longer pauses.

// A pause is quieter than PAUSE_DB for at least PAUSE_SECONDS. Measured on a real Gemini take, whose
// pauses between lines ran 0.4 to 0.6 s and whose breaths inside a line up to 0.45 s.
const PAUSE_DB = -38
const PAUSE_SECONDS = 0.12
// The fallback looks for a silence this short, the gap between two words, near where a break falls.
const GAP_SECONDS = 0.05
// A cut starts LEAD before its first word and ends at the middle of the pause after its line, at
// most TAIL after its last word: a short natural tail.
const LEAD = 0.08
const TAIL = 0.15
// A cut is far off when its length misses its share of the take by more than both of these.
const OFF_SECONDS = 1
const OFF_SHARE = 0.5

export function audioSeconds(file) {
  return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim())
}

// Every pause in an audio file, as ffmpeg's silencedetect hears it: { start, end } in seconds.
export function pausesIn(file, seconds, min = PAUSE_SECONDS) {
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', `silencedetect=noise=${PAUSE_DB}dB:d=${min}`, '-f', 'null', '-'], { encoding: 'utf8' })
  const starts = [...stderr.matchAll(/silence_start: (-?[\d.]+)/g)].map(match => Math.max(0, Number(match[1])))
  const ends = [...stderr.matchAll(/silence_end: ([\d.]+)/g)].map(match => Number(match[1]))
  return starts.map((start, index) => ({ start, end: Math.min(seconds, ends[index] ?? seconds) }))
}

const middle = pause => (pause.start + pause.end) / 2

// Where each break between lines should fall, in seconds: the share of the characters before it.
function expectedBreaks(sizes, seconds) {
  const total = sizes.reduce((sum, size) => sum + size, 0)
  let before = 0
  return sizes.slice(0, -1).map((size) => {
    before += size
    return before / total * seconds
  })
}

// The breaks between n lines: n - 1 pauses, in order, that together sit nearest where the breaks
// should fall, each pause's length counting for it. A small dynamic programme over the pauses. null
// when there are fewer pauses than breaks.
export function placeBreaks(pauses, sizes, seconds) {
  const expected = expectedBreaks(sizes, seconds)
  const need = expected.length
  if (pauses.length < need) return null
  const cost = (pause, at) => Math.abs(middle(pause) - at) - 2 * (pause.end - pause.start)
  // best[i][j]: the lowest cost of the first j breaks among the first i pauses.
  const best = Array.from({ length: pauses.length + 1 }, () => new Array(need + 1).fill(Infinity))
  const took = Array.from({ length: pauses.length + 1 }, () => new Array(need + 1).fill(false))
  for (const row of best) row[0] = 0
  for (let i = 1; i <= pauses.length; i++) {
    for (let j = 1; j <= need; j++) {
      const skip = best[i - 1][j]
      const take = best[i - 1][j - 1] + cost(pauses[i - 1], expected[j - 1])
      took[i][j] = take < skip
      best[i][j] = Math.min(take, skip)
    }
  }
  const breaks = []
  for (let i = pauses.length, j = need; j > 0; i--) {
    if (took[i][j]) {
      breaks.unshift(pauses[i - 1])
      j--
    }
  }
  return breaks
}

// The fallback: each break where the share of the characters puts it, moved into the nearest silence
// between words within a second, at least SHORTEST after the break before it.
const SHORTEST = 0.3
function shareBreaks(gaps, sizes, seconds) {
  let after = 0
  return expectedBreaks(sizes, seconds).map((at) => {
    const near = gaps.filter(gap => middle(gap) >= after + SHORTEST && Math.abs(middle(gap) - at) <= 1).sort((a, b) => Math.abs(middle(a) - at) - Math.abs(middle(b) - at))[0]
    const exact = Math.max(at, after + SHORTEST)
    const pause = near ?? { start: exact, end: exact }
    after = middle(pause)
    return pause
  })
}

// Each line's cut from its breaks: { from, to } in seconds of the take. speech is where the first
// word starts and the last ends.
function cutsAt(breaks, speech, seconds) {
  return Array.from({ length: breaks.length + 1 }, (_, index) => {
    const before = breaks[index - 1]
    const after = breaks[index]
    const first = before ? before.end : speech.start
    const last = after ? after.start : speech.end
    const from = Math.max(before ? middle(before) : 0, first - LEAD)
    const to = Math.min(after ? middle(after) : seconds, last + TAIL)
    return { from: round(from), to: round(to) }
  })
}

const round = value => Math.round(value * 1000) / 1000

// The lengths that are far off their share of the take, by line index.
function farOff(cuts, sizes, seconds) {
  const total = sizes.reduce((sum, size) => sum + size, 0)
  return cuts.map((cut, index) => {
    const expected = sizes[index] / total * seconds
    const off = Math.abs(cut.to - cut.from - expected)
    return off > OFF_SECONDS && off > OFF_SHARE * expected ? index : -1
  }).filter(index => index >= 0)
}

// How to cut a take of lines, sizes their lengths in characters: { cuts, by, note, expected }. by is
// 'pauses' when the pauses between lines were found, or 'share' when there were fewer pauses than
// breaks or a cut's length was far off its share, and the take was cut by the share of the characters
// instead, inside the nearest silences; note says so in words. expected is each line's share of the
// take in seconds.
export function planCuts(file, sizes) {
  const seconds = audioSeconds(file)
  const total = sizes.reduce((sum, size) => sum + size, 0)
  const expected = sizes.map(size => round(size / total * seconds))
  const all = pausesIn(file, seconds)
  const lead = all.find(pause => pause.start <= 0.01)
  const tail = all.find(pause => pause.end >= seconds - 0.01 && pause !== lead)
  const speech = { start: lead ? lead.end : 0, end: tail ? tail.start : seconds }
  const inner = all.filter(pause => pause !== lead && pause !== tail)
  const breaks = sizes.length > 1 ? placeBreaks(inner, sizes, seconds) : []
  const cuts = breaks ? cutsAt(breaks, speech, seconds) : null
  const off = cuts ? farOff(cuts, sizes, seconds) : []
  if (cuts && !off.length) return { cuts, by: 'pauses', note: null, expected }
  const gaps = pausesIn(file, seconds, GAP_SECONDS).filter(pause => pause.start > speech.start && pause.end < speech.end)
  const why = cuts
    ? `line ${off.map(index => index + 1).join(' and ')} came out far from ${off.length === 1 ? 'its' : 'their'} share of the take`
    : `the take has ${inner.length} ${inner.length === 1 ? 'pause' : 'pauses'} for ${sizes.length - 1} ${sizes.length === 2 ? 'break' : 'breaks'} between lines`
  return { cuts: cutsAt(shareBreaks(gaps, sizes, seconds), speech, seconds), by: 'share', note: `Cut by each line's share of the words, since ${why}. Listen to each line.`, expected }
}

// What a speech-to-text model on this Mac hears in each cut, to check it holds its own line: whisper.cpp's
// whisper-cli with a model from WHISPER_MODEL or ~/models/ggml-small.bin. null when either is missing,
// so a Mac without them cuts the same, unchecked.
export function hearCuts(files) {
  const model = process.env.WHISPER_MODEL || join(homedir(), 'models', 'ggml-small.bin')
  if (!existsSync(model) || spawnSync('whisper-cli', ['--help'], { stdio: 'ignore' }).error) return null
  const work = mkdtempSync(join(tmpdir(), 'voice-check-'))
  try {
    return files.map((file, index) => {
      const wav = join(work, `${index}.wav`)
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-ar', '16000', '-ac', '1', wav])
      const run = spawnSync('whisper-cli', ['-m', model, '-f', wav, '-l', 'auto', '-nt', '-np', '-otxt', '-of', join(work, String(index))], { encoding: 'utf8' })
      return run.status === 0 && existsSync(join(work, `${index}.txt`)) ? readFileSync(join(work, `${index}.txt`), 'utf8').replace(/\s+/g, ' ').trim() : null
    })
  }
  finally {
    rmSync(work, { recursive: true, force: true })
  }
}

// The letter pairs of a text, its words run together: "On a clock" gives on, na, ac, cl, lo, oc, ck.
function pairsOf(text) {
  const letters = String(text).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036F]/g, '').replace(/[^\p{L}\p{N}]+/gu, '')
  return Array.from({ length: Math.max(0, letters.length - 1) }, (_, index) => letters.slice(index, index + 2))
}

// How well what was heard matches a line, 0 to 1: the share of letter pairs they have in common. A
// misheard word keeps most of its letters ("Ana clocks in" heard as "On o'clock's end" is 0.68), while
// another line, or two lines in one cut, shares few.
export function heardMatch(line, heard) {
  const said = pairsOf(line)
  const left = pairsOf(heard)
  const total = said.length + left.length
  let common = 0
  for (const pair of said) {
    const at = left.indexOf(pair)
    if (at >= 0) {
      common++
      left.splice(at, 1)
    }
  }
  return total ? 2 * common / total : 0
}
