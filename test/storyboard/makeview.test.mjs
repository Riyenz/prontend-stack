// The storyboard's Make view (key M), with serve.mjs and a mock of Atlas Cloud, so no key is needed and
// nothing is spent. A Make-step board of 4 shots with no voice-over yet: shot 1 with two pictures, shot 2
// a picture and an old preview, shot 3 the real app screen, an old final and a newer preview, shot 4
// nothing; the old previews and finals are takes, each named by its model. It opens on the Make
// view by itself, and by key and by its tab from the others; each cell's states, its Make button and
// price; each column head's Model, which prices its Make all and its cells; Make all per column for
// what is missing only, and for the rows selected, and the Voice head's one take of every line; the confirm for a batch over $1; Cancel all and a cell's own Cancel; jobs
// running 4 at a time, the rest waiting in line, landing in their cells with no reload; a picture chosen from a cell, on the canvas in the Board view; clips that
// need a chosen picture; the totals and the step bar's Make sentence; the step bar's Next: Ready to post →,
// only on Make once everything is made; Play, and Space, playing the film on the board from its start.
// Then the phone's list of cards and its Make all sheet at
// 390 x 844, and both themes, light and dark, at 1440 x 900. storyboard.test.mjs runs it after make.test.mjs.
// Run: node test/storyboard/makeview.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { sayTake } from './say-take.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-makeview-'))
const videoDir = join(repo, '.storyboard/video')
cpSync(join(here, 'video'), videoDir, { recursive: true })
const quiet = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
const build = () => execFileSync(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), '.storyboard/video/round-3'], { cwd: repo, env: quiet, encoding: 'utf8' })
const builtBoard = () => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, 'round-3.html'), 'utf8'))[1])

// No colour written in make.css: only the studio's tokens.
const makeCss = readFileSync(join(skills, 'design-loop/scripts/make.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
assert.deepEqual(makeCss.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|lab)\(/gi) ?? [], [], 'make.css writes colours only as tokens')

// Shot 2 here is a drawn close-up of the hand, not the real screen: a shot on the real screen is never
// sent to a picture model.
const round2Board = join(videoDir, 'round-2/A-tour.board.json')
const round2Shots = JSON.parse(readFileSync(round2Board, 'utf8'))
delete round2Shots.shots.find(shot => shot.id === 'tap-in').realUI
writeFileSync(round2Board, JSON.stringify(round2Shots, null, 2))
// Round 2 is a frames round, built first, so the tabs open on round 3 stay there.
execFileSync(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), '.storyboard/video/round-2'], { cwd: repo, env: quiet, encoding: 'utf8' })
// Round 3 is round 2 with every shot approved: the Make step. Its media are fixtures, each with a cost.
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-3'), { recursive: true })
const boardFile = join(videoDir, 'round-3/A-tour.board.json')
const shotsJson = JSON.parse(readFileSync(boardFile, 'utf8'))
for (const shot of shotsJson.shots) shot.approved = true
writeFileSync(boardFile, JSON.stringify(shotsJson, null, 2))
build()
// verify draws each shot's clean start frame, which a clip starts from.
execFileSync(process.execPath, [join(skills, 'storyboard/scripts/verify.mjs'), '.storyboard/video/round-3.html'], { cwd: repo, env: quiet, encoding: 'utf8' })
const before = builtBoard()
const browser = await launchChromium()
const painter = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
for (const dir of ['generated', 'clips']) mkdirSync(join(videoDir, dir))
const COSTS = { picture: 0.039, draft: 0.3213, final: 0.36 }
for (const [file, label, colour, created] of [
  ['round-3-A-tour--hook-1.png', 'A-tour--hook', '#7b4bd6', '2026-12-01T10:00:00.000Z'],
  ['round-3-A-tour--hook-2.png', 'A-tour--hook', '#e07a2e', '2026-12-01T11:00:00.000Z'],
  ['round-3-A-tour--tap-in-1.png', 'A-tour--tap-in', '#2aa198', '2026-12-01T11:00:00.000Z'],
]) {
  await painter.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh;background:${colour};color:#fff;font:700 120px system-ui">${file.replace(/^round-3-A-tour--|\.png$/g, '')}</body>`)
  writeFileSync(join(videoDir, 'generated', file), await painter.screenshot())
  writeFileSync(join(videoDir, 'generated', file.replace(/\.png$/, '.json')), JSON.stringify({ file, round: 'round-3', label, model: 'google/nano-banana-2.1/edit', name: 'Nano Banana 2.1', prompt: 'fixture', size: [1920, 1080], created, seconds: 20, cost: COSTS.picture }))
}
await painter.close()
// Clips made when a clip had a preview and a final, as clip.mjs saved them then: shot 2 a preview on
// Kling 3.0 Pro, shot 3 a final on Seedance 2.0 and a newer preview after it.
for (const [id, pass, colour, model, name, seconds, start, cost, created] of [
  ['tap-in', 'draft', 'd63333', 'kwaivgi/kling-v3.0-pro/image-to-video', 'Kling 3.0 Pro', 3, { kind: 'still', file: 'round-3-A-tour--tap-in-1.png' }, COSTS.draft, '2026-12-01T12:00:00.000Z'],
  ['live', 'final', '33aa44', 'bytedance/seedance-2.0/image-to-video', 'Seedance 2.0', 4, { kind: 'frame' }, COSTS.final, '2026-12-01T12:00:00.000Z'],
  ['live', 'draft', '3355aa', 'kwaivgi/kling-v3.0-pro/image-to-video', 'Kling 3.0 Pro', 4, { kind: 'frame' }, COSTS.draft, '2026-12-01T13:00:00.000Z'],
]) {
  const file = `${id}-${pass}-1.mp4`
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${colour}:size=640x360:rate=24`, '-t', String(seconds), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(videoDir, 'clips', file)])
  writeFileSync(join(videoDir, 'clips', `${id}-${pass}-1.json`), JSON.stringify({ file, shot: id, label: `A-tour--${id}`, round: 'round-3', pass, model, name, prompt: before.shots[`A-tour--${id}`].prompts.motion, seconds, start, estimate: cost, cost, created }))
}
build()
const board = builtBoard()
const SPENT = 3 * COSTS.picture + 2 * COSTS.draft + COSTS.final
assert.equal(board.spent, Math.round(SPENT * 10000) / 10000, 'the round holds what the video has cost so far')
assert.deepEqual(['hook', 'tap-in', 'live', 'end'].map(id => Boolean(board.shots[`A-tour--${id}`].voice)), [false, false, false, false])
// Each old preview and final is a take, numbered by when it was made and named by its model. A shot
// with a final and no take chosen plays its final; else its newest take.
const takesOf = id => board.shots[`A-tour--${id}`].clips.map(clip => [clip.file, clip.take, clip.name, 'pass' in clip])
assert.deepEqual(takesOf('tap-in'), [['tap-in-draft-1.mp4', 1, 'Kling 3.0 Pro', false]])
assert.deepEqual(takesOf('live'), [['live-draft-1.mp4', 2, 'Kling 3.0 Pro', false], ['live-final-1.mp4', 1, 'Seedance 2.0', false]])
assert.deepEqual(['hook', 'tap-in', 'live', 'end'].map(id => board.shots[`A-tour--${id}`].clipChosen), [null, 'tap-in-draft-1.mp4', 'live-final-1.mp4', null], 'the old final plays over a newer preview; else the newest take')
assert.equal(board.picks.clip, 'kwaivgi/kling-v3.0-std/image-to-video', 'new clips on Kling 3.0 Std, as no model is picked')
ok('fixture: shot 1 two pictures, shot 2 a picture and an old preview, shot 3 the app screen, an old final and a newer preview, shot 4 nothing, no voice-over; the old previews and finals are takes named by their model, the final the one that plays; the round holds what was spent')

const mockMedia = join(repo, 'media')
mkdirSync(mockMedia)
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24', '-t', '4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(mockMedia, 'clip.mp4')])
const cleanFrame = readFileSync(join(videoDir, 'round-3-shots/A-tour--end.clean.png'))
// The voice model's take: every line read on this Mac with say.
const takeAudio = sayTake(join(mockMedia, 'take.wav'), Object.values(board.shots).map(shot => shot.spoken))
const mock = await startMediaMock({ video: readFileSync(join(mockMedia, 'clip.mp4')), audio: takeAudio, image: cleanFrame, lastFrame: cleanFrame })
const atlas = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
const env = { ...process.env, ...atlas }
// The studio server makes everything; a helper waits for notes.
const studio = await startStudio(atlas)
const inbox = spawn(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), '.storyboard/video'], { cwd: repo, env })
// A check that fails ends the test early: the inbox goes with it.
process.on('exit', () => inbox.kill())
let inboxOut = ''
inbox.stdout.on('data', (chunk) => { inboxOut += chunk })
inbox.stderr.on('data', (chunk) => { inboxOut += chunk })

const errors = []
const roundUrl = pathToFileURL(join(videoDir, 'round-3.html')).href
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open({ colorScheme = 'light', options = DESKTOP, hash = '', agent = true } = {}) {
  const context = await browser.newContext({ ...options, colorScheme, permissions: ['clipboard-read', 'clipboard-write'] })
  // Playwright sets navigator.webdriver, which stops the studio from reading inbox.js. Hide it.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
  await page.goto(roundUrl + hash)
  await page.waitForSelector('body[data-ready="true"]')
  if (agent) await page.waitForFunction(() => document.body.dataset.agent === 'waiting', null, { timeout: 8000 })
  return page
}
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })

const row = (target, id) => target.locator(`.make-row[data-shot="A-tour--${id}"]`)
const cell = (target, id, kind) => row(target, id).locator(`.make-cell[data-kind="${kind}"]`)
const pill = (target, id, kind) => cell(target, id, kind).locator('.make-pill').textContent()
const words = locator => locator.evaluate(node => node.innerText.replace(/\s+/g, ' ').trim())
const allButton = (target, action) => target.locator(`.make-all[data-action="${action}"]`)
const toast = target => target.locator('#toast').textContent()
const IDS = ['hook', 'tap-in', 'live', 'end']
const pills = (target, kind) => Promise.all(IDS.map(id => pill(target, id, kind)))
// Prices as the shot panel's buttons give them: the take of every line, a picture on the model
// picked, a clip.
const prices = target => target.evaluate(() => {
  const shot = id => BOARD.shots['A-tour--' + id]
  return {
    take: takeCost(currentBoard()),
    picture: Object.fromEntries(['hook', 'tap-in', 'end'].map(id => [id, modelChoice(pickedModel).prices[shot(id).label]])),
    clip: Object.fromEntries(['hook', 'tap-in', 'live', 'end'].map(id => [id, clipPrice(shot(id))])),
  }
})
const money = amount => '$' + (amount < 0.1 ? (Math.round(amount * 1000) / 1000).toFixed(3) : (Math.round(amount * 100) / 100).toFixed(2))

// ---- It opens on the Make view by itself in the Make step, with the shot panel folded for the table.
const page = await open()
assert.equal(await page.evaluate(() => document.body.dataset.boardView), 'make')
assert.deepEqual(await page.locator('#stepper button[data-view]').evaluateAll(buttons => buttons.map(button => [button.dataset.view, button.getAttribute('aria-pressed')])), [['script', 'false'], ['board', 'false'], ['make', 'true'], ['export', 'false']])
assert.equal(await page.locator('#stage').isVisible(), false, 'the table takes the canvas\'s place')
assert.equal(await page.locator('#board-timeline').isVisible(), false)
assert.equal(await page.evaluate(() => document.body.dataset.imagePanel), 'hidden', 'the shot panel folds for the table')
assert.deepEqual(await page.locator('.make-head h3').allTextContents(), ['Shot', 'Voice', 'Picture', 'Clip'])
assert.deepEqual(await page.locator('.make-shot-words strong').allTextContents(), ['1 Hook', '2 Tap in', '3 Live board', '4 End card'])
ok('the Make view opens by itself in the Make step: a row per shot, the Voice, Picture and Clip columns, the shot panel folded')

// ---- Each cell's states at rest.
const price = await prices(page)
assert.deepEqual(await pills(page, 'voice'), ['Not made', 'Not made', 'Not made', 'Not made'])
assert.equal(await cell(page, 'hook', 'voice').locator('button').count(), 0, 'no Make in a voice cell: the Voice head makes the one take')
assert.deepEqual(await pills(page, 'picture'), ['Chosen ✓', 'Chosen ✓', 'Ready ✓', 'Not made'])
assert.deepEqual(await cell(page, 'hook', 'picture').locator('.make-thumb').evaluateAll(thumbs => thumbs.map(thumb => [thumb.dataset.file, thumb.getAttribute('aria-pressed')])), [['round-3-A-tour--hook-2.png', 'true'], ['round-3-A-tour--hook-1.png', 'false']], 'the made pictures, the newest chosen and ringed')
assert.equal(await words(cell(page, 'live', 'picture')), 'Ready ✓ Uses the app screen')
assert.equal(await cell(page, 'live', 'picture').locator('button').count(), 0, 'nothing to make for the app screen')
assert.equal(await words(cell(page, 'end', 'picture').locator('.board-main')), `Make · ${money(price.picture.end)}`)
assert.deepEqual(await pills(page, 'clip'), ['Not made', 'Chosen ✓', 'Chosen ✓', 'Not made'])
const buttonsIn = locator => locator.locator('.board-main').evaluateAll(buttons => buttons.map(button => button.innerText.replace(/\s+/g, ' ').trim()))
assert.deepEqual(await buttonsIn(cell(page, 'hook', 'clip')), [`Make clip · ${money(price.clip.hook)}`], 'one Make for a clip')
assert.deepEqual(await buttonsIn(cell(page, 'live', 'clip')), [`Make another · ${money(price.clip.live)}`])
assert.deepEqual(await cell(page, 'live', 'clip').locator('.make-poster').evaluateAll(posters => posters.map(poster => [poster.dataset.file, poster.getAttribute('aria-pressed')])), [['live-draft-1.mp4', 'false'], ['live-final-1.mp4', 'true']], 'a poster a take, the one that plays ringed')
assert.equal(await page.locator('.make-cell[data-kind="clip"] .make-pass').count(), 0, 'no P or F on a poster')
// The takes list names each take's model, and marks the one that plays.
await cell(page, 'live', 'clip').locator('.takes-open').click()
assert.deepEqual(await page.locator('#takes-panel .takes-item').evaluateAll(items => items.map(item => item.querySelector('.takes-top').innerText.replace(/\s+/g, ' ').trim() + ' | ' + item.querySelector('.takes-facts').textContent.split(' · ')[0])), ['Clip 2 | Kling 3.0 Pro', 'Clip 1 Chosen ✓ | Seedance 2.0'])
await page.keyboard.press('Escape')
assert.equal(await words(cell(page, 'end', 'clip')), 'Not made Choose a picture first', 'a clip needs a chosen picture')
assert.equal(await cell(page, 'end', 'clip').locator('button').count(), 0)
ok('the cells: Not made with Make and its price, but for a voice; Chosen ✓ with the pictures and the takes, the chosen one ringed, each take with its model in the takes list; one Make clip, or Make another; Uses the app screen; Choose a picture first')

// ---- Make all counts only what is missing: shots 2 and 3 have a clip; shot 4 has no picture to start
// one from. The Voice head makes one take of every line. Each head has its Model.
const sumOf = (table, ids) => ids.reduce((total, id) => total + table[id], 0)
assert.equal(await words(allButton(page, 'voice')), `Make the voice-over · ${money(price.take)}`)
assert.equal(await words(allButton(page, 'picture')), `Make pictures for 1 shot · ${money(price.picture.end)}`)
assert.equal(await words(allButton(page, 'clip')), `Make clips for 1 shot · ${money(price.clip.hook)}`)
assert.deepEqual(await Promise.all(['voice', 'picture', 'clip'].map(column => page.locator(`.make-head[data-column="${column}"] .board-setting .board-label`).allTextContents())), [['Model'], ['Model', 'How many'], ['Model']], 'a Model in each head, and How many for the pictures')
const options = column => page.locator(`.make-head[data-column="${column}"] select.make-model option`).allTextContents()
assert.deepEqual(await options('voice'), [`Gemini 2.5 Pro TTS · ${money(price.take)}`], 'the voice\'s one model, priced as its Make')
assert.deepEqual((await options('clip')).map(option => option.replace(/ · \$[\d.]+$/, '')), ['Kling 3.0 Std', 'Kling 3.0 Pro', 'Seedance 2.0', 'Veo 3.1', 'Wan 3.0 Prime', 'MiniMax H3 Max'], 'every clip model the studio makes with')
assert.equal((await options('clip'))[0], `Kling 3.0 Std · ${money(price.clip.hook)}`, 'each priced as the column\'s Make all on it')
await page.locator('.make-count button', { hasText: '2' }).click()
assert.equal(await words(allButton(page, 'picture')), `Make pictures for 1 shot · ${money(2 * price.picture.end)}`, 'How many moves the price')
assert.equal(await words(cell(page, 'end', 'picture').locator('.board-main')), `Make 2 · ${money(2 * price.picture.end)}`)
await page.locator('.make-count button', { hasText: '1' }).click()
ok('Make all for what is missing only: the voice-over in one take, pictures for the 1 shot with none, a clip for the 1 shot with a chosen picture and no clip; a Model in each head, each option priced; How many moves the price')

// ---- The totals, and the step bar's Make sentence counting the same.
const leftCost = price.take + price.picture.end + sumOf(price.clip, ['hook', 'end'])
assert.equal(await page.locator('#make-totals').textContent(), `Spent ${money(SPENT)} so far · about ${money(leftCost)} left to make everything`)
assert.equal(await page.locator('#step-now').textContent(), `2 of 4 shots have a clip. Left to make: the voice-over, 1 picture and 2 clips, about ${money(leftCost)}. Then check its posts in Ready to post.`)
ok(`the totals: "${await page.locator('#make-totals').textContent()}", and the step bar's sentence counts the same`)

// ---- With shots left to make, the step bar has no Next on Make; F opens Ready to post, no confirm.
assert.equal(await page.locator('#step-primary').isVisible(), false, 'no Next while shots are left to make')
await page.keyboard.press('f')
assert.deepEqual([await page.evaluate(() => document.body.dataset.boardView), await page.locator('#final-dialog').isVisible()], ['export', false])
await page.keyboard.press('m')
ok('with shots left to make, no Next on Make; F opens Ready to post, with no confirm')

// ---- By key and by step: M toggles the Make view, V the script; the step bar picks any. The shot
// panel comes back as it was when the view is left.
await page.keyboard.press('m')
assert.deepEqual([await page.evaluate(() => document.body.dataset.boardView), await page.evaluate(() => document.body.dataset.imagePanel)], ['board', 'shown'])
await page.keyboard.press('m')
assert.equal(await page.evaluate(() => document.body.dataset.boardView), 'make')
assert.match(page.url(), /&b=make$/)
await page.keyboard.press('v')
assert.equal(await page.evaluate(() => document.body.dataset.boardView), 'script')
await page.click('#stepper [data-view="make"]')
assert.equal(await page.evaluate(() => document.body.dataset.boardView), 'make')
assert.equal(await page.locator('#stepper [data-view="make"]').getAttribute('title'), 'Make, key M')
await page.click('#stepper [data-view="board"]')
assert.equal(await page.evaluate(() => document.body.dataset.boardView), 'board')
await page.click('#stepper [data-view="make"]')
assert.ok(await page.locator('#help dd', { hasText: /^Make view/ }).count(), 'the shortcuts list M')
ok('by key and by step: M opens and leaves the Make view, V the script, the Board, Script and Make steps any of them; the shot panel comes back')

// ---- A frames round has the Make view too, opened by hand.
const frames = await (await browser.newContext(DESKTOP)).newPage()
frames.on('pageerror', error => errors.push(error.message))
await frames.goto(pathToFileURL(join(videoDir, 'round-2.html')).href)
await frames.waitForSelector('body[data-ready="true"]')
assert.equal(await frames.evaluate(() => document.body.dataset.boardView), 'board', 'a frames round opens on the board')
await frames.keyboard.press('m')
assert.equal(await frames.evaluate(() => document.body.dataset.boardView), 'make')
assert.equal(await frames.locator('.make-row').count(), 4)
await frames.context().close()
ok('a frames round opens on the board, and M opens its Make view')

// ---- Play at the top of the Make view: the Board view's player, on Result, plays the film from its
// start with its sound, from whichever shot and view were on screen. There Space pauses and plays on; the Make
// step goes back. Space on Make does what Play does, even on a button in focus, but a checkbox keeps it.
// On a phone Play sits beside Make all.
{
  const viewer = await open({ agent: false })
  const now = () => viewer.evaluate(() => ({ view: document.body.dataset.boardView, playing: document.body.dataset.playing, result: document.getElementById('show-result').getAttribute('aria-pressed'), shot: currentLabel(), at: playhead, said: speechSynthesis.said.map(line => line.text) }))
  const play = viewer.locator('#make-view .make-top .make-play')
  assert.equal(await words(play), '▶ Play')
  assert.equal(await play.getAttribute('title'), 'Play the film from its start on the board, with its voice and music, key Space')
  assert.deepEqual(await viewer.locator('#make-view .make-top').evaluate(top => top.innerText.replace(/\s+/g, ' ').trim()), 'A Tour · Make ▶ Play', 'one button and no other words')
  const [box, title, music] = await Promise.all([play.boundingBox(), viewer.locator('.make-title').boundingBox(), viewer.locator('#make-view .make-top + *').boundingBox()])
  assert.ok(Math.abs(box.y + box.height / 2 - (title.y + title.height / 2)) < 2 && box.y + box.height <= music.y && box.x + box.width <= 1440, `Play in the title's row, above the music and the shots: ${JSON.stringify([box, title, music])}`)
  // Blockout picked on the board, and shot 3 on screen.
  await viewer.keyboard.press('m')
  await viewer.keyboard.press('b')
  await viewer.keyboard.press('m')
  await viewer.keyboard.press('ArrowDown')
  await viewer.keyboard.press('ArrowDown')
  const before = await now()
  assert.deepEqual([before.view, before.result, before.shot, before.said], ['make', 'false', 'A-tour--live', []], 'on Make, Blockout picked, shot 3 on screen, nothing heard yet')
  await shoot(viewer, 'make-play-1440.png')
  await play.click()
  const started = await now()
  assert.deepEqual([started.view, started.playing, started.result, started.shot, started.said], ['board', 'true', 'true', 'A-tour--hook', ['Seven a.m. The cafe opens.']], 'the board plays on Result from shot 1, its line heard at once')
  assert.ok(started.at < 0.5, `from the start of the film: ${started.at}`)
  assert.equal(await viewer.locator('#stepper [data-view="board"]').getAttribute('aria-pressed'), 'true')
  await viewer.waitForFunction(() => playhead > 1)
  await shoot(viewer, 'make-play-playing-1440.png')
  await viewer.keyboard.press(' ')
  const paused = await now()
  assert.equal(paused.playing, 'false', 'Space pauses')
  await viewer.keyboard.press(' ')
  const resumed = await now()
  assert.deepEqual([resumed.playing, resumed.at >= paused.at], ['true', true], 'and plays on from where it paused')
  await viewer.keyboard.press(' ')
  await viewer.click('#stepper [data-view="make"]')
  assert.deepEqual([(await now()).view, (await now()).playing], ['make', 'false'], 'the Make step goes back')
  await viewer.keyboard.press(' ')
  const spaced = await now()
  assert.deepEqual([spaced.view, spaced.playing, spaced.result, spaced.shot], ['board', 'true', 'true', 'A-tour--hook'], 'Space on Make, the Make step in focus, plays the film as Play does')
  assert.ok(spaced.at < 0.5, `from the start again: ${spaced.at}`)
  await viewer.keyboard.press(' ')
  await viewer.keyboard.press('m')
  const tick = row(viewer, 'end').locator('.make-check input')
  await tick.focus()
  await viewer.keyboard.press(' ')
  assert.deepEqual([await tick.isChecked(), (await now()).view, (await now()).playing], [true, 'make', 'false'], 'Space on a checkbox ticks it, and plays nothing')
  await viewer.context().close()

  const phone = await open({ options: PHONE, agent: false })
  const phonePlay = phone.locator('#make-view .make-top .make-play')
  const [playBox, allBox] = await Promise.all([phonePlay.boundingBox(), phone.locator('.make-open-sheet').boundingBox()])
  assert.ok(Math.abs(playBox.y - allBox.y) < 2 && playBox.x + playBox.width <= allBox.x && allBox.x + allBox.width <= 378, `Play beside Make all, on screen: ${JSON.stringify([playBox, allBox])}`)
  assert.equal(await words(phonePlay), '▶ Play')
  await phoneFits(phone, 'Play on a phone')
  await shoot(phone, 'make-play-phone.png')
  await phonePlay.tap()
  assert.deepEqual(await phone.evaluate(() => [document.body.dataset.boardView, document.body.dataset.playing, document.getElementById('show-result').getAttribute('aria-pressed')]), ['board', 'true', 'true'])
  await phone.waitForFunction(() => playhead > 1)
  await shoot(phone, 'make-play-playing-phone.png')
  await phone.context().close()
  ok('Play at the top of the Make view plays the film on the board, on Result, from its start with its sound; Space there pauses and plays on, and the Make step goes back; Space on Make plays as Play does, a checkbox keeps it; on a phone Play sits beside Make all')
}

// ---- On a phone: a list of shot cards with three compact rows each, Make all in a sheet, and a tap on
// a card's head opening the shot's Make tab. 44 px targets, no sideways scroll, light and dark.
async function phoneFits(target, where) {
  assert.ok(await target.evaluate(() => document.documentElement.scrollWidth) <= 390, `${where}: no sideways scroll`)
  const small = await target.evaluate(() => [...document.querySelectorAll('#make-view button, #make-view input, #make-view select, #make-view label, #make-sheet button, #make-sheet select')].filter(node => node.checkVisibility()).map((node) => {
    const target = node.matches('input') ? node.closest('label') : node
    const { width, height } = target.getBoundingClientRect()
    return { what: node.className || node.tagName, text: node.textContent.slice(0, 30), width, height }
  }).filter(({ width, height }) => width < 44 || height < 44))
  assert.deepEqual(small, [], `${where}: every target is 44 px or more`)
}
for (const theme of ['light', 'dark']) {
  const phone = await open({ options: PHONE, colorScheme: theme, agent: false })
  assert.equal(await phone.evaluate(() => document.body.dataset.boardView), 'make')
  assert.equal(await phone.locator('.make-head').count(), 0, 'no column heads on a phone')
  assert.deepEqual(await row(phone, 'hook').locator('.make-cell-name').allTextContents(), ['Voice', 'Picture', 'Clip'])
  const card = await row(phone, 'hook').boundingBox()
  assert.ok(card.x >= 12 && card.x + card.width <= 378, `the card fits the screen: ${JSON.stringify(card)}`)
  const [roundName, views] = await Promise.all([phone.locator('#round-trigger').boundingBox(), phone.locator('.board-views').boundingBox()])
  assert.ok(roundName.width >= 90 && roundName.x + roundName.width <= views.x, `the round's name keeps its room beside Board, Script, Make and Post: ${JSON.stringify([roundName, views])}`)
  assert.equal(await phone.locator('#round-current').evaluate(node => node.scrollWidth <= node.clientWidth), true, 'the round\'s name is whole')
  await phoneFits(phone, `${theme} list`)
  await shoot(phone, `make-view-phone-${theme}.png`)
  await phone.locator('.make-open-sheet').tap()
  assert.equal(await phone.evaluate(() => document.body.dataset.sheet), 'make')
  await phone.waitForFunction(() => getComputedStyle(document.getElementById('make-sheet')).transform === 'none' || /, 0\)$/.test(getComputedStyle(document.getElementById('make-sheet')).transform))
  assert.deepEqual(await phone.locator('#make-sheet .make-all').evaluateAll(buttons => buttons.map(button => button.dataset.action)), ['voice', 'picture', 'clip'], 'each Make all with something to make')
  assert.deepEqual(await phone.locator('#make-sheet h3').allTextContents(), ['Music', 'Voice', 'Picture', 'Clip'], 'the music first, then each column')
  assert.match(await phone.locator('#make-sheet .make-totals').textContent(), /^Spent \$\d+\.\d\d so far · /)
  const sheet = await phone.locator('#make-sheet').boundingBox()
  assert.ok(sheet.y > 0 && sheet.y + sheet.height <= 844, `the sheet fits: ${JSON.stringify(sheet)}`)
  await phoneFits(phone, `${theme} sheet`)
  await shoot(phone, `make-all-sheet-phone-${theme}.png`)
  await phone.locator('#make-sheet .make-sheet-head .text-button').tap()
  assert.equal(await phone.evaluate(() => document.body.dataset.sheet), '')
  await row(phone, 'end').locator('.make-shot-open').tap()
  assert.deepEqual([await phone.evaluate(() => document.body.dataset.sheet), await phone.evaluate(() => currentLabel()), await phone.locator('#board-tab-make').getAttribute('aria-selected')], ['image', 'A-tour--end', 'true'], 'a tap on a card opens its shot\'s Make tab')
  await phone.context().close()
  ok(`phone, ${theme}: a card a shot with its Voice, Picture and Clip rows; Make all opens a sheet with each column's buttons and the totals; a tap on a card opens its Make tab; 44 px targets, no sideways scroll`)
}

// ---- A row's head opens that shot's Make tab in the shot panel.
await row(page, 'tap-in').locator('.make-shot-open').click()
assert.deepEqual([await page.evaluate(() => currentLabel()), await page.locator('#board-tab-make').getAttribute('aria-selected'), await page.evaluate(() => document.body.dataset.imagePanel)], ['A-tour--tap-in', 'true', 'shown'])
assert.equal(await row(page, 'tap-in').getAttribute('aria-current'), 'true')
await page.locator('#image-hide').click()
await row(page, 'hook').locator('.make-shot-open').click()
ok('a click on a row\'s head opens that shot\'s Make tab in the shot panel, and marks the row')

// ---- A picture chosen from a cell: ringed, on the canvas in the Board view, the clip starting from
// it, and kept after a reload.
await cell(page, 'hook', 'picture').locator('.make-thumb[data-file="round-3-A-tour--hook-1.png"]').click()
assert.deepEqual(await cell(page, 'hook', 'picture').locator('.make-thumb').evaluateAll(thumbs => thumbs.map(thumb => thumb.getAttribute('aria-pressed'))), ['false', 'true'])
assert.equal(await page.evaluate(() => startImageFor(BOARD.shots['A-tour--hook']).still), 'round-3-A-tour--hook-1.png', 'the clip starts from the chosen picture')
await page.keyboard.press('m')
assert.equal(await page.evaluate(() => document.getElementById('result-image').dataset.file), 'round-3-A-tour--hook-1.png', 'the chosen picture is on the canvas')
assert.equal(await page.locator('#result-image').isVisible(), true)
await page.keyboard.press('m')
await page.reload()
await page.waitForSelector('body[data-ready="true"]')
await page.waitForFunction(() => document.body.dataset.agent === 'waiting', null, { timeout: 8000 })
assert.equal(await cell(page, 'hook', 'picture').locator('.make-thumb[aria-pressed="true"]').getAttribute('data-file'), 'round-3-A-tour--hook-1.png', 'the choice is kept for the round')
ok('a picture chosen from its cell: ringed, on the canvas in the Board view, the one the clip starts from, and kept after a reload')

// ---- Rows selected: Make all reads "for N selected", for those rows alone.
await row(page, 'hook').locator('.make-check input').check()
await row(page, 'end').locator('.make-check input').check()
assert.equal(await words(allButton(page, 'voice')), `Make the voice-over · ${money(price.take)}`, 'the take is of every line, selected or not')
assert.equal(await words(allButton(page, 'picture')), `Make pictures for 1 selected · ${money(price.picture.end)}`)
assert.equal(await words(allButton(page, 'clip')), `Make clips for 1 selected · ${money(price.clip.hook)}`)
assert.equal(await page.locator('.make-head-shot input').evaluate(box => box.indeterminate), true)
assert.equal(await words(page.locator('.make-selected')), '2 selected · Clear')
await page.locator('.make-selected .text-button').click()
assert.equal(await words(allButton(page, 'picture')), `Make pictures for 1 shot · ${money(price.picture.end)}`)
ok('rows selected: each Make all reads "for N selected" and counts those rows alone, but the voice-over, one take of every line; Clear lets go of them')

// ---- Didn't work: Atlas Cloud's error in a line on every voice cell, and the head's button again.
mock.state.mode = 'failed'
await allButton(page, 'voice').click()
await page.waitForFunction(() => document.querySelector('.make-row[data-shot="A-tour--hook"] .make-cell[data-kind="voice"] .make-pill')?.textContent === 'Didn\'t work', null, { timeout: 20000 })
assert.deepEqual(await pills(page, 'voice'), ['Didn\'t work', 'Didn\'t work', 'Didn\'t work', 'Didn\'t work'])
assert.match(await cell(page, 'hook', 'voice').locator('.make-line[data-tone="error"]').textContent(), /couldn't make/)
assert.equal(await words(allButton(page, 'voice')), `Make the voice-over · ${money(price.take)}`)
ok(`didn't work: every voice cell's pill, "${await cell(page, 'hook', 'voice').locator('.make-line[data-tone="error"]').textContent()}", and the head's Make the voice-over again`)

// ---- Mid-batch: the voice-over, three pictures and a clip pressed; 4 run side by side, the 5th
// waits in line.
mock.state.mode = 'hold'
await page.evaluate(() => { window.samePage = true })
let loads = 0
page.on('load', () => { loads += 1 })
const jobStates = () => page.evaluate(() => [...jobs.values()].map(job => `${BOARD.shots[job.label]?.n ?? job.label} ${job.kind} ${job.state}${job.batch ? ' ' + job.batch : ''}`).sort())
await allButton(page, 'voice').click()
await allButton(page, 'picture').click()
await cell(page, 'hook', 'picture').locator('.board-main').click()
await cell(page, 'tap-in', 'picture').locator('.board-main').click()
await allButton(page, 'clip').click()
assert.deepEqual(await jobStates(), ['1 clip waiting clip', '1 picture running', '2 picture running', '4 picture running picture', 'A-tour voice running voice'])
assert.deepEqual(await pills(page, 'voice'), ['Making…', 'Making…', 'Making…', 'Making…'], 'every line is in the one take being made')
assert.deepEqual([await pill(page, 'end', 'picture'), await pill(page, 'hook', 'clip')], ['Making…', 'Waiting in line'])
assert.equal(await cell(page, 'hook', 'clip').locator('.board-progress-line').textContent(), 'Waiting in line · it starts when one of the 4 being made ends')
assert.equal(await allButton(page, 'voice').count(), 0, 'nothing left to press while the voice-over is being made')
assert.equal(await words(page.locator('.make-batch[data-action="voice"]')), 'Making the voice-over · Cancel')
await page.waitForFunction(() => [...jobs.values()].filter(job => job.state === 'running').every(job => /processing/.test(job.text)), null, { timeout: 20000 })
await page.waitForFunction(() => [...document.querySelectorAll('.make-cell .board-progress-stage')].some(line => line.textContent === 'Making'))
await page.locator('#toast').waitFor({ state: 'hidden', timeout: 10000 })
await shoot(page, 'make-view-mid-batch-1440-light.png')
await page.keyboard.press('l')
assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark')
const darkBackground = await page.locator('.make-scroll').evaluate(node => getComputedStyle(node).backgroundColor)
await shoot(page, 'make-view-mid-batch-1440-dark.png')
await page.keyboard.press('l')
assert.notEqual(await page.locator('.make-scroll').evaluate(node => getComputedStyle(node).backgroundColor), darkBackground, 'the table follows the theme')
ok('mid-batch: the voice-over, three pictures and a clip pressed; 4 run side by side, each cell with its bar, the step Atlas Cloud is at and Cancel; every voice cell in the one take; the 5th says Waiting in line; light and dark')

// ---- A cell's own Cancel takes its job out of the line or stops it; the Voice head's Cancel stops the
// take.
await cell(page, 'hook', 'clip').locator('.board-progress-cancel').click()
assert.equal(await pill(page, 'hook', 'clip'), 'Not made')
assert.match(await toast(page), /^Took the clip of shot 1 out of the line\.$/)
for (const id of ['hook', 'tap-in']) await cell(page, id, 'picture').locator('.board-progress-cancel').click()
await page.waitForFunction(() => jobs.size === 2)
await page.locator('.make-batch[data-action="voice"] .text-button').click()
await page.waitForFunction(() => jobs.size === 1)
assert.deepEqual(await pills(page, 'voice'), ['Not made', 'Not made', 'Not made', 'Not made'])
assert.equal(await toast(page), 'Cancelled the voice-over.')
assert.deepEqual(await jobStates(), ['4 picture running picture'], 'the picture of another column keeps going')
ok('a cell\'s Cancel takes its job out of the line or stops it; the Voice head\'s Cancel stops the take of every line with one line, and the picture keeps going')

// ---- What comes back lands in its cell, with no reload: the picture, then the take, cut into every
// voice cell.
mock.state.mode = 'ok'
await page.waitForFunction(() => document.querySelector('.make-row[data-shot="A-tour--end"] .make-cell[data-kind="picture"] .make-pill')?.textContent === 'Chosen ✓', null, { timeout: 30000 })
assert.equal(await cell(page, 'end', 'picture').locator('.make-thumb[aria-pressed="true"]').count(), 1, 'the new picture is chosen')
assert.deepEqual(await buttonsIn(cell(page, 'end', 'clip')), [`Make clip · ${money(price.clip.end)}`], 'shot 4 can make its clip now')
await allButton(page, 'voice').click()
await page.waitForFunction(() => jobs.size === 0, null, { timeout: 60000 })
assert.deepEqual(await pills(page, 'voice'), ['Made ✓', 'Made ✓', 'Made ✓', 'Made ✓'])
assert.deepEqual(await page.locator('.make-cell[data-kind="voice"] .board-take').evaluateAll(rows => rows.map(item => /^▶ \d\.\d s · Leda$/.test(item.innerText.replace(/\s+/g, ' ').trim()))), [true, true, true, true], 'each cell its cut with a play button')
assert.equal(await words(allButton(page, 'voice')), `New take of the whole voice-over · ${money(price.take)}`)
assert.deepEqual([loads, await page.evaluate(() => window.samePage)], [0, true], 'nothing reloads the tab')
ok('what comes back lands in its cell at once, the tab never reloading: shot 4\'s picture, chosen, which lets its clip be made, then the take, its cut in every voice cell')

// ---- The Clip head's Model: MiniMax H3 Max picked prices the column and its cells on it, and is kept
// with the video. A batch over $1 asks first: clips for shots 1 and 4, on it.
const MINIMAX = 'minimax/h3-max/image-to-video'
await page.locator('.make-head[data-column="clip"] select.make-model').selectOption(MINIMAX)
const onMinimax = await page.evaluate(id => ['hook', 'end'].reduce((total, label) => total + clipPrice(BOARD.shots['A-tour--' + label], BOARD.models.find(model => model.id === id)), 0), MINIMAX)
assert.ok(onMinimax > 1)
assert.equal(await words(allButton(page, 'clip')), `Make clips for 2 shots · ${money(onMinimax)}`, 'Make all priced on the model picked')
assert.match(await buttonsIn(cell(page, 'hook', 'clip')).then(list => list[0]), /^Make clip · \$1\.\d\d$/, 'and each cell')
await page.waitForFunction(() => jobs.size === 0)
for (const end = Date.now() + 15000; !existsSync(join(videoDir, 'models.json')) || JSON.parse(readFileSync(join(videoDir, 'models.json'), 'utf8')).clip !== MINIMAX;) {
  if (Date.now() > end) throw new Error('the clip model was not kept in models.json')
  await new Promise(done => setTimeout(done, 50))
}
await allButton(page, 'clip').click()
assert.equal(await page.locator('#make-confirm-title').textContent(), `Make 2 clips for ${money(onMinimax)}?`)
assert.equal(await page.locator('#make-confirm-go').textContent(), 'Make 2 clips')
await shoot(page, 'make-confirm-1440-light.png')
await page.keyboard.press('Escape')
assert.deepEqual([await page.locator('#make-confirm').isVisible(), await page.evaluate(() => jobs.size)], [false, 0], 'Esc makes nothing')
await allButton(page, 'clip').click()
await page.locator('#make-confirm .actions .button:not(#make-confirm-go)').focus()
await page.keyboard.press(' ')
assert.deepEqual([await page.locator('#make-confirm').isVisible(), await page.evaluate(() => [document.body.dataset.boardView, document.body.dataset.playing === 'true', jobs.size])], [false, ['make', false, 0]], 'Space on the confirm\'s Cancel cancels, and plays nothing behind it')
await allButton(page, 'clip').click()
await page.click('#make-confirm-go')
assert.deepEqual(await jobStates(), ['1 clip running clip', '4 clip running clip'])
await page.waitForFunction(() => jobs.size === 0, null, { timeout: 90000 })
assert.deepEqual(await pills(page, 'clip'), ['Chosen ✓', 'Chosen ✓', 'Chosen ✓', 'Chosen ✓'])
const hookClip = JSON.parse(readFileSync(join(videoDir, 'clips/hook-clip-1.json'), 'utf8'))
assert.equal(hookClip.start.file, 'round-3-A-tour--hook-1.png', 'shot 1\'s clip started from the picture chosen in its cell')
assert.deepEqual([hookClip.model, hookClip.name], [MINIMAX, 'MiniMax H3 Max'], 'made on the model picked')
assert.match(await page.locator('#make-totals').textContent(), /^Spent \$\d+\.\d\d so far · everything is made$/)
assert.equal(await page.evaluate(() => spentHere), 0, 'what came back from the fake adds nothing to what was spent')
assert.equal(await page.locator('#step-now').textContent(), '4 of 4 shots have a clip. Check its posts in Ready to post, where the film renders.')
assert.equal(loads, 0)
// Everything made: the Make step is done, and Next: Ready to post → shows on Make; it opens Ready to post, the step
// now current, and nothing else.
const stepState = view => page.locator(`#stepper li:has([data-view="${view}"])`).getAttribute('data-state')
assert.deepEqual([await page.locator('#step-primary .label').textContent(), await stepState('make'), await stepState('export')], ['Next: Ready to post', 'done', 'current'])
await shoot(page, 'make-view-next-export-1440.png')
await page.click('#step-primary')
assert.deepEqual([await page.evaluate(() => document.body.dataset.boardView), (await page.locator('#step-primary .label').textContent()).startsWith('Approve and send to '), await page.evaluate(() => jobs.size)], ['export', true, 0], 'Next opens Ready to post, whose primary is Approve and send, and starts nothing')
await page.keyboard.press('m')
ok(`the Clip head's Model prices Make all and the cells on it and is kept with the video; a batch over $1 asks first, "Make 2 clips for ${money(onMinimax)}?", and Esc makes nothing; confirmed, they land in place on that model, shot 1's from its chosen picture; then "${await page.locator('#make-totals').textContent()}", the Make step done and Next: Ready to post → on Make, which opens it, with Approve and send as its primary`)

// ---- Another picture chosen after the clip: the clip is from an earlier picture. It is marked, with
// that picture small and its poster dimmed, and still counts: the shot has its clip, so Make all and the
// step bar leave it out and Make another is not the button to press. The animatic plays the old clip,
// marked on the timeline, until a new one exists; the old take stays, with Use.
await cell(page, 'hook', 'picture').locator('.make-thumb[data-file="round-3-A-tour--hook-2.png"]').click()
const hookClipCell = cell(page, 'hook', 'clip')
const hookPrice = await page.evaluate(() => money(clipPrice(BOARD.shots['A-tour--hook'])))
assert.equal(await pill(page, 'hook', 'clip'), 'Earlier picture')
assert.equal(await hookClipCell.locator('.make-poster').getAttribute('data-earlier'), 'true')
assert.equal(await words(hookClipCell.locator('.make-earlier')), 'Made from an earlier picture')
assert.ok(await hookClipCell.locator('.make-earlier img').evaluate(image => image.getAttribute('src') === resultByFile('round-3-A-tour--hook-1.png').src), 'the earlier picture, small')
assert.deepEqual(await hookClipCell.locator('.board-main').evaluateAll(buttons => buttons.map(button => [button.innerText.replace(/\s+/g, ' ').trim(), button.className.includes('primary')])), [[`Make another · ${hookPrice}`, false]], 'Make another, but not the button to press')
assert.equal(await allButton(page, 'clip').count(), 0, 'Make all has no clip to make')
assert.equal(await page.locator('#step-now').textContent(), '4 of 4 shots have a clip. Check its posts in Ready to post, where the film renders.', 'a take from an earlier picture is the shot\'s clip')
assert.equal(await page.evaluate(() => playedMedia(BOARD.shots['A-tour--hook']).clip.file), 'hook-clip-1.mp4', 'the animatic plays the old clip until a new one exists')
await shoot(page, 'make-view-earlier-picture-1440.png')
await page.keyboard.press('m')
await page.evaluate(() => { showShot('A-tour--hook'); setTab('make') })
const hookBlock = page.locator('.board-block[data-shot="A-tour--hook"]')
assert.equal(await hookBlock.locator('.board-earlier-mark').textContent(), 'Earlier picture')
assert.equal(await page.locator('.board-poster').getAttribute('data-earlier'), 'true')
assert.equal(await words(page.locator('.board-earlier')), 'Made from an earlier picture')
assert.deepEqual(await page.locator('.board-clip-button').evaluateAll(buttons => buttons.map(button => [button.querySelector('.label').textContent, button.classList.contains('primary')])), [['Make another', false]])
await page.evaluate(() => { playhead = BOARD.shots['A-tour--hook'].in + 0.5; renderTimeline() })
await page.click('#board-play')
await page.waitForFunction(() => playing?.label === 'A-tour--hook')
assert.match(await page.locator('.board-slate').textContent(), /^Shot 1 · 0:0\d(\.\d)?$/, 'the slate says the shot and the time; the card and the panel say the picture is earlier')
assert.ok(await page.locator('.board-clip').evaluate(video => /hook-clip-1\.mp4/.test(video.getAttribute('src'))), 'the old clip plays')
await page.click('#board-play')
if (shotsDir) {
  await page.evaluate(() => { if (!imagePanelShown()) setImagePanel(true, false) })
  await page.locator('.board-poster').evaluate(poster => poster.scrollIntoView({ block: 'center' }))
  await shoot(page, 'shot-panel-earlier-picture-1440.png')
}
// The clip from the new picture: chosen as it lands, and the old take stays in the list, marked.
await page.keyboard.press('m')
await cell(page, 'hook', 'clip').locator('.board-main').click()
await page.waitForFunction(() => jobs.size === 0, null, { timeout: 60000 })
assert.equal(JSON.parse(readFileSync(join(videoDir, 'clips/hook-clip-2.json'), 'utf8')).start.file, 'round-3-A-tour--hook-2.png', 'the new clip starts from the new picture')
assert.equal(await pill(page, 'hook', 'clip'), 'Chosen ✓')
assert.deepEqual(await cell(page, 'hook', 'clip').locator('.make-poster').evaluateAll(posters => posters.map(poster => [poster.dataset.file, poster.getAttribute('aria-pressed'), poster.dataset.earlier])), [['hook-clip-2.mp4', 'true', 'false'], ['hook-clip-1.mp4', 'false', 'true']])
assert.equal(await cell(page, 'hook', 'clip').locator('.make-earlier').count(), 0)
assert.equal(await page.evaluate(() => playedMedia(BOARD.shots['A-tour--hook']).clip.file), 'hook-clip-2.mp4', 'the animatic plays the new clip')
await page.keyboard.press('m')
assert.deepEqual(await page.locator('.board-clip-row').evaluateAll(rows => rows.map(row => [...row.children].map(part => part.textContent).join(' '))), ['▶ Clip 1 MiniMax H3 Max · 5 s earlier picture Use'], 'the old take stays in the list, marked, with Use')
assert.equal(await page.locator('.board-block[data-shot="A-tour--hook"] .board-earlier-mark').count(), 0)
// Back to the picture the first take was made from: the take that plays is now the earlier one, until a
// click on the first take's poster chooses it.
await page.keyboard.press('m')
await cell(page, 'hook', 'picture').locator('.make-thumb[data-file="round-3-A-tour--hook-1.png"]').click()
assert.equal(await pill(page, 'hook', 'clip'), 'Earlier picture')
await cell(page, 'hook', 'clip').locator('.make-poster[data-file="hook-clip-1.mp4"]').click()
assert.equal(await pill(page, 'hook', 'clip'), 'Chosen ✓')
assert.equal(await cell(page, 'hook', 'clip').locator('.make-earlier').count(), 0)
await page.waitForFunction(() => jobs.size === 0)
for (const end = Date.now() + 15000; !existsSync(join(videoDir, 'clips/use.json')) || JSON.parse(readFileSync(join(videoDir, 'clips/use.json'), 'utf8')).hook !== 'hook-clip-1.mp4';) {
  if (Date.now() > end) throw new Error('the take was not kept in use.json')
  await new Promise(done => setTimeout(done, 50))
}
ok('another picture chosen after the clip: "Made from an earlier picture" with it small and the poster dimmed, and the shot still has its clip: 4 of 4 in the step bar, nothing in Make all, Make another not the button to press; the animatic plays the old clip, marked on the timeline, until the clip from the new picture lands, chosen; the old take stays in the list, marked, with Use; back on its picture, a click on its poster chooses it again')
await page.context().close()

assert.deepEqual(errors, [], 'no page errors')
assert.ok(!/key|mock-key/i.test(inboxOut.replace(/Atlas Cloud API key|no key/gi, '')), 'the inbox prints no key')
inbox.kill()
await mock.close()
await browser.close()
await studio.stop()
console.log('make view checks passed')
