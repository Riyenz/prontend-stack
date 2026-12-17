// Builds a blockout round in a temp repo, checks it with verify.mjs, drives it in the studio, makes
// verify.mjs fail on each fault it guards, and exports the final PNGs. Then runs scene.test.mjs, the
// 3D scenes, generate.test.mjs, Generate with Atlas Cloud mocked, and atlas-key.test.mjs, the
// studio's Connect Atlas Cloud card with Atlas Cloud and the Keychain mocked; then steps.test.mjs and
// views.test.mjs, the view each step opens on.
// Run: node test/blockout/blockout.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { NO_STYLE } from '../../skills/blockout/scripts/prompt.mjs'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { checkRoundCounter } from '../design-loop/round-counter.mjs'
import { checkClean, checkPrompt, checkSameImage, download, DRAWN_TOLERANCE, here, pngSize, promptsOf, repo, run, shotsDir, sizeLine } from './helpers.mjs'

const imageDir = join(repo, '.blockout/post')
cpSync(join(here, 'round-1'), join(imageDir, 'round-1'), { recursive: true })
// The Style paragraph runs over two lines; B-split has its own.
const style = 'A flat vector illustration for a feed post: a phone clocks in with one tap under a big clock face. Morning colours, soft shadows, emerald accents.'
const styleB = 'A flat vector illustration of the same moment in two colours, night blue and emerald.'
writeFileSync(join(imageDir, 'brief.md'), `# Clock-in post\n\nOutput: 1080x1350, 1080x1920\nMedium: SVG\n\nStyle: ${style.replace('. Morning', '.\nMorning')}\n\nStyle B-split: ${styleB}\n\n- round-1: Photo on top, phone on the right.\n`)

// Build and check.
const built = run('round.mjs', '.blockout/post/round-1')
assert.equal(built.code, 0, built.out)
assert.equal(readFileSync(join(repo, '.blockout/.gitignore'), 'utf8'), '*\n', 'round.mjs keeps .blockout out of git')
const verified = run('verify.mjs', '.blockout/post/round-1.html')
assert.equal(verified.code, 0, verified.out)
assert.match(verified.out, /screens: 4 {2}regions: 14 {2}problems: 0 {2}warnings: 0/)
assert.deepEqual(pngSize(join(imageDir, 'round-1-shots/A-stack--1080x1920.png')), [1080, 1920], 'verify saves each screen at its exact size')
console.log(`ok  round.mjs and verify.mjs: ${verified.out.split('\n').find(line => line.startsWith('screens:'))}`)

// The studio: each image at its own size, no device switch, pins that name regions.
const browser = await launchChromium()
const errors = []
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] })
const page = await context.newPage()
page.on('pageerror', error => errors.push(error.message))
page.on('console', message => message.type() === 'error' && errors.push(message.text()))
await page.goto(pathToFileURL(join(imageDir, 'round-1.html')).href)
await page.waitForSelector('body[data-ready="true"]')
const view = () => page.evaluate(() => `${document.body.dataset.variant} ${document.body.dataset.device}`)
const frameSize = () => page.evaluate(() => [document.getElementById('screen').offsetWidth, document.getElementById('screen').offsetHeight])
const noteText = page.locator('#note-text')
const settle = () => page.evaluate(() => new Promise((done) => {
  const screenWindow = document.getElementById('screen').contentWindow
  screenWindow.addEventListener('message', function onPing(event) {
    if (event.data !== 'test:settle') return
    screenWindow.removeEventListener('message', onPing)
    done()
  })
  screenWindow.postMessage('test:settle', '*')
}))
// Clicks a point of the image, given in image pixels.
async function clickImage(x, y) {
  await settle()
  const box = await page.locator('#screen').boundingBox()
  const [width] = await frameSize()
  await page.mouse.click(box.x + x * box.width / width, box.y + y * box.width / width)
  await noteText.waitFor()
}
async function saveNote(text) {
  await noteText.fill(text)
  await page.keyboard.press('Enter')
  await noteText.waitFor({ state: 'hidden' })
}

assert.equal(await view(), 'A-stack--1080x1350 image')
assert.equal(await page.locator('#devices').isVisible(), false, 'a blockout has no device switch')
assert.deepEqual(await frameSize(), [1080, 1350])
assert.match(await page.locator('#ratio-size').textContent(), /^1080 × 1350 · \d+%$/)
assert.equal(await page.locator('#size').isVisible(), false, 'the size readout is the ratio control')
assert.equal(await page.locator('#mode-badge').textContent(), 'Blockout')
assert.equal(await page.locator('#mode-badge').getAttribute('title'), 'Blockout: a grey-box reference for an image model')
await page.keyboard.press('p')
assert.equal(await view(), 'A-stack--1080x1350 image', 'P switches to no phone')
await page.keyboard.press('ArrowDown')
assert.equal(await view(), 'A-stack--1080x1920 image')
assert.deepEqual(await frameSize(), [1080, 1920], 'each size of the image shows at its own size')
await page.keyboard.press('2')
assert.equal(await view(), 'B-split--1080x1920 image', 'a variant switch keeps the size')
await page.keyboard.press('1')
await page.keyboard.press('ArrowUp')
assert.equal(await view(), 'A-stack--1080x1350 image')
console.log('ok  each image at its own size, no device switch, a variant switch keeps the size')

await page.keyboard.press('c')
await settle()
const screenBox = await page.locator('#screen').boundingBox()
await page.mouse.move(screenBox.x + 840 * screenBox.width / 1080, screenBox.y + 760 * screenBox.width / 1080)
await page.locator('#hover-box').waitFor()
assert.equal(await page.locator('#hover-label').textContent(), 'phone-screen', 'hover outlines the region a click selects')
await clickImage(840, 760)
assert.equal(await page.locator('#note-target').textContent(), '#phone-screen, labelled "app: clock-in button"')
assert.deepEqual(await page.locator('#note-crumbs .crumb').allTextContents(), ['Whole image', 'phone', 'phone-screen'])
await saveNote('Make the clock-in button the biggest thing on the phone.')
await clickImage(200, 940)
assert.equal(await page.locator('#note-target').textContent(), '#headline, labelled "headline, 6 words"')
await saveNote('Make this bigger.')
await clickImage(900, 1250)
assert.equal(await page.locator('#note-target').textContent(), 'Whole image', 'a click on empty space notes the whole image')
await saveNote('Too much grey at the bottom.')
assert.deepEqual(await page.locator('#notes-list .note-row .note-where').allTextContents(), ['A-stack · 1080x1350', 'A-stack · 1080x1350', 'Whole image · A-stack · 1080x1350'])
if (shotsDir) await page.screenshot({ path: join(shotsDir, 'studio-pins.png') })
console.log('ok  pins name the region under them and its label; empty space notes the whole image')

await page.keyboard.press('ControlOrMeta+Enter')
await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Couldn\'t reach your agent. The message is copied'))
const copied = await page.evaluate(() => navigator.clipboard.readText())
for (const part of [
  'Design notes from the blockout studio.',
  'Image folder: .blockout/post',
  '### Screen 1080x1350 (file round-1/A-stack--1080x1350.*)\n\nImage, 1080 × 1350:\n- Pin 1: Make the clock-in button the biggest thing on the phone.\n  Region: #phone-screen, labelled "app: clock-in button"\n  Path: phone > phone-screen\n  Box: ',
  '- Pin 2: Make this bigger.\n  Region: #headline, labelled "headline, 6 words"\n  Box: ',
  '- Pin 3, whole image: Too much grey at the bottom.\n',
  'Round: round-1 (.blockout/post/round-1.html)\nPick: A Stack\n',
  'Next: build the next round from A-stack only, applying any notes above. Use the blockout skill: in .blockout/post, copy round-1/ to round-2/',
]) assert.ok(copied.includes(part), `the message lacks: ${part}\n${copied}`)
console.log(`ok  the message for the agent\n\n----- clipboard -----\n${copied}----- end -----\n`)

// The step's primary is Make the picture, with its price, while the variant on screen has no picture.
// No final goes before Text and logo: F does nothing, and the primary never reads Final.
assert.match(await page.locator('#step-primary .label').textContent(), /^Make the picture · \$\d+\.\d\d$/)
await page.keyboard.press('2')
assert.match(await page.locator('#step-primary .label').textContent(), /^Make the picture · \$\d+\.\d\d$/, 'the same for the other variant')
await page.keyboard.press('f')
assert.equal(await page.locator('#final-dialog').isVisible(), false, 'F does nothing before Text and logo')
await browser.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('ok  a blockout round: Make the picture with its price, and no Final or F before Text and logo')

// verify.mjs fails on each fault, and says which.
const good = readFileSync(join(here, 'round-1/B-split--1080x1350.svg'), 'utf8')
const faults = {
  'viewbox': [good.replace('0 0 1080 1350', '0 0 1080 1080'), 'the viewBox is 1080x1080, but brief.md states Output 1080x1350'],
  'no-id': [good.replace('<g id="phone">', '<g>'), 'a <g> has no id'],
  'no-label': [good.replace('<text x="364" y="450">phone, front on</text>', ''), 'region #phone has no label'],
  'network': [good.replace('<g id="headline">', '<style>@import url("https://example.com/blockout.css");</style><g id="headline">'), 'network: GET https://example.com/blockout.css'],
  'covered': [good.replace('</svg>', '<g id="cover"><rect width="1080" height="1350" fill="#eeeeee"/><text x="40" y="40">cover</text></g></svg>'), 'region #headline cannot be pinned'],
  'colour': [good.replace('fill="#bfbfbf"', 'fill="#ff0000"'), '#headline has the colour rgb(255, 0, 0); keep a blockout grey'],
  'photo': [good.replace('</svg>', '<g id="photo"><image href="data:image/png;base64,iVBORw0KGgo=" width="10" height="10"/><text x="40" y="1300">photo</text></g></svg>'), '<image> in #photo'],
}
const badDir = join(repo, '.blockout/bad')
mkdirSync(badDir, { recursive: true })
writeFileSync(join(badDir, 'brief.md'), 'Output: 1080x1350\n')
for (const [name, [svg, expected]] of Object.entries(faults)) {
  mkdirSync(join(badDir, name), { recursive: true })
  writeFileSync(join(badDir, name, 'A-split.svg'), svg)
  assert.equal(run('round.mjs', `.blockout/bad/${name}`).code, 0)
  const result = run('verify.mjs', `.blockout/bad/${name}.html`)
  assert.equal(result.code, 1, `verify passed a round with fault "${name}":\n${result.out}`)
  assert.ok(result.out.includes(expected), `fault "${name}": expected "${expected}" in:\n${result.out}`)
}
// Warnings print but pass: a label another region covers, and a label that quotes words.
const notes = {
  'label-covered': [good.replace('</svg>', '<g id="sticker"><rect x="70" y="100" width="200" height="60" fill="#999999"/><text x="80" y="150">sticker</text></g></svg>'), 'layout: #sticker covers the label of #headline'],
  'label-copy': [good.replace('headline, 6 words, centred', 'headline: "Clock in with one tap"'), 'copy: the label of #headline quotes words'],
}
for (const [name, [svg, expected]] of Object.entries(notes)) {
  mkdirSync(join(badDir, name), { recursive: true })
  writeFileSync(join(badDir, name, 'A-split.svg'), svg)
  run('round.mjs', `.blockout/bad/${name}`)
  const result = run('verify.mjs', `.blockout/bad/${name}.html`)
  assert.equal(result.code, 0, result.out)
  assert.ok(result.out.includes(expected), `warning "${name}": expected "${expected}" in:\n${result.out}`)
}
const noBrief = join(repo, '.blockout/no-brief/round-1')
cpSync(join(here, 'round-1'), noBrief, { recursive: true })
run('round.mjs', '.blockout/no-brief/round-1')
const noBriefOut = run('verify.mjs', '.blockout/no-brief/round-1.html').out
assert.match(noBriefOut, /brief\.md has no "Output: 1080x1350" line/)
assert.match(noBriefOut, /prompt: brief\.md has no Style paragraph, so the prompt for A-stack opens with a placeholder/)
assert.ok(Object.values(promptsOf(join(repo, '.blockout/no-brief/round-1.html'))).every(text => text.startsWith(NO_STYLE)), 'without a Style paragraph, every prompt opens with the placeholder')
const sizedStyle = join(repo, '.blockout/sized-style')
cpSync(join(here, 'round-1'), join(sizedStyle, 'round-1'), { recursive: true })
writeFileSync(join(sizedStyle, 'brief.md'), 'Output: 1080x1350, 1080x1920\n\nStyle: A bright photo of a cashier at a counter.\n\nStyle B-split: A flat 9:16 illustration of the same moment.\n')
run('round.mjs', '.blockout/sized-style/round-1')
const sizedStyleOut = run('verify.mjs', '.blockout/sized-style/round-1.html').out
assert.match(sizedStyleOut, /prompt: the Style paragraph for B-split says "9:16"\. The image tool sets the size, ratio and resolution itself/)
assert.doesNotMatch(sizedStyleOut, /Style paragraph for A-stack says/, 'a Style paragraph without a size passes')
console.log(`ok  verify.mjs fails on: ${Object.keys(faults).join(', ')}, no Output line; warns on: ${Object.keys(notes).join(', ')}, no Style paragraph, a size in the Style paragraph`)

// The Medium line of brief.md: verify.mjs fails a round whose files are not the kind it names, and says
// both fixes; round.mjs warns and builds it, so a lab from before still opens. A brief with no Medium
// line warns in both and passes. An empty round names every kind of file.
const mediumRound = (name, brief, folder, files) => {
  const dir = join(repo, '.blockout', name)
  mkdirSync(join(dir, folder), { recursive: true })
  writeFileSync(join(dir, 'brief.md'), brief)
  for (const [file, source] of Object.entries(files)) cpSync(source, join(dir, folder, file))
  const built = run('round.mjs', `.blockout/${name}/${folder}`)
  assert.equal(built.code, 0, built.out)
  return [built, run('verify.mjs', `.blockout/${name}/${folder}`)]
}
const svgFile = join(here, 'round-1/B-split--1080x1350.svg')
// A Graphic with a photo in it: people, places and things in a real space are a Photo.
const photoSvg = join(repo, 'photo-region.svg')
writeFileSync(photoSvg, good.replace('</svg>', '<g id="owner"><rect x="40" y="1180" width="600" height="140" fill="#cccccc"/><text x="60" y="1260">photo: owner at her counter</text></g></svg>'))
const photoFix = 'People, places and things in a real space are a Photo: change the Medium line to Medium: 3D and build .scene.json'
const mediumLines = {
  'svg-in-3d': [mediumRound('svg-in-3d', 'Output: 1080x1350\nMedium: 3D\n', 'concepts', { 'A-split.svg': svgFile }), 1, 'medium: brief.md says Medium: 3D, a Photo, but concepts/ holds SVG files. Build .scene.json concepts, or change the Medium line to Medium: SVG for a Graphic'],
  'scene-in-svg': [mediumRound('scene-in-svg', 'Output: 1600x900\nMedium: SVG\n', 'round-1', { 'A-desk.scene.json': join(here, 'scene/A-desk.scene.json') }), 1, 'medium: brief.md says Medium: SVG, a Graphic, but round-1/ holds .scene.json files. Build SVG variants, or change the Medium line to Medium: 3D for a Photo'],
  'no-medium': [mediumRound('no-medium', 'Output: 1080x1350\n', 'round-1', { 'A-split.svg': svgFile }), 0, 'medium: brief.md has no Medium line. Add "Medium: 3D" for a Photo, "Medium: SVG" for a Graphic or "Medium: HTML" for a Design'],
  'photo-style': [mediumRound('photo-style', 'Output: 1080x1350\nMedium: SVG\n\nStyle: A bright photo of an owner at her cafe counter.\n', 'round-1', { 'A-split.svg': svgFile }), 1, `medium: the Style paragraph asks for a photo, but brief.md says Medium: SVG, a Graphic of flat art. ${photoFix} variants, with a flat band where words go`],
  'photo-region': [mediumRound('photo-region', 'Output: 1080x1350\nMedium: SVG\n\nStyle: A flat illustration in two colours, not a photo.\n', 'concepts', { 'A-split.svg': photoSvg }), 1, `medium: A-split: #owner is a photo, "photo: owner at her counter", in a Graphic of flat art. ${photoFix} concepts, with a flat band where words go`],
  'flat-art': [mediumRound('flat-art', 'Output: 1080x1350\nMedium: SVG\n\nStyle: A flat illustration in two colours, not a photo.\n', 'round-1', { 'A-split.svg': svgFile }), 0, null],
}
for (const [name, [[built, verified], code, expected]] of Object.entries(mediumLines)) {
  assert.equal(verified.code, code, `medium "${name}": verify.mjs exits ${code}:\n${verified.out}`)
  for (const { out } of [built, verified]) {
    if (expected) assert.ok(out.split('\n').includes(`  ${expected}`), `medium "${name}": expected "${expected}" in:\n${out}`)
    else assert.doesNotMatch(out, /medium:/, `medium "${name}": a Graphic of flat art passes:\n${out}`)
  }
}
mkdirSync(join(repo, '.blockout/empty/round-1'), { recursive: true })
const empty = run('round.mjs', '.blockout/empty/round-1')
assert.equal(empty.code, 1, empty.out)
assert.ok(empty.out.includes('No .svg, .scene.json or .html files in .blockout/empty/round-1.'), empty.out)
console.log(`ok  verify.mjs fails files that are not the Medium line's kind and a Graphic that asks for or holds a photo, round.mjs warns and builds them, and both warn on no Medium line:\n    ${Object.values(mediumLines).map(([, , line]) => line).filter(Boolean).join('\n    ')}\n    an empty round: ${empty.out.trim()}`)

// Export: the chosen variant's PNGs at their exact sizes, and the layout prompt.md is written from.
assert.match(run('export.mjs', '.blockout/post/round-1').out, /Name the variant to export: A-stack, B-split/)
const exported = run('export.mjs', '.blockout/post/round-1', 'B-split')
assert.equal(exported.code, 0, exported.out)
assert.deepEqual(pngSize(join(imageDir, 'final/B-split--1080x1350.png')), [1080, 1350])
assert.deepEqual(pngSize(join(imageDir, 'final/B-split--1080x1920.png')), [1080, 1920])
assert.equal(existsSync(join(imageDir, 'final/A-stack--1080x1350.png')), false)
const cleanPixels = []
for (const label of ['B-split--1080x1350', 'B-split--1080x1920']) {
  const { labelPixels } = await checkClean(join(imageDir, `round-1/${label}.svg`), join(imageDir, `final/${label}.png`), join(imageDir, `final/${label}.clean.png`))
  cleanPixels.push(`${label} ${labelPixels}`)
}
const layout = readFileSync(join(imageDir, 'final/layout.md'), 'utf8')
for (const part of [
  '## B-split--1080x1350.clean.png: 4:5, 1080 x 1350, labelled in B-split--1080x1350.png',
  '## B-split--1080x1920.clean.png: 9:16, 1080 x 1920, labelled in B-split--1080x1920.png',
  '- headline, labelled "headline, 6 words, centred": top centre;',
  '- phone, labelled "phone, front on": centre; 37% wide, 59% high, from 31% across and 30% down.',
]) assert.ok(layout.includes(part), `layout.md lacks: ${part}\n${layout}`)
console.log(`ok  export.mjs: labelled and clean PNGs at their exact sizes; the clean ones lose only the label pixels (${cleanPixels.join(', ')}) and match a render with the labels taken out\n\n----- layout.md -----\n${layout}----- end -----\n`)

// Download in the studio: the image on screen as a PNG at its exact size, clean as export.mjs makes
// it, or with its labels, named for the image, round and screen. Notes, the view and annotate mode
// stay as they were.
const downloads = await launchChromium()
const studio = await (await downloads.newContext({ viewport: { width: 1600, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] })).newPage()
studio.on('pageerror', error => errors.push(error.message))
await studio.goto(`${pathToFileURL(join(imageDir, 'round-1.html')).href}#v=2&s=2`)
await studio.waitForSelector('body[data-ready="true"]')
assert.equal(await studio.evaluate(() => document.body.dataset.variant), 'B-split--1080x1920')
await studio.keyboard.press('?')
assert.equal(await studio.locator('#help dd', { hasText: 'Download the image on screen' }).isVisible(), true, '? lists the download keys')
await studio.keyboard.press('Escape')
await studio.keyboard.press('c')
const before = await studio.evaluate(() => [location.hash, document.getElementById('notes-list').textContent, document.body.dataset.annotate])
assert.equal(await studio.locator('#download-clean').isVisible(), true, 'a blockout round has a Download button')
const cleanDownload = await download(studio, () => studio.click('#download-clean'))
const labelledDownload = await download(studio, () => studio.keyboard.press('Shift+S'))
assert.deepEqual([basename(cleanDownload), basename(labelledDownload)], ['post_round-1_B-split--1080x1920.png', 'post_round-1_B-split--1080x1920_labels.png'])
assert.deepEqual(pngSize(cleanDownload), [1080, 1920])
await checkClean(join(imageDir, 'round-1/B-split--1080x1920.svg'), labelledDownload, cleanDownload, { tolerance: DRAWN_TOLERANCE })
const sameAsExport = [
  await checkSameImage(labelledDownload, join(imageDir, 'final/B-split--1080x1920.png')),
  await checkSameImage(cleanDownload, join(imageDir, 'final/B-split--1080x1920.clean.png')),
]
assert.deepEqual(await studio.evaluate(() => [location.hash, document.getElementById('notes-list').textContent, document.body.dataset.annotate]), before, 'a download leaves the view, the notes and annotate mode as they were')
console.log(`ok  Download in the studio: the image on screen at its exact size, clean (key S) or with its labels (Shift+S), as export.mjs makes them but for ${sameAsExport.map(({ count, most }) => `${count} edge pixels within ${most} grey levels`).join(' and ')}`)

// The prompt for the image on screen: the variant's style, where each region sits, the rules for
// a flat image, and no size: the size is on a line of its own above it, for the image tool. Copy,
// by key G or by its button, gives the same text without that line, and export.mjs wrote the same
// text to prompt.md, under the same size line. The Image panel holds Prompt, Generate and Results in
// that order, with a divider between them; Notes stays in the review panel. The prompt box is at least
// 240 px tall at 13/1.6, with no Download prompt link and no hint.
assert.equal(await studio.locator('#help dd', { hasText: 'Copy the prompt' }).count(), 1, '? lists the copy key')
const shownPrompt = await checkPrompt(studio, { style: styleB, layout, label: 'B-split--1080x1920', scene: false, size: '9:16, 1080 x 1920' })
assert.ok(shownPrompt.split(/\s+/).length < 250, `the prompt is under 250 words:\n${shownPrompt}`)
assert.match(shownPrompt.split('\n\n')[1], /^From back to front, with sizes as parts of the image: headline, 6 words, centred \(top centre, nine tenths wide, an eighth tall\); phone, front on \(centre, two fifths wide, two fifths tall\)\.$/)
const copyPrompt = async (how) => {
  await studio.evaluate(() => { document.getElementById('toast').textContent = ''; return navigator.clipboard.writeText('') })
  await how()
  await studio.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Copied the prompt for B-split--1080x1920'))
  return studio.evaluate(() => navigator.clipboard.readText())
}
assert.equal(await copyPrompt(() => studio.keyboard.press('g')), shownPrompt, 'key G copies the prompt shown')
assert.equal(await copyPrompt(() => studio.click('#prompt-copy')), shownPrompt, 'the Copy button copies the prompt shown')
const promptPanel = studio.locator('#prompt-panel')
assert.equal(await promptPanel.getByText('Download prompt').count(), 0, 'the Prompt section has no Download prompt link')
assert.equal(await promptPanel.getByText('Send it to Gemini Image or GPT Image').count(), 0, 'nor the hint under the prompt')
const imageLayout = await studio.evaluate(() => {
  const panel = document.getElementById('image-panel')
  const sections = ['prompt-panel', 'generate', 'results-panel'].map(id => document.getElementById(id))
  const box = document.getElementById('prompt-text')
  return {
    inPanel: sections.every(section => panel.contains(section)) && !panel.contains(document.getElementById('notes-panel')),
    inOrder: sections.every((section, index) => !index || sections[index - 1].getBoundingClientRect().bottom <= section.getBoundingClientRect().top),
    dividers: sections.slice(0, -1).map(section => getComputedStyle(section).borderBottomWidth),
    box: [box.getBoundingClientRect().height >= 240, getComputedStyle(box).fontSize, getComputedStyle(box).lineHeight],
  }
})
assert.deepEqual(imageLayout, { inPanel: true, inOrder: true, dividers: ['1px', '1px'], box: [true, '13px', '20.8px'] }, 'the Image panel: Prompt, Generate, Results, and a roomy prompt box')
const promptMd = readFileSync(join(imageDir, 'final/prompt.md'), 'utf8')
assert.ok(promptMd.includes(`## B-split--1080x1920.clean.png\n\n> Set in your image tool: 9:16, 1080 x 1920\n\n${shownPrompt}\n`), `prompt.md has the size line, then the studio's prompt:\n${promptMd}`)
await studio.keyboard.press('1')
await checkPrompt(studio, { style, label: 'A-stack--1080x1920', scene: false, size: '9:16, 1080 x 1920' })
await downloads.close()
assert.deepEqual(errors, [], 'no page errors')
console.log(`ok  Prompt in the studio: the variant's style, every region's place and size, the rules, and no size, which shows on its own line for the image tool; Copy (key G or its button) gives the text export.mjs writes to prompt.md; no Download prompt link or hint, and Notes follows Generate at the panel's gap\n\n----- prompt -----\n${shownPrompt}\n----- end -----\n`)

// Ratio: an image with a 16:9 and a 9:16 screen passes verify, each with its own size line; the
// size in the top bar opens the ratios, a picked one shows as a frame over the image, and Change or
// Add leaves a note with the new ratio and its size.
const heroDir = join(repo, '.blockout/hero')
cpSync(join(here, 'ratio'), join(heroDir, 'round-1'), { recursive: true })
writeFileSync(join(heroDir, 'brief.md'), 'Output: 1600x900\n\nStyle: A bright photo of a barista handing over a cup.\n')
assert.equal(run('round.mjs', '.blockout/hero/round-1').code, 0)
const heroVerified = run('verify.mjs', '.blockout/hero/round-1')
assert.equal(heroVerified.code, 0, heroVerified.out)
assert.match(heroVerified.out, /screens: 2 {2}regions: 6 {2}problems: 0/)
assert.deepEqual(pngSize(join(heroDir, 'round-1-shots/A-hero--9x16.png')), [900, 1600])
const sizeFaults = {
  'ratio-name': ['A-hero--9x16.svg', 'A-hero.svg', 'A-hero--9x16: the file name says 9:16, but the viewBox is 1600x900'],
  'unnamed': ['A-hero.svg', 'A-hero--9x16.svg', 'A-hero: the viewBox is 900x1600, but brief.md states Output 1600x900'],
}
for (const [name, [file, source, expected]] of Object.entries(sizeFaults)) {
  mkdirSync(join(heroDir, name), { recursive: true })
  cpSync(join(here, 'ratio', source), join(heroDir, name, file))
  assert.equal(run('round.mjs', `.blockout/hero/${name}`).code, 0)
  const result = run('verify.mjs', `.blockout/hero/${name}`)
  assert.equal(result.code, 1, `verify passed size fault "${name}":\n${result.out}`)
  assert.ok(result.out.includes(expected), `size fault "${name}": expected "${expected}" in:\n${result.out}`)
}
console.log('ok  a variant with a 16:9 and a 9:16 screen passes verify; a ratio in a file name must match the viewBox, and a size off the Output line needs one')

const ratios = await launchChromium()
const hero = await (await ratios.newContext({ viewport: { width: 1600, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] })).newPage()
hero.on('pageerror', error => errors.push(error.message))
await hero.goto(pathToFileURL(join(heroDir, 'round-1.html')).href)
await hero.waitForSelector('body[data-ready="true"]')
assert.equal(await sizeLine(hero), 'Set in your image tool: 16:9, 1600 x 900')
await hero.keyboard.press('ArrowDown')
assert.equal(await hero.evaluate(() => document.body.dataset.variant), 'A-hero--9x16')
assert.equal(await sizeLine(hero), 'Set in your image tool: 9:16, 900 x 1600', 'each screen shows its own size for the image tool')
await hero.keyboard.press('ArrowUp')
const rowNames = () => hero.locator('.ratio-row .ratio-name').allTextContents()
const marked = () => hero.locator('.ratio-row[aria-pressed="true"] .ratio-name').allTextContents()
await hero.click('#ratio-trigger')
assert.deepEqual(await rowNames(), ['1:1', '4:5', '3:4', '2:3', '9:16', '16:9', '3:2', '4:3', '21:9'])
assert.equal(await hero.locator('#ratio-custom').isVisible(), true, 'the menu ends with Custom')
assert.deepEqual(await marked(), ['16:9'], 'the image\'s own ratio is marked')
assert.equal(await hero.locator('.ratio-row', { hasText: '9:16' }).locator('.detail').textContent(), '900 × 1600', 'a ratio keeps the long side')

// The frame and the strips it shades, as [left, right, top, bottom] in fractions of the image's
// width and height from its top left corner, each strip with what it means: cut or add.
async function reframed() {
  const image = await hero.locator('#screen').boundingBox()
  const edges = async (target) => {
    const box = await target.boundingBox()
    const across = value => Math.round((value - image.x) / image.width * 1000) / 1000
    const down = value => Math.round((value - image.y) / image.height * 1000) / 1000
    return [across(box.x), across(box.x + box.width), down(box.y), down(box.y + box.height)]
  }
  const shades = {}
  for (const shade of await hero.locator('.reframe-shade:visible').all()) shades[await shade.getAttribute('data-side')] = [await shade.getAttribute('data-change'), ...await edges(shade)]
  return { frame: await edges(hero.locator('#reframe-frame')), shades, image: await hero.evaluate(() => [document.getElementById('screen').offsetWidth, document.getElementById('screen').offsetHeight, document.body.dataset.variant]) }
}
// Numbers within 0.002, for edges measured in page pixels.
function assertNear(actual, expected, message) {
  const near = (a, b) => typeof b === 'number' ? typeof a === 'number' && Math.abs(a - b) <= 0.002 : typeof b !== 'object' ? a === b : Object.keys(a ?? {}).length === Object.keys(b).length && Object.keys(b).every(key => near(a?.[key], b[key]))
  assert.ok(near(actual, expected), `${message}\n${JSON.stringify(actual)}`)
}
const pick = async (ratio) => {
  if (await hero.locator('#ratio-menu').isHidden()) await hero.click('#ratio-trigger')
  await hero.locator('.ratio-row', { hasText: ratio }).first().click()
}
const frameShown = () => hero.locator('#reframe').isVisible()
// The frame is the new size centred on the image at the image's scale, as a 3D scene renders it from
// the same camera. 1600 x 900 at 9:16 is 900 x 1600: 350 pixels cut from each side, 350 added above
// and below.
await hero.locator('.ratio-row', { hasText: '9:16' }).click()
assertNear(await reframed(), {
  frame: [0.219, 0.781, -0.389, 1.389],
  shades: { left: ['cut', 0, 0.219, 0, 1], right: ['cut', 0.781, 1, 0, 1], top: ['add', 0.219, 0.781, -0.389, 0], bottom: ['add', 0.219, 0.781, 1, 1.389] },
  image: [1600, 900, 'A-hero'],
}, 'a narrower ratio darkens the sides it cuts and hatches the space it adds above and below; the image stays as it is')
assert.equal(await hero.locator('#reframe-label').textContent(), '9:16, 900 × 1600: dark is cut, hatched is added')
const stageBox = await hero.locator('#stage').boundingBox()
const tallBox = await hero.locator('#reframe-frame').boundingBox()
const actionsBox = await hero.locator('#reframe-actions').boundingBox()
assert.ok(tallBox.y >= stageBox.y && actionsBox.y >= tallBox.y + tallBox.height && actionsBox.y + actionsBox.height <= stageBox.y + stageBox.height, 'the frame and its actions under it fit on the stage')
if (shotsDir) await hero.screenshot({ path: join(shotsDir, 'studio-ratio-narrow.png') })
// 21:9 keeps the 1600 pixel long side: 1600 x 686, so it cuts 107 pixels above and below.
await pick('21:9')
assertNear(await reframed(), {
  frame: [0, 1, 0.119, 0.881],
  shades: { top: ['cut', 0, 1, 0, 0.119], bottom: ['cut', 0, 1, 0.881, 1] },
  image: [1600, 900, 'A-hero'],
}, '21:9 cuts above and below and adds nothing')
assert.equal(await hero.locator('#reframe-label').textContent(), '21:9, 1600 × 686: dark is cut')
await hero.keyboard.press('Escape')
assert.equal(await frameShown(), false, 'Esc takes the frame away')
await pick('9:16')
await pick('16:9')
assert.equal(await frameShown(), false, 'the image\'s own ratio takes the frame away')

const heroNotes = () => hero.locator('#notes-list .note-row .note-text').allTextContents()
await pick('9:16')
assert.equal(await hero.locator('#reframe-add').isDisabled(), true, 'A-hero has a 9x16 screen already')
assert.equal(await hero.locator('#reframe-add').textContent(), 'A-hero has 9:16 already')
await hero.click('#reframe-change')
assert.equal(await frameShown(), false, 'a note takes the frame away')
await pick('1:1')
assert.equal(await hero.locator('#reframe-add').textContent(), 'Add 1:1 as another size')
await hero.click('#reframe-add')
await hero.click('#ratio-trigger')
assert.equal(await hero.locator('#ratio-width').inputValue(), '1600', 'Custom starts at the image\'s size')
await hero.fill('#ratio-width', '1200')
await hero.fill('#ratio-height', '628')
await hero.click('#ratio-custom button[type="submit"]')
assert.equal(await hero.locator('#reframe-label').textContent(), '1.91:1, 1200 × 628: dark is cut', 'Custom keeps the pixels typed')
await hero.click('#reframe-add')
await hero.keyboard.press('ArrowDown')
await hero.click('#ratio-trigger')
assert.deepEqual(await marked(), ['9:16'])
// A wider ratio on the 900 x 1600 screen: 1600 x 900 adds 350 pixels each side and cuts 350 above and below.
await pick('16:9')
assertNear(await reframed(), {
  frame: [-0.389, 1.389, 0.219, 0.781],
  shades: { left: ['add', -0.389, 0, 0.219, 0.781], right: ['add', 1, 1.389, 0.219, 0.781], top: ['cut', 0, 1, 0, 0.219], bottom: ['cut', 0, 1, 0.781, 1] },
  image: [900, 1600, 'A-hero--9x16'],
}, 'a wider ratio hatches the space it adds at the sides and darkens what it cuts above and below')
if (shotsDir) await hero.screenshot({ path: join(shotsDir, 'studio-ratio-wide.png') })
await hero.click('#reframe-change')
assert.deepEqual(await heroNotes(), [
  'Change A-hero to 9:16, 900 × 1600, from 16:9, 1600 × 900.',
  'Add 1:1, 1600 × 1600, to A-hero as another size, screen A-hero--1x1. Keep A-hero at 16:9, 1600 × 900.',
  'Add 1.91:1, 1200 × 628, to A-hero as another size, screen A-hero--1200x628. Keep A-hero at 16:9, 1600 × 900.',
  'Change A-hero, screen 9x16, to 16:9, 1600 × 900, from 9:16, 900 × 1600.',
])
assert.deepEqual(await hero.locator('#notes-list .note-row .note-where').allTextContents(), ['Whole image · A-hero', 'Whole image · A-hero', 'Whole image · A-hero', 'Whole image · A-hero · 9x16'])
await hero.keyboard.press('ControlOrMeta+Enter')
await hero.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Couldn\'t reach your agent. The message is copied'))
const ratioMessage = await hero.evaluate(() => navigator.clipboard.readText())
for (const part of [
  '### Screen Default (file round-1/A-hero.*)\n\nImage, 1600 × 900:\n- Pin 1, whole image: Change A-hero to 9:16, 900 × 1600, from 16:9, 1600 × 900.\n  Ratio: change 9:16, 900 × 1600, in place of 1600 × 900.\n',
  '  Ratio: add 1:1, 1600 × 1600, as the new screen A-hero--1x1.\n',
  '  Ratio: add 1.91:1, 1200 × 628, as the new screen A-hero--1200x628.\n',
  '### Screen 9x16 (file round-1/A-hero--9x16.*)\n\nImage, 900 × 1600:\n- Pin 4, whole image: Change A-hero, screen 9x16, to 16:9, 1600 × 900, from 9:16, 900 × 1600.\n  Ratio: change 16:9, 1600 × 900, in place of 900 × 1600.\n',
]) assert.ok(ratioMessage.includes(part), `the message lacks: ${part}\n${ratioMessage}`)
await ratios.close()
assert.deepEqual(errors, [], 'no page errors')
console.log(`ok  the size in the top bar lists the ratios with the current one marked; a ratio shows as its size over the image, what it cuts dark and what it adds hatched, for a narrower and a wider one; Esc or the current ratio takes the frame away; Change and Add leave notes with the ratio and its size\n\n----- clipboard -----\n${ratioMessage}----- end -----\n`)

// The round switcher counts numbered rounds only, as in design-loop: concepts and three rounds, then
// two rounds alone. One image per round keeps the builds quick.
const buildRounds = (folder, rounds) => {
  for (const round of rounds) {
    mkdirSync(join(repo, folder, round), { recursive: true })
    cpSync(join(here, 'round-1/A-stack--1080x1350.svg'), join(repo, folder, round, 'A-stack.svg'))
    const result = run('round.mjs', `${folder}/${round}`)
    assert.equal(result.code, 0, result.out)
  }
  return join(repo, folder)
}
const counter = await launchChromium()
const counted = await checkRoundCounter(counter, { withConcepts: buildRounds('.blockout/rounds', ['concepts', 'round-1', 'round-2', 'round-3']), noConcepts: buildRounds('.blockout/two', ['round-1', 'round-2']), folder: '.blockout/rounds' })
await counter.close()
console.log(`ok  the switcher reads Concepts, then Round 1 of 3 to Round 3 of 3, or Round 2 of 2 with no concepts; ← → walk every page and stop at both ends\n    ← →: ${counted.visited.join(' / ')}\n    round list: ${counted.listed.join(' / ')}`)

await import('./scene.test.mjs')
await import('./generate.test.mjs')
await import('./note-references.test.mjs')
await import('./text.test.mjs')
await import('./atlas-key.test.mjs')
await import('./gate.test.mjs')
await import('./steps.test.mjs')
await import('./views.test.mjs')
await import('./design.test.mjs')

console.log('all checks passed')
