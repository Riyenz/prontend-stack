// No sound without a press. The studio sounds only when the user presses Play or a ▶, and only while
// that playback runs. On a Make-step board of the Leafy reel with a voice-over said with say and a
// take of made-up music, opened as a file: opening it, a build of the same round under it, a newer
// round landing and the tab hidden and shown start nothing; a switch of view or of shot, the Pause
// press, and a build under it stop the animatic, a line or take played from a card, and the music's
// own ▶; played to its end, the last line plays out and nothing starts again. Last, the play and
// pause that come from outside the page, from the Mac's media keys, headphones or Control Center:
// Chrome resumes the sound a page paused unless the page takes the play itself
// (MediaSessionImpl::Resume in Chromium's content/browser/media/session/media_session_impl.cc), so
// a play from outside starts nothing, and a pause from outside stops the board.
// The browser is muted with no output device and cannot speak; it lets a play() with no gesture
// sound, as a Chrome tab the user clicked in before a reload does, and it follows a build as a
// person's Chrome does. A probe
// in the page notes every play() and speak(), and which audio and video elements are playing. Nothing
// is spent. storyboard.test.mjs runs it after heard.test.mjs.
// Run: node test/storyboard/silence.test.mjs
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { MUSIC_DIR, writeMusicUse } from '../../skills/storyboard/scripts/media.mjs'
import { sayLines } from './say-take.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/storyboard/scripts')
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-silence-'))
const videoDir = join(repo, '.storyboard/beats')
cpSync(join(here, 'beats'), videoDir, { recursive: true })
const ffmpeg = args => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args])
const build = round => execFileSync(process.execPath, [join(scripts, 'round.mjs'), `.storyboard/beats/${round}`], { cwd: repo, env: { ...process.env, WHISPER_CLI: 'none', PRONTEND_ALIGNER: 'none' }, encoding: 'utf8' })
const builtBoard = round => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, `${round}.html`), 'utf8'))[1])
const nextRound = (from, to) => cpSync(join(videoDir, from), join(videoDir, to), { recursive: true, filter: source => !source.endsWith('changes.json') })

// ---- Round 3: round 2 with every shot approved, so it opens on Make; a take of the voice-over said
// with say, a line a shot; and a take of 20 s of music, chosen.
build('round-1')
build('round-2')
nextRound('round-2', 'round-3')
const boardFile = join(videoDir, 'round-3/A-water.board.json')
const boardJson = JSON.parse(readFileSync(boardFile, 'utf8'))
for (const shot of boardJson.shots) shot.approved = true
writeFileSync(boardFile, JSON.stringify(boardJson, null, 2))
const ids = boardJson.shots.map(shot => shot.id)
const spoken = builtBoard('round-2').shots
for (const dir of ['voice-takes', 'voice', MUSIC_DIR]) mkdirSync(join(videoDir, dir), { recursive: true })
const said = ids.map(id => spoken[`A-water--${id}`].spoken)
const take = join(videoDir, 'voice-takes/take-1.wav')
const { words, lines } = sayLines(take, said, said.map(() => 300))
ffmpeg(['-i', take, '-b:a', '128k', join(videoDir, 'voice-takes/take-1.mp3')])
const takeLines = ids.map((id, index) => {
  const { start, end } = lines[index]
  const file = `${id}-take1.mp3`
  ffmpeg(['-ss', String(start), '-t', String(end - start), '-i', take, '-b:a', '128k', join(videoDir, 'voice', file)])
  const own = words.filter(word => word.start >= start - 1e-6 && word.end <= end + 1e-6)
  return { shot: id, label: `A-water--${id}`, said: said[index], file, from: start, to: end, seconds: end - start, heard: said[index], words: own.map(word => ({ word: word.text, start: Math.round((word.start - start) * 1000) / 1000, end: Math.round((word.end - start) * 1000) / 1000 })) }
})
writeFileSync(join(videoDir, 'voice-takes/take-1.json'), JSON.stringify({ file: 'take-1.mp3', take: 1, round: 'round-3', variant: 'A-water', voice: 'Samantha', model: 'own', text: said.join(' '), estimate: 0, seconds: lines.at(-1).end, cut: 'words', note: null, checked: true, warnings: [], lines: takeLines, created: '2026-12-09T09:00:00.000Z', took: 0 }))
ffmpeg(['-f', 'lavfi', '-i', 'sine=f=220:d=20:r=48000', '-ac', '2', '-b:a', '128k', join(videoDir, MUSIC_DIR, 'take-1.mp3')])
writeFileSync(join(videoDir, MUSIC_DIR, 'take-1.json'), JSON.stringify({ n: 1, file: 'take-1.mp3', model: 'own', seconds: 20, price: 0 }))
writeMusicUse(videoDir, { use: 1, level: 'normal' })
build('round-3')
const built = builtBoard('round-3')
assert.equal(built.boards[0].take, 'voice-takes/take-1.mp3')
assert.equal(built.music.use, 1)
ok('round 3: a Make-step board with a voice-over said with say and a take of music')

// ---- The probe, in the page before its scripts: every play() and speak() goes to the test, with
// where from; soundingNow() names each audio or video element playing with its sound on, and the
// browser's voice while it speaks. speak() is launchChromium's stand-in, which keeps each line and says
// none of them: the probe reads what it kept, and never calls the Mac's voice. systemAction(action) is a play or pause from outside the page, as
// Chrome delivers it: to the page's own handler when it set one, else to the players of the page's
// media session, here every unmuted element it played (Chrome keeps the one paused last).
const probe = `(() => {
  const players = new Set()
  const name = media => (media.currentSrc || media.src || '').split('/').slice(-2).join('/')
  const realPlay = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = function play() {
    players.add(this)
    window.soundCall({ what: 'play()', src: name(this), stack: new Error().stack.split('\\n').slice(2, 5).map(line => line.trim()).join(' < ') })
    return realPlay.call(this)
  }
  addEventListener('prontend:said', event => window.soundCall({ what: 'speak()', src: String(event.detail) }))
  const actions = {}
  const realHandler = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession)
  navigator.mediaSession.setActionHandler = (action, handler) => {
    actions[action] = handler
    return realHandler(action, handler)
  }
  window.soundingNow = () => [...players].filter(media => !media.paused && !media.ended && !media.muted && media.volume > 0).map(name).concat(speechSynthesis.speaking || speechSynthesis.pending ? ['speechSynthesis'] : [])
  window.systemAction = action => {
    if (actions[action]) {
      actions[action]({ action })
      return 'page'
    }
    for (const media of players) {
      if (media.muted) continue
      if (action === 'play' && media.paused && !media.ended && media.currentTime > 0) media.play().catch(() => {})
      if (action === 'pause' && !media.paused) media.pause()
    }
    return 'players'
  }
})()`

const browser = await launchChromium({ args: ['--autoplay-policy=no-user-gesture-required', '--disable-blink-features=AutomationControlled'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const calls = []
await context.exposeBinding('soundCall', (_source, call) => calls.push({ ...call, at: Date.now() }))
await context.addInitScript(probe)
const errors = []
const page = await context.newPage()
page.on('pageerror', error => errors.push(error.message))
const fileUrl = round => `${pathToFileURL(join(videoDir, `${round}.html`)).href}#v=1&s=1&d=image`
const sounding = () => page.evaluate(() => window.soundingNow())

async function open(round, view) {
  await page.goto('about:blank')
  await page.goto(fileUrl(round) + (view ? `&b=${view}` : ''))
  await ready()
}
async function ready() {
  await page.waitForSelector('body[data-ready="true"]')
  await page.waitForTimeout(300)
}
// Nothing plays for ms, and nothing called play() or speak() meanwhile.
async function quiet(why, ms = 1500) {
  const from = Date.now()
  await page.waitForTimeout(ms)
  const started = calls.filter(call => call.at >= from)
  assert.deepEqual(started.map(call => `${call.what} ${call.src} from ${call.stack ?? ''}`), [], `${why}: sound started with no press`)
  assert.deepEqual(await sounding(), [], `${why}: still sounding`)
}
// A press that plays: sound starts within 2 s.
async function plays(why, action) {
  await action()
  await page.waitForFunction(() => window.soundingNow().length > 0, null, { timeout: 5000 }).catch(() => assert.fail(`${why}: nothing sounds`))
  await page.waitForTimeout(800)
}
// What a step leaves sounding, 300 ms after it, and nothing starts after.
async function stops(why, action) {
  await action()
  await page.waitForTimeout(300)
  assert.deepEqual(await sounding(), [], `${why}: still sounding`)
  await quiet(why, 1000)
}
// A build of the round under the open board: the tab loads it again, or moves to a newer round.
async function buildUnder(round) {
  const loaded = page.waitForEvent('load', { timeout: 60000 })
  build(round)
  await loaded
  await ready()
}
const view = name => page.click(`.board-views button[data-view="${name}"]`)
const playButton = () => page.click('#board-play')
const shotNow = () => page.evaluate(() => currentLabel())

// ---- Opening it, and builds under it, start nothing.
await open('round-3')
assert.equal(await page.evaluate(() => boardView), 'make', 'a Make-step board opens on Make')
await quiet('opened as a file')
await buildUnder('round-3')
await quiet('built again under it, on Make')
await view('board')
await buildUnder('round-3')
await quiet('built again under it, on Board')
ok('opening the board and building it again under it, on Make and on Board, start no sound')

// ---- Play, then each way of leaving it while it plays.
await open('round-3', 'board')
for (const other of ['script', 'make', 'export']) {
  await plays('Play', playButton)
  await stops(`Play, then the ${other} view`, () => view(other))
  await view('board')
}
await view('script')
await plays('Space on the script view', () => page.keyboard.press(' '))
await stops('Space on the script view, then the board', () => view('board'))
await plays('Play', playButton)
let before = await shotNow()
await stops('Play, then the next shot by key', () => page.keyboard.press('ArrowDown'))
assert.notEqual(await shotNow(), before, 'ArrowDown moved to the next shot')
await plays('Play', playButton)
before = await shotNow()
await stops('Play, then the next shot by its button', () => page.click('.board-nav-button[aria-label="Next shot"]'))
assert.notEqual(await shotNow(), before, '› moved to the next shot')
await plays('Play', playButton)
await stops('Play, then Pause', playButton)
await plays('Play', playButton)
await stops('Play, then a build under it', () => buildUnder('round-3'))
ok('a switch of view, of shot by key or by its button, Pause and a build under it stop the animatic, its voice and its music')

// ---- Make: a line, a take and the music played from their cards stop as the user leaves them.
for (const [what, button] of [['a line', '#make-view button[aria-label^="Play the voice of shot"]'], ['the music', '.music-play']]) {
  for (const [away, leave] of [['the board view', () => view('board')], ['the export view', () => view('export')], ['the next shot', () => page.keyboard.press('ArrowDown')]]) {
    await open('round-3', 'make')
    await plays(`${what} played from Make`, () => page.click(button))
    await stops(`${what} played from Make, then ${away}`, leave)
  }
}
await open('round-3', 'board')
await plays('the whole take played from the shot panel', () => page.click('.board-whole-take'))
await stops('the whole take, then the script view', () => view('script'))
ok('a line, the whole take and the music played from their cards stop on a switch of view or of shot')

// ---- Played to its end: the last line plays out, and nothing starts again.
await open('round-3', 'board')
await page.evaluate(() => seek(currentBoard(), currentBoard().total - 1.5))
await plays('Play near the end', playButton)
await page.waitForFunction(() => document.body.dataset.playing === 'false', null, { timeout: 10000 })
await page.waitForFunction(() => window.soundingNow().length === 0, null, { timeout: 10000 })
await quiet('played to its end', 2500)
ok('played to its end, the last line plays out and nothing starts again')

// ---- A newer round lands while it plays, and while the tab is hidden: nothing starts.
nextRound('round-3', 'round-4')
await plays('Play', playButton)
await stops('Play, then round 4 lands', () => buildUnder('round-4'))
assert.match(page.url(), /round-4\.html/, 'the tab moved to round 4')
const hide = hidden => page.evaluate((hidden) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' })
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}, hidden)
await hide(true)
await buildUnder('round-4')
await hide(true)
await quiet('hidden while round 4 is built again')
await hide(false)
await quiet('shown again')
ok('a newer round landing while it plays, and a build while the tab is hidden, start no sound')

// ---- A play and a pause from outside the page: the Mac's media keys, headphones, Control Center.
await open('round-4', 'board')
await plays('Play', playButton)
await stops('Play, then Pause', playButton)
assert.equal(await page.evaluate(() => window.systemAction('play')), 'page', 'the studio takes a play from outside itself')
await quiet('a play from outside after Pause')
await open('round-4', 'make')
await plays('the music played from Make', () => page.click('.music-play'))
await stops('the music, paused by its own button', () => page.click('.music-play'))
await page.evaluate(() => window.systemAction('play'))
await quiet('a play from outside after the music was paused')
await view('board')
await plays('Play', playButton)
await stops('Play, then a pause from outside', () => page.evaluate(() => window.systemAction('pause')))
assert.equal(await page.evaluate(() => document.body.dataset.playing), 'false', 'a pause from outside stops the board')
await quiet('after a pause from outside', 2500)
ok('a play from outside the page starts nothing; a pause from outside stops the board')

await browser.close()
assert.deepEqual(errors, [])
