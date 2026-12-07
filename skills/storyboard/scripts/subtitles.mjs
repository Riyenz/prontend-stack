import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { TAKES_DIR } from './media.mjs'
import { alike, bare, hearTake } from './take.mjs'

// Subtitles that follow the voice: the narrator's words on the film's timeline, a phrase of up to 3
// words at a time in the picture, the word being said marked, for reels watched with the sound off at
// first. They run through the whole voice-over, unless the brief says "Subtitles: off", and pause
// where the picture says the words already: a shot whose headline says its line, the logo beat and
// the end card; a shot's "subtitles": false turns them off on it too. The studio draws them in the
// animatic's frame, and export burns in the track as it is:
//
//   { on, chunks: [{ start, end, over, words: [{ text, start, end }] }] }   in seconds on the film's timeline
//
// over is what the phrase sits on, 'footage' or 'motion': white type over footage, dark type on a
// white pill over motion graphics. The words are the line as written, never as the Say as list
// respells it for the voice, timed from the words heard in the take that plays.

export const MAX_WORDS = 3
// A gap between two words this long is a pause to break at.
const PAUSE = 0.15
// A phrase stays up this long after its last word, unless the next one comes sooner.
const TAIL = 0.45
// English and Tagalog words that lean on the word after them, so a phrase never ends on one.
const LEANING = new Set(['a', 'an', 'the', 'this', 'that', 'these', 'those', 'which', 'what', 'each', 'every', 'no', 'of', 'to', 'in', 'on', 'at', 'for', 'and', 'or', 'but', 'with', 'from', 'by', 'your', 'my', 'our', 'their', 'its', 'his', 'her', 'ang', 'ng', 'sa', 'mga', 'si', 'ni', 'kay', 'o'])

const round = value => Math.round(value * 1000) / 1000

// The words of a line as written, its punctuation kept: "Pro: ₱349 a month." gives Pro:, ₱349, a, month.
export const writtenWords = line => String(line ?? '').split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word))

// Which heard words each written word is, by a global alignment of the two lists: [from, to],
// indexes into heard, or null. A written word may be heard in two or three pieces, as "nasa" heard
// "na sa" or "ClockTap" heard "clock top", so a word matches the run of heard words it is most alike.
function matchWritten(written, heard) {
  const SKIP = -0.4
  const PIECES = 3
  const score = Array.from({ length: written.length + 1 }, (_, i) => Array.from({ length: heard.length + 1 }, (_, j) => (i + j) * SKIP))
  const move = Array.from({ length: written.length + 1 }, (_, i) => Array.from({ length: heard.length + 1 }, (_, j) => (i ? 'written' : j ? 'heard' : null)))
  for (let i = 1; i <= written.length; i++) {
    for (let j = 1; j <= heard.length; j++) {
      score[i][j] = score[i - 1][j] + SKIP
      move[i][j] = 'written'
      if (score[i][j - 1] + SKIP > score[i][j]) [score[i][j], move[i][j]] = [score[i][j - 1] + SKIP, 'heard']
      // Pieces only while each one makes the word spelt more as written, and at least half alike.
      for (let pieces = 1, before = 0; pieces <= Math.min(PIECES, j); pieces++) {
        const like = alike(written[i - 1], heard.slice(j - pieces, j).join(''))
        if (pieces > 1 && (like < 0.5 || like <= before)) break
        before = like
        const total = score[i - 1][j - pieces] + 2 * like - 1 - (pieces - 1) * 0.05
        if (total > score[i][j]) [score[i][j], move[i][j]] = [total, pieces]
      }
    }
  }
  const match = new Array(written.length).fill(null)
  for (let i = written.length, j = heard.length; i > 0 || j > 0;) {
    const how = move[i][j]
    if (how === 'written') i--
    else if (how === 'heard') j--
    else {
      match[i - 1] = [j - how, j - 1]
      i--
      j -= how
    }
  }
  return match
}

// Times the words of a written line from the words heard in its cut, [{ word, start, end }] in
// seconds. Each written word takes the time of the heard words it matches, and any heard words after
// them that match nothing, as a word heard in pieces; a run of written words that matches nothing,
// such as ₱349 said as "three forty-nine", shares the time of the words heard between its neighbours,
// or with none, the time of its neighbour, or before the first word heard, a word missed at the start.
// [{ text, start, end }], or null when nothing of the line was heard.
const MISSED_WORD = 0.3
export function timeWritten(line, heard) {
  const written = writtenWords(line)
  if (!written.length || !heard?.length) return null
  const match = matchWritten(written.map(bare), heard.map(item => bare(item.word)))
  if (match.every(at => !at)) return null
  const timed = written.map((text, index) => ({ text, at: match[index] }))
  // A matched word runs on over the unmatched heard words up to the next written word's match, and
  // the last over every word heard after it.
  timed.forEach((word, index) => {
    if (!word.at) return
    const next = timed[index + 1]
    word.start = heard[word.at[0]].start
    word.end = heard[!next ? heard.length - 1 : next.at ? next.at[0] - 1 : word.at[1]].end
  })
  for (let index = 0; index < timed.length;) {
    if (timed[index].at) {
      index++
      continue
    }
    let last = index
    while (last + 1 < timed.length && !timed[last + 1].at) last++
    let first = index
    const before = timed[index - 1]
    const after = timed[last + 1]
    const fromAt = before ? before.at[1] + 1 : 0
    const toAt = after ? after.at[0] - 1 : heard.length - 1
    let from = fromAt <= toAt ? heard[fromAt].start : before ? before.end : Math.max(0, after.start - MISSED_WORD * (last - index + 1))
    const to = fromAt <= toAt ? heard[toAt].end : after ? after.start : before.end + MISSED_WORD * (last - index + 1)
    // No time between its neighbours: the run shares the time of the word before it.
    if (to - from < 0.05 && before) {
      first = index - 1
      from = before.start
    }
    const each = Math.max(0, to - from) / (last - first + 1)
    for (let at = first; at <= last; at++) {
      timed[at].start = from + each * (at - first)
      timed[at].end = from + each * (at - first + 1)
    }
    index = last + 1
  }
  return timed.map(({ text, start, end }) => ({ text, start: round(start), end: round(Math.max(start, end)) }))
}

// A line's words in phrases of up to MAX_WORDS, broken where the voice pauses or the line's
// punctuation does, else before a word that leans on the next, never after one, and one word alone
// only when it is long: the cheapest split of all, each phrase costing for what it breaks.
export function phrasesOf(words) {
  const count = words.length
  const pauseAfter = index => index < count - 1 && words[index + 1].start - words[index].end >= PAUSE
  const stopAfter = index => /[,.;:?!…]["”’)]*$/.test(words[index].text)
  const leans = index => LEANING.has(bare(words[index].text))
  const cost = (from, to) => {
    let total = 1
    if (to - from === 1 && count > 1) total += bare(words[from].text).length >= 8 ? 1 : 4
    if (to < count) total += pauseAfter(to - 1) || stopAfter(to - 1) ? 0 : leans(to) ? 2 : 3
    if (to < count && leans(to - 1)) total += 5
    for (let at = from; at < to - 1; at++) total += (pauseAfter(at) ? 6 : 0) + (stopAfter(at) ? 4 : 0)
    return total
  }
  const best = [0]
  const back = [0]
  for (let to = 1; to <= count; to++) {
    best[to] = Infinity
    for (let from = Math.max(0, to - MAX_WORDS); from < to; from++) {
      const total = best[from] + cost(from, to)
      if (total < best[to]) {
        best[to] = total
        back[to] = from
      }
    }
  }
  const phrases = []
  for (let to = count; to > 0; to = back[to]) phrases.unshift(words.slice(back[to], to))
  return phrases
}

// Whether a shot's headline says its line: most of the line's words are in it.
function headlineSays(headline, line) {
  const said = new Set(writtenWords(headline).map(bare))
  const own = writtenWords(line).map(bare)
  if (!own.length || !said.size) return false
  return own.filter(word => said.has(word)).length / own.length >= 0.75
}

// The shots whose picture says the words itself, a card: the logo beat and the end card, by their
// part, or with no parts, the last shot, as the checks take it.
export function cardsOf(shots) {
  const parted = shots.some(shot => shot.part)
  return new Set(shots.filter((shot, index) => parted ? ['logo', 'end'].includes(shot.part) : index === shots.length - 1))
}

// Whether a shot shows subtitles: 'shown'; 'off', turned off on the shot; 'card', the logo beat or the
// end card, which say the words themselves; 'headline', its headline says the line already;
// 'unheard', no word times for its line yet; or null, no narrator line.
export function subtitleState(shot, { card = false } = {}) {
  if (!shot.vo) return null
  if (shot.subtitles === false) return 'off'
  if (card) return 'card'
  if (shot.super && headlineSays(shot.super, shot.vo)) return 'headline'
  return shot.voice?.words?.length ? 'shown' : 'unheard'
}

// The board's subtitle track. shots are its timed shots in play order, each with in, kind, part, vo,
// super, subtitles and voice, the line's cut with its words heard, timed from the cut's start: each
// word goes onto the film's timeline at its shot's start plus its time in the cut, as the studio plays
// a cut with its shot. A phrase starts on its first word and stays TAIL after its last, and ends where
// the next starts, even inside its last word, as a line that runs on into the next shot's.
export function subtitleTrack(shots, { on = false, total = Infinity } = {}) {
  const cards = cardsOf(shots)
  const phrases = []
  for (const shot of shots) {
    if (subtitleState(shot, { card: cards.has(shot) }) !== 'shown') continue
    const words = timeWritten(shot.vo, shot.voice.words)
    if (!words) continue
    const over = shot.kind === 'motion' ? 'motion' : 'footage'
    for (const phrase of phrasesOf(words)) phrases.push({ over, words: phrase.map(word => ({ text: word.text, start: round(shot.in + word.start), end: round(shot.in + word.end) })) })
  }
  phrases.sort((a, b) => a.words[0].start - b.words[0].start)
  const chunks = phrases.map(({ over, words }, index) => {
    const next = phrases[index + 1]?.words[0].start ?? Infinity
    const last = words[words.length - 1].end
    return { start: words[0].start, end: round(Math.min(next, Math.max(last, Math.min(last + TAIL, total)))), over, words }
  })
  return { on, chunks }
}

// Where subtitles sit on a frame [width, height], in pixels: { x, y, w, h }, room for two lines of
// 76 px type on a frame 1080 wide, the text centred in it. On a 9:16 reel, at 1080 x 1920: centred on
// x 540, 720 px wide, so clear of the buttons at the right from x 900, its middle at y 1420, 74% down,
// and its foot above the bottom bar, as the published reels set them; scaled for other 9:16 sizes. Other
// shapes keep a tenth of the width at each side and their foot 8% above the bottom.
export function subtitleBox([width, height]) {
  const scale = width / 1080
  const h = Math.round(170 * scale)
  if (Math.abs(width / height - 9 / 16) < 0.01) return { x: Math.round(180 * scale), y: Math.round(1335 * scale), w: Math.round(720 * scale), h }
  return { x: Math.round(width * 0.1), y: Math.round(height * 0.92) - h, w: Math.round(width * 0.8), h }
}

// The box in percent of the frame, for the studio.
export function subtitleBoxShown(size) {
  const box = subtitleBox(size)
  const percent = (value, whole) => Math.round(value / whole * 10000) / 100
  return { x: percent(box.x, size[0]), y: percent(box.y, size[1]), w: percent(box.w, size[0]), h: percent(box.h, size[1]) }
}

// A take cut by hand has no word times of its own. Its words are heard once from the whole take, on
// this Mac with whisper-cli, which costs nothing, and kept in voice-takes/words/<take>.json; each line
// then has the words inside its cut, timed from the cut's start. The take as it was when every line
// has its words or nothing can hear it. hear is take.mjs's hearTake.
export function handCutWords(videoDir, take, hear = hearTake) {
  if (!take?.lines.some(line => line.cut && !line.words.length)) return take
  const kept = join(videoDir, TAKES_DIR, 'words', take.file.replace(/\.mp3$/, '.json'))
  let words = null
  try { words = JSON.parse(readFileSync(kept, 'utf8')).words }
  catch {}
  if (!Array.isArray(words)) {
    const heard = hear(join(videoDir, take.src))
    if (!heard) return take
    words = heard.words
    mkdirSync(dirname(kept), { recursive: true })
    writeFileSync(`${kept}.tmp`, `${JSON.stringify({ take: take.file, by: heard.by, words }, null, 2)}\n`)
    renameSync(`${kept}.tmp`, kept)
  }
  const within = ({ from, to }) => words.filter(item => item.start >= from - 0.05 && item.start < to).map(item => ({ word: item.word, start: round(Math.max(0, item.start - from)), end: round(Math.max(0, item.end - from)) }))
  return { ...take, lines: take.lines.map(line => line.cut && !line.words.length ? { ...line, words: within(line.cut) } : line) }
}
