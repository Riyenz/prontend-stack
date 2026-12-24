// Word times that match the voice, so the subtitles keep time with it. Takes spoken on this Mac with
// say, word by word, so where every word sounds is known. It checks: the words as said placed on the
// take's sound (align.mjs), every start and end within 50 ms, in running speech with no pause between
// words, across a comma's pause, in a Tagalog line, and for a number and a domain each said as several
// words; no word placed inside another; the words heard timed from them, a misheard word, a word heard
// in pieces, a word missed and one heard that was never said keeping their neighbours' times;
// whisper-cli's own words, when it is here; a cut found in its take by its sound, one trimmed of its
// silence after its record was written and one that starts mid-word; the words shared out to cuts, a
// word cut through in one cut only; two lines with a short pause after a stop's release, cut in the
// pause, and a cut through a word or into the next line failing its check; takes made before, one from voice.mjs and one cut
// by hand, refitted on their next build, for nothing, their words kept, once, one cut through a word
// cut again from the take in the pause between its lines, the subtitles then shown
// PHRASE_LEAD before each phrase sounds, and the export burning in the animatic's own track; with the
// aligner off, the build saying how to set it up. Without the aligner on this Mac, the checks that need
// it are skipped, and say so. storyboard.test.mjs runs it after voice.test.mjs.
// Run: node test/storyboard/word-times.test.mjs
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { alignerMissing, byLine, FITTED, INSTALL, placeWords, saidWords, timeHeard } from '../../skills/storyboard/scripts/align.mjs'
import { PHRASE_LEAD } from '../../skills/storyboard/scripts/subtitles.mjs'
import { audioSeconds, bare, cutsInSpeech, cutStart, hearTake, localSpeech, planCuts, wordsInCut } from '../../skills/storyboard/scripts/take.mjs'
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
const round = value => Math.round(value * 1000) / 1000
const missing = alignerMissing()
if (missing) console.log(`skip  word times from the take's sound: the word aligner ${missing}. Set it up with ${INSTALL}`)

// As whisper-cli hears a take, a word a segment: each word ends where the next starts, so a word
// before a pause runs on into it and the word after starts halfway through it; the starts inside a
// stretch of speech up to 80 ms off.
const WOBBLE = [0.06, -0.08, 0.03, -0.05, 0.08, -0.02, 0.05, -0.07]
function heardAsWhisper(truth) {
  const starts = truth.map((item, index) => index && item.start - truth[index - 1].end > 0.2 ? (truth[index - 1].end + item.start) / 2 : Math.max(0, item.start + WOBBLE[index % WOBBLE.length]))
  return truth.map((item, index) => ({ word: item.word, start: round(starts[index]), end: round(starts[index + 1] ?? item.end + 0.25) }))
}

// ---- The words as said, placed on the take's sound: running speech, no silence between two words of
// a line, a pause at the comma, a line in Tagalog, and a number and a domain each one word as written,
// said "two hundred fifteen" and "leafy dot garden".
const LINES = ['Water the small plants first,', 'then the tall ones by the door.', 'Diligan mo ang halaman tuwing umaga.', 'Call 215 or visit leafy.garden today.']
const runningWav = join(work, 'running.wav')
const { words: running } = sayWords(runningWav, LINES, { pauses: [0.35, 0.5, 0.45], gaps: [0], voices: [undefined, undefined, 'Damayanti'] })
if (!missing) {
  const [placed] = placeWords(runningWav, [{ words: LINES.flatMap(saidWords) }])
  assert.deepEqual(placed.map(item => item.word), running.map(item => item.word), 'the words as said, in order')
  const offs = offsOf(placed, running)
  assert.deepEqual(far(offs), [], 'every word\'s start and end within 50 ms of its sound')
  // Where two words meet with no pause, inside running speech.
  const meeting = offs.filter((item, at) => item.edge === 'end' ? running[at >> 1].end === running[(at >> 1) + 1]?.start : running[at >> 1].start === running[(at >> 1) - 1]?.end)
  assert.ok(meeting.length >= 30, `${meeting.length} edges inside running speech`)
  for (const word of ['215', 'leafy.garden', 'Diligan', 'halaman', 'first,', 'then']) {
    const at = running.findIndex(item => item.word === word)
    assert.ok(Math.abs(placed[at].start - running[at].start) <= NEAR && Math.abs(placed[at].end - running[at].end) <= NEAR, `${word}: placed ${placed[at].start} to ${placed[at].end} s, sounds ${running[at].start} to ${running[at].end} s`)
  }
  // The model does not hear numbers said in English: 215 is placed between the words either side,
  // never inside one.
  const unsure = placed.filter(item => !item.sure).map(item => item.word)
  assert.ok(unsure.includes('215'), `unsure: ${unsure.join(' ')}`)
  placed.forEach((item, at) => {
    if (at) assert.ok(item.start >= placed[at - 1].end, `${item.word} starts at ${item.start} s, after ${placed[at - 1].word} ends at ${placed[at - 1].end} s`)
    running.forEach((other, index) => {
      if (index !== at) assert.ok(Math.min(item.end, other.end) - Math.max(item.start, other.start) <= NEAR, `${item.word}, placed ${item.start} to ${item.end} s, reaches into ${other.word}, ${other.start} to ${other.end} s`)
    })
  })
  ok(`the words as said placed on the take's sound: ${offs.length} edges within ${worst(offs)} ms of where each word's sound starts and stops, ${meeting.length} of them inside running speech, a comma's pause, a Tagalog line, 215 and leafy.garden each said as three words; ${unsure.join(', ')} heard too faintly to be sure, placed between the sure words either side; no word placed inside another`)

  // ---- The words heard timed from them: heard as whisper-cli hears, "plants" misheard "plans", "mo"
  // misheard "ma", leafy.garden heard in two pieces, "by" missed and "um" heard in the pause after
  // "door." though never said.
  // Each heard word with the sound of the word said, edges: the edges it is checked by.
  const heard = heardAsWhisper(running).flatMap((item, at) => {
    const sound = running[at]
    if (item.word === 'plants') return [{ ...item, word: 'plans', sound, edges: ['start', 'end'] }]
    if (item.word === 'mo') return [{ ...item, word: 'ma', sound, edges: ['start', 'end'] }]
    if (item.word === 'by') return []
    if (item.word === 'door.') return [{ ...item, sound, edges: ['start', 'end'] }, { word: 'um', start: item.end, end: item.end + 0.2, sound: { start: sound.end, end: sound.end }, edges: ['start', 'end'] }]
    if (item.word === 'leafy.garden') return [{ ...item, word: 'leafy', end: (item.start + item.end) / 2, sound, edges: ['start'] }, { ...item, word: 'garden', start: (item.start + item.end) / 2, sound, edges: ['end'] }]
    return [{ ...item, sound, edges: ['start', 'end'] }]
  })
  const timed = timeHeard(heard, placed)
  assert.deepEqual(timed.map(item => item.word), heard.map(item => item.word), 'the words as heard, only their times changed')
  const heardOffs = timed.flatMap(item => item.edges.map(edge => ({ word: item.word, edge, off: round(item[edge] - item.sound[edge]) })))
  assert.deepEqual(far(heardOffs), [], 'each word heard within 50 ms of the sound of the word said, "um" with no time where "door." ends')
  const um = timed.find(item => item.word === 'um')
  assert.equal(um.start, um.end, '"um", never said, takes no time')
  ok(`the words heard timed from the words said: ${heardOffs.length} edges within ${worst(heardOffs)} ms of their sound, a misheard word and its neighbours, a word heard in two pieces from its first piece's start to its last's end, a word missed, and one heard but never said taking no time where the word before it ends`)
}

// Said words run together and short ones heard as one, as "Acme na ang" heard "ack me ng": each
// heard word on the letters it spells, so "me" never takes the time of "na", and "ng" runs from "na"
// to the end of "ang".
const together = timeHeard(['ack', 'me', 'ng', 'attendance'].map(word => ({ word, start: 0, end: 0 })), [['Acme', 1, 1.4], ['na', 1.48, 1.6], ['ang', 1.6, 1.72], ['attendance', 1.72, 2.5]].map(([word, start, end]) => ({ word, start, end })))
assert.deepEqual(together.map(item => [item.word, item.start, item.end]), [['ack', 1, 1.2], ['me', 1.2, 1.4], ['ng', 1.48, 1.72], ['attendance', 1.72, 2.5]])
ok('words heard run together or apart timed by the letters they spell: "ack me ng" for "Acme na ang", "me" on the end of "Acme" and "ng" from "na" to the end of "ang"')

// ---- whisper-cli on this Mac, when it is here: lines spoken whole, with a breath at each comma, heard
// and timed from the lines placed on the sound, each line's first word starting and last word ending
// on its sound.
if (localSpeech() && !missing) {
  const spoken = ['When the morning light comes in, [[slnc 350]] open the window.', 'Water the small plants first, [[slnc 300]] then the tall ones by the door.', 'Check the soil again tonight.']
  const linesWav = join(work, 'lines.wav')
  const take = sayLines(linesWav, spoken, [600, 800], [], -38)
  const said = spoken.map(line => saidWords(line.replace(/\[\[[^\]]*\]\]/g, ' ')))
  const [placed] = placeWords(linesWav, [{ words: said.flat() }])
  const got = timeHeard(hearTake(linesWav).words, placed)
  let at = 0
  const edges = take.lines.flatMap((line, index) => {
    const first = placed[at]
    const last = placed[at + said[index].length - 1]
    at += said[index].length
    const heardFirst = got.find(item => item.start >= first.start - 0.001)
    return [{ word: first.word, edge: 'start', off: round(first.start - line.start) }, { word: last.word, edge: 'end', off: round(last.end - line.end) }, { word: heardFirst.word, edge: 'heard start', off: round(heardFirst.start - line.start) }]
  })
  assert.deepEqual(far(edges), [], 'each line\'s edges within 50 ms of its sound')
  ok(`whisper-cli's words timed from the lines placed on the sound: each line's first word starts and last word ends within ${worst(edges)} ms of its sound`)
}
else console.log(`skip  whisper-cli's words: ${missing ? 'no word aligner' : 'no whisper-cli'} on this Mac`)

// The take said word by word, with a dip between words and a pause at each comma and full stop, for
// the cuts below.
const PHRASES = ['When the morning light comes in,', 'open the window.', 'Water the small plants first,', 'then the tall ones by the door.', 'Check the soil again tonight.']
const wordsWav = join(work, 'words.wav')
const { words: truth } = sayWords(wordsWav, PHRASES, { pauses: [0.3, 0.6, 0.35, 0.7] })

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

// ---- Two lines with a short pause between them, the first ending on a stop, "shop." closed and
// released, the next starting with a price the aligner hears too faintly to be sure of: the price
// starts where the pause ends, not in the stop's release, and the take is cut in the pause. A cut
// through a word, or after its line's first word starts, fails its check.
if (!missing) {
  const STOPPED = ['Then close the shop.', '$3.49 a month.']
  const stoppedWav = join(work, 'stopped.wav')
  const { words: stopped } = sayWords(stoppedWav, STOPPED, { pauses: [0.25], gaps: [0], released: [3] })
  const [placed] = placeWords(stoppedWav, [{ words: STOPPED.flatMap(saidWords) }])
  const pause = { start: stopped[3].end, end: stopped[4].start }
  for (const at of [3, 4]) assert.ok(Math.abs(placed[at].start - stopped[at].start) <= NEAR && Math.abs(placed[at].end - stopped[at].end) <= NEAR, `${placed[at].word}: placed ${placed[at].start} to ${placed[at].end} s, sounds ${stopped[at].start} to ${stopped[at].end} s`)
  const { cuts } = planCuts(stoppedWav, STOPPED, placed)
  assert.ok([cuts[0].to, cuts[1].from].every(at => at >= pause.start && at <= pause.end), `cut ${cuts[0].to} | ${cuts[1].from} s, the pause ${pause.start} to ${pause.end} s`)
  assert.deepEqual(cutsInSpeech(stoppedWav, byLine(placed, STOPPED), cuts), [[], []])
  const month = stopped[6]
  const through = round((month.start + month.end) / 2)
  assert.deepEqual(cutsInSpeech(stoppedWav, byLine(placed, STOPPED), [{ from: cuts[0].from, to: through }, { from: through, to: cuts[1].to }]), [['ends inside "month."'], ['starts after its first word, "$3.49", starts']])
  // A cut between two words that holds the next line's first word whole, as after a break heard late.
  const late = stopped[4].end
  assert.deepEqual(cutsInSpeech(stoppedWav, byLine(placed, STOPPED), [{ from: cuts[0].from, to: late }, { from: late, to: cuts[1].to }]), [['ends after the next line\'s first word, "$3.49", starts'], ['starts after its first word, "$3.49", starts']])
  ok(`two lines with a ${(pause.end - pause.start).toFixed(2)} s pause, the first ending on a released stop, the next on a price heard too faintly to be sure of: each word where it sounds, the cut in the pause, ${cuts[0].to} | ${cuts[1].from} s; a cut through "month.", or after "$3.49" whole, fails its check`)
}

// ---- Takes made before, refitted on their next build: the Leafy reel, its narrator lines said word by
// word into one take with no pause between two words of a line and a pause after each line.
const repo = mkdtempSync(join(tmpdir(), 'storyboard-refit-'))
const quiet = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none' }
const run = (script, args, env = {}) => execFileSync(process.execPath, [join(scripts, script), ...args], { cwd: repo, env: { ...quiet, ...env }, encoding: 'utf8' })
const build = (dir, round, env) => run('round.mjs', [`.storyboard/${dir}/${round}`], env)
const builtBoard = (videoDir, round) => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, `${round}.html`), 'utf8'))[1])
const leafy = join(repo, '.storyboard/leafy')
cpSync(join(here, 'beats'), leafy, { recursive: true })
build('leafy', 'round-2')
const shots = Object.values(builtBoard(leafy, 'round-2').shots).filter(shot => shot.vo)
mkdirSync(join(leafy, 'voice-takes'))
mkdirSync(join(leafy, 'voice'))
const leafyWav = join(work, 'leafy.wav')
const said2 = sayWords(leafyWav, shots.map(shot => shot.spoken), { pauses: shots.map(() => 0.5), gaps: [0] }).words
ffmpeg(['-i', leafyWav, '-b:a', '160k', join(leafy, 'voice-takes/take-1.mp3')])
// Each line's words in the take, and each line's cut, as voice.mjs cuts: from just before its first
// word to just after its last.
let next = 0
const lineWords = shots.map((shot) => {
  const count = saidWords(shot.spoken).length
  next += count
  return said2.slice(next - count, next)
})
const cuts = lineWords.map(words => ({ from: round(words[0].start - 0.08), to: round(words.at(-1).end + 0.15) }))
// The words of a line as whisper-cli writes them, the brief's "leafy dot app" as leafy.app and "three
// ninety-nine" as 3.99, each with where its sound starts and stops: { word, start, end, sound }.
const WRITTEN = [[['leafy', 'dot', 'app'], 'leafy.app'], [['three', 'ninety-nine'], '3.99']]
function asWritten(heard, truth) {
  const out = []
  for (let at = 0; at < heard.length; at++) {
    const [parts, word] = WRITTEN.find(([own]) => own.every((part, index) => heard[at + index]?.word.replace(/[.,?]$/, '') === part)) ?? [[heard[at].word], heard[at].word]
    const last = at + parts.length - 1
    out.push({ word: parts.length > 1 ? `${word}${heard[last].word.match(/[.,?]$/)?.[0] ?? ''}` : word, start: heard[at].start, end: heard[last].end, sound: { start: truth[at].start, end: truth[last].end } })
    at = last
  }
  return out
}
const heardByLine = lineWords.map(words => asWritten(heardAsWhisper(said2).slice(said2.indexOf(words[0]), said2.indexOf(words[0]) + words.length), words))
assert.ok(heardByLine.at(-1).some(item => item.word === 'leafy.app') && heardByLine.at(-1).some(item => item.word === '3.99'), heardByLine.at(-1).map(item => item.word).join(' '))
const record = {
  file: 'take-1.mp3', take: 1, round: 'round-2', variant: 'A-water', voice: 'Leda', model: 'google/gemini-2.5-pro-tts', text: 'The lines', estimate: 0.02, seconds: 0, cut: 'words', note: null, checked: true,
  words: { by: 'whisper-cli', fitted: 1 },
  warnings: [],
  lines: shots.map((shot, index) => {
    const file = `${shot.id}-take1.mp3`
    ffmpeg(['-i', join(leafy, 'voice-takes/take-1.mp3'), '-af', `atrim=${cuts[index].from}:${cuts[index].to},asetpts=N/SR/TB`, '-b:a', '160k', join(leafy, 'voice', file)])
    // Its words as heard, timed from its cut, one heard before the cut held at its start.
    const own = heardByLine[index].map(item => ({ word: item.word, start: round(Math.max(0, item.start - cuts[index].from)), end: round(Math.max(0, item.end - cuts[index].from)) }))
    return { shot: shot.id, label: shot.label, line: shot.vo, said: shot.spoken, file, ...cuts[index], seconds: round(cuts[index].to - cuts[index].from), heard: own.map(item => item.word).join(' '), words: own }
  }),
  created: '2026-12-07T09:00:00.000Z',
  took: 9,
}
const takeFile = join(leafy, 'voice-takes/take-1.json')
writeFileSync(takeFile, `${JSON.stringify(record, null, 2)}\n`)
// Every word of a line's edges against its sound, in seconds of the take.
const inTake = (line, index) => line.words.map(item => ({ word: item.word, start: round(cuts[index].from + item.start), end: round(cuts[index].from + item.end) }))
const soundOffs = lines => lines.flatMap((line, index) => offsOf(inTake(line, index), heardByLine[index].map(item => ({ word: item.word, ...item.sound }))))
assert.ok(far(soundOffs(record.lines)).length >= 20, `as heard, ${far(soundOffs(record.lines)).length} edges more than 50 ms off`)

// With the aligner off, the build says so and how to set it up, and the take keeps its times.
const off = build('leafy', 'round-2', { PRONTEND_ALIGNER: 'none' })
assert.ok(off.includes('the subtitles follow the words as heard') && off.includes(INSTALL), off)
// The build also looks once for lines the take leaves out, and keeps that it found none (take-check.mjs).
assert.equal(readFileSync(takeFile, 'utf8'), `${JSON.stringify({ ...record, missing: [] }, null, 2)}\n`, 'with the aligner off, the take as it was')
ok('with the word aligner off, the build says the subtitles follow the words as heard and how to set it up, and leaves the take as it was')

if (!missing) {
  build('leafy', 'round-2')
  const refitted = JSON.parse(readFileSync(takeFile, 'utf8'))
  assert.equal(refitted.words.fitted, FITTED, 'marked fitted from the sound')
  assert.deepEqual(refitted.lines.map(line => line.words.map(item => item.word)), record.lines.map(line => line.words.map(item => item.word)), 'the words kept, each in its line')
  const refitOffs = soundOffs(refitted.lines)
  assert.deepEqual(far(refitOffs), [], 'every word\'s start and end within 50 ms of its sound, leafy.app and 3.99 from the start of their first word said to the end of their last')
  assert.deepEqual({ ...refitted, lines: refitted.lines.map(({ words, ...line }) => line), words: { by: refitted.words.by } }, { ...record, missing: [], lines: record.lines.map(({ words, ...line }) => line), words: { by: record.words.by } }, 'nothing else in the record changed')
  const once = readFileSync(takeFile, 'utf8')
  build('leafy', 'round-2')
  assert.equal(readFileSync(takeFile, 'utf8'), once, 'fitted once: the next build leaves it as it is')
  // On the film: each word marked as it sounds, and each shot's first phrase shown PHRASE_LEAD before,
  // or from the film's start. The film lays the take whole, its first line on its shot, so a word
  // sounds there plus its second in the take; the shots are not fitted to the voice, so a later line
  // sounds before or after its shot starts.
  const board = builtBoard(leafy, 'round-2')
  const chunks = board.boards[0].subtitles.chunks
  const opening = board.shots[shots[0].label]
  const laid = opening.in - opening.voice.at
  assert.ok(shots.some((shot, index) => Math.abs(board.shots[shot.label].in - (laid + cuts[index].from)) > 0.2), 'a line sounds away from its shot\'s start')
  const marked = chunks.flatMap(chunk => chunk.words)
  const filmOffs = []
  for (const [index, shot] of shots.entries()) {
    if (board.shots[shot.label].subtitleState !== 'shown') continue
    const own = marked.splice(0, lineWords[index].length)
    assert.deepEqual(own.map(item => bare(item.text)), lineWords[index].map(item => bare(item.word)), `${shot.id}: each of its words, once, in order`)
    own.forEach((item, at) => filmOffs.push(...['start', 'end'].map(edge => ({ word: item.text, edge, off: round(item[edge] - (laid + lineWords[index][at][edge])) }))))
    const first = chunks.find(chunk => chunk.words[0] === own[0])
    assert.ok(Math.abs(first.start - Math.max(0, own[0].start - PHRASE_LEAD)) <= 0.001, `${shot.id}: its first phrase shows at ${first.start} s, its first word is marked at ${own[0].start} s`)
  }
  assert.ok(filmOffs.length >= 20)
  assert.deepEqual(far(filmOffs), [], 'on the film, every word marked within 50 ms of where it sounds')
  // The export burns in the animatic's own track.
  run('export.mjs', ['.storyboard/leafy/round-2'])
  assert.deepEqual(JSON.parse(readFileSync(join(leafy, 'final/subtitles.json'), 'utf8')).chunks, chunks, 'the export\'s subtitles are the animatic\'s')
  ok(`a take voice.mjs made before, refitted on its next build: every word's start and end within ${worst(refitOffs)} ms of its sound, inside running speech too, and leafy.app and 3.99 from their first word said to their last, the words kept in their lines, once; on the film every word marked within ${worst(filmOffs)} ms of where it sounds, each phrase shown ${PHRASE_LEAD} s before, and the export burning in the same track`)

  // A take voice.mjs cut through a word before, at a break heard late: the last line cut from the
  // middle of its second word, the line before it to there, its words placed on the sound before its
  // cuts were checked, fitted 2. On its next build each line cut through
  // speech is cut again from the take, in the pause between the two, for free, and the build says so;
  // the take, the other lines and their cuts as they were, and the words heard kept in order, each in
  // the cut it sounds in.
  const recut = join(repo, '.storyboard/recut')
  cpSync(join(here, 'beats'), recut, { recursive: true })
  mkdirSync(join(recut, 'voice-takes'))
  mkdirSync(join(recut, 'voice'))
  cpSync(join(leafy, 'voice-takes/take-1.mp3'), join(recut, 'voice-takes/take-1.mp3'))
  const late = round((lineWords.at(-1)[1].start + lineWords.at(-1)[1].end) / 2)
  const heardAll = heardByLine.flat()
  const lateRecord = { ...record, words: { by: 'whisper-cli', fitted: 2 }, lines: record.lines.map((line, index) => {
    if (index < shots.length - 2) {
      cpSync(join(leafy, 'voice', line.file), join(recut, 'voice', line.file))
      return line
    }
    const cut = index === shots.length - 2 ? { from: line.from, to: late } : { from: late, to: line.to }
    ffmpeg(['-i', join(recut, 'voice-takes/take-1.mp3'), '-af', `atrim=${cut.from}:${cut.to},asetpts=N/SR/TB`, '-b:a', '160k', join(recut, 'voice', line.file)])
    const own = wordsInCut(heardAll, cut)
    return { ...line, ...cut, seconds: round(cut.to - cut.from), heard: own.map(item => item.word).join(' '), words: own }
  }) }
  const lateFile = join(recut, 'voice-takes/take-1.json')
  writeFileSync(lateFile, `${JSON.stringify(lateRecord, null, 2)}\n`)
  const bytes = file => readFileSync(join(recut, file))
  const unchanged = ['voice-takes/take-1.mp3', ...lateRecord.lines.slice(0, -2).map(line => `voice/${line.file}`)].map(file => [file, bytes(file)])
  const recutOut = build('recut', 'round-2')
  const [water, end] = shots.slice(-2).map(shot => shot.id)
  assert.ok(recutOut.includes(`voice: take-1.mp3 was cut through a word, so the lines of shots ${water} and ${end} were cut again at the pause between lines, from the take, for free. Listen to them.`), recutOut)
  const cutAgain = JSON.parse(readFileSync(lateFile, 'utf8'))
  const pause = { start: lineWords.at(-2).at(-1).end, end: lineWords.at(-1)[0].start }
  assert.ok([cutAgain.lines.at(-2).to, cutAgain.lines.at(-1).from].every(at => at >= pause.start && at <= pause.end), `cut at ${cutAgain.lines.at(-2).to} | ${cutAgain.lines.at(-1).from} s, the pause ${pause.start} to ${pause.end} s`)
  for (const [file, was] of unchanged) assert.ok(bytes(file).equals(was), `${file} as it was`)
  assert.deepEqual(cutAgain.lines.slice(0, -2), JSON.parse(once).lines.slice(0, -2), 'the other lines as on a take cut well')
  for (const line of cutAgain.lines.slice(-2)) assert.ok(Math.abs(audioSeconds(join(recut, 'voice', line.file)) - (line.to - line.from)) < 0.03 && line.seconds === round(audioSeconds(join(recut, 'voice', line.file))), `${line.file}: ${line.seconds} s, cut ${line.from} to ${line.to} s`)
  assert.deepEqual(cutAgain.lines.flatMap(line => line.words.map(item => item.word)), heardAll.map(item => item.word), 'the words heard kept, in order')
  const recutOffs = offsOf(cutAgain.lines.flatMap(line => line.words.map(item => ({ word: item.word, start: round(line.from + item.start), end: round(line.from + item.end) }))), heardAll.map(item => ({ word: item.word, ...item.sound })))
  assert.deepEqual(far(recutOffs), [], 'each word in the cut it sounds in, within 50 ms of its sound')
  const recutOnce = readFileSync(lateFile, 'utf8')
  build('recut', 'round-2')
  assert.equal(readFileSync(lateFile, 'utf8'), recutOnce, 'once: the next build leaves it as it is')
  ok(`a take cut through a word before, cut again on its next build: shots ${water} and ${end} cut in the pause between them, at ${cutAgain.lines.at(-2).to} | ${cutAgain.lines.at(-1).from} s, from the take, the take and the other cuts as they were, every word heard in the cut it sounds in, within ${worst(recutOffs)} ms, once`)

  // A take cut by hand: its lines are voice/ records naming the whole take and where they were cut, and
  // each cut was trimmed of its silence after, to 35 ms before its first word. Its words were heard
  // before and kept in voice-takes/words/.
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
  const heardWhole = heardByLine.flat().map(({ word, start, end }) => ({ word, start, end }))
  writeFileSync(wordsFile, `${JSON.stringify({ take: 'whole-1.mp3', by: 'whisper-cli', fitted: 1, words: heardWhole }, null, 2)}\n`)
  build('hand', 'round-2')
  const kept = JSON.parse(readFileSync(wordsFile, 'utf8'))
  assert.equal(kept.fitted, FITTED)
  assert.deepEqual(kept.words.map(item => item.word), heardWhole.map(item => item.word), 'the words kept')
  const keptOffs = offsOf(kept.words, heardByLine.flat().map(item => ({ word: item.word, ...item.sound })))
  assert.deepEqual(far(keptOffs), [], 'every word\'s start and end within 50 ms of its sound')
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
    own.forEach((item, at) => handOffs.push(...['start', 'end'].map(edge => ({ word: item.text, edge, off: round(item[edge] - (built.in + lineWords[index][at][edge] - trimmed[index])) }))))
  }
  assert.deepEqual(far(handOffs), [], 'on the film, every word marked where it sounds in its cut')
  ok(`a take cut by hand, refitted on its next build: every word's start and end within ${worst(keptOffs)} ms of its sound, each cut found where its sound starts, after its record says, and on the film every word within ${worst(handOffs)} ms of where it sounds, its words kept, once`)
}

rmSync(work, { recursive: true, force: true })
rmSync(repo, { recursive: true, force: true })
console.log('word time checks passed')
