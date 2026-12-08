// Make runs in the studio server, serve.mjs, never in an agent's helper, against a mock of Atlas Cloud
// that counts what it is asked to make, so nothing is spent. A round opened from its file, with no
// helper running: the cell says Starting… at once, and the picture lands in place. With a helper
// running, the job still runs once, in the studio, and a page built before this change, which sends
// its job to the helper, has it passed on and run once. A studio restarted mid-job: the cell says it
// stopped, with Try again, and nothing runs again by itself. Each way a press can fail, in plain words
// with Try again: the studio down, a studio that never answers, no Atlas key, no Atlas credit, and no
// studio set up. Make while annotating, also with a note box open: the job runs and no note is made.
// On a phone, from the studio's Tailscale link: the same, with "your Mac". storyboard.test.mjs runs it.
// Run: node test/storyboard/studio-make.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { labId, readToken, writeStudioScript } from '../../skills/design-loop/scripts/labs.mjs'
import { TAILSCALE_NAME } from '../design-loop/serve-mocks/studio-server.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
// The real path, as the scripts register the lab by it.
const repo = realpathSync(mkdtempSync(join(tmpdir(), 'storyboard-studio-make-')))
const videoDir = join(repo, '.storyboard/video')
cpSync(join(here, 'video'), videoDir, { recursive: true })
const quiet = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
for (const round of ['concepts', 'round-1', 'round-2']) execFileSync(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), `.storyboard/video/${round}`], { cwd: repo, env: quiet, encoding: 'utf8' })
execFileSync(process.execPath, [join(skills, 'storyboard/scripts/verify.mjs'), '.storyboard/video/round-2.html'], { cwd: repo, env: quiet, encoding: 'utf8' })
const picture = readFileSync(join(videoDir, 'round-2-shots/A-tour--live.clean.png'))
const mock = await startMediaMock({ video: picture, audio: picture, image: picture, lastFrame: picture })
const made = () => mock.predictions.size
const atlas = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
let studio = await startStudio(atlas)
const generated = () => readdirSync(join(videoDir, 'generated')).filter(name => name.endsWith('.png')).length

const browser = await launchChromium({ args: [`--host-resolver-rules=MAP ${TAILSCALE_NAME} [::1]`] })
const errors = []
async function open(url, options = { viewport: { width: 1440, height: 900 } }) {
  const context = await browser.newContext({ ...options, permissions: ['clipboard-read', 'clipboard-write'] })
  // Playwright sets navigator.webdriver, which stops the studio from reading inbox.js. Hide it.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  await page.waitForFunction(() => studioKnown() && atlasKey?.key === 'env', null, { timeout: 15000 })
  return page
}
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
const pictureCard = page => page.locator('.board-step', { has: page.locator('h3', { hasText: /^Picture$/ }) })
const pill = page => pictureCard(page).locator('.board-step-state').textContent()
const line = page => pictureCard(page).locator('.board-step-note[data-tone="error"]').textContent()
const button = page => page.locator('#board-picture-button .label').textContent()
const settled = page => page.waitForFunction(() => jobs.size === 0, null, { timeout: 30000 })
// The press and the pill in the same moment, before the studio can answer.
const press = page => page.evaluate(() => {
  document.getElementById('board-picture-button').click()
  return document.querySelector('.board-step:nth-child(2) .board-step-state').textContent
})

const page = await open(`${pathToFileURL(join(videoDir, 'round-2.html')).href}#b=board`)
await page.evaluate(() => { window.samePage = true })
assert.equal(readFileSync(join(videoDir, 'inbox.js'), 'utf8').trim(), 'designLabInbox(null)', 'no helper runs')
await page.click('.board-block[data-shot="A-tour--end"]')
await page.click('#board-tab-make')

// ---- No helper: Starting… at once, then the picture in place, made once, in the same page.
assert.equal(await press(page), 'Starting…')
await settled(page)
assert.equal(await pill(page), 'Chosen ✓')
assert.deepEqual([made(), generated(), await page.evaluate(() => labelResults('A-tour--end').length)], [1, 1, 1], 'one picture made, kept and shown')
assert.match(studio.output(), /Generated \.storyboard\/video\/generated\/round-2-A-tour--end-1\.png/, 'the studio server made it')
assert.equal(await page.evaluate(() => window.samePage), true, 'no reload')
ok('no helper: Make the picture says Starting… at once, the studio server makes it, and it lands in its card')

// ---- A helper running: the page still sends the job to the studio, which runs it once; a page built
// before, which sends it to the helper, has it passed on to the studio and run once.
const helper = spawn(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), '.storyboard/video'], { cwd: repo, env: { ...process.env, ...atlas } })
let helperOut = ''
helper.stdout.on('data', (chunk) => { helperOut += chunk })
helper.stderr.on('data', (chunk) => { helperOut += chunk })
await page.waitForFunction(() => document.body.dataset.agent === 'waiting', null, { timeout: 15000 })
assert.match(await press(page), /^(Starting|Making)…$/)
await settled(page)
assert.deepEqual([made(), generated()], [2, 2], 'made once')
const waiting = JSON.parse(/designLabInbox\((.*)\)/.exec(readFileSync(join(videoDir, 'inbox.js'), 'utf8'))[1])
const oldPage = await fetch(`http://127.0.0.1:${waiting.port}/generate?token=${waiting.token}`, { method: 'POST', body: JSON.stringify({ round: 2, label: 'A-tour--end', model: 'google/nano-banana-2.1/edit', count: 1 }) })
const oldLines = (await oldPage.text()).trim().split('\n').map(text => JSON.parse(text))
assert.equal(oldLines.filter(event => event.type === 'result').length, 1, JSON.stringify(oldLines))
assert.deepEqual([made(), generated()], [3, 3], 'the old page\'s job made once')
assert.doesNotMatch(helperOut, /Generated/, 'the helper made nothing itself')
assert.equal(studio.output().match(/Generated /g).length, 3, 'the studio made all three')
helper.kill('SIGTERM')
await page.waitForFunction(() => document.body.dataset.agent !== 'waiting', null, { timeout: 15000 })
ok('a helper running: the page\'s job runs once, in the studio; a page built before sends it to the helper, which passes it to the studio, and it runs once; the helper makes nothing')

// ---- A restart mid-job: stopped, with Try again; nothing runs again by itself, so nothing is paid twice.
mock.state.mode = 'hold'
await press(page)
await page.waitForFunction(() => document.querySelector('.board-step:nth-child(2) .board-step-state')?.textContent === 'Making…')
while (made() < 4) await new Promise(done => setTimeout(done, 50))
await studio.restart()
await settled(page)
assert.deepEqual([await pill(page), await line(page), await button(page)], ['Didn\'t work', 'Stopped: the studio on this Mac restarted before this finished.', 'Try again'])
mock.state.mode = 'ok'
await new Promise(done => setTimeout(done, 1500))
assert.deepEqual([made(), generated()], [4, 3], 'the stopped job was sent once and is not sent again')
assert.match(studio.output(), /stopped on SIGTERM, with 1 job running/)
await shoot(page, 'studio-make-stopped.png')
assert.equal(await press(page), 'Starting…')
await settled(page)
assert.deepEqual([await pill(page), made(), generated()], ['Chosen ✓', 5, 4], 'Try again makes it once')
ok('a restart mid-job: the card says it stopped, with Try again; the studio sends nothing again by itself; Try again makes it')

// ---- Each failure, in plain words, with Try again.
async function fails(words, name) {
  await settled(page)
  assert.deepEqual([await pill(page), await line(page), await button(page)], ['Didn\'t work', words, 'Try again'], name)
  await shoot(page, `studio-make-${name}.png`)
}
// The studio down: at once.
await studio.stop()
let started = Date.now()
assert.equal(await press(page), 'Starting…')
await fails('Couldn\'t reach the studio on this Mac. Ask your agent to start it: serve.mjs start.', 'unreachable')
assert.ok(Date.now() - started < 3000, `said at once: ${Date.now() - started} ms`)
// A studio that takes the call and never answers: Starting… for a few seconds, then why.
const silent = createServer(() => {})
await new Promise(done => silent.listen(0, '127.0.0.1', done))
await page.evaluate((port) => { studioServer = { ...studioServer, port } }, silent.address().port)
started = Date.now()
await press(page)
await page.waitForTimeout(1000)
assert.equal(await pill(page), 'Starting…')
assert.match(await pictureCard(page).locator('.board-progress-line').textContent(), /^Starting… · asking the studio on this Mac$/)
await shoot(page, 'studio-make-starting.png')
await fails('Couldn\'t reach the studio on this Mac. Ask your agent to start it: serve.mjs start.', 'no-answer')
assert.ok(Date.now() - started >= 5500 && Date.now() - started < 9000, `after a few seconds: ${Date.now() - started} ms`)
silent.close()
// No Atlas key on this Mac.
studio = await startStudio({ ...atlas, PRONTEND_ATLAS_FAKE_KEY: '' })
await page.evaluate(() => { studioAsked = 0; poll() })
await page.waitForFunction(port => studioServer?.port === port, studio.port)
await press(page)
await fails('The Atlas key isn\'t set. Connect Atlas Cloud, then try again.', 'no-key')
// No credit left on Atlas Cloud.
studio = await startStudio(atlas)
await page.evaluate(() => { studioAsked = 0; poll() })
await page.waitForFunction(port => studioServer?.port === port, studio.port)
await page.evaluate(() => setAtlasKey({ key: 'env', ending: '5b2e', balance: null }))
mock.state.mode = 'broke'
const before = made()
await press(page)
await fails('Out of Atlas credit. Top up on Atlas Cloud, then try again.', 'no-credit')
assert.equal(made(), before, 'nothing made')
mock.state.mode = 'ok'
// No studio set up on this Mac: the card says so, and the message for the agent is copied.
writeFileSync(join(videoDir, 'studio.js'), 'designLabStudio(null)\n')
await page.evaluate(() => { studioAsked = 0; poll() })
await page.waitForFunction(() => !studioKnown())
await press(page)
await fails('The studio isn\'t set up on this Mac, so the message for your agent is copied. Ask it to start the studio: serve.mjs start.', 'not-set-up')
assert.match(await page.evaluate(() => navigator.clipboard.readText()), /Next: use the blockout skill\. Run generate\.mjs \.storyboard\/video --round round-2 --variant A-tour --screen end /)
writeStudioScript(videoDir)
await page.evaluate(() => { studioAsked = 0; poll() })
await page.waitForFunction(port => studioServer?.port === port, studio.port)
ok('each failure says why with Try again: the studio down at once; a studio that never answers after 6 s; no Atlas key; no Atlas credit; no studio set up, with the message copied')

// ---- Annotating: Make in the shot panel works, and the click makes no note; also with a note box open.
await page.keyboard.press('c')
assert.equal(await page.evaluate(() => annotating), true)
let count = made()
await page.click('#board-picture-button')
await settled(page)
assert.deepEqual([made(), await pill(page), await page.evaluate(() => notes.pins.length), await page.evaluate(() => Boolean(editor))], [count + 1, 'Chosen ✓', 0, false], `made, and no note: ${await line(page).catch(() => '')}`)
const screen = await page.locator('#screen').boundingBox()
await page.mouse.click(screen.x + screen.width / 2, screen.y + screen.height / 2)
await page.locator('#note-text').waitFor()
count = made()
await page.click('#board-picture-button')
await settled(page)
assert.deepEqual([made(), await pill(page), await page.evaluate(() => notes.pins.length)], [count + 1, 'Chosen ✓', 0], 'made with a note box open, and the click made no note')
await page.keyboard.press('Escape')
await page.keyboard.press('Escape')
ok('annotating: Make another in the shot panel makes the picture and no note, also with a note box open')
await page.context().close()

// ---- On a phone, from the studio's Tailscale link: Starting…, made in place; the studio down says "your Mac".
const phone = await open(`http://${TAILSCALE_NAME}:${studio.port}/${readToken()}/${labId(videoDir)}/round-2.html#b=make`, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
const cell = phone.locator('.make-row[data-shot="A-tour--end"] .make-cell[data-kind="picture"]')
const phonePill = () => cell.locator('.make-pill').textContent()
await cell.scrollIntoViewIfNeeded()
count = made()
await cell.locator('button').filter({ hasText: /^Make another/ }).tap()
assert.match(await phonePill(), /^(Starting|Making)…$/)
await settled(phone)
assert.deepEqual([await phonePill(), made()], ['Chosen ✓', count + 1])
await studio.stop()
await cell.locator('button').filter({ hasText: /^Make another/ }).tap()
await settled(phone)
assert.deepEqual([await phonePill(), await cell.locator('.make-line[data-tone="error"]').textContent(), (await cell.locator('button').filter({ hasText: /^Try again/ }).count()) > 0], ['Didn\'t work', 'Couldn\'t reach the studio on your Mac. Check that your Mac is on and awake.', true])
await cell.scrollIntoViewIfNeeded()
await shoot(phone, 'studio-make-phone-unreachable.png')
ok('a phone: Make another says Starting… and the picture lands; with the studio down it says "Couldn\'t reach the studio on your Mac", with Try again')
await phone.context().close()

await browser.close()
await mock.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('studio make checks passed')
