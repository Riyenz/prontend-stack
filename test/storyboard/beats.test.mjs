// The storyboard planned the way the reels were: a 5-shot social ad for a plant-watering app, Leafy, in
// test/storyboard/beats. It checks the beat table (its columns, a row opening its shot, Note on a cell
// reaching the agent with the field to change, a headline's other options, Say as in the voice text
// only), the cards on a phone; the voice off until the script is approved; the word times under the
// voice track and Fit shots to the voice with every new length in one note; the safe zones over a
// 9:16 frame and a 4:5 one; each check catching its case, its count in the step bar and its list; the
// brand colours in a picture as they look, a charcoal machine never a near-black teal; every
// take kept, failed ones too, with what each cost; both themes. Nothing is sent to Atlas Cloud.
// Run: node test/storyboard/beats.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { readBrief, spokenLine } from '../../skills/storyboard/scripts/board.mjs'
import { CHECKS, checkBoard, colourShares, labOf, nearBrand, safeZones, safeZonesShown } from '../../skills/storyboard/scripts/checks.mjs'
import { spentOn } from '../../skills/storyboard/scripts/media.mjs'
import { takeText } from '../../skills/storyboard/scripts/video-models.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const scripts = join(skills, 'storyboard/scripts')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-beats-'))
const videoDir = join(repo, '.storyboard/beats')
cpSync(join(here, 'beats'), videoDir, { recursive: true })
// WHISPER_CLI=none: the build prices the word times as on a Mac with no whisper.
const quiet = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none' }
const build = (dir, round) => execFileSync(process.execPath, [join(scripts, 'round.mjs'), `.storyboard/${dir}/${round}`], { cwd: repo, env: quiet, encoding: 'utf8' })
const builtBoard = (dir, round) => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(repo, '.storyboard', dir, `${round}.html`), 'utf8'))[1])

// No colour written in beats.css: only the studio's tokens.
const beatsCss = readFileSync(join(skills, 'design-loop/scripts/beats.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
assert.deepEqual(beatsCss.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|lab)\(/gi) ?? [], [], 'beats.css writes colours only as tokens')

// ---- The brief: its price, brand colours and Say as list; the voice reads the list's way, the script
// and the screen keep the words as written.
const brief = readBrief(videoDir)
assert.equal(brief.price, '$3.99/mo')
assert.deepEqual(brief.brand, [{ name: 'emerald', hex: '#2f9e44' }, { name: 'sunflower', hex: '#fcc419' }])
const endShot = JSON.parse(readFileSync(join(videoDir, 'round-2/A-water.board.json'), 'utf8')).shots.find(shot => shot.id === 'end')
assert.equal(spokenLine(endShot, brief), 'Get Leafy at leafy dot app for three ninety-nine a month.')
assert.ok(takeText(brief.voice.direction, [spokenLine(endShot, brief)]).endsWith('\nGet Leafy at leafy dot app for three ninety-nine a month.'))
ok('the brief: Price, Brand colours and a Say as list, which changes how the voice reads a line and nothing else')

// ---- The safe zones: 9:16 at 1080 x 1920, scaled for other 9:16 sizes; 4:5 and 1:1 only side margins.
const reel = safeZones([1080, 1920])
assert.deepEqual(reel.zones.map(zone => [zone.id, zone.x, zone.y, zone.w, zone.h]), [['top', 0, 0, 1080, 270], ['bottom', 0, 1540, 1080, 380], ['buttons', 900, 780, 180, 780], ['left', 0, 0, 50, 1920], ['right', 1030, 0, 50, 1920]])
assert.equal(reel.centre, 540)
assert.deepEqual(safeZones([720, 1280]).zones.map(zone => [zone.id, zone.y, zone.h]), [['top', 0, 180], ['bottom', 1027, 253], ['buttons', 520, 520], ['left', 0, 1280], ['right', 0, 1280]])
for (const size of [[1080, 1350], [1080, 1080]]) {
  const shown = safeZonesShown(size)
  assert.deepEqual([shown.reel, shown.zones.map(zone => zone.id), shown.centre], [false, ['left', 'right'], null], size.join('x'))
}
ok('safe zones: top 270, bottom 380, buttons from x 900 at y 780 to 1560, 50 px sides and the centre line at 1080 x 1920; scaled at 720 x 1280; side margins only at 4:5 and 1:1')

// ---- Each check catches its case, and only it.
const base = { brief: { ...brief, length: 6 }, size: [1080, 1920], total: 6 }
const shot = (n, more = {}) => ({ label: `A--s${n}`, n, duration: 2, voSeconds: 1, over: 0, texts: [], ...more })
const ids = ({ checks }) => checks.map(check => `${check.n}:${check.id}`)
const box = (x, y, w, h) => ({ x, y, w, h })
const cases = {
  'safe-zone': [shot(1, { part: 'hook', texts: [{ id: 'caption', box: box(340, 1600, 400, 110) }] }), shot(2, { part: 'product' }), shot(3, { part: 'end', super: '$3.99/mo' })],
  'off-centre': [shot(1, { part: 'hook' }), shot(2, { part: 'product', super: 'Water on time', texts: [{ id: 'super', box: box(80, 800, 640, 120) }] }), shot(3, { part: 'end', super: '$3.99/mo' })],
  'caption-long': [shot(1, { part: 'hook', caption: 'Which plant needs water when' }), shot(2, { part: 'product' }), shot(3, { part: 'end', super: '$3.99/mo' })],
  'caption-repeats': [shot(1, { part: 'hook' }), shot(2, { part: 'product', super: 'Never miss a watering', caption: 'Never miss' }), shot(3, { part: 'end', super: '$3.99/mo' })],
  'price-twice': [shot(1, { part: 'hook' }), shot(2, { part: 'product', super: 'Only $3.99/mo' }), shot(3, { part: 'end', super: '$3.99/mo' })],
  'price-missing': [shot(1, { part: 'hook' }), shot(2, { part: 'product' }), shot(3, { part: 'end', super: 'Get Leafy' })],
  'brand-hook': [shot(1, { part: 'hook', start: 'An emerald green wall' }), shot(2, { part: 'product' }), shot(3, { part: 'end', super: '$3.99/mo' })],
  'voice-long': [shot(1, { part: 'hook' }), shot(2, { part: 'product', voSeconds: 2.6, over: 0.6 }), shot(3, { part: 'end', super: '$3.99/mo' })],
}
const expected = { 'safe-zone': '1:safe-zone', 'off-centre': '2:off-centre', 'caption-long': '1:caption-long', 'caption-repeats': '2:caption-repeats', 'price-twice': '3:price-twice', 'price-missing': '3:price-missing', 'brand-hook': '1:brand-hook', 'voice-long': '2:voice-long' }
for (const [id, shots] of Object.entries(cases)) assert.deepEqual(ids(checkBoard({ ...base, shots })), [expected[id]], id)
assert.deepEqual(ids(checkBoard({ ...base, total: 9, shots: cases['price-missing'].slice(0, 2).concat(shot(3, { part: 'end', super: '$3.99/mo' })) })), ['3:length'])
const colours = checkBoard({ ...base, shots: [shot(1, { part: 'hook', colours: { '#2f9e44': 0.21, '#fcc419': 0.01 } }), shot(2), shot(3, { part: 'end', super: '$3.99/mo' })] })
assert.equal(colours.checks[0].text, 'The hook\'s picture is about 21% emerald. Keep the brand colours for after the hook.')
const kept = checkBoard({ ...base, shots: [shot(1, { part: 'hook', caption: 'Which plant needs water when', allow: { 'caption-long': 'The client asked for this line' } }), shot(2), shot(3, { part: 'end', super: '$3.99/mo' })] })
assert.deepEqual([kept.checks[0].kept, kept.problems], ['The client asked for this line', []])
assert.deepEqual(checkBoard({ ...base, shots: [shot(1, { allow: { 'no-such': 'x' } })] }).problems.length, 1)
// subtitles.test.mjs checks the subtitles' own, and brand.test.mjs those a rule of the user's asks for.
assert.deepEqual(Object.keys(CHECKS).sort(), [...Object.keys(expected), 'length', 'subtitles-headline', 'headline-line', 'no-headline', 'never-words'].sort())
ok(`each check catches its case: ${Object.values(CHECKS).join(', ')}; "allow" keeps one with its reason`)

// ---- The rounds: round 1 the script, round 2 a frame per shot, round 3 round 2 with a take of the
// voice-over and tries at pictures and clips, failed ones too.
build('beats', 'round-1')
const built2 = build('beats', 'round-2')
assert.match(built2, /check: shot 1: The caption reaches into the bottom bar\./)
assert.match(built2, /check: shot 3: The headline sits 140 px left of the centre line at x 540\./)
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-3'), { recursive: true, filter: source => !source.endsWith('changes.json') })
const LINES = [['hook', 0, 1.6], ['logo', 2.0, 0.9], ['remind', 3.2, 3.0], ['water', 6.6, 1.4], ['end', 8.4, 3.4]]
const board2 = builtBoard('beats', 'round-2')
for (const dir of ['voice-takes', 'voice', 'generated', 'clips']) mkdirSync(join(videoDir, dir))
const silence = (file, seconds) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', String(seconds), '-b:a', '64k', file])
silence(join(videoDir, 'voice-takes/take-1.mp3'), 11.8)
const takeLines = LINES.map(([id, from, seconds]) => {
  const said = board2.shots[`A-water--${id}`].spoken
  silence(join(videoDir, `voice/${id}-take1.mp3`), seconds)
  const words = said.split(' ')
  return { shot: id, label: `A-water--${id}`, said, file: `${id}-take1.mp3`, from, to: from + seconds, seconds, heard: said, words: words.map((word, index) => ({ word, start: Math.round((0.08 + index * (seconds - 0.2) / words.length) * 100) / 100, end: Math.round((0.08 + (index + 1) * (seconds - 0.2) / words.length) * 100) / 100 })) }
})
const record = (dir, file, fields) => writeFileSync(join(videoDir, dir, file), JSON.stringify(fields, null, 2))
record('voice-takes', 'take-1.json', { file: 'take-1.mp3', take: 1, round: 'round-3', variant: 'A-water', voice: 'Leda', model: 'google/gemini-2.5-pro-tts', text: 'The lines', estimate: 0.021, seconds: 11.8, cut: 'words', note: null, checked: true, words: { by: 'bytedance/seed-asr-2.0', estimate: 0.0004 }, warnings: [], lines: takeLines, created: '2026-12-07T09:00:00.000Z', took: 9.5 })
// A take read but not cut costs what the voice cost; a picture or clip that failed costs nothing.
record('voice-takes', 'take-failed-2026-12-07T09-05-00-000Z.json', { file: 'take-failed-2026-12-07T09-05-00-000Z.mp3', round: 'round-3', variant: 'A-water', voice: 'Leda', model: 'google/gemini-2.5-pro-tts', text: 'The lines', estimate: 0.02, cost: 0.02, error: 'The take could not be cut: no word times came back, and it has 2 pauses for 4 breaks. Make another take.', created: '2026-12-07T09:05:00.000Z', took: 31 })
writeFileSync(join(videoDir, 'generated/round-3-A-water--hook-1.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'))
record('generated', 'round-3-A-water--hook-1.json', { file: 'round-3-A-water--hook-1.png', round: 'round-3', label: 'A-water--hook', model: 'google/nano-banana-2.1/edit', name: 'Nano Banana 2.1', prompt: 'Medium shot of Mia by a dry fern', size: [1080, 1920], cost: 0.039, created: '2026-12-07T09:10:00.000Z', seconds: 14.2 })
record('generated', 'round-3-A-water--hook-failed-2026-12-07T09-11-00-000Z-2.json', { file: 'round-3-A-water--hook-failed-2026-12-07T09-11-00-000Z-2.png', cost: 0, round: 'round-3', label: 'A-water--hook', model: 'google/nano-banana-2.1/edit', name: 'Nano Banana 2.1', prompt: 'Medium shot of Mia by a dry fern', size: [1080, 1920], estimate: 0.039, error: 'Nano Banana 2.1 failed: The image did not pass review', created: '2026-12-07T09:11:00.000Z', seconds: 6.1 })
record('clips', 'hook-draft-failed-2026-12-07T09-20-00-000Z.json', { file: 'hook-draft-failed-2026-12-07T09-20-00-000Z.mp4', cost: 0, shot: 'hook', label: 'A-water--hook', round: 'round-3', pass: 'draft', model: 'kwaivgi/kling-v3.0-std/image-to-video', name: 'Kling 3.0', prompt: 'The camera pushes in slowly', seconds: 3, estimate: 0.3213, error: 'Kling 3.0 failed: timeout', created: '2026-12-07T09:20:00.000Z', took: 900 })
assert.equal(spentOn(videoDir), 0.08, 'every try counts, failed ones at what they cost')
build('beats', 'round-3')
const board3 = builtBoard('beats', 'round-3')
assert.deepEqual(board3.boards[0].attempts.map(item => [item.name, item.error !== null, item.cost]), [['Failed take', true, 0.02], ['Take 1', false, 0.021]])
assert.deepEqual(board3.shots['A-water--hook'].attempts.picture.map(item => [item.name, item.model, item.error]), [['Failed picture', 'Nano Banana 2.1', 'Nano Banana 2.1 failed: The image did not pass review'], ['Picture 1', 'Nano Banana 2.1', null]])
assert.deepEqual(board3.shots['A-water--hook'].attempts.clip.map(item => [item.name, item.seconds, item.took, item.src]), [['Failed clip', 3, 900, null]])
assert.deepEqual(board3.shots['A-water--hook'].voice.words.slice(0, 2), takeLines[0].words.slice(0, 2), 'each line\'s word times reach the studio')
assert.equal(board3.spent, 0.08)
// A 4:5 copy, its frames and brief at 1080 x 1350.
const fourDir = join(repo, '.storyboard/four')
cpSync(join(here, 'beats/round-2'), join(fourDir, 'round-2'), { recursive: true })
writeFileSync(join(fourDir, 'brief.md'), readFileSync(join(here, 'beats/brief.md'), 'utf8').replace('Output: 1080x1920', 'Output: 1080x1350'))
// Each 3D frame and set at 1080 x 1350, its bands kept inside: the hook's caption moves up from y 1600.
for (const file of readdirSync(join(fourDir, 'round-2')).filter(name => name.endsWith('.json') && !/\.board\.json$|^changes\.json$|^cast\.json$/.test(name))) {
  const scene = JSON.parse(readFileSync(join(fourDir, 'round-2', file), 'utf8'))
  if (scene.size) scene.size = [1080, 1350]
  for (const band of scene.flat ?? []) band.box[1] = band.box[1] === 1600 ? 1100 : Math.min(band.box[1], 1350 - band.box[3])
  writeFileSync(join(fourDir, 'round-2', file), JSON.stringify(scene))
}
build('four', 'round-2')
ok('the rounds build: round 2\'s checks in the build\'s warnings; round 3 with every take kept, a failed take, picture and clip among them, and what each cost in what was spent')

// ---- The studio.
const browser = await launchChromium()

// The brand colours in a picture, as they look: a near-black teal brand colour, such as a night
// #0f2028, is never a charcoal machine, nor any grey or black, and is a teal one.
const swatch = hex => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${hex}"/></svg>`)}`
const night = [{ name: 'night', hex: '#0f2028' }]
for (const charcoal of ['#1c1f22', '#222222', '#26292c', '#111418', '#000000']) assert.deepEqual(await colourShares(browser, swatch(charcoal), night), { '#0f2028': 0 }, `${charcoal} is no night teal`)
for (const teal of ['#0f2028', '#0d1a20', '#13303b']) assert.deepEqual(await colourShares(browser, swatch(teal), night), { '#0f2028': 1 }, `${teal} is night teal`)
assert.equal(nearBrand(labOf([28, 31, 34]), labOf([15, 32, 40])), false, 'near in Lab, but grey')
// A brighter brand colour still counts in its own shade, and a neutral one counts only greys.
assert.deepEqual(await colourShares(browser, swatch('#37a24b'), [{ hex: '#2f9e44' }]), { '#2f9e44': 1 })
assert.deepEqual(await colourShares(browser, swatch('#2a2a2a'), [{ hex: '#222222' }]), { '#222222': 1 })
assert.deepEqual(await colourShares(browser, swatch('#0f2028'), [{ hex: '#222222' }]), { '#222222': 0 })
ok('the brand colours in a picture as they look, in Lab: a near-black teal brand colour never counts charcoal, grey or black, and counts teal')
const errors = []
async function open(dir, round, { hash = '', width = 1440, height = 900, theme = 'light' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, hasTouch: width < 700 })
  await context.addInitScript((wanted) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })
    try { localStorage.setItem('prontend-studio:theme', wanted) }
    catch {}
  }, theme)
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
  await page.goto(`${pathToFileURL(join(repo, '.storyboard', dir, `${round}.html`)).href}${hash ? `#${hash}` : ''}`)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const shoot = (page, name, locator) => shotsDir && (locator ?? page).screenshot({ path: join(shotsDir, name) })
const text = locator => locator.evaluate(node => node.innerText.replace(/\s+/g, ' ').trim())
const sideways = page => page.evaluate(() => document.scrollingElement.scrollWidth - innerWidth)

// Selects words in a cell, as a drag or a long press does.
const selectWords = (locator, words) => locator.evaluate((node, wanted) => {
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    const at = text.data.indexOf(wanted)
    if (at < 0) continue
    const range = document.createRange()
    range.setStart(text, at)
    range.setEnd(text, at + wanted.length)
    getSelection().removeAllRanges()
    getSelection().addRange(range)
    return
  }
  throw new Error(`no "${wanted}" in the cell`)
}, words)
const under = (top, bottom) => Math.abs(bottom.y - (top.y + top.height)) < 4 && bottom.x < top.x + top.width && bottom.x + bottom.width > top.x

// The beat table: a row a shot, its columns, a row opening its shot, a note on a cell.
const script = await open('beats', 'round-1')
assert.equal(await script.evaluate(() => boardView), 'script', 'a script round opens on the script')
assert.deepEqual(await script.locator('.beats-table thead th').allTextContents(), ['Time', 'Beat', 'Picture', 'Voice-over', 'Headline', 'Caption', 'Sound'])
assert.equal(await script.locator('.beats-shot').count(), 5)
const row = id => script.locator(`.beats-shot[data-shot="A-water--${id}"] .beats-row`)
const cell = (id, kind) => row(id).locator(`td[data-kind="${kind}"]`)
const body = (id, kind) => cell(id, kind).locator('.beats-body')
assert.equal(await text(body('hook', 'time')), '0:00–0:03 3 s')
assert.equal(await text(cell('hook', 'part').locator('.beats-part')), '1 · Hook')
assert.equal(await text(cell('logo', 'part').locator('.beats-part')), '2 · Logo beat')
assert.equal(await text(cell('end', 'part').locator('.beats-part')), '5 · End card')
assert.equal(await text(cell('remind', 'headline').locator('.beats-headline')), 'Never miss a watering')
assert.equal(await text(cell('remind', 'headline').locator('.beats-accent')), 'Never miss', 'the accent words marked')
assert.equal(await cell('remind', 'headline').locator('.beats-option').allTextContents().then(list => list.join(' | ')), 'Water on time | Every plant, on time')
assert.equal(await text(body('hook', 'caption')), 'On Again?')
assert.equal(await text(body('logo', 'caption')), 'Off')
assert.equal(await text(body('logo', 'sound')), 'Pop')
// Say as: the voice text says how it is read, the script keeps its words, and the screen too.
assert.equal(await text(cell('end', 'vo').locator('.prompt-text')), 'Get Leafy at leafy.app for $3.99 a month.')
assert.equal(await text(cell('end', 'vo').locator('.beats-said')), 'Said as: Get Leafy at leafy dot app for three ninety-nine a month.')
assert.equal(await text(cell('end', 'caption').locator('.beats-caption')), 'leafy.app')
assert.equal(await cell('hook', 'vo').locator('.beats-said').count(), 0, 'a line read as written has no Said as')
const accent = await script.evaluate(() => getComputedStyle(document.querySelector('.beats-accent')).textDecorationColor)
assert.equal(accent, 'rgb(47, 158, 68)', 'the accent underline in the first brand colour')
// The voice-over waits for the script's approval: no Make for it yet, and the timing says it is a guess.
assert.deepEqual([await script.locator('#voice-make, #music-make, .board-main:visible').count(), await text(script.locator('.board-timing'))], [0, 'Estimated timing'])
await shoot(script, 'beat-table-light.png')
// A click on a row opens its shot in the panel, on Story; Enter on a focused row does too.
assert.equal(await script.evaluate(() => imagePanelShown()), false, 'the table takes the panel\'s room')
await cell('water', 'part').click()
assert.deepEqual(await script.evaluate(() => [currentLabel(), imagePanelShown(), boardTab]), ['A-water--water', true, 'story'])
await row('logo').focus()
await script.keyboard.press('Enter')
assert.equal(await script.evaluate(() => currentLabel()), 'A-water--logo')
// A note on a cell: no Note stands in the table; the mouse over a cell shows its note button, which
// opens the note right under the cell with the caret in it, so what is typed goes in the note and
// never to the studio's keys.
assert.doesNotMatch(await text(script.locator('.beats-table')), /\bNote\b/, 'no Note links stand in the table')
const before = await script.evaluate(() => notes.pins.length)
const caption = cell('remind', 'caption')
const opacity = locator => locator.evaluate(node => getComputedStyle(node).opacity)
assert.equal(await opacity(caption.locator('.beats-add')), '0', 'the note button hides until the mouse is over its cell')
await caption.hover()
assert.equal(await opacity(caption.locator('.beats-add')), '1')
await caption.locator('.beats-add').click()
const form = script.locator('form.prompt-note')
assert.ok(under(await caption.boundingBox(), await form.boundingBox()), 'the note opens under its cell')
assert.equal(await script.evaluate(() => Boolean(document.activeElement?.closest('form.prompt-note'))), true, 'the caret is in the note')
await script.keyboard.type('Drop the caption: the headline says it.')
await script.keyboard.press('Enter')
assert.deepEqual(await script.evaluate(() => [boardView, notes.pins.length, notes.pins.at(-1).prompt, notes.pins.at(-1).text]), ['script', before + 1, 'caption', 'Drop the caption: the headline says it.'])
// The saved note is its number on the cell and a row in Notes naming the shot and the column; each
// shows the other.
const captionNumber = await script.evaluate(() => String(pinNumber(notes.pins.at(-1))))
assert.deepEqual(await caption.locator('.prompt-mark').allInnerTexts(), [captionNumber])
const captionRow = script.locator('#notes-list .prompt-note-row', { hasText: 'Drop the caption' })
assert.equal(await captionRow.locator('.note-place').innerText(), '3 · Reminder · Caption')
await caption.locator('.prompt-mark').click()
assert.deepEqual([await captionRow.getAttribute('aria-current'), await script.evaluate(() => promptEditor?.pin?.text)], ['true', 'Drop the caption: the headline says it.'], 'the mark opens its note and marks its row in Notes')
await script.keyboard.press('Escape')
assert.equal(await captionRow.getAttribute('aria-current'), null)
await captionRow.click()
await script.waitForFunction(() => document.querySelector('.beats-shot[data-shot="A-water--remind"] .beats-row td[data-kind="caption"]')?.dataset.flash === 'true')
assert.ok(under(await caption.boundingBox(), await form.boundingBox()), 'the row in Notes opens the note under its cell')
await script.keyboard.press('Escape')
// Words selected in a cell: Add note beside them, and the note quotes them, on the narrator's line and
// on any other cell.
const shotBefore = await script.evaluate(() => currentLabel())
const voiceText = cell('water', 'vo').locator('.prompt-text')
await selectWords(voiceText, 'marks it done')
const addNote = script.locator('.prompt-quote')
await addNote.waitFor({ state: 'visible' })
assert.equal(await addNote.innerText(), 'Add note')
await addNote.click()
assert.equal(await script.locator('form.prompt-note .prompt-note-quote').textContent(), 'marks it done')
assert.ok(under(await cell('water', 'vo').boundingBox(), await form.boundingBox()), 'the quoted note opens under its cell too')
await script.keyboard.type('Say it slower.')
await script.keyboard.press('Enter')
assert.equal(await voiceText.locator('mark').textContent(), 'marks it done', 'the words noted are marked in the line')
assert.equal(await script.locator('#notes-list .prompt-note-row', { hasText: 'Say it slower.' }).locator('.note-place').innerText(), '4 · Watering · Voice-over')
await selectWords(cell('remind', 'headline').locator('.beats-headline'), 'a watering')
await addNote.click()
await script.keyboard.type('Say plants, not watering.')
await script.keyboard.press('Enter')
assert.deepEqual(await script.evaluate(() => notes.pins.slice(-2).map(pin => [pin.label, pin.prompt, pin.quote])), [['A-water--water', 'vo', 'marks it done'], ['A-water--remind', 'headline', 'a watering']])
assert.equal(await script.evaluate(() => currentLabel()), shotBefore, 'selecting words opens no shot')
await cell('remind', 'headline').locator('.beats-option', { hasText: 'Water on time' }).click()
await script.keyboard.press('Enter')
const message = await script.evaluate(() => [...promptNoteLines({ pins: notes.pins }), ...scriptNoteLines({ pins: notes.pins })].join('\n'))
assert.match(message, /## Notes on the script/)
assert.match(message, /Shot 3 \(Reminder\) · caption: Drop the caption: the headline says it\.\n {2}Field: "caption" of shot remind in \.storyboard\/beats\/round-1\/A-water\.board\.json\./)
assert.match(message, /Shot 3 \(Reminder\) · headline, on “a watering”: Say plants, not watering\.\n {2}Field: "super" of shot remind/)
assert.match(message, /Shot 4 \(Watering\) · narrator line, on “marks it done”: Say it slower\.\n {2}Field: "vo" of shot water in \.storyboard\/beats\/round-1\/A-water\.board\.json\./)
assert.match(message, /Shot 3 \(Reminder\) · headline: Use “Water on time” as the headline\.\n {2}Field: "super" of shot remind/)
assert.match(message, /A new headline comes with its three options\.$/)
ok('the beat table: Time, Beat, Picture, Voice-over, Headline, Caption and Sound, a row a shot; accent words in the brand colour and the other headline options; Said as from Say as, the screen keeping leafy.app; the voice off with "approve the script first"; a row opens its shot; no Note stands in it: the mouse over a cell shows its note button, the note opens under the cell with the caret in it, its number on the cell and "3 · Reminder · Caption" in Notes, each showing the other; Add note on words selected in a line quotes them; each reaches the agent with the shot, the field and the words')

// Both themes: the table takes the studio's tokens.
const dark = await open('beats', 'round-1', { theme: 'dark' })
const tokens = page => page.evaluate(() => ({ table: getComputedStyle(document.querySelector('.beats-scroll')).backgroundColor, chrome: getComputedStyle(document.querySelector('.beats-scroll')).getPropertyValue('--chrome').trim(), textColour: getComputedStyle(document.querySelector('.beats-part')).color, theme: document.documentElement.dataset.theme }))
const light = await tokens(script)
const darkTokens = await tokens(dark)
assert.equal(darkTokens.theme, 'dark')
assert.notEqual(light.table, darkTokens.table, 'the table follows the theme')
assert.notEqual(light.textColour, darkTokens.textColour)
await shoot(dark, 'beat-table-dark.png')
await dark.context().close()
ok(`both themes: the table's ground ${light.table} in light, ${darkTokens.table} in dark`)

// On a phone: a card a shot, no sideways scroll, every target 44 px.
const phone = await open('beats', 'round-1', { width: 390, height: 844 })
assert.equal(await phone.evaluate(() => getComputedStyle(document.querySelector('.beats-shot')).display), 'grid')
assert.equal(await phone.evaluate(() => getComputedStyle(document.querySelector('.beats-table thead')).display), 'none')
assert.ok(await sideways(phone) <= 0, 'no sideways scroll')
const label = await phone.evaluate(() => getComputedStyle(document.querySelector('.beats-row td[data-kind="vo"]'), '::before').content)
assert.equal(label, '"Voice-over"', 'each field named on the card')
// A tap on a line edits it, and Leave a note instead opens its note right under the cell, the caret in it;
// its number then sits on the cell.
const phoneVoice = phone.locator('.beats-shot[data-shot="A-water--remind"] .beats-row td[data-kind="vo"]')
await phoneVoice.locator('.prompt-text').tap()
await phoneVoice.getByRole('button', { name: 'Leave a note instead' }).tap()
assert.equal(await phone.evaluate(() => [promptEditor?.label, promptEditor?.kind, document.activeElement?.closest('form.prompt-note') ? 'caret in the note' : document.activeElement?.tagName].join()), 'A-water--remind,vo,caret in the note')
assert.ok(under(await phoneVoice.boundingBox(), await phone.locator('form.prompt-note').boundingBox()), 'the note opens under the tapped cell')
await phone.keyboard.type('Shorter.')
await phone.keyboard.press('Enter')
const endCaption = phone.locator('.beats-shot[data-shot="A-water--end"] .beats-row td[data-kind="caption"] .beats-caption')
// The kept note draws the table again, which would take the cell away under a slower scroll.
await phone.locator('form.prompt-note').waitFor({ state: 'detached' })
await phone.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
await endCaption.evaluate(cell => cell.scrollIntoView({ block: 'center' }))
await selectWords(endCaption, 'leafy')
await phone.locator('.prompt-quote').waitFor({ state: 'visible' })
await phone.locator('.prompt-quote').tap()
assert.equal(await phone.locator('form.prompt-note .prompt-note-quote').textContent(), 'leafy')
await phone.keyboard.press('Escape')
assert.ok(await sideways(phone) <= 0, 'no sideways scroll')
for (const button of await phone.locator('.prompt-mark, .beats-option').all()) {
  const size = await button.boundingBox()
  if (size) assert.ok(size.width >= 44 && size.height >= 44, `a target of ${size.width} x ${size.height}`)
}
await phoneVoice.scrollIntoViewIfNeeded()
await shoot(phone, 'beat-cards-phone.png')
await phone.context().close()
ok('on a phone: each shot a card with its fields named, no sideways scroll; a tap on a cell opens its note under it, Add note quotes words selected, every target 44 px or more')

// ---- Round 2: the checks in the step bar's sentence and their list; the safe zones on the frame.
const frames = await open('beats', 'round-2', { hash: 'b=board' })
const count = frames.locator('#step-checks')
assert.equal(await text(count), '4 things to check')
await count.click()
const list = frames.locator('#checks-panel')
assert.equal(await list.isVisible(), true)
// The reminder's caption sits where the subtitles go.
assert.deepEqual(await list.locator('.checks-name').allTextContents(), ['Text in a safe zone', 'Headline off-centre', 'Voice line longer than its shot', 'Subtitles on a headline or caption'])
assert.deepEqual(await list.locator('.checks-where').allTextContents(), ['Shot 1 · Dry fern', 'Shot 3 · Reminder', 'Shot 3 · Reminder', 'Shot 3 · Reminder'])
await shoot(frames, 'checks-list.png')
// A check on a text opens its shot with the safe zones on and the text outlined in the zone it is in.
await list.locator('.checks-open').first().click()
assert.equal(await list.isHidden(), true)
assert.deepEqual(await frames.evaluate(() => [currentLabel(), safeShown]), ['A-water--hook', true])
const zones = frames.locator('.safe-layer .safe-zone')
assert.deepEqual(await zones.evaluateAll(list => list.map(zone => zone.dataset.zone)), ['top', 'bottom', 'buttons', 'left', 'right'])
assert.equal(await frames.locator('.safe-zone[data-zone="bottom"]').getAttribute('data-hit'), 'true')
assert.equal(await frames.locator('.safe-text').count(), 1)
assert.equal(await frames.locator('.safe-centre').count(), 1)
// The buttons' zone sits at 900 of 1080 across, 780 to 1560 of 1920 down.
const [frame, buttons] = await Promise.all([frames.locator('.safe-layer').boundingBox(), frames.locator('.safe-zone[data-zone="buttons"]').boundingBox()])
assert.ok(Math.abs((buttons.x - frame.x) / frame.width - 900 / 1080) < 0.01 && Math.abs((buttons.y - frame.y) / frame.height - 780 / 1920) < 0.01, JSON.stringify({ frame, buttons }))
// Labels only on hover.
const labelShown = () => frames.locator('.safe-zone[data-zone="top"] .safe-label').evaluate(node => getComputedStyle(node).opacity)
assert.equal(await labelShown(), '0')
await frames.locator('.safe-zone[data-zone="top"]').hover()
await frames.waitForFunction(() => getComputedStyle(document.querySelector('.safe-zone[data-zone="top"] .safe-label')).opacity === '1')
await frames.mouse.move(0, 0)
await shoot(frames, 'safe-zones-9x16.png')
// The O key and the button turn them off and on.
await frames.keyboard.press('o')
assert.equal(await frames.locator('.safe-layer').isHidden(), true)
await frames.locator('#board-safe').click()
assert.equal(await frames.locator('.safe-layer').isVisible(), true)
assert.deepEqual([await text(frames.locator('#board-safe')), await frames.locator('#board-safe').getAttribute('aria-pressed'), await frames.locator('#board-safe').getAttribute('title')], ['Safe zones', 'true', 'Hide the safe zones, key O: where TikTok\'s and Reels\' buttons and text cover the frame, and its centre line'])
// A check with no text box opens its shot and leaves the zones as they are.
await count.click()
await list.locator('.checks-open').nth(2).click()
assert.equal(await frames.evaluate(() => currentLabel()), 'A-water--remind')
ok('round 2: "4 things to check" in the step bar opens the list, each naming its shot; a click opens the shot, the safe zones on and the caption outlined in the bottom bar; zones at their places, labels on hover, O and the button toggle them')
await frames.context().close()

const four = await open('four', 'round-2', { hash: 'b=board' })
await four.keyboard.press('o')
assert.deepEqual(await four.locator('.safe-layer .safe-zone').evaluateAll(list => list.map(zone => zone.dataset.zone)), ['left', 'right'])
assert.equal(await four.locator('.safe-centre').count(), 0)
const [fourFrame, side] = await Promise.all([four.locator('.safe-layer').boundingBox(), four.locator('.safe-zone[data-zone="left"]').boundingBox()])
assert.ok(Math.abs(side.width / fourFrame.width - 50 / 1080) < 0.005 && Math.abs(fourFrame.width / fourFrame.height - 1080 / 1350) < 0.01, JSON.stringify({ fourFrame, side }))
await shoot(four, 'safe-zones-4x5.png')
await four.context().close()
ok('4:5: the side margins only, 50 of 1080 px, and no centre line')

// ---- Round 3: the phrases under the voice track, Fit shots to the voice, every take kept.
const timed = await open('beats', 'round-3', { hash: 'b=board' })
const PHRASES = ['Forgot', 'to water again?']
const lane = timed.locator('.board-voice-lane')
assert.equal(await lane.locator('.board-voice-part').count(), 5)
assert.deepEqual(await lane.locator('.board-voice-part').first().locator('.board-phrase').allTextContents(), PHRASES)
// Each phrase starts where its first word is said: "Forgot" in shot 1 at 0.08 s of its 3 s.
const [part, phrase] = await Promise.all([lane.locator('.board-voice-part').first().boundingBox(), lane.locator('.board-phrase').first().boundingBox()])
assert.ok(Math.abs((phrase.x - part.x) / part.width - 0.08 / 3) < 0.01, JSON.stringify({ part, phrase }))
await shoot(timed, 'timeline-words.png', timed.locator('.board-timeline'))
// The phrases never overlap, each cut short with an ellipsis when it does not fit, whole on hover and
// on focus, over its neighbours; a click puts the playhead on it. A phone has no row.
const phraseRow = page => page.evaluate(() => {
  const texts = [...document.querySelectorAll('.board-phrase-text')].filter(node => node.checkVisibility())
  const boxes = texts.map(node => node.getBoundingClientRect())
  const overlap = boxes.some((a, i) => boxes.some((b, j) => j > i && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5))
  return { shown: texts.length, overlap, cut: texts.filter(node => node.scrollWidth > node.clientWidth + 1).length, ellipsis: texts.every(node => getComputedStyle(node).textOverflow === 'ellipsis'), sideways: document.scrollingElement.scrollWidth > innerWidth }
})
const whole = locator => locator.evaluate((node) => {
  const text = node.querySelector('.board-phrase-text')
  const box = text.getBoundingClientRect()
  const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
  return text.scrollWidth <= text.clientWidth + 1 && node.contains(top)
})
for (const [width, height] of [[1440, 900], [1024, 768]]) {
  const page = width === 1440 ? timed : await open('beats', 'round-3', { hash: 'b=board', width, height })
  const row = await phraseRow(page)
  assert.deepEqual([row.shown > 0, row.overlap, row.ellipsis, row.sideways], [true, false, true, false], `${width}: ${JSON.stringify(row)}`)
  const firstCut = await page.evaluate(() => [...document.querySelectorAll('.board-phrase')].findIndex(node => { const text = node.querySelector('.board-phrase-text'); return text.scrollWidth > text.clientWidth + 1 }))
  assert.ok(firstCut >= 0 && row.cut > 0, `${width}: a phrase is cut short: ${JSON.stringify(row)}`)
  const cut = page.locator('.board-phrase').nth(firstCut)
  await cut.hover()
  assert.equal(await whole(cut), true, `${width}: whole on hover`)
  await page.mouse.move(0, 0)
  assert.equal(await whole(cut), false, `${width}: cut short again`)
  await cut.focus()
  assert.equal(await whole(cut), true, `${width}: whole on focus`)
  await shoot(page, `timeline-phrases-${width}.png`, page.locator('.board-timeline'))
  await cut.click()
  assert.equal(await page.evaluate(() => playhead), Number(await cut.getAttribute('data-at')), `${width}: a click puts the playhead on the phrase`)
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.at), await cut.getAttribute('data-at'), `${width}: and keeps it whole`)
  if (page !== timed) await page.context().close()
}
const phonePhrases = await open('beats', 'round-3', { hash: 'b=board', width: 390, height: 844 })
assert.deepEqual([await phonePhrases.locator('.board-voice-lane').isVisible(), (await phraseRow(phonePhrases)).sideways], [false, false], 'a phone has no row, so no words over each other')
await phonePhrases.context().close()
ok(`the phrases under the voice track: ${PHRASES.join(' | ')} in shot 1, never overlapping, cut short with an ellipsis, whole on hover and focus, at 1440 and 1024 px; none on a phone`)
// Fit shots to the voice: each shot from where its line starts to where the next starts.
await timed.keyboard.press('v')
const fits = await timed.locator('.beats-fit').allTextContents()
assert.deepEqual(fits, ['3 s → 2 s to fit the voice', '1.5 s → 1.2 s to fit the voice', '3 s → 1.8 s to fit the voice'])
await timed.locator('.beats-fit-all').click()
const fitNote = await timed.evaluate(() => notes.pins.find(pin => pin.fit).text)
assert.equal(fitNote, 'Fit shots to the voice: shot 1 (hook) 3 s → 2 s; shot 2 (logo) 1.5 s → 1.2 s; shot 4 (water) 3 s → 1.8 s. Set each duration so the take lines up with the shots.')
assert.equal(await text(timed.locator('.beats-fit-all')), 'Fit to the voice asked · take back')
await timed.locator('.beats-fit-all').click()
assert.equal(await timed.evaluate(() => notes.pins.some(pin => pin.fit)), false, 'pressed again, the note goes')
ok(`round 3: ${fits.join(', ')}; Fit shots to the voice asks for every new length in one note`)
// Every take kept: "N takes · $X" in the Make view, and in Sound & voice, opens their list, failed ones with their error.
await timed.keyboard.press('m')
const pictureTakes = timed.locator('.make-row[data-shot="A-water--hook"] .make-cell[data-kind="picture"] .takes-open')
assert.equal(await text(pictureTakes), '2 takes · $0.039')
assert.equal(await text(timed.locator('.make-row[data-shot="A-water--hook"] .make-cell[data-kind="clip"] .takes-open')), '1 take')
await pictureTakes.click()
const takes = timed.locator('#takes-panel')
assert.equal(await text(takes.locator('.checks-title')), 'Shot 1 · Picture · 2 takes · $0.039')
assert.deepEqual(await takes.locator('.takes-name').allTextContents(), ['Failed picture', 'Picture 1'])
assert.equal(await text(takes.locator('.takes-item').first().locator('.takes-error')), 'Nano Banana 2.1 failed: The image did not pass review')
assert.match(await text(takes.locator('.takes-item').first().locator('.takes-facts')), /^Nano Banana 2\.1 · took 6\.1 s · [A-Z]/, 'a failed picture shows no price')
assert.match(await text(takes.locator('.takes-item').nth(1).locator('.takes-facts')), /^Nano Banana 2\.1 · took 14\.2 s · \$0\.039 · /)
assert.equal(await takes.locator('.takes-item').nth(1).locator('img.takes-picture').count(), 1)
await takes.locator('.takes-prompt summary').first().click()
assert.equal(await text(takes.locator('.takes-prompt p').first()), 'Medium shot of Mia by a dry fern')
await shoot(timed, 'takes-list.png')
await timed.keyboard.press('Escape')
assert.equal(await takes.isHidden(), true)
assert.match(await text(timed.locator('.make-foot, .make-totals').first()), /Spent \$0\.080 so far/)
await timed.keyboard.press('j')
const voiceTakes = timed.locator('#sound-voice .takes-open')
assert.equal(await text(voiceTakes), '2 takes · $0.041')
await voiceTakes.click()
assert.deepEqual(await takes.locator('.takes-name').allTextContents(), ['Failed take', 'Take 1'])
assert.equal(await text(takes.locator('.takes-error')), 'The take could not be cut: no word times came back, and it has 2 pauses for 4 breaks. Make another take.')
assert.match(await text(takes.locator('.takes-item').first().locator('.takes-facts')), / · \$0\.020 · /, 'a take read but not cut shows what it cost')
assert.match(await text(takes.locator('.takes-item').nth(1).locator('.takes-facts')), /^Leda, google\/gemini-2\.5-pro-tts · 11\.8 s long · took 9\.5 s · about \$0\.021 · /)
assert.equal(await takes.locator('audio.takes-media').count(), 1)
ok('every take kept: "2 takes · $0.039" on a picture cell, "1 take" on a clip whose one try failed, "2 takes · $0.041" on the voice; the list names each with its model, length, time, price and the error of a failed one; what was spent counts them all')
await timed.context().close()

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('beats checks passed')
