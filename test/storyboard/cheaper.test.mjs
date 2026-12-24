// Clips that cost no more than the film shows, and a line before one is paid for that would be wasted,
// against the fake Atlas, so nothing is spent. A clip is as long as its shot, and the join into the next
// one where there is one: the button's price, Make all's sum, what is sent and what is recorded are that one
// length, and in the film no shot ends on a held or black frame. A take made under the older, longer
// lengths still plays and is not made again. A shot whose graphics show a stand-in or cover the clip, that
// starts from the grey sketch, or that has a note not sent or not answered says so by its button and by
// Make all, which still make. The week shows beside every paid press. storyboard.test.mjs runs it.
// Run: node test/storyboard/cheaper.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { analyseRound } from '../../skills/storyboard/scripts/analyse.mjs'
import { planFilm, writeProject } from '../../skills/storyboard/scripts/film.mjs'
import { marksStandIn } from '../../skills/storyboard/scripts/motion.mjs'
import { DEFAULT_VIDEO_MODEL, findVideoModel } from '../../skills/storyboard/scripts/video-models.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { gsapFile } from './gsap.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/storyboard/scripts')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const KLING = findVideoModel(DEFAULT_VIDEO_MODEL)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-cheaper-'))
const videoDir = join(repo, '.storyboard/video')
cpSync(join(here, 'video'), videoDir, { recursive: true })
const L = id => `A-tour--${id}`
const ffmpeg = args => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args])

// ---- The board: a 3 s hook, a 3 s shot with graphics over it that fades, 0.4 s, into a 4 s shot of the real
// screen, and a 2 s end.
const file = join(videoDir, 'round-2/A-tour.board.json')
const board = JSON.parse(readFileSync(file, 'utf8'))
for (const shot of board.shots) shot.approved = true
const [, tapIn, live] = board.shots
delete tapIn.realUI
Object.assign(tapIn, { kind: 'footage+motion' })
live.transitionIn = { type: 'fade', seconds: 0.4 }
writeFileSync(file, JSON.stringify(board, null, 2))
mkdirSync(join(videoDir, 'motion/vendor'), { recursive: true })
cpSync(gsapFile(), join(videoDir, 'motion/vendor/gsap.min.js'))
const compose = part => writeFileSync(join(videoDir, 'motion/tap-in.html'), `<!doctype html><html><head><script src="vendor/gsap.min.js"></script></head><body style="margin:0">
<div data-composition-id="tap-in" data-width="1920" data-height="1080" data-duration="3" style="position:relative;width:1920px;height:1080px">${part}<b id="tag" style="position:absolute;left:80px;top:80px;font:700 80px system-ui">On time</b></div>
<script>const tl = gsap.timeline({ paused: true }); tl.fromTo('#tag', { opacity: 0 }, { opacity: 1, duration: 3 }); window.__timelines['tap-in'] = tl</script></body></html>`)
const PHOTO = '<div data-stand-in style="position:absolute;inset:0;background:#7a8a5a"></div>'
compose(PHOTO)

const media = join(repo, 'media')
mkdirSync(media)
const footage = (to, seconds) => ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24', '-t', String(seconds), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', to])
footage(join(media, 'clip.mp4'), 3)
ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=1920x1080', '-frames:v', '1', join(media, 'picture.png')])
const picture = readFileSync(join(media, 'picture.png'))
const mock = await startMediaMock({ video: readFileSync(join(media, 'clip.mp4')), audio: Buffer.alloc(0), image: picture, lastFrame: picture })
const added = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', PRONTEND_DRAFT_VOICE: 'none' }
const env = { ...process.env, ...added }
await startStudio(added)
const build = () => execFileSync(process.execPath, [join(scripts, 'round.mjs'), '.storyboard/video/round-2'], { cwd: repo, env, encoding: 'utf8' })
const built = () => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, 'round-2.html'), 'utf8'))[1])
const saved = build()

// ---- The lengths, from the round's own data.
let shots = built().shots
assert.equal(built().picks.clip, KLING.id, 'with nothing picked, Kling 3.0 Std')
assert.deepEqual(['hook', 'tap-in', 'live', 'end'].map(id => shots[L(id)].clipSeconds[KLING.id]), [3, 4, 4, 3], 'the shot, with its fade for the second, and Kling\'s shortest for the 2 s end')
ok('a 3 s hook pays for 3 s, a 3 s shot before a 0.4 s fade for 4 s, a 4 s shot for 4 s')

// ---- The build says a stand-in is still there, or that the graphics hide the clip, and stops at neither.
assert.match(saved, /stand-in: motion\/tap-in\.html still shows a stand-in marked data-stand-in/)
assert.equal(shots[L('tap-in')].composition.hides, 'stand-in')
compose(PHOTO.replace(' data-stand-in', ''))
assert.match(build(), /stand-in: motion\/tap-in\.html covers the whole frame/)
assert.equal(built().shots[L('tap-in')].composition.hides, 'covered')
compose('')
assert.doesNotMatch(build(), /stand-in:/)
assert.equal(built().shots[L('tap-in')].composition.hides, null)
assert.deepEqual([marksStandIn('<img data-stand-in="open" src="a.png">', 'open'), marksStandIn('<img data-stand-in="open" src="a.png">', 'end'), marksStandIn('<!-- <img data-stand-in> --><p>data-stand-in</p>', 'open')], [true, false, false])
compose(PHOTO)

// ---- A take from when clips were made longer: a 4 s clip of the 3 s hook, chosen.
mkdirSync(join(videoDir, 'clips'))
footage(join(videoDir, 'clips/hook-clip-1.mp4'), 4)
writeFileSync(join(videoDir, 'clips/hook-clip-1.json'), JSON.stringify({ file: 'hook-clip-1.mp4', shot: 'hook', label: L('hook'), round: 'round-2', model: KLING.id, name: KLING.name, prompt: shots[L('hook')].prompts.motion, seconds: 4, shotSeconds: 3, start: { kind: 'still' }, estimate: 0.2856, cost: 0.2856, created: '2026-12-10T10:00:00.000Z' }))
build()

const browser = await launchChromium()
const errors = []
async function open(options = { viewport: { width: 1440, height: 900 } }) {
  const context = await browser.newContext(options)
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(pathToFileURL(join(videoDir, 'round-2.html')).href)
  await page.waitForSelector('body[data-ready="true"]')
  await page.waitForFunction(() => typeof atlasKey?.week?.spent === 'number', null, { timeout: 8000 })
  await page.evaluate(() => setView('make'))
  return page
}
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
const cell = (page, id, kind = 'clip') => page.locator(`.make-row[data-shot="${L(id)}"] .make-cell[data-kind="${kind}"]`)
const doubts = locator => locator.locator('.clip-doubts:visible').allTextContents()
const page = await open()
const hook = await page.evaluate((label) => { const shot = BOARD.shots[label]; return { chosen: shot.clipChosen, stale: shot.clips[0].stale, has: hasClip(shot), left: leftToMake().clips.map(each => each.id) } }, L('hook'))
assert.deepEqual(hook, { chosen: 'hook-clip-1.mp4', stale: false, has: true, left: ['tap-in', 'live', 'end'] }, 'the older take plays, and is not left to make')
assert.equal(await cell(page, 'hook').locator('.make-pill').textContent(), 'Chosen ✓')
ok('a take made under the older lengths plays as before, chosen, with nothing to make again')

// ---- The lines before a paid clip.
assert.deepEqual(await doubts(cell(page, 'live')), [], 'the real app screen is a start of its own')
const all = page.locator('#make-view .make-top')
const HIDES = 'Shot 2 still shows a stand-in in its graphics, which would hide the clip.'
assert.deepEqual(await doubts(all), [HIDES], 'Make all names the shot, and not those that only lack a picture, which it makes first')
await page.evaluate((label) => {
  notes.pins.push({ label, device: 'image', ...WHOLE_SCREEN, prompt: 'motion', quote: 'slow', text: 'Slower.', sent: false })
  renderNotes()
}, L('live'))
assert.deepEqual([await doubts(cell(page, 'live')), await doubts(all)], [['Shot 3 has a note not sent yet.'], [`${HIDES} Shot 3 has a note not sent yet.`]])
await shoot(page, 'cheaper-doubts-1440.png')
await page.evaluate(() => { Object.assign(notes.pins[0], { sent: true, send: 'abc', ref: 'pin 1' }); window.designLabStatus({ sends: [{ id: 'abc', notes: ['pin 1'], took: 1, answers: {} }] }); renderNotes() })
assert.deepEqual(await doubts(cell(page, 'live')), ['Shot 3 has a note your agent has not answered.'])
await page.evaluate(() => { window.designLabStatus({ sends: [{ id: 'abc', notes: ['pin 1'], took: 1, answers: { 'pin 1': { state: 'answered', text: 'Done.' } } }] }) })
assert.deepEqual(await doubts(cell(page, 'live')), [], 'answered: the line goes')
await page.evaluate(() => { notes.pins.length = 0; renderNotes() })
assert.deepEqual(await page.evaluate(label => clipDoubts({ ...BOARD.shots[label], realUI: null }), L('live')), ['starts from the grey sketch, not a made picture'])
ok('one line by the button and by Make all: a stand-in in the graphics, a note not sent, one not answered, a start from the grey sketch; it goes once the note is answered')

// ---- The week and the price, before every paid press, on a desktop and a phone.
const phone = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
for (const [name, target] of [['desktop', page], ['phone', phone]]) {
  const paid = async (where) => {
    const seen = await target.evaluate(() => ({ weeks: [...document.querySelectorAll('.spend-line, #step-spend')].filter(line => line.checkVisibility() && /^This week \$\d+\.\d\d$/.test(line.textContent)).length, bare: [...document.querySelectorAll('button[data-price]')].filter(button => button.checkVisibility() && Number(button.dataset.price) > 0 && !/\$\d/.test(button.textContent)).map(button => button.textContent), priced: [...document.querySelectorAll('button[data-price]')].filter(button => button.checkVisibility() && Number(button.dataset.price) > 0).length }))
    assert.ok(seen.weeks >= 1 && seen.priced >= 1 && !seen.bare.length, `${name}, ${where}: ${JSON.stringify(seen)}`)
  }
  await paid('Make: a picture, a clip and Make all')
  await target.evaluate(() => setView('sound'))
  await paid('Sound & voice')
  await target.evaluate(() => setView('make'))
}
await shoot(phone, 'cheaper-doubts-390.png')
await phone.context().close()
ok('« This week $0.00 » and each button\'s price are on screen in Make and in Sound & voice, on a desktop and a phone')

// ---- Priced, summed, sent and recorded: the same seconds. Make all makes everything, doubts and all.
const priced = await page.evaluate(() => Object.fromEntries(leftToMake().clips.map(shot => [shot.id, clipPrice(shot)])))
const sum = await page.evaluate(() => makeAllItems().filter(item => item.kind === 'clip').reduce((total, item) => total + item.price, 0))
assert.ok(Math.abs(sum - 11 * KLING.price) < 1e-9, `Make all adds up 4 + 4 + 3 s: ${sum}`)
await page.locator('#make-view .make-all-button').click()
await page.waitForFunction(() => makeRun === null && jobs.size === 0, null, { timeout: 90000 })
const sent = [...mock.predictions.values()].filter(({ json }) => json.model === KLING.id).map(({ json }) => json.duration)
assert.deepEqual(sent.sort(), [3, 4, 4], 'the lengths sent')
for (const [id, seconds] of [['tap-in', 4], ['live', 4], ['end', 3]]) {
  const record = JSON.parse(readFileSync(join(videoDir, `clips/${id}-clip-1.json`), 'utf8'))
  assert.equal(record.seconds, seconds)
  assert.ok(Math.abs(priced[id] - seconds * KLING.price) < 1e-9, `${id}: the button's price is for the ${seconds} s sent`)
}
ok('the button\'s price, Make all\'s sum, the length sent and the length kept are one number, and Make all makes a shot with a doubt too')

// ---- In the film, each clip plays to the end of its shot, and of the fade, with no held or black frame.
compose('')
for (const id of ['tap-in', 'live', 'end']) footage(join(videoDir, `clips/${id}-clip-1.mp4`), JSON.parse(readFileSync(join(videoDir, `clips/${id}-clip-1.json`), 'utf8')).seconds)
const result = await analyseRound(join(videoDir, 'round-2'), browser)
const plan = planFilm(result, 'A-tour', { videoDir, round: 'round-2' })
const film = join(repo, 'film')
plan.shots = plan.shots.map(shot => ({ ...shot, composition: null }))
await writeProject(plan, { result, browser, videoDir, dir: film, quality: 'draft', version: '0.8.231', say: () => {} })
for (const shot of plan.shots) {
  assert.equal(shot.source.type, 'clip')
  const name = readdirSync(join(film, 'media')).find(each => each.endsWith(`-${shot.id}.mp4`))
  // Each frame as a tiny grey picture.
  const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', join(film, 'media', name), '-vf', 'scale=64:36,format=gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 28 })
  const frames = Array.from({ length: raw.length / 2304 }, (_, index) => raw.subarray(index * 2304, (index + 1) * 2304))
  assert.ok(Math.abs(frames.length - (shot.duration + shot.tail) * 30) <= 1, `${shot.id}: ${frames.length} frames`)
  const change = (a, b) => a.reduce((total, value, index) => total + Math.abs(value - b[index]), 0) / 2304
  // 24 frames a second shown at 30 repeats one in five, never two on end.
  assert.ok(change(frames.at(-1), frames.at(-4)) > 0.2, `${shot.id} moves to its end`)
  assert.ok(frames.at(-1).reduce((total, value) => total + value, 0) / 2304 > 30, `${shot.id} does not end black`)
}
ok('in the film every shot moves to its last frame, the one under the fade too, and none ends black')

assert.deepEqual(errors, [], 'no page errors')
await browser.close()
await mock.close()
console.log('cheaper clips checks passed')
