// The storyboard's order, the sound before the board, with serve.mjs and a mock of Atlas Cloud, so no
// key is needed and nothing is spent, on the 5-shot Leafy reel in test/storyboard/beats. Its steps in
// order on a desktop and a phone; the script's approval, which asks for a Sound & voice round and no
// frames; that round, "script": "approved" in its board file: no voice or music yet, on estimated
// timing, then both made there; every shot's length following its line of the take, a shot with no line
// between two keeping its own; a pick of another take; the notes there, on a line, a part of the music,
// a moment and the film; the sound's approval, which asks for the frames; the Board playing the made
// voice-over and music; Make with neither, and Make all still making what never was; and a lab from
// before this order, which opens as it was, its takes in Sound & voice, its lengths as written.
// Last, a board drawn before its sound, whose Sound & voice says what to do there, and the narrator's
// line under the frame, whole at two desktop sizes.
// storyboard.test.mjs runs it after voice.test.mjs.
// Run: node test/storyboard/sound.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { lockedFields, readBoard, shotChanges, timeShots, voiceTimes } from '../../skills/storyboard/scripts/board.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { sayLines } from './say-take.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/storyboard/scripts')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)

// ---- The lengths a take gives the shots.
const written = [{ id: 'a', duration: 5, vo: 'One.' }, { id: 'b', duration: 2, vo: 'Two.' }, { id: 'card', duration: 1.5 }, { id: 'c', duration: 3, vo: 'Three.' }, { id: 'd', duration: 4, vo: 'Four.' }]
const said = line => line.vo
const takeOf = list => ({ lines: list.map(([shot, text, at, seconds]) => ({ shot, said: text, at, seconds })) })
const whole = takeOf([['a', 'One.', 0.1, 2.3], ['b', 'Two.', 2.44, 1.8], ['c', 'Three.', 4.3, 1.96], ['d', 'Four.', 6.31, 2]])
assert.deepEqual(voiceTimes(written, whole, said), { lengths: { a: 2.3, b: 1.8, c: 2, d: 4 }, byLine: true }, 'to where the next line starts; a line before a silent shot its own length; the last keeps its written length')
assert.equal(voiceTimes(written.filter(shot => shot.id !== 'card'), whole, said).byLine, false, 'with no silent shot between lines the take plays whole')
assert.deepEqual(voiceTimes(written.map(shot => shot.id === 'b' ? { ...shot, vo: 'Two now.' } : shot), whole, said).lengths, { a: 2.3, c: 2, d: 4 }, 'a line the take does not say keeps its shot as written')
const timed = timeShots(written, {}, { a: 2.3 })
assert.deepEqual(timed.map(shot => [shot.duration, shot.written, shot.in]).slice(0, 2), [[2.3, 5, 0], [2, 2, 2.3]])
assert.equal(lockedFields(timed[0]), lockedFields(timeShots(written)[0]), 'a new take is no change to a locked shot')
assert.deepEqual(shotChanges(timeShots(written)[0], timed[0], false), [])
ok('the voice gives the lengths: each shot to where the next line starts, a silent shot and the last one as written, a changed line as written; a locked shot does not change with a new take')

// ---- The rounds: the script, then the same with its approval, the next on Sound & voice.
const repo = mkdtempSync(join(tmpdir(), 'storyboard-sound-'))
const videoDir = join(repo, '.storyboard/beats')
cpSync(join(here, 'beats'), videoDir, { recursive: true })
const quiet = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none' }
const build = round => execFileSync(process.execPath, [join(scripts, 'round.mjs'), `.storyboard/beats/${round}`], { cwd: repo, env: quiet, encoding: 'utf8' })
const builtBoard = round => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, `${round}.html`), 'utf8'))[1])
const stepOf = round => /<meta name="studio-step" content="([\w-]+)">/.exec(readFileSync(join(videoDir, `${round}.html`), 'utf8'))[1]
const boardFile = round => join(videoDir, round, 'A-water.board.json')
const readJson = file => JSON.parse(readFileSync(file, 'utf8'))
const writeJson = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2))
const LINE = { mood: 'Bright and calm', tempo: 'About 100 bpm', instruments: 'Soft keys, light shaker', lifts: 'Lifts at the logo', avoid: 'Vocals' }
const frames = readJson(boardFile('round-2'))
cpSync(join(videoDir, 'round-2'), join(videoDir, 'drawn'), { recursive: true })
writeJson(boardFile('round-1'), { ...readJson(boardFile('round-1')), music: LINE })
writeJson(join(videoDir, 'bad.board.json'), { ...frames, script: 'yes' })
assert.deepEqual(readBoard(join(videoDir, 'bad.board.json')).problems, ['script is "approved", once the user approved the script; leave it out before that'])
build('round-1')
assert.deepEqual([builtBoard('round-1').stage, stepOf('round-1')], ['script', 'script'])
execFileSync('rm', ['-r', join(videoDir, 'round-2')])

const browser = await launchChromium()
const errors = []
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(round, { options = DESKTOP, hash = '' } = {}) {
  const context = await browser.newContext({ ...options, reducedMotion: 'reduce' })
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
  await page.goto(pathToFileURL(join(videoDir, `${round}.html`)).href + hash)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const words = locator => locator.evaluate(node => node.innerText.replace(/\s+/g, ' ').trim())
const steps = page => page.locator('#stepper li').evaluateAll(items => items.map(item => `${item.querySelector('.label').textContent} ${item.dataset.state}`))
const tabs = page => page.locator('.board-views button').evaluateAll(buttons => buttons.map(button => button.innerText.trim()))
const viewOf = page => page.evaluate(() => document.body.dataset.boardView)
const sent = (page, kind) => page.evaluate(which => agentMessage({ pins: [], general: '', pick: { variant: 'A-water', ...which } }), kind)
async function shoot(page, name) {
  if (!shotsDir) return
  await page.locator('#toast').waitFor({ state: 'hidden', timeout: 10000 })
  await page.screenshot({ path: join(shotsDir, `${name}.png`) })
}
async function shootBoth(round, name, hash = '') {
  if (!shotsDir) return
  for (const [size, options] of [['desktop', DESKTOP], ['phone', PHONE]]) {
    const page = await open(round, { options, hash })
    await page.waitForTimeout(400)
    await shoot(page, `${name}-${size}`)
    await page.context().close()
  }
}

// The idea is picked by clicking it, as before: the reel fixture's concepts, for its screenshots.
if (shotsDir) {
  const ideas = join(repo, '.storyboard/ideas')
  cpSync(join(here, 'reel'), ideas, { recursive: true })
  execFileSync(process.execPath, [join(scripts, 'round.mjs'), '.storyboard/ideas/concepts'], { cwd: repo, env: quiet })
  await shootBoth('../ideas/concepts', '1-idea')
}

const script = await open('round-1')
assert.deepEqual(await steps(script), ['Idea done', 'Script current', 'Sound & voice later', 'Board later', 'Make later', 'Ready to post later'])
assert.equal(await words(script.locator('#step-primary .label')), 'Approve script')
const approveScript = await sent(script, { script: true })
assert.match(approveScript, /Approve script: round-1 \(A Water\)/)
assert.match(approveScript, /Next: build round-2 as the Sound & voice step.*set "script": "approved" beside "shots".*Draw no frames yet/)
await script.context().close()
await shootBoth('round-1', '2-script')
ok('the script: its steps in the new order, and its approval asks for a Sound & voice round, with no frames yet')

// ---- The Sound & voice round, with nothing made.
cpSync(join(videoDir, 'round-1'), join(videoDir, 'round-2'), { recursive: true })
writeJson(boardFile('round-2'), { script: 'approved', ...readJson(boardFile('round-2')) })
build('round-2')
assert.deepEqual([builtBoard('round-2').stage, stepOf('round-2')], ['sound', 'sound'])
const speech = sayLines(join(repo, 'take.wav'), Object.values(builtBoard('round-2').shots).map(shot => shot.spoken), [500, 500, 500, 500])
const takeAudio = readFileSync(join(repo, 'take.wav'))
const mock = await startMediaMock({ audio: takeAudio, words: speech.words })
await startStudio({ ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none' })
const page = await open('round-2')
assert.equal(await viewOf(page), 'sound', 'the round opens on Sound & voice')
assert.deepEqual(await steps(page), ['Idea done', 'Script done', 'Sound & voice current', 'Board later', 'Make later', 'Ready to post later'])
assert.equal(await page.locator('.board-timing').textContent(), 'Estimated timing')
assert.equal(await words(page.locator('#step-primary .label')), 'Skip sound')
assert.match(await sent(page, { sound: true, without: 'sound' }), /Approve sound: round-2 \(A Water\)[\s\S]*The sound is not made: go on without it, on the estimated timing\./)
assert.deepEqual([await words(page.locator('#sound-voice .make-pill')), await words(page.locator('#sound-music .make-pill'))], ['Not made', 'Not made'])
assert.match(await words(page.locator('#voice-make')), /^Make the voice-over · \$0\.0\d+$/)
assert.match(await words(page.locator('#music-make')), /^Make the music · \$0\.13$/)
assert.equal(await page.locator('.sound-line').count(), 5)
ok('Sound & voice with nothing made: it opens there, each line to read, a Make with its price for the voice-over and for the music, estimated timing, and Skip sound')

// The voice-over: one take, then the shots take their lengths from it, with the page back where it was.
await page.click('#voice-make')
await page.waitForFunction(() => BOARD.boards[0].take && Object.values(BOARD.shots).some(shot => shot.written !== shot.duration), null, { timeout: 60000 })
await page.waitForSelector('body[data-ready="true"]')
assert.equal(await viewOf(page), 'sound', 'still in Sound & voice')
const made = builtBoard('round-2')
const lengths = made.boards[0].labels.map(label => made.shots[label])
lengths.slice(0, -1).forEach((shot, index) => assert.ok(Math.abs(shot.duration - (lengths[index + 1].voice.at - shot.voice.at)) < 0.11, `${shot.id} plays ${shot.duration} s, its line's`))
assert.equal(made.boards[0].total, await page.evaluate(() => BOARD.boards[0].total))
assert.equal(await page.locator('.board-timing').count(), 0, 'no estimate once the voice is made')
assert.equal(await words(page.locator('#step-primary .label')), 'Skip music')
await page.click('#music-make')
await page.waitForFunction(() => document.querySelector('#sound-music')?.dataset.state === 'made' && !boardBusy(), null, { timeout: 60000 })
assert.equal(await words(page.locator('#step-primary .label')), 'Approve sound')
assert.match(await sent(page, { sound: true }), /Next: build round-3 with a frame and prompts per shot, timed to the voice-over/)
assert.deepEqual([await words(page.locator('#voice-make')).then(text => text.split(' · ')[0]), await words(page.locator('#music-make')).then(text => text.split(' · ')[0])], ['Make again', 'Make again'])
ok('the voice-over and the music made there: every shot as long as its line in the take, the estimate gone, and Approve sound, which asks for the frames timed to it')

// Listening: a line, then the take; one stops the other; and the two together from the timeline.
const sounding = () => page.evaluate(() => voAudio.paused ? null : decodeURI(voAudio.src).split('/').pop())
await page.locator('.sound-line button.board-round').first().click()
await page.waitForFunction(() => !voAudio.paused)
assert.match(await sounding(), /^hook-take1\.mp3$/)
await page.locator('#sound-voice .music-play').first().click()
await page.waitForFunction(() => voAudio.src.endsWith('take-1.mp3') && !voAudio.paused)
await page.locator('#sound-voice .music-play').first().click()
await page.waitForFunction(() => voAudio.paused)
await page.click('#board-play')
await page.waitForFunction(() => playing && !musicAudio.paused && [...lineAudio.values()].some(audio => !audio.paused))
await page.click('#board-play')
await page.waitForFunction(() => !playing && musicAudio.paused)
ok('listening: a line, the whole take, and with the timeline\'s Play the voice and the music together; each stops')

// Notes there: on a line, on the music, at a moment, on the film.
await page.locator('.sound-line .music-note').nth(1).click()
await page.locator('.sound-line .prompt-note textarea').fill('Slower here.')
await page.keyboard.press('Enter')
await page.locator('#sound-music .music-note').first().click()
await page.locator('#sound-music .prompt-note textarea').fill('Warmer.')
await page.keyboard.press('Enter')
await page.keyboard.press('n')
await page.fill('#note-text', 'Hold a beat.')
await page.keyboard.press('Enter')
await page.click('#annotate-button')
await page.locator('#note-menu .generate-menu-row', { hasText: 'whole film' }).click()
await page.fill('#note-text', 'Friendlier.')
await page.keyboard.press('Enter')
const notesText = await page.evaluate(() => agentMessage(unsentNotes()))
for (const part of ['Slower here.', 'Warmer.', 'Hold a beat.', 'into the video', 'Friendlier.']) assert.ok(notesText.includes(part), `${part} in ${notesText}`)
await page.keyboard.press('v')
await page.keyboard.press('v')
assert.equal(await viewOf(page), 'board')
await page.locator('#notes-list .prompt-note-row', { hasText: 'Slower here.' }).click()
assert.equal(await viewOf(page), 'sound', 'the note on a line opens where the line is')
await page.context().close()
ok('notes in Sound & voice: on a line, on the music, at a moment and on the film, all in the message; one on a line opens there from the Notes list')
await shootBoth('round-2', '3-sound')

const phone = await open('round-2', { options: PHONE })
assert.deepEqual((await tabs(phone)), ['Script', 'Sound', 'Board', 'Make', 'Post'])
assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no sideways scroll')
const small = await phone.locator('#sound-view button:visible, #sound-view select:visible, .board-views button').evaluateAll(all => all.filter(each => each.getBoundingClientRect().height < 43.5 || each.getBoundingClientRect().width < 43.5).map(each => each.className + ' ' + each.textContent))
assert.deepEqual(small, [], 'every target 44 px')
const [name, views, more] = await Promise.all(['#round-trigger', '.board-views', '#more-button'].map(selector => phone.locator(selector).boundingBox()))
assert.ok(name.x + name.width <= views.x + 1 && views.x + views.width <= (more?.x ?? 390) + 1, 'the five tabs fit beside the round')
await phone.context().close()
// The round's name is whole in a lone round and in a late one.
for (const round of ['round-1', 'round-2']) {
  const narrow = await open(round, { options: { ...PHONE, viewport: { width: 375, height: 812 } } })
  assert.equal(await narrow.locator('#round-current').evaluate((node) => {
    node.textContent = 'Round 12'
    return node.scrollWidth <= node.clientWidth
  }), true, `${round}: the round's name is whole at 375 px`)
  await narrow.context().close()
}
ok('on a phone: Script, Sound, Board, Make and Post in the top bar, every target 44 px, nothing off the side')

// The agent checks each round it builds with verify.mjs, this one too: it asks for no frame yet.
const verify = round => spawnSync(process.execPath, [join(scripts, 'verify.mjs'), `.storyboard/beats/${round}.html`], { cwd: repo, env: quiet, encoding: 'utf8' })
const checked = verify('round-2')
assert.equal(checked.status, 0, checked.stdout + checked.stderr)
ok('verify.mjs passes the Sound & voice round, with its sound made and no frames')

// ---- The board, its frames drawn for those lengths, plays the made voice-over and music.
cpSync(join(videoDir, 'drawn'), join(videoDir, 'round-3'), { recursive: true })
const scriptShots = new Map(readJson(boardFile('round-2')).shots.map(shot => [shot.id, shot]))
writeJson(boardFile('round-3'), { script: 'approved', music: LINE, shots: frames.shots.map(shot => ({ ...shot, vo: scriptShots.get(shot.id).vo })) })
assert.match(build('round-3'), /A-water plays each shot for its line: hook [\d.]+ s, logo/)
assert.deepEqual([builtBoard('round-3').stage, stepOf('round-3')], ['board', 'frames'])
const board = await open('round-3', { hash: '#b=board' })
assert.deepEqual(await steps(board), ['Idea done', 'Script done', 'Sound & voice done', 'Board current', 'Make later', 'Ready to post later'])
assert.equal(await board.evaluate(() => BOARD.boards[0].total), made.boards[0].total, 'the lengths of the voice-over')
await board.keyboard.press('Space')
await board.waitForFunction(() => playing && playhead > 0.5)
const heard = await board.evaluate(() => ({ voice: [...lineAudio.entries()].filter(([, audio]) => !audio.paused).map(([src]) => src), music: musicAudio.paused ? null : musicAudio.src.split('/').pop(), off: Math.abs([...lineAudio.values()].find(audio => !audio.paused).currentTime - BOARD.shots['A-water--hook'].voice.at - playhead) }))
assert.deepEqual([heard.voice, heard.music], [['voice-takes/take-1.mp3'], 'take-1.mp3'])
assert.ok(heard.off < 0.15, `the voice in step with the frames, ${heard.off} s off`)
await board.keyboard.press('Space')
// The Make view and the shot's Make tab have no voice or music of their own.
await board.click('#board-tab-make')
assert.deepEqual(await board.locator('.board-step h3').allTextContents(), ['Picture', 'Moving clip'])
await board.keyboard.press('m')
assert.deepEqual(await board.locator('#make-view .make-head h3').allTextContents(), ['Shot', 'Picture', 'Clip'])
assert.equal(await board.locator('#make-view :is(.music-card, [data-step="voice"], [data-step="music"], [data-kind="voice"])').count(), 0)
assert.deepEqual(await board.evaluate(() => [...new Set(makeAllItems().map(item => item.kind))]), ['picture', 'clip'], 'Make all does not make the sound again')
await board.context().close()
await shootBoth('round-3', '4-board', '#b=board')
await shootBoth('round-3', '5-make', '#b=make')
ok('the board: its shots as long as their lines, the made voice-over and music under the frames, in step; Make holds pictures and clips alone, and Make all leaves the made sound')

// ---- A silent shot between two lines keeps its length, and each line plays at its own shot.
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-4'), { recursive: true })
const gap = readJson(boardFile('round-4'))
gap.shots.splice(2, 0, { id: 'breath', beat: 'Breath', duration: 1.5, size: 'CU', move: 'static', action: 'The fern, still.' })
writeJson(boardFile('round-4'), gap)
build('round-4')
const silent = builtBoard('round-4')
assert.equal(silent.shots['A-water--breath'].duration, 1.5)
assert.equal(silent.boards[0].byLine, true)
const gapPage = await open('round-4', { hash: '#b=board' })
assert.deepEqual(await gapPage.evaluate(() => voicePlan(BOARD.boards[0], 0, null).starts.map(start => Math.round(start.from * 10) / 10)), silent.boards[0].labels.map(label => silent.shots[label]).filter(shot => shot.vo).map(shot => Math.round(shot.in * 10) / 10))
await gapPage.context().close()
ok('a silent shot between two lines keeps its written length, and each line starts with its shot')

// ---- A lab from before this order: no approval in its board file, a take and music made in Make.
const old = readJson(boardFile('round-3'))
delete old.script
for (const shot of old.shots) shot.approved = true
cpSync(join(videoDir, 'round-3'), join(videoDir, 'round-5'), { recursive: true })
writeJson(boardFile('round-5'), old)
build('round-5')
const before = builtBoard('round-5')
assert.deepEqual(before.boards[0].labels.map(label => before.shots[label].duration), old.shots.map(shot => shot.duration), 'the lengths as written')
const lab = await open('round-5')
assert.equal(await viewOf(lab), 'make')
await lab.keyboard.press('j')
assert.equal(await viewOf(lab), 'sound')
assert.deepEqual([await lab.locator('#sound-voice .music-tile[data-chosen="true"]').count(), await lab.locator('#sound-music .music-tile[data-chosen="true"]').count()], [1, 1])
await lab.keyboard.press('v')
assert.equal(await lab.locator('.beats-fit-all').count(), 1, 'Fit shots to the voice stays for it')
await lab.context().close()
ok('an older lab: it opens on Make as before, its lengths as written, its takes and music in Sound & voice')

// ---- Make all with no sound yet makes it too, the clips after the voice-over, which sets their lengths.
const bare = join(repo, '.storyboard/bare')
cpSync(join(here, 'beats/brief.md'), join(bare, 'brief.md'))
cpSync(join(videoDir, 'round-3'), join(bare, 'round-1'), { recursive: true })
execFileSync(process.execPath, [join(scripts, 'round.mjs'), '.storyboard/bare/round-1'], { cwd: repo, env: quiet })
const bareContext = await browser.newContext(DESKTOP)
const barePage = await bareContext.newPage()
await barePage.goto(pathToFileURL(join(bare, 'round-1.html')).href + '#b=make')
await barePage.waitForSelector('body[data-ready="true"]')
assert.deepEqual(await barePage.evaluate(() => [...new Set(makeAllItems().map(item => item.kind))]), ['music', 'voice', 'picture', 'clip'])
assert.equal(await barePage.locator('#stepper li').nth(2).getAttribute('data-state'), 'later', 'a sound skipped is not done')
assert.equal(await barePage.evaluate(() => {
  jobs.set(jobKey('A-water', 'voice'), { state: 'running' })
  const waits = lengthsComing()
  jobs.clear()
  return waits
}), true)
await bareContext.close()
ok('Make all with no sound yet counts the voice-over and the music too, and its clips wait for the voice-over')

// ---- A board drawn before its sound, with no approval in its file: Sound & voice says what to do there.
const drawn = { music: LINE, shots: old.shots.map(({ approved, ...shot }) => shot) }
const buildDrawn = (name, board) => {
  const folder = join(repo, '.storyboard', name)
  cpSync(join(here, 'beats/brief.md'), join(folder, 'brief.md'))
  cpSync(join(videoDir, 'drawn'), join(folder, 'round-1'), { recursive: true })
  writeJson(join(folder, 'round-1/A-water.board.json'), board)
  execFileSync(process.execPath, [join(scripts, 'round.mjs'), `.storyboard/${name}/round-1`], { cwd: repo, env: quiet })
}
buildDrawn('early', drawn)
const now = page => page.locator('#step-now').textContent()
// The words a phone's one line shows before it is cut.
const seen = page => page.locator('#step-now').evaluate((node) => {
  const [text, edge, range] = [node.firstChild, node.getBoundingClientRect().right - 14, document.createRange()]
  let end = 0
  while (end < text.length && (range.setStart(text, end), range.setEnd(text, end + 1), range.getBoundingClientRect().right <= edge)) end += 1
  return text.data.slice(0, end)
})
const TODO = 'Make the voice-over and music, then play the board with them.'
const FRAMES = 'Add notes on a frame for another round, or approve the frames to make the pictures and clips.'
const drawnFirst = await open('../early/round-1')
assert.deepEqual([await viewOf(drawnFirst), await now(drawnFirst)], ['board', FRAMES])
await drawnFirst.keyboard.press('j')
assert.equal(await now(drawnFirst), TODO)
assert.equal(await words(drawnFirst.locator('#step-primary .label')), 'Approve frames', 'the red button is the board\'s, as before')
const small1 = await open('../early/round-1', { options: PHONE, hash: '#b=sound' })
assert.equal(await now(small1), TODO)
assert.match(await seen(small1), /^Make the voice-over and music/, 'a phone shows what to do before the cut')
await small1.context().close()
await drawnFirst.click('#voice-make')
await drawnFirst.waitForFunction(() => BOARD.boards[0].take && !boardBusy(), null, { timeout: 60000 })
await drawnFirst.waitForFunction(() => document.getElementById('step-now').textContent === 'Make the music, then play the board with it.')
await drawnFirst.click('#music-make')
await drawnFirst.waitForFunction(() => document.getElementById('step-now').textContent === 'The board now plays with the voice-over and music.', null, { timeout: 60000 })
assert.equal(await words(drawnFirst.locator('#step-primary .label')), 'Approve frames')
await shoot(drawnFirst, '6-made-late-desktop')
await drawnFirst.keyboard.press('j')
assert.deepEqual([await viewOf(drawnFirst), await now(drawnFirst)], ['board', FRAMES], 'the Board says its own again')
await drawnFirst.context().close()
const small2 = await open('../early/round-1', { options: PHONE, hash: '#b=sound' })
assert.match(await seen(small2), /^The board now plays with/)
await shoot(small2, '6-made-late-phone')
await small2.context().close()
ok('a board drawn before its sound: Sound & voice says to make the voice-over and music, then what is left, then that the board plays with them, the point of it before a phone\'s cut; the red button stays the board\'s')

// ---- The narrator's line under the frame as it plays, where no subtitles say it: never cut.
const LONG = 'Forgot to water again? You are not the only one, and your fern has had quite enough of waiting for a kind and thoughtful drink.'
buildDrawn('long', { shots: drawn.shots.map((shot, index) => index ? shot : { ...shot, vo: LONG, duration: 9 }) })
for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
  const at = `${viewport.width}x${viewport.height}`
  const film = await open('../long/round-1', { options: { viewport }, hash: '#b=board' })
  const boxes = () => film.evaluate(() => Object.fromEntries([['line', caption], ['stage', stage], ['frame', frame]].map(([name, node]) => [name, node.getBoundingClientRect().toJSON()])))
  const still = (await boxes()).frame
  await film.keyboard.press('Space')
  await film.waitForFunction(() => playing && !caption.hidden)
  const { line, stage, frame } = await boxes()
  assert.equal(await film.evaluate(() => caption.textContent), LONG)
  assert.ok(line.height > 40 && line.height < 60, `${at}: two rows, ${line.height} px`)
  assert.ok(line.top >= frame.bottom && line.bottom <= stage.bottom && line.left >= stage.left && line.right <= stage.right, `${at}: the whole line between the frame and the timeline`)
  assert.equal(frame.height, still.height, `${at}: Play does not resize the frame`)
  // A line past two rows grows up over the frame's foot.
  await film.evaluate(text => { BOARD.shots['A-water--hook'].vo = text }, `${LONG} ${LONG} ${LONG}`)
  await film.waitForFunction(text => caption.textContent.length > 2 * text.length, LONG)
  const tall = await boxes()
  assert.ok(tall.line.height > 60 && tall.line.bottom <= tall.stage.bottom, `${at}: a longer line is whole too`)
  await film.context().close()
}
ok('the narrator\'s line under the frame as it plays, at 1440x900 and 1280x720: two rows whole over the timeline, a longer one too, and the frame keeps its size')

assert.deepEqual(errors, [])
await browser.close()
mock.close()
