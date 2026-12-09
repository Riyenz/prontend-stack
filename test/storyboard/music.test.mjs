// The film's music bed, with serve.mjs and a mock of Atlas Cloud, so no key is needed and nothing is
// spent, on the 5-shot Leafy reel in test/storyboard/beats. The board's music line: read from its board
// file, a warning while it has none, a row under the script's beat table with Note on each part that
// reaches the agent with the field to change. The Make view's music card first, above the shots, in
// each state: no line yet, ready with each model priced, making with its progress, takes landing in
// place, the first chosen by itself, No music, a take that failed, Use this on another, ringed and
// marked Playing in the film, how loud under the voice, a file of your own;
// what music.mjs writes, every take kept, the failed one too; the Make sentence and the export confirm
// with no music chosen. In the animatic, the chosen take plays from 0:00 and dips while the narrator
// speaks, in step within a frame, with its own Music switch. Then the card on a phone at 390 x 844, and
// both themes at 1440 x 900. storyboard.test.mjs runs it last.
// Run: node test/storyboard/music.test.mjs [folder for screenshots]
import { ledgerJob } from '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { MUSIC_FADE, MUSIC_HOLD, MUSIC_LEVELS, MUSIC_RAMP, MUSIC_RELEASE, readBoard } from '../../skills/storyboard/scripts/board.mjs'
import { evenGain } from '../../skills/storyboard/scripts/media.mjs'
import { findMusicModel, MUSIC_MODELS, musicCost, musicRequest, musicSeconds, videoMusicModel } from '../../skills/storyboard/scripts/video-models.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const scripts = join(skills, 'storyboard/scripts')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-music-'))
const videoDir = join(repo, '.storyboard/beats')
const musicDir = join(videoDir, 'music')
cpSync(join(here, 'beats'), videoDir, { recursive: true })
const quiet = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none' }
const build = round => execFileSync(process.execPath, [join(scripts, 'round.mjs'), `.storyboard/beats/${round}`], { cwd: repo, env: quiet, encoding: 'utf8' })
const builtBoard = round => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, `${round}.html`), 'utf8'))[1])
const readJson = file => JSON.parse(readFileSync(file, 'utf8'))
const money = amount => '$' + (amount < 0.1 ? (Math.round(amount * 1000) / 1000).toFixed(3) : (Math.round(amount * 100) / 100).toFixed(2))

// No colour written in music.css: only the studio's tokens.
const musicCss = readFileSync(join(skills, 'design-loop/scripts/music.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
assert.deepEqual(musicCss.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|lab)\(/gi) ?? [], [], 'music.css writes colours only as tokens')

// ---- The music line in a board file: its parts, and a problem for anything else.
const LINE = { mood: 'Bright and driving, a morning with momentum', tempo: 'About 118 bpm, a steady four on the floor', instruments: 'Plucked synth, claps, warm bass, a light shaker', lifts: 'Lifts at the logo beat, one hit on the end card', avoid: 'Vocals, calm pads, marimba' }
const scratch = mkdtempSync(join(tmpdir(), 'storyboard-music-line-'))
const shots = readJson(join(videoDir, 'round-2/A-water.board.json')).shots
writeFileSync(join(scratch, 'A.board.json'), JSON.stringify({ shots, music: LINE }))
assert.deepEqual(readBoard(join(scratch, 'A.board.json')).music, LINE)
writeFileSync(join(scratch, 'B.board.json'), JSON.stringify({ shots, music: { tempo: 118, genre: 'house' } }))
assert.deepEqual(readBoard(join(scratch, 'B.board.json')).problems, ['music\'s tempo must be words', 'music has "genre", which the music line does not have. Its parts: mood, tempo, instruments, lifts, avoid', 'music needs at least its mood or its instruments'])
writeFileSync(join(scratch, 'C.board.json'), JSON.stringify(shots))
assert.equal(readBoard(join(scratch, 'C.board.json')).music, null)
ok('the music line: mood, tempo, instruments, lifts and avoid from the board file, a problem for a part it does not have or one not in words, none in a board written as a list')

// ---- The models: each priced for the film's length and a second more, Suno v6 the default.
assert.equal(musicSeconds(15), 16)
assert.deepEqual(MUSIC_MODELS.map(model => [model.name, Math.round(musicCost(model, 16) * 10000) / 10000]), [['Suno v6', 0.132], ['ElevenLabs Music v2.5', 0.0475], ['MiniMax Music 3.0', 0.15], ['Sonilo v1.1', 0.048]])
ok('the models: Suno v6 first, the default, and MiniMax Music 3.0 by the take, ElevenLabs Music v2.5 by the minute, Sonilo v1.1 by the second')
// Suno v6 in custom mode: the line but Avoid as its style, Avoid as negative_tags, and variety off with
// style_weight 0.9, so both tracks stay close to the style, a steady bed.
assert.deepEqual(musicRequest(findMusicModel('suno/chirp-v6'), { line: LINE, seconds: 16 }), {
  model: 'suno/chirp-v6',
  custom: true,
  instrumental: true,
  title: 'Background music',
  style: 'Instrumental background music for a short video, no vocals. Mood: Bright and driving, a morning with momentum. Tempo: About 118 bpm, a steady four on the floor. Instruments: Plucked synth, claps, warm bass, a light shaker. Lifts and hits: Lifts at the logo beat, one hit on the end card.',
  negative_tags: 'Vocals, calm pads, marimba',
  duration: 16,
  variety: 'off',
  style_weight: 0.9,
})
ok('Suno v6 asks in custom mode for an instrumental of the style, Avoid as its negative tags, variety off and style weight 0.9')
// A video keeps the model its music was made with: the playing take's, else the newest made take's; a
// file of your own was made with none; Suno v6 for a video with no music.
const madeWith = (model, n) => ({ n, model })
assert.equal(videoMusicModel({ takes: [], use: null }), 'suno/chirp-v6')
assert.equal(videoMusicModel({ takes: [madeWith('elevenlabs/music-v2.5/text-to-music', 1), madeWith('own', 2)], use: 2 }), 'elevenlabs/music-v2.5/text-to-music')
assert.equal(videoMusicModel({ takes: [madeWith('sonilo/v1.1/text-to-music', 1), madeWith('minimax/music-3.0', 2)], use: 1 }), 'sonilo/v1.1/text-to-music')
assert.equal(videoMusicModel({ takes: [madeWith('sonilo/v1.1/text-to-music', 1), madeWith('minimax/music-3.0', 2)], use: null }), 'minimax/music-3.0')
assert.equal(videoMusicModel({ takes: [madeWith('own', 1)], use: 1 }), 'suno/chirp-v6')
ok('a video keeps the model its music was made with: the playing take\'s, else the newest; Suno v6 with none, or only a file of your own')

// ---- The rounds: round 2 has no music line, and says so; round 3 is round 2 with every shot approved
// and a take of the voice-over with its word times, first with no line, then with one.
build('round-1')
assert.match(build('round-2'), /music: A-water has no music line, so the Make step has nothing to make its music from/)
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-3'), { recursive: true, filter: source => !source.endsWith('changes.json') })
const boardFile = join(videoDir, 'round-3/A-water.board.json')
const boardJson = readJson(boardFile)
for (const shot of boardJson.shots) shot.approved = true
writeFileSync(boardFile, JSON.stringify(boardJson, null, 2))
const board2 = builtBoard('round-2')
for (const dir of ['voice-takes', 'voice']) mkdirSync(join(videoDir, dir))
const silence = (file, seconds) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', String(seconds), '-b:a', '64k', file])
silence(join(videoDir, 'voice-takes/take-1.mp3'), 11.8)
const LINES = [['hook', 0, 1.6], ['logo', 2.0, 0.9], ['remind', 3.2, 3.0], ['water', 6.6, 1.4], ['end', 8.4, 3.4]]
const takeLines = LINES.map(([id, from, seconds]) => {
  const said = board2.shots[`A-water--${id}`].spoken
  silence(join(videoDir, `voice/${id}-take1.mp3`), seconds)
  const words = said.split(' ')
  const at = index => Math.round((0.08 + index * (seconds - 0.2) / words.length) * 100) / 100
  return { shot: id, label: `A-water--${id}`, said, file: `${id}-take1.mp3`, from, to: from + seconds, seconds, heard: said, words: words.map((word, index) => ({ word, start: at(index), end: at(index + 1) })) }
})
writeFileSync(join(videoDir, 'voice-takes/take-1.json'), JSON.stringify({ file: 'take-1.mp3', take: 1, round: 'round-3', variant: 'A-water', voice: 'Leda', model: 'google/gemini-2.5-pro-tts', text: 'The lines', estimate: 0.021, seconds: 11.8, cut: 'words', note: null, checked: true, words: { by: 'bytedance/seed-asr-2.0', estimate: 0.0004 }, warnings: [], lines: takeLines, created: '2026-12-07T09:00:00.000Z', took: 9.5 }))
build('round-3')
const noLine = builtBoard('round-3')
assert.equal(noLine.boards[0].music, null)
assert.deepEqual(noLine.music.takes, [])

const browser = await launchChromium()
const errors = []
const roundUrl = pathToFileURL(join(videoDir, 'round-3.html')).href
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open({ colorScheme = 'light', options = DESKTOP, hash = '#b=make', agent = true } = {}) {
  const context = await browser.newContext({ ...options, colorScheme })
  // Playwright sets navigator.webdriver, which stops the studio from reading inbox.js. Hide it.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
  await page.goto(roundUrl + hash)
  await page.waitForSelector('body[data-ready="true"]')
  if (agent) await page.waitForFunction(() => document.body.dataset.agent === 'waiting', null, { timeout: 8000 })
  return page
}
async function reopen(page) {
  await page.reload()
  await page.waitForSelector('body[data-ready="true"]')
  await page.waitForFunction(() => document.body.dataset.agent === 'waiting', null, { timeout: 8000 })
}
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
const words = locator => locator.evaluate(node => node.innerText.replace(/\s+/g, ' ').trim())
const card = page => page.locator('#make-music')

// No line yet: the card says so and asks for one with a note; a file of your own still works.
const blocked = await open({ agent: false })
assert.equal(await card(blocked).getAttribute('data-state'), 'blocked')
assert.equal(await card(blocked).locator('.make-pill').textContent(), 'Not made')
assert.equal(await card(blocked).locator('.music-none .music-hint').textContent(), 'No music line yet: its mood, tempo, instruments, where it lifts and what to avoid.')
assert.deepEqual([await card(blocked).locator('#music-make').count(), await card(blocked).locator('.music-own').count()], [0, 1])
await blocked.context().close()
ok('no music line: the card says what the line holds, with a note to ask for it, no Make, and Use my own file')

// The line written: the board carries it, and the music's data.
writeFileSync(boardFile, JSON.stringify({ ...boardJson, music: LINE }, null, 2))
assert.doesNotMatch(build('round-3'), /music:/)
const board = builtBoard('round-3')
assert.deepEqual(board.boards[0].music, LINE)
assert.deepEqual({ ...board.music, models: board.music.models.map(model => [model.name, model.prices['A-water']]) }, {
  takes: [],
  use: null,
  level: 'normal',
  startAt: 0,
  brief: null,
  briefGain: 0,
  attempts: [],
  levels: MUSIC_LEVELS,
  ramp: MUSIC_RAMP,
  release: MUSIC_RELEASE,
  hold: MUSIC_HOLD,
  fade: MUSIC_FADE,
  parts: { mood: 'Mood', tempo: 'Tempo', instruments: 'Instruments', lifts: 'Lifts and hits', avoid: 'Avoid' },
  model: 'suno/chirp-v6',
  models: [['Suno v6', 0.132], ['ElevenLabs Music v2.5', 0.0475], ['MiniMax Music 3.0', 0.15], ['Sonilo v1.1', 0.048]],
})
ok('the round carries the board\'s music line and the music: no takes, none chosen, Normal, from 0 s, the levels board.mjs keeps, each model priced for 16 s')

// ---- The script's music row: each part with Note, which reaches the agent with the field to change.
const script = await open({ hash: '#b=script', agent: false })
const row = script.locator('.board-script .music-row')
assert.deepEqual(await row.locator('.music-part-name').allTextContents(), ['Mood', 'Tempo', 'Instruments', 'Lifts and hits', 'Avoid'])
assert.equal(await row.locator('.music-part .prompt-text').nth(1).textContent(), LINE.tempo)
assert.equal(await row.locator('.music-note').count(), 5)
await row.locator('.music-note').nth(1).click()
await script.locator('.music-row .prompt-note textarea').fill('Faster, about 124 bpm.')
await script.keyboard.press('Enter')
const musicNotes = await script.evaluate(() => musicNoteLines({ pins: notes.pins }).join('\n'))
assert.match(musicNotes, /## Notes on the music\n\n- Pin 1, Music · Tempo: Faster, about 124 bpm\.\n {2}Field: "music\.tempo" in \.storyboard\/beats\/round-3\/A-water\.board\.json\./)
assert.match(musicNotes, /make new music only when the user presses Make on the music card\.$/)
assert.equal(await script.evaluate(() => promptNoteLines({ pins: notes.pins }).length), 0, 'a music note is not a prompt note')
assert.equal(await script.locator('#notes-list .prompt-note-row .note-place').textContent(), 'Music · Tempo')
await shoot(script, 'music-script-row.png')
// From the Notes list on the board, the note opens where the line is.
await script.locator('.board-views button[data-view="board"]').click()
await script.locator('#notes-list .prompt-note-row').click()
await script.waitForFunction(() => boardView === 'make' && document.activeElement?.closest('#make-music .prompt-note'))
await script.context().close()
ok('the script\'s music row: Mood, Tempo, Instruments, Lifts and hits and Avoid, each with Note; a note reaches the agent under "## Notes on the music" with "music.tempo" to change, and opens on the music card from the Notes list')

// ---- The Make view, with the studio server, a helper and the Atlas mock. The mock's music is 16 s of a tone.
const media = join(repo, 'media')
mkdirSync(media)
const tone = (file, seconds) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `aevalsrc=0.4*sin(2*PI*220*t)*(0.6+0.4*sin(2*PI*2*t)):s=44100:d=${seconds}`, '-ac', '2', file])
tone(join(media, 'music.wav'), 16)
tone(join(media, 'mine.wav'), 20)
const mock = await startMediaMock({ audio: readFileSync(join(media, 'music.wav')) })
const atlas = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none' }
const env = { ...process.env, ...atlas }
const studio = await startStudio(atlas)
const inbox = spawn(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), '.storyboard/beats'], { cwd: repo, env })
process.on('exit', () => inbox.kill())
let inboxOut = ''
inbox.stdout.on('data', (chunk) => { inboxOut += chunk })
inbox.stderr.on('data', (chunk) => { inboxOut += chunk })

const page = await open()
// The card comes first, above the shots, ready: every model with its price, Suno v6 picked, How many,
// Make priced. A model picked before for every video, as the studio once kept it, does not hold.
await page.evaluate(() => localStorage.setItem('prontend-studio:music-model', 'elevenlabs/music-v2.5/text-to-music'))
await reopen(page)
assert.deepEqual(await page.locator('#make-view > *').evaluateAll(parts => parts.map(part => part.className)), ['make-top', 'music-card', 'make-scroll', 'make-foot'])
assert.equal(await card(page).getAttribute('data-state'), 'todo')
assert.deepEqual(await card(page).locator('.make-model option').allTextContents(), ['Suno v6 · $0.13 for 2 tracks', 'ElevenLabs Music v2.5 · $0.048', 'MiniMax Music 3.0 · $0.15', 'Sonilo v1.1 · $0.048'])
assert.equal(await card(page).locator('.make-model').inputValue(), 'suno/chirp-v6')
assert.equal(await words(card(page).locator('#music-make')), 'Make · $0.13')
await card(page).locator('.make-count button', { hasText: '2' }).click()
assert.equal(await words(card(page).locator('#music-make')), 'Make 2 takes · $0.26')
const leftToMake = async () => Number(/Left to make: the music, 5 pictures and 5 clips, about \$([\d.]+)\. Then export\.$/.exec(await page.locator('#step-now').textContent())?.[1])
const withSuno = await leftToMake()
// ElevenLabs and the others stay in the select: picking one prices Make, the Make sentence and the
// totals by it, and the video keeps it.
await card(page).locator('.make-model').selectOption('elevenlabs/music-v2.5/text-to-music')
assert.equal(await words(card(page).locator('#music-make')), 'Make 2 takes · $0.095')
const withElevenLabs = await leftToMake()
assert.ok(Math.abs(withSuno - withElevenLabs - 2 * (0.132 - 0.0475)) < 0.02, `the Make sentence prices the music by the model: $${withSuno} with Suno v6, $${withElevenLabs} with ElevenLabs`)
// The studio keeps it with the video, in models.json, and builds the round again with it, quietly.
const pickedMusic = () => {
  try { return builtBoard('round-3').picks.music }
  catch { return null }
}
for (let tries = 0; pickedMusic() !== 'elevenlabs/music-v2.5/text-to-music' && tries < 150; tries++) await new Promise(done => setTimeout(done, 100))
assert.equal(JSON.parse(readFileSync(join(videoDir, 'models.json'), 'utf8')).music, 'elevenlabs/music-v2.5/text-to-music')
await reopen(page)
assert.equal(await card(page).locator('.make-model').inputValue(), 'elevenlabs/music-v2.5/text-to-music', 'the pick stays for this video')
// The export confirm, with no music chosen.
await page.keyboard.press('f')
assert.match(await page.locator('#final-next').textContent(), / No music chosen: the film exports with the voice only\.$/)
await page.keyboard.press('Escape')
ok(`the Make view opens on the music card, above the shots: each model with its price, Suno v6 picked, "Make · $0.13", How many 2 "Make 2 takes · $0.26"; ElevenLabs picked "Make 2 takes · $0.095" and kept for the video; the Make sentence counts the music by the model, about $${withSuno} and $${withElevenLabs}; the export confirm says no music is chosen`)

// What use.json says, once it says what check wants.
const useFile = join(musicDir, 'use.json')
async function kept(check) {
  for (let tries = 0; tries < 100; tries++) {
    if (existsSync(useFile) && check(readJson(useFile))) return
    await new Promise(done => setTimeout(done, 50))
  }
  assert.fail(`use.json is ${existsSync(useFile) ? readFileSync(useFile, 'utf8') : 'missing'}`)
}
// Each take's words and its button, in order.
const tiles = target => card(target).locator('.music-tile').evaluateAll(list => list.map(tile => [tile.dataset.chosen, tile.innerText.replace(/\s+/g, ' ').replace(/^[▶❚]+ /, '').trim()]))

// Making: the progress in Make's place while Atlas Cloud works; then both takes land in place, and the
// first plays under the film by itself.
assert.equal(existsSync(useFile), false, 'no take plays yet')
mock.state.mode = 'hold'
await card(page).locator('#music-make').click()
await page.waitForFunction(() => document.querySelector('#make-music')?.dataset.state === 'making')
await card(page).locator('.board-progress').waitFor()
assert.match(await card(page).locator('.board-progress-line').textContent(), /Making 2 takes of the music with ElevenLabs Music v2\.5/)
await page.waitForFunction(() => document.querySelector('#make-music .board-progress-stage')?.textContent)
await shoot(page, 'music-making-light.png')
if (shotsDir) {
  await page.emulateMedia({ colorScheme: 'dark' })
  await shoot(page, 'music-making-dark.png')
  await page.emulateMedia({ colorScheme: 'light' })
}
const dark = await open({ colorScheme: 'dark' })
await dark.waitForFunction(() => document.querySelector('#make-music')?.dataset.state !== undefined)
mock.state.mode = 'ok'
await page.waitForFunction(() => document.querySelectorAll('#make-music .music-tile').length === 2, null, { timeout: 20000 })
await page.waitForFunction(() => document.querySelector('#make-music')?.dataset.state === 'made', null, { timeout: 20000 })
assert.equal(await card(page).locator('.make-pill').textContent(), 'Chosen ✓')
assert.deepEqual(await tiles(page), [['true', 'Take 1 16 s · ElevenLabs Music Playing in the film'], ['false', 'Take 2 16 s · ElevenLabs Music Use this']])
await kept(use => use.use === 1)
assert.equal(await page.evaluate(() => BOARD.music.use), 1, 'the page plays it at once, with no reload')
assert.match(await page.locator('#step-now').textContent(), /Left to make: 5 pictures and 5 clips, about \$[\d.]+\. Then export\.$/, 'nothing to pick')
const asked = mock.requests.filter(request => request.path === '/api/v1/model/generateAudio').map(request => JSON.parse(request.body.toString('utf8')))
assert.equal(asked.length, 2)
assert.deepEqual({ ...asked[0], prompt: undefined }, { model: 'elevenlabs/music-v2.5/text-to-music', prompt: undefined, duration: 16, force_instrumental: true })
assert.equal(asked[0].prompt, 'Instrumental background music for a short video, no vocals. Mood: Bright and driving, a morning with momentum. Tempo: About 118 bpm, a steady four on the floor. Instruments: Plucked synth, claps, warm bass, a light shaker. Lifts and hits: Lifts at the logo beat, one hit on the end card. Avoid: Vocals, calm pads, marimba.')
const take1 = readJson(join(musicDir, 'take-1.json'))
for (const field of ['n', 'file', 'model', 'prompt', 'seconds', 'price', 'lufs', 'at']) assert.ok(take1[field] !== undefined, `a take's record has ${field}`)
const loud = Number(/Integrated loudness:\s*I:\s*(-?[\d.]+) LUFS/.exec(spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', join(musicDir, 'take-1.mp3'), '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr)[1])
assert.equal(take1.lufs, loud, 'how loud the take is, measured as it landed')
assert.deepEqual(await page.evaluate(() => BOARD.music.takes.map(take => take.gain)), [evenGain(loud), evenGain(readJson(join(musicDir, 'take-2.json')).lufs)], 'the studio evens each take by it')
assert.deepEqual([take1.n, take1.file, take1.model, Math.round(take1.seconds), take1.price, take1.fake, take1.variant], [1, 'take-1.mp3', 'elevenlabs/music-v2.5/text-to-music', 16, 0, true, 'A-water'])
assert.equal(ledgerJob(take1.prediction).billed ?? ledgerJob(take1.prediction).estimate, 0.0475, 'the ledger keeps what the take cost')
assert.deepEqual(take1.line, LINE)
assert.ok(existsSync(join(musicDir, 'take-2.mp3')))
// Its takes made with ElevenLabs, the video opens on it in a browser that never picked a model.
for (let tries = 0; builtBoard('round-3').music.model !== 'elevenlabs/music-v2.5/text-to-music' && tries < 100; tries++) await new Promise(done => setTimeout(done, 100))
const fresh = await open()
assert.equal(await card(fresh).locator('.make-model').inputValue(), 'elevenlabs/music-v2.5/text-to-music', 'a video made with another model keeps it')
assert.equal(await words(card(fresh).locator('#music-make')), 'Make another · $0.048')
await fresh.context().close()
ok('Make 2 takes: the progress in the card while Atlas Cloud works, then both land in place with their length, take 1 playing in the film by itself, kept in music/use.json; each asks ElevenLabs for 16 s, instrumental, the line in words; music/take-<n>.json holds { n, file, model, prompt, seconds, price, lufs, at }; a browser that never picked a model opens the video on ElevenLabs, the model of its takes')

// No music: none plays, kept in music/use.json, and with takes and none chosen the step bar asks to
// pick one.
await card(page).locator('.music-none-button').click()
await kept(use => use.use === null)
assert.equal(await card(page).locator('.make-pill').textContent(), 'Pick a take')
assert.deepEqual((await tiles(page)).map(([chosen, text]) => [chosen, text.split(' ').slice(-2).join(' ')]), [['false', 'Use this'], ['false', 'Use this']])
assert.match(await page.locator('#step-now').textContent(), /Pick the music\. Then export\.$/)
ok('No music: no take plays, kept in music/use.json, the pill says Pick a take and the step bar Pick the music')

// A take that fails: the card says so, and the take is kept with the others, at no cost.
mock.state.mode = 'failed'
await card(page).locator('.make-count button', { hasText: '1' }).click()
await card(page).locator('#music-make').click()
await page.waitForFunction(() => document.querySelector('#make-music')?.dataset.state === 'failed', null, { timeout: 20000 })
assert.equal(await card(page).locator('.make-pill').textContent(), 'Didn\'t work')
assert.match(await card(page).locator('.board-step-note').textContent(), /ElevenLabs Music v2\.5/)
mock.state.mode = 'ok'
const failed = readdirSync(musicDir).filter(file => /^take-failed-.*\.json$/.test(file))
assert.equal(failed.length, 1)
assert.match(readJson(join(musicDir, failed[0])).error, /did not pass review/)
ok('a take that failed: "Didn\'t work" on the card in plain words; its record kept with the error')

// Use this on take 2: ringed, Playing in the film, kept in music/use.json; then how loud.
await card(page).locator('.music-tile', { hasText: 'Take 2' }).locator('.music-use').click()
assert.deepEqual(await tiles(page), [['false', 'Take 1 16 s · ElevenLabs Music Use this'], ['true', 'Take 2 16 s · ElevenLabs Music Playing in the film']])
assert.equal(await card(page).locator('.music-tile[data-chosen="true"] .music-use').isDisabled(), true)
assert.equal(await card(page).locator('.make-pill').textContent(), 'Chosen ✓')
assert.doesNotMatch(await page.locator('#step-now').textContent(), /Pick the music/)
await kept(use => use.use === 2)
assert.deepEqual(await card(page).locator('.music-levels button').allTextContents(), ['Quiet', 'Normal', 'Loud'])
assert.equal(await card(page).locator('.music-levels button[aria-pressed="true"]').textContent(), 'Normal')
await card(page).locator('.music-levels button', { hasText: 'Loud' }).click()
await kept(use => use.use === 2 && use.level === 'loud')
assert.equal(await page.evaluate(() => BOARD.music.level), 'loud')
await page.keyboard.press('f')
assert.doesNotMatch(await page.locator('#final-next').textContent(), /No music chosen/)
await page.keyboard.press('Escape')
ok('Use this on take 2 rings it, marks it Playing in the film and plays it under the film, kept in music/use.json; Music under the voice is Normal, Loud is kept the same way; the export confirm no longer says there is no music')

// A file of your own: kept as the next take, evened as one made is, and played under the film.
await page.locator('input.music-own-input').setInputFiles(join(media, 'mine.wav'))
await page.waitForFunction(() => document.querySelectorAll('#make-music .music-tile').length === 3, null, { timeout: 20000 })
await kept(use => use.use === 3)
assert.equal(await words(card(page).locator('.music-tile[data-chosen="true"] .music-about')), 'Take 3 20 s · mine.wav')
assert.deepEqual(Object.entries(readJson(join(musicDir, 'take-3.json'))).filter(([key]) => ['n', 'model', 'own', 'original', 'price', 'seconds'].includes(key)), [['n', 3], ['model', 'own'], ['original', 'mine.wav'], ['seconds', 20], ['price', 0], ['own', true]])
assert.equal(typeof readJson(join(musicDir, 'take-3.json')).lufs, 'number', 'measured as a made take is')
assert.equal(readdirSync(join(videoDir, '.build/music')).filter(file => file.startsWith('upload-')).length, 0, 'the upload goes once it is kept')
await card(page).locator('.music-tile', { hasText: 'Take 2' }).locator('.music-use').click()
await kept(use => use.use === 2)
ok('Use my own file: kept as take 3, 20 s, played under the film at once; the upload is not kept twice')

// Every take kept: the three made and the one that failed, after the helper built the round again.
let rebuilt = builtBoard('round-3')
for (let tries = 0; tries < 100 && rebuilt.music.use !== 2; tries++) {
  await new Promise(done => setTimeout(done, 50))
  rebuilt = builtBoard('round-3')
}
assert.deepEqual(rebuilt.music.takes.map(take => [take.n, take.file]), [[1, 'take-1.mp3'], [2, 'take-2.mp3'], [3, 'take-3.mp3']])
assert.deepEqual(rebuilt.music.attempts.map(item => [item.name, Boolean(item.error)]).sort(), [['Failed take', true], ['Take 1', false], ['Take 2', false], ['Take 3 · mine.wav', false]])
assert.deepEqual([rebuilt.music.use, rebuilt.music.level], [2, 'loud'])
ok('every take kept: takes 1 to 3 and the failed one, after the round is built again, and in the takes list at what each cost')

// Both themes at 1440 x 900, with take 2 chosen; the card takes the tokens of each.
await page.reload()
await page.waitForSelector('body[data-ready="true"]')
await dark.reload()
await dark.waitForSelector('body[data-ready="true"]')
assert.equal(await words(card(page).locator('.takes-open')), '4 takes', 'the takes the fake made cost nothing')
await card(page).locator('.takes-open').click()
assert.deepEqual(await page.locator('#takes-panel .takes-name').allTextContents(), ['Take 3 · mine.wav', 'Failed take', 'Take 2', 'Take 1'])
await page.keyboard.press('Escape')
await page.evaluate(() => document.activeElement?.blur())
await shoot(page, 'music-chosen-light.png')
await shoot(dark, 'music-chosen-dark.png')
const look = target => card(target).evaluate((node) => {
  const style = getComputedStyle(node)
  const ring = getComputedStyle(node.querySelector('.music-tile[data-chosen="true"]'))
  return { background: style.backgroundColor, text: style.color, ring: ring.borderColor }
})
const [lightLook, darkLook] = [await look(page), await look(dark)]
assert.notEqual(lightLook.background, darkLook.background)
assert.deepEqual([lightLook.background, darkLook.background], await Promise.all([page, dark].map(target => target.evaluate(() => { const probe = document.createElement('div'); probe.style.background = 'var(--chrome)'; document.body.append(probe); const colour = getComputedStyle(probe).backgroundColor; probe.remove(); return colour }))))
await dark.context().close()
ok('both themes: the card is the chrome colour of each, light and dark, take 2 ringed')

// ---- The animatic: take 2 from 0:00 under the voice, dipping while the narrator speaks.
await page.evaluate(() => setView('board'))
await page.evaluate(() => {
  window.musicSamples = []
  const sample = () => {
    if (playing?.music) window.musicSamples.push([playhead, musicAudio.volume, musicAudio.paused, musicAudio.currentTime])
    if (window.musicSamples.length < 400) requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
})
await page.click('#board-play')
await page.waitForFunction(() => playhead > 7, null, { timeout: 15000 })
const samples = await page.evaluate(() => window.musicSamples)
await page.click('#board-play')
// The spans film.mjs mixes by, from each line's first word to its last, at the take's own times.
const spans = takeLines.map(line => [line.from + line.words[0].start, line.from + line.words[line.words.length - 1].end])
// The take evened by its gain, at Loud: down by dip while a line is said, back up by MUSIC_RELEASE.
const { gain, dip } = MUSIC_LEVELS.loud
const even = evenGain(readJson(join(musicDir, 'take-2.json')).lufs)
const clamp = value => Math.max(0, Math.min(1, value))
const expected = (at) => {
  const under = spans.reduce((most, [from, to]) => Math.max(most, at <= to ? clamp((at - from + MUSIC_RAMP) / MUSIC_RAMP) : Math.exp((to - at) / MUSIC_RELEASE)), 0)
  return Math.min(1, 10 ** ((even + gain - dip * under) / 20) * clamp(at / 0.3) * clamp((15 - at) / 1.3))
}
const FRAME = 1 / 30
const steady = samples.filter(([at]) => at > 0.5)
assert.ok(steady.length > 60, `${steady.length} frames sampled`)
for (const [at, volume] of steady) {
  const near = [at - FRAME, at, at + FRAME].map(expected)
  assert.ok(volume >= Math.min(...near) - 1e-6 && volume <= Math.max(...near) + 1e-6, `at ${at.toFixed(3)} s the music is at ${volume.toFixed(4)}, not within a frame of ${near.map(value => value.toFixed(4)).join(' / ')}`)
}
const down = 10 ** ((even + gain - dip) / 20)
const up = 10 ** ((even + gain) / 20)
assert.ok(steady.some(([at, volume]) => at > 4 && at < 5.5 && Math.abs(volume - down) < 1e-3), 'down while shot 3\'s line is said')
assert.ok(steady.some(([at, volume]) => at > 1.7 && at < 1.95 && volume > down * 1.05 && volume < up / 2), 'on its way back up between lines, slowly, as the carve comes back')
assert.ok(steady.every(([, , paused]) => !paused), 'the music plays the whole time')
assert.ok(steady.every(([at, , , second]) => Math.abs(second - at) < 0.35), 'the music\'s second follows the film\'s')
ok(`the animatic: take 2 plays from 0:00, evened by ${even} dB and at Loud, ${(20 * Math.log10(up)).toFixed(0)} dB, ${dip} dB lower while the narrator speaks and back up over ${MUSIC_RELEASE} s, in step with each line's words within a frame over ${steady.length} frames`)

// The Music switch beside Sound: off, the voice plays alone; Sound off silences both.
assert.equal(await page.locator('.board-music').textContent(), 'Music: on')
await page.locator('.board-music').click()
assert.equal(await page.locator('.board-music').textContent(), 'Music: off')
await page.evaluate(() => seek(currentBoard(), 0))
await page.click('#board-play')
await page.waitForFunction(() => playhead > 0.6)
assert.deepEqual(await page.evaluate(() => [musicAudio.paused, playing.music, lineAudio.get('voice-takes/take-1.mp3').paused]), [true, null, false])
await page.click('#board-play')
await page.locator('.board-music').click()
await page.locator('.board-voice').click()
await page.click('#board-play')
await page.waitForFunction(() => playhead > 0.6)
assert.deepEqual(await page.evaluate(() => [musicAudio.paused, playing.music]), [true, null])
await page.click('#board-play')
await page.locator('.board-voice').click()
await page.context().close()
ok('the Music switch sits beside Sound: off, the voice plays alone; Sound off silences the music too')

// ---- A phone: the card is the first card, the takes and Make above the line, every target 44 px or
// more.
const phone = await open({ options: PHONE })
assert.equal(await phone.locator('#make-view > :nth-child(2)').getAttribute('id'), 'make-music')
const top = locator => locator.evaluate(node => node.getBoundingClientRect().top)
assert.ok(await top(card(phone).locator('.music-takes')) < await top(card(phone).locator('.music-line')), 'the takes come before the line')
const small = await card(phone).locator('button, select').evaluateAll(controls => controls.filter(control => control.checkVisibility()).map(control => [control.className || control.tagName, Math.round(control.getBoundingClientRect().height), Math.round(control.getBoundingClientRect().width)]).filter(([, height, width]) => height < 44 || width < 44))
assert.deepEqual(small, [], 'every target in the card is 44 px or more')
assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll')
await shoot(phone, 'music-phone.png')
await phone.locator('.make-open-sheet').click()
assert.equal(await phone.locator('#make-sheet .make-sheet-group').first().getAttribute('data-column'), 'music')
// The sheet's music: the card's Model and How many above its Make, priced on them. A pick there is the
// video's pick, on the card too and kept in models.json, and a press keeps the focus in the sheet.
const sheetMusic = phone.locator('#make-sheet .make-sheet-group[data-column="music"]')
assert.deepEqual(await sheetMusic.locator('.make-model option').allTextContents(), await card(phone).locator('.make-model option').allTextContents(), 'the same models and prices as the card')
assert.equal(await sheetMusic.locator('.make-model').inputValue(), 'elevenlabs/music-v2.5/text-to-music', 'the video\'s pick')
await sheetMusic.locator('.make-count button', { hasText: '2' }).click()
assert.equal(await phone.evaluate(() => document.activeElement.closest('#make-sheet') && document.activeElement.dataset.focus), 'sheet music count 2')
await sheetMusic.locator('.make-model').selectOption('minimax/music-3.0')
assert.equal(await words(sheetMusic.locator('.make-all')), 'Make 2 takes of the music · $0.30')
assert.equal(await card(phone).locator('.make-model').inputValue(), 'minimax/music-3.0', 'the card follows')
for (let tries = 0; pickedMusic() !== 'minimax/music-3.0' && tries < 150; tries++) await new Promise(done => setTimeout(done, 100))
assert.equal(JSON.parse(readFileSync(join(videoDir, 'models.json'), 'utf8')).music, 'minimax/music-3.0')
const sheetSmall = await sheetMusic.locator('button, select').evaluateAll(controls => controls.filter(control => control.checkVisibility()).map(control => [control.className || control.tagName, Math.round(control.getBoundingClientRect().height), Math.round(control.getBoundingClientRect().width)]).filter(([, height, width]) => height < 44 || width < 44))
assert.deepEqual(sheetSmall, [], 'every target in the sheet\'s music is 44 px or more')
assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll')
await shoot(phone, 'music-sheet-phone.png')
await phone.context().close()
ok('phone, 390 x 844: the music card first, its takes and Make above the line, every target 44 px or more, no sideways scroll; Make all\'s sheet opens on the music, with the card\'s Model and How many: MiniMax Music 3.0 and 2 picked there "Make 2 takes of the music · $0.30", on the card too and kept for the video')

// ---- No take chosen, with a Music: file in the brief: it plays in the take's place at Normal, as the
// export plays it, and nothing asks for music or says the film is voice only.
tone(join(musicDir, 'bed.wav'), 16)
writeFileSync(join(videoDir, 'brief.md'), `${readFileSync(join(videoDir, 'brief.md'), 'utf8')}\nMusic: music/bed.wav\n`)
build('round-3')
const fallback = await open()
await card(fallback).locator('.music-none-button').click()
await kept(use => use.use === null)
for (let tries = 0; tries < 100 && builtBoard('round-3').music.use !== null; tries++) await new Promise(done => setTimeout(done, 50))
await fallback.reload()
await fallback.waitForSelector('body[data-ready="true"]')
assert.equal(await fallback.evaluate(() => BOARD.music.brief), 'music/bed.wav')
assert.deepEqual([await card(fallback).getAttribute('data-state'), await card(fallback).locator('.make-pill').textContent()], ['made', 'From the brief'])
assert.match(await card(fallback).locator('.music-make').innerText(), /The film plays music\/bed\.wav, the brief's Music: line, until a take is chosen\./)
assert.doesNotMatch(await fallback.locator('#step-now').textContent(), /music/)
await fallback.keyboard.press('f')
assert.doesNotMatch(await fallback.locator('#final-next').textContent(), /No music chosen/)
await fallback.keyboard.press('Escape')
await fallback.evaluate(() => setView('board'))
await fallback.click('#board-play')
await fallback.waitForFunction(() => playing?.music && playhead > 0.5)
assert.deepEqual(await fallback.evaluate(() => [musicAudio.src.endsWith('music/bed.wav'), musicAudio.paused, playing.music.level]), [true, false, 'normal'])
await fallback.click('#board-play')
await fallback.context().close()
ok('no take chosen and Music: music/bed.wav in the brief: the card says the brief\'s file plays, the step bar asks for no music, the export confirm does not say voice only, and the animatic plays it at Normal')

assert.deepEqual(errors, [])
assert.doesNotMatch(inboxOut + studio.output(), new RegExp(MOCK_KEY), 'the key never reaches the helper\'s or the studio server\'s output')
await browser.close()
await mock.close()
inbox.kill()
await studio.stop()
console.log('music checks passed')
