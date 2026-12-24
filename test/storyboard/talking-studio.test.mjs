// Someone who speaks on camera, in the studio (talking.js), with serve.mjs, the fake Atlas and a silent browser: the
// switch and the list in the clip's card, the model of its own in the column head, what a clip waits for, Make all
// with the voice first, the clip under the voice-over, one that speaks for itself in Sound & voice and in the
// animatic, a video whose clips say every line, and a phone. talking.test.mjs has the files. storyboard.test.mjs runs it.
// Run: node test/storyboard/talking-studio.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { BRIEF, lateBus, SHOTS, VOICES } from './late-bus.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/storyboard/scripts')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-talking-studio-'))
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args])
ffmpeg('-f', 'lavfi', '-t', '6', '-i', 'testsrc2=s=360x640:r=25', '-f', 'lavfi', '-t', '6', '-i', "sine=f=720:r=48000,volume='if(between(t,0.4,2.4),0.6,0)':eval=frame", '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(repo, 'spoke.mp4'))
const mock = await startMediaMock({ audio: VOICES.Sulafat.audio, video: readFileSync(join(repo, 'spoke.mp4')) })
mock.state.voices = VOICES
const added = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none', PRONTEND_ALIGNER: 'none', PRONTEND_DRAFT_VOICE: 'none' }
const lab = name => join(repo, '.storyboard', name)
const node = (script, ...args) => execFileSync(process.execPath, [join(scripts, script), ...args], { cwd: repo, env: { ...process.env, ...added }, encoding: 'utf8' })
// Not execFileSync: the fake Atlas is in this process.
const make = (script, ...args) => promisify(execFile)(process.execPath, [join(scripts, script), ...args], { cwd: repo, env: { ...process.env, ...added } })
const sent = () => [...mock.predictions.values()].filter(prediction => prediction.kind === 'video').map(prediction => prediction.json)
function drawn(name, shots, brief = BRIEF, approved = true) {
  lateBus(lab(name), { frames: true, shots: shots.map(shot => ({ ...shot, approved })) })
  writeFileSync(join(lab(name), 'brief.md'), brief)
  mkdirSync(join(lab(name), 'generated'), { recursive: true })
  for (const { id } of shots) {
    const [label, file] = [`A-stop--${id}`, `round-1-A-stop--${id}-1.png`]
    ffmpeg('-f', 'lavfi', '-i', 'color=c=0xb07a4a:size=270x480', '-frames:v', '1', join(lab(name), 'generated', file))
    writeFileSync(join(lab(name), 'generated', file.replace('.png', '.json')), JSON.stringify({ file, round: 'round-1', label, model: 'google/nano-banana-2.1/edit', name: 'Nano Banana 2.1', prompt: 'x', size: [270, 480], created: '2026-12-01T10:00:00.000Z', seconds: 20, cost: 0.039 }))
  }
  node('round.mjs', `.storyboard/${name}/round-1`)
}
drawn('late-bus', SHOTS.map(shot => ({ talk: { ...shot, onCamera: 'mara' }, answer: { ...shot, onCamera: true } })[shot.id] ?? shot))
drawn('ugc', SHOTS.map(({ lines, speaker, cast, ...shot }) => ({ ...shot, vo: shot.vo ?? 'You are late again.' })), BRIEF.replace('Type: short drama', 'Type: UGC').replace(/^Voice (name )?(Mara|Ben).*\n/gm, ''))
// The same with nothing locked, for a line changed in the studio; its clips are made below.
drawn('words', SHOTS.map(shot => (shot.id === 'answer' ? { ...shot, onCamera: true } : shot)), BRIEF, false)
await startStudio(added)

const browser = await launchChromium()
const errors = []
const DESKTOP = { viewport: { width: 1280, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(name, view, options = DESKTOP) {
  const context = await browser.newContext({ ...options, reducedMotion: 'reduce' })
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror', error => errors.push(error.stack))
  await page.goto(`${pathToFileURL(join(lab(name), 'round-1.html')).href}#b=${view}`)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
async function shoot(page, name, at = null) {
  if (!shotsDir) return
  await page.locator('#toast').waitFor({ state: 'hidden' })
  if (at) await page.locator(at).first().evaluate(node => node.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(shotsDir, `${name}.png`) })
}
const words = locator => locator.evaluate(node => node.innerText.replace(/\s+/g, ' ').trim())
const cell = (page, id) => page.locator(`.make-row[data-shot="A-stop--${id}"] .make-cell[data-kind="clip"]`)
const until = async (page, check, value) => {
  await page.waitForFunction(check, value, { timeout: 60000 })
  await page.waitForFunction(() => document.body.dataset.ready === 'true' && !boardBusy())
}

// ---- The Make view: a model of its own, its price, and what the clip waits for.
let page = await open('late-bus', 'make')
const head = page.locator('[data-column="clip"]')
assert.deepEqual(await head.locator('.board-setting .board-label').allTextContents(), ['Make the next ones with', 'Speaking shots with'])
assert.deepEqual(await head.locator('select').evaluateAll(all => all.map(each => each.selectedOptions[0].textContent.split(' · ')[0])), ['Kling 3.0 Std', 'HeyGen Avatar 6'])
assert.deepEqual(await head.locator('select').nth(1).locator('option').evaluateAll(all => all.map(each => each.textContent.split(' · ')[0])), ['HeyGen Avatar 6', 'HeyGen Avatar 6 Turbo', 'Veo 3.1'])
assert.match(await words(cell(page, 'talk')), /Mara says the line Needs Mara's voice first, in Sound & voice\./)
assert.equal(await cell(page, 'talk').locator('button', { hasText: 'Make clip' }).count(), 0)
assert.match(await words(cell(page, 'rain')), /Make clip · \$/)
await shoot(page, 'waits-desktop', '.make-row[data-shot="A-stop--talk"]')
ok('the Make view: HeyGen Avatar 6 for who speaks on camera, and the clip waits for the voice')

// ---- The clip's card: a switch for one voice, a list for more.
await page.evaluate(() => openShotMake('A-stop--answer'))
await page.getByRole('button', { name: 'Speaks on camera: on' }).waitFor()
await shoot(page, 'switch-desktop', '.board-speaks')
await page.getByRole('button', { name: 'Speaks on camera: on' }).click()
await until(page, () => BOARD.shots['A-stop--answer'].onCamera === null)
assert.equal(JSON.parse(readFileSync(join(lab('late-bus'), 'on-camera.json'), 'utf8')).answer, false)
await page.evaluate(() => openShotMake('A-stop--answer'))
await page.getByRole('button', { name: 'Speaks on camera: off' }).click()
await until(page, () => BOARD.shots['A-stop--answer'].onCamera?.name === 'Ben')
await page.evaluate(() => openShotMake('A-stop--talk'))
const list = page.getByLabel('Speaks on camera', { exact: true })
assert.deepEqual(await list.locator('option').allTextContents(), ['No one', 'Mara', 'Ben'])
await shoot(page, 'list-desktop', '[aria-label="Speaks on camera"]')
ok('Speaks on camera: a switch, or a list of who, kept by the studio')

// ---- Make all: every voice first, then each clip; Avatar 6 gets each person's line.
await page.evaluate(() => document.querySelector('#make-view .make-top .make-all-button').click())
await until(page, () => BOARD_LABELS.every(label => BOARD.shots[label].clips.length) && !makeRun)
const made = sent()
assert.equal(made.length, 4, 'each clip once')
assert.deepEqual(made.filter(body => body.audio).map(body => body.model), ['heygen/avatar-6/image-to-video', 'heygen/avatar-6/image-to-video'])
assert.deepEqual(await page.evaluate(() => BOARD_LABELS.map(label => BOARD.shots[label].speech?.by ?? null)), [null, 'voice', 'voice', null])
await page.evaluate(() => { location.hash = '#b=make' })
await shoot(page, 'made-desktop', '.make-row[data-shot="A-stop--talk"]')
ok('Make all makes the voices, then each clip once, the speaking ones from their line')

// ---- Veo 3.1: the clip says the line, its own voice is the shot's, and Sound & voice says so.
node('pick-model.mjs', '.storyboard/late-bus', '--round', '1', '--step', 'speaking', '--model', 'google/veo3.1/image-to-video')
await make('clip.mjs', '.storyboard/late-bus', '--round', '1', '--shot', 'A-stop--answer')
await page.context().close()
page = await open('late-bus', 'sound')
assert.equal(await page.evaluate(() => BOARD.shots['A-stop--answer'].speech.by), 'clip')
assert.ok((await page.locator('.sound-line').allTextContents()).some(text => text.includes('said in its clip')))
await shoot(page, 'own-voice-sound-desktop', '.sound-line:last-child')
// The animatic plays the clip's own voice from its shot, with the clip's picture silent.
const tracks = await page.evaluate(() => { const shot = BOARD.shots['A-stop--answer']; return [shot.voice.src, shot.clipChosen] })
assert.deepEqual(tracks, ['clips/answer-clip-2.voice.mp3', 'answer-clip-2.mp4'])
await page.context().close()
const phone = await open('late-bus', 'make', PHONE)
assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll')
await shoot(phone, 'made-phone', '.make-row[data-shot="A-stop--answer"]')
await phone.evaluate(() => openShotMake('A-stop--answer'))
await phone.waitForSelector('.board-speaks')
await phone.waitForTimeout(500)
const box = await phone.locator('.board-speaks').boundingBox()
assert.ok(await phone.locator('.board-speaks').evaluate(node => node.scrollWidth <= node.clientWidth), 'its words fit in it')
assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.height >= 40, JSON.stringify(box))
await shoot(phone, 'switch-phone', '.board-speaks')
await phone.context().close()
const heard = await open('late-bus', 'sound', PHONE)
await shoot(heard, 'own-voice-sound-phone', '.sound-line:last-child')
await heard.context().close()
ok('a clip that speaks for itself: said so beside its line, its own voice in the animatic; and a phone')

// ---- A line changed in Sound & voice: its clip is out at once and after the build, and the film says so before it is made.
await make('voice.mjs', '.storyboard/words', '--round', '1')
await make('clip.mjs', '.storyboard/words', '--round', '1', '--shot', 'A-stop--answer')
page = await open('words', 'sound')
assert.equal(await page.evaluate(() => clipToPlay(BOARD.shots['A-stop--answer'])?.file), 'answer-clip-1.mp4')
const line = page.locator('.sound-line[data-shot="A-stop--answer"] [data-words="line"][contenteditable]')
await line.click()
assert.match(await words(page.locator('.sound-line[data-shot="A-stop--answer"] .words-under')), /this shot's clip/)
await page.keyboard.press('ControlOrMeta+A')
await page.keyboard.type('From the last stop of all.')
await page.keyboard.press('Enter')
const out = () => { const shot = BOARD.shots['A-stop--answer']; return shot.vo === 'From the last stop of all.' && !clipToPlay(shot) && shot.clips[0].odd === 'older words' }
await page.waitForFunction(out)
await page.waitForFunction(() => !wordsMoved() && document.body.dataset.ready === 'true', null, { timeout: 40000 })
assert.ok(await page.evaluate(out), 'and once the round is built')
assert.ok((await page.evaluate(() => filmMissing(currentBoard()))).some(text => /^Shot 3's clip is out, older words, so it shows its start picture$/.test(text)))
await page.evaluate(() => openShotMake('A-stop--answer'))
await page.getByText('older words', { exact: false }).first().waitFor()
await shoot(page, 'older-words-desktop', '.board-step[data-own="A-stop--answer"]')
await page.context().close()
ok('a line changed in the studio puts its clip out at once, and the film says so before it is made')

// ---- Every line said in its clip.
node('pick-model.mjs', '.storyboard/ugc', '--round', '1', '--step', 'speaking', '--model', 'google/veo3.1/image-to-video')
for (const [name, options] of [['desktop', DESKTOP], ['phone', PHONE]]) {
  const ugc = await open('ugc', 'sound', options)
  assert.match(await words(ugc.locator('#sound-voice')), /Every line is said in its clip, so there is no voice-over to make\./)
  assert.equal(await ugc.locator('#sound-voice .board-main').count(), 0)
  await shoot(ugc, `no-voice-over-${name}`)
  await ugc.context().close()
}
ok('a UGC video whose clips say every line has no voice-over to make')

assert.deepEqual(errors, [])
await browser.close()
await mock.close()
