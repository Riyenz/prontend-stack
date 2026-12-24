// The words the user changes in the studio (words.mjs, words-build.mjs, words.js), with serve.mjs, the fake
// Atlas and a script in place of the draft voice's model. The record first, with no page: one line of a
// solo and of a talk; a spelling kept; Undo; a locked shot, a board half written, a line gone; an agent
// building from an older copy, in the same round and the next. Then the studio on the made-up Leafy reel
// and late-bus drama: Enter, Esc and a click away; the fit while typing; the draft of the new words, and
// the old audio never; a headline; « Said as »; a paid voice out of date for its own speaker alone;
// Approve script's list; what a later step says it affects; a note in place of a change; a save that
// fails; a page with no studio; a phone at the studio's address. storyboard.test.mjs runs it.
// Run: node test/storyboard/words.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { readLabs, readToken } from '../../skills/design-loop/scripts/labs.mjs'
import { carrySay, changeWords, toldWords, undoWords, wordsShown } from '../../skills/storyboard/scripts/words.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { lateBus, VOICES } from './late-bus.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/storyboard/scripts')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-words-'))
const folder = name => join(repo, '.storyboard', name)
const mock = await startMediaMock({ audio: VOICES.Sulafat.audio })
mock.state.voices = VOICES
const [LOG, HOLD] = ['reads.jsonl', 'hold'].map(name => join(repo, name))
writeFileSync(LOG, '')
const added = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none', PRONTEND_ALIGNER: 'none', PRONTEND_DRAFT_VOICE: join(here, 'draft-voice-fake.mjs'), DRAFT_LOG: LOG, DRAFT_HOLD: HOLD }
const env = { ...process.env, ...added }
const paid = () => mock.requests.filter(request => /generate/.test(request.path)).length
const readJson = file => JSON.parse(readFileSync(file, 'utf8'))
const boardFile = (name, round, variant) => join(folder(name), round, `${variant}.board.json`)
const shotsIn = (name, round = 'round-1', variant = 'A-water') => { const data = readJson(boardFile(name, round, variant)); return data.shots }
const setBoard = (name, round, variant, change) => { const data = readJson(boardFile(name, round, variant)); change(data); writeFileSync(boardFile(name, round, variant), JSON.stringify(data, null, 2)) }
const build = (name, round = 'round-1', extra = {}) => execFileSync(process.execPath, [join(scripts, 'round.mjs'), `.storyboard/${name}/${round}`], { cwd: repo, env: { ...env, ...extra }, encoding: 'utf8' })
const built = (name, round = 'round-1') => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(folder(name), `${round}.html`), 'utf8'))[1])
const quiet = { PRONTEND_DRAFT_VOICE: 'none' }
function leafy(name, from = 'round-1') {
  cpSync(join(here, 'beats', from), join(folder(name), 'round-1'), { recursive: true })
  cpSync(join(here, 'beats/brief.md'), join(folder(name), 'brief.md'))
  cpSync(join(here, 'beats/captions.json'), join(folder(name), 'captions.json'))
}
const change = (name, shot, text, rest = {}) => changeWords(folder(name), { round: 'round-1', variant: 'A-water', shot, k: 0, what: 'line', text, before: '', ...rest })
const refused = (status, act) => assert.throws(act, error => error.status === status, `refused with ${status}`)

// ---- The record.
const SAY = { say: [{ word: '$3.99', spoken: 'three ninety-nine' }] }
assert.equal(carrySay('Get Leafy now.', 'Get Lee-fee now.', 'Try Leafy today.', SAY), 'Try Lee-fee today.', 'a spelling still in the line stays')
assert.equal(carrySay('Get Leafy now.', 'Get Lee-fee now.', 'Try it today.', SAY), '', 'and goes with its word')

leafy('record')
build('record', 'round-1', quiet)
const before = shotsIn('record')
change('record', 'logo', '  Say hi to\nLeafy.  ')
assert.deepEqual(shotsIn('record').map(shot => shot.vo), before.map(shot => shot.id === 'logo' ? 'Say hi to Leafy.' : shot.vo), 'one line, and no other')
assert.deepEqual(shotsIn('record').map(({ vo: _vo, ...rest }) => rest), before.map(({ vo: _vo, ...rest }) => rest), 'nothing else of any shot')
change('record', 'logo', 'Hello, Leafy.')
let [edit] = wordsShown(folder('record'), 'round-1')
assert.deepEqual([edit.was.vo, edit.before.vo, edit.now.vo, edit.unsent], ['Meet Leafy.', 'Say hi to Leafy.', 'Hello, Leafy.', true])
undoWords(folder('record'), edit.id)
assert.equal(shotsIn('record')[1].vo, 'Say hi to Leafy.')
undoWords(folder('record'), edit.id)
assert.equal(shotsIn('record')[1].vo, 'Meet Leafy.')
;[edit] = wordsShown(folder('record'), 'round-1')
assert.deepEqual([edit.before, edit.unsent], [null, false], 'back as it was: nothing to undo or to send')
refused(409, () => undoWords(folder('record'), edit.id))
change('record', 'end', 'get LEAF-y at leafy dot app', { what: 'said' })
assert.equal(shotsIn('record')[4].say, 'get LEAF-y at leafy dot app')
change('record', 'end', '', { what: 'said' })
assert.equal('say' in shotsIn('record')[4], false, 'an empty one goes back to the words')
change('record', 'water', 'Tap once. Done.', { what: 'headline' })
assert.deepEqual([shotsIn('record')[3].super, shotsIn('record')[3].accent, shotsIn('record')[3].headlines[0]], ['Tap once. Done.', 'Done', 'Tap once. Done.'], 'its accent word is still in it')
change('record', 'water', 'One tap', { what: 'headline' })
assert.equal('accent' in shotsIn('record')[3], false)
refused(400, () => change('record', 'logo', '   '))
refused(400, () => change('record', 'logo', 'word '.repeat(300)))
refused(404, () => change('record', 'logo', 'Hi.', { variant: '../A-water' }))
refused(409, () => change('record', 'gone', 'Hi.'))
setBoard('record', 'round-1', 'A-water', (board) => { board.shots[0].approved = true })
refused(423, () => change('record', 'hook', 'Hi.'))
setBoard('record', 'round-1', 'A-water', (board) => { delete board.shots[0].approved })
const whole = readFileSync(boardFile('record', 'round-1', 'A-water'), 'utf8')
writeFileSync(boardFile('record', 'round-1', 'A-water'), whole.slice(0, 400))
refused(503, () => change('record', 'logo', 'Hi.'))
assert.equal(readFileSync(boardFile('record', 'round-1', 'A-water'), 'utf8'), whole.slice(0, 400), 'a board half written is left alone')
writeFileSync(boardFile('record', 'round-1', 'A-water'), whole)
ok('one line, said-as or headline changes and nothing else, with its spelling and accent; Undo goes back step by step; a locked shot, a line gone and a board half written are refused')

lateBus(folder('bus'), {})
build('bus', 'round-1', quiet)
const talk = () => shotsIn('bus', 'round-1', 'A-stop')[1].lines
changeWords(folder('bus'), { round: 'round-1', variant: 'A-stop', shot: 'talk', k: 1, what: 'line', text: 'I ran all the way.', before: 'I ran here.' })
assert.deepEqual(talk(), [{ speaker: 'mara', vo: 'You are late again.' }, { speaker: 'Ben', vo: 'I ran all the way.' }, { speaker: 'mara', vo: 'From where?', pause: 1.2 }])
ok('in a talk one line changes, and who says it and the pauses stay')

// ---- An agent at work on a copy from before.
leafy('agent')
build('agent', 'round-1', quiet)
const old = readFileSync(boardFile('agent', 'round-1', 'A-water'), 'utf8')
cpSync(join(folder('agent'), 'round-1'), join(folder('agent'), 'round-2'), { recursive: true })
change('agent', 'logo', 'Hello, Leafy.')
writeFileSync(boardFile('agent', 'round-1', 'A-water'), old)
assert.match(build('agent', 'round-1', quiet), /words: the user changed shot logo's line in the studio, "Meet Leafy\." → "Hello, Leafy\."/)
assert.equal(shotsIn('agent')[1].vo, 'Hello, Leafy.', 'back in the round it was changed in')
setBoard('agent', 'round-2', 'A-water', (board) => { board.shots[0].caption = 'Thirsty?' })
assert.match(build('agent', 'round-2', quiet), /shot logo's line/)
assert.deepEqual([shotsIn('agent', 'round-2')[1].vo, shotsIn('agent', 'round-2')[0].caption], ['Hello, Leafy.', 'Thirsty?'], 'in the round begun before the change too, beside the agent\'s own work')
assert.equal(built('agent', 'round-2').shots['A-water--logo'].vo, 'Hello, Leafy.')
setBoard('agent', 'round-2', 'A-water', (board) => { board.shots[1].vo = 'Leafy is here.' })
assert.doesNotMatch(build('agent', 'round-2', quiet), /words:/)
assert.equal(shotsIn('agent', 'round-2')[1].vo, 'Leafy is here.', 'told once, what the agent writes later is meant')
assert.equal(change('agent', 'hook', 'Dry again?', { before: 'Forgot to water again?' }), 'round-2', 'a change on the page of round 1 goes into the newest, which still says those words')
assert.deepEqual([shotsIn('agent')[0].vo, shotsIn('agent', 'round-2')[0].vo], ['Forgot to water again?', 'Dry again?'])
refused(409, () => change('agent', 'logo', 'Hi.', { before: 'Hello, Leafy.' }))
assert.equal(wordsShown(folder('agent'), 'round-2').filter(each => each.unsent).length, 1)
toldWords(folder('agent'), Date.now() + 1000)
assert.equal(wordsShown(folder('agent'), 'round-2').filter(each => each.unsent).length, 0)
ok('an agent building from an older copy never writes over the change, in its round or the next, and is told once')

// ---- The studio.
await startStudio(added)
const browser = await launchChromium()
const errors = []
const DESKTOP = { viewport: { width: 1280, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const fileUrl = (name, round = 'round-1') => pathToFileURL(join(folder(name), `${round}.html`)).href
async function open(url, options = DESKTOP) {
  const context = await browser.newContext({ ...options, reducedMotion: 'reduce' })
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror', (error) => {
    console.error(`page error: ${error.stack}`)
    errors.push(error.message)
  })
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
async function shoot(page, name, at = null) {
  if (!shotsDir) return
  if (at) await page.locator(at).first().evaluate(node => node.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shotsDir, `${name}.png`) })
}
const drafted = page => page.waitForFunction(() => BOARD_LABELS.every(label => BOARD.shots[label].draft || BOARD.shots[label].voice))
const inShot = (page, id) => page.locator(`.beats-shot[data-shot$="--${id}"]`)
const lineOf = (page, id, at = 0) => inShot(page, id).locator('[data-words="line"]').nth(at)
const type = async (page, words, text) => { await words.click(); await page.keyboard.press('ControlOrMeta+A'); await page.keyboard.type(text) }
const text = async locator => (await locator.textContent()).replace(/\s+/g, ' ').trim()
const sounds = page => page.evaluate(() => voAudio.paused ? null : voAudio.src.split('/').pop())
const rest = page => page.waitForTimeout(150)
const saved = async (page) => { await page.waitForFunction(() => !wordsBusy()); await rest(page) }
const unbuilt = async (page) => { await page.waitForFunction(() => !wordsMoved() && !wordsBusy()); await rest(page) }

leafy('reel')
build('reel')
const page = await open(`${fileUrl('reel')}#b=script`)
await page.evaluate(() => { window.samePage = true })
await drafted(page)
const oldDraft = await page.evaluate(() => BOARD.shots['A-water--logo'].draft.src.split('/').pop())
assert.equal(await inShot(page, 'logo').locator('.words-play').count(), 1, 'the line has its own ▶')
await shoot(page, 'script-1280')
await lineOf(page, 'logo').click()
assert.match(await text(inShot(page, 'logo').locator('.words-under .board-fit')), /^Fits: /)
await type(page, lineOf(page, 'logo'), 'Meet Leafy, the little plant app that never lets a fern go dry again.')
assert.match(await text(inShot(page, 'logo').locator('.words-under .board-fit')), /^The line runs 4\.1 s past this shot\. 5\.6 s for the shot's 1\.5 s\. Cut words/)
assert.equal(await inShot(page, 'logo').locator('.words-play').isDisabled(), true, 'the old words are not to be heard for these')
await shoot(page, 'typing-too-long-1280')
await page.keyboard.press('Escape')
assert.equal(await text(lineOf(page, 'logo')), 'Meet Leafy.', 'Esc puts it back')
assert.equal(existsSync(join(folder('reel'), 'words.json')), false, 'and nothing was saved')

writeFileSync(HOLD, '')
await inShot(page, 'logo').locator('.words-play').click()
await page.waitForFunction(() => !voAudio.paused)
await type(page, lineOf(page, 'logo'), 'Say hi to Leafy.')
await page.keyboard.press('Enter')
await saved(page)
assert.equal(shotsIn('reel')[1].vo, 'Say hi to Leafy.', 'in the round\'s board file')
assert.equal(await sounds(page), null, 'the old line stops')
assert.equal(await page.evaluate(() => lineSound(BOARD.shots['A-water--logo'], 0)), null)
await inShot(page, 'logo').locator('.words-making').waitFor()
assert.equal(await inShot(page, 'logo').locator('.words-play').isDisabled(), true)
assert.match(await text(inShot(page, 'logo').locator('.words-was')), /^Was “Meet Leafy\.” Undo$/)
assert.equal(await inShot(page, 'water').locator('.words-play').isDisabled(), false, 'the other lines can be heard meanwhile')
await shoot(page, 'saved-making-1280')
rmSync(HOLD)
await unbuilt(page)
await drafted(page)
assert.equal(await page.evaluate(() => window.samePage), true, 'with no reload')
await inShot(page, 'logo').locator('.words-play').click()
await page.waitForFunction(() => !voAudio.paused && voAudio.currentTime > 0.05)
const newDraft = await sounds(page)
assert.ok(newDraft !== oldDraft && built('reel').shots['A-water--logo'].draft.src.endsWith(newDraft), 'the new words, in the free draft voice')
assert.ok(readFileSync(LOG, 'utf8').trim().split('\n').at(-1).includes('Say hi to Leafy.'))
await shoot(page, 'saved-ready-1280')
await inShot(page, 'logo').getByRole('button', { name: 'Undo' }).click()
await unbuilt(page)
await page.waitForFunction(() => BOARD.shots['A-water--logo'].draft)
assert.deepEqual([shotsIn('reel')[1].vo, await text(lineOf(page, 'logo')), await inShot(page, 'logo').locator('.words-was').count()], ['Meet Leafy.', 'Meet Leafy.', 0])
assert.equal(await page.evaluate(() => BOARD.shots['A-water--logo'].draft.src.split('/').pop()), oldDraft, 'its first draft again, not read twice')
ok('a line is changed in the table: the fit while it is typed, Esc and Enter, the draft of the new words in the open page, the old one never, and Undo')

// A click away saves, and the button clicked still does its work.
await type(page, lineOf(page, 'logo'), 'Hello, Leafy.')
await inShot(page, 'water').locator('.words-play').click()
await page.waitForFunction(() => !voAudio.paused)
await saved(page)
assert.equal(shotsIn('reel')[1].vo, 'Hello, Leafy.')
// The headline, and how a line is said.
const headline = inShot(page, 'water').locator('[data-words="headline"]')
await type(page, headline, 'Tap once. Done.')
await shoot(page, 'typing-headline-1280')
await page.keyboard.press('Enter')
await saved(page)
assert.equal(shotsIn('reel')[3].super, 'Tap once. Done.')
assert.equal(await text(headline.locator('.beats-accent')), 'Done')
assert.equal(await text(inShot(page, 'end').locator('.beats-said')), 'Said as: Get Leafy at leafy dot app for three ninety-nine a month.')
await type(page, inShot(page, 'end').locator('[data-words="said"]'), 'Get Lee-fee at leafy dot app for three ninety-nine.')
await shoot(page, 'typing-said-1280')
await page.keyboard.press('Enter')
await saved(page)
assert.deepEqual([shotsIn('reel')[4].say, shotsIn('reel')[4].vo], ['Get Lee-fee at leafy dot app for three ninety-nine.', 'Get Leafy at leafy.app for $3.99 a month.'])
await lineOf(page, 'hook').click()
await inShot(page, 'hook').getByRole('button', { name: 'Change how it is said' }).click()
await page.keyboard.press('ControlOrMeta+A')
await page.keyboard.type('Forgot to water AGAIN?')
await page.keyboard.press('Enter')
await saved(page)
assert.equal(shotsIn('reel')[0].say, 'Forgot to water AGAIN?')
// A note in place of a change.
await lineOf(page, 'remind').click()
await inShot(page, 'remind').getByRole('button', { name: 'Leave a note instead' }).click()
await page.locator('.prompt-note textarea').fill('Shorter, please.')
await page.keyboard.press('Enter')
assert.deepEqual(await page.evaluate(() => notes.pins.map(pin => [pin.prompt, pin.text])), [['vo', 'Shorter, please.']])
await unbuilt(page)
await page.evaluate(() => setView('script'))
await shoot(page, 'script-changed-1280')
ok('a click away saves; a headline keeps its accent; how a line is said is changed apart from its words; a note can still be left')

// ---- What the agent is sent.
await page.evaluate(() => { window.sent = null; deliver = async (message) => { window.sent = message } })
await page.keyboard.press('f')
await page.locator('#final-notes:not([hidden])').waitFor()
assert.equal(await text(page.locator('#final-notes')), '5 new changes go with it.')
await shoot(page, 'approve-1280')
await page.click('#final-confirm')
await page.waitForFunction(() => window.sent)
const message = await page.evaluate(() => window.sent)
assert.match(message, /Approve script: round-1/)
for (const line of ['- Shot 2, id logo, narrator line: “Meet Leafy.” → “Hello, Leafy.”', '- Shot 4, id water, headline: “One tap. Done.” → “Tap once. Done.”', '- Shot 5, id end, narrator line, said as: “Get Leafy at leafy dot app for three ninety-nine a month.” → “Get Lee-fee at leafy dot app for three ninety-nine.”', '- Shot 1, id hook, narrator line, said as: “Forgot to water again?” → “Forgot to water AGAIN?”']) assert.ok(message.includes(line), `${line}\n${message}`)
assert.match(message, /Keep each word for word/)
assert.equal(await page.evaluate(() => unsentWords().length), 0)
await page.context().close()
ok('Approve script sends each change, line by line, once')

// ---- A save that fails keeps the words; a page with no studio makes it a note.
const lost = await open(`${fileUrl('reel')}#b=script`)
await lost.route(/\/words\?/, route => route.abort())
await type(lost, lineOf(lost, 'water'), 'Tap it, done.')
await lost.keyboard.press('Enter')
await lost.locator('.words-lost').waitFor()
assert.equal(await text(lineOf(lost, 'water')), 'Tap it, done.')
assert.equal(shotsIn('reel')[3].vo, 'One tap marks it done.')
await shoot(lost, 'not-saved-1280', '.words-lost')
await lost.unrouteAll()
await lost.getByRole('button', { name: 'Try again' }).click()
await saved(lost)
assert.equal(shotsIn('reel')[3].vo, 'Tap it, done.')
await lost.context().close()
const alone = await open(`${fileUrl('reel')}#b=script`)
await alone.evaluate(() => { studioServer = null })
await type(alone, lineOf(alone, 'water'), 'No studio here.')
await alone.keyboard.press('Enter')
await alone.waitForFunction(() => notes.pins.length)
assert.deepEqual(await alone.evaluate(() => notes.pins.map(pin => [pin.prompt, pin.text])), [['vo', 'Change it to: “No studio here.”']])
assert.notEqual(shotsIn('reel')[3].vo, 'No studio here.')
await alone.context().close()
ok('a save that fails keeps what was typed, with Try again; with no studio the change is a note')

// ---- Sound & voice with a voice paid for: its own speaker alone is out of date, and nothing is spent.
lateBus(folder('drama'), { frames: true })
build('drama')
const drama = await open(`${fileUrl('drama')}#b=sound`)
await drafted(drama)
await drama.click('#voice-make')
await drama.waitForFunction(() => document.body.dataset.ready === 'true' && BOARD.boards[0].take && !boardBusy() && document.querySelector('.voice-person'))
const spent = paid()
const row = drama.locator('.sound-line').nth(2)
await type(drama, row.locator('[data-words="line"]'), 'I ran all the way here, in the rain.')
await shoot(drama, 'sound-typing-1280', '.sound-line:nth-child(3)')
assert.match(await text(row.locator('.words-under')), /Also changes the voice-over/)
writeFileSync(HOLD, '')
await drama.keyboard.press('Enter')
await saved(drama)
assert.equal(shotsIn('drama', 'round-1', 'A-stop')[1].lines[1].vo, 'I ran all the way here, in the rain.')
assert.deepEqual(await drama.evaluate(() => BOARD.boards[0].speakers.map(speaker => speaker.needs ?? null)), [null, null, 'words'])
assert.equal(await row.locator('.words-play').isDisabled(), true, 'his paid line says other words')
assert.equal(await drama.locator('.sound-line').nth(1).locator('.words-play').isDisabled(), false, 'hers is as it was')
assert.match(await text(drama.locator('#voice-make')), /^Make Ben's voice ?· \$/)
await shoot(drama, 'sound-stale-1280')
rmSync(HOLD)
await drama.waitForFunction(() => document.body.dataset.ready === 'true' && !wordsMoved() && BOARD.shots['A-stop--talk'].lines[1].draft && document.querySelector('.voice-person'), null, { timeout: 40000 })
assert.deepEqual(await drama.evaluate(() => BOARD.boards[0].speakers.map(speaker => speaker.needs ?? null)), [null, null, 'words'])
await drama.locator('.sound-line').nth(2).locator('.words-play').click()
await drama.waitForFunction(() => !voAudio.paused && /draft-voice/.test(voAudio.src))
assert.equal(paid(), spent, 'nothing is paid by a change')
await shoot(drama, 'sound-stale-heard-1280', '.sound-line:nth-child(3)')
await drama.context().close()
ok('in a talk with paid voices one line changes: its speaker alone is out of date, with the price on the one button, its draft is heard, and nothing is spent')

// ---- A later step, and a locked shot.
leafy('later', 'round-2')
setBoard('later', 'round-1', 'A-water', (board) => { board.shots[0].approved = true })
build('later')
const later = await open(`${fileUrl('later')}#b=script`)
await drafted(later)
await lineOf(later, 'hook').click()
assert.match(await text(later.locator('#toast')), /^Shot 1 is locked\. Unlock it to change its words, or leave a note\. Unlock$/)
assert.equal(await lineOf(later, 'hook').getAttribute('contenteditable'), null)
await shoot(later, 'locked-1280')
await lineOf(later, 'remind').click()
assert.match(await text(inShot(later, 'remind').locator('.words-under').first()), /Also changes the subtitles/)
await shoot(later, 'later-1280')
await later.keyboard.press('Escape')
await later.context().close()
ok('past the script a line can still be changed and says what else changes; a locked shot offers Unlock')

// ---- A phone, at the studio's address.
const base = `http://127.0.0.1:${readJson(join(process.env.PRONTEND_CACHE, 'config.json')).port}`
const served = (name, view) => `${base}/${readToken()}/${readLabs().find(item => item.dir.endsWith(`/.storyboard/${name}`)).id}/round-1.html#b=${view}`
const phone = await open(served('reel', 'script'), PHONE)
await drafted(phone)
await lineOf(phone, 'remind').tap()
assert.equal(await phone.locator('.prompt-note').count(), 0, 'a tap on the words edits them')
await phone.keyboard.press('ControlOrMeta+A')
await phone.keyboard.type('It tells you which plant needs water, and when to give it.')
await shoot(phone, 'typing-phone')
const small = await phone.evaluate(() => [...document.querySelectorAll('.words-under button, .words-play')].filter(node => node.checkVisibility()).map(node => node.getBoundingClientRect()).filter(box => box.height < 44).length)
assert.equal(small, 0, 'every target 44 px')
await phone.keyboard.press('Enter')
await saved(phone)
assert.equal(shotsIn('reel')[2].vo, 'It tells you which plant needs water, and when to give it.')
await unbuilt(phone)
await shoot(phone, 'saved-phone', '.words-was')
assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
await phone.context().close()
const heard = await open(served('drama', 'sound'), PHONE)
await heard.locator('.sound-line').nth(2).locator('[data-words="line"]').tap()
await shoot(heard, 'sound-typing-phone', '.sound-line:nth-child(3)')
await heard.context().close()
ok('on a phone, at the studio\'s address, a tap edits and the change is saved')

assert.deepEqual(errors, [])
await browser.close()
mock.close?.()
