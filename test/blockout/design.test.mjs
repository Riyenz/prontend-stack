// A Design, the blockout's third kind: each screen a page of HTML at the exact size, with the repo's own
// brand, final as the studio shows it. verify.mjs accepts Medium: HTML with .html pages, and fails a page
// of the wrong size, a font or image that does not load, and files that are not the Medium line's kind;
// round.mjs renders each page to its shot at the exact size, its font loaded. In the studio: the concepts'
// kind switch asks the agent to make them again as another kind; a Design's round has Concepts, Rounds
// and Final, Edit words, Background and Export, and no Generate, model, prompt or Text and logo; an edit
// writes the page, its shot and the round's changes.json through the studio server, or with no server
// becomes a note; Export writes every screen to final/ and downloads it; a phone at 390 px fits.
// The brand is made up. blockout.test.mjs runs it; it also runs on its own.
// Run: node test/blockout/design.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { startStudio } from '../studio.mjs'
import { here, pngSize, repo, run, shotsDir } from './helpers.mjs'

const ok = text => console.log(`ok  ${text}`)
const FONT = ['/System/Library/Fonts/Supplemental/Arial Black.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'].find(existsSync)
const folder = '.blockout/bake'
const dir = join(repo, folder)
const BRIEF = '# Morning bake carousel\n\nA text-only carousel for Fernhill Bakery, a made-up bakery.\n\nOutput: 1080x1350\nMedium: HTML\nColours: Flour #F6F1E7, Moss #2F4A3A, Crust #B5562C\n\n- concepts: A Warm, B Plain, C Bold\n- round-1: 2 variants of A Warm\n'

mkdirSync(join(repo, 'brand'), { recursive: true })
copyFileSync(FONT, join(repo, 'brand/display.ttf'))
writeFileSync(join(repo, 'brand/mark.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#2F4A3A"/></svg>\n')

// One screen of the carousel. Its paths run from .blockout/<image>/<round>/ to the repo's brand/.
function page({ width = 1080, height = 1350, bg = '#F6F1E7', headline = 'Fresh loaves at 7', line = 'Sourdough, rye and seeded, every morning.', font = '../../../brand/display.ttf', mark = '../../../brand/mark.svg', face = true } = {}) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
${face ? `@font-face { font-family: "Fernhill Display"; src: url("${font}"); }\n` : ''}:root { --bg: ${bg}; --ink: #2F4A3A; }
html, body { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; }
body { position: relative; box-sizing: border-box; padding: 96px; background: var(--bg); color: var(--ink); font-family: sans-serif; }
h1 { margin: 0; font: 400 112px/1.1 "Fernhill Display", serif; }
p { margin: 40px 0 0; max-width: 820px; font-size: 44px; line-height: 1.3; }
.mark { position: absolute; left: 96px; bottom: 96px; display: flex; align-items: center; gap: 20px; font-size: 36px; }
.mark img { width: 64px; height: 64px; }
</style>
</head>
<body>
<h1 data-region="headline">${headline}</h1>
<p data-region="line">${line}</p>
<div class="mark" data-region="logo"><img src="${mark}" alt="">Fernhill Bakery</div>
</body>
</html>
`
}
const write = (round, files) => {
  mkdirSync(join(dir, round), { recursive: true })
  for (const [name, html] of Object.entries(files)) writeFileSync(join(dir, round, name), html)
}
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, 'brief.md'), BRIEF)
write('concepts', {
  'A-warm.html': page(),
  'B-plain.html': page({ bg: '#FFFFFF', headline: 'Bread, baked at 7' }),
  'C-bold.html': page({ bg: '#2F4A3A', headline: 'Rise early' }),
})
write('round-1', {
  'A-warm--1-cover.html': page(),
  'A-warm--2-list.html': page({ headline: 'Three loaves', line: 'Sourdough. Rye. Seeded.' }),
  'A-warm--3-close.html': page({ headline: 'See you at 7', line: 'Fernhill Bakery, Main Street.' }),
  'B-big--1080x1350.html': page({ headline: 'Fresh at 7' }),
})

const browser = await launchChromium()
const errors = []

// The pixels two PNGs differ by, more than a few grey levels; and the colour of one pixel, as #RRGGBB.
async function compare(files, x = 0, y = 0) {
  const tab = await browser.newPage()
  const result = await tab.evaluate(async ({ sources, x, y }) => {
    const read = async (source) => {
      const image = new Image()
      image.src = source
      await image.decode()
      const draw = new OffscreenCanvas(image.width, image.height).getContext('2d')
      draw.drawImage(image, 0, 0)
      return draw.getImageData(0, 0, image.width, image.height).data
    }
    const [a, b] = await Promise.all(sources.map(read))
    let differ = 0
    if (b) for (let index = 0; index < a.length; index += 4) if (Math.abs(a[index] - b[index]) + Math.abs(a[index + 1] - b[index + 1]) + Math.abs(a[index + 2] - b[index + 2]) > 24) differ++
    const at = (y * Math.sqrt(a.length / 4 / (1080 * 1350)) * 1080 + x) * 4
    return { differ, pixel: '#' + [a[at], a[at + 1], a[at + 2]].map(part => part.toString(16).padStart(2, '0')).join('').toUpperCase() }
  }, { sources: files.map(file => `data:image/png;base64,${readFileSync(file).toString('base64')}`), x, y })
  await tab.close()
  return result
}
// The page as a browser shows it once its fonts load, or, with face false, in the fallback font.
async function reference(name, face) {
  const file = join(dir, 'scratch', `${name}.html`)
  mkdirSync(join(dir, 'scratch'), { recursive: true })
  writeFileSync(file, page({ face }))
  const tab = await (await browser.newContext({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 })).newPage()
  await tab.goto(pathToFileURL(file).href)
  await tab.evaluate(() => document.fonts.ready)
  const png = join(repo, `${name}.png`)
  await tab.screenshot({ path: png })
  await tab.context().close()
  return png
}

// ---- verify.mjs and round.mjs: Medium: HTML, .html pages, shots at the exact size with the brand's font.
{
  for (const round of ['concepts', 'round-1']) {
    const built = run('round.mjs', `${folder}/${round}`)
    assert.equal(built.code, 0, built.out)
    const verified = run('verify.mjs', `${folder}/${round}.html`)
    assert.equal(verified.code, 0, verified.out)
    assert.match(verified.out, /problems: 0 {2}warnings: 0/, verified.out)
  }
  const shots = readdirSync(join(dir, 'round-1-shots')).sort()
  assert.deepEqual(shots, ['A-warm--1-cover.png', 'A-warm--2-list.png', 'A-warm--3-close.png', 'B-big--1080x1350.png'])
  for (const shot of shots) assert.deepEqual(pngSize(join(dir, 'round-1-shots', shot)), [1080, 1350], shot)
  assert.ok(!existsSync(join(dir, 'generated')), 'a Design makes nothing in generated/')
  const shot = join(dir, 'concepts-shots/A-warm.png')
  const loaded = await compare([shot, await reference('loaded', true)])
  const fallback = await compare([shot, await reference('fallback', false)])
  assert.ok(loaded.differ < 50, `the shot is the page with its font loaded: ${loaded.differ} pixels differ`)
  assert.ok(fallback.differ > 2000, `the shot's headline is not the fallback font: only ${fallback.differ} pixels differ`)
  ok(`Medium: HTML with .html pages builds and passes; every shot is 1080 x 1350; the shot is the page with its font (${loaded.differ} pixels from a loaded render, ${fallback.differ} from the fallback font); nothing in generated/`)
}

// ---- verify.mjs fails a page of the wrong size, a missing font or image, and files of another kind.
{
  const fails = (name, brief, files) => {
    const image = join(repo, '.blockout', name)
    mkdirSync(join(image, 'round-1'), { recursive: true })
    writeFileSync(join(image, 'brief.md'), brief)
    for (const [file, html] of Object.entries(files)) writeFileSync(join(image, 'round-1', file), html)
    const built = run('round.mjs', `.blockout/${name}/round-1`)
    assert.equal(built.code, 0, built.out)
    const verified = run('verify.mjs', `.blockout/${name}/round-1.html`)
    assert.equal(verified.code, 1, `${name}: verify.mjs fails\n${verified.out}`)
    return verified.out
  }
  const HTML = 'Output: 1080x1350\nMedium: HTML\n'
  const size = fails('wrong-size', HTML, { 'A-warm.html': page({ width: 1000 }) })
  assert.match(size, /the page is 1000x1350, but brief\.md states Output 1080x1350/, size)
  const font = fails('no-font', HTML, { 'A-warm.html': page({ font: '../../../brand/gone.ttf' }) })
  assert.match(font, /missing file: .*gone\.ttf does not load/, font)
  const image = fails('no-image', HTML, { 'A-warm.html': page({ mark: '../../../brand/gone.svg' }) })
  assert.match(image, /missing file: .*gone\.svg does not load/, image)
  const kind = fails('html-in-svg', 'Output: 1080x1350\nMedium: SVG\n', { 'A-warm.html': page() })
  assert.ok(kind.includes('medium: brief.md says Medium: SVG, a Graphic, but round-1/ holds .html files. Build SVG variants, or change the Medium line to Medium: HTML for a Design'), kind)
  const other = fails('svg-in-html', HTML, { 'A-split.svg': readFileSync(join(here, 'round-1/B-split--1080x1350.svg'), 'utf8') })
  assert.ok(other.includes('medium: brief.md says Medium: HTML, a Design, but round-1/ holds SVG files. Build .html variants, or change the Medium line to Medium: SVG for a Graphic'), other)
  ok('verify.mjs fails a page of 1000 x 1350 for Output 1080x1350, a font or an image that does not load, and .html in a Graphic or SVG in a Design, each with its fix')
}

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESKTOP = { viewport: { width: 1440, height: 900 } }
async function open(path, { device = DESKTOP, live = false, hash = '' } = {}) {
  const context = await browser.newContext({ ...device, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true })
  if (live) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const tab = await context.newPage()
  tab.on('pageerror', error => errors.push(error.message))
  tab.on('console', message => message.type() === 'error' && !/ERR_CONNECTION_REFUSED|ERR_FAILED|ERR_EMPTY_RESPONSE/.test(message.text()) && errors.push(message.text()))
  await tab.goto(pathToFileURL(join(repo, path)).href + hash)
  await tab.waitForSelector('body[data-ready="true"]')
  return tab
}
const shot = async (tab, name) => shotsDir && tab.screenshot({ path: join(shotsDir, name) })
const steps = tab => tab.locator('#stepper .label').allTextContents()
const kinds = tab => tab.locator('#kind-switch button').evaluateAll(buttons => buttons.map(button => `${button.textContent}${button.getAttribute('aria-pressed') === 'true' ? '*' : ''}`))
const hint = tab => tab.locator('#kind-hint').textContent()
const headline = tab => tab.frameLocator('#screen').locator('[data-region="headline"]')
// The status bar counts only what still waits. An edit or an Export counts while it runs; once it is
// done the page reads status.js again at once, not at its next poll 1.5 s on, so the bar drops it.
const settled = tab => tab.waitForFunction(() => runningJobs(Date.now()).length === 0 && !document.getElementById('agent-line').textContent.includes('queued'), null, { timeout: 1000 })

// ---- The kind switch: on the concepts page, the kind the Medium line names; none on a round.
{
  const tab = await open(`${folder}/concepts.html`)
  assert.deepEqual(await kinds(tab), ['Photo', 'Graphic', 'Design*'])
  assert.equal(await hint(tab), 'Design: words and colours, made here, final as you see it')
  await tab.hover('#kind-switch [data-kind="photo"]')
  assert.equal(await hint(tab), 'Photo: people and places, drawn by an image model')
  await tab.mouse.move(0, 0)
  assert.deepEqual(await steps(tab), ['Concepts', 'Rounds', 'Final'])
  await shot(tab, 'design-concepts.png')
  const round = await open(`${folder}/round-1.html`)
  assert.equal(await round.locator('#kind-strip').isVisible(), false, 'a round has no kind switch')
  await tab.context().close()
  await round.context().close()
  ok('the concepts page shows Photo · Graphic · Design with the Medium line\'s kind on and its line; a round has no switch')
}

// ---- A Design's round: Concepts, Rounds and Final; Edit words, Background and Export; no Generate,
// model, prompt, Text and logo or Download.
{
  const tab = await open(`${folder}/round-1.html`)
  assert.deepEqual(await steps(tab), ['Concepts', 'Rounds', 'Final'])
  const seen = await tab.evaluate(() => Object.fromEntries(['generate', 'model-trigger', 'prompt-text', 'show-text', 'download', 'edit-button', 'swatches'].map(id => [id, Boolean(document.getElementById(id)?.checkVisibility())])))
  assert.deepEqual(seen, { 'generate': false, 'model-trigger': false, 'prompt-text': false, 'show-text': false, 'download': false, 'edit-button': true, 'swatches': true })
  assert.equal(await tab.locator('#step-primary').innerText().then(text => text.replace(/\s+/g, ' ').trim()), 'Export F')
  assert.deepEqual(await tab.locator('#swatches .swatch').evaluateAll(swatches => swatches.map(swatch => swatch.getAttribute('aria-label') ?? swatch.title)), ['Flour #F6F1E7', 'Moss #2F4A3A', 'Crust #B5562C', 'Another colour'])
  assert.equal(await tab.locator('#background-now').textContent(), 'Flour · #F6F1E7')
  await shot(tab, 'design-round.png')
  await tab.keyboard.press('?')
  const keys = await tab.locator('#help dt:visible').allInnerTexts()
  assert.ok(keys.includes('E') && !keys.includes('G') && !keys.includes('I') && !keys.includes('B'), `the ? card has E for Edit words and none of the image model's keys: ${keys.join(' ')}`)
  assert.match(await tab.locator('#help dd.design-key').innerText(), /^Edit words: click words on the image and type/)
  await tab.keyboard.press('Escape')
  // With no studio server, an edit is a note, and the page stays as it was.
  await tab.keyboard.press('e')
  await headline(tab).click()
  await tab.keyboard.press('ControlOrMeta+A')
  await tab.keyboard.type('Warm rolls at 6')
  await tab.keyboard.press('Enter')
  await tab.waitForFunction(() => document.getElementById('toast').textContent.startsWith('No studio on this Mac'))
  assert.equal(await headline(tab).textContent(), 'Fresh loaves at 7', 'the words go back')
  assert.deepEqual(await tab.evaluate(() => notes.pins.map(pin => pin.text)), ['Change the words to: "Warm rolls at 6"'])
  assert.ok(readFileSync(join(dir, 'round-1/A-warm--1-cover.html'), 'utf8').includes('Fresh loaves at 7'), 'the file is as it was')
  await tab.context().close()
  ok('a Design\'s round: Concepts · Rounds · Final, Export (F) as the primary, Edit words and the brief\'s colours; no Generate, model, prompt, Text and logo or Download; with no studio an edit is a note')
}

// ---- The studio server: the kind switch queues its ask; Edit words, Background and Export change files.
const studio = await startStudio()
{
  const kindsDir = join(repo, '.blockout/kinds')
  mkdirSync(join(kindsDir, 'concepts'), { recursive: true })
  writeFileSync(join(kindsDir, 'brief.md'), 'Output: 1080x1350\nMedium: SVG\n\nStyle: A flat poster for a made-up bakery.\n')
  cpSync(join(here, 'round-1/A-stack--1080x1350.svg'), join(kindsDir, 'concepts/A-stack.svg'))
  cpSync(join(here, 'round-1/B-split--1080x1350.svg'), join(kindsDir, 'concepts/B-split.svg'))
  assert.equal(run('round.mjs', '.blockout/kinds/concepts').code, 0)
  const helper = spawn(process.execPath, [join(here, '../../skills/design-loop/scripts/inbox.mjs'), '.blockout/kinds'], { cwd: repo, env: { ...process.env, PRONTEND_AGENT: 'bot:Mira' } })
  let message = ''
  helper.stdout.on('data', chunk => { message += chunk })
  const exited = new Promise(done => helper.on('exit', done))
  const tab = await open('.blockout/kinds/concepts.html', { live: true })
  await tab.waitForFunction(() => document.body.dataset.agent === 'waiting', null, { timeout: 8000 })
  assert.deepEqual(await kinds(tab), ['Photo', 'Graphic*', 'Design'])
  await tab.click('#kind-switch [data-kind="design"]')
  await exited
  await tab.waitForFunction(() => document.getElementById('agent-bar').dataset.state === 'has')
  assert.match(await tab.locator('#agent-text').textContent(), /^Mira has your note · /)
  assert.ok(message.includes('Make the concepts again as a Design: words and colours, made here, final as you see it.'), message)
  assert.ok(message.includes('change the Medium line to Medium: HTML'), message)
  assert.equal(await tab.locator('#kind-switch [data-kind="design"]').getAttribute('data-asked'), 'true')
  assert.equal(await hint(tab), 'Design: words and colours, made here, final as you see it · asked for, your agent makes them again')
  await shot(tab, 'design-kind-asked.png')
  await tab.context().close()
  ok('a click on Design on a Graphic\'s concepts sends "Make the concepts again as a Design" with no confirm; the status bar says Mira has it, and the switch marks Design as asked for')
}
{
  const tab = await open(`${folder}/round-1.html`, { live: true })
  const file = join(dir, 'round-1/A-warm--1-cover.html')
  const shotFile = join(dir, 'round-1-shots/A-warm--1-cover.png')
  const before = join(repo, 'cover-before.png')
  copyFileSync(shotFile, before)
  await tab.keyboard.press('e')
  assert.equal(await tab.locator('#edit-button').getAttribute('aria-pressed'), 'true')
  await headline(tab).click()
  await tab.keyboard.press('ControlOrMeta+A')
  await tab.keyboard.type('Warm rolls at 6')
  await shot(tab, 'design-edit-typing.png')
  await tab.keyboard.press('Enter')
  await tab.waitForFunction(() => document.getElementById('edit-hint').textContent.startsWith('Saved the words of headline'), null, { timeout: 20000 })
  assert.ok(readFileSync(file, 'utf8').includes('<h1 data-region="headline">Warm rolls at 6</h1>'), readFileSync(file, 'utf8'))
  assert.ok((await compare([shotFile, before])).differ > 2000, 'the shot shows the new words')
  const changes = JSON.parse(readFileSync(join(dir, 'round-1/changes.json'), 'utf8'))
  assert.deepEqual(changes.notes.map(note => [note.pin, note.variant, note.status, note.note]), [['edit', 'A-warm', 'applied', 'Words of headline: “Fresh loaves at 7” → “Warm rolls at 6”']])
  assert.equal(await headline(tab).textContent(), 'Warm rolls at 6')
  await settled(tab)
  await shot(tab, 'design-edit-saved.png')
  // Background: a brand colour from the swatches sets --bg in the page, and its shot.
  await tab.click('#swatches [aria-label="Crust #B5562C"]')
  await tab.waitForFunction(() => document.getElementById('background-hint').textContent.startsWith('Saved in the page'), null, { timeout: 20000 })
  await settled(tab)
  assert.match(readFileSync(file, 'utf8'), /:root \{ --bg: #B5562C;/)
  assert.equal((await compare([shotFile], 5, 5)).pixel, '#B5562C')
  assert.equal(await tab.locator('#background-now').textContent(), 'Crust · #B5562C')
  assert.equal(JSON.parse(readFileSync(join(dir, 'round-1/changes.json'), 'utf8')).notes.at(-1).note, 'Background: #F6F1E7 → #B5562C')
  // An edit design.mjs refuses leaves the round free: the next one saves.
  const refused = run('design.mjs', folder, '--round', 'round-1', '--label', 'A-warm--1-cover', '--words', 'logo', '--html=Bakery')
  assert.equal(refused.code, 1, refused.out)
  assert.ok(!existsSync(join(dir, '.round-1.lock')), 'no lock is left behind')
  ok('through the studio server: Edit words writes "Warm rolls at 6" into the page, its shot and changes.json; the Crust swatch sets --bg to #B5562C in the page and its shot')
  // Export: every screen of A Warm to final/ at 1080 x 1350, downloaded as one zip.
  const download = tab.waitForEvent('download', { timeout: 30000 })
  await tab.keyboard.press('f')
  const saved = await download
  assert.equal(saved.suggestedFilename(), 'bake_round-1_A-warm.zip')
  const finals = readdirSync(join(dir, 'final')).sort()
  assert.deepEqual(finals, ['A-warm--1-cover.png', 'A-warm--2-list.png', 'A-warm--3-close.png', 'A-warm.zip'])
  for (const png of finals.filter(name => name.endsWith('.png'))) assert.deepEqual(pngSize(join(dir, 'final', png)), [1080, 1350], png)
  assert.equal((await compare([join(dir, 'final/A-warm--1-cover.png')], 5, 5)).pixel, '#B5562C', 'the export is the page as edited')
  assert.ok(statSync(await saved.path()).size === statSync(join(dir, 'final/A-warm.zip')).size, 'the download is the zip')
  await tab.waitForFunction(() => document.body.dataset.step === 'exported')
  await settled(tab)
  // The queue lists each as done, and nothing waiting.
  await tab.click('#agent-line')
  assert.deepEqual(await tab.locator('#queue-done > li').evaluateAll(rows => rows.map(row => row.innerText.replace(/\s+/g, ' ').trim()).filter(text => /words|background|export/i.test(text)).length), 3, await tab.locator('#queue-done').innerText())
  assert.equal(await tab.locator('#queue-waiting > li').count(), 0, await tab.locator('#queue-waiting').innerText())
  await tab.keyboard.press('Escape')
  assert.equal(await tab.locator('#stepper li[aria-current] .label').textContent(), 'Final')
  await shot(tab, 'design-exported.png')
  // B Big, one screen: one PNG.
  await tab.keyboard.press('2')
  const single = tab.waitForEvent('download', { timeout: 30000 })
  await tab.keyboard.press('f')
  assert.equal((await single).suggestedFilename(), 'bake_round-1_B-big--1080x1350.png')
  assert.deepEqual(readdirSync(join(dir, 'final')).sort(), ['B-big--1080x1350.png'])
  await tab.context().close()
  ok('Export (F) renders A Warm\'s 3 screens to final/ at 1080 x 1350 with the edits, downloads them as one zip and moves the step to Final; B Big exports one PNG')
}
await studio.stop()

// ---- The phone at 390 px: the switch on one row, 44 px targets, nothing scrolls sideways.
{
  const tab = await open(`${folder}/concepts.html`, { device: PHONE })
  const row = await tab.locator('#kind-switch button').evaluateAll(buttons => buttons.map(button => {
    const box = button.getBoundingClientRect()
    return [Math.round(box.top), Math.round(box.height)]
  }))
  assert.equal(new Set(row.map(([top]) => top)).size, 1, `one row: ${JSON.stringify(row)}`)
  assert.ok(row.every(([, height]) => height >= 44), `44 px: ${JSON.stringify(row)}`)
  assert.ok(await tab.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth), 'concepts: no sideways scroll')
  await shot(tab, 'design-concepts-phone.png')
  const round = await open(`${folder}/round-1.html`, { device: PHONE })
  assert.ok(await round.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth), 'round: no sideways scroll')
  await shot(round, 'design-round-phone.png')
  await tab.context().close()
  await round.context().close()
  ok('a phone at 390 px: Photo · Graphic · Design on one row of 44 px buttons, and neither page scrolls sideways')
}

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
