// Word times that match the voice, so the subtitles keep time with it. A take spoken on this Mac with
// say, word by word or line by line, so where every word sounds is known. It checks: words heard as
// whisper-cli hears them, each ending where the next starts, so a word before a pause runs on through
// it, fitted to the take's sound within 50 ms; whisper-cli's own words, when it is here, fitted the
// same; a cut found in its take by its sound, one trimmed of its silence after its record was written
// and one that starts mid-word; the words shared out to cuts, a word cut through in one cut only; and
// takes made before the fit, one from voice.mjs and one cut by hand, refitted on their next build, for
// nothing, their words kept, once, and the subtitles then shown PHRASE_LEAD before each phrase sounds.
// storyboard.test.mjs runs it after voice.test.mjs.
// Run: node test/storyboard/word-times.test.mjs
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PHRASE_LEAD } from '../../skills/storyboard/scripts/subtitles.mjs'
import { cutStart, fitWords, hearTake, localSpeech, wordsInCut } from '../../skills/storyboard/scripts/take.mjs'
import { sayLines, sayWords } from './say-take.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/storyboard/scripts')
const ok = text => console.log(`ok  ${text}`)
const work = mkdtempSync(join(tmpdir(), 'storyboard-word-times-'))
const ffmpeg = args => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args])
const NEAR = 0.05
// Each word's edges against where its sound starts and stops: [{ word, edge, off }] in seconds.
const offsOf = (words, truth) => truth.flatMap((item, index) => ['start', 'end'].map(edge => ({ word: item.word, edge, off: Math.round((words[index][edge] - item[edge]) * 1000) / 1000 })))
const far = offs => offs.filter(item => Math.abs(item.off) > NEAR)
const worst = offs => Math.round(Math.max(...offs.map(item => Math.abs(item.off))) * 1000)

// As whisper-cli hears a take, a word a segment: each word ends where the next starts, so a word
// before a pause runs on into it and the word after starts halfway through it; the starts inside a
// stretch of speech up to 80 ms off.
const WOBBLE = [0.06, -0.08, 0.03, -0.05, 0.08, -0.02, 0.05, -0.07]
function heardAsWhisper(truth) {
  const starts = truth.map((item, index) => index && item.start - truth[index - 1].end > 0.2 ? (truth[index - 1].end + item.start) / 2 : Math.max(0, item.start + WOBBLE[index % WOBBLE.length]))
  return truth.map((item, index) => ({ word: item.word, start: round(starts[index]), end: round(starts[index + 1] ?? item.end + 0.25) }))
}
const round = value => Math.round(value * 1000) / 1000

// ---- Fitted to the sound: a take said word by word, with a dip between words and a pause at each
// comma and full stop.
const PHRASES = ['When the morning light comes in,', 'open the window.', 'Water the small plants first,', 'then the tall ones by the door.', 'Check the soil again tonight.']
const wordsWav = join(work, 'words.wav')
const { words: truth } = sayWords(wordsWav, PHRASES, { pauses: [0.3, 0.6, 0.35, 0.7] })
const heard = heardAsWhisper(truth)
const before = offsOf(heard, truth)
assert.ok(far(before).length > 20, `as heard, many edges more than 50 ms off: ${far(before).length} of ${before.length}`)
const fitted = fitWords(wordsWav, heard)
assert.deepEqual(fitted.map(item => item.word), truth.map(item => item.word), 'the same words, in order')
const after = offsOf(fitted, truth)
assert.deepEqual(far(after), [], 'every word\'s start and end within 50 ms of its sound')
ok(`fitted to the take's sound: ${after.length} word edges within ${worst(after)} ms of where the sound starts and stops, from ${far(before).length} more than 50 ms off as heard, the worst ${worst(before)} ms`)

// ---- whisper-cli on this Mac, when it is here: lines spoken whole, with a breath at each comma, heard
// and fitted, each line's first word starting and last word ending on its sound.
if (localSpeech()) {
  const spoken = ['When the morning light comes in, [[slnc 350]] open the window.', 'Water the small plants first, [[slnc 300]] then the tall ones by the door.', 'Check the soil again tonight.']
  const linesWav = join(work, 'lines.wav')
  const take = sayLines(linesWav, spoken, [600, 800], [], -38)
  const got = hearTake(linesWav)
  assert.equal(got.fitted, 1)
  const counts = spoken.map(line => line.replace(/\[\[[^\]]*\]\]/g, ' ').split(/\s+/).filter(Boolean).length)
  assert.equal(got.words.length, counts.reduce((sum, count) => sum + count, 0), got.words.map(item => item.word).join(' '))
  let at = 0
  const edges = take.lines.flatMap((line, index) => {
    const first = got.words[at]
    const last = got.words[at + counts[index] - 1]
    at += counts[index]
    return [{ word: first.word, edge: 'start', off: round(first.start - line.start) }, { word: last.word, edge: 'end', off: round(last.end - line.end) }]
  })
  assert.deepEqual(far(edges), [], 'each line\'s edges within 50 ms of its sound')
  ok(`whisper-cli's words fitted: each line's first word starts and last word ends within ${worst(edges)} ms of its sound`)
}
else console.log('skip  whisper-cli: not on this Mac')

// ---- A cut found in its take by its sound. The take as an MP3, as voice-takes/ keeps it.
const takeMp3 = join(work, 'take.mp3')
ffmpeg(['-i', wordsWav, '-b:a', '160k', takeMp3])
// A cut by hand: cut in the pause before "Water", then trimmed of its silence to 35 ms before the word,
// so it starts 0.3 s after its record says.
const water = truth.find(item => item.word === 'Water')
const said = { from: round(water.start - 0.4), to: round(truth.find(item => item.word === 'first,').end + 0.1) }
const handCut = join(work, 'hand.mp3')
ffmpeg(['-i', takeMp3, '-af', `atrim=${water.start - 0.035}:${said.to},asetpts=N/SR/TB`, '-b:a', '160k', handCut])
const handAt = cutStart(takeMp3, handCut, said)
assert.ok(Math.abs(handAt - (water.start - 0.035)) <= 0.002, `the cut trimmed after its record starts at ${handAt} s, its record says ${said.from} s, its sound ${round(water.start - 0.035)} s`)
// A cut that starts and ends mid-word, inside "morning" and inside "window.".
const morning = truth.find(item => item.word === 'morning')
const window = truth.find(item => item.word === 'window.')
const middle = { from: round((morning.start + morning.end) / 2), to: round((window.start + window.end) / 2) }
const midCut = join(work, 'mid.mp3')
ffmpeg(['-i', takeMp3, '-af', `atrim=${middle.from}:${middle.to},asetpts=N/SR/TB`, '-b:a', '160k', midCut])
const midAt = cutStart(takeMp3, midCut, middle)
assert.ok(Math.abs(midAt - middle.from) <= 0.002, `the cut from mid-word starts at ${midAt} s, cut at ${middle.from} s`)
// A cut of another take of the same words is not found in this one.
const otherWav = join(work, 'other.wav')
sayWords(otherWav, ['Water the small plants first,'], { gaps: [0.12, 0.05, 0.09], trim: -45 })
const otherCut = join(work, 'other.mp3')
ffmpeg(['-i', otherWav, '-b:a', '160k', otherCut])
assert.equal(cutStart(takeMp3, otherCut, said), null, 'a cut of another take')
ok(`a cut found in its take by its sound: one trimmed of its silence after its record was written, ${round(handAt - said.from)} s after it, and one from mid-word, each within 2 ms; a cut of another take of the same words, not found`)

// ---- Words shared out to cuts: a word goes to the cut that holds its middle, so one cut through a
// word gives it to one side, never both.
const three = [{ word: 'one', start: 0, end: 0.5 }, { word: 'two', start: 0.5, end: 1 }, { word: 'three', start: 1.1, end: 1.4 }]
const halves = at => [{ from: 0, to: at }, { from: at, to: 1.5 }].map(cut => wordsInCut(three, cut).map(item => item.word).join(' '))
assert.deepEqual(halves(0.7), ['one', 'two three'], 'cut at 0.7 s, inside "two", which is mostly after it')
assert.deepEqual(wordsInCut(three, { from: 0.7, to: 1.5 })[0], { word: 'two', start: 0, end: 0.3 }, 'timed from the cut\'s start, its start before it held at 0')
assert.deepEqual(halves(0.8), ['one two', 'three'], 'cut at 0.8 s, inside "two", which is mostly before it')
// Every cut point through the fixture: each word in one cut at most, and in the cut it sounds most in.
for (let at = 0.3; at < truth.at(-1).end; at += 0.05) {
  const cuts = [{ from: 0, to: at }, { from: at, to: 99 }]
  const shared = cuts.map(cut => wordsInCut(truth, cut).map(item => item.word))
  assert.equal(shared[0].length + shared[1].length, truth.length, `cut at ${at.toFixed(2)} s: every word in one cut`)
}
ok('words shared out to cuts by their middle: a cut inside a word gives it to the side with more of it, and every word lands in one cut, wherever the cut falls')

// ---- Takes made before the fit, refitted on their next build: the Leafy reel, its narrator lines
// said word by word into one take.
const repo = mkdtempSync(join(tmpdir(), 'storyboard-refit-'))
const quiet = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none' }
const build = (dir, round) => execFileSync(process.execPath, [join(scripts, 'round.mjs'), `.storyboard/${dir}/${round}`], { cwd: repo, env: quiet, encoding: 'utf8' })
const builtBoard = (videoDir, round) => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, `${round}.html`), 'utf8'))[1])
const leafy = join(repo, '.storyboard/leafy')
cpSync(join(here, 'beats'), leafy, { recursive: true })
build('leafy', 'round-2')
const shots = Object.values(builtBoard(leafy, 'round-2').shots).filter(shot => shot.vo)
mkdirSync(join(leafy, 'voice-takes'))
mkdirSync(join(leafy, 'voice'))
const leafyWav = join(work, 'leafy.wav')
const said2 = sayWords(leafyWav, shots.map(shot => shot.spoken), { pauses: shots.map(() => 0.5) }).words
ffmpeg(['-i', leafyWav, '-b:a', '160k', join(leafy, 'voice-takes/take-1.mp3')])
// Each line's words in the take, and each line's cut, as voice.mjs cuts: from just before its first
// word to just after its last.
let next = 0
const lineWords = shots.map((shot) => {
  const count = shot.spoken.split(/\s+/).filter(Boolean).length
  next += count
  return said2.slice(next - count, next)
})
const cuts = lineWords.map(words => ({ from: round(words[0].start - 0.08), to: round(words.at(-1).end + 0.15) }))
// Each line's first start and last end against its sound, and its other edges, where two of its words
// meet: byLine is each line's words, timed in the take.
const lineEdges = byLine => byLine.flatMap((words, index) => [{ word: words[0].word, edge: 'start', off: round(words[0].start - lineWords[index][0].start) }, { word: words.at(-1).word, edge: 'end', off: round(words.at(-1).end - lineWords[index].at(-1).end) }])
const innerEdges = byLine => byLine.flatMap((words, index) => offsOf(words, lineWords[index]).slice(1, -1))
const heard2 = heardAsWhisper(said2)
const record = {
  file: 'take-1.mp3', take: 1, round: 'round-2', variant: 'A-water', voice: 'Leda', model: 'google/gemini-2.5-pro-tts', text: 'The lines', estimate: 0.02, seconds: 0, cut: 'words', note: null, checked: true,
  words: { by: 'whisper-cli' },
  warnings: [],
  lines: shots.map((shot, index) => {
    const file = `${shot.id}-take1.mp3`
    ffmpeg(['-i', join(leafy, 'voice-takes/take-1.mp3'), '-af', `atrim=${cuts[index].from}:${cuts[index].to},asetpts=N/SR/TB`, '-b:a', '160k', join(leafy, 'voice', file)])
    // Its words as heard, timed from its cut, one heard before the cut held at its start.
    const at = said2.indexOf(lineWords[index][0])
    const own = heard2.slice(at, at + lineWords[index].length).map(item => ({ word: item.word, start: round(Math.max(0, item.start - cuts[index].from)), end: round(Math.max(0, item.end - cuts[index].from)) }))
    return { shot: shot.id, label: shot.label, line: shot.vo, said: shot.spoken, file, ...cuts[index], seconds: round(cuts[index].to - cuts[index].from), heard: own.map(item => item.word).join(' '), words: own }
  }),
  created: '2026-12-07T09:00:00.000Z',
  took: 9,
}
const takeFile = join(leafy, 'voice-takes/take-1.json')
writeFileSync(takeFile, `${JSON.stringify(record, null, 2)}\n`)
// As heard, each line's last word runs on into the pause after it and its first starts early.
const asHeard = (line, index) => line.words.map(item => ({ word: item.word, start: round(cuts[index].from + item.start), end: round(cuts[index].from + item.end) }))
assert.ok(far(lineEdges(record.lines.map(asHeard))).length >= 8, 'as heard, the lines\' edges are off')
build('leafy', 'round-2')
const refitted = JSON.parse(readFileSync(takeFile, 'utf8'))
assert.equal(refitted.words.fitted, 1, 'marked fitted')
assert.deepEqual(refitted.lines.map(line => line.words.map(item => item.word)), record.lines.map(line => line.words.map(item => item.word)), 'the words kept, each in its line')
const refitOffs = lineEdges(refitted.lines.map(asHeard))
assert.deepEqual(far(refitOffs), [], 'each line\'s first start and last end within 50 ms of its sound')
const refitInner = innerEdges(refitted.lines.map(asHeard))
assert.deepEqual({ ...refitted, lines: refitted.lines.map(({ words, ...line }) => line), words: { by: refitted.words.by } }, { ...record, lines: record.lines.map(({ words, ...line }) => line) }, 'nothing else in the record changed')
const once = readFileSync(takeFile, 'utf8')
build('leafy', 'round-2')
assert.equal(readFileSync(takeFile, 'utf8'), once, 'fitted once: the next build leaves it as it is')
// On the film: each shot's first phrase shows PHRASE_LEAD before its first word sounds.
const board = builtBoard(leafy, 'round-2')
const chunks = board.boards[0].subtitles.chunks
for (const [index, shot] of shots.entries()) {
  const built = board.shots[shot.label]
  if (built.subtitleState !== 'shown') continue
  const sounds = round(built.in + lineWords[index][0].start - cuts[index].from)
  const first = chunks.find(chunk => chunk.words[0].start >= built.in - 0.01 && chunk.words[0].start < built.out)
  assert.ok(Math.abs(first.start - (sounds - PHRASE_LEAD)) <= NEAR, `${shot.id}: its first phrase shows at ${first.start} s, its first word sounds at ${sounds} s`)
  assert.ok(Math.abs(first.words[0].start - sounds) <= NEAR, `${shot.id}: its first word is marked at ${first.words[0].start} s, as it sounds at ${sounds} s`)
}
ok(`a take voice.mjs made before the fit, refitted on its next build, line by line: each line's first word starts and last word ends within ${worst(refitOffs)} ms of its sound (${refitInner.length - far(refitInner).length} of ${refitInner.length} edges inside the lines within 50 ms, the worst ${worst(refitInner)} ms), the words kept in their lines, once, and each shot's first phrase shown ${PHRASE_LEAD} s before its first word sounds`)

// A take cut by hand: its lines are voice/ records naming the whole take and where they were cut, and
// each cut was trimmed of its silence after, to 35 ms before its first word. Its words were heard
// before the fit and kept in voice-takes/words/.
const hand = join(repo, '.storyboard/hand')
cpSync(join(here, 'beats'), hand, { recursive: true })
mkdirSync(join(hand, 'voice-takes/words'), { recursive: true })
mkdirSync(join(hand, 'voice'))
cpSync(join(leafy, 'voice-takes/take-1.mp3'), join(hand, 'voice-takes/whole-1.mp3'))
const trimmed = lineWords.map(words => round(words[0].start - 0.035))
shots.forEach((shot, index) => {
  const recorded = { from: index ? cuts[index - 1].to : 0, to: index < shots.length - 1 ? cuts[index].to : round(said2.at(-1).end + 0.3) }
  ffmpeg(['-i', join(hand, 'voice-takes/whole-1.mp3'), '-af', `atrim=${trimmed[index]}:${recorded.to},asetpts=N/SR/TB`, '-b:a', '160k', join(hand, `voice/${shot.id}-1.mp3`)])
  writeFileSync(join(hand, `voice/${shot.id}-1.json`), JSON.stringify({ file: `${shot.id}-1.mp3`, shot: shot.id, label: shot.label, said: shot.spoken, voice: 'Leda', take: `one take of the whole script, voice-takes/whole-1.mp3, cut at ${recorded.from.toFixed(2)} to ${recorded.to.toFixed(2)} s`, cost: 0.003, seconds: round(recorded.to - trimmed[index]), created: `2026-12-07T10:0${index}:00.000Z` }))
})
const wordsFile = join(hand, 'voice-takes/words/whole-1.json')
writeFileSync(wordsFile, `${JSON.stringify({ take: 'whole-1.mp3', by: 'whisper-cli', words: heard2 }, null, 2)}\n`)
build('hand', 'round-2')
const kept = JSON.parse(readFileSync(wordsFile, 'utf8'))
assert.equal(kept.fitted, 1)
assert.deepEqual(kept.words.map(item => item.word), heard2.map(item => item.word), 'the words kept')
const keptByLine = lineWords.map(words => kept.words.slice(said2.indexOf(words[0]), said2.indexOf(words[0]) + words.length))
assert.deepEqual(far(lineEdges(keptByLine)), [], 'each line\'s first start and last end within 50 ms of its sound')
assert.deepEqual(Object.keys(kept.starts).sort(), shots.map(shot => `${shot.id}-1.mp3`).sort(), 'each cut found and kept')
shots.forEach((shot, index) => assert.ok(Math.abs(kept.starts[`${shot.id}-1.mp3`] - trimmed[index]) <= 0.002, `${shot.id}: its cut starts at ${kept.starts[`${shot.id}-1.mp3`]} s, its sound at ${trimmed[index]} s`))
const handOnce = readFileSync(wordsFile, 'utf8')
build('hand', 'round-2')
assert.equal(readFileSync(wordsFile, 'utf8'), handOnce, 'once: the next build leaves it as it is')
const handBoard = builtBoard(hand, 'round-2')
const handChunks = handBoard.boards[0].subtitles.chunks
const handOffs = []
for (const [index, shot] of shots.entries()) {
  const built = handBoard.shots[shot.label]
  if (built.subtitleState !== 'shown') continue
  // Where each of its words sounds on the film: its shot's start plus its time in the take less where
  // its cut starts.
  const own = handChunks.flatMap(chunk => chunk.words).filter(item => item.start >= built.in - 0.01 && item.start < built.out)
  assert.equal(own.length, lineWords[index].length, `${shot.id}: each of its words, once`)
  handOffs.push({ word: own[0].text, edge: 'start', off: round(own[0].start - (built.in + lineWords[index][0].start - trimmed[index])) })
  handOffs.push({ word: own.at(-1).text, edge: 'end', off: round(own.at(-1).end - (built.in + lineWords[index].at(-1).end - trimmed[index])) })
}
assert.deepEqual(far(handOffs), [], 'on the film, each shot\'s first word starts and last word ends where they sound in its cut')
ok(`a take cut by hand, refitted on its next build: each cut found where its sound starts, after its record says, and on the film each shot's first word starts and last word ends within ${worst(handOffs)} ms of where they sound, its words kept, once`)

rmSync(work, { recursive: true, force: true })
rmSync(repo, { recursive: true, force: true })
console.log('word time checks passed')
