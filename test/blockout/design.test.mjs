// A Design, the blockout's third kind: each screen a page of HTML at the exact size, with the repo's own
// brand, final as the studio shows it. verify.mjs accepts Medium: HTML with .html pages, and fails a page
// of the wrong size, a font or image that does not load, and files that are not the Medium line's kind;
// round.mjs renders each page to its shot at the exact size, its font loaded. In the studio: the concepts'
// kind switch asks the agent to make them again as another kind; a Design's round has Concepts, Rounds
// and Ready to post, Edit words and Background, and no Generate, model, prompt or Text and logo; an edit
// writes the page, its shot and the round's changes.json through the studio server, or with no server
// becomes a note; Ready to post shows each place's post with its caption, edited in place, and Approve
// and send saves the files and captions to final/<place>/ and sends them to the agent, whose reply the
// step shows; its quiet Download writes every screen to final/ and downloads it, and neither a Download
// nor a later round's files touch an approved caption; a phone at 390 px fits.
// The brand is made up. blockout.test.mjs runs it; it also runs on its own.
// Run: node test/blockout/design.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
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
writeFileSync(join(repo, 'brand/logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#2F4A3A"/></svg>\n')

// One screen of the carousel. Its paths run from .blockout/<image>/<round>/ to the repo's brand/.
function page({ width = 1080, height = 1350, bg = '#F6F1E7', headline = 'Fresh loaves at 7', line = 'Sourdough, rye and seeded, every morning.', font = '../../../brand/display.ttf', mark = '../../../brand/logo.svg', face = true } = {}) {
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
// The captions the agent gives Ready to post: the account, its face, when it posts, and one place.
const CAPTION = 'Fresh loaves at 7.\nSourdough, rye and seeded, baked every morning on Main Street.'
writeFileSync(join(dir, 'captions.json'), JSON.stringify({ account: 'fernhillbakery', avatar: 'brand/logo.svg', posts: 'Thu, Jan 21', places: { 'facebook-instagram': { English: CAPTION } } }, null, 2))
const designLoop = script => join(here, '../../skills/design-loop/scripts', script)
const runLoop = (script, ...args) => {
  const result = spawnSync(process.execPath, [designLoop(script), ...args], { cwd: repo, encoding: 'utf8' })
  return { code: result.status, out: result.stdout + result.stderr }
}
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

// ---- A Design's first round of variants stops without its captions; its concepts do not need any, and
// the studio's own quiet build goes on and prints it.
{
  const image = join(repo, '.blockout/forgot')
  for (const round of ['concepts', 'round-1']) {
    mkdirSync(join(image, round), { recursive: true })
    writeFileSync(join(image, round, 'A-warm.html'), page())
  }
  writeFileSync(join(image, 'brief.md'), 'Output: 1080x1350\nMedium: HTML\n')
  assert.equal(run('round.mjs', '.blockout/forgot/concepts').code, 0)
  const stopped = run('round.mjs', '.blockout/forgot/round-1')
  assert.equal(stopped.code, 1, stopped.out)
  assert.match(stopped.out, /Not built:\n\s+captions: none yet for Facebook · Instagram\. Write them yourself.*\n.*in \.blockout\/forgot\/captions\.json/)
  assert.ok(!existsSync(join(image, 'round-1.html')))
  const quiet = run('round.mjs', '.blockout/forgot/round-1', '--quiet')
  assert.equal(quiet.code, 0, quiet.out)
  assert.match(quiet.out, /captions: none yet for Facebook · Instagram/)
  ok('a Design\'s round-1 is not built without its captions, and says which and where; its concepts are, and so is the studio\'s own quiet build')
}

// ---- verify.mjs fails a page of the wrong size, a missing font or image, and files of another kind.
{
  const fails = (name, brief, files) => {
    const image = join(repo, '.blockout', name)
    mkdirSync(join(image, 'round-1'), { recursive: true })
    writeFileSync(join(image, 'brief.md'), brief)
    writeFileSync(join(image, 'captions.json'), JSON.stringify({ places: { 'facebook-instagram': { English: CAPTION } } }))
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
const primary = tab => tab.locator('#step-primary').innerText().then(text => text.replace(/\s+/g, ' ').trim())
const stepLine = tab => tab.locator('#step-now').innerText().then(text => text.replace(/\s+/g, ' ').trim())
const caption = tab => tab.locator('#ready-view [data-caption-text]')
const check = (tab, name) => tab.locator(`#ready-view [data-check="${name}"]`)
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
  assert.deepEqual(await steps(tab), ['Concepts', 'Rounds', 'Ready to post'])
  await shot(tab, 'design-concepts.png')
  const round = await open(`${folder}/round-1.html`)
  assert.equal(await round.locator('#kind-strip').isVisible(), false, 'a round has no kind switch')
  await tab.context().close()
  await round.context().close()
  ok('the concepts page shows Photo · Graphic · Design with the Medium line\'s kind on and its line; a round has no switch')
}

// ---- A Design's round: Concepts, Rounds and Ready to post; Edit words and Background; no Generate,
// model, prompt, Text and logo or Download.
{
  const tab = await open(`${folder}/round-1.html`)
  assert.deepEqual(await steps(tab), ['Concepts', 'Rounds', 'Ready to post'])
  const seen = await tab.evaluate(() => Object.fromEntries(['generate', 'model-trigger', 'prompt-text', 'show-text', 'download', 'edit-button', 'swatches'].map(id => [id, Boolean(document.getElementById(id)?.checkVisibility())])))
  assert.deepEqual(seen, { 'generate': false, 'model-trigger': false, 'prompt-text': false, 'show-text': false, 'download': false, 'edit-button': true, 'swatches': true })
  assert.equal(await primary(tab), 'Ready to post F')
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
  ok('a Design\'s round: Concepts · Rounds · Ready to post, Ready to post (F) as the primary, Edit words and the brief\'s colours; no Generate, model, prompt, Text and logo or Download; with no studio an edit is a note')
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
  await tab.waitForFunction(() => document.body.dataset.agent === 'listening', null, { timeout: 8000 })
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
  // Ready to post (F): A Warm as the feed posts it, the caption under the post, the account and its face.
  await tab.keyboard.press('f')
  await tab.waitForSelector('#ready-view .caption-card')
  assert.equal(await tab.locator('#stage').isVisible(), false, 'the view takes the canvas\'s place')
  assert.equal(await tab.locator('#stepper li[aria-current] .label').textContent(), 'Ready to post')
  assert.deepEqual(await tab.locator('#ready-view .place-title').allTextContents(), ['Facebook · Instagram'])
  assert.equal(await tab.locator('#ready-view .place-files').textContent(), '3 slides · 1080 × 1350')
  assert.equal(await tab.locator('#ready-view .ready-head .detail').textContent(), 'Posts Thu, Jan 21')
  assert.equal(await tab.locator('#ready-view .post-head .post-name').textContent(), 'fernhillbakery')
  assert.match(await tab.locator('#ready-view .post-avatar img').getAttribute('src'), /^data:image\/svg\+xml;base64,/)
  assert.equal(await tab.locator('#ready-view .post-count').textContent(), '1/3')
  assert.equal(await caption(tab).textContent(), CAPTION)
  assert.equal(await check(tab, 'length').textContent(), '14 words')
  assert.equal(await stepLine(tab), 'Check each post as people will see it. Click a caption to change its words.')
  assert.equal(await tab.locator('#ready-view .ready-download').textContent(), 'Download 3 PNGs')
  // The post's picture is the page itself, its first screen, as edited.
  const picture = tab.frameLocator('#ready-view .post-shot').locator('[data-region="headline"]')
  await picture.waitFor()
  assert.equal(await picture.textContent(), 'Warm rolls at 6')
  // An edit, in place: the checks follow the words; Undo puts them back.
  await caption(tab).click()
  await tab.keyboard.press('ControlOrMeta+A')
  await tab.keyboard.type('Warm rolls at 6.')
  assert.equal(await check(tab, 'length').textContent(), '4 words, add a few')
  assert.equal(await check(tab, 'length').getAttribute('data-state'), 'warn')
  assert.equal(await tab.locator('#ready-view .caption-card').getAttribute('data-state'), 'edited')
  await tab.click('#ready-view .caption-edited .text-button')
  assert.equal(await caption(tab).textContent(), CAPTION)
  assert.equal(await tab.locator('#ready-view .caption-card').getAttribute('data-state'), 'draft')
  const edited = 'Warm rolls at 6.\nSourdough, rye and seeded at 7, every morning on Main Street. fernhill.app'
  await caption(tab).click()
  await tab.keyboard.press('ControlOrMeta+A')
  await tab.keyboard.type('Warm rolls at 6.')
  await tab.keyboard.press('Enter')
  await tab.keyboard.type('Sourdough, rye and seeded at 7, every morning on Main Street. fernhill.app')
  assert.equal(await caption(tab).evaluate(text => text.innerText.replace(/\n$/, '')), edited)
  assert.equal(await check(tab, 'length').textContent(), '16 words')
  assert.equal(await check(tab, 'link').textContent(), 'Link: Facebook opens it, Instagram does not')
  await tab.locator('body').click({ position: { x: 5, y: 300 } })
  // Approve and send, to the agent by its name: the files and the caption to final/facebook-instagram/,
  // and the message with where each is, the caption and what to do next.
  const helper = spawn(process.execPath, [designLoop('inbox.mjs'), folder], { cwd: repo, env: { ...process.env, PRONTEND_AGENT: 'bot:Mira' } })
  let message = ''
  helper.stdout.on('data', chunk => { message += chunk })
  const exited = new Promise(done => helper.on('exit', done))
  await tab.waitForFunction(() => document.body.dataset.agent === 'listening', null, { timeout: 8000 })
  assert.equal(await primary(tab), 'Approve and send to Mira')
  await shot(tab, 'design-ready.png')
  await tab.click('#step-primary')
  await exited
  const place = join(dir, 'final/facebook-instagram')
  assert.deepEqual(readdirSync(place).sort(), ['A-warm--1-cover.png', 'A-warm--2-list.png', 'A-warm--3-close.png', 'A-warm.zip', 'caption.md'])
  for (const png of ['A-warm--1-cover.png', 'A-warm--2-list.png', 'A-warm--3-close.png']) assert.deepEqual(pngSize(join(place, png)), [1080, 1350], png)
  assert.equal(readFileSync(join(place, 'caption.md'), 'utf8'), `${edited}\n`)
  const saved = JSON.parse(readFileSync(join(dir, 'captions.json'), 'utf8'))
  assert.deepEqual(saved, { account: 'fernhillbakery', avatar: 'brand/logo.svg', posts: 'Thu, Jan 21', places: { 'facebook-instagram': { English: edited } } })
  for (const line of ['Ready to post from the blockout studio.', 'Ready to post: A-warm (A Warm)', 'Posts: Thu, Jan 21', `Files: ${folder}/final/facebook-instagram/A-warm--1-cover.png, ${folder}/final/facebook-instagram/A-warm--2-list.png, ${folder}/final/facebook-instagram/A-warm--3-close.png, ${folder}/final/facebook-instagram/A-warm.zip`, `Caption: ${folder}/final/facebook-instagram/caption.md`, '> Warm rolls at 6.', '> Sourdough, rye and seeded at 7, every morning on Main Street. fernhill.app', `status.mjs ${folder} --answered post '<one line>'`]) assert.ok(message.includes(line), `${line}\n${message}`)
  // The step then shows a state: sent, the agent has it, its reply.
  await tab.waitForFunction(() => document.querySelector('#step-primary .label').textContent === 'Sent to Mira')
  assert.equal(await tab.locator('#step-primary').getAttribute('data-sent'), 'true')
  await tab.waitForFunction(() => document.getElementById('step-now').innerText.startsWith('Mira has it'), null, { timeout: 8000 })
  assert.equal(await stepLine(tab), 'Mira has it Waiting for Mira\'s reply.')
  assert.equal(await tab.locator('#ready-view .caption-card').getAttribute('data-state'), 'approved')
  assert.match(await tab.locator('#ready-view .caption-approved').textContent(), /^Approved \d\d:\d\d$/)
  assert.equal(await tab.locator('#ready-view .place-folder').textContent(), `${folder}/final/facebook-instagram/`)
  assert.equal(await tab.locator('#stepper li:last-child').getAttribute('data-state'), 'done')
  const answered = runLoop('status.mjs', folder, '--answered', 'post', 'Posting both on Thursday at 9.')
  assert.equal(answered.code, 0, answered.out)
  await tab.waitForFunction(() => document.getElementById('step-now').innerText.includes('Thursday'), null, { timeout: 8000 })
  assert.equal(await stepLine(tab), 'Mira has it Posting both on Thursday at 9.')
  await shot(tab, 'design-ready-reply.png')
  // An edit after the send brings the press back, so the changed words go again.
  await caption(tab).click()
  await tab.keyboard.press('End')
  await tab.keyboard.type('!')
  assert.equal(await primary(tab), 'Approve and send to Mira')
  await tab.click('#ready-view .caption-edited .text-button')
  assert.equal(await primary(tab), 'Sent to Mira')
  // Download, the quiet link: every screen of A Warm to final/ at 1080 x 1350, downloaded as one zip;
  // the caption stays.
  const download = tab.waitForEvent('download', { timeout: 30000 })
  await tab.click('#ready-view .ready-download')
  const zip = await download
  assert.equal(zip.suggestedFilename(), 'bake_round-1_A-warm.zip')
  const finals = readdirSync(join(dir, 'final')).sort()
  assert.deepEqual(finals, ['A-warm--1-cover.png', 'A-warm--2-list.png', 'A-warm--3-close.png', 'A-warm.zip', 'facebook-instagram'])
  assert.equal((await compare([join(dir, 'final/A-warm--1-cover.png')], 5, 5)).pixel, '#B5562C', 'the export is the page as edited')
  assert.ok(statSync(await zip.path()).size === statSync(join(dir, 'final/A-warm.zip')).size, 'the download is the zip')
  assert.equal(readFileSync(join(place, 'caption.md'), 'utf8'), `${edited}\n`, 'a Download leaves the caption')
  await settled(tab)
  // The queue lists each as done, and nothing waiting.
  await tab.click('#agent-line')
  const done = await tab.locator('#queue-done > li').evaluateAll(rows => rows.map(row => row.innerText.replace(/\s+/g, ' ').trim()))
  assert.equal(done.filter(text => /words|background|export|^ready to post made/i.test(text)).length, 4, done.join('\n'))
  assert.ok(done.some(text => text.startsWith('Ready to post: Approve and send · round 1 Answered')), done.join('\n'))
  assert.equal(await tab.locator('#queue-waiting > li').count(), 0, await tab.locator('#queue-waiting').innerText())
  await tab.keyboard.press('Escape')
  // Reloaded, as when the round is built again, it opens in Ready to post still.
  await tab.reload()
  await tab.waitForSelector('#ready-view .caption-card')
  assert.deepEqual([await tab.locator('#ready-view').isVisible(), await tab.locator('#stage').isVisible()], [true, false])
  // Rounds, the step before, is the canvas again.
  await tab.click('#stepper [data-view="canvas"]')
  assert.equal(await tab.locator('#stage').isVisible(), true)
  assert.equal(await primary(tab), 'Ready to post F')
  await tab.context().close()
  ok('Ready to post (F) shows A Warm as the feed posts it, its caption under the post with the account, its face and 3 slides; an edit in place moves its checks, Undo puts it back; Approve and send to Mira saves 3 PNGs, the zip and caption.md in final/facebook-instagram/, updates captions.json and sends the paths, the caption and the next step; the step shows Mira has it, then the reply; Download, a quiet link, zips A Warm to final/ and leaves the caption')
  // A later round's files, through post.mjs as the agent runs it, take the place's old files' place and
  // keep the approved caption.
  const later = runLoop('post.mjs', folder, '--round', 'round-1', '--variant', 'B-big')
  assert.equal(later.code, 0, later.out)
  assert.deepEqual(readdirSync(place).sort(), ['B-big--1080x1350.png', 'caption.md'])
  assert.equal(readFileSync(join(place, 'caption.md'), 'utf8'), `${edited}\n`)
  const again = await open(`${folder}/round-1.html`)
  await again.keyboard.press('2')
  await again.keyboard.press('f')
  assert.equal(await again.locator('#ready-view .caption-card').getAttribute('data-state'), 'approved')
  assert.equal(await again.locator('#ready-view .place-files').textContent(), '1 image · 1080 × 1350')
  assert.equal(await primary(again), 'Send round 1 to your agent')
  assert.equal(await stepLine(again), 'Captions approved Send the files of B Big with them.')
  await again.context().close()
  ok('post.mjs with B Big replaces final/facebook-instagram/\'s files with its PNG and keeps the approved caption; the page built again shows it approved, with Send round 1 to the agent')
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
