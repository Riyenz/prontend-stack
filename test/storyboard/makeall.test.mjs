// Make all, the Make view's one press for everything left, with serve.mjs and a mock of Atlas Cloud, so
// no key is needed and nothing is spent. A Make-step board of 4 shots with a music line and nothing
// made: the music, the voice-over, 3 pictures (shot 3 starts from the real app screen) and 4 clips.
// Make all says the step bar's sum, and the heads and the music card have no first Make. Shot 1's 2
// pictures are pressed by hand first, with How many 2; then one press starts the music, the voice-over
// and the other pictures at once, and shot 3's clip, whose start is there; each clip starts as soon as
// its picture is made, from it, while the film plays on; shot 1's clip waits for a pick among its 2,
// which starts it. Nothing is made twice. Screenshots at 1440 x 900 and 390 x 844: before the press,
// while making and once all is made. storyboard.test.mjs runs it after makeview.test.mjs.
// Run: node test/storyboard/makeall.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { startStudio } from '../studio.mjs'
import { chooseLarge } from './choose-large.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { sayTake } from './say-take.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-makeall-'))
const videoDir = join(repo, '.storyboard/video')
cpSync(join(here, 'video'), videoDir, { recursive: true })
const quiet = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }

// Round 3 is round 2 with every shot approved and a music line; shot 2 is a drawn close-up, not the
// real screen, so it needs a picture too.
const round2 = join(videoDir, 'round-2/A-tour.board.json')
const shots2 = JSON.parse(readFileSync(round2, 'utf8'))
delete shots2.shots.find(shot => shot.id === 'tap-in').realUI
writeFileSync(round2, JSON.stringify(shots2, null, 2))
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-3'), { recursive: true })
const round3 = join(videoDir, 'round-3/A-tour.board.json')
const shots3 = JSON.parse(readFileSync(round3, 'utf8'))
for (const shot of shots3.shots) shot.approved = true
shots3.music = { mood: 'Bright and calm, a cafe waking up.', tempo: 'About 100 bpm.', instruments: 'Soft keys, light percussion.', lifts: 'Lifts on the end card.', avoid: 'Vocals.' }
writeFileSync(round3, JSON.stringify(shots3, null, 2))
execFileSync(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), '.storyboard/video/round-3'], { cwd: repo, env: quiet, encoding: 'utf8' })
execFileSync(process.execPath, [join(skills, 'storyboard/scripts/verify.mjs'), '.storyboard/video/round-3.html'], { cwd: repo, env: quiet, encoding: 'utf8' })
const board = JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, 'round-3.html'), 'utf8'))[1])

const media = join(repo, 'media')
mkdirSync(media)
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24', '-t', '4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(media, 'clip.mp4')])
const cleanFrame = readFileSync(join(videoDir, 'round-3-shots/A-tour--end.clean.png'))
// The voice model's take, every line read on this Mac with say; the music model sends it back too.
const takeAudio = sayTake(join(media, 'take.wav'), Object.values(board.shots).map(shot => shot.spoken))
const mock = await startMediaMock({ video: readFileSync(join(media, 'clip.mp4')), audio: takeAudio, image: cleanFrame, lastFrame: cleanFrame })
const atlas = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
const studio = await startStudio(atlas)

const browser = await launchChromium()
const errors = []
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
const page = await context.newPage()
page.on('pageerror', error => errors.push(error.message))
page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
await page.goto(pathToFileURL(join(videoDir, 'round-3.html')).href)
await page.waitForSelector('body[data-ready="true"]')

// What a node says, as on screen. A job's progress draws the table again, so a cell read as it is
// replaced is read again from the page.
// What a clip cell offers besides (own.test.mjs) is left out.
async function words(locator) {
  for (;;) {
    const text = await locator.evaluate(node => node.isConnected ? node.innerText.replace(/\s+/g, ' ').replace(' Film this yourself Find a free clip', '').trim() : null)
    if (text !== null) return text
  }
}
const money = amount => '$' + (amount < 0.1 ? (Math.round(amount * 1000) / 1000).toFixed(3) : (Math.round(amount * 100) / 100).toFixed(2))
const cell = (id, kind) => page.locator(`.make-row[data-shot="A-tour--${id}"] .make-cell[data-kind="${kind}"]`)
const makeAll = page.locator('#make-view .make-top .make-all-button')
const runState = page.locator('#make-view .make-top .make-all-state')
const topButtons = () => page.locator('#make-view .make-top-actions button').evaluateAll(buttons => buttons.map(button => [button.innerText.replace(/\s+/g, ' ').trim(), button.classList.contains('primary')]))
const jobStates = () => page.evaluate(() => [...jobs.values()].map(job => `${BOARD.shots[job.label]?.n ?? job.label} ${job.kind} ${job.state}${job.batch ? ' ' + job.batch : ''}`).sort())
const videoRequests = () => mock.requests.filter(request => request.path === '/api/v1/model/generateVideo').length
const json = file => JSON.parse(readFileSync(join(videoDir, file), 'utf8'))
// The view at its top, at a desktop's size and at a phone's.
async function shootBoth(name) {
  if (!shotsDir) return
  await page.locator('#toast').waitFor({ state: 'hidden', timeout: 10000 })
  await page.evaluate(() => { document.getElementById('make-view').scrollTop = 0 })
  await page.screenshot({ path: join(shotsDir, `${name}-1440.png`) })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForFunction(() => document.querySelector('.make-open-sheet'))
  await page.evaluate(() => { document.getElementById('make-view').scrollTop = 0 })
  await page.screenshot({ path: join(shotsDir, `${name}-phone.png`) })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForFunction(() => !document.querySelector('.make-open-sheet'))
}

// ---- Before the press: Make all says the step bar's sum, as the title row's primary; the heads
// have no first Make, only their Model and How many, and the voice-over and music are not here.
assert.equal(await page.evaluate(() => document.body.dataset.boardView), 'make')
const sentence = await page.locator('#step-now').textContent()
const left = /^Left to make: the voice-over, the music, 3 pictures and 4 clips, about (\$\d+\.\d\d)\. 0 of 4 shots have a clip\.$/.exec(sentence)
assert.ok(left, sentence)
assert.equal(await words(makeAll), `Make all · about ${left[1]}`, 'the step bar\'s estimate')
const estimate = await page.evaluate(() => leftToMake().cost)
assert.ok(Math.abs(Number(await makeAll.getAttribute('data-price')) - estimate) < 1e-9, 'to the cent and under it')
assert.deepEqual(await topButtons(), [[`Make all · about ${left[1]}`, true]])
assert.equal(await page.locator('#make-view .make-head button.board-main').count(), 0, 'no make button in a head')
assert.equal(await page.locator('#make-view :is(.music-card, [data-kind="voice"], [data-column="voice"])').count(), 0, 'the sound is made in Sound & voice, and Make all makes it when it never was')
assert.deepEqual(await page.locator('.make-row .make-cell[data-kind="clip"]').evaluateAll(cells => cells.map(item => item.innerText.replace(/\s+/g, ' ').replace(' Film this yourself Find a free clip', '').trim())), ['Not made Choose a picture first', 'Not made Choose a picture first', `Not made Make clip · ${money(await page.evaluate(() => clipPrice(BOARD.shots['A-tour--live'])))}`, 'Not made Choose a picture first'])
await shootBoth('make-all-before')
ok(`before the press: "Make all · about ${left[1]}", the step bar's estimate, the title row's primary; no first Make in a head`)

// ---- Shot 1's 2 pictures pressed by hand, with How many 2, then How many 1 and one press: the music,
// the voice-over and shots 2 and 4's pictures start at once, and shot 3's clip, from the app screen;
// up to 4 run, the rest wait in line. Each other clip waits for its picture.
mock.state.mode = 'hold'
await page.locator('.make-head[data-column="picture"] .make-count button', { hasText: '2' }).click()
await cell('hook', 'picture').locator('.board-main').click()
await page.locator('.make-head[data-column="picture"] .make-count button', { hasText: '1' }).click()
await makeAll.click()
assert.deepEqual(await jobStates(), ['1 picture running', '2 picture running all', '3 clip waiting all', '4 picture waiting all', 'A-tour music running all', 'A-tour voice running all'])
assert.equal(await runState.textContent(), 'Making · 0 of 9 done')
assert.deepEqual(await topButtons(), [['Stop', false]], 'the button is its state, with Stop')
assert.deepEqual(await Promise.all(['hook', 'tap-in', 'end'].map(id => words(cell(id, 'clip')))), Array(3).fill('Not made Make all starts it once its picture is made'))
// « Starting… » until the studio says it runs.
await page.waitForFunction(() => voiceOverStep(currentBoard()).state === 'making')
await page.waitForFunction(() => [...jobs.values()].filter(job => job.state === 'running').every(job => /processing/.test(job.text)), null, { timeout: 20000 })
await shootBoth('make-all-making')
ok('one press: the music, the voice-over and two pictures at once, with shot 1\'s pressed by hand, 4 running and the rest in line; "Making · 0 of 9 done" with Stop; each clip waits for its picture')

// ---- The film plays meanwhile: Play, and a clip that starts as its picture comes back lets it play on.
// Whether the film plays is read just before and just after the picture's end starts its clip: the
// film is short, and on a slow run it may end by itself before a picture comes back.
await page.evaluate(() => {
  window.filmAtClip = []
  let before = null
  document.addEventListener('studio:job-end', () => { before = document.body.dataset.playing }, { capture: true })
  document.addEventListener('studio:job-end', ({ detail: { job } }) => {
    if (job.kind === 'picture' && jobs.has(job.label + ' clip')) window.filmAtClip.push([before, document.body.dataset.playing])
  })
})
await page.locator('#make-view .make-tabs button:text("Film")').click()
assert.deepEqual(await page.evaluate(() => [document.body.dataset.boardView, document.body.dataset.makeFilm, document.body.dataset.playing]), ['make', 'true', 'true'])
mock.state.mode = 'ok'
await page.waitForFunction(() => jobs.has('A-tour--tap-in clip') || jobs.has('A-tour--end clip'), null, { timeout: 30000 })
const filmAtClip = await page.evaluate(() => window.filmAtClip)
assert.ok(filmAtClip.length > 0, 'a clip started as its picture came back')
for (const [before, after] of filmAtClip) assert.equal(after, before, 'a clip started by Make all does not stop the film')
await page.keyboard.press('Escape')
ok('Play plays the film while Make all runs, and a clip it starts as its picture comes back lets it play on')

// ---- Each picture made as one is its clip's start, by itself; shot 1's two wait for a pick.
await page.waitForFunction(() => makeRun?.picks.has('A-tour--hook') && jobs.size === 0, null, { timeout: 90000 })
assert.equal(await runState.textContent(), '8 of 9 done · Pick a picture for shot 1')
assert.equal(await words(cell('hook', 'clip')), 'Not made Pick a picture to make its clip')
for (const id of ['tap-in', 'end']) {
  const clip = json(`clips/${id}-clip-1.json`)
  const picture = json(`generated/${clip.start.file.replace(/\.png$/, '.json')}`)
  assert.equal(picture.label, `A-tour--${id}`)
  assert.ok(Date.parse(clip.created) > Date.parse(picture.created), `${id}: the clip after its picture`)
}
assert.equal(json('clips/live-clip-1.json').start.kind, 'frame', 'shot 3\'s clip from the app screen')
assert.equal(videoRequests(), 3)
await page.evaluate(() => setView('sound'))
assert.deepEqual(await page.locator('#sound-view .music-card').evaluateAll(cards => cards.map(card => [card.id, card.dataset.state])), [['sound-voice', 'made'], ['sound-music', 'made']])
assert.deepEqual(await page.locator('#voice-make .label, #music-make .label').allTextContents(), ['Make again', 'Make again'], 'both made: Make again, in Sound & voice')
await page.evaluate(() => setView('make'))
ok('each picture made as one starts its clip by itself, from it, after it; shot 3\'s from the app screen; the music and the voice-over made; shot 1\'s two pictures wait for a pick: "8 of 9 done · Pick a picture for shot 1"')

// ---- The pick starts shot 1's clip, from that picture. Then nothing is left: Make all goes. Nothing was made twice.
const hookPictures = await cell('hook', 'picture').locator('.make-thumb').evaluateAll(thumbs => thumbs.map(thumb => thumb.dataset.file))
assert.equal(hookPictures.length, 2)
await chooseLarge(cell('hook', 'picture').locator(`.make-thumb[data-file="${hookPictures.at(-1)}"]`))
assert.deepEqual(await jobStates(), ['1 clip running all'])
await page.waitForFunction(() => makeRun === null && jobs.size === 0, null, { timeout: 60000 })
assert.equal(json('clips/hook-clip-1.json').start.file, hookPictures.at(-1), 'from the picture picked')
assert.equal(videoRequests(), 4, 'one clip a shot')
assert.equal(await page.locator('#step-now').textContent(), '4 of 4 shots have a clip. Check its posts in Ready to post, where the film renders.')
assert.deepEqual(await topButtons(), [], 'Make all gone')
assert.match(await page.locator('#make-totals').textContent(), /· everything is made$/)
await shootBoth('make-all-made')
ok('the pick starts shot 1\'s clip from that picture; then everything is made, once each: Make all gone')

assert.deepEqual(errors, [], 'no page errors')
await browser.close()
await mock.close()
await studio.stop()
console.log('make all checks passed')
