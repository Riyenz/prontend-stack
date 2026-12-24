// How a video is told, in the studio (told.js), with serve.mjs, the fake Atlas and a silent browser, on a desktop and a
// phone: the choice in the Idea step, beside the ideas and with a video the user likes, kept at once and sent with Use
// idea; the Script step's word on who says each line, with its switch; changing the kind later, what it says before and
// its Undo; and the word before a clip is paid for, beside its price and beside Make all. told.test.mjs has the files
// and the rules. Nothing is made. storyboard.test.mjs runs it.
// Run: node test/storyboard/told-studio.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { motionPrompt } from '../../skills/storyboard/scripts/board.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { BRIEF, lateBus, SHOTS, VOICES } from './late-bus.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/storyboard/scripts')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-told-studio-'))
const lab = name => join(repo, '.storyboard', name)
const mock = await startMediaMock({ audio: VOICES.Sulafat.audio })
const added = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none', PRONTEND_ALIGNER: 'none', PRONTEND_DRAFT_VOICE: 'none' }
const node = (script, ...args) => promisify(execFile)(process.execPath, [join(scripts, script), ...args], { cwd: repo, env: { ...process.env, ...added }, maxBuffer: 1 << 25 })
const read = (name, file) => readFileSync(join(lab(name), file), 'utf8')

for (const [name, board] of [['ideas', true], ['liked', false]]) {
  cpSync(join(here, 'reel'), lab(name), { recursive: true })
  writeFileSync(join(lab(name), 'brief.md'), read(name, 'brief.md').replace(/^(Type:.*)$/m, '$1\nTold as: voice-over'))
  if (!board) {
    execFileSync('rm', ['-r', join(lab(name), 'concepts')])
    mkdirSync(join(lab(name), 'concepts'))
  }
}
const single = SHOTS.flatMap(shot => (shot.id !== 'talk' ? [shot] : [{ ...shot, id: 'late', lines: undefined, cast: ['mara'], speaker: 'mara', vo: 'You are late again.' }, shot]))
// Two of its clips are made already, with nobody speaking in them.
const motion = 'The camera holds still as the rain falls.'
lateBus(lab('script'), { shots: single.map(shot => ({ ...shot, motion })), script: 'draft' })
mkdirSync(join(lab('script'), 'clips'))
for (const id of ['late', 'answer']) {
  const file = `${id}-clip-1.mp4`
  writeFileSync(join(lab('script'), 'clips', file), 'x')
  writeFileSync(join(lab('script'), 'clips', `${id}-clip-1.json`), JSON.stringify({ file, shot: id, model: 'kwaivgi/kling-v3.0-std/image-to-video', name: 'Kling 3.0 Std', prompt: motionPrompt({ ...single.find(shot => shot.id === id), motion }), seconds: 5, cost: 0.42, created: '2026-12-01T10:00:00.000Z', start: { kind: 'still' } }))
}
writeFileSync(join(lab('script'), 'brief.md'), BRIEF.replace('Type: short drama', 'Type: short drama\nTold as: voice-over'))
// A video from before the line, drawn and with its pictures made: the word before a clip is paid for is all it gets.
lateBus(lab('older'), { frames: true, shots: SHOTS.map(shot => ({ ...shot, approved: true, ...(shot.id === 'rain' ? { cast: ['mara'], speaker: 'mara' } : {}) })) })
mkdirSync(join(lab('older'), 'generated'), { recursive: true })
for (const { id } of SHOTS) {
  const [label, file] = [`A-stop--${id}`, `round-1-A-stop--${id}-1.png`]
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0xb07a4a:size=270x480', '-frames:v', '1', join(lab('older'), 'generated', file)])
  writeFileSync(join(lab('older'), 'generated', file.replace('.png', '.json')), JSON.stringify({ file, round: 'round-1', label, model: 'google/nano-banana-2.1/edit', name: 'Nano Banana 2.1', prompt: 'x', size: [270, 480], created: '2026-12-01T10:00:00.000Z', seconds: 20, cost: 0.039 }))
}
// The lab with a video the user likes is a page of its own, with no ideas yet.
cpSync(join(here, 'reel/concepts/A-rounds.board.json'), join(lab('liked'), 'concepts/A-rounds.board.json'))
await Promise.all([
  node('round.mjs', '.storyboard/older/round-1'),
  node('round.mjs', '.storyboard/ideas/concepts').then(() => node('round.mjs', '.storyboard/liked/concepts')).then(() => node('round.mjs', '.storyboard/script/round-1')),
])
await startStudio(added)

const browser = await launchChromium()
const errors = []
const DESKTOP = { viewport: { width: 1280, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(name, view, options = DESKTOP, round = 'round-1') {
  const context = await browser.newContext({ ...options, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] })
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror', error => errors.push(error.stack))
  await page.goto(`${pathToFileURL(join(lab(name), `${round}.html`)).href}#b=${view}`)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
async function shoot(page, name, at = null) {
  if (!shotsDir) return
  await page.locator('#toast').waitFor({ state: 'hidden' })
  if (at) await page.locator(at).first().evaluate(item => item.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(shotsDir, `${name}.png`) })
}
const words = locator => locator.evaluate(item => item.innerText.replace(/\s+/g, ' ').trim())
const settled = page => page.evaluate(() => toldSaving)
const rebuilt = async (page, check, value) => {
  await page.waitForFunction(check, value, { timeout: 60000 })
  await page.waitForFunction(() => document.body.dataset.ready === 'true' && !boardBusy() && cameraKeeping === null)
}
const sideways = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
const small = (page, within) => page.locator(`${within} button, ${within} label`).evaluateAll(all => all.filter(each => each.offsetParent).map(each => [each.textContent, Math.round(each.getBoundingClientRect().height)]).filter(([, height]) => height < 44))

// ---- The Idea step.
let page = await open('ideas', 'board', DESKTOP, 'concepts')
const cards = page.locator('.told-idea .told-card')
assert.deepEqual(await page.locator('.told-idea .told-name').allTextContents(), ['Voice-over', 'UGC', 'Drama'])
assert.equal(await page.locator('.told-idea input:checked').inputValue(), 'voice-over')
assert.equal(await words(page.locator('.told-idea .told-note')), '')
assert.ok(await page.locator('.review-panel .told-idea').isVisible(), 'beside the ideas, so they keep the height')
await shoot(page, 'idea-desktop')
await cards.nth(2).click()
assert.equal(await words(page.locator('.told-idea .told-note')), 'These ideas were written as a voice-over. Your agent adapts the one you use.')
await settled(page)
assert.match(read('ideas', 'brief.md'), /^Told as: drama$/m)
assert.equal(JSON.parse(read('ideas', 'told-as.json')).by, 'user')
await shoot(page, 'idea-changed-desktop')
await page.click('#step-primary')
assert.match(await words(page.locator('#final-next')), /It is told as a drama, so your agent adapts the idea to it\.$/)
await shoot(page, 'idea-use-desktop')
await page.click('#final-cancel')
const message = await page.evaluate(() => agentMessage({ pins: [], general: null, pick: { variant: groups[0].name } }))
assert.match(message, /Pick: concept 1 .*\nTold as: drama, the user's own choice\nThe ideas were written as a voice-over\. Adapt the picked idea to a drama in the script round\. Make no new ideas first\.\n/)
await page.close()
ok('the Idea step: three kinds, one chosen, kept at once, and sent with Use idea')

page = await open('ideas', 'board', PHONE, 'concepts')
assert.equal(await words(page.locator('.told-open')), 'Drama', 'the phone opens with what was chosen on the desktop')
assert.ok(!await page.locator('.told-idea').isVisible(), 'the ideas keep the height')
await shoot(page, 'idea-phone')
await page.tap('.told-open')
assert.equal(await page.locator('.told-dialog[open] input:checked').inputValue(), 'drama')
assert.deepEqual(await small(page, '.told-dialog[open]'), [])
assert.ok(await sideways(page) <= 0)
await shoot(page, 'idea-sheet-phone')
await page.locator('.told-dialog[open] .told-card').nth(1).tap()
await settled(page)
assert.match(read('ideas', 'brief.md'), /^Told as: ugc$/m, 'kept as it is pressed')
assert.equal(await words(page.locator('.told-dialog[open] .told-note')), 'These ideas were written as a voice-over. Your agent adapts the one you use.')
await page.tap('.told-dialog[open] .button.primary')
assert.equal(await words(page.locator('.told-open')), 'UGC')
await page.evaluate(() => setView('reel'))
assert.ok(await page.locator('.told-open').isVisible(), 'it stands over From a video you like too')
await shoot(page, 'idea-video-phone')
await page.close()

// Used without a touch: what stood there is the user's, and they are still warned before a clip.
page = await open('liked', 'board', DESKTOP, 'concepts')
await shoot(page, 'idea-video-desktop')
await page.evaluate(() => useTold())
await settled(page)
assert.deepEqual([JSON.parse(read('liked', 'told-as.json')).as, JSON.parse(read('liked', 'told-as.json')).by], ['voice-over', 'pick'])
assert.match(await page.evaluate(() => agentMessage({ pins: [], general: null, pick: { variant: groups[0].name } })), /\nTold as: voice-over\n(?!The ideas)/)
await page.close()
ok('on a phone, over a video the user likes, and used untouched')

// ---- The Script step.
page = await open('script', 'script')
const lines = () => page.locator('.said-where').evaluateAll(all => all.map(each => each.firstChild.textContent))
assert.deepEqual(await lines(), Array(7).fill('Plays over the picture'))
assert.match(await words(page.locator('.told-head')), /^Told as a voice-over Change$/)
await shoot(page, 'script-desktop')
await page.click('[data-focus="told change"]')
await page.locator('.told-dialog').waitFor()
assert.ok(await page.locator('[data-focus="told save"]').isDisabled())
await page.locator('.told-dialog .told-card').nth(2).click()
const effects = await words(page.locator('.told-effects'))
assert.match(effects, /Shots 2 and 4 are said on camera\. The clips of shots 2 and 4 no longer fit\. New ones cost about \$0\.88\. The old ones stay in the list\./)
assert.match(effects, /only one can speak on camera in a shot\. Your agent changes the script for it in the next round\. Nothing is made or paid for until you press Make\.$/)
await shoot(page, 'change-desktop')
await page.click('[data-focus="told save"]')
await rebuilt(page, () => BOARD.told.as === 'drama')
assert.equal(await page.evaluate(() => BOARD.shots['A-stop--answer'].clipChosen), null)
assert.deepEqual(await lines(), ['Plays over the picture', 'Mara says it on camera', 'Plays over the picture', 'Plays over the picture', 'Plays over the picture', 'Ben says it on camera', 'Plays over the picture'])
assert.equal(await page.evaluate(() => countNotes(unsentNotes())), 1, 'the script must change, so it goes with Send as a change')
assert.match(await page.evaluate(() => agentMessage(unsentNotes())), /Told as: drama, the user's own choice\nIt was a voice-over when you wrote this round.*Change the script for it in the next round/)
await shoot(page, 'script-drama-desktop')
await page.getByRole('button', { name: 'Shot 2: play it over the picture' }).click()
await rebuilt(page, () => BOARD.shots['A-stop--late'].onCamera === null)
assert.equal(JSON.parse(read('script', 'on-camera.json')).late, false)
await page.getByRole('button', { name: 'Shot 3: have it said on camera' }).nth(1).click()
await rebuilt(page, () => BOARD.shots['A-stop--talk'].onCamera?.id === 'ben')
assert.deepEqual((await lines()).slice(2, 5), ['Plays over the picture', 'Ben says it on camera', 'Plays over the picture'])
await page.click('[data-focus="told undo"]')
await rebuilt(page, () => BOARD.told.as === 'voice-over')
assert.match(read('script', 'brief.md'), /^Told as: voice-over$/m)
assert.equal(await page.evaluate(() => BOARD.shots['A-stop--answer'].clipChosen), 'answer-clip-1.mp4', 'its clip plays again')
assert.equal(await page.evaluate(() => countNotes(unsentNotes())), 0)
await page.close()
page = await open('script', 'script', PHONE)
assert.ok(await sideways(page) <= 0)
assert.deepEqual(await small(page, '.told-head'), [])
assert.deepEqual(await small(page, '.said-where'), [])
await shoot(page, 'script-phone')
await page.click('[data-focus="told change"]')
await page.locator('.told-dialog .told-card').nth(2).click()
assert.deepEqual(await small(page, '.told-dialog'), [])
await shoot(page, 'change-phone')
await page.close()
ok('the Script step: who says each line, changed there; the kind changed later, with what it does, and Undo')

// ---- Before a clip is paid for, in a video with no Told as: line.
const cell = id => page.locator(`.make-row[data-shot="A-stop--${id}"] .make-cell[data-kind="clip"]`)
page = await open('older', 'make', PHONE)
assert.ok(await sideways(page) <= 0)
await shoot(page, 'guard-phone')
await shoot(page, 'guard-shot-phone', '.make-row[data-shot="A-stop--answer"] .unsaid')
assert.deepEqual(await small(page, '.unsaid-all'), [])
await page.close()
page = await open('older', 'make')
assert.match(await words(cell('answer')), /Ben has this line, but does not say it on camera\. Speaks on camera: off Keep it off Make clip · \$/)
assert.match(await words(page.locator('.unsaid-all')), /^Shots 1 and 3: Mara and Ben have the lines, but do not say them on camera\. Say them on camera Keep them off Shot 2: Mara and Ben have lines here, but nobody says one on camera\./)
assert.equal(await cell('end').locator('.unsaid').count(), 0)
await shoot(page, 'guard-desktop')
await page.evaluate(() => openShotMake('A-stop--answer'))
await page.locator('.board-settings .unsaid').waitFor()
await shoot(page, 'guard-card-desktop', '.board-settings .unsaid')
await page.evaluate(() => setView('make'))
await page.getByRole('button', { name: 'Say them on camera' }).click()
await rebuilt(page, () => BOARD.shots['A-stop--answer'].onCamera?.id === 'ben' && BOARD.shots['A-stop--rain'].onCamera?.id === 'mara')
await page.evaluate(() => setView('make'))
await page.locator('.unsaid-all').getByRole('button', { name: 'Keep it off' }).click()
await rebuilt(page, () => BOARD.shots['A-stop--talk'].unsaid.length === 0)
assert.equal(await page.locator('.unsaid').count(), 0)
assert.equal(mock.predictions.size, 0, 'nothing was made')
await page.close()
ok('one line before the price and beside Make all, with the switch, on one shot or on all')

await browser.close()
await mock.close()
assert.deepEqual(errors, [])
console.log('all told studio checks passed')
