// The storyboard skill: the timing and prompt rules in board.mjs, the plain words the studio says,
// building and checking the fixture's concepts, script and board rounds (two of its frames 3D sets,
// one with the real app on a phone), the lock on an approved shot, the studio (the shot panel's
// tabs, timeline, approve, a note at a moment, the animatic and a shot's camera move drawn live),
// clips and the voice-over made against a mock of Atlas Cloud, so no key is needed and nothing is
// spent, and the export. Then reel.test.mjs: starting from a video you like, studied on this Mac;
// phone.test.mjs: the studio on a phone, and the ruler at every width;
// play.test.mjs: what the animatic plays on Result and on Blockout; make.test.mjs: the Make tab, its
// jobs side by side, and notes on a shot's prompts; studio-make.test.mjs: Make in the studio server,
// with or without a helper, across a restart, each failure in plain words, annotating and on a phone;
// makeview.test.mjs: the Make view and its film; large.test.mjs: a picture or clip opened large; makeall.test.mjs: one press of Make all;
// make-notes.test.mjs: every kind of note from the Make view, sent to the chat that listens;
// count.test.mjs: one count of the clips made, for every place; cheaper.test.mjs: clips as long as the
// film shows them, and the line before one that would be wasted;
// voice.test.mjs: the voice-over as one take, cut per shot; sound.test.mjs: the order, with the sound
// made before the board; voices.test.mjs and voices-studio.test.mjs: a voice for each person in the story;
// talking.test.mjs and talking-studio.test.mjs: someone who says the line on camera;
// told.test.mjs and told-studio.test.mjs: a voice-over, UGC or a drama, chosen in the Idea step;
// missing-line.test.mjs: a take with a line missing or cut short, and the warning before its film;
// words.test.mjs: a line, a headline and how a line is said, changed in the studio;
// word-times.test.mjs: word times fitted to
// the take's sound, and older takes refitted on their next build; beats.test.mjs: the script as a beat
// table, the word times, the safe zones, the checks and every take kept; motion.test.mjs: motion
// graphics and transitions; motion-notes.test.mjs: notes on motion graphics; pause.test.mjs: Pause
// holding the frame that played, and the Blockout | Result switch; film.test.mjs: the whole film,
// rendered from Ready to post; film-save.test.mjs: Download film, saved from a file, through the
// server and on a phone, and the note when the board changed since; film-check.test.mjs: the check of
// a finished film; bed.test.mjs: the music bed
// carved under the voice in the film; heard.test.mjs: the music heard under the voice in the
// animatic, by the tab's own sound; silence.test.mjs: no sound without a press, and none left playing
// on a switch of view or shot; verify-media.test.mjs: verify and the files a round loads from
// beside it, folder by folder;
// cast.test.mjs: the cast, the picture prompt's parts and checks, and the picture check;
// subtitles.test.mjs: subtitles that follow the voice; and music.test.mjs: the film's music bed.
// Run: node test/storyboard/storyboard.test.mjs [folder for screenshots]
import { ledgerJob } from '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { cameraClause, checkShot, movesIn, readBrief, spokenLine, timeShots, voMeter } from '../../skills/storyboard/scripts/board.mjs'
import { reportedCost } from '../../skills/blockout/scripts/atlas.mjs'
import { clipRate, clipSeconds, DEFAULT_VIDEO_MODEL, findVideoModel, takeText, videoRequest } from '../../skills/storyboard/scripts/video-models.mjs'
import { framingWords, moveWords, thenWords } from '../../skills/storyboard/scripts/plain.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { sayTake } from './say-take.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/storyboard/scripts')
const shotsDir = process.argv[2] ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const repo = mkdtempSync(join(tmpdir(), 'storyboard-test-'))
const videoDir = join(repo, '.storyboard/video')
cpSync(join(here, 'video'), videoDir, { recursive: true })
const exec = promisify(execFile)
// Async, so a mock in this process can answer the script.
async function run(script, args, env = {}) {
  try {
    const { stdout, stderr } = await exec(process.execPath, [join(scripts, script), ...args], { cwd: repo, env: { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', ...env }, encoding: 'utf8', maxBuffer: 1 << 24 })
    return { code: 0, out: stdout + stderr }
  }
  catch (error) {
    return { code: error.code, out: `${error.stdout}${error.stderr}` }
  }
}
const ok = text => console.log(`ok  ${text}`)
const boardOf = round => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, `${round}.html`), 'utf8'))[1])

// ---- board.mjs: timing, the spoken line, the camera clause, the rules a shot keeps.
const brief = readBrief(videoDir)
assert.equal(brief.length, 12)
assert.match(brief.voice.direction, /^Say this warmly/)
const [estimated] = timeShots([{ id: 'a', vo: 'Sixteen words that run on and on past the end of a five second shot today.', duration: 5 }])
assert.equal(voMeter(estimated), '16 words · 6.4 s · shot is 5 s · 1.4 s over')
const [heard] = timeShots([{ id: 'a', vo: 'One tap and she is in.', duration: 3 }], { a: 1.9 })
assert.equal(voMeter(heard), '6 words · read in 1.9 s · shot is 3 s · fits')
assert.equal(spokenLine({ vo: 'Try Acme free.' }, brief), 'Try Ack me free.')
assert.equal(spokenLine({ vo: 'Try Acme free.', say: 'Try it free.' }, brief), 'Try it free.')
assert.deepEqual(movesIn(cameraClause('The camera pushes in slowly as Ana pans her phone left.')), ['push-in'])
const shot = { id: 'x', duration: 3, action: 'Ana taps.', move: 'push-in, slow', still: 'generate', start: 'A cafe counter in 16:9', motion: 'The camera pushes in and pans left as Ana taps for 3 seconds.', super: 'One tap' }
const checked = checkShot({ ...timeShots([shot])[0] }, { stage: 'round', drawn: true, regions: [{ id: 'super' }], brief, model: findVideoModel(DEFAULT_VIDEO_MODEL) })
assert.ok(checked.problems.some(line => /start prompt says "16:9"/.test(line)), checked.problems.join('\n'))
assert.ok(checked.problems.some(line => /motion prompt names 2 camera moves/.test(line)), checked.problems.join('\n'))
assert.ok(checked.problems.some(line => /motion prompt says "3 seconds"/.test(line)), checked.problems.join('\n'))
ok('board.mjs: VO estimate and measured length, the spoken line, one camera move, no sizes or durations in prompts')

// ---- The studio's plain words for the film terms, and the scripts it is made of.
assert.equal(framingWords('MCU', 'slightly low'), 'From the chest up, looking up from below')
assert.equal(framingWords('extreme wide', 'overhead'), 'The whole place, from far away, from straight above')
assert.equal(moveWords('pan-left', 'fast'), 'The camera quickly turns left')
assert.equal(moveWords('static', 'slow'), 'The camera stays still')
assert.equal(thenWords({ type: 'push', direction: 'left' }, 4), 'Slides left into shot 4')
assert.equal(thenWords({ type: 'match' }, 3), 'Cuts on the same picture to shot 3')
assert.equal(thenWords(undefined, 2), 'Straight cut to shot 2')
assert.equal(thenWords({ type: 'fade' }, null), 'The video ends')
// viewer.js and board.js share one global scope in the studio, so a name in both replaces one of them.
const topNames = file => new Set([...readFileSync(resolve(here, '../../skills/design-loop/scripts', file), 'utf8').matchAll(/^(?:async )?(?:function|const|let|var|class) (\w+)/gm)].map(match => match[1]))
const viewerNames = new Set(['prompts.js', 'viewer.js', 'phone.js'].flatMap(file => [...topNames(file)]))
assert.deepEqual([...topNames('board.js')].filter(name => viewerNames.has(name)), [], 'board.js declares a name prompts.js, viewer.js or phone.js has')
// The storyboard's studio scripts are one script: a name in two of them is a SyntaxError.
const BOARD_SCRIPTS = ['frame-draw.js', 'board.js', 'motion.js', 'motion-notes.js', 'subtitle-draw.js', 'subtitles.js', 'beats.js', 'checks.js', 'takes.js', 'cast.js', 'music.js', 'sound.js', 'film.js', 'make.js']
const boardNames = BOARD_SCRIPTS.map(topNames)
for (const [index, names] of boardNames.entries()) {
  const others = new Set([...viewerNames, ...boardNames.filter((_, other) => other !== index).flatMap(each => [...each])])
  assert.deepEqual([...names].filter(name => others.has(name)), [], `${BOARD_SCRIPTS[index]} declares a name another studio script has`)
}
ok('plain words: framing, move and what comes next; board.js declares no name the other studio scripts have')

// ---- Models: a clip is made on the model picked for the video, Kling 3.0 Std unless another is, each
// request in that model's own fields.
const klingStd = findVideoModel(DEFAULT_VIDEO_MODEL)
const seedance2 = findVideoModel('bytedance/seedance-2.0/image-to-video')
const wan = findVideoModel('alibaba/wan-3.0-prime/image-to-video')
assert.equal(klingStd.name, 'Kling 3.0 Std')
assert.equal(clipSeconds(seedance2, 3), 4, 'Seedance makes 4 s at least')
assert.equal(clipSeconds(findVideoModel('google/veo3.1/image-to-video'), 7), 8)
assert.equal(clipSeconds(findVideoModel('google/veo3.1/image-to-video'), 9), null)
const kling = videoRequest(klingStd, { prompt: 'p', image: 'i', seconds: 3, sound: true, endImage: 'e', negative: 'n', lastFrame: true })
assert.deepEqual(kling, { model: klingStd.id, image: 'i', prompt: 'p', duration: 3, sound: true, end_image: 'e' })
const seedance = videoRequest(seedance2, { prompt: 'p', image: 'i', seconds: 4, sound: false, endImage: 'e', lastFrame: true })
assert.deepEqual(seedance, { model: seedance2.id, image: 'i', prompt: 'p', duration: 4, generate_audio: false, last_image: 'e', return_last_frame: true, resolution: '1080p', ratio: 'adaptive' })
// Kling with sound on bills 1.5 times its listed rate: a real 3 s clip came to $0.3213.
assert.equal(Math.round(clipRate(klingStd, true) * 3 * 10000) / 10000, 0.3213)
assert.equal(clipRate(klingStd, false), 0.0714)
assert.equal(clipRate(seedance2, true), 0.09)
assert.equal(reportedCost({ cost: '0.3213' }), 0.3213, 'Atlas sends the cost as text')
assert.equal(reportedCost({ cost: null }), undefined)
// A clip is what the film shows of it, the shot and the join after it, rounded up to a length the model makes.
assert.equal(clipSeconds(seedance2, 4), 4, 'a 4 s shot pays for 4 s')
assert.equal(clipSeconds(klingStd, 3), 3)
assert.equal(clipSeconds(klingStd, 5, 0.4), 6, 'a fade after it plays its end')
assert.equal(clipSeconds(klingStd, 2.6, 0.4), 3, 'only as much as the fade needs')
assert.equal(clipSeconds(klingStd, 2.5), 3)
assert.equal(clipSeconds(wan, 2), 2)
assert.equal(clipSeconds(findVideoModel('google/veo3.1/image-to-video'), 8), 8)
assert.equal(clipSeconds(findVideoModel('google/veo3.1/image-to-video'), 8, 0.4), null, 'too long with its fade')
ok('models: Kling 3.0 Std unless another is picked; each request in the model\'s own fields; Kling\'s price with sound; clips as long as the film shows them and no longer')

// ---- Build and check the fixture rounds.
for (const round of ['concepts', 'round-1', 'round-2']) {
  const built = await run('round.mjs', [`.storyboard/video/${round}`])
  assert.equal(built.code, 0, built.out)
}
assert.equal(boardOf('concepts').stage, 'concepts')
assert.equal(boardOf('round-1').stage, 'script')
const verified1 = await run('verify.mjs', ['.storyboard/video/round-1.html'])
assert.equal(verified1.code, 0, verified1.out)
assert.match(verified1.out, /timing: the VO runs past the shot: 17 words · 6\.8 s · shot is 3 s · 3\.8 s over/)
const verified2 = await run('verify.mjs', ['.storyboard/video/round-2.html'])
assert.equal(verified2.code, 0, verified2.out)
assert.match(verified2.out, /shots: 4 {2}runtime: A-tour 12 s {2}stage: board {2}pins: \d+ {2}problems: 0/)
assert.match(verified2.out, /changes since round-1: /)
assert.doesNotMatch(verified2.out, /is long/, 'the fixture labels are short names')
assert.ok(existsSync(join(videoDir, 'round-2-shots/A-tour--tap-in.clean.png')))
const board2 = boardOf('round-2')
assert.equal(board2.shots['A-tour--live'].still, 'frame', 'a real screen with no start prompt is its own start image')
assert.equal(board2.shots['A-tour--tap-in'].still, 'frame', 'a real screen is never sent to a picture model, even with a start prompt')
assert.equal(board2.shots['A-tour--tap-in'].realScreen, true)
assert.equal(board2.shots['A-tour--tap-in'].prompts.start, null)
assert.match(verified2.out, /prompt: the shot starts from a real app screen, which a picture model would redraw and bend, so it is never sent to one.*make the shot motion graphics.*\(A-tour--tap-in\)/)
assert.equal(board2.shots['A-tour--hook'].still, 'generate', 'a start prompt asks for a drawn still')
assert.equal(board2.shots['A-tour--end'].spoken, 'Try Ack me free.')
// The 3D sets: the frame camera placed from the shot's size and angle, the real app screen on the
// phone, the flat frames flat, and the live view in the round.
const hook2 = board2.shots['A-tour--hook']
assert.deepEqual(Object.keys(hook2.set.scene.camera).sort(), ['lens', 'lookAt', 'position'])
assert.deepEqual([hook2.plain.framing, hook2.plain.move], ['From the waist up, at eye level', 'The camera slowly moves closer'])
assert.deepEqual(board2.shots['A-tour--tap-in'].set.screens, { screen: 'screens/clock.png' })
assert.match(board2.pictures['screens/clock.png'], /^data:image\/png;base64,/)
assert.equal(board2.shots['A-tour--live'].set, null)
assert.match(readFileSync(join(videoDir, 'round-2.html'), 'utf8'), /import \{ liveView \} from 'blockout\/live\.mjs'/)
ok('rounds: concepts, a script round that flags the overrun, a board round that verifies with its changes since round-1, its 3D sets framed from each shot\'s size and angle with the real screen on the phone')

// ---- An approved shot is locked: a later round that changes it fails verify.
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-3'), { recursive: true, filter: source => !source.endsWith('changes.json') })
const board3File = join(videoDir, 'round-3/A-tour.board.json')
writeFileSync(board3File, readFileSync(board3File, 'utf8').replace('"id": "hook",', '"id": "hook", "approved": true,'))
assert.equal((await run('round.mjs', ['.storyboard/video/round-3'])).code, 0)
assert.equal((await run('verify.mjs', ['.storyboard/video/round-3.html'])).code, 0)
cpSync(join(videoDir, 'round-3'), join(videoDir, 'round-4'), { recursive: true, filter: source => !source.endsWith('changes.json') })
const board4File = join(videoDir, 'round-4/A-tour.board.json')
writeFileSync(board4File, readFileSync(board4File, 'utf8').replace('Seven a.m. The cafe opens.', 'Seven a.m. Doors open.'))
// The same round moves shot 2's super onto the phone's real screen and gives the counter a long label.
const tapIn4File = join(videoDir, 'round-4/A-tour--tap-in.scene.json')
const tapIn4 = JSON.parse(readFileSync(tapIn4File, 'utf8'))
tapIn4.flat[0].box = [700, 300, 520, 400]
tapIn4.objects[0].label = 'wooden counter, seen from above'
writeFileSync(tapIn4File, JSON.stringify(tapIn4))
assert.equal((await run('round.mjs', ['.storyboard/video/round-4'])).code, 0)
const locked = await run('verify.mjs', ['.storyboard/video/round-4.html'])
assert.equal(locked.code, 1)
assert.match(locked.out, /A-tour--hook: is approved and locked, but changed since round-3: narrator line/)
assert.match(locked.out, /A-tour--tap-in: #super covers the real screen\. Move the band to a clear part of the frame/)
assert.match(locked.out, /the label of #counter, "wooden counter, seen from above", is long\. Name it in one to three words/)
ok('lock: an approved shot copies forward; a change to it fails verify and names the field; a super over the real screen fails it, a long label warns')

// ---- A round built from an older one, as Approve frames on round 3 asks once round 4 is newer, is
// checked against the round its changes.json names in from, never the round before it by number. In a
// copy of the lab, so the rounds after this see none of it.
const olderDir = join(repo, '.storyboard/older')
cpSync(videoDir, olderDir, { recursive: true })
cpSync(join(olderDir, 'round-3'), join(olderDir, 'round-5'), { recursive: true, filter: source => !source.endsWith('changes.json') })
assert.equal((await run('round.mjs', ['.storyboard/older/round-5'])).code, 0)
const byNumber = await run('verify.mjs', ['.storyboard/older/round-5.html'])
assert.match(byNumber.out, /A-tour--hook: is approved and locked, but changed since round-4: narrator line/, 'with no from, round 5 is checked against round 4')
writeFileSync(join(olderDir, 'round-5/changes.json'), `${JSON.stringify({ round: 'round-5', from: 'round-3' }, null, 2)}\n`)
assert.equal((await run('round.mjs', ['.storyboard/older/round-5'])).code, 0)
const byFrom = await run('verify.mjs', ['.storyboard/older/round-5.html'])
assert.equal(byFrom.code, 0, byFrom.out)
assert.doesNotMatch(byFrom.out, /changed since/)
ok('lock: a round built from an older round, with "from": "round-3" in its changes.json, is checked against round 3, so round 4\'s changes do not lock it')

// ---- A filmed shot's frame is a 3D scene. In a copy of the lab: the hook drawn as a flat SVG of Ana
// fails verify and names the fix, while the real screen that fills the live shot's frame stays an
// SVG. Then the hook as a split screen, one scene with "panels", Ana and Mia each in a set of their
// own, framed from the shot's size: verify passes, and the shot plays its flat frame, not a live set.
const flatDir = join(repo, '.storyboard/flat')
cpSync(videoDir, flatDir, { recursive: true })
const flatRound = join(flatDir, 'round-2')
const hookScene = JSON.parse(readFileSync(join(flatRound, 'A-tour--hook.scene.json'), 'utf8'))
rmSync(join(flatRound, 'A-tour--hook.scene.json'))
writeFileSync(join(flatRound, 'A-tour--hook.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" font-family="system-ui, sans-serif" font-size="34" fill="#4d4d4d">
  <rect width="1920" height="1080" fill="#f2f2f2"/>
  <g id="counter"><rect x="0" y="700" width="1920" height="380" fill="#d9d9d9"/><text x="40" y="760">Counter</text></g>
  <g id="ana"><rect x="760" y="160" width="400" height="760" fill="#bfbfbf"/><text x="800" y="220">Ana behind the counter</text></g>
</svg>
`)
assert.equal((await run('round.mjs', ['.storyboard/flat/round-2'])).code, 0)
const drawnFlat = await run('verify.mjs', ['.storyboard/flat/round-2.html'])
assert.equal(drawnFlat.code, 1, drawnFlat.out)
assert.match(drawnFlat.out, /A-tour--hook: is filmed, but its frame is a flat SVG with #counter, #ana: people and places are a 3D scene\. Draw A-tour--hook\.scene\.json in place of A-tour--hook\.svg; a split screen is one scene with "panels", each with its own camera and set/)
assert.doesNotMatch(drawnFlat.out, /A-tour--live: is filmed/, 'a real screen that fills the frame stays an SVG')
rmSync(join(flatRound, 'A-tour--hook.svg'))
const [ana] = hookScene.objects.filter(object => object.id === 'ana')
const mia = { ...ana, id: 'mia', label: 'Mia', joints: undefined }
const set = (prefix, person) => [
  ...hookScene.objects.filter(object => object.shape !== 'mannequin' && !object.hand).map(object => ({ ...object, id: `${prefix}-${object.id}` })),
  person,
]
const splitHook = () => writeFileSync(join(flatRound, 'A-tour--hook.scene.json'), JSON.stringify({
  size: hookScene.size,
  light: hookScene.light,
  panels: [
    { box: [0, 0, 955, 1080], camera: { frame: 'ana' }, objects: set('a', ana) },
    { box: [965, 0, 955, 1080], camera: { frame: 'mia' }, objects: set('b', mia) },
  ],
}))
splitHook()
assert.equal((await run('round.mjs', ['.storyboard/flat/round-2'])).code, 0)
const drawnSplit = await run('verify.mjs', ['.storyboard/flat/round-2.html'])
assert.equal(drawnSplit.code, 0, drawnSplit.out)
assert.match(drawnSplit.out, /problems: 0/)
const splitBoard = JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(flatDir, 'round-2.html'), 'utf8'))[1])
assert.equal(splitBoard.shots['A-tour--hook'].set, null, 'a split screen plays its flat frame')
// Each person in its own panel, cut at the waist by the shot's MS; at WS, the whole figure shows.
const personBoxes = () => {
  const svg = readFileSync(join(flatDir, '.build/round-2/A-tour--hook.svg'), 'utf8')
  return Object.fromEntries(['ana', 'mia'].map((id) => {
    const rects = [...new RegExp(`<g id="${id}">\\s*<path d="([^"]*)"`).exec(svg)[1].matchAll(/M(\d+) (\d+)h(\d+)v(\d+)/g)].map(match => match.slice(1).map(Number))
    return [id, [Math.min(...rects.map(([x]) => x)), Math.min(...rects.map(([, y]) => y)), Math.max(...rects.map(([x, , w]) => x + w)), Math.max(...rects.map(([, y, , h]) => y + h))]]
  }))
}
const medium = personBoxes()
assert.ok(medium.ana[2] <= 955 && medium.mia[0] >= 965, `Ana in the left panel, Mia in the right: ${JSON.stringify(medium)}`)
assert.ok(medium.ana[3] >= 1076 && medium.mia[3] >= 1076, `MS cuts each person at the waist, at the frame's foot: ${JSON.stringify(medium)}`)
const flatBoardFile = join(flatRound, 'A-tour.board.json')
writeFileSync(flatBoardFile, readFileSync(flatBoardFile, 'utf8').replace('"size": "MS"', '"size": "WS"'))
assert.equal((await run('round.mjs', ['.storyboard/flat/round-2'])).code, 0)
const wide = personBoxes()
assert.ok(wide.ana[3] < 1060 && wide.ana[2] - wide.ana[0] < (medium.ana[2] - medium.ana[0]) * 0.6, `WS shows Ana whole and further off: ${JSON.stringify(wide.ana)} for ${JSON.stringify(medium.ana)} at MS`)
ok('3D frames: a filmed shot drawn as a flat SVG fails verify and names the fix, a real screen that fills the frame does not; a split screen of two panels verifies, each person framed from the shot\'s size in its own panel, played as its flat frame')

// ---- The studio: the timeline, approve, a note at a moment, the animatic, the script view.
const browser = await launchChromium()
const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage()
const errors = []
page.on('pageerror', error => errors.push(error.message))
page.on('console', message => message.type() === 'error' && errors.push(message.text()))
await page.goto(`${pathToFileURL(join(videoDir, 'round-3.html')).href}#b=board`)
await page.waitForSelector('body[data-ready="true"]')
assert.equal(await page.locator('.board-block').count(), 4)
assert.equal(await page.locator('.board-block[data-shot="A-tour--hook"]').getAttribute('data-approved'), 'locked')
await page.click('.board-block[data-shot="A-tour--tap-in"]')
await page.keyboard.press('a')
assert.equal(await page.locator('.board-block[data-shot="A-tour--tap-in"]').getAttribute('data-approved'), 'asked')
assert.match(await page.locator('#board-approve').textContent(), /Approved, not sent/)
await page.click('.board-block[data-shot="A-tour--live"]')
await page.keyboard.press('n')
await page.fill('#note-text', 'Hold the board a beat longer.')
await page.keyboard.press('Enter')
assert.equal(await page.locator('.board-moment').count(), 1)
const pins = await page.evaluate(() => notes.pins.map(pin => ({ label: pin.label, approve: Boolean(pin.approve), at: pin.at ?? null })))
assert.deepEqual(pins.map(pin => pin.label), ['A-tour--tap-in', 'A-tour--live'])
assert.ok(pins[0].approve && pins[1].at >= 6 && pins[1].at < 10, JSON.stringify(pins))
const message = await page.evaluate(() => noteLines({ pins: notes.pins, general: '' }).join('\n'))
assert.match(message, /### Shot 2, id tap-in/)
assert.match(message, /At: 00:0\d(\.\d)? into the video/)
// A click puts the playhead where it lands: at the card's left edge, so the hook has its 3 s to play.
await page.click('.board-block[data-shot="A-tour--hook"]', { position: { x: 4, y: 8 } })
await page.keyboard.press('Space')
await page.waitForTimeout(800)
assert.equal(await page.evaluate(() => document.body.dataset.playing), 'true')
assert.match(await page.locator('.board-slate').textContent(), /^Shot 1 · 0:0\d(\.\d)?$/)
assert.equal(await page.locator('#result-switch').isVisible(), false, 'no Blockout | Result switch while nothing is made')
await page.waitForSelector('.board-live[data-shown="true"]', { timeout: 5000 })
await page.keyboard.press('Escape')
assert.equal(await page.locator('.board-live').getAttribute('data-shown'), 'false')
// The shot panel: the shot's place, its story in plain words, the steps to make it, and its camera
// move played on its own.
await page.click('.board-block[data-shot="A-tour--tap-in"]')
assert.equal(await page.locator('.board-count').textContent(), 'Shot 2 of 4')
assert.match(await page.locator('.board-when').textContent(), /^0:03 – 0:06 · 3 seconds$/)
await page.click('#board-tab-story')
assert.match(await page.locator('.board-camera').textContent(), /Up close, looking down from above.*The camera stays still\..*CU · high · static/)
await page.click('#board-tab-make')
assert.equal(await page.locator('#board-tab-make').getAttribute('aria-selected'), 'true')
assert.match(await page.locator('#board-tab-make').textContent(), /^Make · [0-2] of 2 done$/)
assert.deepEqual(await page.locator('.board-step h3').allTextContents(), ['Picture', 'Moving clip'])
assert.match(await page.locator('#board-approve').textContent(), /Approved, not sent/)
// The Picture step says where it stands in its pill: a picture an earlier round made from the same
// sketch is chosen by itself; one from an old sketch asks for a pick, and Use this picture chooses it;
// none is not made yet. The hook draws its picture;
// tap-in starts from the real screen, so its frame is its picture.
assert.equal(await page.locator('.board-step', { has: page.locator('h3', { hasText: 'Picture' }) }).locator('.board-step-state').textContent(), 'Ready ✓')
await page.click('.board-block[data-shot="A-tour--hook"]')
const pictureStepCard = page.locator('.board-step', { has: page.locator('h3', { hasText: 'Picture' }) })
for (const [old, state, tag, button] of [
  [{ src: 'screens/clock.png', round: 'round-2', sameSketch: false }, 'Made · pick one', 'Made from the old sketch', 'Make a new one'],
  [{ src: 'screens/clock.png', round: 'round-2', sameSketch: true }, 'Chosen ✓', 'Made in Round 2 · the clip starts from it', 'Make another'],
  [null, 'Not made', null, 'Make the picture'],
]) {
  await page.evaluate((picture) => {
    if (picture) BOARD.shots['A-tour--hook'].oldPicture = picture
    else delete BOARD.shots['A-tour--hook'].oldPicture
    showShot('A-tour--hook')
  }, old)
  await page.click('#board-tab-make')
  assert.equal(await pictureStepCard.locator('.board-step-state').textContent(), state)
  assert.equal(await pictureStepCard.locator('.board-picture-old').count(), tag ? 1 : 0)
  if (tag) assert.equal(await pictureStepCard.locator('.board-picture-old .board-picture-pick').textContent(), tag)
  assert.ok((await page.locator('#board-picture-button').textContent()).startsWith(button), await page.locator('#board-picture-button').textContent())
  if (old && !old.sameSketch) {
    await pictureStepCard.locator('.board-use-old').click()
    assert.deepEqual([await pictureStepCard.locator('.board-step-state').textContent(), await pictureStepCard.locator('.board-picture-pick').textContent(), await page.evaluate(() => startImageFor(BOARD.shots['A-tour--hook']).still)], ['Chosen ✓', 'Made from the old sketch · the clip starts from it', 'clock.png'], 'Use this picture chooses it, and the clip starts from it')
    await page.evaluate(() => { delete lastResult['A-tour--hook']; document.dispatchEvent(new CustomEvent('studio:results')) })
  }
}
await page.click('#board-tab-story')
await page.click('.board-block[data-shot="A-tour--hook"]')
await page.click('.board-play-move')
await page.waitForSelector('.board-live[data-shown="true"]', { timeout: 5000 })
assert.deepEqual(await page.evaluate(() => [playing?.until, playing?.sketch]), [3 - 0.02, true], 'the shot plays its own camera move, to its end')
if (shotsDir) await page.screenshot({ path: join(shotsDir, 'storyboard-camera-move.png') })
await page.keyboard.press('Escape')
// The script: the beat table, a row a shot in plain words; a row click opens the shot, and while the
// board plays the row on screen is marked. beats.test.mjs checks the table in full.
await page.keyboard.press('v')
const scriptRows = page.locator('.beats-shot[data-shot]')
assert.equal(await scriptRows.count(), 4)
const hookRow = page.locator('.beats-shot[data-shot="A-tour--hook"]')
assert.match(await hookRow.locator('td[data-kind="picture"] .beats-sub').textContent(), /^From the waist up, at eye level · camera slowly moves closer$/)
assert.ok((await hookRow.locator('td[data-kind="vo"] .prompt-text').textContent()).length > 0 && await hookRow.locator('td[data-kind="vo"] .board-fit').count() === 1, 'the line and how it fits')
assert.doesNotMatch(await page.locator('.board-script').textContent(), /\bVO:|SFX|Super:/, 'no film shorthand in the studio\'s script')
const tapInRow = page.locator('.beats-shot[data-shot="A-tour--tap-in"]')
assert.equal(await tapInRow.locator('td[data-kind="headline"] .beats-headline').textContent(), 'One tap')
assert.deepEqual(await tapInRow.locator('td[data-kind="picture"] .board-chip').allTextContents(), ['Real app screen'])
await tapInRow.locator('td[data-kind="part"]').click()
assert.equal(await tapInRow.getAttribute('aria-current'), 'true')
assert.equal(await page.locator('.board-count').textContent(), 'Shot 2 of 4')
await page.keyboard.press('Space')
await page.waitForFunction(() => document.querySelector('.beats-shot[data-playing="true"]')?.dataset.shot === 'A-tour--tap-in', null, { timeout: 3000 })
assert.equal(await page.evaluate(() => document.body.dataset.boardView), 'script', 'the script stays up while the board plays')
await page.keyboard.press('Space')
assert.equal(await page.locator('.beats-shot[data-playing="true"]').count(), 0)
assert.equal(await hookRow.locator('.beats-thumb').getAttribute('src'), await page.evaluate(() => BOARD.shots['A-tour--hook'].thumb), 'the script shows the frame the timeline shows')
// On a desktop the step bar holds the views, their names whole at 900 px, and the top bar has no view
// switch. On a phone, 600 and 390 px, the switch stays in the top bar, which fits the screen.
for (const width of [900, 600, 390]) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 })
  const [steps, views] = await Promise.all(['#stepper button[data-view]', '.board-views button'].map(selector => page.locator(selector).evaluateAll(buttons => buttons.map(button => button.checkVisibility() && button.innerText.trim()))))
  if (width > 700) assert.deepEqual([steps, views], [['Script', 'Sound & voice', 'Board', 'Make', 'Ready to post'], [false, false, false, false, false]], `the step bar's views at ${width} px`)
  else assert.deepEqual(views, ['Script', 'Sound', 'Board', 'Make', 'Post'], `the view switch at ${width} px, in the steps' order`)
  assert.ok(await page.evaluate(() => document.querySelector('.topbar').scrollWidth <= innerWidth), `the top bar fits at ${width} px`)
}
await page.setViewportSize({ width: 900, height: 1000 })
assert.ok(await page.evaluate(() => document.querySelector('.topbar').getBoundingClientRect().height < 60), 'the top bar is one row at 900 px')
await page.setViewportSize({ width: 1600, height: 1000 })
await page.keyboard.press('v')
ok('studio: the locked shot, approve with A, a note at a moment with N, the moment in the message, the animatic on frames with the 3D set drawn live, the shot panel\'s Story and Make tabs, the Picture step\'s old picture, a shot\'s camera move, the script in plain words with the playing row marked, the step bar\'s views on a desktop and the view switch on a phone')

// ---- Clips and VO, against the mock: no key is sent anywhere but the API, and nothing is spent.
const media = join(repo, 'media')
mkdirSync(media)
await exec('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24', '-t', '4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(media, 'clip.mp4')])
// The voice model's take is real speech, every line of round 3 read on this Mac with say.
const spoken3 = Object.values(boardOf('round-3').shots).filter(shot => shot.vo).map(shot => shot.spoken)
const mock = await startMediaMock({ video: readFileSync(join(media, 'clip.mp4')), audio: sayTake(join(media, 'take.wav'), spoken3), lastFrame: readFileSync(join(videoDir, 'round-2-shots/A-tour--live.clean.png')) })
const env = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20' }
const noKey = await run('clip.mjs', ['.storyboard/video', '--round', '3', '--shot', 'A-tour--live'], { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: '' })
assert.equal(noKey.code, 1)
assert.match(noKey.out, /No Atlas Cloud API key/)
// A shot that starts from a real app screen is never sent to a picture model, whatever the round says.
const sentBefore = mock.requests.length
const realScreen = await run('../../blockout/scripts/generate.mjs', ['.storyboard/video', '--round', '3', '--variant', 'A-tour', '--screen', 'tap-in'], env)
assert.equal(realScreen.code, 1, realScreen.out)
assert.match(realScreen.out, /A-tour--tap-in starts from a real app screen\. A picture model would redraw it and bend it, so it is never sent to one: make the shot motion graphics/)
assert.equal(mock.requests.length, sentBefore, 'nothing goes to Atlas for a real screen')
const noStill = await run('clip.mjs', ['.storyboard/video', '--round', '3', '--shot', 'A-tour--hook'], env)
assert.match(noStill.out, /has no still yet. Make one with Make the picture/)
// The Clip column's model, picked for the video and kept in models.json, is the one Make uses. Picking
// sends nothing and costs nothing.
assert.equal(boardOf('round-3').picks.clip, DEFAULT_VIDEO_MODEL, 'Kling 3.0 Std until another is picked')
const unknown = await run('pick-model.mjs', ['.storyboard/video', '--round', '3', '--step', 'clip', '--model', 'acme/nothing'])
assert.equal(unknown.code, 1)
assert.match(unknown.out, /not a clip model/)
const sentBeforePick = mock.requests.length
const picked = await run('pick-model.mjs', ['.storyboard/video', '--round', '3', '--step', 'clip', '--model', 'bytedance/seedance-2.0/image-to-video'], env)
assert.equal(picked.code, 0, picked.out)
assert.equal(mock.requests.length, sentBeforePick, 'a pick sends nothing to Atlas')
assert.deepEqual(JSON.parse(readFileSync(join(videoDir, 'models.json'), 'utf8')), { clip: 'bytedance/seedance-2.0/image-to-video' })
assert.equal(boardOf('round-3').picks.clip, 'bytedance/seedance-2.0/image-to-video', 'the round is built again with the pick')
const final = await run('clip.mjs', ['.storyboard/video', '--round', '3', '--shot', 'A-tour--live', '--json'], env)
assert.equal(final.code, 0, final.out)
const generateVideo = mock.requests.filter(request => request.path === '/api/v1/model/generateVideo').map(request => JSON.parse(request.body))
assert.equal(generateVideo.length, 1)
assert.equal(generateVideo[0].model, 'bytedance/seedance-2.0/image-to-video')
assert.equal(generateVideo[0].duration, 4, 'a 4-second shot gets a 4-second clip')
assert.equal(generateVideo[0].return_last_frame, true)
assert.equal(generateVideo[0].prompt, board2.shots['A-tour--live'].prompts.motion)
const voice = await run('voice.mjs', ['.storyboard/video', '--round', '3'], env)
assert.equal(voice.code, 0, voice.out)
const audio = mock.requests.filter(request => request.path === '/api/v1/model/generateAudio').map(request => JSON.parse(request.body))
assert.equal(audio.length, 1, 'one take for every line')
assert.ok(audio[0].model === 'google/gemini-2.5-pro-tts' && audio[0].voice === 'Leda')
assert.equal(audio[0].text, takeText(brief.voice.direction, spoken3))
assert.equal(audio[0].text.split('\n').at(-1), 'Try Ack me free.', 'the spoken URL')
const record = JSON.parse(readFileSync(join(videoDir, 'clips/live-clip-1.json'), 'utf8'))
assert.deepEqual([record.fake, record.estimate], [true, 0], 'a job the fake made costs nothing in its record')
assert.equal(ledgerJob(record.prediction).estimate, 0.36, 'the ledger keeps its estimate')
assert.equal(record.start.kind, 'frame')
assert.ok(existsSync(join(videoDir, 'clips', record.lastFrame)))
for (const dir of ['clips', 'voice', 'voice-takes']) {
  for (const file of readdirSync(join(videoDir, dir)).filter(name => name.endsWith('.json'))) assert.ok(!readFileSync(join(videoDir, dir, file), 'utf8').includes(MOCK_KEY), `${file} holds no key`)
}
assert.ok(mock.requests.filter(request => request.path.startsWith('/outputs/')).every(request => !request.headers.authorization), 'downloads go without the key')
const board3 = boardOf('round-3')
assert.deepEqual([board3.shots['A-tour--live'].clips[0].take, board3.shots['A-tour--live'].clips[0].name, board3.shots['A-tour--live'].clipChosen], [1, 'Seedance 2.0', 'live-clip-1.mp4'], 'take 1, on the picked model, chosen as it lands')
assert.ok(board3.shots['A-tour--end'].voice.seconds > 0.8 && board3.shots['A-tour--end'].voice.seconds < 2.5, board3.shots['A-tour--end'].voice.seconds)
assert.match(board3.shots['A-tour--end'].meter, /read in \d\.\d s/)
const verified3 = await run('verify.mjs', ['.storyboard/video/round-3.html'])
assert.equal(verified3.code, 0, verified3.out)
ok('clips and VO: the clip on the model picked for the video, Seedance, from the real screen with its last frame, one take of every line with the brief\'s voice and the spoken URL, cut per shot, measured lengths in the timing, no key in any file, and verify lets the studio load them')

// The rebuilt round plays the clip in the animatic, with no mark for a draft or a final. The tab is on
// the same URL, so it leaves first to load the file again. A Frames round with anything made opens on
// Result.
await page.goto('about:blank')
await page.goto(`${pathToFileURL(join(videoDir, 'round-3.html')).href}#b=board`)
await page.waitForSelector('body[data-ready="true"]')
assert.equal(await page.evaluate(() => resultMode), true, 'Frames opens on Result once a clip is made')
assert.deepEqual(await page.locator('.board-block[data-shot="A-tour--live"] span').evaluateAll(spans => spans.map(span => span.textContent.trim()).filter(text => text === 'F' || text === 'P')), [], 'no F or P mark on the timeline\'s card')
await page.click('.board-block[data-shot="A-tour--live"]')
await page.click('#board-tab-make')
const clipCard = page.locator('.board-step', { has: page.locator('h3', { hasText: 'Moving clip' }) })
assert.equal(await clipCard.locator('.board-step-state').textContent(), 'Chosen ✓')
assert.match(await clipCard.locator('.board-poster').textContent(), /^Clip 1 · 4 sSeedance 2\.0 · plays in the animatic$/)
assert.match(await clipCard.locator('.board-poster').getAttribute('title'), /live-clip-1\.mp4, ≈ \$0\.000$/, 'the price stays out of the card: the estimate, which the fake\'s record keeps at 0')
await page.evaluate(() => { playhead = BOARD.shots['A-tour--live'].in })
await page.keyboard.press('Space')
await page.waitForTimeout(800)
const playingClip = await page.evaluate(() => ({ hidden: document.querySelector('.board-clip').hidden, src: document.querySelector('.board-clip').getAttribute('src'), slate: document.querySelector('.board-slate').textContent }))
assert.deepEqual([playingClip.hidden, playingClip.src], [false, 'clips/live-clip-1.mp4'])
assert.match(playingClip.slate, /^Shot \d · 0:\d\d(\.\d)?$/)
if (shotsDir) await page.screenshot({ path: join(shotsDir, 'storyboard-animatic-clip.png') })
await page.keyboard.press('Escape')
assert.deepEqual(await page.evaluate(() => [Boolean(playing), document.querySelector('.board-clip:not([hidden])')?.getAttribute('src')]), [false, 'clips/live-clip-1.mp4'], 'Esc stops the animatic on the clip\'s frame')
ok('studio: the shot\'s chosen clip plays in its place in the animatic, with no draft or final mark, and Esc stops it on its frame')

// ---- Export: each shot's clean start frame and board PNG, the prompts and the script. Kling is picked
// again first: shots.md names the model of the take each shot plays, else the one picked.
assert.equal((await run('pick-model.mjs', ['.storyboard/video', '--round', '3', '--step', 'clip', '--model', DEFAULT_VIDEO_MODEL])).code, 0)
const exported = await run('export.mjs', ['.storyboard/video/round-3'])
assert.equal(exported.code, 0, exported.out)
const finalDir = join(videoDir, 'final')
assert.deepEqual(readdirSync(finalDir).sort(), ['01-hook.board.png', '01-hook.start.png', '01-hook.voice.mp3', '02-tap-in.board.png', '02-tap-in.start.png', '02-tap-in.voice.mp3', '03-live.board.png', '03-live.start.png', '03-live.voice.mp3', '04-end.board.png', '04-end.start.png', '04-end.voice.mp3', 'script.md', 'shots.md', 'subtitles.json', 'voice-over.mp3'])
// The subtitles to burn in: where they sit, their font and colour, and the phrases on the film's timeline.
const burnIn = JSON.parse(readFileSync(join(finalDir, 'subtitles.json'), 'utf8'))
assert.deepEqual(Object.keys(burnIn), ['box', 'font', 'said', 'chunks'])
assert.ok(burnIn.chunks.length && burnIn.chunks.every(chunk => chunk.words.length <= 3 && ['footage', 'motion'].includes(chunk.over)))
const shotsMd = readFileSync(join(finalDir, 'shots.md'), 'utf8')
assert.match(shotsMd, /> Set in your image tool: 16:9, 1920 x 1080/)
assert.ok(!/\b16:9\b/.test(shotsMd.split('> Set in your image tool')[0].split('## 1.')[1] ?? ''), 'no ratio in the prompt text')
// One line of video settings a shot: the model of the take it plays, else the one picked; no draft or
// final.
const sections = shotsMd.split(/\n(?=## \d)/).slice(1)
const videoLines = sections.map(section => section.match(/^> Set in the video tool: .+$/gm) ?? [])
assert.ok(videoLines.every(found => found.length <= 1), 'one line a shot')
const liveSection = sections.find(section => section.includes('clips/live-clip-1.mp4'))
assert.match(liveSection, /^> Set in the video tool: Seedance 2\.0 \(bytedance\/seedance-2\.0\/image-to-video\): 4 s clip, sound off, no end frame$/m, 'the model of the take the film plays')
assert.match(liveSection, /^Clips made: clips\/live-clip-1\.mp4 \(Clip 1, Seedance 2\.0, the one the film plays\)$/m)
assert.ok(videoLines.filter((found, index) => found.length && sections[index] !== liveSection).every(([line]) => line.startsWith('> Set in the video tool: Kling 3.0 Std (kwaivgi/kling-v3.0-std/image-to-video): ')), 'a shot with no take names the model picked')
assert.doesNotMatch(shotsMd, /^> (Draft|Final|Preview)\b/m)
ok('export: start and board PNGs per shot, the voice-over and each shot\'s cut of it, shots.md with each tool\'s settings outside the prompts and one video line a shot naming the model of the take it plays, else the one picked, script.md')

// ---- Concepts: Use idea, the step's primary, follows the concept on screen and copies the pick with
// the script round as the next step. The tabs carry no Pick checks.
const concepts = await (await browser.newContext({ viewport: { width: 1600, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] })).newPage()
concepts.on('pageerror', error => errors.push(error.message))
await concepts.goto(pathToFileURL(join(videoDir, 'concepts.html')).href)
await concepts.waitForSelector('body[data-ready="true"]')
assert.equal(await concepts.locator('#variants .pick').evaluateAll(picks => picks.filter(pick => pick.offsetParent).length), 0, 'no Pick check on a concept tab')
assert.equal(await concepts.locator('.board-shot-foot .board-approve').count(), 0, 'no Approve or Pick under a concept\'s shot')
assert.equal(await concepts.locator('#step-primary .label').textContent(), 'Use idea A')
await concepts.keyboard.press('2')
assert.equal(await concepts.locator('#step-primary .label').textContent(), 'Use idea B', 'Use idea follows the concept on screen')
assert.equal(await concepts.locator('#send-button').isVisible(), false, 'no Send notes with nothing to send')
await concepts.keyboard.press('f')
assert.equal(await concepts.locator('#final-title').textContent(), 'Use idea B Tour?')
await concepts.click('#final-confirm')
await concepts.waitForFunction(() => document.getElementById('toast').textContent === 'Couldn\'t reach your agent. The message is copied: paste it in its chat.')
const conceptMessage = await concepts.evaluate(() => navigator.clipboard.readText())
assert.equal(conceptMessage, 'Design notes from the storyboard studio.\n\nVideo folder: .storyboard/video\nRound: concepts (.storyboard/video/concepts.html)\nPick: concept 2 (B Tour)\nTold as: voice-over\n\nNext: build round-1 as the A/V script of the picked concept, applying any notes above. Use the storyboard skill: log the pick in .storyboard/video/brief.md, then build and check round-1.\n')
await concepts.context().close()
ok('concepts: Use idea follows the concept on screen and copies the pick, with the script round next')

await browser.close()
await mock.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('all checks passed')

await import('./reel.test.mjs')
await import('./own.test.mjs')
await import('./phone.test.mjs')
await import('./play.test.mjs')
await import('./make.test.mjs')
await import('./studio-make.test.mjs')
await import('./makeview.test.mjs')
await import('./large.test.mjs')
await import('./makeall.test.mjs')
await import('./make-notes.test.mjs')
await import('./brand.test.mjs')
await import('./brand-ask.test.mjs')
await import('./count.test.mjs')
await import('./spend.test.mjs')
await import('./cheaper.test.mjs')
await import('./voice.test.mjs')
await import('./sound.test.mjs')
await import('./draft.test.mjs')
await import('./voices.test.mjs')
await import('./voices-studio.test.mjs')
await import('./missing-line.test.mjs')
await import('./talking.test.mjs')
await import('./talking-studio.test.mjs')
await import('./told.test.mjs')
await import('./told-studio.test.mjs')
await import('./words.test.mjs')
await import('./word-times.test.mjs')
await import('./beats.test.mjs')
await import('./motion.test.mjs')
await import('./motion-notes.test.mjs')
await import('./pause.test.mjs')
await import('./film.test.mjs')
await import('./film-save.test.mjs')
await import('./ready-captions.test.mjs')
await import('./film-check.test.mjs')
await import('./bed.test.mjs')
await import('./heard.test.mjs')
await import('./silence.test.mjs')
await import('./verify-media.test.mjs')
await import('./cast.test.mjs')
await import('./subtitles.test.mjs')
await import('./music.test.mjs')
