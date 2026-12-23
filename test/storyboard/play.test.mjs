// What the animatic plays, with fixture pictures and clips, so nothing is spent: a Make-step board
// whose shot 1 has two pictures and no clip, shot 2 a picture and a clip saved as a preview, shot 3 a
// clip saved as a final and shot 4 nothing. It opens on Result, and on Result shot 1 plays its chosen
// picture with the camera move over it, shots 2 and 3 their clip and shot 4 its sketch; the slate, over the frame,
// says only the shot and the time; paused on a picture, the picture shows only what the film shows,
// the camera move's arrows over the sketch alone; on Blockout every shot plays its sketch; Play never turns the switch; the strip shows each shot as it
// plays; the film on Make plays the same, though Blockout was picked; at 1440 x 900 and 390 x 844, light
// and dark. Each layer is checked by its colour on screen.
// Run: node test/storyboard/play.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const repo = mkdtempSync(join(tmpdir(), 'storyboard-play-'))
const videoDir = join(repo, '.storyboard/video')
cpSync(join(here, 'video'), videoDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const build = () => execFileSync(process.execPath, [resolve(here, '../../skills/storyboard/scripts/round.mjs'), '.storyboard/video/round-3'], { cwd: repo, encoding: 'utf8' })
const boardOf = () => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, 'round-3.html'), 'utf8'))[1])

// Round 3 is round 2 with every shot approved: the Make step.
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-3'), { recursive: true })
const boardFile = join(videoDir, 'round-3/A-tour.board.json')
const shotsJson = JSON.parse(readFileSync(boardFile, 'utf8'))
for (const shot of shotsJson.shots) shot.approved = true
writeFileSync(boardFile, JSON.stringify(shotsJson, null, 2))
build()
const motion = Object.fromEntries(Object.values(boardOf().shots).map(shot => [shot.id, shot.prompts.motion]))

// Each picture and clip one flat colour with its name on it, so the colour on screen says which plays.
const COLOURS = { older: [123, 75, 214], newest: [224, 122, 46], tapIn: [42, 161, 152], preview: [214, 51, 51], final: [51, 170, 68] }
const hex = ([r, g, b]) => `#${[r, g, b].map(value => value.toString(16).padStart(2, '0')).join('')}`
const browser = await launchChromium()
const painter = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
mkdirSync(join(videoDir, 'generated'))
mkdirSync(join(videoDir, 'clips'))
for (const [file, label, colour, text, created] of [
  ['round-3-A-tour--hook-1.png', 'A-tour--hook', COLOURS.older, 'Shot 1 · picture 1', '2026-12-01T10:00:00.000Z'],
  ['round-3-A-tour--hook-2.png', 'A-tour--hook', COLOURS.newest, 'Shot 1 · picture 2', '2026-12-01T11:00:00.000Z'],
  ['round-3-A-tour--tap-in-1.png', 'A-tour--tap-in', COLOURS.tapIn, 'Shot 2 · picture 1', '2026-12-01T11:00:00.000Z'],
]) {
  await painter.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh;background:${hex(colour)};color:#fff;font:700 120px system-ui">${text}</body>`)
  writeFileSync(join(videoDir, 'generated', file), await painter.screenshot())
  writeFileSync(join(videoDir, 'generated', file.replace(/\.png$/, '.json')), JSON.stringify({ file, round: 'round-3', label, model: 'openai/gpt-image-2', name: 'GPT Image 2', prompt: 'fixture', size: [1920, 1080], created, seconds: 20 }))
}
for (const [id, pass, colour, model, name, seconds, start] of [
  ['tap-in', 'draft', COLOURS.preview, 'kwaivgi/kling-v3.0-std/image-to-video', 'Kling 3.0', 3, { kind: 'still', file: 'round-3-A-tour--tap-in-1.png' }],
  ['live', 'final', COLOURS.final, 'bytedance/seedance-2.0/image-to-video', 'Seedance 2.0', 4, { kind: 'frame' }],
]) {
  const file = `${id}-${pass}-1.mp4`
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${hex(colour).slice(1)}:size=640x360:rate=24`, '-t', String(seconds), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(videoDir, 'clips', file)])
  writeFileSync(join(videoDir, 'clips', `${id}-${pass}-1.json`), JSON.stringify({ file, shot: id, label: `A-tour--${id}`, round: 'round-3', pass, model, name, prompt: motion[id], seconds, start, created: '2026-12-01T12:00:00.000Z' }))
}
await painter.close()
build()
const board = boardOf()
const [hook, tapIn, live, end] = ['hook', 'tap-in', 'live', 'end'].map(id => board.shots[`A-tour--${id}`])
assert.deepEqual([hook, tapIn, live, end].map(shot => [shot.clips.map(clip => `${clip.file}${clip.stale ? ' stale' : ''}`).join(), shot.clipChosen]), [['', null], ['tap-in-draft-1.mp4', 'tap-in-draft-1.mp4'], ['live-final-1.mp4', 'live-final-1.mp4'], ['', null]])
ok('fixture: shot 1 two pictures, shot 2 a picture and an old preview, shot 3 an old final, shot 4 nothing; each old clip a take that plays')

const url = `${pathToFileURL(join(videoDir, 'round-3.html')).href}#b=board`
const errors = []
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const decoder = await browser.newPage()

async function open(options, colorScheme) {
  const page = await (await browser.newContext({ ...options, colorScheme })).newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}

// The colour most of the frame shows: a 9 by 9 grid of its pixels, each rounded to 32 levels, the
// commonest kept. The slate and a super cover too little of it to count.
async function frameColour(page) {
  const box = await page.locator('#device').boundingBox()
  const png = await page.screenshot({ clip: box })
  return decoder.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    context.drawImage(bitmap, 0, 0)
    const counts = new Map()
    for (let row = 1; row <= 9; row++) {
      for (let column = 1; column <= 9; column++) {
        const [r, g, b] = context.getImageData(Math.floor(bitmap.width * column / 10), Math.floor(bitmap.height * row / 10), 1, 1).data
        const key = [r, g, b].map(value => value >> 5).join()
        counts.set(key, [...(counts.get(key) ?? []), [r, g, b]])
      }
    }
    const most = [...counts.values()].sort((a, b) => b.length - a.length)[0]
    return [0, 1, 2].map(channel => Math.round(most.reduce((sum, pixel) => sum + pixel[channel], 0) / most.length))
  }, png.toString('base64'))
}
const near = (colour, expected) => colour.every((value, channel) => Math.abs(value - expected[channel]) <= 40)
const fixtureColour = colour => Object.keys(COLOURS).find(name => near(colour, COLOURS[name])) ?? null

// What the page shows while it plays: the slate, the picture and clip layers and the switch.
const layers = page => page.evaluate(() => ({
  label: playing?.label ?? null,
  slate: document.querySelector('.board-slate').textContent,
  still: document.querySelector('.board-still').hidden ? null : document.querySelector('.board-still img').getAttribute('src'),
  move: document.querySelector('.board-still img').style.transform,
  clip: document.querySelector('.board-clip:not([hidden])')?.getAttribute('src') ?? null,
  mode: resultMode,
  pressed: document.getElementById('show-result').getAttribute('aria-pressed'),
}))

// The layers and the colour of the frame.
async function state(page) {
  return { ...await layers(page), colour: fixtureColour(await frameColour(page)) }
}

// Plays from the middle of a shot for a moment, reads what shows, and pauses; the colour is read from
// the frame Pause holds, since a screenshot of a 3D set drawn live takes long enough for the board to
// play on past the shot.
async function playShotMiddle(page, shot, phone) {
  await page.evaluate((label) => {
    stopPlaying()
    showShot(label)
    playhead = BOARD.shots[label].in + BOARD.shots[label].duration / 2
    renderTimeline()
  }, shot.label)
  await page.click('#board-play')
  await page.waitForFunction(label => playing?.label === label, shot.label)
  await page.waitForTimeout(phone ? 500 : 350)
  const shown = await layers(page)
  await page.click('#board-play')
  assert.equal(await page.evaluate(() => playing), null)
  return { ...shown, colour: fixtureColour(await frameColour(page)) }
}

const ON_RESULT = [
  [hook, /^Shot 1 · 0:0[12](\.\d)?$/, 'newest', 'picture'],
  [tapIn, /^Shot 2 · 0:0[45](\.\d)?$/, 'preview', 'clips/tap-in-draft-1.mp4'],
  [live, /^Shot 3 · 0:0[89](\.\d)?$/, 'final', 'clips/live-final-1.mp4'],
  [end, /^Shot 4 · 0:1[01](\.\d)?$/, null, null],
]

for (const [name, options] of [['desktop', DESKTOP], ['phone', PHONE]]) {
  for (const scheme of ['light', 'dark']) {
    const where = `${name}, ${scheme}`
    const phone = options === PHONE
    const page = await open(options, scheme)
    const newest = await page.evaluate(() => results.find(result => result.file === 'round-3-A-tour--hook-2.png').src)
    const older = await page.evaluate(() => results.find(result => result.file === 'round-3-A-tour--hook-1.png').src)

    // The Make step opens on Result, the shot's chosen picture on the canvas.
    assert.equal(await page.evaluate(() => resultMode), true, `${where}: the Make step starts on Result`)
    assert.equal(await page.evaluate(() => document.getElementById('result-image').dataset.file), 'round-3-A-tour--hook-2.png', `${where}: the newest picture on the canvas`)
    if (!phone) {
      assert.equal(await page.locator('#result-switch').isVisible(), true)
      assert.equal(await page.locator('#show-result').getAttribute('aria-pressed'), 'true')
    }

    // The strip shows each shot as it plays: the picture, then the clip's first frame, else the sketch.
    const thumb = shot => page.locator(`.board-block[data-shot="${shot.label}"] .board-thumb`)
    assert.deepEqual(await Promise.all([hook, tapIn, live, end].map(async shot => [await thumb(shot).evaluate(node => node.tagName), await thumb(shot).getAttribute('src')])), [
      ['IMG', newest], ['VIDEO', 'clips/tap-in-draft-1.mp4#t=0.1'], ['VIDEO', 'clips/live-final-1.mp4#t=0.1'], ['IMG', end.thumb],
    ], `${where}: the strip on Result`)
    await page.waitForFunction(() => [...document.querySelectorAll('video.board-thumb')].every(video => video.readyState >= 2), null, { timeout: 5000 })

    // On Result: the picture with the camera move over it, the preview, the final, the sketch.
    for (const [shot, slate, colour, layer] of ON_RESULT) {
      const shown = await playShotMiddle(page, shot, phone)
      assert.match(shown.slate, slate, `${where}: shot ${shot.n}'s slate`)
      assert.equal(shown.colour, colour, `${where}: shot ${shot.n} shows ${colour ?? 'its sketch'}: ${JSON.stringify(shown)}`)
      assert.equal(shown.still, layer === 'picture' ? newest : null, `${where}: shot ${shot.n}'s picture layer`)
      assert.equal(shown.clip, layer === 'picture' ? null : layer, `${where}: shot ${shot.n}'s clip`)
      if (layer === 'picture') {
        const scale = Number(/scale\(([\d.]+)\)/.exec(shown.move)?.[1])
        assert.ok(scale > 1.02 && scale < 1.16, `${where}: the push-in plays over the picture: ${shown.move}`)
      }
      assert.equal(shown.mode, true, `${where}: Play keeps Result`)
      if (!phone) assert.equal(shown.pressed, 'true', `${where}: the switch stays on Result`)
    }
    if (shotsDir) {
      await page.evaluate((label) => { showShot(label); playhead = 1.2; renderTimeline() }, hook.label)
      await page.click('#board-play')
      await page.waitForTimeout(400)
      await page.screenshot({ path: join(shotsDir, `play-picture-${name}-${scheme}.png`) })
      await page.click('#board-play')
    }

    // The picture picked on the canvas plays in place of the newest, and the strip shows it.
    await page.evaluate(() => showShot('A-tour--hook'))
    if (phone) await page.evaluate(() => setResultOnCanvas(results.find(result => result.file === 'round-3-A-tour--hook-1.png')))
    else {
      await page.click('#board-tab-make')
      await page.click('.result-thumb[data-file="round-3-A-tour--hook-1.png"]')
    }
    assert.equal(await thumb(hook).getAttribute('src'), older, `${where}: the strip shows the picked picture`)
    const picked = await playShotMiddle(page, hook, phone)
    assert.deepEqual([picked.still === older, picked.colour], [true, 'older'], `${where}: the picked picture plays`)
    // Paused on the picture: the film's picture alone, the slate a line over the frame.
    const paused = () => page.evaluate(() => {
      const frame = document.getElementById('device').getBoundingClientRect()
      const slate = document.querySelector('.board-slate').getBoundingClientRect()
      return { marks: document.querySelector('.board-marks').checkVisibility(), arrows: document.querySelectorAll('.board-marks path').length, above: slate.bottom <= frame.top, line: slate.height < 24 }
    })
    const rest = await paused()
    assert.deepEqual([rest.marks, rest.above, rest.line], [false, true, true], `${where}: paused on the picture: ${JSON.stringify(rest)}`)
    assert.ok(rest.arrows > 0, 'the hook has a camera move to hide')

    // Blockout: every shot plays its sketch, and the strip shows the sketches.
    if (phone) await page.keyboard.press('b')
    else await page.click('#show-blockout')
    assert.equal(await page.evaluate(() => resultMode), false)
    assert.equal((await paused()).marks, true, `${where}: over the sketch, the camera move's arrows`)
    assert.deepEqual(await Promise.all([hook, tapIn, live, end].map(shot => thumb(shot).getAttribute('src'))), [hook, tapIn, live, end].map(shot => shot.thumb), `${where}: the strip on Blockout`)
    for (const shot of [hook, tapIn, live, end]) {
      const shown = await playShotMiddle(page, shot, phone)
      assert.match(shown.slate, new RegExp(`^Shot ${shot.n} · [\\d:.]+$`), `${where}: shot ${shot.n} on Blockout`)
      assert.deepEqual([shown.still, shown.clip, shown.colour, shown.mode], [null, null, null, false], `${where}: shot ${shot.n} plays its sketch on Blockout: ${JSON.stringify(shown)}`)
      if (!phone) assert.equal(shown.pressed, 'false', `${where}: the switch stays on Blockout`)
    }
    if (phone) await page.keyboard.press('b')
    else await page.click('#show-result')
    assert.equal(await page.evaluate(() => resultMode), true)

    // A shot's own camera move plays its sketch, on Result too.
    if (!phone) {
      await page.evaluate(() => showShot('A-tour--hook'))
      await page.click('#board-tab-story')
      await page.click('.board-play-move')
      await page.waitForTimeout(300)
      const own = await state(page)
      assert.match(own.slate, /^Shot 1 · [\d:.]+$/, `${where}: Play the camera move plays the sketch`)
      assert.deepEqual([own.still, own.clip, own.mode], [null, null, true])
      await page.keyboard.press('Escape')
    }
    await page.context().close()
    ok(`${where}: opens on Result; on Result the picture with its move, each shot's clip and the sketch, slated over the frame; the picked picture, paused with no marks over it; on Blockout the sketches, the arrows over them; the strip as it plays`)
  }
}

// Play through the board: the switch never turns, on Result and on Blockout.
const page = await open(DESKTOP, 'light')
for (const mode of [true, false]) {
  await page.evaluate((on) => { setResultMode(on); stopPlaying(); playhead = 0; showShot('A-tour--hook') }, mode)
  await page.evaluate(() => {
    window.seen = []
    window.sampler = setInterval(() => window.seen.push([playing?.label ?? null, playing?.label ? playedMedia(BOARD.shots[playing.label]).kind.toUpperCase() : null, resultMode, document.getElementById('show-result').getAttribute('aria-pressed'), document.getElementById('result-switch').hidden]), 50)
  })
  await page.click('#board-play')
  await page.waitForFunction(() => !playing, null, { timeout: 20000 })
  const seen = await page.evaluate(() => { clearInterval(window.sampler); return window.seen })
  const played = seen.filter(([label]) => label)
  assert.deepEqual([...new Set(played.map(([label, kind]) => `${label} ${kind}`))], mode
    ? ['A-tour--hook PICTURE', 'A-tour--tap-in CLIP', 'A-tour--live CLIP', 'A-tour--end SKETCH']
    : ['A-tour--hook SKETCH', 'A-tour--tap-in SKETCH', 'A-tour--live SKETCH', 'A-tour--end SKETCH'])
  assert.ok(seen.every(([, , on, pressed, hidden]) => on === mode && pressed === String(mode) && !hidden), `the switch stays on ${mode ? 'Result' : 'Blockout'} through the board`)
  assert.equal(await page.locator('#show-result').getAttribute('aria-pressed'), String(mode))
}
await page.context().close()
ok('play through: every shot on Result plays what was made, on Blockout its sketch, and the switch never turns')

// The film on Make: Play there plays the same as Result in the table's place, with Blockout picked on
// the board: the picture with its move, each clip, and the sketch of the shot with nothing made; then
// the table again.
for (const [name, options] of [['desktop', DESKTOP], ['phone', PHONE]]) {
  const make = await (await browser.newContext({ ...options })).newPage()
  make.on('pageerror', error => errors.push(error.message))
  await make.goto(url.replace('#b=board', '#b=make'))
  await make.waitForSelector('body[data-ready="true"]')
  await make.evaluate(() => setResultMode(false))
  await make.locator('#make-view .make-tabs button:text("Film")').click()
  assert.deepEqual(await make.evaluate(() => [boardView, document.body.dataset.makeFilm, Boolean(playing), resultMode]), ['make', 'true', true, true], `${name}: Film on Make plays, on Result`)
  for (const [shot, , colour, layer] of ON_RESULT) {
    const shown = await playShotMiddle(make, shot, options === PHONE)
    assert.equal(shown.colour, colour, `${name}: on Make, shot ${shot.n} shows ${colour ?? 'its sketch'}: ${JSON.stringify(shown)}`)
    assert.equal(shown.clip, layer === 'picture' ? null : layer, `${name}: on Make, shot ${shot.n}'s clip`)
    assert.equal(await make.evaluate(() => boardView), 'make', `${name}: still on Make`)
  }
  if (shotsDir) await make.screenshot({ path: join(shotsDir, `play-make-film-${name}.png`) })
  await make.keyboard.press('Escape')
  assert.deepEqual(await make.evaluate(() => [document.body.dataset.makeFilm, document.querySelector('.make-table').checkVisibility()]), ['false', true], `${name}: Esc, the table again`)
  await make.context().close()
}
ok('the film on Make plays what Result plays, shot by shot, though Blockout was picked on the board; Esc brings the table back')

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('all checks passed')
