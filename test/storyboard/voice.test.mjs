// The voice-over as one take: voice.mjs sends every narrator line of a board in one request and cuts
// what comes back per shot. Atlas Cloud is a mock whose audio is real speech made on this Mac with say,
// line by line, so where each word is said is known, and whose speech-to-text sends those word times
// back: the cutting runs on real audio and nothing is spent. It checks the one request with every line
// in order; the word times kept with the take; the cuts after each line's last word on a take with an
// unusually short line and a breath inside a line longer than a real break, on one whose break is far
// from its line's share of the characters, and on one whose lines run on with no pause; the longest
// pauses when no word times come back; whisper-cli on this Mac when it is here; a new take replacing
// every cut; --use and the studio's take menu playing an older take; the words-changed state;
// the Voice card, the Make view's Voice column, the timeline and the animatic; and export's
// voice-over.mp3. storyboard.test.mjs runs it after makeview.test.mjs.
// Run: node test/storyboard/voice.test.mjs [folder for screenshots]
import { ledgerJob, ledgerJobs } from '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile, execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { alignerMissing } from '../../skills/storyboard/scripts/align.mjs'
import { readBrief } from '../../skills/storyboard/scripts/board.mjs'
import { cutFor, readTakes, takeStale } from '../../skills/storyboard/scripts/media.mjs'
import { alignWords, audioSeconds, breaksFromWords, heardMatch, localSpeech, strayWords } from '../../skills/storyboard/scripts/take.mjs'
import { takeText } from '../../skills/storyboard/scripts/video-models.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { sayLines } from './say-take.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const scripts = join(skills, 'storyboard/scripts')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const exec = promisify(execFile)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-voice-'))
const videoDir = join(repo, '.storyboard/video')
cpSync(join(here, 'video'), videoDir, { recursive: true })
// WHISPER_CLI=none: the word times come from the mock's speech-to-text, as on a Mac with no whisper.
const quiet = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none' }
const builtBoard = round => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, `${round}.html`), 'utf8'))[1])
const take = number => JSON.parse(readFileSync(join(videoDir, 'voice-takes', `take-${number}.json`), 'utf8'))
async function run(script, args, env = {}) {
  try {
    const { stdout, stderr } = await exec(process.execPath, [join(scripts, script), ...args], { cwd: repo, env: { ...quiet, ...env }, encoding: 'utf8', maxBuffer: 1 << 24 })
    return { code: 0, out: stdout + stderr }
  }
  catch (error) {
    return { code: error.code, out: `${error.stdout}${error.stderr}` }
  }
}

// ---- takeText: the direction once, then every line on its own row, with the pause asked for.
assert.equal(takeText('Say it warmly.', ['Hi.', 'Bye.']), 'Say it warmly. Read the lines after the colon in order as one continuous voiceover, nothing else, with a one-second pause between lines:\nHi.\nBye.')
assert.equal(takeText('Say it warmly. Say only the words after the colon, nothing else:', ['Hi.']), 'Say it warmly. Read the lines after the colon in order as one continuous voiceover, nothing else, with a one-second pause between lines:\nHi.')
// The breaks, from the words heard. A long line read fast and a short one read slowly: the break sits
// in the pause after the first line's last word, at 2.0 s, though the first line's share of the
// characters would put it at 4.5 s, in the 0.7 s breath of the second line, longer than the break.
const timed = (list) => list.map(([word, start, end]) => ({ word, start, end }))
const quietAt = calls => (from, to, meet) => {
  calls.push([from, to, meet])
  return meet + 0.01
}
const fastSlow = ['Seven sharp, the doors swing open and the first customers walk in.', 'Then, slowly, nothing.']
const fastWords = timed([['Seven', 0, 0.2], ['sharp,', 0.2, 0.4], ['the', 0.4, 0.5], ['doors', 0.5, 0.7], ['swing', 0.7, 0.9], ['open', 0.9, 1.1], ['and', 1.1, 1.2], ['the', 1.2, 1.3], ['first', 1.3, 1.5], ['customers', 1.5, 1.8], ['walk', 1.8, 1.9], ['in.', 1.9, 2.0], ['Then,', 2.4, 3.0], ['slowly,', 3.0, 3.6], ['nothing.', 4.3, 6.0]])
const fastPauses = [{ start: 2.0, end: 2.4 }, { start: 3.6, end: 4.3 }]
assert.deepEqual(breaksFromWords(fastWords, fastSlow, fastPauses, quietAt([])), [{ start: 2.0, end: 2.4, runOn: false }], 'the break after the last word, not at the share or the longest pause')
// A line that runs into the next with no pause is cut at the quietest point where the two words meet.
const calls = []
assert.deepEqual(breaksFromWords(timed([['One', 0, 0.3], ['tap.', 0.3, 0.6], ['Done.', 0.6, 0.9]]), ['One tap.', 'Done.'], [], quietAt(calls)), [{ start: 0.61, end: 0.61, runOn: true }])
assert.deepEqual(calls, [[0.4, 0.66, 0.6]], 'looked from 0.2 s before where the words meet to 0.06 s into the next line\'s first word')
// A real reel's cut: whisper heard "at", the next line's first word, at 8.08 s, and the take's only
// long pause comes after it, at 8.28 s. The break goes where the words meet, never in that pause,
// which would end the cut on "at"; and a cut that holds "at" fails its check.
const manualWords = timed([['ang', 6.94, 7.18], ['clock', 7.18, 7.58], ['in', 7.58, 7.74], ['nila', 7.74, 8.08], ['at', 8.08, 8.3], ['kito', 8.3, 8.74], ['mo', 8.74, 9.04]])
const manualLines = ['ang clock-in nila,', 'at kita mo']
const manualCalls = []
assert.deepEqual(breaksFromWords(manualWords, manualLines, [{ start: 8.277, end: 8.403 }], quietAt(manualCalls)), [{ start: 8.09, end: 8.09, runOn: true }], 'not the pause after "at"')
assert.deepEqual(manualCalls, [[7.88, 8.14, 8.08]], 'no further than 0.06 s into "at"')
assert.deepEqual(strayWords(manualWords, manualLines, [{ from: 6.86, to: 8.34 }, { from: 8.34, to: 9.2 }]), [[{ line: 1, word: 'at' }], []], 'a cut that ends on "at" holds the next line\'s word')
assert.deepEqual(strayWords(manualWords, manualLines, [{ from: 6.86, to: 8.09 }, { from: 8.09, to: 9.2 }]), [[], []], 'cut where the words meet, each holds its own line')
// Words misheard, merged or split keep the rest in place: "Plantcare" heard as "Plant care", "Seven
// a.m." as "7 a.m.", and a word heard that is in no line.
const heardWords = timed([['7', 0, 0.3], ['a.m.', 0.3, 0.7], ['The', 0.8, 0.9], ['shop', 0.9, 1.2], ['opens.', 1.2, 1.6], ['um', 1.9, 2.0], ['Try', 2.2, 2.4], ['Plant', 2.4, 2.7], ['care', 2.7, 3.0], ['free.', 3.0, 3.4]])
assert.deepEqual(alignWords(['seven', 'am', 'the', 'shop', 'opens', 'try', 'plantcare', 'free'], heardWords.map(item => item.word.toLowerCase().replace(/[^a-z0-9]/g, ''))), [-1, 1, 2, 3, 4, 6, 7, 9])
assert.deepEqual(breaksFromWords(heardWords, ['Seven a.m. The shop opens.', 'Try Plantcare free.'], [{ start: 1.6, end: 1.85 }, { start: 2.0, end: 2.2 }], quietAt([])), [{ start: 1.6, end: 1.85, runOn: false }], 'of two pauses, the one nearest where the lines meet, the longer')
assert.equal(breaksFromWords(timed([['Hello', 0, 0.5]]), ['Hello.', 'Goodbye.'], [], quietAt([])), null, 'a line with no word heard')
assert.ok(heardMatch('Ana clocks in with one tap.', 'On a clocks in with one tap.') > 0.6 && heardMatch('Live.', 'Try it free.') < 0.5)
ok('the take\'s text: the direction once, the lines one a row with the pause asked for; breaks after each line\'s last word, not at its share or the longest pause; a run-on break at the quietest point where the words meet; never a pause after the next line\'s first word, and a cut holding it fails its check; misheard words kept in place')

// A take cut by hand, as before voice.mjs made takes: each line a voice/ record whose take field names
// the whole take in voice-takes/, made in any order. It reads as a take, with no cut points.
const handDir = mkdtempSync(join(tmpdir(), 'storyboard-hand-'))
mkdirSync(join(handDir, 'voice-takes'))
mkdirSync(join(handDir, 'voice'))
writeFileSync(join(handDir, 'voice-takes/whole-abc.mp3'), '')
for (const [id, said, created] of [['a', 'First.', '2026-12-06T10:00:02.000Z'], ['b', 'Second.', '2026-12-06T10:00:01.000Z']]) {
  writeFileSync(join(handDir, 'voice', `${id}-1.mp3`), '')
  writeFileSync(join(handDir, 'voice', `${id}-1.json`), JSON.stringify({ file: `${id}-1.mp3`, shot: id, label: `A-x--${id}`, said, voice: 'Leda', seconds: 1, cost: 0.02, created, take: 'voice-takes/whole-abc.mp3' }))
}
const [hand] = readTakes(handDir)
assert.deepEqual([hand.src, hand.variant, hand.cost, hand.lines.map(line => line.shot)], ['voice-takes/whole-abc.mp3', 'A-x', 0.04, ['b', 'a']])
assert.equal(takeStale(hand, [{ id: 'a', spoken: 'First.' }, { id: 'b', spoken: 'Second.' }]), false, 'its lines in any order')
assert.equal(takeStale(hand, [{ id: 'a', spoken: 'First!' }, { id: 'b', spoken: 'Second.' }]), true)
assert.equal(cutFor(hand, 'a', 'First.').at, null, 'no cut points, so the animatic plays its cuts')
ok('a take cut by hand: its voice/ records with a take field read as one take of the board, its lines in any order, its cost theirs')

// Round 2 gets lines for the cutting to work at: an unusually short line, "Live.", and a breath
// inside the last line; and a first shot of 1.2 s, shorter than its line, for the animatic to play
// that line on past it. Round 3 is round 2 with every shot approved, the Make step.
const LINES = { 'hook': 'Seven a.m. The cafe opens.', 'tap-in': 'Ana clocks in with one tap.', 'live': 'Live.', 'end': 'Try ClockTap free, today.' }
const setShots = (file, change) => {
  const json = JSON.parse(readFileSync(file, 'utf8'))
  for (const shot of json.shots) change(shot)
  writeFileSync(file, JSON.stringify(json, null, 2))
}
setShots(join(videoDir, 'round-2/A-tour.board.json'), (shot) => {
  shot.vo = LINES[shot.id]
  if (shot.id === 'hook') shot.duration = 1.2
})
execFileSync(process.execPath, [join(scripts, 'round.mjs'), '.storyboard/video/round-2'], { cwd: repo, env: quiet, encoding: 'utf8' })
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-3'), { recursive: true, filter: source => !source.endsWith('changes.json') })
setShots(join(videoDir, 'round-3/A-tour.board.json'), (shot) => { shot.approved = true })
execFileSync(process.execPath, [join(scripts, 'round.mjs'), '.storyboard/video/round-3'], { cwd: repo, env: quiet, encoding: 'utf8' })
execFileSync(process.execPath, [join(scripts, 'verify.mjs'), '.storyboard/video/round-3.html'], { cwd: repo, env: quiet, encoding: 'utf8' })
// A copy for the takes on the side, so the takes above keep their numbers.
const sideDir = join(repo, '.storyboard/side')
cpSync(videoDir, sideDir, { recursive: true })
const brief = readBrief(videoDir)
const SPOKEN = ['Seven a.m. The cafe opens.', 'Ana clocks in with one tap.', 'Live.', 'Try Clock Tap free, today.']
const media = join(repo, 'media')
mkdirSync(media)

// ---- One take: one request with every line in order; its words timed by the speech-to-text on Atlas
// Cloud, once, and cut after each line's last word, the short one too, though the breath in the last
// line is longer than the break before it.
const breath = sayLines(join(media, 'breath.wav'), ['Seven a.m. The cafe opens.', 'Ana clocks in with one tap.', 'Live.', 'Try Clock Tap free, [[slnc 600]] today.'], [600, 550, 120])
const mock = await startMediaMock({ audio: breath.wav, words: breath.words })
const env = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20' }
const first = await run('voice.mjs', ['.storyboard/video', '--round', '3'], env)
assert.equal(first.code, 0, first.out)
const sent = () => mock.requests.filter(request => request.path === '/api/v1/model/generateAudio').map(request => JSON.parse(request.body))
const requests = () => sent().filter(request => !request.audio_url)
const heardRequests = () => sent().filter(request => request.audio_url)
assert.equal(requests().length, 1, 'one request for the whole voice-over')
assert.equal(heardRequests().length, 1, 'and one for its word times')
assert.deepEqual([heardRequests()[0].model, heardRequests()[0].show_utterances], ['bytedance/seed-asr-2.0', true])
assert.equal(requests()[0].text, takeText(brief.voice.direction, SPOKEN))
assert.deepEqual(requests()[0].text.split('\n').slice(1), SPOKEN, 'every line, in shot order, one a row')
assert.ok(requests()[0].model === 'google/gemini-2.5-pro-tts' && requests()[0].voice === 'Leda')
const take1 = take(1)
assert.equal(take1.cut, 'words', take1.note)
assert.equal(take1.note, null)
assert.equal(take1.words.by, 'bytedance/seed-asr-2.0')
// Made on the mock, the take costs nothing in its record; the ledger keeps the voice's estimate and its
// word times'.
const take1Estimate = Math.round((ledgerJob(take1.prediction).estimate + ledgerJobs().find(job => job.model === 'bytedance/seed-asr-2.0').estimate) * 10000) / 10000
assert.deepEqual([take1.fake, take1.estimate, take1.words.estimate], [true, 0, 0])
assert.ok(take1Estimate > ledgerJob(take1.prediction).estimate, 'the word times are priced in the take')
// Each line's words, timed from the start of its cut, as the timeline draws them.
assert.deepEqual(take1.lines.map(line => line.words.map(word => word.word).join(' ')), ['Seven a.m. The cafe opens.', 'Ana clocks in with one tap.', 'Live.', 'Try Clock Tap free, today.'])
assert.ok(take1.lines.every(line => line.words.every(word => word.start >= 0 && word.end <= line.seconds + 0.2)), 'word times from the cut\'s start')
assert.deepEqual(take1.lines.map(line => line.file), ['hook-take1.mp3', 'tap-in-take1.mp3', 'live-take1.mp3', 'end-take1.mp3'])
assert.deepEqual(readdirSync(join(videoDir, 'voice-takes')).sort(), ['take-1.json', 'take-1.mp3', 'use.json'])
// Every break falls in the pause between its lines, though the breath inside the last line, 0.6 s, is
// longer than the break before it, 0.12 s: the longest pauses alone would have cut the last line in two.
const inPause = (record, spans) => record.lines.slice(1).every((line, index) => line.from >= spans[index].end - 0.03 && record.lines[index].to <= spans[index + 1].start + 0.03)
assert.ok(inPause(take1, breath.lines), `${JSON.stringify(take1.lines.map(line => [line.from, line.to]))} against the lines ${JSON.stringify(breath.lines)}`)
// Each cut holds its own line, as heard.
assert.equal(take1.checked, true)
for (const [index, line] of take1.lines.entries()) assert.ok(heardMatch(SPOKEN[index], line.heard) >= 0.6, `cut ${index + 1} holds "${SPOKEN[index]}": heard "${line.heard}"`)
assert.deepEqual(take1.warnings, [])
for (const line of take1.lines) assert.ok(Math.abs(line.seconds - (line.to - line.from)) < 0.06, `${line.file} is ${line.seconds} s, its cut ${line.to - line.from} s`)
assert.ok(take1.lines[2].seconds < 1, 'the short line is cut short')
const board1 = builtBoard('round-3')
assert.equal(board1.boards[0].take, 'voice-takes/take-1.mp3')
assert.deepEqual(['hook', 'tap-in', 'live', 'end'].map(id => board1.shots[`A-tour--${id}`].voice.src), take1.lines.map(line => `voice/${line.file}`))
assert.deepEqual(['hook', 'tap-in', 'live', 'end'].map(id => board1.shots[`A-tour--${id}`].voSeconds), take1.lines.map(line => line.seconds), 'each cut\'s length replaces its line\'s estimate')
assert.match(board1.shots['A-tour--live'].meter, /read in 0\.\d s/)
assert.equal(board1.spent, take1.estimate, 'the take is spent once; its cuts cost nothing of their own')
const cutWords = record => record.lines.map(line => `${line.shot} ${line.from.toFixed(2)}–${line.to.toFixed(2)} s${line.heard ? ` "${line.heard}"` : ''}`).join('; ')
ok(`one take: one request with the 4 lines in order and one for its word times; cut after each line's last word, the short line and the line with a breath longer than its break each in one cut; the timing takes each cut's length: ${cutWords(take1)}`)

// ---- Lines that run on: after the first, each line runs into the next with no pause, so each of those
// breaks is cut at the quietest point where the two words meet, and the result says so.
const runOn = sayLines(join(media, 'run-on.wav'), ['Seven a.m. The cafe opens', 'Ana clocks in with one tap', 'Live', 'Try Clock Tap free today.'], [700, 0, 0])
mock.state.audio = runOn.wav
mock.state.words = runOn.words
const second = await run('voice.mjs', ['.storyboard/video', '--round', '3', '--json'], env)
assert.equal(second.code, 0, second.out)
const events = second.out.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line))
const result = events.find(event => event.type === 'result')
assert.equal(result.result.cut, 'words')
assert.equal(result.result.note, 'Lines 2 and 3 run into the next with no pause, so they are cut at the quietest point between the words. Listen to those cuts.')
assert.equal(result.shown.note, result.result.note, 'the studio gets the note with the take')
assert.ok(events.some(event => event.type === 'status' && event.text === result.result.note), 'and the job says it')
const take2 = take(2)
for (const [index, at] of [[2, runOn.lines[2].start], [3, runOn.lines[3].start]]) assert.ok(Math.abs(take2.lines[index].from - at) < 0.06 && Math.abs(take2.lines[index - 1].to - at) < 0.06, `the run-on break before line ${index + 1} at ${at.toFixed(2)} s: ${cutWords(take2)}`)
assert.ok(inPause({ lines: take2.lines.slice(0, 2) }, runOn.lines), 'the first break in its pause')
ok(`run-on lines: each break with no pause cut where the words meet, and the result says "${take2.note}": ${cutWords(take2)}`)


// ---- A new take replaces every line at once, and the earlier one stays to pick.
const board2 = builtBoard('round-3')
assert.equal(board2.boards[0].take, 'voice-takes/take-2.mp3')
assert.deepEqual(board2.boards[0].takes.map(item => item.name), ['Take 2', 'Take 1'])
assert.deepEqual(Object.values(board2.shots).map(shot => shot.voice.src), ['hook', 'tap-in', 'live', 'end'].map(id => `voice/${id}-take2.mp3`))
const used = await run('voice.mjs', ['.storyboard/video', '--round', '3', '--use', '1'], env)
assert.equal(used.code, 0, used.out)
assert.match(used.out, /^A-tour plays Take 1$/m)
assert.equal(requests().length, 2, '--use sends nothing')
assert.deepEqual(JSON.parse(readFileSync(join(videoDir, 'voice-takes/use.json'), 'utf8')), { 'A-tour': 'take-1.mp3' })
assert.deepEqual(Object.values(builtBoard('round-3').shots).map(shot => shot.voice.src), take1.lines.map(line => `voice/${line.file}`))
assert.match((await run('voice.mjs', ['.storyboard/video', '--round', '3', '--use', '9'], env)).out, /No take 9 of A-tour\. Its takes: take-2\.mp3, take-1\.mp3/)
ok('a new take replaces every line\'s cut at once and plays; take 1 stays, and --use 1 plays it again for nothing')

// ---- Words changed: round 4 rewords the last line. The take is marked on every line; shot 4 has no
// cut, as its cut says the old words; the others keep theirs.
cpSync(join(videoDir, 'round-3'), join(videoDir, 'round-4'), { recursive: true, filter: source => !source.endsWith('changes.json') })
const board4File = join(videoDir, 'round-4/A-tour.board.json')
const shots4 = JSON.parse(readFileSync(board4File, 'utf8'))
Object.assign(shots4.shots[3], { vo: 'Try ClockTap free this week.', approved: false })
writeFileSync(board4File, JSON.stringify(shots4, null, 2))
execFileSync(process.execPath, [join(scripts, 'round.mjs'), '.storyboard/video/round-4'], { cwd: repo, env: quiet, encoding: 'utf8' })
const board4 = builtBoard('round-4')
assert.deepEqual(board4.boards[0].takes.map(item => [item.name, item.stale]), [['Take 2', true], ['Take 1', true]])
assert.deepEqual(Object.values(board4.shots).map(shot => [shot.id, Boolean(shot.voice), shot.voiceStale]), [['hook', true, true], ['tap-in', true, true], ['live', true, true], ['end', false, true]])
assert.equal(board4.shots['A-tour--end'].measured, false, 'the changed line is timed by its estimate again')
ok('words changed: every take of the board is marked, the changed line loses its cut and its measured length, the others keep theirs')

// ---- The studio, with the studio server, which makes the takes, and a helper waiting for notes: the
// Voice card, the take menu, the Make view's Voice column, the timeline, the animatic, and a new take
// from the card.
const studio = await startStudio({ ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none', ...env })
const inbox = spawn(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), '.storyboard/video'], { cwd: repo, env: { ...quiet, ...env } })
// A check that fails ends the test early: the inbox goes with it.
process.on('exit', () => inbox.kill())
let inboxOut = ''
inbox.stdout.on('data', (chunk) => { inboxOut += chunk })
inbox.stderr.on('data', (chunk) => { inboxOut += chunk })
const browser = await launchChromium()
const errors = []
async function open(round, hash = 'b=board', colorScheme = 'light') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme, permissions: ['clipboard-read', 'clipboard-write'] })
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
  await page.goto(`${pathToFileURL(join(videoDir, `${round}.html`)).href}#${hash}`)
  await page.waitForSelector('body[data-ready="true"]')
  await page.waitForFunction(() => document.body.dataset.agent === 'waiting', null, { timeout: 8000 })
  return page
}
const words = locator => locator.evaluate(node => node.innerText.replace(/\s+/g, ' ').trim())
const voiceCard = page => page.locator('.board-step', { has: page.locator('h3', { hasText: /^Voice$/ }) })
const playing = page => page.evaluate(() => voAudio.src.replace(/^.*\/\.storyboard\/video\//, ''))
// What the animatic sounds: the board's second, and each audio playing with the second it is at.
const sounding = page => page.evaluate(() => ({
  now: playing ? playing.from + (performance.now() - playing.startedAt) / 1000 : null,
  audio: Object.fromEntries([...lineAudio.values()].filter(audio => !audio.paused).map(audio => [audio.src.replace(/^.*\/\.storyboard\/video\//, ''), audio.currentTime])),
}))
const pause = ms => new Promise(done => setTimeout(done, ms))
// How far src runs from where it should be once it sounds, at most over looks 80 ms apart:
// where(now) is the second of src that should sound at the board's second now.
async function offBy(page, src, where, looks = 5) {
  // From when it sounds: its second moves between two frames.
  await page.waitForFunction(async (wanted) => {
    const audio = lineAudio.get(wanted)
    if (!audio || audio.paused) return false
    const before = audio.currentTime
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
    return audio.currentTime !== before
  }, src, { timeout: 10000 })
  let worst = 0
  for (let look = 0; look < looks; look++) {
    const { now, audio } = await sounding(page)
    assert.ok(src in audio, `${src} plays at ${now?.toFixed(2)} s: ${JSON.stringify(audio)}`)
    worst = Math.max(worst, Math.abs(audio[src] - where(now)))
    await pause(80)
  }
  return worst
}
// The frames over ms whose subtitles are not what the film shows with the voice that plays now, within
// 50 ms: src sounds base seconds into the film, plus its own second. The film lays the take whole, so a
// line sounds where it was read, and a shot's cut where that line sounds. { looks, off: [drawn, at] }.
async function subtitlesOff(page, src, base, ms = 700) {
  return page.evaluate(async ({ src, base, ms }) => {
    const chunks = currentBoard().subtitles.chunks
    const audio = lineAudio.get(src)
    const layer = document.querySelector('.board-subs')
    const shownAt = (t) => {
      const chunk = subtitleAt(chunks, t)
      return chunk ? `${chunk.words.map(word => word.text).join(' ')} #${chunk.words.findLastIndex(word => word.start <= t)}` : null
    }
    const off = []
    let looks = 0
    for (const until = performance.now() + ms; performance.now() < until;) {
      await new Promise(done => requestAnimationFrame(done))
      if (audio.paused) continue
      const at = base + audio.currentTime
      const words = [...layer.querySelectorAll('.board-sub-word')]
      const drawn = layer.hidden ? null : `${words.map(span => span.textContent).join(' ')} #${words.findIndex(span => span.dataset.said === 'true')}`
      looks++
      if (![-0.05, -0.025, 0, 0.025, 0.05].some(by => shownAt(at + by) === drawn)) off.push([drawn, Math.round(at * 1000) / 1000])
    }
    return { looks, off }
  }, { src, base, ms })
}
const waitBoard = (page, seconds) => page.waitForFunction(at => playing && playing.from + (performance.now() - playing.startedAt) / 1000 > at, seconds, { timeout: 10000 })
const silent = page => page.evaluate(() => [...lineAudio.values()].every(audio => audio.paused) && voAudio.paused)
// A click on the timeline at the board's second at, as a scrub.
// The lane is measured in the page, as the timeline draws itself again at each shot while it plays.
async function scrub(page, at) {
  const { x, y } = await page.evaluate((seconds) => {
    const box = document.querySelector('.board-track[data-current="true"] .board-lane').getBoundingClientRect()
    return { x: box.left + seconds / currentBoard().total * box.width, y: box.top + box.height / 2 }
  }, at)
  await page.mouse.click(x, y)
}
const shoot = (page, name, locator) => shotsDir && (locator ?? page).screenshot({ path: join(shotsDir, name) })
async function showMake(page, label) {
  await page.click(`.board-block[data-shot="${label}"]`)
  await page.click('#board-tab-make')
}

// Round 3 plays take 1, picked above. The card: the shot's line with Play the whole take beside it,
// the take menu, and a new take of the whole voice-over at its real price.
const page = await open('round-3')
await showMake(page, 'A-tour--live')
const card = voiceCard(page)
assert.equal(await card.locator('.board-step-state').textContent(), 'Made ✓')
assert.match(await words(card.locator('.board-take')), /^▶ 0\.\d s · Leda Play the whole take$/)
assert.deepEqual(await card.locator('.board-take-menu option').allTextContents(), [`Take 2 · ${Math.round(take2.seconds * 10) / 10} s`, `Take 1 · ${Math.round(take1.seconds * 10) / 10} s`])
assert.equal(await card.locator('.board-take-menu').inputValue(), 'voice-takes/take-1.mp3')
const price = await page.evaluate(estimate => money(estimate), take1Estimate)
assert.equal(await words(card.locator('.board-main')), `New take of the whole voice-over · ${price}`)
assert.equal(await page.evaluate(() => money(takeCost(currentBoard()))), price, 'the button\'s price is what the take is estimated at')
await card.locator('.board-take .board-round').click()
assert.equal(await playing(page), 'voice/live-take1.mp3')
await card.locator('.board-whole-take').click()
assert.equal(await playing(page), 'voice-takes/take-1.mp3')
await shoot(page, 'voice-card.png', card)
ok(`the Voice card: "${await words(card.locator('.board-take'))}", plays the shot's cut and the whole take; the take menu; "${await words(card.locator('.board-main'))}"`)

// Pick Take 2 in the menu: every line plays its cut of take 2 at once, and the studio server keeps it.
await card.locator('.board-take-menu').selectOption('voice-takes/take-2.mp3')
assert.deepEqual(await page.evaluate(() => Object.values(BOARD.shots).map(shot => shot.voice.src)), ['hook', 'tap-in', 'live', 'end'].map(id => `voice/${id}-take2.mp3`))
await voiceCard(page).locator('.board-take .board-round').click()
assert.equal(await playing(page), 'voice/live-take2.mp3')
await page.waitForFunction(() => document.getElementById('toast').textContent === 'A tour plays Take 2.' || /plays Take 2\.$/.test(document.getElementById('toast').textContent), null, { timeout: 30000 })
assert.deepEqual(JSON.parse(readFileSync(join(videoDir, 'voice-takes/use.json'), 'utf8')), { 'A-tour': 'take-2.mp3' })
await page.selectOption('.board-take-menu', 'voice-takes/take-1.mp3')
await page.waitForFunction(() => /plays Take 1\.$/.test(document.getElementById('toast').textContent), null, { timeout: 30000 })
assert.deepEqual(JSON.parse(readFileSync(join(videoDir, 'voice-takes/use.json'), 'utf8')), { 'A-tour': 'take-1.mp3' })
assert.equal(requests().length, 2, 'picking a take sends nothing to Atlas Cloud')
ok('the take menu: picking take 2 plays its cuts at once and the studio server keeps it in use.json, for nothing; back to take 1 the same way')

// The Make view: the Voice column's head makes the one take; each cell plays its shot's cut.
await page.keyboard.press('m')
const head = page.locator('.make-head[data-column="voice"]')
assert.equal(await head.locator('.make-hint').textContent(), 'The narrator reads every line in one take.')
assert.equal(await words(head.locator('.make-all')), `New take of the whole voice-over · ${price}`)
const cell = id => page.locator(`.make-row[data-shot="A-tour--${id}"] .make-cell[data-kind="voice"]`)
for (const [index, id] of ['hook', 'tap-in', 'live', 'end'].entries()) {
  assert.equal(await words(cell(id).locator('.board-take')), `▶ ${Math.round(take1.lines[index].seconds * 10) / 10} s · Leda`)
  assert.equal(await cell(id).locator('.board-main').count(), 0, 'no Make in a voice cell: the head makes the take')
}
await cell('tap-in').locator('.board-round').click()
assert.equal(await playing(page), 'voice/tap-in-take1.mp3')
await shoot(page, 'make-view-voice.png')
await shoot(page, 'make-view-voice-column.png', page.locator('.make-table'))
ok('the Make view: the Voice head\'s one New take of the whole voice-over with its price; each cell its cut with a play button and no Make of its own')

// ---- The animatic, on a fresh take: the take plays as one track, sought to the cut of the shot where
// play starts, loaded before play. From shot 1 and from shot 3 it sounds in time with the board; a
// pause stops it, a scrub moves it with the playhead, and a shot played on its own plays its own cut.
// The subtitles go with the voice that plays.
await page.keyboard.press('v')
const at = take1.lines.map(line => line.from)
const inOf = id => builtBoard('round-3').shots[`A-tour--${id}`].in
assert.ok(await page.evaluate(() => lineAudio.get('voice-takes/take-1.mp3')?.readyState >= 2), 'the take is loaded before play')
await page.evaluate(() => { stopPlaying(); playhead = 0 })
await page.keyboard.press('Space')
await page.waitForFunction(() => !lineAudio.get('voice-takes/take-1.mp3').paused)
const fromStart = await offBy(page, 'voice-takes/take-1.mp3', now => at[0] + now)
await waitBoard(page, inOf('tap-in') + 0.3)
const throughShot2 = await offBy(page, 'voice-takes/take-1.mp3', now => at[0] + now)
assert.deepEqual(Object.keys((await sounding(page)).audio), ['voice-takes/take-1.mp3'], 'one track, no cuts')
assert.ok(fromStart < 0.03 && throughShot2 < 0.03, `the take is ${fromStart.toFixed(3)} s off at the start and ${throughShot2.toFixed(3)} s off in shot 2`)
// The subtitles go with the take, where the film lays it: its first line on its shot, the shots not
// fitted to the voice, so a later line sounds away from its shot's start.
const laid = inOf('hook') - at[0]
assert.ok(['tap-in', 'live'].some((id, index) => Math.abs(inOf(id) - (laid + at[index + 1])) > 0.2), 'a line sounds away from its shot\'s start')
assert.ok(builtBoard('round-3').boards[0].subtitles.chunks.length > 0, 'the board has subtitles')
const wordsFromStart = await subtitlesOff(page, 'voice-takes/take-1.mp3', laid)
assert.ok(wordsFromStart.looks >= 10 && !wordsFromStart.off.length, `from shot 1, the subtitles drawn as the film has them with the take: ${JSON.stringify(wordsFromStart)}`)
await page.keyboard.press('Space')
assert.ok(await silent(page), 'a pause stops it')
await page.evaluate(() => { playhead = BOARD.shots['A-tour--live'].in })
await page.keyboard.press('Space')
await page.waitForFunction(() => !lineAudio.get('voice-takes/take-1.mp3').paused)
const fromShot3 = await offBy(page, 'voice-takes/take-1.mp3', now => at[2] + now - inOf('live'))
assert.ok(fromShot3 < 0.03, `from shot 3 the take starts at its cut and is ${fromShot3.toFixed(3)} s off`)
const wordsFromShot3 = await subtitlesOff(page, 'voice-takes/take-1.mp3', laid)
assert.ok(wordsFromShot3.looks >= 10 && !wordsFromShot3.off.length, `from shot 3, the subtitles go with the line it plays: ${JSON.stringify(wordsFromShot3)}`)
await scrub(page, 0.3)
await page.waitForFunction(() => playing && playing.from < 1)
const scrubbed = await offBy(page, 'voice-takes/take-1.mp3', now => at[0] + now)
assert.ok(scrubbed < 0.03, `a scrub to 0.3 s moves the take with it, ${scrubbed.toFixed(3)} s off`)
await page.keyboard.press('Space')
assert.ok(await silent(page))
// The script view folds the shot panel; a click on a beat's row opens its shot there, on Story.
await page.click('.beats-shot[data-shot="A-tour--tap-in"] .beats-row td[data-kind="part"]')
assert.equal(await page.locator('#board-tab-story').getAttribute('aria-selected'), 'true')
await page.click('.board-play-move')
await page.waitForFunction(() => !lineAudio.get('voice/tap-in-take1.mp3')?.paused)
const ownCut = await offBy(page, 'voice/tap-in-take1.mp3', now => now - inOf('tap-in'))
assert.ok(ownCut < 0.03, `Play the camera move plays shot 2's own cut, ${ownCut.toFixed(3)} s off`)
const wordsOwnCut = await subtitlesOff(page, 'voice/tap-in-take1.mp3', laid + at[1], 500)
assert.ok(wordsOwnCut.looks >= 10 && !wordsOwnCut.off.length, `shot 2 on its own, the subtitles go with its cut: ${JSON.stringify(wordsOwnCut)}`)
await page.evaluate(() => stopPlaying())
ok(`the animatic on a fresh take: the take loaded before play plays as one track, from shot 1 ${(fromStart * 1000).toFixed(0)} ms off and from shot 3 at its cut ${(fromShot3 * 1000).toFixed(0)} ms off; a pause stops it, a scrub moves it; Play the camera move plays the shot's own cut; the subtitles go with the voice that plays, from shot 1, from shot 3 and on the shot's own cut, the lines not fitted to the shots`)

// A new take from the card replaces every line's cut in the open page, and lands as Take 3.
mock.state.audio = breath.wav
mock.state.words = breath.words
await showMake(page, 'A-tour--hook')
await voiceCard(page).locator('.board-main').click()
// Starting… until the studio server answers, then the take's own words.
const reading = /^Reading 4 lines in one take · about \d+ s left$/
await page.waitForFunction(reading => [...document.querySelectorAll('.board-progress-line')].some(line => new RegExp(reading).test(line.innerText.replace(/\s+/g, ' ').trim())), reading.source)
assert.match(await words(voiceCard(page).locator('.board-progress-line')), reading)
for (const id of ['tap-in', 'live', 'end']) assert.equal(await page.evaluate(label => voiceStep(BOARD.shots[label]).state, `A-tour--${id}`), 'making', `shot ${id} shows the one take being made`)
await page.waitForFunction(() => jobs.size === 0, null, { timeout: 60000 })
assert.deepEqual(await page.evaluate(() => Object.values(BOARD.shots).map(shot => shot.voice.src)), ['hook', 'tap-in', 'live', 'end'].map(id => `voice/${id}-take3.mp3`))
assert.deepEqual(await page.locator('.board-take-menu option').allTextContents().then(names => names.map(name => name.split(' · ')[0])), ['Take 3', 'Take 2', 'Take 1'])
assert.equal(requests().length, 3)
ok('a new take from the card: "Reading 4 lines in one take" on every line, then every shot plays its cut of take 3 at once')
await page.context().close()

// Round 4, words changed: the card says so and offers a new take; the timeline offers it too.
const changed = await open('round-4')
await showMake(changed, 'A-tour--end')
const changedCard = voiceCard(changed)
assert.equal(await changedCard.locator('.board-step-state').textContent(), 'Words changed')
assert.equal(await changedCard.locator('.board-step-note').first().textContent(), 'Words changed since this take.')
assert.equal(await words(changedCard.locator('.board-take')), 'Play the whole take', 'its cut says the old words, so only the whole take plays')
assert.match(await changedCard.locator('.board-main').getAttribute('class'), /\bprimary\b/)
assert.match(await words(changedCard.locator('.board-main')), /^New take of the whole voice-over · \$0\.\d+$/)
assert.match(await words(changed.locator('.board-voice-all')), /^Voice-over · one take · \$0\.\d+$/)
await showMake(changed, 'A-tour--live')
assert.equal(await voiceCard(changed).locator('.board-step-state').textContent(), 'Words changed', 'every line of the take is marked')
assert.match(await words(voiceCard(changed).locator('.board-take')), /^▶ 0\.\d s · Leda Play the whole take$/, 'an unchanged line still plays its cut')
await shoot(changed, 'voice-card-words-changed.png', voiceCard(changed))
await changed.keyboard.press('m')
assert.match(await words(changed.locator('.make-head[data-column="voice"] .make-all')), /^New take of the whole voice-over · \$0\.\d+$/)
assert.doesNotMatch(await changed.locator('.make-head[data-column="voice"] .make-all').getAttribute('class'), /\bquiet\b/)
assert.equal(await changed.locator('.make-row[data-shot="A-tour--end"] .make-cell[data-kind="voice"] .make-line').textContent(), 'Words changed since this take.')
await shoot(changed, 'make-view-words-changed.png')
ok('words changed: Words changed on every line\'s card with "Words changed since this take." and a filled New take of the whole voice-over; the changed line plays only the whole take; "Voice-over · one take" on the timeline')

// ---- The animatic on a take whose words changed: each shot's cut, loaded before play, starts with its
// shot and plays to its end. Shot 1's line runs past its 1.2 s, so it plays on over shot 2, whose line
// starts on time over it; the timeline and the shot panel say so. A pause stops both; a scrub plays
// each line still sounding from where the playhead is in it.
await changed.keyboard.press('v')
const hook4 = await changed.evaluate(() => ({ ...BOARD.shots['A-tour--hook'] }))
const tapIn4 = await changed.evaluate(() => BOARD.shots['A-tour--tap-in'].in)
assert.ok(hook4.over > 0, `shot 1's line, ${hook4.voSeconds} s, runs past the shot's ${hook4.duration} s`)
const overLine = `The line runs ${hook4.over} s past this shot.`
const blockTitle = await changed.locator('.board-block[data-shot="A-tour--hook"]').getAttribute('title')
assert.ok(blockTitle.includes(`. ${overLine.slice(0, -1)}`), blockTitle)
await showMake(changed, 'A-tour--hook')
assert.equal(await voiceCard(changed).locator('.board-over-note').textContent(), overLine)
await changed.click('#board-tab-story')
assert.ok((await changed.locator('.board-meter').first().textContent()).startsWith(`${overLine} `))
assert.ok(await changed.evaluate(() => ['voice/hook-take1.mp3', 'voice/tap-in-take1.mp3', 'voice/live-take1.mp3'].every(src => lineAudio.get(src)?.readyState >= 2)), 'every cut is loaded before play')
await changed.evaluate(() => { stopPlaying(); playhead = 0 })
await changed.keyboard.press('Space')
await changed.waitForFunction(() => !lineAudio.get('voice/hook-take1.mp3').paused)
const hookOff = await offBy(changed, 'voice/hook-take1.mp3', now => now, 3)
await waitBoard(changed, tapIn4 + 0.1)
const both = await sounding(changed)
assert.deepEqual(Object.keys(both.audio).sort(), ['voice/hook-take1.mp3', 'voice/tap-in-take1.mp3'], `shot 1's line plays on over shot 2's at ${both.now.toFixed(2)} s`)
assert.ok(both.audio['voice/hook-take1.mp3'] > hook4.duration, 'past the shot change')
const tapInOff = await offBy(changed, 'voice/tap-in-take1.mp3', now => now - tapIn4)
assert.ok(hookOff < 0.03 && tapInOff < 0.03, `each line starts with its shot: shot 1's ${hookOff.toFixed(3)} s off, shot 2's ${tapInOff.toFixed(3)} s off`)
await changed.keyboard.press('Space')
assert.ok(await silent(changed), 'a pause stops both')
await changed.keyboard.press('Space')
await scrub(changed, tapIn4 + 0.1)
await changed.waitForFunction(() => playing && !lineAudio.get('voice/hook-take1.mp3').paused && !lineAudio.get('voice/tap-in-take1.mp3').paused)
const scrubHook = await sounding(changed)
assert.ok(Math.abs(scrubHook.audio['voice/hook-take1.mp3'] - scrubHook.now) < 0.05 && Math.abs(scrubHook.audio['voice/tap-in-take1.mp3'] - (scrubHook.now - tapIn4)) < 0.05, `a scrub plays each line from the playhead: ${JSON.stringify(scrubHook)}`)
await changed.keyboard.press('Space')
ok(`the animatic on cuts: each loaded before play; shot 1's line starts ${(hookOff * 1000).toFixed(0)} ms off and plays on past its shot, shot 2's starts on time over it, ${(tapInOff * 1000).toFixed(0)} ms off; "${overLine}" on the timeline and in the panel; pause and scrub`)
await changed.context().close()

// ---- Export: the whole take as voice-over.mp3, each shot's cut beside it, and shots.md says the take
// is the one to lay down.
const exported = await run('export.mjs', ['.storyboard/video/round-3'])
assert.equal(exported.code, 0, exported.out)
const finalDir = join(videoDir, 'final')
assert.deepEqual(readdirSync(finalDir).filter(file => file.endsWith('.mp3')).sort(), ['01-hook.voice.mp3', '02-tap-in.voice.mp3', '03-live.voice.mp3', '04-end.voice.mp3', 'voice-over.mp3'])
assert.ok(readFileSync(join(finalDir, 'voice-over.mp3')).equals(readFileSync(join(videoDir, 'voice-takes/take-3.mp3'))), 'voice-over.mp3 is the take the board plays')
assert.ok(readFileSync(join(finalDir, '03-live.voice.mp3')).equals(readFileSync(join(videoDir, 'voice/live-take3.mp3'))))
const shotsMd = readFileSync(join(finalDir, 'shots.md'), 'utf8')
assert.match(shotsMd, /^Voice-over: voice-over\.mp3, every narrator line in one take \(Take 3, Leda, [\d.]+ s\)\. Lay it down whole as the voice track/m)
assert.match(shotsMd, /- VO: Live\. \(1 word · read in 0\.\d s · shot is 4 s · fits\), cut 03-live\.voice\.mp3/)
const stale = await run('export.mjs', ['.storyboard/video/round-4'])
assert.equal(stale.code, 0, stale.out)
assert.match(stale.out, /The words changed since Take 3 of the voice-over: make a new take before the final edit\./)
assert.ok(!existsSync(join(finalDir, '04-end.voice.mp3')), 'the changed line has no cut to export')
ok('export: final/voice-over.mp3 is the take, each shot\'s cut beside it, shots.md says to lay the take down whole; a take with changed words says so')

// ---- On the side. A break far from its line's share: line 1 read fast and line 2 slowly, with a
// breath in it. The share of the characters puts the first break in that breath, a second and more
// from where the line ends; the words put it in the pause after "opens".
const sideTake = number => JSON.parse(readFileSync(join(sideDir, 'voice-takes', `take-${number}.json`), 'utf8'))
const farLines = ['Seven a.m. The cafe opens.', 'Ana clocks in [[slnc 700]] with one tap.', 'Live.', 'Try Clock Tap free, today.']
const far = sayLines(join(media, 'far.wav'), farLines, [450, 450, 450], [330, 95])
mock.state.audio = far.wav
mock.state.words = far.words
const farRun = await run('voice.mjs', ['.storyboard/side', '--round', '3'], env)
assert.equal(farRun.code, 0, farRun.out)
const farTake = sideTake(1)
const speech = far.lines.at(-1).end
const share = SPOKEN[0].length / SPOKEN.reduce((total, line) => total + line.length, 0) * speech
assert.ok(share - far.lines[0].end > 1, `the share, ${share.toFixed(2)} s, is far from the line's end, ${far.lines[0].end.toFixed(2)} s`)
assert.equal(farTake.cut, 'words')
assert.ok(inPause(farTake, far.lines), `${cutWords(farTake)} against the lines ${JSON.stringify(far.lines)}`)
ok(`a break far from its share: line 1 ends at ${far.lines[0].end.toFixed(2)} s, its share at ${share.toFixed(2)} s, in the breath of line 2; cut after its last word: ${cutWords(farTake)}`)

// No word times back, and no word aligner on this Mac: the take is cut at its longest pauses, and the
// take says so.
const plain = sayLines(join(media, 'plain.wav'), SPOKEN, [600, 600, 600])
mock.state.audio = plain.wav
mock.state.words = []
const noWords = await run('voice.mjs', ['.storyboard/side', '--round', '3'], { ...env, PRONTEND_ALIGNER: 'none' })
assert.equal(noWords.code, 0, noWords.out)
const pausesTake = sideTake(2)
assert.deepEqual([pausesTake.cut, pausesTake.checked, pausesTake.note], ['pauses', false, 'Cut at the take\'s 3 longest pauses, since no word times came back. Listen to each line.'])
assert.deepEqual(pausesTake.warnings, ['No word times: Seed ASR 2.0 sent back no words.'])
assert.ok(inPause(pausesTake, plain.lines), cutWords(pausesTake))
ok(`no word times: cut at the take's longest pauses, with "${pausesTake.note}" and "${pausesTake.warnings[0]}"`)

// whisper-cli on this Mac, when it is here, times the words for free: no request for them goes out.
if (localSpeech()) {
  mock.state.audio = far.wav
  const before = heardRequests().length
  const local = await run('voice.mjs', ['.storyboard/side', '--round', '3'], { ...env, WHISPER_CLI: '' })
  assert.equal(local.code, 0, local.out)
  const localTake = sideTake(3)
  assert.deepEqual([localTake.cut, localTake.words.by, localTake.words.estimate, heardRequests().length], ['words', 'whisper-cli', undefined, before])
  assert.ok(inPause(localTake, far.lines), cutWords(localTake))
  for (const [index, line] of localTake.lines.entries()) assert.ok(heardMatch(SPOKEN[index], line.heard) >= 0.6, `cut ${index + 1} holds "${SPOKEN[index]}": heard "${line.heard}"`)
  ok(`whisper-cli on this Mac: the words timed for free, each break after its line: ${cutWords(localTake)}`)
}

// No word times back, with the word aligner: the lines as said are placed on the take's sound, so it is
// cut after each line's last word all the same, though no words were heard to check the cuts by.
if (!alignerMissing()) {
  mock.state.audio = plain.wav
  mock.state.words = []
  const placedRun = await run('voice.mjs', ['.storyboard/side', '--round', '3'], env)
  assert.equal(placedRun.code, 0, placedRun.out)
  const placedTake = sideTake(localSpeech() ? 4 : 3)
  assert.deepEqual([placedTake.cut, placedTake.checked, placedTake.note, placedTake.words.fitted], ['words', false, null, undefined])
  assert.ok(inPause(placedTake, plain.lines), cutWords(placedTake))
  ok(`no word times, with the word aligner: cut after each line's last word all the same, from the lines placed on the sound: ${cutWords(placedTake)}`)
}
else console.log('skip  whisper-cli: not on this Mac')

inbox.kill()
await browser.close()
await mock.close()
await studio.stop()
assert.deepEqual(errors, [], 'no page errors')
assert.doesNotMatch(inboxOut + studio.output(), /Error/, inboxOut + studio.output())
console.log('voice checks passed')
