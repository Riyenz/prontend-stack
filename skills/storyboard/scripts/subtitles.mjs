import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { alignerMissing, byLine, FITTED, INSTALL, placeWords, saidWords, timeHeard } from './align.mjs'
import { TAKES_DIR, VOICE_DIR } from './media.mjs'
import { alike, audioSeconds, bare, cutsInSpeech, cutStart, hearTake, planCuts, wordsInCut } from './take.mjs'

// Subtitles that follow the voice: the narrator's words on the film's timeline, a phrase of up to 3
// words at a time in the picture, the word being said marked, for reels watched with the sound off at
// first. They run through the whole voice-over, unless the brief says "Subtitles: off", and pause
// only where the picture says the words already, the logo beat and the end card; a shot's
// "subtitles": false turns them off on it too. A headline that says the same words leaves them on: the
// headline is the key words, the subtitles the whole line. The studio draws them in the animatic's
// frame, and export burns in the track as it is:
//
//   { on, chunks: [{ start, end, over, words: [{ text, start, end }] }] }   in seconds on the film's timeline
//
// over is what the phrase sits on, 'footage' or 'motion': white type over footage, dark type on a
// white pill over motion graphics. The words are the line as written, never as the Say as list
// respells it for the voice, timed from the words heard in the take that plays.

export const MAX_WORDS = 3
// A gap between two words this long is a pause to break at.
const PAUSE = 0.15
// The track's lead, the one place the animatic and the film take it from: a phrase shows PHRASE_LEAD
// before its first word sounds, so the eye is on it as the word is said, and the word being said is
// marked WORD_LEAD before it starts, as it starts.
export const PHRASE_LEAD = 0.1
export const WORD_LEAD = 0
// A phrase leaves TAIL after its last word, or when the next one comes, if sooner; when the next
// comes within BLANK of that, it stays until then, rather than blink off and on.
const TAIL = 0.3
const BLANK = 0.2
// English and Tagalog words that lean on the word after them, so a phrase never ends on one.
const LEANING = new Set(['a', 'an', 'the', 'this', 'that', 'these', 'those', 'which', 'what', 'each', 'every', 'no', 'of', 'to', 'in', 'on', 'at', 'for', 'and', 'or', 'but', 'with', 'from', 'by', 'your', 'my', 'our', 'their', 'its', 'his', 'her', 'ang', 'ng', 'sa', 'mga', 'si', 'ni', 'kay', 'o'])

const round = value => Math.round(value * 1000) / 1000

// The words of a line as written, its punctuation kept: "Pro: ₱349 a month." gives Pro:, ₱349, a, month.
export const writtenWords = line => String(line ?? '').split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word))

// Which heard words each written word is, by a global alignment of the two lists: [from, to],
// indexes into heard, or null. A written word may be heard in two or three pieces, as "nasa" heard
// "na sa" or "Acme" heard "ack me", so a word matches the run of heard words it is most alike.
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
    let to = fromAt <= toAt ? heard[toAt].end : after ? after.start : before.end + MISSED_WORD * (last - index + 1)
    let end = last
    // No word heard of its own: heard run together with a neighbour, as "nasa biyahe" heard
    // "nasubiahi", when the neighbour's heard words are spelt more as written with the run joined to
    // it; else with no time between its neighbours, with the word before it. It then shares that
    // neighbour's time.
    const joined = (words, at) => alike(words.map(item => bare(item.text)).join(''), heard.slice(at[0], at[1] + 1).map(item => bare(item.word)).join(''))
    const run = timed.slice(index, last + 1)
    const withBefore = fromAt > toAt && before && joined([before, ...run], before.at) > joined([before], before.at)
    if (!withBefore && fromAt > toAt && after && joined([...run, after], after.at) > joined([after], after.at)) {
      end = last + 1
      from = after.start
      to = after.end
    }
    else if (withBefore || to - from < 0.05 && before) {
      first = index - 1
      from = before.start
      if (withBefore) to = before.end
    }
    // Shared by letters, as each word takes about as long as it is spelt.
    const letters = timed.slice(first, end + 1).map(item => Math.max(1, bare(item.text).length))
    const total = letters.reduce((sum, count) => sum + count, 0)
    let at = from
    for (let word = first; word <= end; word++) {
      timed[word].start = at
      at += Math.max(0, to - from) * letters[word - first] / total
      timed[word].end = at
    }
    index = end + 1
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

// The shots whose picture says the words itself, a card: the logo beat and the end card, by their
// part, or with no parts, the last shot, as the checks take it.
export function cardsOf(shots) {
  const parted = shots.some(shot => shot.part)
  return new Set(shots.filter((shot, index) => parted ? ['logo', 'end'].includes(shot.part) : index === shots.length - 1))
}

// Whether a shot shows subtitles: 'shown'; 'off', turned off on the shot; 'card', the logo beat or the
// end card, which say the words themselves; 'unheard', no word times for its line yet; or null, no
// narrator line.
export function subtitleState(shot, { card = false } = {}) {
  if (!shot.vo) return null
  if (shot.subtitles === false) return 'off'
  if (card) return 'card'
  return shot.voice?.words?.length ? 'shown' : 'unheard'
}

// A shot's line in the phrases its subtitles show, each a list of the line's words as written,
// { text, start, end } timed from the shot's start; none while no take gives the line's words times.
export function linePhrases(shot) {
  const words = shot.vo ? timeWritten(shot.vo, shot.voice?.words) : null
  if (!words) return []
  // Two people never share a phrase.
  let at = 0
  return (shot.lines ?? [shot]).flatMap(line => phrasesOf(words.slice(at, at += writtenWords(line.vo).length)))
}

// The board's subtitle track. shots are its timed shots in play order, each with in, kind, part, vo,
// super, subtitles, voiceStale and voice, the line's cut with at, where it starts in the take, and its
// words heard, timed from the cut's start. Each word goes onto the film's timeline where the film lays
// its line: a take that says the board's words is laid whole, its first line on its shot, so every
// line sounds where it was read, which is not its shot's start until the shots are fitted to the voice;
// else, or byLine (voiceTimes), each cut starts with its shot. A phrase starts PHRASE_LEAD before its first word and leaves TAIL
// after its last, and ends where the next starts, even inside its last word, as a line that runs on
// into the next shot's. A word's start is when it is marked as said, WORD_LEAD before it sounds.
export function subtitleTrack(shots, { on = false, total = Infinity, byLine = false } = {}) {
  const cards = cardsOf(shots)
  const speaking = shots.filter(shot => shot.vo)
  const whole = !byLine && speaking.length && speaking.every(shot => !shot.voiceStale && typeof shot.voice?.at === 'number')
  const lineAt = shot => whole ? speaking[0].in - speaking[0].voice.at + shot.voice.at : shot.in
  const phrases = []
  for (const shot of shots) {
    if (subtitleState(shot, { card: cards.has(shot) }) !== 'shown') continue
    const over = shot.kind === 'motion' ? 'motion' : 'footage'
    const at = lineAt(shot)
    for (const phrase of linePhrases(shot)) phrases.push({ over, words: phrase.map(word => ({ text: word.text, start: round(Math.max(0, at + word.start - WORD_LEAD)), end: round(at + word.end) })) })
  }
  phrases.sort((a, b) => a.words[0].start - b.words[0].start)
  // Never before the phrase before has marked its last word for half of it, so a short word said
  // right before the next phrase still shows as said.
  const starts = phrases.map(({ words }, index) => {
    const before = phrases[index - 1]?.words.at(-1)
    const seen = before ? (before.start + before.end) / 2 : 0
    return round(Math.max(0, Math.min(words[0].start, Math.max(words[0].start + WORD_LEAD - PHRASE_LEAD, seen))))
  })
  const chunks = phrases.map(({ over, words }, index) => {
    const next = starts[index + 1] ?? Infinity
    const last = words[words.length - 1].end
    const leave = Math.max(last, Math.min(last + TAIL, total))
    return { start: starts[index], end: round(next - leave < BLANK ? next : leave), over, words }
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
// then has the words inside its cut, timed from the cut's start. A cut's record says where it was
// cut, but the cut was trimmed of its silence after, so where it starts is found by its sound
// (take.mjs's cutStart) once, and kept there too, by the cut's file. The words are then timed from the
// take's sound, once, each line placed inside its cut (align.mjs), and marked fitted. The take as it
// was when every line has its words or nothing can hear it. hear is take.mjs's hearTake, place its
// cutStart.
export function handCutWords(videoDir, take, hear = hearTake, place = cutStart) {
  if (!take?.lines.some(line => line.cut && !line.words.length)) return take
  const kept = join(videoDir, TAKES_DIR, 'words', take.file.replace(/\.mp3$/, '.json'))
  let record = null
  try { record = JSON.parse(readFileSync(kept, 'utf8')) }
  catch {}
  let changed = false
  if (!Array.isArray(record?.words)) {
    const heard = hear(join(videoDir, take.src))
    if (!heard) return take
    record = { take: take.file, by: heard.by, words: heard.words }
    changed = true
  }
  const starts = { ...record.starts }
  const spans = take.lines.filter(line => line.cut && !line.words.length).map((line) => {
    const file = line.src.split('/').pop()
    if (typeof starts[file] !== 'number') {
      let found = null
      try { found = place(join(videoDir, take.src), join(videoDir, line.src), line.cut) }
      catch {}
      if (typeof found === 'number') [starts[file], changed] = [found, true]
    }
    const from = starts[file] ?? line.cut.from
    return { line, from, to: from + (line.seconds ?? line.cut.to - line.cut.from) }
  })
  if (record.fitted !== FITTED) {
    const timed = timeLines(join(videoDir, take.src), record.words, spans)
    if (timed) [record, changed] = [{ ...record, fitted: FITTED, words: timed }, true]
  }
  const own = new Map(spans.map(span => [span.line, span]))
  const lines = take.lines.map(line => own.has(line) ? { ...line, words: wordsInCut(record.words, own.get(line)) } : line)
  if (changed) {
    mkdirSync(dirname(kept), { recursive: true })
    writeJson(kept, { ...record, starts })
  }
  return { ...take, lines }
}

// The words heard over a whole take, timed from its sound: each span's line placed inside it, and the
// words heard matched to the lines' words in the order they are said; as they were when a line has
// too few words heard surely to place, as in silence. null when this Mac cannot place them or the
// aligner fails, and they stay as they were, to be timed on a later build.
function timeLines(file, words, spans) {
  let placed = null
  try { placed = placeWords(file, spans.map(({ line, from, to }) => ({ words: saidWords(line.said), from, to }))) }
  catch {}
  if (!placed) return null
  if (placed.includes(null)) return words
  return timeHeard(words, spans.map((span, index) => ({ from: span.from, words: placed[index] })).sort((a, b) => a.from - b.from).flatMap(span => span.words))
}

// The word times of takes voice.mjs made before they were timed from the take's sound (align.mjs),
// timed once on the next build, for nothing: the lines as said placed on the whole take, and each
// line's words, as heard and timed from its cut's start, timed from its own said words, inside its
// cut. The words stay as they were heard and in their lines; only their times change, and not at all
// when too few words of the take are heard surely to place, as in silence. A take cut by hand is
// timed by handCutWords. A line's cut that goes through speech, starting or ending inside a word,
// after its first word starts or in a line either side, as voice.mjs cut before it cut at the words
// placed on the sound, is cut again from the take, at the pause between its lines, and the take
// itself kept. Returns a line for
// each take whose lines it cut again, for each it could not time, which keeps its words as they were,
// and one when this Mac cannot place words, with how to set it up.
export function refitTakes(videoDir) {
  const dir = join(videoDir, TAKES_DIR)
  const records = (folder, test) => existsSync(folder)
    ? readdirSync(folder).filter(file => file.endsWith('.json')).flatMap((name) => {
        try {
          const record = JSON.parse(readFileSync(join(folder, name), 'utf8'))
          return test(record) ? [{ name, record }] : []
        }
        catch { return [] }
      })
    : []
  const takes = records(dir, record => record?.words?.by && record.words.fitted !== FITTED && Array.isArray(record.lines) && existsSync(join(dir, String(record.file)))
    && record.lines.some(line => line.words?.length) && record.lines.every(line => !line.words?.length || (typeof line.from === 'number' && typeof line.to === 'number')))
  const handCut = records(join(dir, 'words'), record => Array.isArray(record?.words) && record.words.length && record.fitted !== FITTED)
  if (!takes.length && !handCut.length) return []
  const missing = alignerMissing()
  if (missing) return [`voice: the subtitles follow the words as heard, up to half a second off, since the word aligner ${missing}. Install it once, for free: ${INSTALL}`]
  const problems = []
  for (const { name, record } of takes) {
    try {
      const takeFile = join(dir, record.file)
      const said = record.lines.map(line => line.said)
      const [placed] = placeWords(takeFile, [{ words: said.flatMap(saidWords) }])
      const own = placed && byLine(placed, said)
      // Each line's words heard, timed from its own words said, in seconds of the take.
      const timed = record.lines.map((line, index) => placed && line.words?.length ? timeHeard(line.words, own[index]) : null)
      const through = placed ? cutsInSpeech(takeFile, own, record.lines) : []
      const plan = through.some(items => items.length) ? planCuts(takeFile, said, placed) : null
      // A cut again holds the words heard that sound in it, a word heard in the cut before it too: every
      // word heard, timed from all the words said.
      const whole = plan && timeHeard(record.lines.flatMap(line => line.words ?? []), placed)
      const recut = []
      const lines = record.lines.map((line, index) => {
        if (plan && through[index].length) {
          const cut = plan.cuts[index]
          const file = join(videoDir, VOICE_DIR, line.file)
          const fresh = file.replace(/\.mp3$/, '.cutting.mp3')
          execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', takeFile, '-af', `atrim=${cut.from}:${cut.to},asetpts=N/SR/TB`, '-b:a', '160k', fresh])
          renameSync(fresh, file)
          recut.push(line.shot)
          const words = wordsInCut(whole, cut)
          return { ...line, ...cut, seconds: Math.round(audioSeconds(file) * 1000) / 1000, ...(line.words ? { heard: words.length ? words.map(item => item.word).join(' ') : null, words } : {}) }
        }
        if (!timed[index]) return line
        const length = line.to - line.from
        const inCut = time => Math.round(Math.min(length, Math.max(0, time - line.from)) * 100) / 100
        return { ...line, words: timed[index].map(item => ({ ...item, start: inCut(item.start), end: inCut(item.end) })) }
      })
      writeJson(join(dir, name), { ...record, ...(plan ? { cut: plan.by, note: plan.note } : {}), words: { ...record.words, fitted: FITTED }, lines })
      if (recut.length) problems.push(`voice: ${record.file} was cut through a word, so ${recut.length === 1 ? `shot ${recut[0]}'s line was` : `the lines of shots ${recut.slice(0, -1).join(', ')} and ${recut.at(-1)} were`} cut again at the pause between lines, from the take, for free. Listen to ${recut.length === 1 ? 'it' : 'them'}.`)
    }
    catch (error) { problems.push(`voice: ${record.file}'s word times could not be timed from its sound, so they stay as heard: ${error.message}`) }
  }
  return problems
}

function writeJson(file, value) {
  writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`)
  renameSync(`${file}.tmp`, file)
}
