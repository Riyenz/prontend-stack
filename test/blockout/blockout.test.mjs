// Builds a blockout round in a temp repo, checks it with verify.mjs, drives it in the studio, makes
// verify.mjs fail on each fault it guards, and exports the final PNGs. Then runs scene.test.mjs, the
// 3D scenes.
// Run: node test/blockout/blockout.test.mjs [folder for screenshots]
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { NO_STYLE } from '../../skills/blockout/scripts/prompt.mjs'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { checkClean, checkPrompt, checkSameImage, download, DRAWN_TOLERANCE, here, pngSize, promptsOf, repo, run, shotsDir } from './helpers.mjs'

const imageDir = join(repo, '.blockout/post')
cpSync(join(here, 'round-1'), join(imageDir, 'round-1'), { recursive: true })
// The Style paragraph runs over two lines; B-split has its own.
const style = 'A bright, natural photo for a feed post: a cashier clocks in with one tap at a cafe counter. Morning light, 35 mm, unposed, emerald accents.'
const styleB = 'A flat vector illustration of the same moment in two colours, night blue and emerald.'
writeFileSync(join(imageDir, 'brief.md'), `# Clock-in post\n\nOutput: 1080x1350, 1080x1920\n\nStyle: ${style.replace('. Morning', '.\nMorning')}\n\nStyle B-split: ${styleB}\n\n- round-1: Photo on top, phone on the right.\n`)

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
assert.match(await page.locator('#size').textContent(), /^1080 × 1350 · \d+%$/)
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
await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('No agent is waiting. Copied 3 notes.'))
const copied = await page.evaluate(() => navigator.clipboard.readText())
for (const part of [
  'Design notes from the blockout studio.',
  'Image folder: .blockout/post',
  '### Screen 1080x1350 (file round-1/A-stack--1080x1350.*)\n\nImage, 1080 × 1350:\n- Pin 1: Make the clock-in button the biggest thing on the phone.\n  Region: #phone-screen, labelled "app: clock-in button"\n  Path: phone > phone-screen\n  Box: ',
  '- Pin 2: Make this bigger.\n  Region: #headline, labelled "headline, 6 words"\n  Box: ',
  '- Pin 3, whole image: Too much grey at the bottom.\n',
  'Next: use the blockout skill. In .blockout/post, copy round-1/ to round-2/',
]) assert.ok(copied.includes(part), `the message lacks: ${part}\n${copied}`)
await browser.close()
assert.deepEqual(errors, [], 'no page errors')
console.log(`ok  the message for the agent\n\n----- clipboard -----\n${copied}----- end -----\n`)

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
// a flat image, and no size: the size is on a line of its own above it, for the image tool. Copy
// (key G) and Download prompt give the same text, without that line, in a file named like the PNG,
// and export.mjs wrote the same text to prompt.md, under the same size line.
assert.equal(await studio.locator('#help dd', { hasText: 'Copy the prompt' }).count(), 1, '? lists the copy key')
const shownPrompt = await checkPrompt(studio, { style: styleB, layout, label: 'B-split--1080x1920', scene: false, size: '9:16, 1080 x 1920' })
assert.ok(shownPrompt.split(/\s+/).length < 250, `the prompt is under 250 words:\n${shownPrompt}`)
assert.match(shownPrompt.split('\n\n')[1], /^From back to front, with sizes as parts of the image: headline, 6 words, centred \(top centre, nine tenths wide, an eighth tall\); phone, front on \(centre, two fifths wide, two fifths tall\)\.$/)
await studio.keyboard.press('g')
await studio.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Copied the prompt for B-split--1080x1920'))
const copiedPrompt = await studio.evaluate(() => navigator.clipboard.readText())
const promptFile = await download(studio, () => studio.click('#prompt-download'))
assert.equal(basename(promptFile), basename(cleanDownload).replace(/\.png$/, '.prompt.txt'), 'the prompt file is named like the PNG')
assert.equal(copiedPrompt, shownPrompt, 'Copy gives the prompt shown')
assert.equal(readFileSync(promptFile, 'utf8'), shownPrompt, 'Download prompt gives the same text')
const promptMd = readFileSync(join(imageDir, 'final/prompt.md'), 'utf8')
assert.ok(promptMd.includes(`## B-split--1080x1920.clean.png\n\n> Set in your image tool: 9:16, 1080 x 1920\n\n${shownPrompt}\n`), `prompt.md has the size line, then the studio's prompt:\n${promptMd}`)
await studio.keyboard.press('1')
await checkPrompt(studio, { style, label: 'A-stack--1080x1920', scene: false, size: '9:16, 1080 x 1920' })
await downloads.close()
assert.deepEqual(errors, [], 'no page errors')
console.log(`ok  Prompt in the studio: the variant's style, every region's place and size, the rules, and no size, which shows on its own line for the image tool; Copy (key G) and Download prompt (${basename(promptFile)}) give the text export.mjs writes to prompt.md\n\n----- prompt -----\n${shownPrompt}\n----- end -----\n`)

await import('./scene.test.mjs')

console.log('all checks passed')
