// Motion graphics and transitions in a storyboard, on the mix fixture: a 5-shot reel of a filmed hook,
// a motion logo beat that matches out of it, a motion panel, a filmed owner shot with a caption over
// it that fades in, and a motion end card pushed in. Its compositions are small ones written for the
// test, with GSAP installed once outside the repo. Checks: each shot's kind and transition in the
// round data, and the old "transition" field refused; each composition drawn as a still at its key
// moment for the frames stage, with its first and last frames; the kinds in the strip, the shot panel,
// the script and the Make view; the transition chips at the cuts, the menu, its preview and the line
// it sends; a motion shot's notes naming its composition and time; the animatic seeking each
// composition in step with the playhead, within a frame, and two shots overlapping through a
// transition; a match's clip ending on the next shot's first frame, sent as Kling's end_image and
// Seedance's last_image to a mock of Atlas Cloud, and a match out of motion graphics starting from
// their last frame; the export's end frame for that match, the file the clip was sent, named in
// shots.md and script.md, a shot's own end frame, and a composition that does not draw; the phone at
// 390 x 844 and both themes. storyboard.test.mjs runs it after
// makeview.test.mjs. Nothing is spent.
// Run: node test/storyboard/motion.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { matchEnd, matchStart, parseTransition, readBoard, TRANSITIONS, transitionName } from '../../skills/storyboard/scripts/board.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { gsapFile } from './gsap.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-motion-'))
const videoDir = join(repo, '.storyboard/mix')
cpSync(join(here, 'mix'), videoDir, { recursive: true })
mkdirSync(join(videoDir, 'motion/vendor'))
cpSync(gsapFile(), join(videoDir, 'motion/vendor/gsap.min.js'))
const exec = promisify(execFile)
async function run(script, args, env = {}) {
  try {
    const { stdout, stderr } = await exec(process.execPath, [join(skills, 'storyboard/scripts', script), ...args], { cwd: repo, env: { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', ...env }, encoding: 'utf8', maxBuffer: 1 << 24 })
    return { code: 0, out: stdout + stderr }
  }
  catch (error) {
    return { code: error.code, out: `${error.stdout}${error.stderr}` }
  }
}
const builtBoard = () => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, 'round-2.html'), 'utf8'))[1])
const L = id => `A-reel--${id}`
const IDS = ['hook', 'logo', 'panel', 'owner', 'end']

// No colour written in motion.css: only the studio's tokens.
const motionCss = readFileSync(join(skills, 'design-loop/scripts/motion.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
assert.deepEqual(motionCss.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|lab)\(/gi) ?? [], [], 'motion.css writes colours only as tokens')

// ---- The data: kinds, transitions and the field that moved.
const problems = []
const say = line => problems.push(line)
assert.deepEqual(parseTransition({ type: 'fade' }, say), { type: 'fade', seconds: 0.4, color: null, direction: null })
assert.deepEqual(parseTransition({ type: 'push', seconds: 0.6, direction: 'up' }, say), { type: 'push', seconds: 0.6, color: null, direction: 'up' })
assert.deepEqual(parseTransition({ type: 'dip', color: '#EEF9F7' }, say), { type: 'dip', seconds: 0.6, color: '#eef9f7', direction: null })
assert.deepEqual(problems, [])
parseTransition({ type: 'match', seconds: 0.5 }, say)
parseTransition({ type: 'wipe' }, say)
parseTransition({ type: 'fade', seconds: 3 }, say)
parseTransition({ type: 'fade', color: '#000000' }, say)
assert.deepEqual(problems, ['a match takes no time: leave out seconds', `transitionIn's type "wipe" is not one of ${Object.keys(TRANSITIONS).join(', ')}`, 'transitionIn\'s seconds is 3: a fade runs 0.1 to 2 seconds', 'color is for a dip only'])
assert.deepEqual(['cut', 'match'].map(type => transitionName({ type, seconds: 0 })).concat(transitionName({ type: 'fade', seconds: 0.4 })), ['Cut', 'Match', 'Fade 0.4 s'])
const oldRound = join(repo, 'old/round-1')
mkdirSync(oldRound, { recursive: true })
writeFileSync(join(oldRound, 'A-old.board.json'), JSON.stringify({ shots: [{ id: 'one', duration: 2, action: 'A.', transition: 'cut' }, { id: 'two', kind: 'slideshow', duration: 2, action: 'B.' }] }))
const old = readBoard(join(oldRound, 'A-old.board.json'))
assert.ok(old.problems.some(line => /has "transition", which moved to the next shot as "transitionIn"/.test(line)), old.problems.join('\n'))
assert.ok(old.problems.some(line => /kind "slideshow"/.test(line)), old.problems.join('\n'))
ok('data: transitionIn parsed and checked, its name; the old "transition" field and an unknown kind refused')

// ---- The build: each composition rendered for the frames stage.
const quiet = { PRONTEND_CACHE: process.env.PRONTEND_CACHE }
const built = await run('round.mjs', ['.storyboard/mix/round-2'], quiet)
assert.equal(built.code, 0, built.out)
const verified = await run('verify.mjs', ['.storyboard/mix/round-2.html'], quiet)
assert.equal(verified.code, 0, verified.out)
assert.match(verified.out, /problems: 0/)
let board = builtBoard()
const shot = id => board.shots[L(id)]
assert.deepEqual(IDS.map(id => shot(id).kind), ['footage', 'motion', 'motion', 'footage+motion', 'motion'])
assert.deepEqual(IDS.map(id => shot(id).transitionIn.name), ['Cut', 'Match', 'Cut', 'Fade 0.4 s', 'Push 0.5 s'])
assert.equal(shot('end').transitionIn.direction, 'left')
assert.equal(shot('hook').composition, null)
for (const id of ['logo', 'panel', 'owner', 'end']) {
  const { composition } = shot(id)
  assert.equal(composition.file, `motion/${id}.html`)
  assert.equal(composition.id, id)
  assert.deepEqual([composition.width, composition.height, composition.duration], [1080, 1920, shot(id).duration])
  for (const part of ['first', 'key', 'last']) assert.ok(existsSync(join(videoDir, composition.frames[part])), `${id}'s ${part} frame`)
}
assert.equal(shot('owner').composition.transparent, true, 'the caption over the footage is see-through')
assert.equal(shot('logo').composition.backdrop, '#eef9f7')
// A motion shot's frame is its composition's still at its key moment; the footage keeps its sketch.
const logoKey = readFileSync(join(videoDir, shot('logo').composition.frames.key.replace(/png$/, 'jpg'))).toString('base64')
const screens = readFileSync(join(videoDir, 'round-2.html'), 'utf8')
assert.ok(screens.includes(logoKey), 'the logo shot\'s frame is the still drawn at its poster moment')
assert.notDeepEqual(readFileSync(join(videoDir, shot('logo').composition.frames.first)), readFileSync(join(videoDir, shot('logo').composition.frames.key)), 'the key moment is not the first frame')
assert.ok(shot('logo').drawn && shot('hook').drawn)
assert.ok(shot('owner').overlayStill?.startsWith('data:image/png'), 'the owner shot keeps its sketch, with its graphics as a still over it')
assert.ok(existsSync(join(videoDir, 'round-2-shots', `${L('logo')}.png`)))
ok('build: each composition checked and drawn, its still at its key moment as the motion shot\'s frame, its first and last frames kept, the filmed shot\'s sketch kept; verify loads every composition in the studio')

// A picture for the hook, which its clip starts from.
const browser = await launchChromium()
const painter = await browser.newPage({ viewport: { width: 1080, height: 1920 } })
mkdirSync(join(videoDir, 'generated'))
await painter.setContent('<body style="margin:0;height:100vh;background:#b07a4a"></body>')
writeFileSync(join(videoDir, 'generated/round-2-A-reel--hook-1.png'), await painter.screenshot())
writeFileSync(join(videoDir, 'generated/round-2-A-reel--hook-1.json'), JSON.stringify({ file: 'round-2-A-reel--hook-1.png', round: 'round-2', label: L('hook'), model: 'google/nano-banana-2.1/edit', name: 'Nano Banana 2.1', prompt: 'fixture', size: [1080, 1920], created: '2026-12-01T10:00:00.000Z', seconds: 20, cost: 0.039 }))
await painter.close()

// ---- A match: the hook's clip ends on the logo's first frame, sent as each model's end image.
const media = join(repo, 'media')
mkdirSync(media)
await exec('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x2266aa:size=270x480:rate=30', '-t', '4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(media, 'clip.mp4')])
const firstFrame = readFileSync(join(videoDir, shot('logo').composition.frames.first))
const mock = await startMediaMock({ video: readFileSync(join(media, 'clip.mp4')), audio: Buffer.alloc(0), lastFrame: firstFrame })
const env = { ...quiet, ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20' }
const motionClip = await run('clip.mjs', ['.storyboard/mix', '--round', '2', '--shot', L('logo')], env)
assert.equal(motionClip.code, 1)
assert.match(motionClip.out, /is motion graphics, motion\/logo\.html: nothing to make/)
const sent = []
for (const model of ['kwaivgi/kling-v3.0-std/image-to-video', 'bytedance/seedance-2.0/image-to-video']) {
  const from = mock.requests.length
  const made = await run('clip.mjs', ['.storyboard/mix', '--round', '2', '--shot', L('hook'), '--model', model], env)
  assert.equal(made.code, 0, made.out)
  const requests = mock.requests.slice(from)
  const uploads = requests.filter(request => request.path === '/api/v1/model/uploadMedia')
  const body = JSON.parse(requests.find(request => request.path === '/api/v1/model/generateVideo').body)
  sent.push({ model: body.model, uploads: uploads.length, endsOnFirstFrame: uploads[1]?.body.includes(firstFrame), end: body.end_image ?? body.last_image ?? null, key: body.end_image ? 'end_image' : body.last_image ? 'last_image' : null })
}
assert.deepEqual(sent.map(({ model, uploads, endsOnFirstFrame, key }) => ({ model, uploads, endsOnFirstFrame, key })), [
  { model: 'kwaivgi/kling-v3.0-std/image-to-video', uploads: 2, endsOnFirstFrame: true, key: 'end_image' },
  { model: 'bytedance/seedance-2.0/image-to-video', uploads: 2, endsOnFirstFrame: true, key: 'last_image' },
])
assert.ok(sent.every(item => item.end?.startsWith(mock.base)), 'the end image is the uploaded first frame')
const secondRecord = JSON.parse(readFileSync(join(videoDir, 'clips/hook-clip-2.json'), 'utf8'))
assert.deepEqual(secondRecord.end, { kind: 'first frame', shot: 'logo', file: shot('logo').composition.frames.first })
board = builtBoard()
assert.deepEqual(shot('hook').clips.map(clip => [clip.take, clip.name, clip.endsOn]), [[2, 'Seedance 2.0', 'logo'], [1, 'Kling 3.0 Std', 'logo']])
assert.equal(shot('hook').clipChosen, 'hook-clip-2.mp4', 'the newest take plays')
ok('a match: the hook\'s clip ends on the logo\'s first frame, uploaded and sent as Kling\'s end_image and Seedance\'s last_image; a motion shot has no clip to make')

// ---- The studio.
const errors = []
const roundUrl = pathToFileURL(join(videoDir, 'round-2.html')).href
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open({ colorScheme = 'light', options = DESKTOP, hash = '#b=board' } = {}) {
  const context = await browser.newContext({ ...options, colorScheme })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  page.on('request', request => !/^(file|data|blob|about):/.test(request.url()) && errors.push(`network: ${request.url()}`))
  await page.goto(roundUrl + hash)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
const texts = locator => locator.evaluateAll(nodes => nodes.map(node => node.innerText.replace(/\s+/g, ' ').trim()))
// Waits for every composition to load with its timeline.
const motionReady = page => page.evaluate(async () => {
  prepareMotion(currentBoard())
  const ready = () => [...motionGroups.values()].every(group => group.ready)
  for (const deadline = Date.now() + 10000; Date.now() < deadline && !ready();) await new Promise(done => setTimeout(done, 50))
  return ready()
})

const page = await open()
// The kinds: the strip, the shot panel, the script and the Make view.
assert.deepEqual(await page.locator('.board-block .board-kind-mark').evaluateAll(marks => marks.map(mark => mark.dataset.kind)), ['footage', 'motion', 'motion', 'footage+motion', 'motion'])
assert.match(await page.locator(`.board-block[data-shot="${L('logo')}"]`).getAttribute('title'), /Motion graphics · logo/)
const heads = []
for (const id of IDS) {
  await page.click(`.board-block[data-shot="${L(id)}"]`)
  heads.push(await page.locator('.board-shot-head .board-kind').innerText())
}
assert.deepEqual(heads, ['Filmed look · made by the video model', 'Motion graphics · logo', 'Motion graphics · panel', 'Filmed look with graphics on top', 'Motion graphics · end'], 'motion graphics name their composition, and say "built from the app\'s screens" only for a shot that uses them')
await page.click(`.board-block[data-shot="${L('logo')}"]`)
await page.click('#board-tab-story')
assert.deepEqual(await texts(page.locator('.board-pane .board-label')), ['What happens', 'Composition', 'Narrator says'], 'a motion shot has no camera')
assert.match(await page.locator('.board-motion').innerText(), /motion\/logo\.html · 2 seconds · its still at 0:01\.5/)
await page.click('#board-tab-make')
const makeTab = await page.locator('.board-pane').innerText()
assert.match(makeTab, /Motion graphics · plays live here\. Rendered with the whole film at export\./)
assert.equal(await page.locator('.board-pane .board-price, .board-pane .board-main, .board-pane .board-clip-button').count(), 0, 'no button that costs money on a motion shot')
await shoot(page, 'motion-make-tab.png')
await page.click(`.board-block[data-shot="${L('hook')}"]`)
assert.match(await page.locator('.board-pane').innerText(), /Ends on shot 2's first frame/)
await page.click(`.board-block[data-shot="${L('owner')}"]`)
assert.match(await page.locator('.board-pane').innerText(), /Starts from shot 3's motion graphics|Needs|Picture/, 'a filmed shot after a cut keeps its picture step')
await page.keyboard.press('v')
// The beat table's Beat column names the kind short, its words in the tooltip.
assert.deepEqual(await texts(page.locator('.beats-shot[data-shot] .board-kind')), ['Filmed', 'Motion', 'Motion', 'Filmed + graphics', 'Motion'])
assert.deepEqual(await page.locator('.beats-shot[data-shot] .board-kind').evaluateAll(tags => tags.map(tag => tag.title)), heads)
assert.deepEqual(await texts(page.locator('.board-av-join')), ['In: Match', 'In: Fade 0.4 s', 'In: Push 0.5 s'])
assert.equal(await page.locator(`.beats-shot[data-shot="${L('logo')}"] .beats-camera`).count(), 0)
await page.keyboard.press('m')
assert.deepEqual(await page.locator('.make-row').evaluateAll(rows => rows.map(row => row.dataset.kind)), ['footage', 'motion', 'motion', 'footage+motion', 'motion'])
assert.deepEqual(await page.locator(`.make-row[data-shot="${L('panel')}"] td`).evaluateAll(cells => cells.map(cell => cell.colSpan)), [2])
assert.equal(await page.locator(`.make-row[data-shot="${L('panel')}"] .make-cell[data-kind="picture"], .make-row[data-shot="${L('panel')}"] .make-cell[data-kind="clip"]`).count(), 0)
assert.match(await page.locator(`.make-row[data-shot="${L('panel')}"] .make-cell[data-kind="motion"]`).innerText(), /Motion graphics · plays live here/)
assert.match(await page.evaluate(() => makeSentence()), /(^|\. )1 of 2 filmed shots has a clip\./, 'Make counts the filmed shots')
assert.match(await page.locator(`.make-row[data-shot="${L('hook')}"] .make-cell[data-kind="clip"]`).innerText(), /Ends on shot 2's first frame/)
await shoot(page, 'motion-make-view.png')
await page.keyboard.press('m')
ok('kinds: an icon and plain words on the strip, in the shot panel, the script and the Make view; a motion shot\'s Make tab plays live with nothing to pay for; Make counts filmed shots; the hook\'s clip ends on shot 2\'s first frame')

// The chips at the cuts, each over the gap between its two cards, once the strip shows again.
await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
assert.deepEqual(await texts(page.locator('.board-join')), ['Match', 'Cut', 'Fade 0.4 s', 'Push 0.5 s'])
const gaps = await page.evaluate(() => [...document.querySelectorAll('.board-join')].map((chip) => {
  const box = chip.getBoundingClientRect()
  const after = document.querySelector(`.board-block[data-shot="${chip.dataset.shot}"]`).getBoundingClientRect()
  return Math.abs(box.left + box.width / 2 - (after.left - 1.5))
}))
assert.ok(gaps.every(gap => gap < 1), `chips sit on the cuts: ${gaps}`)
await shoot(page, 'motion-strip.png')

// The menu: a transition a row with its preview, the length, the change played and noted.
await page.click(`.board-join[data-shot="${L('panel')}"]`)
assert.equal(await page.locator('#board-join-menu').isVisible(), true)
assert.deepEqual(await texts(page.locator('.board-join-name')), ['Cut', 'Fade', 'Dip', 'Push', 'Zoom', 'Match'])
assert.equal(await page.locator('.board-join-preview').count(), 6)
assert.notEqual(await page.locator('.board-join-preview[data-type="push"] .board-join-b').evaluate(node => getComputedStyle(node).animationName), 'none', 'each preview loops')
await page.click('.board-join-pick[data-type="fade"]')
assert.equal(await page.evaluate(() => document.body.dataset.playing), 'true', 'the change plays at once')
assert.equal(await page.locator(`.board-join[data-shot="${L('panel')}"]`).textContent(), 'Fade 0.4 s')
await page.click('.board-join-item:has([data-type="fade"]) .board-join-step[data-step="0.1"]')
assert.equal(await page.locator(`.board-join[data-shot="${L('panel')}"]`).textContent(), 'Fade 0.5 s')
assert.equal(await page.locator(`.board-join[data-shot="${L('panel')}"]`).getAttribute('data-changed'), 'true')
assert.deepEqual(await page.evaluate(() => notes.pins.filter(pin => pin.transition).map(pin => pin.text)), ['Transition into shot 3: Fade 0.5 s'], 'one note, the last choice')
await shoot(page, 'motion-menu.png')
await page.keyboard.press('Escape')
assert.equal(await page.locator('#board-join-menu').isVisible(), false)
await page.evaluate(() => stopPlaying())
// Back to the built one takes the note away.
await page.click(`.board-join[data-shot="${L('end')}"]`)
await page.click('.board-join-pick[data-type="zoom"]')
await page.click('.board-join-pick[data-type="push"]')
await page.keyboard.press('Escape')
assert.equal(await page.locator(`.board-join[data-shot="${L('end')}"]`).textContent(), 'Push 0.5 s')
assert.deepEqual(await page.evaluate(() => notes.pins.filter(pin => pin.transition).map(pin => pin.label)), [L('panel')])
// The message the agent reads.
const joinMessage = await page.evaluate(() => noteLines({ pins: notes.pins, general: '' }).join('\n'))
assert.match(joinMessage, /: Transition into shot 3: Fade 0\.5 s\n {2}Write on shot panel in round-2\/A-reel\.board\.json: "transitionIn": \{"type": "fade", "seconds": 0\.5\}\./)
// A reload keeps the change, from the notes.
await page.reload()
await page.waitForSelector('body[data-ready="true"]')
assert.equal(await page.locator(`.board-join[data-shot="${L('panel')}"]`).textContent(), 'Fade 0.5 s')
ok('transitions: a chip at each cut, a menu of types with looping previews and a length, the change played at once, kept as one note "Transition into shot 3: Fade 0.5 s" with the transitionIn to write, taken back by choosing the built one, kept over a reload')

// A note at a moment on a motion shot names its composition and the time in it.
await page.evaluate(id => seek(currentBoard(), BOARD.shots[id].in + 1.2), L('panel'))
await page.keyboard.press('n')
await page.fill('#note-text', 'Let the panel settle sooner.')
await page.keyboard.press('Enter')
const noteMessage = await page.evaluate(() => noteLines({ pins: notes.pins.filter(pin => pin.at !== undefined), general: '' }).join('\n'))
assert.match(noteMessage, /### Shot 3, id panel \(round-2\/A-reel\.board\.json, composition motion\/panel\.html\)/)
assert.match(noteMessage, /Composition: \.storyboard\/mix\/motion\/panel\.html, at 1\.2 s into it\. Edit that file for this note\./)
ok('a note at a moment on a motion shot names its composition and how far into it')

// The animatic seeks each composition with the playhead, within a frame.
assert.ok(await motionReady(page), 'every composition loads with its timeline')
const samples = await page.evaluate(async (label) => {
  const shot = BOARD.shots[label]
  stopPlaying()
  playhead = shot.in
  startPlaying(shot.out - 0.05)
  const frameWindow = motionGroups.get(label).frame.contentWindow
  const seen = []
  await new Promise((done) => {
    const sample = () => {
      if (!playing) return done()
      if (playing.label === label) seen.push([playhead - shot.in, frameWindow.__timelines[shot.composition.id].time()])
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  return seen
}, L('logo'))
assert.ok(samples.length > 20, `${samples.length} frames sampled`)
const drift = Math.max(...samples.map(([at, time]) => Math.abs(at - time)))
assert.ok(drift < 1 / 30, `the composition stays within a frame of the playhead: ${drift}`)
assert.ok(new Set(samples.map(([, time]) => time.toFixed(2))).size > 15, 'its time moves')
ok(`the animatic seeks the logo's timeline in step with the playhead over ${samples.length} frames, at most ${Math.round(drift * 1000)} ms apart`)

// Transitions: both shots show, overlapping, for the transition's length.
const joinState = (at) => page.evaluate((at) => {
  composeMotion(currentBoard(), at)
  return {
    join: motionStage.dataset.join,
    shown: [...motionGroups.values()].filter(group => group.box.dataset.shown === 'true').map(group => ({ label: group.label, opacity: group.box.style.opacity, transform: group.box.style.transform, footage: Boolean(group.box.querySelector('.motion-footage:not([hidden])')) })),
    times: Object.fromEntries([...motionGroups.values()].filter(group => group.box.dataset.shown === 'true' && group.frame).map(group => [group.label, Math.round(group.frame.contentWindow.__timelines[BOARD.shots[group.label].composition.id].time() * 1000) / 1000])),
  }
}, at)
const ownerIn = shot('owner').in
const fade = await joinState(ownerIn + 0.2)
assert.equal(fade.join, 'fade')
assert.deepEqual(fade.shown.map(item => item.label), [L('panel'), L('owner')])
assert.equal(Number(fade.shown[1].opacity).toFixed(2), '0.50', 'the owner shot is half in')
assert.ok(fade.shown[1].footage, 'the owner shot shows its footage under its graphics')
assert.equal(fade.times[L('panel')], 2.499, 'the panel holds its last frame under the fade')
assert.equal(fade.times[L('owner')], 0.2)
await shoot(page, 'motion-fade.png')
const push = await joinState(shot('end').in + 0.25)
assert.equal(push.join, 'push')
assert.deepEqual(push.shown.map(item => [item.label, item.transform]), [[L('owner'), 'translate(-50%, 0%) scale(1)'], [L('end'), 'translate(50%, 0%) scale(1)']])
const match = await joinState(shot('logo').in + 0.05)
assert.equal(match.join, '', 'a match is a cut on the same picture')
assert.deepEqual(match.shown.map(item => item.label), [L('logo')])
const after = await joinState(ownerIn + 0.5)
assert.deepEqual(after.shown.map(item => [item.label, item.opacity]), [[L('owner'), '']])
await page.evaluate(() => composeMotion(null))
ok('transitions play with both shots overlapping: the fade half in at its middle, the panel holding its last frame under it; the push sliding both; a match cutting on the same picture')

// The hook's clip ends on the cut: it plays a second in, so its last frame lands on shot 2. Clips
// play on Result, and a Frames step with a clip made opens on Result.
assert.equal(await page.evaluate(() => resultMode), true, 'the Frames step opens on Result once a clip is made')
const clipAt = await page.evaluate(async () => {
  const hook = BOARD.shots['A-reel--hook']
  stopPlaying()
  playhead = 0.5
  startPlaying(1)
  await new Promise(done => setTimeout(done, 120))
  const at = document.querySelector('.board-clip').currentTime
  stopPlaying()
  return { at, lead: clipLead(hook, clipToPlay(hook)) }
})
assert.equal(clipAt.lead, 1)
assert.ok(clipAt.at >= 1.45 && clipAt.at < 1.9, `the clip plays from 1.5 s at 0.5 s into the shot: ${clipAt.at}`)
ok('a clip that ends on the next shot\'s first frame plays so its end lands on the cut')
await page.context().close()

// Dark theme: the caption over the footage stays see-through.
const dark = await open({ colorScheme: 'dark' })
assert.ok(await motionReady(dark))
const see = await dark.evaluate(async (at) => {
  const stage = motionStage.getBoundingClientRect()
  const shoot = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
  composeMotion(currentBoard(), at)
  await shoot()
  return { top: stage.top, left: stage.left, width: stage.width }
}, ownerIn + 1.2)
const clip = { x: see.left + 4, y: see.top + 80, width: see.width - 8, height: 120 }
const withMotion = await dark.screenshot({ clip })
await dark.evaluate(() => { motionStage.dataset.shown = 'false' })
const withoutMotion = await dark.screenshot({ clip })
// The share of pixels that differ between the two by more than a little.
const differing = await dark.evaluate(async ([a, b]) => {
  const pixels = async (png) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    return context.getImageData(0, 0, image.width, image.height).data
  }
  const [one, two] = await Promise.all([pixels(a), pixels(b)])
  let count = 0
  for (let i = 0; i < one.length; i += 4) {
    if (Math.max(Math.abs(one[i] - two[i]), Math.abs(one[i + 1] - two[i + 1]), Math.abs(one[i + 2] - two[i + 2])) > 6) count++
  }
  return count / (one.length / 4)
}, [withMotion.toString('base64'), withoutMotion.toString('base64')])
assert.ok(differing < 0.01, `in the dark theme the composition over the footage is see-through where it draws nothing: ${Math.round(differing * 100)}% of pixels differ`)
await dark.evaluate(() => composeMotion(null))
await shoot(dark, 'motion-dark.png')
await dark.context().close()
ok('dark theme: a composition over the footage stays see-through')

// The phone: the strip with its chips, the menu inside the screen, the Make view's cards.
const phone = await open({ colorScheme: 'dark', options: PHONE })
assert.deepEqual(await texts(phone.locator('.board-join')), ['Match', 'Cut', 'Fade', 'Push'], 'a phone\'s chips name the transition and leave its length to the menu')
const covered = await phone.evaluate(() => [...document.querySelectorAll('.board-lane .board-block')].filter((card) => {
  const box = card.getBoundingClientRect()
  return box.right > 0 && box.left < innerWidth && !card.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
}).map(card => card.dataset.shot))
assert.deepEqual(covered, [], 'a tap in the middle of each card on screen reaches the card, not a chip')
await phone.locator(`.board-join[data-shot="${L('owner')}"]`).tap()
const menuBox = await phone.locator('#board-join-menu').boundingBox()
assert.ok(menuBox.x >= 0 && menuBox.x + menuBox.width <= 390 && menuBox.y >= 0 && menuBox.y + menuBox.height <= 844, JSON.stringify(menuBox))
const targets = await phone.locator('.board-join-pick').evaluateAll(picks => picks.map(pick => pick.getBoundingClientRect().height))
assert.ok(targets.every(height => height >= 44), `44 px targets: ${targets}`)
await shoot(phone, 'motion-phone-menu.png')
await phone.locator('.board-join-pick[data-type="dip"]').tap()
assert.equal(await phone.locator(`.board-join[data-shot="${L('owner')}"]`).textContent(), 'Dip 0.6 s')
await phone.evaluate(() => { stopPlaying(); closeJoinMenu(false) })
await phone.evaluate(() => setView('make'))
assert.equal(await phone.locator(`.make-row[data-shot="${L('end')}"] .make-cell[data-kind="motion"]`).isVisible(), true)
assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing wider than the phone')
await shoot(phone, 'motion-phone-make.png')
await phone.context().close()
ok('phone, 390 x 844, dark: the chips on the strip, the menu inside the screen with 44 px rows, a motion row\'s cell in the Make view')

// ---- The polish, at 1440 x 900 and 390 x 844, light and dark: one short tag over the frame in the studio's
// type, the kind said once in the panel, the chips in a row of their own clear of every card and its
// label, and the menu's previews looping, still under reduced motion.
for (const [size, options] of [['desktop', DESKTOP], ['phone', PHONE]]) {
  for (const colorScheme of ['light', 'dark']) {
    const view = await open({ colorScheme, options })
    await view.click(`.board-block[data-shot="${L('panel')}"]`)
    const tag = await view.evaluate(() => {
      const slate = document.querySelector('.board-slate')
      const chips = [...document.querySelectorAll('.board-marks .slate')]
      const [box, frame] = [slate.getBoundingClientRect(), document.getElementById('device').getBoundingClientRect()]
      return { text: slate.hidden ? '' : slate.textContent, font: getComputedStyle(slate).fontFamily === getComputedStyle(document.body).fontFamily, chips: chips.filter(chip => getComputedStyle(chip).display !== 'none').length, above: box.bottom <= frame.top, line: box.height < 24 }
    })
    assert.deepEqual(tag, { text: `Shot 3 · ${await view.evaluate(() => shotTime(playhead))}`, font: true, chips: 0, above: true, line: true }, `${size} ${colorScheme}: one short tag over the frame, in the studio's type`)
    if (size === 'desktop') {
      const panel = `${await view.locator('.board-shot-head').innerText()}\n${await view.locator('.board-inspector').innerText()}`
      assert.equal(panel.split('Motion graphics').length - 1, 1, 'the panel says the kind once')
      assert.match(panel, /Motion graphics · panel/)
      assert.ok(!panel.includes('built from the app\'s screens'), 'a composition that shows no real screen does not say it is built from them')
    }
    const strip = await view.evaluate(() => {
      const cards = [...document.querySelectorAll('.board-track[data-current="true"] .board-block')].map(card => card.getBoundingClientRect())
      const chips = [...document.querySelectorAll('.board-track[data-current="true"] .board-join-pill')].map(pill => pill.getBoundingClientRect())
      const labels = [...document.querySelectorAll('.board-track[data-current="true"] .board-block :is(.board-block-name, .board-block-meta, .board-block-short)')].filter(label => label.checkVisibility())
      return {
        overlaps: chips.filter(chip => cards.some(card => chip.bottom > card.top + 0.5 && chip.top < card.bottom && chip.right > card.left && chip.left < card.right)).length,
        cut: labels.filter(label => label.scrollWidth > label.clientWidth + 1).map(label => label.textContent),
        wide: document.documentElement.scrollWidth <= innerWidth,
      }
    })
    assert.deepEqual(strip, { overlaps: 0, cut: [], wide: true }, `${size} ${colorScheme}: the chips clear of every card, no label cut off`)
    await shoot(view, `polish-strip-${size}-${colorScheme}.png`)
    await view.locator(`.board-join[data-shot="${L('end')}"]`).click()
    const previews = await view.locator('.board-join-preview').evaluateAll(nodes => nodes.map(node => [node.dataset.type, getComputedStyle(node.querySelector('.board-join-b')).animationName !== 'none' || getComputedStyle(node.querySelector('.board-join-a')).animationName !== 'none']))
    assert.deepEqual(previews.map(([type]) => type), ['cut', 'fade', 'dip', 'push', 'zoom', 'match'])
    assert.ok(previews.every(([, moving]) => moving), `each preview loops: ${JSON.stringify(previews)}`)
    await shoot(view, `polish-menu-${size}-${colorScheme}.png`)
    await view.emulateMedia({ reducedMotion: 'reduce' })
    const still = await view.locator('.board-join-preview').evaluateAll(nodes => nodes.every(node => [...node.querySelectorAll('*')].every(part => getComputedStyle(part).animationName === 'none')))
    assert.ok(still, 'reduced motion keeps every preview still')
    await view.context().close()
  }
}
ok('polish at 1440 x 900 and 390 x 844, light and dark: one short tag over the frame in the studio\'s type, the kind once in the panel, the chips clear of the cards and no label cut off, the menu\'s previews looping and still under reduced motion')

// ---- A match out of motion graphics: the filmed shot starts from their last frame, no picture needed.
const boardFile = join(videoDir, 'round-2/A-reel.board.json')
const shots = JSON.parse(readFileSync(boardFile, 'utf8'))
shots.shots.find(item => item.id === 'owner').transitionIn = { type: 'match' }
writeFileSync(boardFile, JSON.stringify(shots, null, 2))
const rebuilt = await run('round.mjs', ['.storyboard/mix/round-2'], quiet)
assert.equal(rebuilt.code, 0, rebuilt.out)
const unusedStart = await run('verify.mjs', ['.storyboard/mix/round-2.html'], quiet)
assert.match(unusedStart.out, /A-reel--owner matches out of shot 3's motion graphics, so its clip starts from motion\/panel\.html's last frame and its start prompt is not used\. Take out start/, unusedStart.out)
board = builtBoard()
const lastFrame = readFileSync(join(videoDir, shot('panel').composition.frames.last))
const from = mock.requests.length
const fromMotion = await run('clip.mjs', ['.storyboard/mix', '--round', '2', '--shot', L('owner')], env)
assert.equal(fromMotion.code, 0, fromMotion.out)
const upload = mock.requests.slice(from).find(request => request.path === '/api/v1/model/uploadMedia')
assert.ok(upload.body.includes(lastFrame), 'the clip starts from the panel\'s last frame')
const ownerRecord = JSON.parse(readFileSync(join(videoDir, 'clips/owner-clip-1.json'), 'utf8'))
assert.deepEqual(ownerRecord.start, { kind: 'last frame', file: shot('panel').composition.frames.last })
assert.ok(readdirSync(join(videoDir, 'clips')).every(file => !file.endsWith('.json') || !readFileSync(join(videoDir, 'clips', file), 'utf8').includes(MOCK_KEY)), 'no key in any record')
ok('a match out of motion graphics: the owner shot\'s clip starts from the panel\'s last frame, with no picture')

// ---- The end frame, by matchEnd, the one rule clip.mjs and the export follow: only a filmed shot whose
// next shot is motion graphics matched into it gets one, those graphics' first frame.
assert.deepEqual(matchEnd(board, L('hook'), videoDir), { next: shot('logo'), file: shot('logo').composition.frames.first, drawn: true })
assert.equal(secondRecord.end.file, matchEnd(board, L('hook'), videoDir).file, 'clip.mjs sent that file')
assert.deepEqual([L('logo'), L('panel'), L('owner'), L('end')].map(label => matchEnd(board, label, videoDir)), [null, null, null, null], 'motion shots, and a filmed shot pushed into motion graphics')
const sketch = { boards: [{ labels: ['A--a', 'A--b', 'A--c'] }], shots: { 'A--a': { kind: 'footage', transitionIn: { type: 'cut' } }, 'A--b': { kind: 'footage', transitionIn: { type: 'match' } }, 'A--c': { kind: 'motion', id: 'c', transitionIn: { type: 'match' }, composition: null } } }
assert.equal(matchEnd(sketch, 'A--a', videoDir), null, 'a match into a filmed shot: that shot starts from this clip\'s last frame, and this clip ends where the model takes it')
assert.deepEqual(matchEnd(sketch, 'A--b', videoDir), { next: sketch.shots['A--c'], file: null, drawn: false }, 'motion graphics not drawn yet')
ok('matchEnd: the first frame of the motion graphics a filmed shot matches into, the file clip.mjs sends; none for a motion shot, a push, or a match into a filmed shot; not drawn while the composition is not')

// ---- The start frame, by matchStart, the same way: only a filmed shot that matches out of motion
// graphics gets one, those graphics' last frame.
assert.deepEqual(matchStart(board, L('owner'), videoDir), { before: shot('panel'), file: shot('panel').composition.frames.last, drawn: true })
assert.equal(ownerRecord.start.file, matchStart(board, L('owner'), videoDir).file, 'clip.mjs sent that file')
assert.deepEqual([L('hook'), L('logo'), L('panel'), L('end')].map(label => matchStart(board, label, videoDir)), [null, null, null, null], 'the first shot and motion shots')
const graphicsFirst = { boards: [{ labels: ['A--m', 'A--f', 'A--n', 'A--g'] }], shots: { 'A--m': { kind: 'motion', id: 'm', transitionIn: { type: 'cut' }, composition: null }, 'A--f': { kind: 'footage', transitionIn: { type: 'match' } }, 'A--n': { kind: 'motion', id: 'n', transitionIn: { type: 'cut' }, composition: null }, 'A--g': { kind: 'footage', transitionIn: { type: 'push' } } } }
assert.deepEqual(matchStart(graphicsFirst, 'A--f', videoDir), { before: graphicsFirst.shots['A--m'], file: null, drawn: false }, 'motion graphics not drawn yet')
assert.equal(matchStart(graphicsFirst, 'A--g', videoDir), null, 'a filmed shot pushed out of motion graphics starts from its own picture')
assert.equal(matchStart(sketch, 'A--b', videoDir), null, 'a match out of a filmed shot: its clip starts from that clip\'s last frame')
ok('matchStart: the last frame of the motion graphics a filmed shot matches out of, the file clip.mjs sends; none for a motion shot, a push, or a match out of a filmed shot; not drawn while the composition is not')

// ---- The export: the hook ends on the logo's first frame, kept as 01-hook.end.png and named on the
// video tool's line, in the field of the model of the take it plays; the owner shot's own end frame
// comes from its end prompt and has no file. The owner shot starts from the panel's last frame, kept as
// 04-owner.start.png, so it needs no start prompt and the export asks for none.
shots.shots.find(item => item.id === 'owner').end = 'Medium shot at eye level of Mia looking up from her phone and smiling behind the shop counter'
delete shots.shots.find(item => item.id === 'owner').start
writeFileSync(boardFile, JSON.stringify(shots, null, 2))
const exported = await run('export.mjs', ['.storyboard/mix/round-2'], quiet)
assert.equal(exported.code, 0, exported.out)
const finalDir = join(videoDir, 'final')
assert.deepEqual(readdirSync(finalDir).filter(file => file.endsWith('.end.png')), ['01-hook.end.png'])
assert.deepEqual(readFileSync(join(finalDir, '01-hook.end.png')), readFileSync(join(videoDir, secondRecord.end.file)), 'the frame clip.mjs sent as the end image')
const shotsMd = readFileSync(join(finalDir, 'shots.md'), 'utf8')
const section = n => shotsMd.split(/^## /m).find(part => part.startsWith(`${n}. `))
const videoTool = n => section(n).split('\n').filter(line => line.startsWith('> Set in the video tool: '))
assert.match(section(1), /^Board: 01-hook\.board\.png · Start frame: 01-hook\.start\.png · End frame: 01-hook\.end\.png$/m)
assert.match(section(1), /^The clip must end on 01-hook\.end\.png, shot 2's first frame, so the match cuts to shot 2 on the same picture\. Send it to the video model as the end image, and trim the clip from its start, keeping its last frame\.$/m)
assert.deepEqual(videoTool(1).map(line => /\d s clip, trimmed to its last 3 s, sound off, end frame 01-hook\.end\.png in (\w+)$/.exec(line)?.[1]), ['last_image'], 'Seedance 2.0, the take the hook plays')
assert.deepEqual(videoTool(4).map(line => /, end frame in (\w+), the still made from the end-frame prompt$/.exec(line)?.[1]), ['end_image'], 'Kling 3.0 Std, as the owner shot has no take and no model is picked')
assert.match(section(4), /### End frame, image model/)
assert.ok(!/\.end\.png/.test(section(4)) && !shotsMd.includes('no end frame'))
assert.match(shotsMd, /with <shot>\.end\.png as the end image where a shot has one: its clip must end on that frame\./)
assert.deepEqual(readFileSync(join(finalDir, '04-owner.start.png')), readFileSync(join(videoDir, ownerRecord.start.file)), 'the frame clip.mjs sent as the start image')
assert.match(section(4), /^Board: 04-owner\.board\.png · Start frame: 04-owner\.start\.png$/m)
assert.match(section(4), /^The clip must start from 04-owner\.start\.png, shot 3's last frame, so the match cuts from shot 3 on the same picture\. Trim the clip from its end, keeping its first frame\.$/m)
assert.match(section(4), /^### Start frame\n\n04-owner\.start\.png is the start image as it is: shot 3's last frame, with no image model\.$/m)
assert.ok(!section(4).includes('Start frame, image model'), 'no picture prompt for a frame the clip never uses')
assert.deepEqual(videoTool(4).map(line => /: start frame 04-owner\.start\.png, \d+ s clip, trimmed to its first 2\.5 s, sound off, end frame in (\w+), the still/.exec(line)?.[1]), ['end_image'], videoTool(4).join('\n'))
assert.ok(videoTool(1).every(line => !line.includes('start frame')), 'a shot with a picture of its own names no start frame on the line')
assert.match(shotsMd, / Where a shot starts from the last frame of the graphics before it, send its <shot>\.start\.png to the video model as it is, with no image model\./)
const startRows = readFileSync(join(finalDir, 'script.md'), 'utf8').split('\n').filter(line => line.includes('.start.png'))
assert.deepEqual(startRows.map(line => [line.split(' | ')[0], /Starts from shot 3's last frame: 04-owner\.start\.png/.test(line)]), [['| 4', true]])
const scriptRows = readFileSync(join(finalDir, 'script.md'), 'utf8').split('\n').filter(line => line.includes('.end.png'))
assert.deepEqual(scriptRows.map(line => [line.split(' | ')[0], /Ends on shot 2's first frame: 01-hook\.end\.png/.test(line)]), [['| 1', true]])

// Graphics that do not draw: the export stops and says what to do, and writes no "no end frame".
const logoFile = join(videoDir, 'motion/logo.html')
const logoHtml = readFileSync(logoFile, 'utf8')
const panelFile = join(videoDir, 'motion/panel.html')
const panelHtml = readFileSync(panelFile, 'utf8')
writeFileSync(logoFile, logoHtml.replace('data-composition-id', 'data-no-composition'))
writeFileSync(panelFile, panelHtml.replace('data-composition-id', 'data-no-composition'))
const stopped = await run('export.mjs', ['.storyboard/mix/round-2'], quiet)
writeFileSync(logoFile, logoHtml)
writeFileSync(panelFile, panelHtml)
assert.equal(stopped.code, 1, stopped.out)
assert.match(stopped.out, /A-reel--hook: its clip must end on shot 2's first frame, which is not drawn yet\. Fix motion\/logo\.html so the build draws it, then export again/)
assert.match(stopped.out, /A-reel--owner: its clip must start from shot 3's last frame, which is not drawn yet\. Fix motion\/panel\.html so the build draws it, then export again/)
assert.ok(!readFileSync(join(finalDir, 'shots.md'), 'utf8').includes('no end frame'))
ok('export: the hook\'s end frame copied as 01-hook.end.png and the owner\'s start frame as 04-owner.start.png, the files clip.mjs sent, each named on the video tool\'s line and trimmed to keep it; no picture prompt for the start frame; script.md says both; an end prompt\'s frame named with no file; graphics that do not draw stop the export with what to do')

await browser.close()
await mock.close()
assert.deepEqual(errors, [], 'no page errors and no request off this computer')
console.log('motion checks passed')
