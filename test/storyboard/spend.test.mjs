// The week's Atlas spend near each Make, with the studio server on the fake Atlas. The studio reads the
// week from the gate's ledger and the weekly limit from its settings. In the Make step the step bar's
// sentence ends with one quiet line, "This week $6.40 of $10", on one line at every width, each price on the button of what
// it buys; on a phone, where the step bar folds away, the line sits under each card's Make. A
// Make that would go past the limit says so in a line right under it, on its card, while the step bar
// stays quiet; its button keeps its words and adds anyway, « Make the picture anyway », and it still
// makes. Make all past the limit does not start: a line by it says what is left of the week and what
// does not fit. The limit is set under ⋮, on the Mac.
// A Make that Atlas Cloud refuses with 429 for the key's weekly quota says when the key resets, keeps
// Try again and is sent once. With the fake off, a lab in a temporary folder is never sent, and its card says why. Desktop at
// 1440 x 900 and a phone at 390 x 844, light and dark. storyboard.test.mjs runs it after
// makeview.test.mjs.
// Run: node test/storyboard/spend.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { backfillSpend, ledgerFile, weekSpend } from '../../skills/blockout/scripts/atlas.mjs'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { FAKE_KEY, startAtlasFake } from '../atlas-fake.mjs'
import { startStudio } from '../studio.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)

// The week, in a ledger of its own, whatever the tests before spent: the backfill done, so the studio
// fills in nothing, and a job made earlier, $6.40. The limit, $10, in the studio's settings. The
// suite's ledger and the limit are put back at the end, so the tests after this one see the week as it
// was.
const suiteLedger = existsSync(ledgerFile()) ? readFileSync(ledgerFile(), 'utf8') : null
writeFileSync(ledgerFile(), '')
backfillSpend([])
const spend = (id, price) => appendFileSync(ledgerFile(), `${JSON.stringify({ at: new Date().toISOString(), id, lab: 'earlier', kind: 'clips', model: 'kling', price, how: 'billed' })}\n`)
spend('earlier-clip', 6.4)
assert.equal(weekSpend().spent, 6.4)
const configFile = join(process.env.PRONTEND_CACHE, 'config.json')
const config = () => JSON.parse(readFileSync(configFile, 'utf8'))
const setLimit = atlasLimit => writeFileSync(configFile, JSON.stringify({ ...(existsSync(configFile) ? config() : {}), atlasLimit }))
setLimit(10)

// Round 3 is round 2 with every shot approved: the Make step.
const repo = mkdtempSync(join(tmpdir(), 'storyboard-spend-'))
const videoDir = join(repo, '.storyboard/video')
cpSync(join(here, 'video'), videoDir, { recursive: true })
const quiet = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
const round2 = join(videoDir, 'round-2/A-tour.board.json')
const shots2 = JSON.parse(readFileSync(round2, 'utf8'))
delete shots2.shots.find(shot => shot.id === 'tap-in').realUI
writeFileSync(round2, JSON.stringify(shots2, null, 2))
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-3'), { recursive: true })
const round3 = join(videoDir, 'round-3/A-tour.board.json')
const shots3 = JSON.parse(readFileSync(round3, 'utf8'))
for (const shot of shots3.shots) shot.approved = true
writeFileSync(round3, JSON.stringify(shots3, null, 2))
execFileSync(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), '.storyboard/video/round-3'], { cwd: repo, env: quiet, encoding: 'utf8' })
execFileSync(process.execPath, [join(skills, 'storyboard/scripts/verify.mjs'), '.storyboard/video/round-3.html'], { cwd: repo, env: quiet, encoding: 'utf8' })

// What the picture model sends back: a picture at the shot's size, as make.test.mjs has it.
const fake = await startAtlasFake({ image: readFileSync(join(videoDir, 'round-3-shots/A-tour--live.clean.png')) })
const fakeEnv = { ATLASCLOUD_API_BASE: fake.base, PRONTEND_ATLAS_FAKE_KEY: FAKE_KEY, ATLASCLOUD_POLL_MS: '20' }
await startStudio(fakeEnv)
// Jobs sent to Atlas, and every other request but the balance.
const submits = () => fake.requests.filter(sent => sent.path.startsWith('/api/v1/model/generate')).length
const calls = () => fake.requests.filter(sent => sent.path !== '/public/v1/balance').length

const browser = await launchChromium()
const errors = []
const roundUrl = pathToFileURL(join(videoDir, 'round-3.html')).href
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
// Atlas Cloud's week starts Monday 00:00 UTC: Monday 8:00 AM in Manila.
async function open({ colorScheme = 'light', options = DESKTOP, url = roundUrl } = {}) {
  const context = await browser.newContext({ ...options, colorScheme, timezoneId: 'Asia/Manila', locale: 'en-US' })
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  await page.waitForFunction(() => typeof atlasKey?.week?.spent === 'number', null, { timeout: 8000 })
  return page
}
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
const stepLine = page => page.locator('#step-spend')
const card = (page, title) => page.locator('.board-step', { has: page.locator('h3', { hasText: new RegExp(`^${title}$`) }) })
const pictureButton = page => page.locator('#board-picture-button')
const label = locator => locator.locator('.label').textContent()
// A price as the buttons say it: to a tenth of a cent under $0.10.
const cost = price => `$${price < 0.1 ? (Math.round(price * 1000) / 1000).toFixed(3) : (Math.round(price * 100) / 100).toFixed(2)}`
// A view by the step bar on a desktop, or the view switch a phone keeps.
const toView = (page, view) => page.click(page.viewportSize().width < 700 ? `.board-views button[data-view="${view}"]` : `#stepper button[data-view="${view}"]`)
async function showCard(page, shot) {
  await toView(page, 'board')
  await page.click(`.board-block[data-shot="${shot}"]`)
  await page.click('#board-tab-make')
}
const OVER = 'This would go past your $10 weekly Atlas limit ($9.98 used). Atlas will likely refuse it.'
// A line right under its button: below it, less than 24 px down, and starting where it starts.
async function underButton(button, line) {
  const [box, under] = await Promise.all([button.boundingBox(), line.boundingBox()])
  assert.ok(under.y >= box.y + box.height && under.y - (box.y + box.height) < 24, `right under the button: ${JSON.stringify([box, under])}`)
  assert.ok(Math.abs(under.x - box.x) < 2, `lined up with the button: ${JSON.stringify([box, under])}`)
}
const WEEK_WORDS = /^(This would go past your \$10 weekly Atlas limit \(\$\d+\.\d\d used\)\. Atlas will likely refuse it\.|This week \$\d+\.\d\d of \$10)$/

// ---- The Make step: the step bar's sentence, then the week in one quiet line, near Make only.
for (const scheme of ['light', 'dark']) {
  const page = await open({ colorScheme: scheme })
  assert.equal(await page.evaluate(() => document.body.dataset.boardView), 'make')
  await stepLine(page).waitFor()
  assert.equal(await stepLine(page).textContent(), 'This week $6.40 of $10', 'the week and the limit')
  const clips = page.locator('.make-row[data-shot="A-tour--live"] .make-cell[data-kind="clip"] .board-main')
  await clips.hover()
  assert.equal(await stepLine(page).textContent(), 'This week $6.40 of $10', 'no price under the pointer: it is on the button')
  await page.locator('#make-view .make-all-button').hover()
  assert.equal(await stepLine(page).textContent(), 'This week $6.40 of $10', 'nor for Make all')
  assert.equal(await stepLine(page).getAttribute('data-over'), null, 'the step bar\'s line is always quiet')
  const [line, strip] = await Promise.all([stepLine(page).boundingBox(), page.locator('#step-strip').boundingBox()])
  assert.ok(line.y >= strip.y && line.y + line.height <= strip.y + strip.height, 'in the step bar')
  assert.equal(await page.locator('.spend-line:visible').count(), 1, 'one line on a desktop: the step bar\'s')
  await shoot(page, `spend-1440-${scheme}.png`)
  await page.context().close()
}
ok('the Make step: the step bar\'s sentence ends with "This week $6.40 of $10" and names no price, read from the ledger and the limit in the settings; one line, light and dark')

// ---- The Make step's bar with a take whose words changed, 4 pictures and 4 clips left, and a check
// kept: the sentence whole, the voice-over first, and the week on one line with no price of its own.
const barDir = join(repo, '.storyboard/bar')
cpSync(videoDir, barDir, { recursive: true })
for (const dir of ['voice-takes', 'voice']) mkdirSync(join(barDir, dir))
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', '4', join(barDir, 'voice-takes/take-1.mp3')])
for (const { id } of shots3.shots) cpSync(join(barDir, 'voice-takes/take-1.mp3'), join(barDir, `voice/${id}-take1.mp3`))
writeFileSync(join(barDir, 'voice-takes/take-1.json'), JSON.stringify({ n: 1, file: 'take-1.mp3', variant: 'A-tour', round: 'round-2', voice: 'Leda', seconds: 4, cost: 0, created: '2026-12-06T10:00:00.000Z', lines: shots3.shots.filter(shot => shot.vo).map(shot => ({ shot: shot.id, label: `A-tour--${shot.id}`, said: 'Older words.', file: `${shot.id}-take1.mp3`, from: 0, to: 1, seconds: 1 })) }))
const barBoard = join(barDir, 'round-3/A-tour.board.json')
const barShots = JSON.parse(readFileSync(barBoard, 'utf8'))
for (const shot of barShots.shots) {
  delete shot.realUI
  delete shot.still
  shot.start ??= barShots.shots[0].start
  shot.subtitles = false
}
Object.assign(barShots.shots[0], { vo: 'Seven a.m. The cafe opens, and the first customers of the day walk in out of the rain.', allow: { 'voice-long': 'The line runs on over the next shot.' } })
writeFileSync(barBoard, JSON.stringify(barShots, null, 2))
execFileSync(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), '.storyboard/bar/round-3'], { cwd: repo, env: quiet, encoding: 'utf8' })
const bar = await open({ url: pathToFileURL(join(barDir, 'round-3.html')).href })
await bar.evaluate(() => {
  atlasKey = { ...atlasKey, week: { ...atlasKey?.week, spent: 7.99, limit: 10 } }
  weekRead = Date.now()
  refreshSpend()
})
const costs = await bar.locator('#make-view .make-all-button .board-price').textContent()
const BAR = `Narrator words changed: make the voice-over again in Sound & voice. Left to make: 4 pictures and 4 clips, ${costs.replace('· ', '')}.`
assert.equal(await bar.locator('#step-now').textContent(), BAR)
assert.equal(await bar.locator('#step-checks').textContent(), '1 check kept', JSON.stringify(await bar.evaluate(() => boardChecks().map(check => [check.id, check.text, check.kept]))))
const lines = locator => locator.evaluate((node) => {
  const range = document.createRange()
  range.selectNodeContents(node)
  return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size
})
for (const width of [720, 1024, 1280, 1290, 1440]) {
  await bar.setViewportSize({ width, height: 900 })
  await bar.locator('#make-view .make-all-button').hover()
  assert.equal(await bar.locator('#step-spend').textContent(), 'This week $7.99 of $10', 'no price that names nothing')
  assert.equal(await lines(bar.locator('#step-spend')), 1, `${width}: the week on one line`)
  const [now, spend, strip] = await Promise.all(['#step-now', '#step-spend', '#step-strip'].map(selector => bar.locator(selector).boundingBox()))
  assert.ok(await bar.locator('#step-now').evaluate(node => node.scrollHeight <= node.clientHeight + 1 && node.scrollWidth <= node.clientWidth + 1), `${width}: the sentence whole`)
  assert.ok(now.y >= strip.y && now.y + now.height <= strip.y + strip.height && spend.x + spend.width <= width, `${width}: in the bar: ${JSON.stringify([now, spend, strip])}`)
  if (width >= 1280) assert.ok(await lines(bar.locator('#step-now')) <= 2, `${width}: in two lines`)
  if (shotsDir && width >= 1024) await bar.screenshot({ path: join(shotsDir, `make-bar-${width}.png`) })
}
// A phone folds the week away and cuts the sentence to a line, which starts with the voice-over; a tap shows it whole.
await bar.setViewportSize({ width: 390, height: 844 })
assert.equal(await bar.locator('#step-spend').isVisible(), false)
await bar.locator('#step-now').click()
assert.ok(await bar.locator('#step-now').evaluate(node => node.scrollWidth <= node.clientWidth), 'whole after a tap')
assert.ok(await bar.evaluate(() => document.documentElement.scrollWidth) <= 390, 'no sideways scroll')
if (shotsDir) await bar.screenshot({ path: join(shotsDir, 'make-bar-390.png') })
await bar.context().close()
ok(`the Make step's bar with changed words, 4 pictures and 4 clips left and a check kept, from 720 to 1440 px and on a phone: "${BAR}" whole, and "This week $7.99 of $10" on one line`)

// ---- Past the limit: the line says so before the Make, the button keeps its words and adds anyway, and
// it still makes.
spend('earlier-music', 3.58)
const page = await open()
await showCard(page, 'A-tour--end')
const picturePrice = Number(await pictureButton(page).getAttribute('data-price'))
assert.ok(picturePrice > 0.02, `the picture costs more than what is left: ${picturePrice}`)
assert.equal(await label(pictureButton(page)), 'Make the picture anyway')
assert.match(await pictureButton(page).innerText(), /^Make the picture anyway\s*· (about )?\$0\.\d+$/, 'the price stays inside')
await toView(page, 'sound')
const voice = page.locator('#voice-make')
const voicePrice = Number(await voice.getAttribute('data-price'))
assert.equal(await label(voice), 9.98 + voicePrice > 10 ? 'Make the voice-over anyway' : 'Make the voice-over', 'a Make that fits stays as it was')
assert.equal(await page.locator('#sound-voice .spend-note').isVisible(), (await label(voice)).endsWith(' anyway'), 'a Make that fits has no line')
await showCard(page, 'A-tour--end')
// The warning sits right under the Make it is about; the step bar keeps its quiet line.
const warning = card(page, 'Picture').locator('.spend-note')
assert.equal(await warning.textContent(), OVER)
assert.equal(await warning.getAttribute('data-over'), 'true')
await warning.scrollIntoViewIfNeeded()
await pictureButton(page).hover()
assert.equal(await stepLine(page).textContent(), 'This week $9.98 of $10', 'the step bar stays quiet')
assert.equal(await stepLine(page).getAttribute('data-over'), null)
await underButton(pictureButton(page), warning)
const warnings = await page.locator('.spend-note:visible').allTextContents()
assert.deepEqual(await page.locator('.spend-line:visible').allTextContents(), ['This week $9.98 of $10', ...warnings])
assert.deepEqual(warnings, Array(await page.locator('#image-scroll [data-price]:visible', { has: page.locator('.label', { hasText: / anyway$/ }) }).count()).fill(OVER), 'a warning under each Make that would go past, and no other line')
assert.ok(await page.evaluate(() => [...document.querySelectorAll('.spend-note')].filter(note => note.checkVisibility()).every(note => [note.previousElementSibling, ...note.previousElementSibling.querySelectorAll('[data-price]')].some(button => button.matches('[data-price]') && button.querySelector('.label').textContent.endsWith(' anyway')))), 'each right after its button')
await shoot(page, 'spend-over-1440-light.png')
// Make all past the limit does not start: its button keeps its words, and a press says in one line
// what is left of the week and what does not fit, in the order Make all starts things.
await toView(page, 'make')
const makeAll = page.locator('#make-view .make-all-button')
await makeAll.waitFor()
assert.match(await makeAll.innerText(), /^Make all\s*· about \$\d\.\d\d$/, 'no anyway: it would not start')
const allPrice = Number(await makeAll.getAttribute('data-price'))
await makeAll.hover()
assert.equal(await stepLine(page).textContent(), 'This week $9.98 of $10', 'the step bar stays quiet')
assert.equal(await page.locator('#make-view .make-all-limit').count(), 0, 'no line before a press')
const sentBefore = calls()
await makeAll.click()
const limitLine = page.locator('#make-view .make-all-limit')
// $0.02 is less than any of them: the voice-over, the 3 pictures and the 4 clips.
assert.equal(await limitLine.textContent(), `$0.02 is left of this week's $10 Atlas limit, and Make all needs about ${cost(allPrice)}: the voice-over, 3 pictures and 4 clips don't fit.`)
assert.deepEqual([await page.evaluate(() => [jobs.size, makeRun]), calls()], [[0, null], sentBefore], 'nothing started, nothing sent')
await shoot(page, 'spend-over-make-1440-light.png')
await showCard(page, 'A-tour--end')
const before = submits()
await pictureButton(page).click()
await page.waitForFunction(() => document.getElementById('toast').textContent === 'Made the picture of shot 4.', null, { timeout: 20000 })
assert.ok(submits() > before, 'Make the picture anyway sent it')
// The studio's week holds the picture now, at the gate's estimate, with its check.
await page.waitForFunction(() => atlasKey.week.spent > 10.04 && weekSpent() === atlasKey.week.spent)
ok(`past the limit: "${OVER}", and each button keeps its words and adds anyway, "Make the picture anyway", with the price inside; a Make that fits stays as it was; it still makes, and the week counts it; Make all does not start, and says "${await limitLine.textContent()}"`)

// ---- Atlas Cloud refuses: the key's weekly quota is used up. The card says when it resets; Try again
// stays; one request, and no other after it.
fake.state.mode = 'quota'
const sent = submits()
await pictureButton(page).click()
const note = card(page, 'Picture').locator('.board-step-note[data-tone="error"]')
await note.waitFor({ timeout: 15000 })
assert.equal(await note.textContent(), 'Your Atlas key\'s weekly limit is used up. It resets Monday 8:00 AM.')
assert.equal(await label(pictureButton(page)), 'Try again', 'Try again stays, past the limit too')
await page.waitForTimeout(1500)
assert.equal(submits() - sent, 1, 'sent once, never again by itself')
await shoot(page, 'spend-quota-1440-light.png')
fake.state.mode = 'ok'
ok('a 429 for the key\'s weekly quota: "Your Atlas key\'s weekly limit is used up. It resets Monday 8:00 AM.", Try again stays, and the request went once')

// ---- The weekly limit, under ⋮, on the Mac: typed in dollars, saved in the studio's settings.
await toView(page, 'sound')
assert.equal(await label(voice), 'Make the voice-over anyway', 'past $10 now')
await showCard(page, 'A-tour--end')
await page.click('#atlas-more')
assert.equal(await page.locator('#atlas-menu-limit').innerText(), 'Weekly limit\n$10')
await page.click('#atlas-menu-limit')
assert.equal(await page.evaluate(() => document.activeElement.id), 'atlas-limit-field')
assert.equal(await page.inputValue('#atlas-limit-field'), '10')
assert.equal(await page.locator('#atlas-limit-about').textContent(), 'Before a Make that would take this week past it, the studio says so. Atlas Cloud\'s week starts again Monday 8:00 AM.')
await page.fill('#atlas-limit-field', 'ten')
await page.keyboard.press('Enter')
assert.equal(await page.locator('#atlas-limit-message').textContent(), 'Type an amount in US dollars, such as 10.')
await shoot(page, 'spend-limit-1440-light.png')
const balances = () => fake.requests.filter(sent => sent.path === '/public/v1/balance').length
const asked = balances()
await page.fill('#atlas-limit-field', '$12.50')
await page.keyboard.press('Enter')
await page.locator('#atlas-limit').waitFor({ state: 'hidden' })
assert.equal(config().atlasLimit, 12.5, 'in the studio\'s settings')
assert.equal(balances(), asked, 'saving the limit asks Atlas Cloud nothing')
assert.equal(await page.locator('#toast').textContent(), 'Weekly limit set to $12.50.')
await toView(page, 'sound')
assert.equal(await label(voice), 'Make the voice-over', 'under the new limit, the button is itself again')
await showCard(page, 'A-tour--end')
await pictureButton(page).hover()
assert.match(await stepLine(page).textContent(), /^This week \$\d+\.\d\d of \$12\.50$/)
await page.click('#atlas-more')
await page.click('#atlas-menu-limit')
await page.click('#atlas-limit-clear')
await page.locator('#atlas-limit').waitFor({ state: 'hidden' })
assert.equal(config().atlasLimit, null)
await pictureButton(page).hover()
assert.match(await stepLine(page).textContent(), /^This week \$\d+\.\d\d$/, 'with no limit, the week alone')
assert.deepEqual([await page.locator('.spend-note:visible').count(), await page.locator('[data-price] .label', { hasText: /anyway/ }).count()], [0, 0], 'no warning and no anyway')
await toView(page, 'make')
assert.match(await stepLine(page).textContent(), /^This week \$\d+\.\d\d$/)
assert.equal(await stepLine(page).isVisible(), true)
assert.match(await page.locator('#make-view .make-all-button').innerText(), /^Make all\s*· about/)
await shoot(page, 'spend-no-limit-1440-light.png')
await page.locator('#make-view .make-tabs button:text("Film")').click()
assert.equal(await stepLine(page).isVisible(), true, 'in Film too')
// Nothing left to make, so no price on screen: the week stays.
await page.evaluate(() => { document.querySelectorAll('#make-view [data-price]').forEach(button => button.remove()); renderStepSpend() })
assert.equal(await stepLine(page).isVisible(), true, 'with nothing left to make too')
const noLimitPhone = await open({ options: PHONE })
assert.match(await noLimitPhone.locator('.make-top .spend-line').textContent(), /^This week \$\d+\.\d\d$/, 'on a phone, under Make all')
assert.equal(await noLimitPhone.locator('.make-top .spend-line').isVisible(), true)
await shoot(noLimitPhone, 'spend-no-limit-390.png')
await noLimitPhone.context().close()
await page.context().close()
ok('the weekly limit under ⋮: the field opens on $10 and says when the week starts again; a word is refused in a line; $12.50 is saved in the settings, asking Atlas Cloud nothing, and the buttons are themselves again; No limit leaves the week alone, on one line all through the Make step, with no warning and no anyway')

// Saved back at $10, for the phone.
setLimit(10)

// ---- A phone at 390 x 844: the step bar folds away, so the line is under each Make on its card. The
// Models sheet has 44 px targets, and no sideways scroll.
for (const scheme of ['light', 'dark']) {
  const phone = await open({ colorScheme: scheme, options: PHONE })
  assert.equal(await stepLine(phone).isVisible(), false, 'the step bar is folded')
  await phone.locator('.make-open-sheet').tap()
  await phone.waitForFunction(() => document.body.dataset.sheet === 'make')
  await phone.waitForFunction(() => getComputedStyle(document.getElementById('make-sheet')).transform === 'none' || /, 0\)$/.test(getComputedStyle(document.getElementById('make-sheet')).transform))
  assert.equal(await phone.locator('#make-sheet .board-main').count(), 0, 'nothing to make in the Models sheet')
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth) <= 390, 'no sideways scroll')
  const small = await phone.evaluate(() => [...document.querySelectorAll('#make-sheet button, #make-sheet select')].filter(node => node.checkVisibility()).map(node => [node.textContent.trim().slice(0, 24), Math.round(node.getBoundingClientRect().height)]).filter(([, height]) => height < 44))
  assert.deepEqual(small, [], 'every target in the sheet is 44 px or more')
  await shoot(phone, `spend-sheet-390-${scheme}.png`)
  await phone.locator('#make-sheet .make-sheet-head .text-button').tap()
  await phone.locator('.board-views button[data-view="board"]').tap()
  await phone.evaluate(() => {
    showShot('A-tour--end')
    setSheet('image')
    setTab('make')
  })
  await phone.waitForTimeout(300)
  const under = card(phone, 'Picture').locator('.spend-line')
  assert.equal(await under.isVisible(), true, 'under the picture\'s Make')
  assert.match(await under.textContent(), WEEK_WORDS)
  await underButton(pictureButton(phone), under)
  assert.ok((await pictureButton(phone).boundingBox()).height >= 44, 'the Make is 44 px')
  await under.scrollIntoViewIfNeeded()
  await shoot(phone, `spend-card-390-${scheme}.png`)
  await phone.context().close()
}
ok('a phone at 390 x 844, light and dark: the step bar folded, the line under the card\'s Make, the Models sheet with 44 px targets, no sideways scroll')

// ---- With the fake off, a lab in a temporary folder is never paid for: the studio says so on the card,
// and nothing is sent. The key here is the fake's and the address this Mac's, so nothing could go out.
const realMode = await startStudio({ PRONTEND_ATLAS: '', ATLASCLOUD_API_KEY: FAKE_KEY, ATLASCLOUD_API_BASE: fake.base, ATLASCLOUD_POLL_MS: '20' })
const temp = await open()
await showCard(temp, 'A-tour--end')
const none = calls()
await pictureButton(temp).click()
const refused = card(temp, 'Picture').locator('.board-step-note[data-tone="error"]')
await refused.waitFor({ timeout: 15000 })
assert.equal(await refused.textContent(), 'This lab is in a temporary folder, so the studio won\'t spend Atlas money on it. Make it in a lab inside a project folder.')
assert.equal(calls(), none, 'nothing went to Atlas, not even the sketch')
await shoot(temp, 'spend-temp-lab-1440-light.png')
await temp.context().close()
ok('with the fake off, Make in a lab in a temporary folder: "This lab is in a temporary folder, so the studio won\'t spend Atlas money on it. Make it in a lab inside a project folder." and nothing sent')

assert.deepEqual(errors, [], 'no page errors')
await browser.close()
await fake.close()
await realMode.stop()
if (suiteLedger === null) rmSync(ledgerFile(), { force: true })
else writeFileSync(ledgerFile(), suiteLedger)
setLimit(null)
console.log('spend checks passed')
