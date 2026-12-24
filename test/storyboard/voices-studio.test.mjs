// The voices of a drama in the studio (voices.js), with serve.mjs, the fake Atlas and a silent browser: who
// says each line in the Script step; the card's row for each person; one press for all their voices, at the
// sum of their prices; Again and the takes of one; Change voice, with a sample of each and nothing paid when
// it opens; a note on one line of a talk; the free draft voices, apart from each other; the shot's words in
// the board; Ready to post with no film; and a phone. voices.test.mjs has the takes and the scene
// themselves. storyboard.test.mjs runs it.
// Run: node test/storyboard/voices-studio.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { lateBus, VOICES } from './late-bus.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/storyboard/scripts')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-voices-studio-'))
const lab = join(repo, '.storyboard/late-bus')
const mock = await startMediaMock({ audio: VOICES.Sulafat.audio })
mock.state.voices = VOICES
const LOG = join(repo, 'reads.jsonl')
writeFileSync(LOG, '')
const added = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none', PRONTEND_ALIGNER: 'none', PRONTEND_DRAFT_VOICE: join(here, 'draft-voice-fake.mjs'), DRAFT_LOG: LOG }
const asked = () => mock.requests.filter(request => request.path === '/api/v1/model/generateAudio').map(request => JSON.parse(request.body).voice).filter(Boolean)
lateBus(lab, { frames: true })
execFileSync(process.execPath, [join(scripts, 'round.mjs'), '.storyboard/late-bus/round-1'], { cwd: repo, env: { ...process.env, ...added } })
await startStudio(added)

const browser = await launchChromium()
const errors = []
const DESKTOP = { viewport: { width: 1280, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(view, options = DESKTOP) {
  const context = await browser.newContext({ ...options, reducedMotion: 'reduce' })
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${pathToFileURL(join(lab, 'round-1.html')).href}#b=${view}`)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
async function shoot(page, name, at = null) {
  if (!shotsDir) return
  await page.locator('#toast').waitFor({ state: 'hidden' })
  if (at) await page.locator(at).first().evaluate(node => node.scrollIntoView())
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(shotsDir, `${name}.png`) })
}
const words = locator => locator.evaluate(node => node.innerText.replace(/\s+/g, ' ').trim())
const person = (page, id) => page.locator(`.voice-person[data-speaker="${id}"]`)
const press = (page, id, label) => person(page, id).getByRole('button', { name: label }).click()
const settled = async (page, check, value) => {
  await page.waitForFunction(check, value, { timeout: 40000 })
  await page.waitForFunction(() => document.body.dataset.ready === 'true' && !boardBusy() && document.querySelector('.voice-person'))
}
const cost = text => Number(/\$([\d.]+)/.exec(text)[1])

// ---- The script and the card with nothing made; the draft voices land in the open page.
const page = await open('sound')
await page.waitForFunction(() => BOARD_LABELS.every(label => BOARD.shots[label].draft))
const read = readFileSync(LOG, 'utf8').trim().split('\n').flatMap(line => JSON.parse(line).texts)
assert.deepEqual([...read].sort(), ['I ran here. From the wrong stop.', 'The last bus was late. Then it came.', 'You are late again. From where?'], 'one free read a person')
assert.equal(new Set(await page.evaluate(() => BOARD.boards[0].speakers.map(speaker => speaker.tone))).size, 3, 'each draft voice apart from the others')
assert.deepEqual(await page.locator('.voice-person').evaluateAll(rows => rows.map(row => [row.querySelector('.voice-name').textContent, row.querySelector('.voice-sounds').textContent])), [['Narrator', 'Warm, higher voice'], ['Mara', 'Firm, higher voice'], ['Ben', 'Gravelly, lower voice']])
assert.deepEqual(await page.locator('.sound-line').evaluateAll(rows => rows.map(row => row.querySelector('.voice-says').firstChild.textContent)), ['Narrator', 'Mara', 'Ben', 'Mara', 'Ben', 'Narrator'])
assert.equal(await page.locator('#sound-voice .board-main').count(), 1, 'one main button')
await shoot(page, 'sound-none-1280')
await press(page, 'ben', 'Change voice')
assert.equal(await page.locator('.voice-tile').count(), 30)
assert.equal(await page.locator('.voice-tile .music-play').count(), 30, 'a sample of each')
assert.equal(await words(page.locator('.voice-tile', { hasText: 'Mara has it' })).then(text => text.replace(/\W+/g, ' ').trim()), 'Firm Mara has it')
await page.locator('.voice-tile', { hasText: 'Charon' }).locator('.music-play').click()
await page.waitForFunction(() => !voAudio.paused && voAudio.currentTime > 0.05)
await page.locator('.voice-tile', { hasText: 'Charon' }).locator('.music-play').click()
await shoot(page, 'change-voice-1280')
await press(page, 'ben', 'Change voice')
assert.deepEqual(asked(), [], 'nothing paid')
await page.keyboard.press('v')
const talk = page.locator('.beats-line')
assert.deepEqual(await talk.evaluateAll(lines => lines.map(line => line.querySelector('.beats-who').firstChild.textContent)), ['Narrator', 'Mara', 'Ben', 'Mara', 'Ben', 'Narrator'])
await shoot(page, 'script-1280')
await page.keyboard.press('j')
ok('the script names who says each line; the card has a row for each person, free draft voices apart from each other, and 30 voices with a sample of each, for nothing')

// ---- One press for all of them, at the sum.
assert.match(await words(page.locator('#voice-make')), /^Make the voices · \$0\.0\d+$/)
const sum = cost(await words(page.locator('#voice-make')))
await page.click('#voice-make')
await settled(page, () => BOARD.boards[0].take)
assert.deepEqual(asked().sort(), ['Algenib', 'Kore', 'Sulafat'])
assert.equal(await page.locator('#voice-make').count(), 0, 'nothing left to make')
const again = await Promise.all(['narrator', 'mara', 'ben'].map(id => words(person(page, id).locator('.voice-buttons button').last())))
assert.ok(again.every(text => /^Again · \$/.test(text)), again.join())
assert.ok(Math.abs(again.reduce((total, text) => total + cost(text), 0) - sum) < 0.004, 'the button was the sum of the three')
assert.equal(await page.locator('.sound-line button.board-round').count(), 6, 'each line can be heard')
await page.locator('.sound-line button.board-round').nth(2).click()
await page.waitForFunction(() => !voAudio.paused && /voice\/ben-take1-talk-2\.mp3$/.test(voAudio.src))
await shoot(page, 'sound-made-1280')
await shoot(page, 'sound-lines-1280', '.voice-lines')
// The film plays the scene.
await page.evaluate(() => { stopVoice(); seek(currentBoard(), 0) })
await page.click('#board-play')
await page.waitForFunction(() => [...lineAudio.entries()].some(([src, audio]) => src.includes('scene-') && !audio.paused && audio.currentTime > 0.2))
await page.click('#board-play')
ok('one press makes the three voices for the sum on the button; every line can be heard alone, and the film plays the scene')

// ---- Again for one, their takes, and another voice.
await press(page, 'mara', /again/)
await settled(page, () => BOARD.boards[0].speakers[1].takes.length === 2)
assert.deepEqual(asked().slice(3), ['Kore'])
await press(page, 'mara', '2 takes')
await shoot(page, 'takes-1280')
await person(page, 'mara').getByRole('button', { name: /Use/ }).last().click()
await settled(page, () => BOARD.boards[0].speakers[1].take.endsWith('mara-take-1.mp3'))
await press(page, 'ben', 'Change voice')
await page.locator('.voice-tile', { hasText: 'Charon' }).locator('.music-use').click()
await settled(page, () => BOARD.boards[0].speakers[2].voice === 'Charon')
assert.match(readFileSync(join(lab, 'brief.md'), 'utf8'), /^Voice name Ben: Charon$/m)
assert.equal(await words(page.locator('#sound-voice .make-pill')), 'New voice')
assert.match(await words(page.locator('#voice-make')), /^Make Ben's voice · \$/)
assert.equal(asked().length, 4, 'a pick and a new voice are free')
await shoot(page, 'new-voice-1280')
ok('Again reads one person; a pick among their takes and a new voice are free, and the button then makes that one voice')

// ---- A note on one line of the talk.
await page.locator('.sound-line .music-note').nth(2).click()
await page.locator('.sound-line .prompt-note textarea').fill('Softer.')
await page.keyboard.press('Enter')
const message = await page.evaluate(() => agentMessage(unsentNotes()))
assert.match(message, /Shot 2 \(The talk\) · line 2, Ben: Softer\.\n {2}Field: "lines\[1\]\.vo" of shot talk/)
await page.context().close()
ok('a note on one line of a talk names its speaker and its field')

// ---- The board, and Ready to post with no film: no triangle where nothing plays.
const board = await open('board')
await board.keyboard.press('ArrowDown')
assert.match(await words(board.locator('body')), /They say Mara: You are late again\. Ben: I ran here\. Mara: From where\?/)
await shoot(board, 'board-talk-1280')
await board.context().close()
for (const [size, options] of [['1280', DESKTOP], ['phone', PHONE]]) {
  const ready = await open('export', options)
  await ready.locator('.post-empty').first().waitFor()
  assert.equal(await ready.locator('.post-play').count(), 0)
  await shoot(ready, `ready-no-film-${size}`, '.post-picture')
  await ready.context().close()
}
ok('the board says who speaks; Ready to post shows no play triangle before there is a film')

// ---- A phone.
const phone = await open('sound', PHONE)
await shoot(phone, 'sound-phone')
await press(phone, 'mara', 'Change voice')
assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no sideways scroll')
const small = await phone.locator('#sound-voice button:visible, #sound-voice select:visible').evaluateAll(all => all.filter(each => each.getBoundingClientRect().height < 43.5 || each.getBoundingClientRect().width < 43.5).map(each => `${each.className} ${each.textContent}`))
assert.deepEqual(small, [], 'every target 44 px')
await shoot(phone, 'change-voice-phone', '.voice-list')
await shoot(phone, 'sound-lines-phone', '.voice-lines')
await phone.context().close()
if (shotsDir) {
  const script = await open('script', PHONE)
  await shoot(script, 'script-phone', '.beats-line[data-prompt="vo-0"]')
  await script.context().close()
}
ok('on a phone: nothing off the side, every target 44 px')

await browser.close()
await mock.close()
assert.deepEqual(errors, [], 'no page errors')
