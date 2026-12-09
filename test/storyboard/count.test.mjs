// The one count of clips: a shot has its clip when a take is chosen, of its motion prompt as it is,
// from any model or round, and the step bar, the Make cards, Make all, the Export view and the phone
// all count by it. A Make-step round whose pictures are carried over from the round before, as copies
// under its own name, as an agent copies them: shot 1 plays an old preview and shot 2 an old final,
// each made in round 2 from the picture round 3 carries; shot 3, on the real app screen, has no clip;
// shot 4 plays a take on another model made from an earlier picture than the one chosen now. 3 of 4
// have a clip, in every place, and Make all makes the 1 left for its price. Then that clip is made
// with the fake Atlas Cloud and lands: the step bar and the Export view agree at once, with no reload.
// storyboard.test.mjs runs it after makeview.test.mjs.
// Run: node test/storyboard/count.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { VIDEO_MODELS } from '../../skills/storyboard/scripts/video-models.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-count-'))
const videoDir = join(repo, '.storyboard/video')
cpSync(join(here, 'video'), videoDir, { recursive: true })
const quiet = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
const run = (script, arg) => execFileSync(process.execPath, [join(skills, 'storyboard/scripts', script), arg], { cwd: repo, env: quiet, encoding: 'utf8' })
const builtBoard = () => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, 'round-3.html'), 'utf8'))[1])
const builtResults = () => JSON.parse(/^const GENERATED = (.*);$/m.exec(readFileSync(join(videoDir, 'round-3.html'), 'utf8'))[1]).results

// Round 2 draws the frames, with shot 2 a drawn close-up of the hand, not the real screen; round 3 is
// round 2 with every shot approved, the Make step.
const round2Board = join(videoDir, 'round-2/A-tour.board.json')
const round2 = JSON.parse(readFileSync(round2Board, 'utf8'))
delete round2.shots.find(shot => shot.id === 'tap-in').realUI
writeFileSync(round2Board, JSON.stringify(round2, null, 2))
run('round.mjs', '.storyboard/video/round-2')
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-3'), { recursive: true })
const round3 = JSON.parse(readFileSync(join(videoDir, 'round-3/A-tour.board.json'), 'utf8'))
for (const shot of round3.shots) shot.approved = true
writeFileSync(join(videoDir, 'round-3/A-tour.board.json'), JSON.stringify(round3, null, 2))
run('round.mjs', '.storyboard/video/round-3')
run('verify.mjs', '.storyboard/video/round-3.html')
const motionOf = id => builtBoard().shots[`A-tour--${id}`].prompts.motion

// The pictures round 2 made, and round 3's copies of them under its own name, as an agent carries them;
// shot 4 also has a new picture made in round 3, the one chosen now.
const browser = await launchChromium()
const painter = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
mkdirSync(join(videoDir, 'generated'))
mkdirSync(join(videoDir, 'clips'))
const picture = (round, id, n) => `${round}-A-tour--${id}-${n}.png`
async function paint(file, round, id, colour, created, copiedFrom = null) {
  if (copiedFrom) copyFileSync(join(videoDir, 'generated', copiedFrom), join(videoDir, 'generated', file))
  else {
    await painter.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh;background:${colour};color:#fff;font:700 120px system-ui">${id}</body>`)
    writeFileSync(join(videoDir, 'generated', file), await painter.screenshot())
  }
  writeFileSync(join(videoDir, 'generated', file.replace(/\.png$/, '.json')), JSON.stringify({ file, round, label: `A-tour--${id}`, model: 'google/nano-banana-2.1/edit', name: 'Nano Banana 2.1', prompt: 'fixture', size: [1920, 1080], created, seconds: 20, cost: 0.039, ...(copiedFrom ? { copiedFrom } : {}) }))
}
for (const [id, colour] of [['hook', '#7b4bd6'], ['tap-in', '#2aa198'], ['end', '#e07a2e']]) {
  await paint(picture('round-2', id, 1), 'round-2', id, colour, '2026-12-01T10:00:00.000Z')
  await paint(picture('round-3', id, 1), 'round-3', id, colour, '2026-12-01T10:00:00.000Z', picture('round-2', id, 1))
}
await paint(picture('round-3', 'end', 2), 'round-3', 'end', '#3355aa', '2026-12-02T10:00:00.000Z')
await painter.close()

// The takes, all made in round 2: an old preview and an old final, as clip.mjs saved them before takes,
// and a take on another model, as the model picker saves one.
const VEO = VIDEO_MODELS.find(model => model.name === 'Veo 3.1')
for (const [file, id, fields] of [
  ['hook-draft-1.mp4', 'hook', { pass: 'draft', model: 'kwaivgi/kling-v3.0-pro/image-to-video', name: 'Kling 3.0 Pro' }],
  ['tap-in-final-1.mp4', 'tap-in', { pass: 'final', model: 'bytedance/seedance-2.0/image-to-video', name: 'Seedance 2.0' }],
  ['end-clip-1.mp4', 'end', { model: VEO.id, name: VEO.name }],
]) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=d63333:size=640x360:rate=24', '-t', '4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(videoDir, 'clips', file)])
  writeFileSync(join(videoDir, 'clips', file.replace(/\.mp4$/, '.json')), JSON.stringify({ file, shot: id, label: `A-tour--${id}`, round: 'round-2', ...fields, prompt: motionOf(id), seconds: 4, start: { kind: 'still', file: picture('round-2', id, 1) }, estimate: 0.3, cost: 0.3, created: '2026-12-01T12:00:00.000Z' }))
}

// The studio server makes the clip, on the fake Atlas Cloud: nothing is spent.
const mockMedia = join(repo, 'media')
mkdirSync(mockMedia)
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24', '-t', '4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(mockMedia, 'clip.mp4')])
const cleanFrame = readFileSync(join(videoDir, 'round-3-shots/A-tour--end.clean.png'))
const mock = await startMediaMock({ video: readFileSync(join(mockMedia, 'clip.mp4')), audio: Buffer.alloc(0), image: cleanFrame, lastFrame: cleanFrame })
const atlas = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
await startStudio(atlas)
run('round.mjs', '.storyboard/video/round-3')

// ---- What the round holds: the old preview, the old final and the take on Veo 3.1 chosen, shot 3
// with none, and round 3's own pictures, the copies and shot 4's new one.
const board = builtBoard()
assert.deepEqual(['hook', 'tap-in', 'live', 'end'].map(id => board.shots[`A-tour--${id}`].clipChosen), ['hook-draft-1.mp4', 'tap-in-final-1.mp4', null, 'end-clip-1.mp4'])
assert.deepEqual(builtResults().map(result => result.file).sort(), [picture('round-3', 'end', 1), picture('round-3', 'end', 2), picture('round-3', 'hook', 1), picture('round-3', 'tap-in', 1)])
ok('the round: an old preview, an old final and a take on Veo 3.1 chosen, shot 3 with none; round 3 holds the copies of round 2\'s pictures and shot 4\'s new one')

const errors = []
const roundUrl = pathToFileURL(join(videoDir, 'round-3.html')).href
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(options = DESKTOP) {
  const context = await browser.newContext({ ...options, colorScheme: 'light' })
  // Playwright sets navigator.webdriver, which stops the studio from reading studio.js. Hide it.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
  await page.goto(roundUrl)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
const cell = (target, id) => target.locator(`.make-row[data-shot="A-tour--${id}"] .make-cell[data-kind="clip"]`)
const words = locator => locator.evaluate(node => node.innerText.replace(/\s+/g, ' ').trim())
const IDS = ['hook', 'tap-in', 'live', 'end']
const pills = target => Promise.all(IDS.map(id => cell(target, id).locator('.make-pill').textContent()))
const clipAll = target => target.locator('.make-all[data-action="clip"]')
const exportList = async (target) => {
  await target.keyboard.press('x')
  const list = await target.locator('.film-missing h3, .film-missing li').allTextContents()
  await target.keyboard.press('m')
  return list
}

// ---- Before: 3 of 4 have their clip in every place, and Make all makes the 1 left for its price.
const page = await open()
const price = await page.evaluate(() => ({ take: money(takeCost(currentBoard())), clip: money(clipPrice(BOARD.shots['A-tour--live'])), left: money(takeCost(currentBoard()) + clipPrice(BOARD.shots['A-tour--live'])) }))
assert.equal(await page.locator('#step-now').textContent(), `3 of 4 shots have a clip. Left to make: the voice-over and 1 clip, about ${price.left}. Then export.`)
assert.deepEqual(await pills(page), ['Chosen ✓', 'Chosen ✓', 'Not made', 'Earlier picture'], 'the Make cards: the carried-over takes chosen, shot 4\'s marked from an earlier picture')
assert.deepEqual(await page.locator('.make-cell[data-kind="clip"] .make-poster').evaluateAll(posters => posters.map(poster => [poster.dataset.file, poster.dataset.earlier])), [['hook-draft-1.mp4', 'false'], ['tap-in-final-1.mp4', 'false'], ['end-clip-1.mp4', 'true']], 'a carried-over picture is the same picture')
assert.equal(await page.locator('.make-earlier').count(), 1)
assert.equal(await words(clipAll(page)), `Make clips for 1 shot · ${price.clip}`, 'Make all: the number and price of what the step bar counts left')
assert.deepEqual(await exportList(page), ['What the film shows for now', 'Shot 3 has no clip yet, so it shows its start frame.', 'No voice-over yet, so the film is silent where the narrator speaks. Make the take in the Make view.'], 'the Export view counts the same')
await page.keyboard.press('f')
assert.match(await page.locator('#final-next').textContent(), / Shot 3 has no clip yet: it exports with its start frame and prompts\./)
await page.keyboard.press('Escape')
await shoot(page, 'count-before-1440.png')
ok(`before: "${await page.locator('#step-now').textContent()}"; the cards, Make all at ${price.clip}, the Export view and the export confirm all say shot 3 alone has no clip`)

// ---- On the phone: the same cards and the same Make all in its sheet.
const phone = await open(PHONE)
assert.deepEqual(await pills(phone), ['Chosen ✓', 'Chosen ✓', 'Not made', 'Earlier picture'])
await phone.locator('.make-open-sheet').tap()
assert.equal(await words(phone.locator('#make-sheet .make-all[data-action="clip"]')), `Make clips for 1 shot · ${price.clip}`)
assert.equal(await phone.locator('#step-now').textContent(), await page.locator('#step-now').textContent())
await shoot(phone, 'count-phone.png')
await phone.context().close()
ok('the phone: the same cards, Make all for 1 clip at the same price, and the same count')

// ---- Make all makes shot 3's clip; it lands, and the step bar and the Export view agree, with no reload.
await page.evaluate(() => { window.notReloaded = true })
await clipAll(page).click()
await page.waitForFunction(() => jobs.size === 0, null, { timeout: 60000 })
assert.equal(await page.evaluate(() => window.notReloaded), true, 'the same page, no reload')
assert.deepEqual(await pills(page), ['Chosen ✓', 'Chosen ✓', 'Chosen ✓', 'Earlier picture'])
assert.equal(await page.locator('#step-now').textContent(), `4 of 4 shots have a clip. Left to make: the voice-over, about ${price.take}. Then export.`)
assert.equal(await clipAll(page).count(), 0, 'Make all has no clip left to make')
assert.deepEqual(await exportList(page), ['What the film shows for now', 'No voice-over yet, so the film is silent where the narrator speaks. Make the take in the Make view.'], 'the Export view has no shot without its clip')
await shoot(page, 'count-after-1440.png')
ok(`after the clip lands: "${await page.locator('#step-now').textContent()}", and the Export view lists no shot without its clip`)

await page.context().close()
await browser.close()
await mock.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('all checks passed')
