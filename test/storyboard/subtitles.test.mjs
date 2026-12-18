// Subtitles that follow the voice, on by default, in test/storyboard/beats' Leafy reel. It checks the
// phrases from word times, 3 words at most and broken at pauses; their place on the film's timeline,
// where the film lays the take; the words as written, punctuation kept, not as the Say as list has the voice say
// them; a take cut by hand, timed from the whole take; none on the logo beat and the end card nor on a
// shot turned off, and on under a headline that says the same words, the shot panel saying so; the
// checks for subtitles on a headline and for a headline that says the whole line; the word being said marked in step with the voice, within a frame; the
// Subtitles switch beside Sound; the paused frame's phrase, with the camera move's chip hidden under
// it; their look and place inside a 9:16 frame at desktop and phone widths, in both themes: white type
// over footage, dark type on a white pill over motion graphics; and the one drawing the animatic and
// the film share: a phrase on two lines with a clear gap at 1080 x 1920, and the word being said
// readable against its edge on a bright frame and a dark one. Nothing costs money.
// Run: node test/storyboard/subtitles.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { readBoards, readBrief } from '../../skills/storyboard/scripts/board.mjs'
import { checkBoard } from '../../skills/storyboard/scripts/checks.mjs'
import { readTakes } from '../../skills/storyboard/scripts/media.mjs'
import { cardsOf, handCutWords, MAX_WORDS, PHRASE_LEAD, subtitleBox, subtitleBoxShown, subtitleState, subtitleTrack, timeWritten } from '../../skills/storyboard/scripts/subtitles.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const scripts = join(skills, 'storyboard/scripts')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const texts = chunks => chunks.map(chunk => chunk.words.map(word => word.text).join(' '))
const near = (one, two) => Math.abs(one - two) < 0.0005

// No colour written in subtitles.css's rules: the film's colours are tokens, set once on .board-subs,
// since the film's page has no studio theme.
const subtitlesCss = readFileSync(join(skills, 'design-loop/scripts/subtitles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const filmColours = /\.board-subs \{[^}]*\}/.exec(subtitlesCss)[0]
assert.ok(/^(?:\s*--board-subs-[\w-]+: [^;]+;)+/.test(filmColours.slice(filmColours.indexOf('{') + 1)), 'the film\'s colours open .board-subs')
assert.deepEqual(subtitlesCss.replace(filmColours, '').match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|lab)\(/gi) ?? [], [], 'subtitles.css writes colours only as tokens')

// ---- Phrases from word times: each word 0.3 s apart, with pauses where gaps says, in seconds after
// the word at that index.
function heardOf(line, gaps = {}) {
  let at = 0.1
  return line.replace(/[,.?]/g, '').split(' ').map((word, index) => {
    const item = { word, start: Math.round(at * 1000) / 1000, end: Math.round((at + 0.25) * 1000) / 1000 }
    at += 0.3 + (gaps[index] ?? 0)
    return item
  })
}
const long = 'When it rains your plants still need you so check the soil first.'
const pauses = { 2: 0.4, 7: 0.35 }
// With no parts, the last shot is the end card, which shows none: each board here ends on one.
const END = { in: 20 }
const { chunks: longChunks } = subtitleTrack([{ in: 0, vo: long, voice: { words: heardOf(long, pauses) } }, END])
assert.deepEqual(texts(longChunks), ['When it rains', 'your plants', 'still need you', 'so check', 'the soil first.'])
// The same line with its pause after "still": the phrases move with it.
assert.deepEqual(texts(subtitleTrack([{ in: 0, vo: long, voice: { words: heardOf(long, { 5: 0.4 }) } }, END]).chunks), ['When it rains', 'your plants still', 'need you', 'so check', 'the soil first.'])
assert.ok(longChunks.every(chunk => chunk.words.length <= MAX_WORDS), 'at most 3 words a phrase')
for (const after of Object.keys(pauses).map(Number)) {
  const word = heardOf(long)[after].word
  assert.ok(longChunks.some(chunk => chunk.words[chunk.words.length - 1].text === word), `a phrase ends at the pause after "${word}": ${texts(longChunks).join(' | ')}`)
}
assert.ok(!longChunks.some(chunk => ['the', 'your', 'so'].includes(chunk.words[chunk.words.length - 1].text)), 'no phrase ends on a word that leans on the next')
const nextStart = index => longChunks[index + 1]?.start ?? Infinity
assert.ok(longChunks.every((chunk, index) => near(chunk.start, Math.max(0, chunk.words[0].start - PHRASE_LEAD)) && chunk.end >= Math.min(chunk.words.at(-1).end, nextStart(index)) && chunk.end <= nextStart(index)), 'each phrase shows PHRASE_LEAD before its first word and stays until its last is said or the next shows, never over it')
// After a long pause, a phrase leaves soon after its last word, and none shows until the next's lead.
const paused = 'Water them now. Then rest.'
const pausedChunks = subtitleTrack([{ in: 0, vo: paused, voice: { words: heardOf(paused, { 2: 1.2 }) } }, END]).chunks
assert.deepEqual(texts(pausedChunks), ['Water them now.', 'Then rest.'])
assert.ok(pausedChunks[0].end - pausedChunks[0].words.at(-1).end <= 0.3 + 0.0005 && pausedChunks[0].end < pausedChunks[1].start, `gone ${Math.round((pausedChunks[0].end - pausedChunks[0].words.at(-1).end) * 1000)} ms after "now." and through the 1.2 s pause, back ${PHRASE_LEAD} s before "Then": ${JSON.stringify(pausedChunks.map(chunk => [chunk.start, chunk.end]))}`)
ok(`phrases from word times: ${texts(longChunks).join(' | ')}; 3 words at most, broken at the pauses, never after "the"; each shown ${PHRASE_LEAD} s before its first word, and gone 0.3 s after its last through a long pause`)

// ---- Onto the film's timeline: a word at its shot's start plus its time in the shot's cut; a line
// ends a phrase; the end card's line shows none.
const track = subtitleTrack([
  { in: 0, vo: 'Forgot to water again?', voice: { words: heardOf('Forgot to water again?', { 2: 0.3 }) } },
  { in: 3, kind: 'motion', vo: 'Meet Leafy.', voice: { words: heardOf('Meet Leafy.') } },
  { in: 4.5, vo: 'Get Leafy.', voice: { words: heardOf('Get Leafy.') } },
], { on: true, total: 6 })
assert.equal(track.on, true)
assert.deepEqual(texts(track.chunks), ['Forgot to water', 'again?', 'Meet Leafy.'])
assert.deepEqual(track.chunks[2].words.map(word => [word.start, word.end]), [[3.1, 3.35], [3.4, 3.65]], 'shot 2\'s words at 3 s plus their time in its cut')
assert.deepEqual(track.chunks.map(chunk => chunk.over), ['footage', 'footage', 'motion'], 'over footage, or over motion graphics on a motion shot')
assert.deepEqual(Object.keys(track.chunks[0]), ['start', 'end', 'over', 'words'])
// A line that runs on into the next shot's ends where the next one starts: one phrase at a time.
const runOn = subtitleTrack([{ in: 0, vo: 'Forgot to water again?', voice: { words: heardOf('Forgot to water again?', { 2: 0.3 }) } }, { in: 1.4, vo: 'Meet Leafy.', voice: { words: heardOf('Meet Leafy.') } }, END]).chunks
assert.deepEqual(runOn.map(chunk => [chunk.start, chunk.end]), [[0, 1.2], [1.2, 1.425], [1.425, 2.35]], '"again?" is said from 1.3 to 1.55 s and "Meet" from 1.5 s: its phrase shows once "again?" has been marked for half of it, never two phrases at once')
assert.deepEqual(Object.keys(track.chunks[0].words[0]), ['text', 'start', 'end'])
// A short last word said right before the next phrase's lead is still marked: "na" from 2.06 to
// 2.14 s, "mag-monitor" from 2.14 s, whose phrase shows at 2.1 s, not 2.04 s.
const short = 'ang hirap na mag-monitor ng attendance.'
const shortChunks = subtitleTrack([{ in: 0, vo: short, voice: { words: [[1.61, 1.75], [1.75, 1.99], [2.06, 2.14], [2.14, 2.87], [2.87, 3.05], [3.05, 3.64]].map(([start, end], index) => ({ word: short.split(' ')[index], start, end })) } }, END]).chunks
assert.deepEqual(texts(shortChunks), ['ang hirap na', 'mag-monitor ng attendance.'])
assert.deepEqual([shortChunks[0].end, shortChunks[1].start], [2.1, 2.1], '"na" marked from 2.06 to 2.1 s')
// A take laid whole: the film lays it from its first line on its shot, so a line sounds where it was
// read, here 1 s before its shot starts, as the shots are not fitted to the voice, and its words go
// with it; a stale take plays each cut from its shot's start, and its words start there.
const laid = stale => subtitleTrack([
  { in: 0, vo: 'Forgot to water again?', voiceStale: stale, voice: { at: 0.2, words: heardOf('Forgot to water again?') } },
  { in: 2.7, vo: 'Meet Leafy.', voiceStale: stale, voice: { at: 1.9, words: heardOf('Meet Leafy.') } },
  END,
]).chunks
assert.deepEqual(laid(false).at(-1).words.map(word => [word.text, word.start]), [['Meet', 1.8], ['Leafy.', 2.1]], 'line 2 where the take says it: 1.9 s into the take, 0.2 s after line 1\'s cut starts on the film at 0 s')
assert.deepEqual(laid(false).flatMap(chunk => chunk.words).slice(0, 4).map(word => word.start), [0.1, 0.4, 0.7, 1], 'line 1 on its shot')
assert.deepEqual(laid(true).at(-1).words.map(word => [word.text, word.start]), [['Meet', 2.8], ['Leafy.', 3.1]], 'a stale take: each cut from its shot\'s start')
ok('onto the film\'s timeline: a take laid whole puts each line where it was read, a stale one each cut at its shot\'s start; a short last word still marked before the next phrase shows; { on, chunks: [{ start, end, over, words: [{ text, start, end }] }] }, none on the end card')

// ---- The words as written: the voice says "leafy dot app" and "three ninety-nine", the subtitles
// show leafy.app and $3.99 over the time of those words.
const said = heardOf('Get Leafy at leafy dot app for three ninety-nine a month.')
const written = timeWritten('Get Leafy at leafy.app for $3.99 a month.', said)
assert.deepEqual(written.map(word => word.text), ['Get', 'Leafy', 'at', 'leafy.app', 'for', '$3.99', 'a', 'month.'])
const timeOf = text => written.find(word => word.text === text)
assert.deepEqual([timeOf('leafy.app').start, timeOf('leafy.app').end], [said[3].start, said[5].end], 'leafy.app over "leafy dot app"')
assert.deepEqual([timeOf('$3.99').start, timeOf('$3.99').end], [said[7].start, said[8].end], '$3.99 over "three ninety-nine"')
// Two written words heard as one share its time by letters, the word before it or after it; a word
// missed in a pause keeps the pause.
const timesOf = (line, heard) => timeWritten(line, heard).map(word => [word.text, word.start, word.end])
assert.deepEqual(timesOf('kahit nasa biyahe ka.', [{ word: 'kahit', start: 0, end: 0.2 }, { word: 'nasubiahi', start: 0.3, end: 1.3 }, { word: 'ka.', start: 1.4, end: 1.6 }]), [['kahit', 0, 0.2], ['nasa', 0.3, 0.7], ['biyahe', 0.7, 1.3], ['ka.', 1.4, 1.6]], '"nasa biyahe" heard "nasubiahi"')
assert.deepEqual(timesOf('Sa ClockTap, kita mo.', [{ word: 'saclocktap,', start: 0.1, end: 1.1 }, { word: 'kita', start: 1.3, end: 1.5 }, { word: 'mo.', start: 1.5, end: 1.7 }]).slice(0, 2), [['Sa', 0.1, 0.3], ['ClockTap,', 0.3, 1.1]], '"Sa ClockTap" heard "saclocktap"')
assert.deepEqual(timesOf('Water them now.', [{ word: 'water', start: 0.1, end: 0.4 }, { word: 'now.', start: 0.9, end: 1.2 }]), [['Water', 0.1, 0.4], ['them', 0.4, 0.9], ['now.', 0.9, 1.2]], '"them" missed between two words heard')
ok('the words as written, leafy.app and $3.99, each over the time of the words the voice says for it')

// ---- Which shots show them.
assert.equal(subtitleState({ vo: 'One tap. Done.', super: 'One tap. Done.', voice: { words: said } }), 'shown', 'a headline that says the line leaves the subtitles on')
assert.equal(subtitleState({ vo: 'One tap marks it done.', super: 'One tap. Done.', voice: { words: said } }), 'shown', 'a headline that says part of the line leaves the subtitles on')
assert.equal(subtitleState({ vo: 'Meet Leafy.', subtitles: false, voice: { words: said } }), 'off')
assert.equal(subtitleState({ vo: 'Meet Leafy.' }), 'unheard')
assert.equal(subtitleState({ vo: '' }), null)
// The check: a headline that says the whole line, where the subtitles carry it; key words pass.
const headlineChecks = (headline, state = 'shown', subtitles = true) => checkBoard({ shots: [{ label: 'A--s1', n: 1, duration: 2, over: 0, super: headline, vo: 'Sino ang late? Sino ang absent?', subtitleState: state }], brief: { brand: [], subtitles }, size: [1080, 1920], total: 2 }).checks.map(check => check.text)
assert.deepEqual(headlineChecks('Sino ang late? Sino ang absent?'), ['The headline “Sino ang late? Sino ang absent?” says the whole voice line, which the subtitles carry. Make the headline the key words, not the whole line.'])
assert.deepEqual(headlineChecks('Sino ang late?'), [], 'the key words pass')
assert.deepEqual(headlineChecks('Sino ang late? Sino ang absent?', 'card'), [], 'a card says its words itself')
assert.deepEqual(headlineChecks('Sino ang late? Sino ang absent?', 'shown', false), [], 'no subtitles, nothing carries the line')
assert.equal(subtitleState({ vo: 'Meet Leafy.', voice: { words: said } }, { card: true }), 'card')
assert.equal(subtitleState({ vo: 'Meet Leafy.', subtitles: false, voice: { words: said } }, { card: true }), 'off', 'turned off says so, even on a card')
const parted = [{ part: 'hook' }, { part: 'logo' }, { part: 'product' }, { part: 'end' }]
assert.deepEqual([...cardsOf(parted)], [parted[1], parted[3]], 'the logo beat and the end card')
const unparted = [{}, {}, {}]
assert.deepEqual([...cardsOf(unparted)], [unparted[2]], 'with no parts, the last shot')

// ---- A take cut by hand: its lines are voice/ records naming the whole take and their cut. The words
// are heard once from the whole take and kept; each line's are timed from its cut's start.
const handDir = mkdtempSync(join(tmpdir(), 'storyboard-hand-'))
mkdirSync(join(handDir, 'voice-takes'))
mkdirSync(join(handDir, 'voice'))
writeFileSync(join(handDir, 'voice-takes/whole-1.mp3'), 'take')
const cuts = [['hook', 'Forgot to water again?', 0, 1.7], ['logo', 'Meet Leafy.', 1.7, 2.9]]
for (const [id, line, from, to] of cuts) {
  writeFileSync(join(handDir, `voice/${id}-1.mp3`), 'cut')
  writeFileSync(join(handDir, `voice/${id}-1.json`), JSON.stringify({ file: `${id}-1.mp3`, shot: id, label: `A-water--${id}`, said: line, voice: 'Leda', take: `one take of the whole script, voice-takes/whole-1.mp3, cut at ${from.toFixed(2)} to ${to.toFixed(2)} s`, cost: 0.003, seconds: to - from, created: `2026-12-07T10:0${cuts.findIndex(cut => cut[0] === id)}:00.000Z` }))
}
const whole = [...heardOf('Forgot to water again?'), ...heardOf('Meet Leafy.').map(word => ({ ...word, start: word.start + 1.8, end: word.end + 1.8 }))]
let heardTimes = 0
const hear = () => { heardTimes++; return { by: 'whisper-cli', words: whole } }
const [handTake] = readTakes(handDir)
assert.deepEqual(handTake.lines.map(line => line.cut), [{ from: 0, to: 1.7 }, { from: 1.7, to: 2.9 }])
// The logo's cut was trimmed of its silence after it was cut at 1.7 s: its sound starts at 1.8 s.
const placedAt = []
const place = (takeFile, cutFile, cut) => { placedAt.push(cutFile.split('/').pop()); return cut.from === 0 ? 0 : 1.8 }
const heardTake = handCutWords(handDir, handTake, hear, place)
assert.deepEqual(heardTake.lines[1].words.map(word => [word.word, word.start]), [['Meet', 0.1], ['Leafy', 0.4]], 'the logo line\'s words from 1.8 s into the whole take, where its cut\'s sound starts')
assert.ok(existsSync(join(handDir, 'voice-takes/words/whole-1.json')))
assert.deepEqual(JSON.parse(readFileSync(join(handDir, 'voice-takes/words/whole-1.json'), 'utf8')).starts, { 'hook-1.mp3': 0, 'logo-1.mp3': 1.8 }, 'where each cut starts, kept')
assert.deepEqual(handCutWords(handDir, handTake, () => assert.fail('heard twice'), () => assert.fail('placed twice')).lines, heardTake.lines, 'heard and placed once, then kept')
assert.equal(heardTimes, 1)
assert.deepEqual(placedAt, ['hook-1.mp3', 'logo-1.mp3'])
assert.equal(readTakes(handDir).length, 1, 'the kept words are no take')
const handTrack = subtitleTrack([{ in: 0, vo: 'Forgot to water again?', voice: { words: heardTake.lines[0].words } }, { in: 2.5, vo: 'Meet Leafy.', voice: { words: heardTake.lines[1].words } }, END])
assert.deepEqual(handTrack.chunks[handTrack.chunks.length - 1].words.map(word => word.start), [2.6, 2.9])
ok('a take cut by hand: its words heard once from the whole take and kept in voice-takes/words/, each line\'s from where its cut\'s sound starts, found once and kept, then onto the film at its shot')

// ---- The Leafy reel, its brief with no Subtitles line, so they are on: the water shot's headline
// says its whole line, the end card is turned off as well, and the hook's caption sits where the
// subtitles go.
const repo = mkdtempSync(join(tmpdir(), 'storyboard-subtitles-'))
const videoDir = join(repo, '.storyboard/subs')
cpSync(join(here, 'beats'), videoDir, { recursive: true })
assert.equal(readBrief(videoDir).subtitles, true, 'on with no Subtitles line')
const brief = readFileSync(join(videoDir, 'brief.md'), 'utf8')
writeFileSync(join(videoDir, 'brief.md'), `${brief}\nSubtitles: off\n`)
assert.equal(readBrief(videoDir).subtitles, false, '"Subtitles: off" turns them off')
writeFileSync(join(videoDir, 'brief.md'), `${brief}\nDisplay font: Leafy Sans, \`fonts/leafy-sans.woff2\`\n`)
assert.deepEqual(readBrief(videoDir).displayFont, { family: 'Leafy Sans', src: 'fonts/leafy-sans.woff2' })
writeFileSync(join(videoDir, 'brief.md'), `${brief}\nDisplay font: fonts/display.ttf\n`)
assert.deepEqual(readBrief(videoDir).displayFont, { family: null, src: 'fonts/display.ttf' }, 'the family is optional')
writeFileSync(join(videoDir, 'brief.md'), `${brief}\nDisplay font: Leafy Sans, \`fonts/leafy-sans.woff2\`\n`)
const boardFile = join(videoDir, 'round-2/A-water.board.json')
const board2 = JSON.parse(readFileSync(boardFile, 'utf8'))
board2.shots.find(shot => shot.id === 'water').vo = 'One tap. Done.'
board2.shots.find(shot => shot.id === 'end').subtitles = false
writeFileSync(boardFile, JSON.stringify(board2))
// The hook's caption moves up from y 1600 into where the subtitles go.
const hookFile = join(videoDir, 'round-2/A-water--hook.scene.json')
const hookScene = JSON.parse(readFileSync(hookFile, 'utf8'))
hookScene.flat.find(band => band.id === 'caption').box[1] = 1420
writeFileSync(hookFile, JSON.stringify(hookScene))
assert.deepEqual(readBoards(join(videoDir, 'round-2'))[0].shots.map(shot => shot.subtitles), [true, true, true, true, false])

const quiet = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none' }
const build = round => execFileSync(process.execPath, [join(scripts, 'round.mjs'), `.storyboard/subs/${round}`], { cwd: repo, env: quiet, encoding: 'utf8' })
const builtBoard = round => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, `${round}.html`), 'utf8'))[1])
const built2 = build('round-2')
assert.match(built2, /check: shot 1: The subtitles land on the caption: it reaches below y 1335, where they start\./)
assert.match(built2, /check: shot 4: The headline “One tap\. Done\.” says the whole voice line, which the subtitles carry\. Make the headline the key words, not the whole line\./)
assert.match(built2, /brief: the Display font's file, fonts\/leafy-sans\.woff2, is not a font file in the video's folder or the project/)
const round2 = builtBoard('round-2')
assert.deepEqual(round2.boards[0].subtitles, { on: true, chunks: [] }, 'no take yet, no words')
assert.deepEqual(Object.values(round2.shots).map(shot => shot.subtitleState), ['unheard', 'card', 'unheard', 'unheard', 'off'])
assert.deepEqual(round2.subtitleBox, { x: 16.67, y: 69.53, w: 66.67, h: 8.85 })
assert.equal(round2.displayFont, null, 'no file, so the studio\'s font')
assert.deepEqual(subtitleBox([1080, 1920]), { x: 180, y: 1335, w: 720, h: 170 })
assert.deepEqual(subtitleBox([720, 1280]), { x: 120, y: 890, w: 480, h: 113 }, 'scaled for a smaller 9:16')

// Round 3: a take of the voice-over cut to fit the shots, its words heard, a pause in the hook's line.
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-3'), { recursive: true, filter: source => !source.endsWith('changes.json') })
for (const dir of ['voice-takes', 'voice']) mkdirSync(join(videoDir, dir))
const silence = (file, seconds) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', String(seconds), '-b:a', '64k', file])
silence(join(videoDir, 'voice-takes/take-1.mp3'), 15)
const lines = Object.values(round2.shots).map((shot) => {
  const seconds = Math.min(shot.duration - 0.3, 0.4 * shot.spoken.split(' ').length + 0.2)
  silence(join(videoDir, `voice/${shot.id}-take1.mp3`), seconds)
  const words = shot.spoken.replace(/[,.?]/g, '').split(' ').map((word, index, all) => {
    const each = (seconds - 0.2) / all.length
    const pause = shot.id === 'hook' && index === 3 ? 0.3 : 0
    return { word, start: Math.round((0.08 + index * each + pause) * 1000) / 1000, end: Math.round((0.08 + (index + 1) * each - 0.04 + pause) * 1000) / 1000 }
  })
  return { shot: shot.id, label: shot.label, said: shot.spoken, file: `${shot.id}-take1.mp3`, from: shot.in, to: shot.in + seconds, seconds, heard: shot.spoken, words }
})
writeFileSync(join(videoDir, 'voice-takes/take-1.json'), JSON.stringify({ file: 'take-1.mp3', take: 1, round: 'round-3', variant: 'A-water', voice: 'Leda', model: 'google/gemini-2.5-pro-tts', text: 'The lines', estimate: 0.021, seconds: 15, cut: 'words', note: null, checked: true, words: { by: 'whisper-cli' }, warnings: [], lines, created: '2026-12-07T09:00:00.000Z', took: 9.5 }))
build('round-3')
const round3 = builtBoard('round-3')
const { subtitles } = round3.boards[0]
assert.equal(subtitles.on, true)
assert.ok(subtitles.chunks.every(chunk => chunk.words.length <= MAX_WORDS))
const inShot = id => subtitles.chunks.filter(chunk => chunk.words[0].start >= round3.shots[`A-water--${id}`].in && chunk.words[0].start < round3.shots[`A-water--${id}`].out)
assert.deepEqual(texts(inShot('hook')), ['Forgot to water', 'again?'], 'broken at the pause before "again?"')
assert.deepEqual(inShot('logo'), [], 'none on the logo beat')
assert.equal(texts(inShot('remind')).join(' '), 'It tells you which plant is thirsty, and when.', 'the reminder\'s words as written, with its headline, which says something else')
assert.ok(near(inShot('remind')[0].start, round3.shots['A-water--remind'].in + lines[2].words[0].start - PHRASE_LEAD), `the reminder's first phrase shows ${PHRASE_LEAD} s before its first word`)
assert.ok(near(inShot('remind')[0].words[0].start, round3.shots['A-water--remind'].in + lines[2].words[0].start), 'its first word marked as it starts')
assert.equal(texts(inShot('water')).join(' '), 'One tap. Done.', 'on under a headline that says the same words')
assert.deepEqual(inShot('end'), [], 'none on the end card, turned off')
assert.ok(subtitles.chunks.every(chunk => chunk.over === 'footage'))
ok(`the Leafy reel: ${texts(subtitles.chunks).join(' | ')}; none on the logo beat or the end card, turned off, and on under the watering shot's headline that says its line; the checks for subtitles on the hook's caption and for that headline`)

// ---- The studio: the animatic marks the word being said in step with the voice, within a frame.
const browser = await launchChromium()
const errors = []
async function open({ width = 1440, height = 900, theme = 'light' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, hasTouch: width < 700 })
  await context.addInitScript((wanted) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })
    try { localStorage.setItem('prontend-studio:theme', wanted) }
    catch {}
  }, theme)
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
  await page.goto(`${pathToFileURL(join(videoDir, 'round-3.html')).href}#b=board`)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
// The phrase the film has at a time, its word being said in brackets, -1 before the first starts,
// and the one the frame shows.
const atNow = (at) => {
  const chunk = subtitles.chunks.find(item => item.start <= at && at < item.end)
  return chunk ? `${chunk.words.map(word => word.text).join(' ')} [${chunk.words.reduce((last, word, index) => word.start <= at ? index : last, -1)}]` : ''
}
const shownOn = page => page.evaluate(() => {
  const words = [...document.querySelectorAll('.board-sub-word')]
  return document.querySelector('.board-subs').hidden ? '' : `${words.map(word => word.textContent).join(' ')} [${words.findIndex(word => word.dataset.said === 'true')}]`
})

const page = await open()
const shownNow = () => shownOn(page)
// The first frame after the page opens, on the shot it opens at, as the film has it at that time.
const opened = await open()
await opened.evaluate((at) => { seek(currentBoard(), at) }, inShot('remind')[1].start + 0.1)
await opened.reload()
await opened.waitForSelector('body[data-ready="true"]')
assert.equal(await shownOn(opened), atNow(await opened.evaluate(() => playhead)), 'the first frame after the page opens')
await opened.context().close()
await page.waitForFunction(() => lineAudio.get('voice-takes/take-1.mp3')?.readyState >= 2)
await page.evaluate(() => { stopPlaying(); playhead = 0 })
await page.keyboard.press('Space')
await page.waitForFunction(() => !lineAudio.get('voice-takes/take-1.mp3').paused)
// Each frame for 6 s: the second the voice is at and the word marked.
const samples = await page.evaluate(async () => {
  const audio = lineAudio.get('voice-takes/take-1.mp3')
  const seen = []
  for (const until = performance.now() + 6000; performance.now() < until;) {
    await new Promise(done => requestAnimationFrame(done))
    const word = document.querySelector('.board-sub-word[data-said="true"]')
    seen.push({ voice: audio.currentTime, said: word ? [[...word.parentNode.children].indexOf(word), [...word.parentNode.children].map(node => node.textContent).join(' ')] : null })
  }
  return seen
})
await page.keyboard.press('Space')
const FRAME = 1 / 30
const edges = subtitles.chunks.flatMap(chunk => [chunk.start, chunk.end, ...chunk.words.map(word => word.start)])
const wanted = (at) => {
  const chunk = subtitles.chunks.find(item => item.start <= at && at < item.end)
  const said = chunk ? chunk.words.reduce((last, word, index) => word.start <= at ? index : last, -1) : -1
  return said < 0 ? null : [said, chunk.words.map(word => word.text).join(' ')]
}
const missed = samples.filter(sample => JSON.stringify(sample.said) !== JSON.stringify(wanted(sample.voice)) && !edges.some(edge => Math.abs(edge - sample.voice) < FRAME))
assert.ok(samples.filter(sample => sample.said).length > 60, `a word marked in most frames: ${samples.filter(sample => sample.said).length} of ${samples.length}`)
assert.deepEqual(missed, [], 'the word marked is the one the voice says, within a frame')
ok(`the animatic marks the word being said in step with the voice: ${samples.length} frames over 6 s, none off by more than a frame`)

// The shot panel names why a shot has none; the Subtitles switch beside Sound hides and shows them.
const pairOf = async (label, name) => {
  await page.click(`.board-block[data-shot="${label}"]`)
  await page.click('#board-tab-story')
  return page.locator('.board-pairs dt', { hasText: new RegExp(`^${name}$`) }).locator('xpath=following-sibling::dd[1]').innerText()
}
assert.equal(await pairOf('A-water--end', 'Subtitles'), 'Off on this shot')
assert.equal(await pairOf('A-water--logo', 'Subtitles'), 'None: the card says it')
assert.equal(await pairOf('A-water--water', 'Subtitles'), 'With the voice, a phrase at a time')
assert.equal(await pairOf('A-water--remind', 'Subtitles'), 'With the voice, a phrase at a time')
assert.equal(await pairOf('A-water--hook', 'Subtitles'), 'With the voice, a phrase at a time')
const switcher = page.locator('.board-subs-switch')
assert.deepEqual([await switcher.innerText(), await switcher.getAttribute('aria-pressed'), await switcher.getAttribute('title')], ['Subtitles', 'true', 'Hide the subtitles here, key U. The film has them'])
const atPhrase = (seconds) => page.evaluate((at) => { stopPlaying(); playhead = at; startPlaying() }, seconds)
await switcher.click()
await atPhrase(subtitles.chunks[0].start + 0.2)
await page.waitForTimeout(250)
assert.equal(await page.locator('.board-subs').isHidden(), true, 'switched off, none show')
assert.equal(await page.locator('.board-caption').innerText(), 'Forgot to water again?', 'the line under the frame shows instead')
await page.keyboard.press('Space')
await page.keyboard.press('u')
assert.equal(await page.locator('.board-subs-switch').getAttribute('aria-pressed'), 'true')
ok('the shot panel says why a shot has none; the Subtitles switch beside Sound hides them, the line under the frame shows instead, and key U shows them again')

// Paused, scrubbed or stepped to another shot, the frame shows the phrase at the playhead's time and
// its word being said, as the film has them then, or none between phrases; the camera move's chip
// stays out of the picture all the while.
const moveChip = () => page.locator('.board-marks [data-chip="move"]').isVisible()
const scrubbed = []
for (let at = 0; at < round3.boards[0].total; at += 0.3) {
  const playheadNow = await page.evaluate((seconds) => { seek(currentBoard(), seconds); return playhead }, at)
  scrubbed.push([playheadNow, await shownNow(), atNow(playheadNow)])
}
assert.deepEqual(scrubbed.filter(([, shown, wanted]) => shown !== wanted), [], 'paused at each time, the phrase the film has then')
assert.ok(scrubbed.filter(([, shown]) => shown).length > 10, `a phrase at most paused times in a phrase: ${scrubbed.filter(([, shown]) => shown).length}`)
for (const label of ['A-water--remind', 'A-water--hook', 'A-water--water']) {
  await page.evaluate(name => { stopPlaying(); showShot(name) }, label)
  assert.equal(await shownNow(), atNow(await page.evaluate(() => playhead)), `stepped to ${label}`)
}
const hookPhrase = inShot('hook')[0]
await page.evaluate((at) => { seek(currentBoard(), at) }, hookPhrase.start + 0.2)
assert.equal(await shownNow(), atNow(await page.evaluate(() => playhead)))
assert.equal(await page.locator('.board-marks [data-chip="move"]').count(), 1, 'the hook has a camera move')
assert.equal(await moveChip(), false, 'its chip out of the picture')
await page.locator('.board-subs-switch').click()
assert.equal(await page.locator('.board-subs').isHidden(), true)
assert.equal(await moveChip(), false, 'out of the picture with the subtitles off too')
await page.locator('.board-subs-switch').click()
assert.equal(await shownNow(), atNow(await page.evaluate(() => playhead)))
ok(`paused, scrubbed or stepped to another shot, the frame shows the phrase the film has at that time (${scrubbed.filter(([, shown]) => shown).length} of ${scrubbed.length} times), and the camera move's chip stays out of the picture`)

// ---- Their look and place inside a 9:16 frame, as the published reels set them: centred on x 540,
// inside x 180 to 900, their middle at y 1420, about 74% down, clear of the bottom 380 px; over
// footage, heavy white type 76 px high at 1080 wide with a soft shadow and no box; over motion
// graphics, dark type on a white pill. The word being said is in the brand's emerald, #2f9e44.
const EMERALD = 'rgb(47, 158, 68)'
async function measure(page) {
  return page.evaluate(() => {
    const frame = document.querySelector('.board-subs').getBoundingClientRect()
    const line = document.querySelector('.board-subs-line')
    const text = line.getBoundingClientRect()
    const words = [...document.querySelectorAll('.board-sub-word')].map(word => word.getBoundingClientRect())
    const style = getComputedStyle(line)
    return {
      shape: frame.height / frame.width,
      centre: (text.left + text.width / 2 - frame.left) / frame.width,
      middle: (text.top + text.height / 2 - frame.top) / frame.height,
      foot: (text.bottom - frame.top) / frame.height,
      right: Math.max(text.right, ...words.map(word => word.right)) / frame.width - frame.left / frame.width,
      left: Math.min(text.left, ...words.map(word => word.left)) / frame.width - frame.left / frame.width,
      // Laid out at the frame's own pixels, and scaled with the frame as one.
      size: Number.parseFloat(getComputedStyle(document.querySelector('.board-sub-word')).fontSize) / BOARD.frame[0],
      scaled: Math.abs(frame.width - document.querySelector('.device-wrap').clientWidth) < 1,
      weight: style.fontWeight,
      colour: style.color,
      backing: style.backgroundColor,
      shadow: style.textShadow,
      boxShadow: style.boxShadow,
      marked: getComputedStyle(document.querySelector('.board-sub-word[data-said="true"]')).color,
      caption: document.querySelector('.board-caption').hidden,
      sideways: document.scrollingElement.scrollWidth > innerWidth,
    }
  })
}
function inPlace(box, name) {
  assert.ok(Math.abs(box.shape - 16 / 9) < 0.01, `${name}: measured on the 9:16 frame, ${box.shape}`)
  assert.equal(box.scaled, true, `${name}: their layer scaled to the frame`)
  assert.ok(Math.abs(box.centre - 0.5) < 0.005, `${name}: centred, at ${box.centre}`)
  assert.ok(box.middle >= 0.72 && box.middle <= 0.76, `${name}: their middle 73 to 76% down, at ${box.middle}`)
  assert.ok(box.foot <= 1540 / 1920, `${name}: clear of the bottom 380 px, foot at ${box.foot}`)
  assert.ok(box.right <= 900 / 1080 + 0.002 && box.left >= 180 / 1080 - 0.002, `${name}: inside x 180 to 900, ${box.left} to ${box.right}`)
  assert.equal(box.marked, EMERALD, `${name}: the word being said in the brand's emerald`)
  assert.equal(box.sideways, false, `${name}: no sideways scroll`)
}
// The super in the same layer: at a 1440 px window and a phone alike, it fits its box at the size and
// on the lines a 1080 x 1920 render of the frame gives, paused as playing.
const SUPERS = ['A-water--remind', 'A-water--water']
async function supersOn(page) {
  const out = []
  for (const label of SUPERS) {
    await page.evaluate(name => { stopPlaying(); showShot(name) }, label)
    out.push(await page.evaluate(() => {
      const lines = node => new Set([...(() => { const range = document.createRange(); range.selectNodeContents(node); return range.getClientRects() })()].map(rect => Math.round(rect.top))).size
      const shown = document.querySelector('.board-super')
      const frame = document.querySelector('.device-wrap').getBoundingClientRect()
      const box = shown.getBoundingClientRect()
      // The frame at 1080 x 1920: the same layer at full size, outside the studio's layout.
      const full = document.querySelector('.board-frame-space').cloneNode(true)
      Object.assign(full.style, { position: 'fixed', left: '0px', top: '0px', transform: 'none', visibility: 'hidden' })
      document.body.append(full)
      const render = full.querySelector('.board-super')
      const at1080 = { size: getComputedStyle(render).fontSize, lines: lines(render) }
      full.remove()
      return {
        text: shown.textContent,
        hidden: shown.hidden,
        size: getComputedStyle(shown).fontSize,
        lines: lines(shown),
        at1080,
        fits: shown.scrollHeight <= shown.clientHeight && shown.scrollWidth <= shown.clientWidth,
        box: [(box.left - frame.left) / frame.width, (box.top - frame.top) / frame.height, box.width / frame.width].map(value => Math.round(value * 1000) / 1000),
      }
    }))
  }
  return out
}
// Measured playing, on the first phrase once a word of it is marked and it has risen in. A page's first
// play draws the hook's 3D set for the first time, which in the tests' software GL holds the page about
// a second while the voice plays on past the phrase; on a Mac's GPU, about 50 ms. So the set is drawn
// by a play before the one measured.
async function placed(page, name) {
  const first = subtitles.chunks[0]
  const play = () => page.evaluate((at) => { stopPlaying(); playhead = at; startPlaying() }, first.start + 0.45)
  await play()
  await page.waitForFunction(() => liveCanvas.dataset.shown === 'true')
  await play()
  await page.waitForFunction((words) => {
    const line = document.querySelector('.board-subs-line')
    return [...line.children].map(word => word.textContent).join(' ') === words && line.querySelector('[data-said="true"]') && !line.getAnimations().length
  }, texts([first])[0], { polling: 'raf', timeout: 10000 }).catch(() => assert.fail(`${name}: playing, "${texts([first])[0]}" never showed with a word marked`))
  const footage = await measure(page)
  await shoot(page, name)
  await page.keyboard.press('Space')
  inPlace(footage, name)
  assert.ok(Math.abs(footage.size - 76 / 1080) < 0.002, `${name}: 76 px at 1080 wide, ${footage.size}`)
  assert.ok(Number(footage.weight) >= 800, `${name}: heavy, ${footage.weight}`)
  assert.equal(footage.colour, 'rgb(255, 255, 255)', `${name}: white over footage`)
  assert.equal(footage.backing, 'rgba(0, 0, 0, 0)', `${name}: no box over footage`)
  assert.notEqual(footage.shadow, 'none', `${name}: a soft shadow`)
  assert.equal(footage.caption, true, `${name}: no line under the frame while they show`)
  // The same phrase over motion graphics: dark type on a white pill.
  await page.evaluate(() => {
    for (const chunk of boardOf('A-water').subtitles.chunks) chunk.over = 'motion'
    subtitleDrawn.delete(subsLayer)
    renderSubtitles()
  })
  const motion = await measure(page)
  await shoot(page, name.replace('.png', '-motion.png'))
  await page.evaluate(() => {
    for (const chunk of boardOf('A-water').subtitles.chunks) chunk.over = 'footage'
    subtitleDrawn.delete(subsLayer)
    renderSubtitles()
  })
  inPlace(motion, `${name}, over motion`)
  assert.equal(motion.backing, 'rgb(255, 255, 255)', `${name}: a white pill over motion graphics`)
  assert.equal(motion.colour, 'rgb(21, 23, 27)', `${name}: dark type on it`)
  assert.equal(motion.shadow, 'none')
  assert.notEqual(motion.boxShadow, 'none', `${name}: the pill's soft shadow`)
}
await placed(page, 'subtitles-desktop-light.png')
const supersWide = await supersOn(page)
for (const [index, item] of supersWide.entries()) {
  const shot = round3.shots[SUPERS[index]]
  assert.equal(item.text, shot.super, 'the super shows paused')
  assert.equal(item.fits, true, `"${item.text}" fits its box`)
  assert.deepEqual({ size: item.size, lines: item.lines }, item.at1080, `"${item.text}" at the size and on the lines of a 1080 x 1920 render`)
  assert.ok(item.box.every((value, at) => Math.abs(value - [shot.superBox.x, shot.superBox.y, shot.superBox.w][at] / 100) <= 0.002), `"${item.text}" in its box, ${item.box}`)
}
for (const [width, height, theme, name] of [[1440, 900, 'dark', 'subtitles-desktop-dark.png'], [390, 844, 'light', 'subtitles-phone-light.png'], [390, 844, 'dark', 'subtitles-phone-dark.png']]) {
  const other = await open({ width, height, theme })
  await other.waitForFunction(() => lineAudio.get('voice-takes/take-1.mp3')?.readyState >= 2)
  await placed(other, name)
  const supers = await supersOn(other)
  assert.deepEqual(supers.map(({ box: _box, ...rest }) => rest), supersWide.map(({ box: _box, ...rest }) => rest), `${name}: each super as at a 1440 px window`)
  supers.forEach((item, index) => assert.ok(item.box.every((value, at) => Math.abs(value - supersWide[index].box[at]) <= 0.002), `${name}: "${item.text}" in its box, ${item.box}`))
  await shoot(other, name.replace('subtitles', 'super'))
  if (width < 700) {
    await other.click('#board-transport-more')
    const size = await other.locator('.board-subs-switch').boundingBox()
    assert.ok(size.height >= 43.5, `the switch is a 44 px target on a phone: ${size.height}`)
  }
  await other.context().close()
}
ok(`supers in the frame's own pixels, paused too: ${supersWide.map(item => `"${item.text}" ${item.size} on ${item.lines} line${item.lines > 1 ? 's' : ''}`).join(', ')}, fitting their boxes, the same at a 1440 px window and a phone as in a 1080 x 1920 render`)
ok('their look and place inside a 9:16 frame, desktop and phone, light and dark: centred on x 540, inside x 180 to 900, their middle 74% down, clear of the bottom 380 px; heavy white type 76 px at 1080 wide over footage, dark type on a white pill over motion graphics, the word being said in the brand\'s colour')

// ---- The one drawing the animatic and the film share, subtitle-draw.js with subtitles.css, in a frame
// of 1080 x 1920 as the film's page lays it out, in a heavy display font of this Mac: a phrase on two
// lines keeps a clear gap between them; the word being said and the white ones read at 3:1 or more
// against the edge around their letters on a bright frame and a dark one.
const drawPage = await browser.newPage({ viewport: { width: 1080, height: 1920 } })
const heavy = `data:font/ttf;base64,${readFileSync('/System/Library/Fonts/Supplemental/Arial Black.ttf').toString('base64')}`
const luminance = ([red, green, blue]) => [red, green, blue].map(value => value / 255).map(value => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
const contrastOf = (one, two) => (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05)
const BRAND = [0, 188, 125]
const drawn = {}
for (const [name, backdrop] of [['bright', [244, 241, 234]], ['dark', [14, 17, 20]]]) {
  await drawPage.setContent(`<!doctype html><style>@font-face { font-family: "Board Display"; src: url(${heavy}); } html, body { margin: 0; background: rgb(${backdrop}); } #root { position: relative; width: 1080px; height: 1920px; --frame-width: 1080px; --board-display-font: "Board Display"; --board-subs-said: rgb(${BRAND}); } ${readFileSync(join(skills, 'design-loop/scripts/subtitles.css'), 'utf8')}</style><div id="root"></div><script>${readFileSync(join(skills, 'design-loop/scripts/subtitle-draw.js'), 'utf8')}</script>`)
  await drawPage.evaluate(async (box) => {
    const layer = subtitleLayer(box)
    document.getElementById('root').append(layer)
    drawSubtitle(layer, { start: 0, end: 2, over: 'footage', words: [{ text: 'mag-monitor', start: 0, end: 0.5 }, { text: 'ng', start: 0.5, end: 0.7 }, { text: 'attendance', start: 0.7, end: 1.2 }] }, 1)
    await document.fonts.ready
  }, subtitleBoxShown([1080, 1920]))
  const lines = await drawPage.evaluate(() => [...document.querySelectorAll('.board-sub-word')].map(word => Math.round(word.getBoundingClientRect().top)))
  assert.equal(new Set(lines).size, 2, `${name}: "mag-monitor ng attendance" on two lines at 1080 wide`)
  const shot = await drawPage.screenshot({ clip: { x: 0, y: 1150, width: 1080, height: 500 } })
  const pixels = await drawPage.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
    canvas.getContext('2d').drawImage(image, 0, 0)
    return Array.from(canvas.getContext('2d').getImageData(0, 0, image.width, image.height).data)
  }, shot.toString('base64'))
  const [width, height] = [1080, 500]
  const at = index => [pixels[index * 4], pixels[index * 4 + 1], pixels[index * 4 + 2]]
  const far = (one, two) => Math.hypot(one[0] - two[0], one[1] - two[1], one[2] - two[2])
  // Rows with ink, anything far from the backdrop, and the gap between the two lines' rows.
  const inked = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => far(at(y * width + x), backdrop) > 150).some(Boolean))
  const runs = inked.reduce((list, ink, y) => (ink && !inked[y - 1] ? [...list, [y, y]] : ink ? [...list.slice(0, -1), [list.at(-1)[0], y]] : list), [])
  assert.equal(runs.length, 2, `${name}: two lines of ink, ${JSON.stringify(runs)}`)
  const gap = runs[1][0] - runs[0][1] - 1
  // The edge around a colour's letters: the pixels within 2 px of them, but their blended rim.
  const edgeContrast = (colour) => {
    const fill = Array.from({ length: width * height }, (_, index) => far(at(index), colour) < 30)
    const edge = []
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        const index = y * width + x
        if (fill[index] || far(at(index), colour) <= 90) continue
        if ([-2, -1, 0, 1, 2].some(dy => [-2, -1, 0, 1, 2].some(dx => dx * dx + dy * dy <= 4 && fill[index + dy * width + dx]))) edge.push(luminance(at(index)))
      }
    }
    return Math.round(contrastOf(luminance(colour), edge.reduce((sum, value) => sum + value, 0) / edge.length) * 100) / 100
  }
  drawn[name] = { gap, said: edgeContrast(BRAND), white: edgeContrast([255, 255, 255]) }
  // The word being said changes colour as it starts, and none before the first does: the phrase's lead.
  const marks = await drawPage.evaluate(() => {
    const layer = document.querySelector('.board-subs')
    const chunk = { start: 0.9, end: 2, over: 'footage', words: [{ text: 'Water', start: 1, end: 1.3 }, { text: 'them', start: 1.3, end: 1.6 }] }
    return [0.95, 1, 1.299, 1.3].map((at) => {
      drawSubtitle(layer, chunk, at)
      return [...layer.querySelectorAll('.board-sub-word')].findIndex(word => word.dataset.said === 'true')
    })
  })
  assert.deepEqual(marks, [-1, 0, 0, 1], `${name}: none marked in the lead, each word as it starts`)
  if (shotsDir) writeFileSync(join(shotsDir, `subtitles-drawn-${name}.png`), shot)
}
for (const [name, seen] of Object.entries(drawn)) {
  assert.ok(seen.gap >= 4, `${name}: a clear gap of ${seen.gap} px between the two lines at 1080 wide`)
  assert.ok(seen.said >= 3 && seen.white >= 3, `${name}: the word being said at ${seen.said}:1 and the white ones at ${seen.white}:1 against their edge`)
}
await drawPage.close()
ok(`the drawing the animatic and the film share: no word marked in a phrase's lead, each marked as it starts; two lines ${drawn.bright.gap} px apart at 1080 x 1920; the word being said at ${drawn.bright.said}:1 on a bright frame and ${drawn.dark.said}:1 on a dark one, the white ones at ${drawn.bright.white}:1 and ${drawn.dark.white}:1`)

assert.deepEqual(errors, [])
await browser.close()
console.log('subtitles checks passed')
