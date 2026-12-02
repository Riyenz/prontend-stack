// Builds a blockout round in a temp repo, checks it with verify.mjs, drives it in the studio, makes
// verify.mjs fail on each fault it guards, and exports the final PNGs.
// Run: node test/blockout/blockout.test.mjs [folder for screenshots]
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/blockout/scripts')
const shotsDir = process.argv[2] ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })

const repo = mkdtempSync(join(tmpdir(), 'blockout-test-'))
const run = (script, ...args) => {
  const result = spawnSync(process.execPath, [join(scripts, script), ...args], { cwd: repo, encoding: 'utf8' })
  return { code: result.status, out: result.stdout + result.stderr }
}
// The clean PNG is the labelled PNG without its labels: it matches a render of the SVG with every
// <text> taken out of the source, and differs from the labelled PNG only round the labels.
async function checkClean(svgFile, labelledPng, cleanPng) {
  const [width, height] = pngSize(labelledPng)
  assert.deepEqual(pngSize(cleanPng), [width, height], `${cleanPng} is not ${width} x ${height}`)
  const browser = await launchChromium()
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })).newPage()
  await page.goto(pathToFileURL(svgFile).href)
  const boxes = await page.evaluate(() => [...document.querySelectorAll('text')].map((text) => {
    const box = text.getBoundingClientRect()
    return [box.left - 6, box.top - 6, box.right + 6, box.bottom + 6]
  }))
  const unlabelled = join(repo, 'unlabelled.svg')
  writeFileSync(unlabelled, readFileSync(svgFile, 'utf8').replace(/<text\b[\s\S]*?<\/text>/g, ''))
  await page.goto(pathToFileURL(unlabelled).href)
  const reference = `data:image/png;base64,${(await page.screenshot()).toString('base64')}`
  const dataUrl = file => `data:image/png;base64,${readFileSync(file).toString('base64')}`
  await page.goto('about:blank')
  const compared = await page.evaluate(async ({ sources, boxes }) => {
    const read = async (source) => {
      const image = new Image()
      image.src = source
      await image.decode()
      const draw = new OffscreenCanvas(image.width, image.height).getContext('2d')
      draw.drawImage(image, 0, 0)
      return draw.getImageData(0, 0, image.width, image.height).data
    }
    const [labelled, clean, reference] = await Promise.all(sources.map(read))
    const same = (a, b, index) => a[index] === b[index] && a[index + 1] === b[index + 1] && a[index + 2] === b[index + 2]
    const counts = { labelPixels: 0, outsideLabels: 0, unlikeReference: 0 }
    for (let index = 0; index < labelled.length; index += 4) {
      if (!same(clean, reference, index)) counts.unlikeReference++
      if (same(labelled, clean, index)) continue
      counts.labelPixels++
      const [x, y] = [(index / 4) % innerWidth, Math.floor(index / 4 / innerWidth)]
      if (!boxes.some(([left, top, right, bottom]) => x >= left && x <= right && y >= top && y <= bottom)) counts.outsideLabels++
    }
    return counts
  }, { sources: [dataUrl(labelledPng), dataUrl(cleanPng), reference], boxes })
  await browser.close()
  assert.ok(compared.labelPixels > 500 && compared.outsideLabels === 0 && compared.unlikeReference === 0, `${cleanPng} is not the blockout without its labels: ${JSON.stringify(compared)}`)
  return compared
}

const pngSize = (file) => {
  const header = Buffer.alloc(24)
  readSync(openSync(file, 'r'), header, 0, 24, 0)
  return [header.readUInt32BE(16), header.readUInt32BE(20)]
}

const imageDir = join(repo, '.blockout/post')
cpSync(join(here, 'round-1'), join(imageDir, 'round-1'), { recursive: true })
writeFileSync(join(imageDir, 'brief.md'), '# Clock-in post\n\nOutput: 1080x1350, 1080x1920\n\n- round-1: Photo on top, phone on the right.\n')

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
assert.match(run('verify.mjs', '.blockout/no-brief/round-1.html').out, /brief\.md has no "Output: 1080x1350" line/)
console.log(`ok  verify.mjs fails on: ${Object.keys(faults).join(', ')}, no Output line; warns on: ${Object.keys(notes).join(', ')}`)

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
  '## B-split--1080x1350.clean.png: 1080 x 1350, 4:5, labelled in B-split--1080x1350.png',
  '## B-split--1080x1920.clean.png: 1080 x 1920, 9:16, labelled in B-split--1080x1920.png',
  '- headline, labelled "headline, 6 words, centred": top centre;',
  '- phone, labelled "phone, front on": centre; 37% wide, 59% high, from 31% across and 30% down.',
]) assert.ok(layout.includes(part), `layout.md lacks: ${part}\n${layout}`)
console.log(`ok  export.mjs: labelled and clean PNGs at their exact sizes; the clean ones lose only the label pixels (${cleanPixels.join(', ')}) and match a render with the labels taken out\n\n----- layout.md -----\n${layout}----- end -----\n`)

// A 3D scene: drawn grey with Three.js at its exact size, an object a pin can name, and a scene that
// asks for a colour or hides an object from the camera does not build.
const deskDir = join(repo, '.blockout/desk')
cpSync(join(here, 'scene'), join(deskDir, 'round-1'), { recursive: true })
writeFileSync(join(deskDir, 'brief.md'), 'Output: 1600x900\n')
const deskBuilt = run('round.mjs', '.blockout/desk/round-1')
assert.equal(deskBuilt.code, 0, deskBuilt.out)
const deskVerified = run('verify.mjs', '.blockout/desk/round-1')
assert.equal(deskVerified.code, 0, deskVerified.out)
assert.match(deskVerified.out, /screens: 1 {2}regions: 5 {2}problems: 0/)
const deskShot = join(deskDir, 'round-1-shots/A-desk.png')
assert.deepEqual(pngSize(deskShot), [1600, 900])
const deskBrowser = await launchChromium()
const deskPage = await (await deskBrowser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage()
deskPage.on('pageerror', error => errors.push(error.message))
// The render is grey: every sampled pixel has equal red, green and blue, and there are many greys.
await deskPage.goto(pathToFileURL(deskShot).href)
const greys = await deskPage.evaluate(async () => {
  const image = document.querySelector('img')
  await image.decode()
  const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight })
  const draw = canvas.getContext('2d')
  draw.drawImage(image, 0, 0)
  const { data } = draw.getImageData(0, 0, canvas.width, canvas.height)
  const levels = new Set()
  let coloured = 0
  for (let index = 0; index < data.length; index += 4 * 97) {
    if (Math.abs(data[index] - data[index + 1]) > 2 || Math.abs(data[index + 1] - data[index + 2]) > 2) coloured++
    levels.add(data[index])
  }
  return { levels: levels.size, coloured }
})
assert.ok(greys.coloured === 0 && greys.levels > 20, `the render is not a grey scene: ${JSON.stringify(greys)}`)
await deskPage.goto(pathToFileURL(join(deskDir, 'round-1.html')).href)
await deskPage.waitForSelector('body[data-ready="true"]')
await deskPage.keyboard.press('c')
const laptop = await deskPage.evaluate(() => {
  const frame = document.getElementById('screen')
  const box = frame.contentDocument.querySelector('#laptop path').getBoundingClientRect()
  const outer = frame.getBoundingClientRect()
  const scale = outer.width / frame.offsetWidth
  return [outer.x + (box.x + box.width / 2) * scale, outer.y + (box.y + box.height * 0.75) * scale]
})
await deskPage.mouse.click(...laptop)
await deskPage.locator('#note-text').waitFor()
assert.equal(await deskPage.locator('#note-target').textContent(), '#laptop, labelled "laptop, open, screen to camera"')
if (shotsDir) await deskPage.screenshot({ path: join(shotsDir, 'studio-scene.png') })
await deskBrowser.close()
const scene = JSON.parse(readFileSync(join(here, 'scene/A-desk.scene.json'), 'utf8'))
const badScenes = {
  'colour': [{ ...scene, objects: [...scene.objects, { id: 'plant', label: 'plant', shape: 'sphere', size: [0.2], color: '#00ff00' }] }, '"color" is not a scene field'],
  'shape': [{ ...scene, objects: [{ id: 'chair', label: 'chair', shape: 'chair', size: [1] }] }, '"shape" is one of box, plane, sphere, cylinder, cone'],
  'unseen': [{ ...scene, objects: [...scene.objects, { id: 'poster', label: 'poster', shape: 'box', size: [0.5, 0.7, 0.01], position: [0, 1, 6] }] }, '#poster: the camera does not see it'],
}
for (const [name, [content, expected]] of Object.entries(badScenes)) {
  mkdirSync(join(deskDir, name), { recursive: true })
  writeFileSync(join(deskDir, name, 'A-desk.scene.json'), JSON.stringify(content))
  const result = run('round.mjs', `.blockout/desk/${name}`)
  assert.equal(result.code, 1, `round.mjs built a scene with fault "${name}"`)
  assert.ok(result.out.includes(expected), `scene fault "${name}": expected "${expected}" in:\n${result.out}`)
}
const deskExported = run('export.mjs', '.blockout/desk/round-1')
assert.equal(deskExported.code, 0, deskExported.out)
assert.deepEqual(pngSize(join(deskDir, 'final/A-desk.png')), [1600, 900])
await checkClean(join(deskDir, '.build/round-1/A-desk.svg'), join(deskDir, 'final/A-desk.png'), join(deskDir, 'final/A-desk.clean.png'))
const deskLayout = readFileSync(join(deskDir, 'final/layout.md'), 'utf8')
assert.ok(deskLayout.indexOf('- floor,') < deskLayout.indexOf('- desk,') && deskLayout.indexOf('- desk,') < deskLayout.indexOf('- mug,'), `scene regions run back to front:\n${deskLayout}`)
assert.deepEqual(errors, [], 'no page errors')
console.log(`ok  3D scene: a grey render in ${greys.levels} greys, a pin on #laptop, faults ${Object.keys(badScenes).join(', ')} refused, exported with a clean PNG\n\n----- layout.md -----\n${deskLayout}----- end -----\n`)

console.log('all checks passed')
