// The free draft voice, with serve.mjs and a script in place of its model (draft-voice-fake.mjs), so no
// model is needed, and the fake Atlas, which must be sent nothing. On the 5-shot Leafy reel in
// test/storyboard/beats: a build that waits for nothing; « Making the draft voice… » meanwhile, the film
// playing with no voice of the browser's; the draft in the open page once it is made, each line at its
// shot, with the brief's spellings, read once for the same words; words that change, whose old draft
// never plays; one read at a time; the lengths it gives a board that follows the voice, marked Draft
// timing; no take, no spend, nothing in the hand-off; the paid voice in its place; a read that fails
// and a Mac with no draft voice, where the browser's voice reads in the brief's language; the studio's
// address, as a phone opens it, playing it all with one press. storyboard.test.mjs runs it.
// Run: node test/storyboard/draft.test.mjs [folder for screenshots]
import { ledgerJobs } from '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { readLabs, readToken } from '../../skills/design-loop/scripts/labs.mjs'
import { startStudio } from '../studio.mjs'

// In the whole suite the ledger holds the mock jobs of the tests before.
const sentBefore = ledgerJobs().length

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/storyboard/scripts')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-draft-test-'))
const [LOG, HOLD, FAILS] = ['reads.jsonl', 'hold', 'fails'].map(name => join(repo, name))
writeFileSync(LOG, '')
const added = { PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none', PRONTEND_ALIGNER: 'none', PRONTEND_DRAFT_VOICE: join(here, 'draft-voice-fake.mjs'), DRAFT_LOG: LOG, DRAFT_HOLD: HOLD, DRAFT_FAILS: FAILS }
const quiet = { ...process.env, ...added }
const reads = () => readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
const readJson = file => JSON.parse(readFileSync(file, 'utf8'))
const folder = name => join(repo, '.storyboard', name)
function lab(name, change = text => text) {
  cpSync(join(here, 'beats/round-1'), join(folder(name), 'round-1'), { recursive: true })
  writeFileSync(join(folder(name), 'brief.md'), change(readFileSync(join(here, 'beats/brief.md'), 'utf8')))
}
const build = (name, round = 'round-1', env = quiet) => execFileSync(process.execPath, [join(scripts, 'round.mjs'), `.storyboard/${name}/${round}`], { cwd: repo, env, encoding: 'utf8' })
const built = (name, round = 'round-1') => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(folder(name), `${round}.html`), 'utf8'))[1])
function setBoard(name, round, change) {
  const file = join(folder(name), round, 'A-water.board.json')
  const board = readJson(file)
  change(board)
  writeFileSync(file, JSON.stringify(board, null, 2))
}
async function until(what, check) {
  for (const end = Date.now() + 20000; !await check(); await new Promise(done => setTimeout(done, 50))) if (Date.now() > end) assert.fail(`not in 20 s: ${what}`)
}
const jobOver = (name, round = 'round-1') => until(`${name}'s draft is over`, () => !existsSync(join(folder(name), 'draft-voice', `${round}.job`)))

let studio = await startStudio(added)
const browser = await launchChromium()
const errors = []
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(url, options = DESKTOP) {
  const context = await browser.newContext({ ...options, reducedMotion: 'reduce' })
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const fileUrl = (name, round = 'round-1') => pathToFileURL(join(folder(name), `${round}.html`)).href
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
const state = page => page.locator('.board-draft')
const drafts = page => page.evaluate(() => BOARD_LABELS.map(label => BOARD.shots[label]).map(shot => shot.draft?.src ?? null))
const said = page => page.evaluate(() => speechSynthesis.said.map(line => [line.text, line.lang ?? '']))
const LINES = ['Forgot to water again?', 'Meet Leafy.', 'It tells you which plant is thirsty, and when.', 'One tap marks it done.', 'Get Leafy at leafy dot app for three ninety-nine a month.']

// ---- A script round: the build and the page wait for nothing, and the draft lands in the open page.
writeFileSync(HOLD, '')
lab('reel')
const started = Date.now()
build('reel')
assert.ok(Date.now() - started < 15000 && existsSync(join(folder('reel'), 'round-1.html')), 'built while the draft is still being read')
assert.deepEqual(await built('reel').boards[0].takes, [])
const page = await open(fileUrl('reel'))
await page.evaluate(() => { window.samePage = true })
await state(page).waitFor()
assert.equal(await state(page).textContent(), 'Making the draft voice…')
await shoot(page, 'draft-making-1440.png')
await page.click('#board-play')
await page.waitForFunction(() => playhead > 0.6)
assert.deepEqual([await page.locator('.board-subs').textContent() !== '' || await page.locator('.board-caption').textContent() !== '', await said(page)], [true, []], 'it plays with its captions, and nothing speaks')
await page.click('#board-play')
rmSync(HOLD)
await page.waitForFunction(() => BOARD_LABELS.every(label => BOARD.shots[label].draft), null, { timeout: 20000 })
await state(page).waitFor({ state: 'detached' })
assert.equal(await page.evaluate(() => window.samePage), true, 'with no reload')
await jobOver('reel')
assert.deepEqual(reads().map(read => read.texts), [[LINES.join(' ')]], 'one read of every line, spelled as the brief says')
assert.equal(await page.locator('.board-timing').textContent(), 'Draft voice')
await shoot(page, 'draft-ready-1440.png')
// Each line sounds at its shot, from its own cut.
const cuts = await drafts(page)
assert.ok(cuts.every(src => /^draft-voice\/[\w-]+\.mp3$/.test(src)) && new Set(cuts).size === 5, JSON.stringify(cuts))
await page.evaluate(() => { seek(currentBoard(), 0) })
await page.click('#board-play')
const sounding = src => page.waitForFunction(file => { const audio = lineAudio.get(file); return audio && !audio.paused && audio.currentTime > 0.05 }, src, { timeout: 10000 })
await sounding(cuts[0])
await sounding(cuts[1])
assert.ok(await page.evaluate(() => Math.abs(playhead - BOARD.shots[BOARD_LABELS[1]].in) < 1), 'the second line at its shot')
await page.click('#board-play')
assert.deepEqual(await said(page), [], 'the browser\'s voice never reads')
assert.deepEqual(built('reel').shots[Object.keys(built('reel').shots)[0]].duration, 3, 'a script\'s lengths stay as written')
ok('a script round: built and opened with no wait, « Making the draft voice… » while it plays with its captions; the draft lands in the open page with no reload, one read of every line in the brief\'s spellings, each line at its shot')

// ---- The same words are never read twice; changed words never play the old draft.
build('reel')
await jobOver('reel')
assert.equal(reads().length, 1, 'the same words: nothing is read')
writeFileSync(HOLD, '')
setBoard('reel', 'round-1', (board) => { board.shots[1].vo = 'This is Leafy, hello.' })
build('reel')
const changed = await open(fileUrl('reel'))
await state(changed).waitFor()
assert.deepEqual(await drafts(changed), [null, null, null, null, null], 'the old draft is gone at once')
assert.deepEqual(await changed.evaluate((old) => { startPlaying(); const plan = playing.voice.starts.map(start => start.audio.src); stopPlaying(); return plan.filter(src => old.some(file => src.endsWith(file))) }, cuts), [], 'and never plays')
rmSync(HOLD)
await changed.waitForFunction(() => BOARD_LABELS.every(label => BOARD.shots[label].draft), null, { timeout: 20000 })
await jobOver('reel')
assert.equal(reads().length, 2)
assert.ok(reads()[1].texts[0].includes('This is Leafy, hello.'))
assert.ok((await drafts(changed)).every(src => !cuts.includes(src)), 'new cuts')
await changed.context().close()
ok('the same words are read once; with a word changed the old draft goes at once and the new one is read')

// ---- One at a time on this Mac: two films built together read one after the other.
for (const name of ['one', 'two']) lab(name)
setBoard('one', 'round-1', (board) => { board.shots[0].vo = 'First film.' })
setBoard('two', 'round-1', (board) => { board.shots[0].vo = 'Second film.' })
writeFileSync(HOLD, '')
build('one')
build('two')
await new Promise(done => setTimeout(done, 700))
rmSync(HOLD)
await Promise.all([jobOver('one'), jobOver('two')])
const [a, b] = reads().slice(-2).sort((x, y) => x.from - y.from)
assert.equal(reads().length, 4)
assert.ok(b.from >= a.to, `one after the other: ${JSON.stringify([a, b])}`)
ok('two films built together are read one after the other')

// ---- Where the voice sets the lengths, the draft does until there is a take, and says so.
cpSync(join(folder('reel'), 'round-1'), join(folder('reel'), 'round-2'), { recursive: true })
setBoard('reel', 'round-2', (board) => { board.script = 'approved' })
build('reel', 'round-2')
await jobOver('reel', 'round-2')
const sound = built('reel', 'round-2')
const shots = Object.values(sound.shots)
assert.ok(shots.every(shot => shot.draft && !shot.voice && !shot.measured))
assert.notDeepEqual(shots.slice(0, 4).map(shot => shot.duration), [3, 1.5, 3.5, 3], 'the lengths follow the draft')
const written = readJson(join(folder('reel'), 'round-2/A-water.board.json')).shots.map(shot => shot.duration)
assert.deepEqual(written, [3, 1.5, 3.5, 3, 4], 'the written lengths stay written')
assert.equal(reads().length, 4, 'with the draft the script had')
const timed = await open(fileUrl('reel', 'round-2'))
await timed.evaluate(() => setView('board'))
assert.equal(await timed.locator('.board-timing').textContent(), 'Draft timing')
await shoot(timed, 'draft-timing-1440.png')
// It is no take, and the paid voice is still to make.
assert.deepEqual(await timed.evaluate(() => [currentBoard().takes.length, currentBoard().attempts?.length ?? 0, voiceOverStep(currentBoard()).done, leftToMake().voiceOver]), [0, 0, false, true])
await timed.evaluate(() => setView('sound'))
assert.match(await timed.locator('#voice-make .label').textContent(), /^Make the voice-over/)
ok('an approved script\'s shots last as long as their lines in the draft, marked Draft timing, the written lengths kept; it is no take, and Make the voice-over waits as before')

// ---- Nothing of it leaves the studio: no spend, no line in the hand-off.
assert.deepEqual(ledgerJobs().slice(sentBefore), [], 'nothing was sent to Atlas Cloud')
lab('handoff')
cpSync(join(here, 'beats/round-2'), join(folder('handoff'), 'round-2'), { recursive: true })
build('handoff', 'round-2')
await jobOver('handoff', 'round-2')
assert.ok(Object.values(built('handoff', 'round-2').shots).some(shot => shot.draft), 'a board with frames has its draft too')
execFileSync(process.execPath, [join(scripts, 'export.mjs'), '.storyboard/handoff/round-2'], { cwd: repo, env: quiet, encoding: 'utf8' })
const final = readdirSync(join(folder('handoff'), 'final'), { recursive: true }).map(String)
assert.deepEqual(final.filter(file => /\.(mp3|wav|m4a)$/.test(file) || /draft/.test(file)), [])
for (const file of final.filter(name => name.endsWith('.md'))) assert.doesNotMatch(readFileSync(join(folder('handoff'), 'final', file), 'utf8'), /draft voice|draft-voice/i)
ok('no line in the spend log, and no draft in the exported files')

// ---- A paid take plays in its place.
for (const dir of ['voice-takes', 'voice']) mkdirSync(join(folder('reel'), dir))
const source = join(folder('reel'), cutOf(shots[0]))
function cutOf(shot) { return shot.draft.src }
cpSync(source, join(folder('reel'), 'voice-takes/take-1.mp3'))
const take = shots.map(shot => ({ shot: shot.id, label: shot.label, said: shot.spoken, file: `${shot.id}-take1.mp3`, from: 0, to: 0.5, at: 0, seconds: 0.5 }))
for (const line of take) {
  cpSync(source, join(folder('reel'), 'voice', line.file))
  writeFileSync(join(folder('reel'), 'voice', line.file.replace('.mp3', '.json')), JSON.stringify({ file: line.file, shot: line.shot, label: line.label, said: line.said, voice: 'Leda', seconds: 0.5, cost: 0, created: '2026-12-06T10:00:00.000Z', take: 'voice-takes/take-1.mp3', takeFile: 'take-1.mp3' }))
}
writeFileSync(join(folder('reel'), 'voice-takes/take-1.json'), JSON.stringify({ n: 1, file: 'take-1.mp3', variant: 'A-water', round: 'round-2', voice: 'Leda', seconds: 3, cost: 0, created: '2026-12-06T10:00:00.000Z', lines: take }))
build('reel', 'round-2')
const paid = Object.values(built('reel', 'round-2').shots)
assert.ok(paid.every(shot => shot.voice?.src.startsWith('voice/')), JSON.stringify(paid.map(shot => shot.voice)))
await timed.goto(fileUrl('reel', 'round-2'))
await timed.waitForSelector('body[data-ready="true"]')
assert.ok(await timed.evaluate(() => BOARD_LABELS.every(label => lineOf(BOARD.shots[label]) === BOARD.shots[label].voice)))
assert.equal(await timed.locator('.board-timing').evaluateAll(pills => pills.filter(pill => /Draft/.test(pill.textContent)).length), 0)
await timed.context().close()
ok('once there is a take, it plays and the draft does not')

// ---- A phone, at the studio's address: one press plays every line.
const base = `http://127.0.0.1:${readJson(join(process.env.PRONTEND_CACHE, 'config.json')).port}`
const { id: labId } = readLabs().find(item => item.dir.endsWith('/.storyboard/one'))
const phone = await open(`${base}/${readToken()}/${labId}/round-1.html`, PHONE)
await phone.waitForFunction(() => BOARD_LABELS.every(label => BOARD.shots[label].draft))
await phone.evaluate(() => {
  window.unlocked = []
  const load = HTMLMediaElement.prototype.load
  HTMLMediaElement.prototype.load = function (...rest) { if (navigator.userActivation.isActive) window.unlocked.push(this.src.split('/').pop()); return load.apply(this, rest) }
})
await shoot(phone, 'draft-ready-390.png')
await phone.locator('#board-play').tap()
await phone.waitForFunction(() => [...lineAudio.values()].some(audio => !audio.paused && audio.currentTime > 0.05))
const unlocked = await phone.evaluate(() => window.unlocked)
assert.deepEqual((await drafts(phone)).slice(1).map(src => src.split('/').pop()).filter(file => !unlocked.includes(file)), [], 'the press itself loads the lines that start later, as an iPhone asks')
await phone.context().close()
ok('at the studio\'s address on a phone the draft plays, and one press readies every line')

// ---- A read that fails, and a Mac with no draft voice: the browser's voice reads, in the brief's language.
writeFileSync(FAILS, '')
lab('fails', text => text.replace('Voiceover: yes', 'Voiceover: yes\nLanguage: Taglish'))
build('fails')
await jobOver('fails')
const failed = await open(fileUrl('fails'))
await failed.waitForFunction(() => draftVoice === 'off')
assert.equal(await state(failed).count(), 0, 'no state for a draft that does not come')
await failed.click('#board-play')
await failed.waitForFunction(() => speechSynthesis.said.length > 0)
assert.deepEqual((await said(failed))[0], [LINES[0], 'fil-PH'])
await failed.context().close()
rmSync(FAILS)
const before = reads().length
await page.context().close()
studio = await startStudio({ ...added, PRONTEND_DRAFT_VOICE: 'none' })
lab('plain')
build('plain', 'round-1', { ...quiet, PRONTEND_DRAFT_VOICE: 'none' })
const plain = await open(fileUrl('plain'))
await plain.waitForFunction(() => draftVoice === 'off')
await plain.click('#board-play')
await plain.waitForFunction(() => speechSynthesis.said.length > 0)
assert.equal((await said(plain))[0][0], LINES[0], 'the browser\'s voice, as before')
assert.deepEqual([await state(plain).count(), reads().length, existsSync(join(folder('plain'), 'draft-voice'))], [0, before, false], 'nothing is made')
await plain.context().close()
ok('a read that fails, or a machine with no draft voice: the browser\'s voice reads the lines, in the brief\'s language, and no state stays on')

assert.deepEqual(errors, [], 'no page errors')
await browser.close()
await studio.stop()
console.log('draft voice checks passed')
