// Pause, and the Blockout | Result switch, on the mix fixture: a filmed hook with a clip, a motion logo
// with a picture left from a round that filmed it, a motion panel whose headline is typed in, a
// filmed owner shot with graphics on top and a clip, and a motion end card, joined by a match, a cut,
// a fade and a push. Each clip is a moving test pattern, so a frame from another moment shows.
// Checks, at 1440 x 900 and 390 x 844: Pause keeps the frame that played, the screen's pixels just
// before it against those after, in the filmed shot, the motion shot, the filmed + motion shot,
// mid-fade, mid-push and mid-way through the typed headline; that paused frame is the rendered film's
// frame at that time; scrubbing and stepping while paused show the film there, and no picture, sketch
// or seeking clip shows in between. Then what each kind shows on Blockout and on Result, at rest,
// playing, on the strip and in the shot panel; the view each step opens on; and the user's switch
// kept within the step. Last a round with no clips, its start pictures moving with their camera moves,
// one under its super and one under graphics: paused mid-move, the frame is the film's, the super's
// box too. The films render on this Mac with HyperFrames. Nothing is spent. storyboard.test.mjs runs
// it after motion-notes.test.mjs.
// Run: node test/storyboard/pause.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { analyseRound } from '../../skills/storyboard/scripts/analyse.mjs'
import { planFilm, renderFilm, writeProject } from '../../skills/storyboard/scripts/film.mjs'
import { gsapFile } from './gsap.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const exec = promisify(execFile)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-pause-'))
const videoDir = join(repo, '.storyboard/mix')
cpSync(join(here, 'mix'), videoDir, { recursive: true })
mkdirSync(join(videoDir, 'motion/vendor'))
cpSync(gsapFile(), join(videoDir, 'motion/vendor/gsap.min.js'))
appendFileSync(join(videoDir, 'brief.md'), '\nHyperFrames: 0.8.231\n')
// The panel's headline typed in a letter at a time from 1.2 s, as a motion kit types one: drawn in an
// onUpdate, which shows only where a seek fires the timeline's callbacks.
const panelFile = join(videoDir, 'motion/panel.html')
const TYPED = 'Monday 7:58 am'
writeFileSync(panelFile, readFileSync(panelFile, 'utf8').replace('<h2>Monday</h2>', '<h2></h2>').replace('  tl.set({}, {}, 2.5)', `  const typing = { letters: 0 }
  tl.to(typing, { letters: ${TYPED.length}, duration: 0.8, ease: 'none', onUpdate: () => { document.querySelector('#panel h2').textContent = '${TYPED}'.slice(0, Math.round(typing.letters)) } }, 1.2)
  tl.set({}, {}, 2.5)`))
const ffmpeg = args => exec('ffmpeg', ['-y', '-loglevel', 'error', ...args])
async function build(round) {
  await exec(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), `.storyboard/mix/${round}`], { cwd: repo, env: { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }, maxBuffer: 1 << 26 })
  return JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, `${round}.html`), 'utf8'))[1])
}
const L = id => `A-reel--${id}`

const browser = await launchChromium()
const errors = []
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(round, options = DESKTOP, hash = '#b=board') {
  const page = await (await browser.newContext(options)).newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  await page.goto(pathToFileURL(join(videoDir, `${round}.html`)).href + hash)
  await page.waitForSelector('body[data-ready="true"]')
  assert.ok(await page.evaluate(async () => {
    prepareMotion(currentBoard())
    for (const deadline = Date.now() + 10000; Date.now() < deadline; await new Promise(done => setTimeout(done, 50))) {
      if ([...motionGroups.values()].every(group => group.ready)) return true
    }
    return false
  }), 'the compositions load')
  return page
}

// ---- Nothing made yet: the Frames step opens on Blockout.
let board = await build('round-2')
let page = await open('round-2')
assert.equal(await page.evaluate(() => resultMode), false, 'nothing made: the Frames step opens on the sketches')
await page.context().close()

// What was made: a clip for the hook and one for the owner, each a moving test pattern of its own
// colour, and a picture of the logo from a round that filmed it, which the motion shot never shows.
mkdirSync(join(videoDir, 'clips'))
mkdirSync(join(videoDir, 'generated'))
for (const [id, hue] of [['hook', 0], ['owner', 150]]) {
  await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=270x480:rate=30', '-vf', `hue=h=${hue}`, '-t', '5', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(videoDir, `clips/${id}-final-1.mp4`)])
  writeFileSync(join(videoDir, `clips/${id}-final-1.json`), JSON.stringify({ file: `${id}-final-1.mp4`, round: 'round-2', shot: id, label: L(id), pass: 'final', model: 'bytedance/seedance-2.0/image-to-video', name: 'Seedance 2.0', seconds: 5, prompt: board.shots[L(id)].prompts.motion, start: { kind: 'still' }, estimate: 0, created: '2026-12-01T10:00:00.000Z' }))
}
await ffmpeg(['-f', 'lavfi', '-i', 'color=c=0xd6336c:size=270x480', '-frames:v', '1', join(videoDir, 'generated/round-2-A-reel--logo-1.png')])
writeFileSync(join(videoDir, 'generated/round-2-A-reel--logo-1.json'), JSON.stringify({ file: 'round-2-A-reel--logo-1.png', round: 'round-2', label: L('logo'), model: 'openai/gpt-image-2', name: 'GPT Image 2', prompt: 'fixture', size: [1080, 1920], created: '2026-12-01T10:00:00.000Z', seconds: 20 }))
board = await build('round-2')
const shot = id => board.shots[L(id)]
assert.deepEqual(['hook', 'logo', 'panel', 'owner', 'end'].map(id => shot(id).kind), ['footage', 'motion', 'motion', 'footage+motion', 'motion'])
assert.ok(shot('owner').sketchThumb && shot('owner').sketchThumb !== shot('owner').thumb, 'the owner shot has a sketch of its own for Blockout')

// A round's film, rendered as Export renders it: its plan, and the file.
async function render(round) {
  const result = await analyseRound(join(videoDir, round), browser)
  const plan = planFilm(result, 'A-reel', { videoDir, round })
  const filmDir = join(repo, `film-${round}`)
  const file = join(repo, `film-${round}.mp4`)
  await writeProject(plan, { result, browser, videoDir, dir: filmDir, quality: 'draft', version: '0.8.231', say: () => {} })
  await renderFilm(filmDir, file, { version: '0.8.231', quality: 'draft', say: () => {} })
  return { plan, file }
}
const film = await render('round-2')
assert.deepEqual(film.plan.shots.map(item => item.source.type), ['clip', 'motion', 'motion', 'clip', 'motion'])
ok('the film of the fixture renders with HyperFrames: the clips, the compositions and the graphics over the owner\'s clip')

// ---- Pixels: each picture brought to 54 x 96 by averaging, compared as the mean difference of a
// channel, 0 to 255. The film is read once, every frame of it, at 30 a second.
const SMALL = [54, 96]
const decoder = await browser.newPage()
function shrink(data, width, height) {
  const out = new Float64Array(SMALL[0] * SMALL[1] * 3)
  const count = new Float64Array(SMALL[0] * SMALL[1])
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = Math.floor(y * SMALL[1] / height) * SMALL[0] + Math.floor(x * SMALL[0] / width)
      for (let channel = 0; channel < 3; channel++) out[cell * 3 + channel] += data[(y * width + x) * 4 + channel]
      count[cell]++
    }
  }
  return out.map((value, index) => value / count[Math.floor(index / 3)])
}
async function pixels(png) {
  const { data, width, height } = await decoder.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    context.drawImage(bitmap, 0, 0)
    return { data: [...context.getImageData(0, 0, bitmap.width, bitmap.height).data], width: bitmap.width, height: bitmap.height }
  }, png.toString('base64'))
  return shrink(data, width, height)
}
const difference = (a, b) => a.reduce((sum, value, index) => sum + Math.abs(value - b[index]), 0) / a.length
// The mean difference inside a box of the frame, { x, y, w, h } in percent.
function boxDifference(a, b, box) {
  const [left, top] = [Math.floor(box.x / 100 * SMALL[0]), Math.floor(box.y / 100 * SMALL[1])]
  const [right, bottom] = [Math.ceil((box.x + box.w) / 100 * SMALL[0]), Math.ceil((box.y + box.h) / 100 * SMALL[1])]
  let sum = 0
  let count = 0
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      for (let channel = 0; channel < 3; channel++) sum += Math.abs(a[(y * SMALL[0] + x) * 3 + channel] - b[(y * SMALL[0] + x) * 3 + channel])
      count += 3
    }
  }
  return sum / count
}
// Every frame of a rendered film.
async function filmFrames(file) {
  const [width, height] = [270, 480]
  const { stdout: raw } = await exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', `scale=${width}:${height}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { encoding: 'buffer', maxBuffer: 1 << 28 })
  const frames = []
  for (let at = 0; at + width * height * 4 <= raw.length; at += width * height * 4) frames.push(shrink(raw.subarray(at, at + width * height * 4), width, height))
  assert.ok(Math.abs(frames.length - board.boards[0].total * 30) <= 1, `the film has ${frames.length} frames`)
  return frames
}
// The film's frame on screen at a moment, as a player shows it: the last one to start by then.
const filmIndex = (at, frames) => Math.min(frames.length - 1, Math.floor(at * 30 + 1e-6))
const device = async page => page.screenshot({ clip: await page.locator('#device').boundingBox(), scale: 'css' })

// The frame at rest is drawn once every video has its frame: this waits for that, and for the paint.
async function settled(page) {
  await page.waitForFunction(() => [...document.querySelectorAll('.board-clip:not([hidden]), .motion-footage:not([hidden])')].every(video => video.tagName !== 'VIDEO' || (!video.seeking && video.readyState >= 2)))
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
  await page.waitForTimeout(150)
}

// Each frame the animatic draws while it plays carries its number, in six black or white squares at
// the foot of the page, out of the device's way, and Pause turns them all white. The screencast keeps
// each frame the screen shows, so the last one drawn before the press is there to compare.
const MARK = 10
async function markFrames(page) {
  await page.evaluate((size) => {
    const marks = document.createElement('div')
    marks.id = 'test-frame'
    marks.style.cssText = `position:fixed;left:0;bottom:0;display:flex;z-index:2147483647;pointer-events:none`
    for (let bit = 0; bit < 6; bit++) marks.append(Object.assign(document.createElement('i'), { style: `width:${size}px;height:${size}px;background:#fff` }))
    document.body.append(marks)
    window.markFrame = (number) => [...marks.children].forEach((square, bit) => { square.style.background = number >> bit & 1 ? '#000' : '#fff' })
    window.frameCount = 0
    const draw = tick
    tick = (now) => {
      draw(now)
      if (playing) markFrame(window.frameCount = window.frameCount % 63 + 1)
    }
  }, MARK)
}
async function frameNumber(data, viewport) {
  return decoder.evaluate(async ([data, viewport, size]) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob())
    const scale = bitmap.width / viewport.width
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    context.drawImage(bitmap, 0, 0)
    let number = 0
    for (let bit = 0; bit < 6; bit++) {
      const [red] = context.getImageData(Math.floor((bit + 0.5) * size * scale), Math.floor((viewport.height - size / 2) * scale), 1, 1).data
      if (red < 128) number |= 1 << bit
    }
    return number
  }, [data, viewport, MARK])
}

// Plays from a little before at, and presses Pause in a task just after the frame the playhead first
// passes it in, so that frame is the last one drawn.
async function pauseAt(page, at) {
  await page.evaluate((at) => {
    stopPlaying()
    playhead = Math.max(0, at - 0.6)
    showShot(shotAt(currentBoard(), playhead).label)
  }, at)
  await settled(page)
  const cdp = await page.context().newCDPSession(page)
  const frames = []
  cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
    frames.push(data)
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
  })
  const viewport = page.viewportSize()
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: viewport.width, maxHeight: viewport.height, everyNthFrame: 1 })
  await page.click('#board-play')
  const paused = await page.evaluate(at => new Promise((done) => {
    const check = () => {
      if (playing && playhead < at) return requestAnimationFrame(check)
      setTimeout(() => {
        const last = { number: frameCount, playhead }
        document.getElementById('board-play').click()
        markFrame(0)
        done(last)
      })
    }
    requestAnimationFrame(check)
  }), at)
  await settled(page)
  const after = await device(page)
  await page.waitForTimeout(200)
  await cdp.send('Page.stopScreencast')
  await cdp.detach()
  const numbers = await Promise.all(frames.map(data => frameNumber(data, viewport)))
  const before = frames[numbers.lastIndexOf(paused.number)]
  assert.ok(before, `the frame drawn before the pause at ${at} was on screen`)
  // The screencast is the whole viewport: cut the frame out of it.
  const box = await page.locator('#device').boundingBox()
  assert.ok(box.y + box.height <= viewport.height - MARK, 'the frame numbers are clear of the frame')
  const cut = await decoder.evaluate(async ([data, box, viewport]) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob())
    const scale = bitmap.width / viewport.width
    const canvas = new OffscreenCanvas(Math.round(box.width), Math.round(box.height))
    canvas.getContext('2d').drawImage(bitmap, box.x * scale, box.y * scale, box.width * scale, box.height * scale, 0, 0, canvas.width, canvas.height)
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())))
  }, [before, box, viewport])
  return { before: Buffer.from(cut, 'base64'), after, playhead: paused.playhead, drawn: numbers.filter(number => number > 0).length }
}

// What shows on the frame: the clip, the picture over the frame, the generated picture on the canvas,
// the compositions showing, the motion tag, the marks, and whether the frame is the film or the plan.
const layers = page => page.evaluate(() => ({
  clip: document.querySelector('.board-clip:not([hidden])')?.getAttribute('src') ?? null,
  still: !document.querySelector('.board-still').hidden,
  picture: document.getElementById('result-image').checkVisibility(),
  graphics: motionStage.dataset.shown === 'true' ? [...motionGroups.values()].filter(group => group.box.dataset.shown === 'true' && group.frame && !group.frame.hidden).map(group => group.label) : [],
  tag: document.querySelector('.board-motion-tag').checkVisibility(),
  marks: document.querySelector('.board-marks').checkVisibility(),
  frame: document.body.dataset.frame,
}))

// Samples moments: the hook's clip, the logo's graphics, the owner's clip under its graphics, and the
// middle of the fade into the owner and of the push into the end card.
const MOMENTS = [
  ['the filmed shot', shot('hook').in + 1.4],
  ['the motion shot', shot('logo').in + 1.1],
  ['the filmed + motion shot', shot('owner').in + 1.3],
  ['mid-fade', shot('owner').in + 0.2],
  ['mid-push', shot('end').in + 0.25],
]
const PAUSE_SLACK = 8
const FILM_SLACK = 20
// Pauses at a moment and checks the frame held is the one drawn just before, and the film's at that
// time. Returns the paused frame on the film's frame, and the film's frame there.
async function pausedAsFilm(page, name, what, at, frames) {
  const { before, after, playhead, drawn } = await pauseAt(page, at)
  if (shotsDir) writeFileSync(join(shotsDir, `pause-${name}-${what.replace(/[^\w]+/g, '-')}.png`), after)
  const kept = difference(await pixels(before), await pixels(after))
  // The paused moment on the film's own frame, as a seek puts it at rest, against the film's frames
  // half a second either side: the frame there matches best, give or take one, and graphics that
  // hold still match several frames, the one there among them.
  const moment = Math.round(playhead * 10) / 10
  await page.evaluate(at => seek(currentBoard(), at), moment)
  await settled(page)
  const shown = await pixels(await device(page))
  const here = filmIndex(moment, frames)
  const near = Array.from({ length: 31 }, (_, step) => here - 15 + step).filter(index => index >= 0 && index < frames.length).map(index => [index, difference(shown, frames[index])])
  const exported = difference(shown, frames[here])
  const [bestIndex, best] = near.reduce((a, b) => (b[1] < a[1] ? b : a))
  console.log(`    ${name}, ${what} at ${playhead.toFixed(3)} s: ${kept.toFixed(1)} from the last frame of ${drawn} before Pause; at ${moment.toFixed(1)} s ${exported.toFixed(1)} from the film's frame, its best match ${bestIndex - here} frames off at ${best.toFixed(1)}, ${Math.max(...near.map(([, value]) => value)).toFixed(1)} at most`)
  assert.ok(kept < PAUSE_SLACK, `${name}, ${what}: Pause keeps the frame that played: ${kept.toFixed(1)}`)
  assert.ok((Math.abs(bestIndex - here) <= 1 && best < FILM_SLACK) || (exported - best < 0.5 && exported < FILM_SLACK), `${name}, ${what}: the paused frame is the film's: ${exported.toFixed(1)}, its best match ${bestIndex - here} frames off at ${best.toFixed(1)}`)
  return { moment, shown, film: frames[here] }
}
const round2Frames = await filmFrames(film.file)
for (const [name, options] of [['desktop', DESKTOP], ['phone', PHONE]]) {
  const phone = options === PHONE
  page = await open('round-2', options)
  assert.equal(await page.evaluate(() => resultMode), true, `${name}: made clips: the Frames step opens on Result`)
  await markFrames(page)
  // The line being said shows while it plays, under the frame, and on the phone over its foot: it is
  // the studio's, not the film's, and a paused frame shows only the film.
  await page.addStyleTag({ content: '.board-caption { visibility: hidden; }' })
  for (const [what, at] of MOMENTS) await pausedAsFilm(page, name, what, at, round2Frames)
  // Mid-way through typing, the film has as many letters as the paused frame: its headline's band
  // matches the film's there, and not the film's before the typing or once it is done.
  const typed = await pausedAsFilm(page, name, 'a headline typed in', shot('panel').in + 1.6, round2Frames)
  const band = { x: 18, y: 35, w: 66, h: 6 }
  const [there, empty, done] = [typed.film, round2Frames[filmIndex(shot('panel').in + 1.15, round2Frames)], round2Frames[filmIndex(shot('panel').in + 2.1, round2Frames)]].map(frame => boxDifference(typed.shown, frame, band))
  console.log(`    ${name}, the typed headline's band: ${there.toFixed(1)} from the film's, ${empty.toFixed(1)} from it untyped, ${done.toFixed(1)} from it typed`)
  assert.ok(there < empty / 2 && there < done / 2, `${name}: the film types the headline as the animatic does: ${there.toFixed(1)}, ${empty.toFixed(1)} untyped, ${done.toFixed(1)} typed`)
  ok(`${name}: Pause keeps the frame that played and it is the film's, in the filmed shot, the motion shot, the filmed + motion shot, mid-fade, mid-push and mid-way through a typed headline`)

  // Scrubbing and stepping while paused: every frame shown is the film, never the start picture, a
  // sketch or a clip still seeking. A sampler reads the layers at every frame the page draws.
  await page.evaluate(() => {
    window.seen = []
    let last = null
    const sample = () => {
      const video = document.querySelector('.board-clip:not([hidden])')
      const shown = {
        video: video?.getAttribute('src') ?? null,
        seeking: Boolean(video && (video.seeking || video.readyState < 2)),
        heldBefore: Boolean(video && last?.video === video.getAttribute('src')),
        film: Boolean(video) || motionStage.dataset.shown === 'true' || !document.querySelector('.board-still').hidden,
        picture: document.getElementById('result-image').checkVisibility(),
      }
      window.seen.push(shown)
      last = shown
      window.sampler = requestAnimationFrame(sample)
    }
    window.sampler = requestAnimationFrame(sample)
  })
  const lane = page.locator('.board-track[data-current="true"] .board-lane')
  const box = await lane.boundingBox()
  const total = board.boards[0].total
  for (const at of [0.7, 2.2, 5.6, 8.1, 4.2, 1.1, 10.4, 7.6]) {
    if (phone) await page.evaluate(at => seek(currentBoard(), at), at)
    else await page.mouse.click(box.x + box.width * at / total, box.y + box.height / 2)
    await page.waitForTimeout(40)
  }
  for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowDown', 'ArrowDown']) {
    await page.keyboard.press(key)
    await page.waitForTimeout(40)
  }
  await settled(page)
  const seen = await page.evaluate(() => { cancelAnimationFrame(window.sampler); return window.seen })
  assert.ok(seen.length > 20, `${seen.length} frames sampled`)
  assert.deepEqual(seen.filter(item => item.seeking && !item.heldBefore), [], `${name}: no clip shows before its frame is in`)
  assert.deepEqual(seen.filter(item => !item.film), [], `${name}: no sketch shows between`)
  assert.deepEqual(seen.filter(item => item.picture && !item.video), [], `${name}: no start picture shows between`)
  ok(`${name}: scrubbing and stepping while paused show the film at each moment, with nothing else between, over ${seen.length} frames`)
  await page.context().close()
}

// ---- The switch: what each kind shows on Result and on Blockout.
page = await open('round-2')
async function restOn(label, at) {
  await page.evaluate(([label, at]) => { stopPlaying(); playhead = at; showShot(label) }, [label, at])
  await settled(page)
  return layers(page)
}
async function playingOn(label, at) {
  await page.evaluate(([label, at]) => { stopPlaying(); playhead = at; showShot(label); startPlaying() }, [label, at])
  await page.waitForFunction(label => playing?.label === label, label)
  await page.waitForTimeout(250)
  const shown = await layers(page)
  await page.evaluate(() => stopPlaying())
  return shown
}
const middle = id => shot(id).in + shot(id).duration / 2
const panelLine = () => page.locator('.board-motion-line').textContent()
const thumbs = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.board-block')].map(block => [block.dataset.shot.replace('A-reel--', ''), [block.querySelector('.board-thumb').tagName, block.querySelector('.board-thumb').getAttribute('src').slice(0, 40), Boolean(block.querySelector('.board-thumb-graphics'))]])))
const thumbOf = id => (src => src.slice(0, 40))(id === 'owner-sketch' ? shot('owner').sketchThumb : shot(id).thumb)

await page.click('#board-tab-make')
assert.deepEqual(await restOn(L('hook'), middle('hook')), { clip: 'clips/hook-final-1.mp4', still: false, picture: false, graphics: [], tag: false, marks: false, frame: 'film' }, 'Result, the filmed shot: its clip')
assert.deepEqual(await restOn(L('logo'), middle('logo')), { clip: null, still: false, picture: false, graphics: [L('logo')], tag: false, marks: false, frame: 'film' }, 'Result, the motion shot: its composition, never the picture left from a filmed round')
assert.match(await panelLine(), /plays live here/)
assert.deepEqual(await restOn(L('owner'), middle('owner')), { clip: 'clips/owner-final-1.mp4', still: false, picture: false, graphics: [L('owner')], tag: false, marks: false, frame: 'film' }, 'Result, the filmed + motion shot: its clip with its graphics on top')
assert.deepEqual((await playingOn(L('logo'), middle('logo'))).graphics, [L('logo')], 'Result, playing: the motion shot plays live')
assert.deepEqual(await thumbs(), {
  hook: ['VIDEO', 'clips/hook-final-1.mp4#t=0.1', false],
  logo: ['IMG', thumbOf('logo'), false],
  panel: ['IMG', thumbOf('panel'), false],
  owner: ['VIDEO', 'clips/owner-final-1.mp4#t=0.1', true],
  end: ['IMG', thumbOf('end'), false],
}, 'the strip on Result: the clips, the owner\'s with its graphics over it, the compositions\' stills')
if (shotsDir) await page.screenshot({ path: join(shotsDir, 'switch-result-motion.png') })

await page.keyboard.press('b')
assert.equal(await page.evaluate(() => resultMode), false)
assert.deepEqual(await restOn(L('hook'), middle('hook')), { clip: null, still: false, picture: false, graphics: [], tag: false, marks: true, frame: 'plan' }, 'Blockout, the filmed shot: its sketch')
assert.deepEqual(await restOn(L('logo'), middle('logo')), { clip: null, still: false, picture: false, graphics: [], tag: true, marks: true, frame: 'plan' }, 'Blockout, the motion shot: its still, marked Motion graphics')
assert.equal(await page.locator('.board-motion-tag').textContent(), 'Motion graphics')
assert.match(await panelLine(), /its still on Blockout, live on Result/)
assert.deepEqual(await restOn(L('owner'), middle('owner')), { clip: null, still: false, picture: false, graphics: [], tag: false, marks: true, frame: 'plan' }, 'Blockout, the filmed + motion shot: the sketch alone')
const logoPlaying = await playingOn(L('logo'), middle('logo'))
assert.deepEqual([logoPlaying.graphics, logoPlaying.tag], [[], true], 'Blockout, playing: the motion shot\'s still, never live')
assert.deepEqual((await playingOn(L('owner'), middle('owner'))).graphics, [], 'Blockout, playing: the filmed + motion shot\'s sketch alone')
assert.deepEqual(await thumbs(), {
  hook: ['IMG', thumbOf('hook'), false],
  logo: ['IMG', thumbOf('logo'), false],
  panel: ['IMG', thumbOf('panel'), false],
  owner: ['IMG', thumbOf('owner-sketch'), false],
  end: ['IMG', thumbOf('end'), false],
}, 'the strip on Blockout: the sketches, the owner\'s with no graphics')
if (shotsDir) await page.screenshot({ path: join(shotsDir, 'switch-blockout-motion.png') })
ok('the switch: Result shows the clips, the compositions live and the graphics over the owner\'s clip; Blockout the sketches, the motion shot\'s still marked Motion graphics, never live; the strip and the shot panel with it')

// The user's switch holds within the step: on another shot, through Play, and over a reload.
await page.keyboard.press('ArrowDown')
await playingOn(L('panel'), middle('panel'))
assert.equal(await page.evaluate(() => resultMode), false, 'another shot and Play keep Blockout')
const kept = await page.evaluate(() => location.hash)
assert.match(kept, /&w=blockout/)
await page.context().close()
page = await open('round-2', DESKTOP, kept)
assert.equal(await page.evaluate(() => resultMode), false, 'a reload in the same step keeps Blockout')
await page.context().close()

// A new step opens on its own view: the Make step on Result, even from the user's Blockout.
const approved = JSON.parse(readFileSync(join(videoDir, 'round-2/A-reel.board.json'), 'utf8'))
for (const item of approved.shots) item.approved = true
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-3'), { recursive: true })
writeFileSync(join(videoDir, 'round-3/A-reel.board.json'), JSON.stringify(approved, null, 2))
await build('round-3')
page = await open('round-3', DESKTOP, kept)
assert.equal(await page.evaluate(() => roundState()), 'make')
assert.equal(await page.evaluate(() => resultMode), true, 'the Make step opens on Result')
await page.context().close()
ok('the view each step opens on: Frames on Blockout until anything is made, then Result, and Make on Result; the user\'s switch holds on another shot, through Play and over a reload in the step, and not into the next step')

// ---- A start picture with its camera move, under a super and under graphics, in the film as in the
// animatic: round 4 is round 2 with no clips, the hook's picture pushing in under its super and the
// owner's picture panning under its caption card, each picture a still test pattern.
const round4 = JSON.parse(readFileSync(join(videoDir, 'round-2/A-reel.board.json'), 'utf8'))
round4.shots.find(item => item.id === 'hook').super = 'Clock in with one tap'
round4.shots.find(item => item.id === 'owner').move = 'pan-left, slow'
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-4'), { recursive: true })
writeFileSync(join(videoDir, 'round-4/A-reel.board.json'), JSON.stringify(round4, null, 2))
rmSync(join(videoDir, 'clips'), { recursive: true })
for (const [id, hue] of [['hook', 40], ['owner', 200]]) {
  await ffmpeg(['-f', 'lavfi', '-i', 'testsrc=size=270x480', '-vf', `hue=h=${hue}`, '-frames:v', '1', join(videoDir, `generated/round-4-A-reel--${id}-1.png`)])
  writeFileSync(join(videoDir, `generated/round-4-A-reel--${id}-1.json`), JSON.stringify({ file: `round-4-A-reel--${id}-1.png`, round: 'round-4', label: L(id), model: 'openai/gpt-image-2', name: 'GPT Image 2', prompt: 'fixture', size: [1080, 1920], created: '2026-12-01T10:00:00.000Z', seconds: 20 }))
}
board = await build('round-4')
assert.deepEqual(['hook', 'owner'].map(id => [shot(id).moveKind, shot(id).clips.length, shot(id).super || null]), [['push-in', 0, 'Clock in with one tap'], ['pan-left', 0, null]])
const moving = await render('round-4')
assert.deepEqual(moving.plan.shots.map(item => [item.source.type, item.move, item.super?.text ?? null]), [['picture', 'push-in', 'Clock in with one tap'], ['motion', null, null], ['motion', null, null], ['picture', 'pan-left', null], ['motion', null, null]])
const round4Frames = await filmFrames(moving.file)
for (const id of ['hook', 'owner']) {
  const travel = difference(round4Frames[filmIndex(shot(id).in + 0.1, round4Frames)], round4Frames[filmIndex(shot(id).in + shot(id).duration - 0.3, round4Frames)])
  assert.ok(travel > 10, `the film moves the ${id}'s picture through its camera move: ${travel.toFixed(1)}`)
}
ok('round 4\'s film renders: the hook\'s picture pushing in under its super, the owner\'s panning under its graphics')
const SUPER_BOX = shot('hook').superBox ?? { x: 6, y: 8, w: 50, h: 16 }
for (const [name, options] of [['desktop', DESKTOP], ['phone', PHONE]]) {
  page = await open('round-4', options)
  assert.equal(await page.evaluate(() => resultMode), true, `${name}: pictures made: Result`)
  await markFrames(page)
  await page.addStyleTag({ content: '.board-caption { visibility: hidden; }' })
  const headline = await pausedAsFilm(page, name, 'a picture moving under its super', shot('hook').in + 1.5, round4Frames)
  // The super in the film is the animatic's: its box matches, and without the animatic's it does not.
  const withSuper = boxDifference(headline.shown, headline.film, SUPER_BOX)
  await page.evaluate(() => { superText.hidden = true })
  const withoutSuper = boxDifference(await pixels(await device(page)), headline.film, SUPER_BOX)
  await page.evaluate(() => { superText.hidden = false })
  console.log(`    ${name}, the super's box: ${withSuper.toFixed(1)} from the film's, ${withoutSuper.toFixed(1)} with the animatic's hidden`)
  assert.ok(withSuper < FILM_SLACK && withoutSuper > 3 * withSuper, `${name}: the film burns in the super as the animatic draws it: ${withSuper.toFixed(1)}, ${withoutSuper.toFixed(1)} without it`)
  await pausedAsFilm(page, name, 'a picture moving under graphics', shot('owner').in + 1.2, round4Frames)
  ok(`${name}: paused on a start picture mid-move, under its super and under graphics, the frame is the film's`)
  await page.context().close()
}

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('pause checks passed')
