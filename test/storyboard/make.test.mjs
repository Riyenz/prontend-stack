// The storyboard's Make tab and notes on a shot's prompts, in the studio with inbox.mjs and a mock of
// Atlas Cloud, so no key is needed and nothing is spent. Each step card's states, with its pill: Not
// made, its button filled on the next step and outlined on the others, its price inside, and a step
// that needs another first saying so in a line; Making, a bar against the usual time, the time left or
// how long it has run over, the step Atlas Cloud is at, and Cancel; Made, with what came back in the
// card at once, no reload, and then the rebuilt round followed on the same shot, tab and scroll; and
// Didn't work, the error in a line and Try again. Jobs run side by side, 4 at most, a 5th waiting in
// line until one ends, each landing in its card. A clip is made silent unless its shot sets clipSound,
// with a toggle that moves both prices. The key: one quiet line with ⋮ for Change key and
// Remove key, and the card only when no key is saved or Atlas Cloud refuses it. A note on each prompt:
// Note in its head, the words picked quoted, the note inline under the prompt, its row in Notes that
// goes back to the prompt, and its line in the message; the prompt is text to select, never a field.
// A pin on a made picture names it. Then a phone at 390 x 844, and both themes. In a blockout round,
// a note on the Image panel's prompt. storyboard.test.mjs runs it after phone.test.mjs.
// Run: node test/storyboard/make.test.mjs [folder for screenshots]
import { ledgerJob } from '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile, execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { atlasRoute, JOBS, runJob } from '../../skills/design-loop/scripts/jobs.mjs'
import { clipRate, findVideoModel } from '../../skills/storyboard/scripts/video-models.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { sayTake } from './say-take.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const exec = promisify(execFile)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-make-'))
const videoDir = join(repo, '.storyboard/video')
cpSync(join(here, 'video'), videoDir, { recursive: true })
// Shot 3 gets sound cues, which are for the edit: its clips stay silent.
const boardFile = join(videoDir, 'round-2/A-tour.board.json')
const setLive = extra => writeFileSync(boardFile, readFileSync(boardFile, 'utf8').replace('"vo": "The owner sees it live."', `"vo": "The owner sees it live.", ${extra}`))
setLive('"audio": "Ambient noise: a quiet office, a keyboard."')
// Shot 2 here is a drawn close-up of the hand, not the real screen: a shot on the real screen is never
// sent to a picture model.
const boardShots = JSON.parse(readFileSync(boardFile, 'utf8'))
delete boardShots.shots.find(shot => shot.id === 'tap-in').realUI
writeFileSync(boardFile, JSON.stringify(boardShots, null, 2))
const quiet = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
for (const round of ['concepts', 'round-1', 'round-2']) execFileSync(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), `.storyboard/video/${round}`], { cwd: repo, env: quiet, encoding: 'utf8' })
// verify draws each shot's clean start frame, which a clip starts from.
execFileSync(process.execPath, [join(skills, 'storyboard/scripts/verify.mjs'), '.storyboard/video/round-2.html'], { cwd: repo, env: quiet, encoding: 'utf8' })

// No colour written in board.css outside its two sets of tokens.
const boardCss = readFileSync(join(skills, 'design-loop/scripts/board.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/:root(?:\[data-theme="dark"\])? \{[^}]*\}/g, '')
assert.deepEqual(boardCss.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|lab)\(/gi) ?? [], [], 'board.css writes colours only as tokens')

const media = join(repo, 'media')
mkdirSync(media)
await exec('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24', '-t', '4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(media, 'clip.mp4')])
// The voice-over as the voice model reads it in one take: the board's lines spoken with say.
const voiceOver = sayTake(join(media, 'take.wav'), ['Seven a.m. The cafe opens.', 'Ana clocks in with one tap.', 'The owner sees it live.', 'Try Ack me free.'])
const cleanFrame = readFileSync(join(videoDir, 'round-2-shots/A-tour--live.clean.png'))
const mock = await startMediaMock({ video: readFileSync(join(media, 'clip.mp4')), audio: voiceOver, image: cleanFrame, lastFrame: cleanFrame })
// A job as the page holds it, for the states a test sets by hand.
const stubJob = (label, kind, fields = {}) => ({ label, kind, state: 'running', started: Date.now() - 4000, text: 'google/nano-banana: processing', ...fields })
const setJob = (target, job) => target.evaluate((job) => {
  const model = modelChoice(pickedModel)
  jobs.set(jobKey(job.label, job.kind), { key: jobKey(job.label, job.kind), model, doing: 'Drawing the picture with ' + model.name, what: 'picture of shot ' + BOARD.shots[job.label].n, expected: pictureSeconds(model), controller: new AbortController(), landed: 0, ...job })
  renderInspector()
}, job)
const env = { ...process.env, ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
// The studio server runs every job; the helper only waits for notes.
const studio = await startStudio({ ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' })
const inbox = spawn(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), '.storyboard/video'], { cwd: repo, env })
let inboxOut = ''
inbox.stdout.on('data', (chunk) => { inboxOut += chunk })
inbox.stderr.on('data', (chunk) => { inboxOut += chunk })
const inboxExit = new Promise(done => inbox.on('exit', done))

const browser = await launchChromium()
const errors = []
const roundUrl = pathToFileURL(join(videoDir, 'round-2.html')).href
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open({ colorScheme = 'light', options = { viewport: { width: 1440, height: 900 } } } = {}) {
  const context = await browser.newContext({ ...options, colorScheme, permissions: ['clipboard-read', 'clipboard-write'] })
  // Playwright sets navigator.webdriver, which stops the studio from reading inbox.js. Hide it.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
  await page.goto(`${roundUrl}#b=board`)
  await page.waitForSelector('body[data-ready="true"]')
  await page.waitForFunction(() => document.body.dataset.agent === 'listening', null, { timeout: 8000 })
  return page
}
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })

const card = (page, title) => page.locator('.board-step', { has: page.locator('h3', { hasText: new RegExp(`^${title}$`) }) })
const pill = (page, title) => card(page, title).locator('.board-step-state').textContent()
const mainButton = (page, title) => card(page, title).locator('.board-main, .board-clip-button.primary').first()
const words = locator => locator.evaluate(node => node.innerText.replace(/\s+/g, ' ').trim())
const current = page => page.evaluate(() => document.querySelector('.board-block[aria-pressed="true"]')?.dataset.shot)
// The parts of a card in order, by what they are: result, settings, button, progress, fold, prompt.
const order = locator => locator.evaluate(item => [...item.children].slice(1).filter(part => part.checkVisibility()).map((part) => {
  if (part.matches('.results, .board-take, .board-poster, .board-clip-list, .board-picture-old')) return 'result'
  if (part.matches('.board-settings')) return 'settings'
  if (part.matches('.board-actions, .board-choice')) return 'button'
  if (part.matches('.board-progress')) return 'progress'
  if (part.matches('details.board-more')) return 'fold'
  if (part.matches('.prompt-box')) return 'prompt'
  if (part.matches('.board-parts')) return 'parts'
  return part.className
}).filter(kind => !/board-step-note|board-picture-caption/.test(kind)))
async function showMake(page, label) {
  await page.click(`.board-block[data-shot="${label}"]`)
  await page.click('#board-tab-make')
}

// ---- To make, on shot 4, End card: the voice is the next step, so its button is filled; the picture
// is outlined; the clip says what it needs first, with no button.
const page = await open()
await showMake(page, 'A-tour--end')
assert.deepEqual(await page.locator('.board-step h3').allTextContents(), ['Voice', 'Picture', 'Moving clip'])
assert.deepEqual(await Promise.all(['Voice', 'Picture', 'Moving clip'].map(title => pill(page, title))), ['Not made', 'Not made', 'Not made'])
const voicePrice = (await words(mainButton(page, 'Voice'))).match(/^Make the voice-over · (\$0\.\d{3})$/)?.[1]
assert.ok(voicePrice, await words(mainButton(page, 'Voice')))
assert.match(await mainButton(page, 'Voice').getAttribute('class'), /\bprimary\b/, 'the next step to make has the filled button')
assert.match(await words(page.locator('#board-picture-button')), /^Make the picture · (about )?\$0\.\d+$/)
assert.doesNotMatch(await page.locator('#board-picture-button').getAttribute('class'), /\bprimary\b|\bquiet\b/, 'the others are outlined')
assert.equal(await card(page, 'Moving clip').locator('button.board-clip-button, .board-main').count(), 0, 'a step that needs another first has no button')
assert.equal(await words(card(page, 'Moving clip').locator(':scope > .board-step-note')), 'Needs the picture first, from step 2.')
const pricesOutside = await page.locator('#image-scroll').evaluate(panel => [...panel.querySelectorAll('.board-step *')].filter(node => node.children.length === 0 && /\$\d/.test(node.textContent) && !node.closest('button, select, [role="listbox"], details, .board-step-hint, .board-picture-caption, .spend-line')).map(node => node.textContent))
assert.deepEqual(pricesOutside, [], 'prices only inside buttons and model pickers, the caption of the picture picked and the week\'s line under Make')
assert.equal(await page.locator('.board-more').evaluateAll(folds => folds.map(fold => getComputedStyle(fold).borderTopStyle).filter(style => style === 'dashed').length), 0, 'no dashed rules inside the cards')
const studioText = await page.locator('#image-panel').innerText()
assert.doesNotMatch(studioText, /\bVO\b/, 'the studio says voice, never VO')
ok('to make: a Not made pill on each step, the next step\'s button filled with its price inside, the others outlined, and the clip saying it needs the picture first')

// The key is out of sight: one quiet line with the balance or "connected", and ⋮ for the rest. A key from
// the environment shows where it is and no Change or Remove.
const atlasLine = page.locator('#atlas-line')
await atlasLine.waitFor()
assert.match(await atlasLine.innerText(), /^Atlas Cloud · (connected|\$\d+\.\d\d left)$/)
assert.equal(await page.locator('#atlas-card').isVisible(), false)
assert.equal(await page.locator('#image-scroll').getByText(/^(Change key|Remove|Remove key)$/).filter({ visible: true }).count(), 0, 'no key buttons in sight')
await page.click('#atlas-more')
assert.deepEqual(await page.locator('#atlas-menu > :visible').allInnerTexts(), ['Key from ATLASCLOUD_API_KEY', 'Weekly limit\nNone'])
await page.keyboard.press('Escape')
ok('the key: one quiet line, Atlas Cloud and what is left, with ⋮; a key from the environment says so and offers no Change or Remove')

// ---- Making the voice-over: the pill, a bar that fills against the usual time, the time left, the
// step Atlas Cloud is at, and Cancel; then Made at once in the same page, the shot's line of the take
// in the card, and the button quiet.
await page.evaluate(() => { window.samePage = true })
const inspector = page.locator('#image-scroll')
mock.state.mode = 'hold'
await mainButton(page, 'Voice').click()
await page.waitForFunction(() => document.querySelector('.board-step-state')?.textContent === 'Making…')
const voiceProgress = card(page, 'Voice').locator('.board-progress')
assert.match(await voiceProgress.locator('.board-progress-line').textContent(), /^Reading 4 lines in one take · about \d+ s left$/)
assert.equal(await voiceProgress.locator('.board-progress-cancel').innerText(), 'Cancel')
await page.waitForFunction(() => /^(Sending|In the queue|Making)$/.test(document.querySelector('.board-progress-stage')?.textContent ?? ''))
await page.waitForFunction(() => document.querySelector('.board-progress-stage').textContent === 'Making', null, { timeout: 8000 })
const barWidth = () => voiceProgress.locator('.board-progress-bar i').evaluate(bar => bar.getBoundingClientRect().width)
const firstWidth = await barWidth()
await page.waitForTimeout(1100)
assert.ok(await barWidth() > firstWidth, 'the bar fills')
assert.equal(await card(page, 'Voice').locator('.board-main').count(), 0, 'the button gives way to the progress row')
const stateRows = []
const watch = setInterval(async () => {
  const now = await pill(page, 'Voice').catch(() => null)
  if (now && stateRows.at(-1) !== now) stateRows.push(now)
}, 25)
let loads = 0
page.on('load', () => { loads += 1 })
mock.state.mode = 'ok'
await page.waitForFunction(() => window.samePage && document.querySelector('.board-step-state')?.textContent === 'Made ✓', null, { timeout: 20000 })
assert.match(await words(card(page, 'Voice').locator('.board-take')), /^▶ 1\.\d s · Leda Play the whole take$/)
const again = card(page, 'Voice').locator('.board-main')
assert.equal(await words(again), `New take of the whole voice-over · ${voicePrice}`)
assert.match(await again.getAttribute('class'), /\bquiet\b/)
assert.ok(await page.evaluate(() => BOARD.shots['A-tour--end'].voice?.src.startsWith('voice/')), 'the board holds the take at once')
await inspector.evaluate(panel => { panel.scrollTop = 140 })
const scrolled = await inspector.evaluate(panel => panel.scrollTop)
assert.ok(scrolled > 0, 'the panel scrolls')
if (shotsDir) await shoot(page, 'make-voice-made-in-place.png')
ok(`making the voice-over: Making… with the bar filling, "Reading 4 lines in one take · about N s left", the step Atlas Cloud is at and Cancel; then Made ✓ in the same page, "1.x s · Leda" with Play the whole take, and a quiet New take of the whole voice-over (${stateRows.join(' → ')})`)

// voice.mjs builds the round file again with the take, quietly: the tab stays, and never waits.
await page.waitForFunction(() => jobs.size === 0, null, { timeout: 30000 })
const built = () => JSON.parse(/^designLabRounds\((.*)\)\s*$/s.exec(readFileSync(join(videoDir, 'rounds.js'), 'utf8'))[1]).built
const builtBefore = built()
for (const started = Date.now(); !readFileSync(join(videoDir, 'round-2.html'), 'utf8').includes('"voice/end-'); ) {
  assert.ok(Date.now() - started < 20000, 'the round file holds the take')
  await page.waitForTimeout(200)
}
await page.waitForTimeout(3500)
clearInterval(watch)
assert.deepEqual([loads, await page.evaluate(() => window.samePage), built()], [0, true, builtBefore], 'a finished job never reloads the tab: rounds.js stays as it was')
assert.ok(!stateRows.slice(stateRows.indexOf('Made ✓')).includes('Not made'), `the card never went back to Not made: ${stateRows.join(' → ')}`)
ok('a finished job: the round file is built again with the take, quietly, and the tab never reloads or waits')

// A round the agent builds: the tab follows it to the same shot, tab and scroll.
const following = page.waitForEvent('load', { timeout: 30000 })
execFileSync(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), '.storyboard/video/round-2'], { cwd: repo, env: quiet, encoding: 'utf8' })
await following
await page.waitForSelector('body[data-ready="true"]')
assert.equal(await page.evaluate(() => window.samePage), undefined, 'the tab followed the agent\'s build')
assert.deepEqual([await current(page), await page.locator('#board-tab-make').getAttribute('aria-selected'), await pill(page, 'Voice')], ['A-tour--end', 'true', 'Made ✓'])
assert.equal(await inspector.evaluate(panel => panel.scrollTop), scrolled, 'the panel keeps its scroll')
ok('a round the agent builds: the tab follows it on the same shot, the Make tab and the same scroll')

// Didn't work: Atlas Cloud's error in one line and Try again; Cancel stops a run and keeps the take.
await page.waitForFunction(() => document.body.dataset.agent === 'listening', null, { timeout: 8000 })
mock.state.mode = 'failed'
await card(page, 'Voice').locator('.board-main').click()
await page.waitForFunction(() => document.querySelector('.board-step-state')?.textContent === 'Didn\'t work', null, { timeout: 20000 })
const failLine = card(page, 'Voice').locator('.board-step-note[data-tone="error"]')
assert.equal((await failLine.innerText()).split('\n').length, 1)
assert.match(await failLine.innerText(), /voice/i)
assert.equal(await words(card(page, 'Voice').locator('.board-main')), `Try again · ${voicePrice}`)
const failText = await failLine.innerText()
if (shotsDir) await shoot(page, 'make-voice-failed.png')
mock.state.mode = 'hold'
await card(page, 'Voice').locator('.board-main').click()
await page.waitForFunction(() => document.querySelector('.board-step-state')?.textContent === 'Making…')
await card(page, 'Voice').locator('.board-progress-cancel').click()
await page.waitForFunction(() => document.querySelector('.board-step-state')?.textContent === 'Made ✓')
await page.waitForFunction(() => document.getElementById('toast').textContent === 'Cancelled the voice-over.')
mock.state.mode = 'ok'
ok(`didn't work: "${failText}" in one line and Try again; Cancel stops the run and the card keeps its take`)

// ---- The picture: Making while the model draws, Didn't work, then Made with the picture in the card,
// a click putting it on the canvas, which makes the clip the next step.
const pictureCard = card(page, 'Picture')
await setJob(page, stubJob('A-tour--end', 'picture'))
assert.equal(await pill(page, 'Picture'), 'Making…')
assert.match(await pictureCard.locator('.board-progress-line').textContent(), /^Drawing the picture with .+ · about \d+ s left$/)
assert.equal(await pictureCard.locator('.board-progress-stage').textContent(), 'Making')
assert.deepEqual(await Promise.all(['Voice', 'Picture', 'Moving clip'].map(title => pill(page, title))), ['Made ✓', 'Making…', 'Not made'])
await page.evaluate(() => { jobOf('A-tour--end', 'picture').started = Date.now() - 600000 })
await page.waitForFunction(() => /^Drawing the picture with .+ · taking longer than usual · 10 min$/.test(document.querySelector('[data-state="making"] .board-progress-line')?.textContent ?? ''))
await page.evaluate(() => {
  jobs.delete(jobKey('A-tour--end', 'picture'))
  jobEnds.set(jobKey('A-tour--end', 'picture'), { text: failureWords('google/nano-banana: failed: The image did not pass review', modelChoice(pickedModel), { thing: 'picture' }) })
  renderInspector()
})
assert.equal(await pill(page, 'Picture'), 'Didn\'t work')
assert.match(await pictureCard.locator('.board-step-note[data-tone="error"]').innerText(), /^.+ couldn't make the picture\.$/)
assert.match(await words(page.locator('#board-picture-button')), /^Try again /)
const pictureData = `data:image/png;base64,${readFileSync(join(videoDir, 'screens/clock.png')).toString('base64')}`
const picture = { file: 'round-2-A-tour--end-1.png', label: 'A-tour--end', src: pictureData, name: 'Nano Banana 2.1', model: 'google/nano-banana-2.1/edit', seconds: 37.3, cost: 0.061344, created: new Date().toISOString() }
await page.evaluate((made) => {
  jobEnds.clear()
  results.unshift(made)
  renderResults()
}, picture)
assert.equal(await pill(page, 'Picture'), 'Chosen ✓')
assert.equal(await pictureCard.locator('.result-thumb').count(), 1)
assert.equal(await pictureCard.locator('.board-picture-caption').innerText(), 'Nano Banana 2.1 · 37 s · $0.061', 'the only picture is the chosen one: the clip starts from it')
assert.equal(await pictureCard.locator('.result-thumb').getAttribute('aria-pressed'), 'true', 'and it is ringed')
assert.equal(await words(page.locator('#board-picture-button')), await page.evaluate(() => 'Make another · ' + (modelChoice(pickedModel).about ? 'about ' : '') + money(modelChoice(pickedModel).prices['A-tour--end'])))
await pictureCard.locator('.result-thumb').click()
assert.equal(await pictureCard.locator('.result-thumb').getAttribute('aria-pressed'), 'true')
assert.equal(await pictureCard.locator('.board-picture-caption').innerText(), 'Nano Banana 2.1 · 37 s · $0.061', 'one caption: the model, the time it took and its cost')
assert.match(await pictureCard.locator('.result-thumb').getAttribute('aria-label'), /^Picture 1, Nano Banana 2\.1, \d\d:\d\d, \$0\.061$/, 'what made it is in what a screen reader gets')
assert.equal(await pill(page, 'Moving clip'), 'Not made')
assert.match(await card(page, 'Moving clip').locator('.board-clip-button').getAttribute('class'), /\bprimary\b/, 'the clip is next once the shot has a picture chosen')
// A second picture: two thumbnails, each with its own download, shown on hover and always on the one picked.
await page.evaluate((made) => {
  results.unshift({ ...made, file: 'round-2-A-tour--end-2.png', seconds: 31, created: new Date().toISOString() })
  renderResults()
}, picture)
const saves = pictureCard.locator('.result-save')
assert.equal(await saves.count(), 2)
assert.deepEqual(await saves.evaluateAll(buttons => buttons.map(button => [button.getAttribute('aria-label'), getComputedStyle(button).opacity])), [['Download picture 2', '0'], ['Download picture 1', '1']])
await pictureCard.locator('.result-thumb').first().hover()
await page.waitForFunction(() => getComputedStyle(document.querySelector('.board-step .result-save')).opacity === '1')
const downloading = page.waitForEvent('download')
await saves.first().click()
assert.equal((await downloading).suggestedFilename(), 'round-2-A-tour--end-2.png')
assert.equal(await pictureCard.locator('#result-download:visible').count(), 0, 'no loose Download link')
assert.doesNotMatch(await pictureCard.innerText(), /so far|Generated \d/, 'no count line and no done line')
// The order: the pictures, the model and How many, the button, the prompt's parts, then the fold.
assert.deepEqual(await order(pictureCard), ['result', 'settings', 'button', 'parts', 'fold'])
assert.deepEqual(await order(card(page, 'Voice')), ['result', 'button', 'prompt'])
assert.deepEqual(await order(card(page, 'Moving clip')), ['settings', 'button', 'fold'])
// The button says what How many and the model make, with the price, at once.
const pictureWords = count => page.evaluate(count => { const model = modelChoice(pickedModel); return (model.about ? 'about ' : '') + money(model.prices['A-tour--end'] * count) }, count)
await pictureCard.locator('#generate-count button[data-count="2"]').click()
assert.equal(await words(page.locator('#board-picture-button')), `Make 2 more · ${await pictureWords(2)}`)
const firstModel = await page.evaluate(() => modelChoice(pickedModel).name)
await pictureCard.locator('#model-trigger').click()
await page.locator('#model-list [role="option"]').filter({ hasNotText: firstModel }).first().click()
assert.notEqual(await page.evaluate(() => modelChoice(pickedModel).name), firstModel)
assert.equal(await words(page.locator('#board-picture-button')), `Make 2 more · ${await pictureWords(2)}`)
if (shotsDir) await pictureCard.screenshot({ path: join(shotsDir, 'picture-card-2-made-1440.png') })
await pictureCard.locator('#generate-count button[data-count="1"]').click()
assert.equal(await words(page.locator('#board-picture-button')), `Make another · ${await pictureWords(1)}`)
// The prompt for another tool, the Copy line and the ratio and size chips are only inside the fold.
const fold = pictureCard.locator('details[data-fold="picture"]')
assert.equal(await fold.evaluate(details => details.open), false, 'what we ask the picture model for stays folded')
assert.ok(await fold.evaluate(details => details.previousElementSibling && !details.nextElementSibling), 'the fold is the card\'s last part')
assert.equal(await page.locator('#image-scroll').evaluate(panel => [...panel.querySelectorAll('#prompt-copy, #prompt-size, .chip, .board-other-tool')].filter(node => !node.closest('details')).length), 0)
await fold.locator('summary').click()
assert.match(await words(fold.locator('.board-other-tool').first()), /^Using another tool\? Copy the prompt G and set \d+:\d+ \d+ x \d+$/)
await fold.locator('summary').click()
await page.waitForFunction(() => !openParts.has('picture'))
ok('the picture: Making… with the model\'s name and the time left, then taking longer than usual; Didn\'t work with one line and Try again; Made ✓ with thumbnails, the chosen one ringed with a caption, a download on each; the card in order (results, the model and How many, the button, the fold); the button\'s words and price follow How many and the model; the Copy line and chips only in the fold')

// ---- A pin on the made picture: its message says it is about the made picture and names its file.
await page.keyboard.press('c')
const stageBox = await page.locator('#stage').boundingBox()
await page.mouse.click(stageBox.x + stageBox.width / 2, stageBox.y + stageBox.height / 2)
await page.fill('#note-text', 'Warmer light on the wall.')
await page.keyboard.press('Enter')
await page.keyboard.press('c')
const pinned = await page.evaluate(() => notes.pins.at(-1))
assert.deepEqual([pinned.label, pinned.result, pinned.prompt], ['A-tour--end', picture.file, undefined])
const pinMessage = await page.evaluate(() => noteLines({ pins: notes.pins, general: '' }).concat(generatedNoteLines({ pins: notes.pins, general: '' })).join('\n'))
assert.ok(pinMessage.includes(`, on the made picture ${picture.file}`), pinMessage)
assert.ok(pinMessage.includes(`Made picture: .storyboard/video/generated/${picture.file}, by ${picture.model}.`), pinMessage)
assert.doesNotMatch(pinMessage, /generated image|blockout/, 'a storyboard speaks of the made picture and the sketch')
ok('a C pin on the made picture on the canvas: its message is about the made picture and names its file')

// ---- Notes on the prompts. The prompt is text to select and copy, never a field.
const promptBox = head => page.locator('.prompt-box', { has: page.locator('.prompt-title', { hasText: new RegExp(`^${head}$`) }) })
const noteForm = page.locator('form.prompt-note')
await fold.locator('summary').click()
await page.waitForFunction(() => openParts.has('picture'))
const pictureText = page.locator('#prompt-text')
assert.deepEqual(await pictureText.evaluate(box => [box.tagName, box.getAttribute('aria-readonly'), box.isContentEditable]), ['DIV', 'true', false])
const promptBefore = await pictureText.textContent()
await pictureText.focus()
// Letters no shortcut takes: X opens Ready to post.
await page.keyboard.type('quo')
assert.equal(await pictureText.textContent(), promptBefore, 'typing does not change the prompt')
ok('the prompt is read-only text: selectable and copyable, not a field; Note is the way to change it')

async function selectWords(target, text) {
  await target.evaluate((box, wanted) => {
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.data.indexOf(wanted)
      if (at < 0) continue
      node.parentElement.scrollIntoView({ block: 'center' })
      const range = document.createRange()
      range.setStart(node, at)
      range.setEnd(node, at + wanted.length)
      getSelection().removeAllRanges()
      getSelection().addRange(range)
      return
    }
    throw new Error(`no "${wanted}" in the prompt`)
  }, text)
}

// The narrator's line: Note opens the note inline, under it, with its placeholder; Esc cancels and
// Enter saves.
const voiceBox = promptBox('Narrator line')
await voiceBox.locator('.prompt-note-button').click()
assert.equal(await noteForm.count(), 1)
assert.ok(await voiceBox.locator('form.prompt-note').isVisible(), 'the note opens inline under its prompt')
assert.equal(await noteForm.locator('textarea').getAttribute('placeholder'), 'What should change in this line?')
assert.equal(await page.evaluate(() => document.activeElement.closest('form')?.className), 'prompt-note')
assert.equal(await page.locator('.note-box:visible, dialog[open]').count(), 0, 'no modal')
await page.keyboard.type('Say it slower.')
await page.keyboard.press('Escape')
assert.equal(await noteForm.count(), 0)
assert.equal(await page.evaluate(() => notes.pins.filter(pin => pin.prompt).length), 0, 'Esc cancels')
await voiceBox.locator('.prompt-note-button').click()
await page.keyboard.type('Say it slower, with a smile.')
await page.keyboard.press('Enter')
assert.equal(await noteForm.count(), 0)
assert.deepEqual(await page.evaluate(() => notes.pins.filter(pin => pin.prompt).map(({ label, prompt, quote, text, device }) => ({ label, prompt, quote, text, device }))), [{ label: 'A-tour--end', prompt: 'vo', quote: undefined, text: 'Say it slower, with a smile.', device: 'image' }])
assert.match(await words(voiceBox.locator('.prompt-note-row')), /Say it slower, with a smile\./)

// The picture prompt: words selected show Add note beside them; it quotes them.
await selectWords(pictureText, 'plain cream wall')
const quoteButton = page.locator('.prompt-quote')
await quoteButton.waitFor({ state: 'visible' })
assert.equal(await quoteButton.innerText(), 'Add note')
const [selectionBox, buttonBox] = [await pictureText.evaluate(() => getSelection().getRangeAt(0).getBoundingClientRect().toJSON()), await quoteButton.boundingBox()]
assert.ok(Math.abs(buttonBox.y - selectionBox.bottom) < 60 || Math.abs(buttonBox.y + buttonBox.height - selectionBox.top) < 60, 'Add note sits next to the selection')
await quoteButton.click()
assert.equal(await promptBox('Picture prompt').locator('.prompt-note-quote').textContent(), 'plain cream wall')
if (shotsDir) await shoot(page, 'prompt-note-open-1440.png')
await page.keyboard.type('Make it a pale green wall.')
await page.keyboard.press('Enter')
assert.equal(await pictureText.locator('mark').first().textContent(), 'plain cream wall', 'the words noted are marked in the prompt')

// The motion prompt: the head's Note quotes the words selected, too.
await card(page, 'Moving clip').locator('details[data-fold="motion"] summary').click()
const motionBox = promptBox('Motion prompt')
await selectWords(motionBox.locator('.prompt-text'), 'soft light drifts')
await motionBox.locator('.prompt-note-button').click()
assert.equal(await motionBox.locator('.prompt-note-quote').textContent(), 'soft light drifts')
await page.keyboard.type('Keep the light still.')
await page.keyboard.press('Enter')
const promptPins = await page.evaluate(() => notes.pins.filter(pin => pin.prompt).map(({ prompt, quote }) => [prompt, quote ?? null]))
assert.deepEqual(promptPins, [['vo', null], ['start', 'plain cream wall'], ['motion', 'soft light drifts']])
ok('Note on each prompt (the narrator line, the picture prompt and the motion prompt) opens the note inline, the narrator line\'s with "What should change in this line?"; Esc cancels, Enter saves; Add note beside words selected, and the head\'s Note, quote them')

// In Notes: "Shot 4 · Picture prompt", the quote, then the note; a click goes back to the prompt.
const row = page.locator('#notes-list .prompt-note-row', { hasText: 'pale green' })
assert.equal(await row.locator('.note-place').innerText(), 'Shot 4 · Picture prompt')
assert.equal(await row.locator('.note-quote').textContent(), 'plain cream wall')
assert.equal(await row.locator('.note-text').innerText(), 'Make it a pale green wall.')
if (shotsDir) await shoot(page, 'prompt-notes-list-1440.png')
await page.click('.board-block[data-shot="A-tour--hook"]')
await page.click('#board-tab-story')
await page.evaluate(() => { openParts.clear() })
await row.click()
assert.deepEqual([await current(page), await page.locator('#board-tab-make').getAttribute('aria-selected')], ['A-tour--end', 'true'])
assert.equal(await page.locator('details[data-fold="picture"]').evaluate(details => details.open), true)
await page.waitForFunction(() => document.getElementById('prompt-text').dataset.flash === 'true')
assert.ok(await pictureText.evaluate(box => { const rect = box.getBoundingClientRect(); return rect.top < innerHeight && rect.bottom > 0 }), 'the prompt is in view')
const unsent = await page.evaluate(() => unsentCount())
assert.equal(unsent, 4, 'the three prompt notes and the pin on the picture count toward Send')
assert.equal(await page.locator('#send-button .label').textContent(), 'Send 4 notes · another round')
ok('in Notes: "Shot 4 · Picture prompt", the quote, then the note; a click opens the shot\'s Make tab and lights the prompt; the notes count toward Send')
await page.context().close()

// ---- Making a clip on shot 3, a real screen: one Make clip, on the model picked for the video and
// priced on it; Making… with the model, then the take in the card, chosen as it lands.
const clipPage = await open()
await showMake(clipPage, 'A-tour--live')
assert.equal(await pill(clipPage, 'Picture'), 'Ready ✓')
assert.equal(await card(clipPage, 'Picture').locator('button').count(), 0, 'a real screen needs no picture made')
const KLING = 'kwaivgi/kling-v3.0-std/image-to-video'
const SEEDANCE = 'bytedance/seedance-2.0/image-to-video'
const price = (id, sound, seconds = 5) => clipPage.evaluate(amount => money(amount), clipRate(findVideoModel(id), sound) * seconds)
const clipButton = () => card(clipPage, 'Moving clip').locator('.board-clip-button')
const clipPick = () => card(clipPage, 'Moving clip').locator('select.make-model')
const until = async (test, what) => {
  for (const end = Date.now() + 15000; !test();) {
    if (Date.now() > end) throw new Error(`timed out: ${what}`)
    await new Promise(done => setTimeout(done, 50))
  }
}
const picksFile = join(videoDir, 'models.json')
const picks = () => existsSync(picksFile) ? JSON.parse(readFileSync(picksFile, 'utf8')) : {}
// Shot 3 has sound cues, for the edit: its clips are priced and made silent, with no sound setting.
assert.equal(await clipPick().inputValue(), KLING, 'Kling 3.0 Std until another is picked')
assert.equal(await clipButton().count(), 1, 'one Make for the clip, no preview and final')
assert.equal(await words(clipButton()), `Make clip · ${await price(KLING, false)}`)
assert.ok((await clipPick().locator('option').allTextContents()).includes(`Seedance 2.0 · ${await price(SEEDANCE, false)}`), 'each model with its price')
assert.equal(await words(card(clipPage, 'Moving clip').locator('.board-step-hint')), 'The shot moving, made from its picture.')
assert.equal(await card(clipPage, 'Moving clip').locator('.board-sound').count(), 0, 'no sound setting for a silent shot')
// Picking Seedance prices the button on it, and keeps the pick with the video: a page opened after
// shows it too.
await clipPick().selectOption(SEEDANCE)
assert.equal(await words(clipButton()), `Make clip · ${await price(SEEDANCE, false)}`)
await until(() => picks().clip === SEEDANCE, 'the pick in models.json')
// The round is built again with it, quietly: the page stays as it is.
const builtPick = () => {
  try { return JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, 'round-2.html'), 'utf8'))[1]).picks.clip }
  catch { return null }
}
await until(() => builtPick() === SEEDANCE, 'the round built with the pick')
const later = await open()
await showMake(later, 'A-tour--live')
assert.equal(await card(later, 'Moving clip').locator('select.make-model').inputValue(), SEEDANCE, 'another page of the video makes with the same model')
await later.context().close()
mock.state.mode = 'hold'
await clipButton().click()
await clipPage.waitForFunction(() => document.querySelector('[data-state="making"] .board-progress-line'))
assert.match(await card(clipPage, 'Moving clip').locator('.board-progress-line').textContent(), /^Making the clip with Seedance 2\.0 · about \d+ (s|min( \d+ s)?) left$/)
await clipPage.evaluate(() => {
  jobOf('A-tour--live', 'clip').started = Date.now() - 1000000
  renderInspector()
})
await clipPage.waitForFunction(() => /taking longer than usual · 16 min/.test(document.querySelector('[data-state="making"] .board-progress-line').textContent))
await clipPage.evaluate(() => { window.samePage = true })
mock.state.mode = 'ok'
await clipPage.waitForFunction(() => window.samePage && [...document.querySelectorAll('.board-step-state')].at(-1).textContent === 'Chosen ✓', null, { timeout: 30000 })
assert.match(await words(card(clipPage, 'Moving clip').locator('.board-poster')), /^Clip 1 · 5 s Seedance 2\.0 · plays in the animatic$/)
assert.equal(await words(clipButton()), `Make another · ${await price(SEEDANCE, false)}`)
const silentRequest = mock.requests.filter(request => request.path === '/api/v1/model/generateVideo').map(request => JSON.parse(request.body)).at(-1)
assert.equal(silentRequest.model, SEEDANCE, 'made on the model picked')
assert.equal(silentRequest[findVideoModel(SEEDANCE).audio], false, 'a shot with sound cues sends sound off')
assert.doesNotMatch(silentRequest.prompt, /Ambient noise/, 'and no cues in the prompt')
const silentRecord = JSON.parse(readFileSync(join(videoDir, 'clips/live-clip-1.json'), 'utf8'))
assert.deepEqual([silentRecord.sound, silentRecord.estimate, ledgerJob(silentRecord.prediction).estimate], [false, 0, Math.round(clipRate(findVideoModel(SEEDANCE), false) * 5 * 10000) / 10000], 'priced silent, in the ledger')
assert.equal(await clipPage.evaluate(() => window.samePage), true)
ok('making a clip: one Make clip on the model picked, Kling 3.0 Std until another is, priced on it, each model with its price; the pick kept with the video for every page; Making… with "Making the clip with <model> · about N left" and its over-time line, then Chosen ✓ and Clip 1 in the card, in the same page; a shot with sound cues is priced and made silent')

// A shot that sets clipSound: "Clip sound: on" above the button, its price and the picker's with sound;
// off, silent; and the clip it makes sends sound on, priced with sound. The new take is chosen as it
// lands, and Use on the older one plays it again, for nothing.
setLive('"clipSound": true')
const followed = clipPage.waitForEvent('load', { timeout: 30000 })
execFileSync(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), '.storyboard/video/round-2'], { cwd: repo, env: quiet, encoding: 'utf8' })
await followed
await clipPage.waitForSelector('body[data-ready="true"]')
await clipPage.waitForFunction(() => document.body.dataset.agent === 'listening', null, { timeout: 8000 })
await clipPick().selectOption(KLING)
await until(() => picks().clip === KLING && builtPick() === KLING, 'Kling picked again')
const sound = card(clipPage, 'Moving clip').locator('.board-sound')
assert.deepEqual([await sound.innerText(), await sound.getAttribute('aria-pressed')], ['Clip sound: on', 'true'])
assert.ok(await sound.evaluate(button => button.closest('.board-settings').nextElementSibling.matches('.board-actions')), 'the setting sits right above the button')
// The prompt now has the shot's sound cues, so Clip 1, of the prompt before, plays no more.
const soundPrices = async on => [await words(clipButton()), (await clipPick().locator('option:checked').textContent())].join(' | ') === [`Make clip · ${await price(KLING, on)}`, `Kling 3.0 Std · ${await price(KLING, on)}`].join(' | ')
assert.ok(await soundPrices(true), 'with sound, the button and the picker')
await sound.click()
assert.deepEqual([await sound.innerText(), await sound.getAttribute('aria-pressed')], ['Clip sound: off', 'false'])
assert.ok(await soundPrices(false), 'silent, the button and the picker')
await sound.click()
await clipPage.waitForFunction(() => document.body.dataset.agent === 'listening' && !jobs.size)
await clipButton().click()
await clipPage.waitForFunction(() => jobs.size === 0 && BOARD.shots['A-tour--live'].clipChosen === 'live-clip-2.mp4' && [...document.querySelectorAll('.board-step-state')].at(-1).textContent === 'Chosen ✓', null, { timeout: 30000 })
const soundRequest = mock.requests.filter(request => request.path === '/api/v1/model/generateVideo').map(request => JSON.parse(request.body)).at(-1)
assert.equal(soundRequest.model, KLING)
assert.equal(soundRequest[findVideoModel(KLING).audio], true, 'a shot with clipSound sends sound on')
assert.match(soundRequest.prompt, /Ambient noise: a quiet office, a keyboard\.$/, 'with its cues')
const soundRecord = JSON.parse(readFileSync(join(videoDir, 'clips/live-clip-2.json'), 'utf8'))
assert.deepEqual([soundRecord.sound, soundRecord.estimate, ledgerJob(soundRecord.prediction).estimate], [true, 0, Math.round(clipRate(findVideoModel(KLING), true) * 5 * 10000) / 10000], 'priced with sound, in the ledger')
assert.match(await words(card(clipPage, 'Moving clip').locator('.board-poster')), /^Clip 2 · 5 s Kling 3\.0 Std · plays in the animatic$/)
assert.match(await words(card(clipPage, 'Moving clip').locator('.board-clip-row', { hasText: 'Clip 1' })), /^▶ Clip 1 Seedance 2\.0 · 5 s older prompt$/, 'a take of the prompt before stays listed with its model, and plays no more')
// Make another, then Use on the take before it plays that one again, for nothing.
assert.equal(await words(clipButton()), `Make another · ${await price(KLING, true)}`)
await clipButton().click()
await clipPage.waitForFunction(() => jobs.size === 0 && BOARD.shots['A-tour--live'].clipChosen === 'live-clip-3.mp4', null, { timeout: 30000 })
const older = card(clipPage, 'Moving clip').locator('.board-clip-row', { hasText: 'Clip 2' })
assert.match(await words(older), /^▶ Clip 2 Kling 3\.0 Std · 5 s Use$/, 'the take before, with its model, and Use')
const sentBeforeUse = mock.requests.length
await older.locator('.board-clip-use').click()
assert.match(await words(card(clipPage, 'Moving clip').locator('.board-poster')), /^Clip 2 · 5 s Kling 3\.0 Std/, 'Use plays it at once')
await until(() => JSON.parse(readFileSync(join(videoDir, 'clips/use.json'), 'utf8')).live === 'live-clip-2.mp4', 'the take kept in use.json')
await clipPage.waitForFunction(() => jobs.size === 0)
assert.equal(mock.requests.length, sentBeforeUse, 'Use sends nothing to Atlas')
ok(`clipSound: "Clip sound: on" right above the button; the toggle moves the button's and the picker's price (${await price(KLING, true)} → ${await price(KLING, false)} on Kling); the clip sends sound on with its cues, priced with sound; the new take chosen as it lands, and Use on the older one, with its model, plays it again for nothing`)
await clipPage.context().close()

// ---- Jobs side by side: a picture on shot 1, the voice-over from shot 2, and pictures on shots 4 and
// 2 run at once, each with its own progress and Cancel; the voice-over is one job, which every line's
// card shows; a 5th waits in line and starts by itself; each lands in its card as it comes back, and
// the tab never reloads or moves.
const busy = await open()
await busy.evaluate(() => { window.samePage = true })
let busyLoads = 0
busy.on('load', () => { busyLoads += 1 })
const jobStates = () => busy.evaluate(() => [...jobs.values()].map(job => `${job.kind === 'voice' ? 'the voice-over' : BOARD.shots[job.label].n + ' ' + job.kind} ${job.state}`))
const before = await busy.evaluate(() => Object.values(BOARD.shots).map(shot => shot.voice?.src))
mock.state.mode = 'hold'
await showMake(busy, 'A-tour--hook')
await busy.click('#board-picture-button')
await showMake(busy, 'A-tour--tap-in')
await card(busy, 'Voice').locator('.board-main').click()
await showMake(busy, 'A-tour--end')
await busy.click('#board-picture-button')
assert.deepEqual(await jobStates(), ['1 picture running', 'the voice-over running', '4 picture running'])
await busy.waitForFunction(() => [...jobs.values()].every(job => /processing/.test(job.text)), null, { timeout: 20000 })
assert.equal(await pill(busy, 'Picture'), 'Making…')
assert.equal(await pill(busy, 'Voice'), 'Making…', 'the voice-over is being made for every line')
assert.equal(await card(busy, 'Picture').locator('.board-progress-cancel').count(), 1, 'each with its own Cancel')
await showMake(busy, 'A-tour--hook')
assert.equal(await pill(busy, 'Picture'), 'Making…')
assert.equal(await card(busy, 'Voice').locator('.board-main').count(), 0, 'no second take while one is made')
await showMake(busy, 'A-tour--tap-in')
await busy.click('#board-picture-button')
await showMake(busy, 'A-tour--live')
await card(busy, 'Moving clip').locator('.board-clip-button').click()
assert.deepEqual(await jobStates(), ['1 picture running', 'the voice-over running', '4 picture running', '2 picture running', '3 clip waiting'])
assert.equal(await pill(busy, 'Moving clip'), 'Waiting in line')
assert.equal(await card(busy, 'Moving clip').locator('.board-progress-line').textContent(), 'Waiting in line · it starts when one of the 4 being made ends')
if (shotsDir) await shoot(busy, 'make-jobs-side-by-side.png')
const seenStates = new Set()
const watchJobs = setInterval(async () => { for (const line of await jobStates().catch(() => [])) seenStates.add(line) }, 50)
mock.state.mode = 'ok'
await busy.waitForFunction(() => jobs.size === 0, null, { timeout: 90000 })
clearInterval(watchJobs)
assert.ok(seenStates.has('3 clip running'), `the 5th started by itself: ${[...seenStates].join(', ')}`)
const landed = await busy.evaluate(() => ({ hookPicture: labelResults('A-tour--hook').length, endPicture: labelResults('A-tour--end').length, voices: Object.values(BOARD.shots).map(shot => shot.voice?.src) }))
assert.deepEqual([landed.hookPicture, landed.endPicture], [1, 1], 'each picture landed in place')
assert.ok(landed.voices.every((src, index) => src && src !== before[index] && src.split('-take')[1] === landed.voices[0].split('-take')[1]), `every line plays its cut of the new take: ${landed.voices.join(', ')}`)
assert.deepEqual(await Promise.all(['Voice', 'Moving clip'].map(title => pill(busy, title))), ['Made ✓', 'Chosen ✓'])
await busy.waitForTimeout(3000)
assert.deepEqual([busyLoads, await busy.evaluate(() => window.samePage)], [0, true], 'no finished job reloads the tab or moves the round')
ok('jobs side by side: a picture on shot 1, the voice-over, and pictures on shots 4 and 2 at once, each with its progress and Cancel, the voice-over on every line\'s card; a 5th waits in line and starts by itself; each lands in its card, every line its cut of the new take, and the tab never reloads')
await busy.context().close()

// ---- Keys: a saved key's line with its balance, ⋮ with Change key and Remove key; the card when no key
// is saved or Atlas Cloud refuses it. Both themes, at 1440 x 900, with the voice made, the picture
// making and the clip to make.
async function makingState(target) {
  await showMake(target, 'A-tour--end')
  await target.evaluate(() => {
    setAtlasKey({ key: 'saved', ending: '5b2e', balance: { amount: 22.7, currency: 'USD' } })
  })
  await setJob(target, stubJob('A-tour--end', 'picture', { started: Date.now() - 9000 }))
}
// WCAG contrast of each pill's words on its own background.
const pillContrast = target => target.locator('.board-step-state').evaluateAll((pills) => {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const rgb = (color) => {
    canvas.clearRect(0, 0, 1, 1)
    canvas.fillStyle = color
    canvas.fillRect(0, 0, 1, 1)
    return [...canvas.getImageData(0, 0, 1, 1).data.slice(0, 3)]
  }
  const light = channels => channels.map(value => value / 255).map(value => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
  return pills.map((pill) => {
    const [a, b] = [light(rgb(getComputedStyle(pill).color)), light(rgb(getComputedStyle(pill).backgroundColor))]
    return [pill.textContent, Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 10) / 10]
  })
})
for (const scheme of ['light', 'dark']) {
  const themed = await open({ colorScheme: scheme })
  assert.equal(await themed.evaluate(() => document.documentElement.dataset.theme), scheme)
  await makingState(themed)
  assert.deepEqual(await Promise.all(['Voice', 'Picture', 'Moving clip'].map(title => pill(themed, title))), ['Made ✓', 'Making…', 'Not made'])
  for (const [text, ratio] of await pillContrast(themed)) assert.ok(ratio >= 4.5, `${scheme}: the ${text} pill reads at ${ratio}:1`)
  assert.equal(await themed.locator('#atlas-line').innerText(), 'Atlas Cloud · $22.70 left')
  assert.equal(await themed.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await shoot(themed, `make-1440-${scheme}.png`)
  await themed.click('#atlas-more')
  assert.deepEqual(await themed.locator('#atlas-menu > :visible').allInnerTexts(), ['Weekly limit\nNone', 'Change key', 'Remove key'], 'the menu holds the weekly limit, Change key and Remove key, and no balance: the line has it')
  await shoot(themed, `atlas-menu-${scheme}.png`)
  await themed.keyboard.press('Escape')
  await themed.evaluate(() => setAtlasKey({ key: 'none' }))
  assert.deepEqual([await themed.locator('#atlas-card').isVisible(), await themed.locator('#atlas-line').isVisible()], [true, false], 'no key: the card')
  await themed.evaluate(() => setAtlasKey({ key: 'refused', ending: '5b2e' }))
  assert.deepEqual([await themed.locator('#atlas-card').isVisible(), await themed.locator('#atlas-message').innerText()], [true, 'Atlas Cloud didn\'t accept the saved key …5b2e. Paste a new one.'], 'a refused key: the card')
  await themed.context().close()
}
ok('both themes: the pills read at 4.5:1 or more; a saved key is one line, "Atlas Cloud · $22.70 left", with ⋮ holding Change key and Remove key; no key or a refused one shows the card')

// ---- A phone at 390 x 844: the Make tab in its sheet, 44 px targets, no sideways scroll, and Note on a
// prompt opening the note inline with what is selected quoted, and Add note beside the selection.
for (const scheme of ['light', 'dark']) {
  const phone = await open({ colorScheme: scheme, options: PHONE })
  await phone.evaluate(() => {
    showShot('A-tour--end')
    setSheet('image')
  })
  await phone.evaluate(() => setTab('make'))
  await phone.evaluate(() => setAtlasKey({ key: 'saved', ending: '5b2e', balance: { amount: 22.7, currency: 'USD' } }))
  await setJob(phone, stubJob('A-tour--end', 'picture', { started: Date.now() - 9000 }))
  await phone.evaluate(() => setSheet('image'))
  await phone.waitForTimeout(300)
  assert.deepEqual(await Promise.all(['Voice', 'Picture', 'Moving clip'].map(title => pill(phone, title))), ['Made ✓', 'Making…', 'Not made'])
  const sideways = await phone.evaluate(() => [document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('#image-panel, #image-scroll, .board-step')].map(node => node.scrollWidth - node.clientWidth)])
  assert.ok(sideways.every(over => over <= 0), `no sideways scroll: ${sideways}`)
  const small = await phone.locator('#image-scroll').evaluate(panel => [...panel.querySelectorAll('button, summary, select')].filter(node => node.checkVisibility()).map(node => [node.textContent.trim().slice(0, 24) || node.getAttribute('aria-label'), Math.round(node.getBoundingClientRect().width), Math.round(node.getBoundingClientRect().height)]).filter(([, width, height]) => Math.min(width, height) < 44))
  assert.deepEqual(small, [], 'every target in the Make tab is 44 px or more')
  await shoot(phone, `make-390-${scheme}.png`)
  if (scheme === 'light') {
    await phone.locator('.board-step:last-child details[data-fold="motion"] summary').tap()
    const motion = phone.locator('.prompt-box', { has: phone.locator('.prompt-title', { hasText: /^Motion prompt$/ }) })
    await selectWords(motion.locator('.prompt-text'), 'soft light drifts')
    await phone.waitForTimeout(200)
    assert.equal(await phone.locator('.prompt-quote').isVisible(), true, 'Add note beside the words selected on a phone too')
    await motion.locator('.prompt-note-button').tap()
    assert.equal(await motion.locator('.prompt-note-quote').textContent(), 'soft light drifts', 'the head\'s Note quotes the selection')
    assert.equal(await motion.locator('form.prompt-note textarea').evaluate(field => getComputedStyle(field).fontSize), '16px')
    const noteTargets = await motion.locator('form.prompt-note').evaluate(form => [...form.querySelectorAll('button')].filter(node => node.checkVisibility()).map(node => Math.round(Math.min(node.getBoundingClientRect().width, node.getBoundingClientRect().height))))
    assert.ok(noteTargets.every(size => size >= 44), `the note's buttons are 44 px: ${noteTargets}`)
    await motion.locator('form.prompt-note').scrollIntoViewIfNeeded()
    await shoot(phone, 'prompt-note-390.png')
  }
  await phone.context().close()
}
ok('a phone at 390 x 844, light and dark: the Make tab with its three states, 44 px targets, no sideways scroll; Note on a prompt quotes the selection, and Add note shows beside it')

// ---- The message: a prompt note's line, through the inbox, as Send sends it.
const sender = await open()
await sender.evaluate(() => {
  notes.pins.push({ label: 'A-tour--hook', device: 'image', ...WHOLE_SCREEN, prompt: 'start', quote: 'Ana standing', text: 'make it two warm pendant lights.', sent: false })
  saveNotes()
  renderNotes()
})
await sender.keyboard.press('ControlOrMeta+Enter')
assert.equal(await inboxExit, 0, inboxOut)
assert.ok(inboxOut.includes('## Prompt notes'), inboxOut)
assert.match(inboxOut, /^- Pin \d+, Shot 1 \(Hook\) · picture prompt, on “Ana standing”: make it two warm pendant lights\.$/m)
assert.match(inboxOut, /^ {2}Field: "start" of shot hook in \.storyboard\/video\/round-2\/A-tour\.board\.json\.$/m)
assert.match(inboxOut, /^Apply a prompt note to that field of the shot in the next round, not to its frame or scene/m)
ok('the message: "- Pin N, Shot 1 (Hook) · picture prompt, on “Ana standing”: make it two warm pendant lights.", the field it changes and how to apply it, through inbox.mjs')
await sender.context().close()

// ---- Over HTTP, as the phone link serves it: the same jobs route as serve.mjs, the voice made on the
// Mac and landing in its card in place, with no reload; ⋮ has no Change key or Remove key.
Object.assign(process.env, { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.json': 'application/json', '.svg': 'image/svg+xml' }
const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://studio').pathname).replace(/^\/lab\//, '')
  const reply = (status, text, type = 'text/plain') => {
    response.writeHead(status, { 'Content-Type': `${type}; charset=utf-8` })
    response.end(text)
  }
  reply.response = response
  reply.headers = {}
  const [first, second] = path.split('/')
  if (request.method === 'POST' && first === 'api' && JOBS.includes(second)) return runJob(second, request, reply, { screenDir: videoDir, cwd: repo })
  if (first === 'api' && second === 'atlas') return path === 'api/atlas/status' ? atlasRoute(request, 'status', reply) : reply(403, JSON.stringify({ error: 'Save the key on your Mac.' }), 'application/json')
  if (path === 'inbox.js') return reply(200, 'designLabInbox({"served":true,"listening":false,"agent":null,"queued":0})\n', 'text/javascript')
  const file = resolve(videoDir, path)
  if (!file.startsWith(videoDir + '/') || !existsSync(file) || !statSync(file).isFile()) return reply(404, 'not found')
  response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' })
  response.end(readFileSync(file))
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
const servedContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await servedContext.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
const served = await servedContext.newPage()
served.on('pageerror', error => errors.push(error.message))
await served.goto(`http://127.0.0.1:${server.address().port}/lab/round-2.html#b=board`)
await served.waitForSelector('body[data-ready="true"]')
await served.evaluate(() => { window.samePage = true })
let servedLoads = 0
served.on('load', () => { servedLoads += 1 })
await showMake(served, 'A-tour--live')
await served.waitForFunction(() => atlasKey?.key === 'env')
const takeBefore = await served.evaluate(() => BOARD.shots['A-tour--live'].voice?.file ?? null)
await mainButton(served, 'Voice').click()
assert.match(await pill(served, 'Voice'), /^(Starting|Making)…$/)
await served.waitForFunction(() => jobs.size === 0, null, { timeout: 30000 })
const takeAfter = await served.evaluate(() => BOARD.shots['A-tour--live'].voice?.file ?? null)
assert.ok(takeAfter && takeAfter !== takeBefore, `a new take: ${takeBefore} → ${takeAfter}`)
assert.equal(await pill(served, 'Voice'), 'Made ✓')
assert.ok(existsSync(join(videoDir, 'voice', takeAfter)), 'the take is on the Mac')
await served.waitForTimeout(2500)
assert.deepEqual([servedLoads, await served.evaluate(() => window.samePage)], [0, true], 'the served tab never reloads')
await served.evaluate(() => setAtlasKey({ key: 'saved', ending: '5b2e', balance: { amount: 22.7, currency: 'USD' } }))
assert.match(await served.locator('#atlas-line').innerText(), /^Atlas Cloud · \$22\.70 left$/)
assert.equal(await served.locator('#atlas-more').isVisible(), false, 'served, a saved key has no ⋮: Change key and Remove key are for the Mac')
assert.equal(await served.locator('#atlas-menu-change, #atlas-menu-remove').filter({ visible: true }).count(), 0)
ok('over HTTP, as the phone link serves it: a new take of the voice-over runs on the Mac through the same jobs route and the take lands in its card, with no reload; a saved key\'s line has no Change key or Remove key')
await served.context().close()
await new Promise(done => server.close(done))

// ---- A blockout round: Note on the Image panel's prompt, the same component.
const imageDir = join(repo, '.blockout/post')
cpSync(join(here, '../blockout/round-1'), join(imageDir, 'round-1'), { recursive: true })
writeFileSync(join(imageDir, 'brief.md'), '# Clock-in post\n\nOutput: 1080x1350, 1080x1920\n\nMedium: SVG\n\nStyle: A flat vector illustration for a feed post: a cashier clocks in with one tap at a cafe counter.\n')
execFileSync(process.execPath, [join(skills, 'blockout/scripts/round.mjs'), '.blockout/post/round-1'], { cwd: repo, env: quiet, encoding: 'utf8' })
const blockout = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
blockout.on('pageerror', error => errors.push(error.message))
await blockout.goto(pathToFileURL(join(imageDir, 'round-1.html')).href)
await blockout.waitForSelector('body[data-ready="true"]')
const blockoutText = blockout.locator('#prompt-text')
assert.equal(await blockoutText.evaluate(box => box.tagName), 'DIV')
await selectWords(blockoutText, 'cashier clocks in')
await blockout.locator('.prompt-quote').waitFor({ state: 'visible' })
await blockout.locator('.prompt-quote').click()
assert.equal(await blockout.locator('#prompt-notes .prompt-note-quote').textContent(), 'cashier clocks in')
await blockout.keyboard.type('A barista instead.')
await blockout.keyboard.press('Enter')
const blockoutPin = await blockout.evaluate(() => notes.pins.at(-1))
assert.deepEqual([blockoutPin.prompt, blockoutPin.quote, blockoutPin.label], ['start', 'cashier clocks in', await blockout.evaluate(() => currentLabel())])
const blockoutLines = await blockout.evaluate(() => promptNoteLines({ pins: notes.pins }).join('\n'))
assert.match(blockoutLines, /^- Pin 1, .+ · prompt, on “cashier clocks in”: A barista instead\.$/m)
assert.match(blockoutLines, /Style paragraph in brief\.md/)
await blockout.locator('#prompt-note').click()
assert.equal(await blockout.locator('#prompt-notes form.prompt-note').count(), 1, 'the Prompt head\'s Note opens the note under it')
await blockout.keyboard.press('Escape')
ok('a blockout round: Add note and the Prompt head\'s Note open the note under the Image panel\'s prompt; its line names the Style paragraph')
await blockout.context().close()

await browser.close()
await mock.close()
await studio.stop()
assert.deepEqual(errors, [], 'no page errors')
console.log('make checks passed')
