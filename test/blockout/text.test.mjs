// Text layers: the headline, caption, call to action and logo the agent sets over a generated image,
// never through the image model. compose.mjs draws a text file over a result in Chromium at the exact
// size, with one font from a local file and one from a mock of Google Fonts, inlined, and checks it: a
// field the format lacks, a region the blockout lacks, overflow, the line count, contrast against the
// pixels under the words, the shade that raises it, a busy image, a missing or stretched logo and a
// missing font. Each screen of a variant has its own text file in its own regions. round.mjs packs the
// composed images and warns when one is missing or old. Then the studio: With text by key T, by the
// switch and from its own card above the Results, which do not count it, at the exact size, notes on
// it and their message, Download, both themes
// in tokens only, the phone layout, the round list, the top bar from 1920 to 820 px with the round
// switcher and With text, and Final's message; export.mjs writes the
// .with-text.png. blockout.test.mjs runs it after generate.test.mjs; it also runs on its own.
// Run: node test/blockout/text.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { download, here, pngSize, repo, shotsDir } from './helpers.mjs'

const scripts = resolve(here, '../../skills/blockout/scripts')
const folder = '.blockout/text'
const imageDir = join(repo, folder)
const generatedDir = join(imageDir, 'generated')
const TALL = 'A-poster--1080x1350'
const STORY = 'A-poster--1080x1920'
const RESULT = (label, n) => `round-1-${label}-${n}.png`
const textPath = label => join(imageDir, 'round-1', `${label}.text.json`)
const composedPath = label => join(imageDir, 'round-1-shots', `${label}.text.png`)
// What compose.mjs's check found, for the studio's Text and logo: each layer's results by id.
const checksOf = label => Object.fromEntries(JSON.parse(readFileSync(join(imageDir, 'round-1-shots', `${label}.text.check.json`), 'utf8')).checks.map(check => [check.id, check]))

// The brand: a bold TrueType face of this machine as the local font file, and a small white logo.
const FONT = ['/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/System/Library/Fonts/Supplemental/Verdana Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'].find(existsSync)
assert.ok(FONT, 'a bold TrueType font on this machine, as the brand font of the tests')
mkdirSync(join(repo, 'brand'), { recursive: true })
cpSync(FONT, join(repo, 'brand/test-sans.ttf'))
cpSync(join(here, 'text/logo.svg'), join(repo, 'brand/logo.svg'))
cpSync(join(here, 'text'), join(imageDir, 'round-1'), { recursive: true, filter: source => !source.endsWith('logo.svg') })
writeFileSync(join(imageDir, 'brief.md'), `# Clock-in poster

Output: 1080x1350, 1080x1920
Medium: SVG

Text: headline "Clock in with one tap", caption "Every shift, on time", call to action "Start free", set later.
Logo: the white logo, brand/logo.svg, placed later.
Brand: night #182830, white text. Test Sans for the headline and caption.

Style: A flat vector illustration of a coffee cup and a clock in the morning.

- round-1: Headline on top, caption over the photo, logo at the bottom left.
`)

// A mock of Google Fonts: Mock Sans at 700, the same face again, and nothing else.
const fontRequests = []
const fonts = createServer((request, response) => {
  fontRequests.push({ url: request.url, agent: request.headers['user-agent'] ?? '' })
  const url = new URL(request.url, 'http://fonts')
  if (url.pathname === '/css2' && url.searchParams.get('family') === 'Mock Sans:wght@700') {
    response.writeHead(200, { 'Content-Type': 'text/css' })
    response.end(`/* latin */\n@font-face {\n  font-family: 'Mock Sans';\n  font-style: normal;\n  font-weight: 700;\n  font-display: block;\n  src: url(http://127.0.0.1:${fonts.address().port}/s/mock-sans.ttf) format('truetype');\n}\n`)
  }
  else if (url.pathname === '/s/mock-sans.ttf') {
    response.writeHead(200, { 'Content-Type': 'font/ttf' })
    response.end(readFileSync(FONT))
  }
  else {
    response.writeHead(400)
    response.end('no such font')
  }
})
await new Promise(done => fonts.listen(0, '127.0.0.1', done))
const fontCache = mkdtempSync(join(tmpdir(), 'blockout-fonts-'))
const env = { BLOCKOUT_FONTS_BASE: `http://127.0.0.1:${fonts.address().port}`, BLOCKOUT_FONT_CACHE: fontCache }

// The scripts run as children while the mock answers in this process, so they run async.
function node(script, ...args) {
  const child = spawn(process.execPath, [join(scripts, script), ...args], { cwd: repo, env: { ...process.env, ...env } })
  let out = ''
  child.stdout.on('data', (chunk) => { out += chunk })
  child.stderr.on('data', (chunk) => { out += chunk })
  return new Promise(done => child.on('close', code => done({ code, out })))
}
const compose = (...args) => node('compose.mjs', folder, '--round', '1', '--variant', 'A-poster', ...args)

const built = await node('round.mjs', `${folder}/round-1`)
assert.equal(built.code, 0, built.out)

// The results the model drew: light at the top, where white words fail; black and white stripes in the
// middle, a busy image; dark at the bottom. Smaller than the output, as a model sends them. Result 2 of
// the 4:5 screen is newer and dark all over.
const browser = await launchChromium()
const painter = await browser.newPage()
const paint = (width, height, plain) => painter.evaluate(([width, height, plain]) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const draw = canvas.getContext('2d')
  draw.fillStyle = '#182830'
  draw.fillRect(0, 0, width, height)
  if (!plain) {
    draw.fillStyle = '#eae3d2'
    draw.fillRect(0, 0, width, Math.round(height * 0.35))
    for (let x = 0; x < width; x += 8) {
      draw.fillStyle = x % 16 ? '#ffffff' : '#000000'
      draw.fillRect(x, Math.round(height * 0.35), 8, Math.round(height * 0.27))
    }
  }
  return canvas.toDataURL('image/png').split(',')[1]
}, [width, height, plain])
mkdirSync(generatedDir, { recursive: true })
async function keep(label, n, [width, height], size, plain = false) {
  const file = RESULT(label, n)
  writeFileSync(join(generatedDir, file), Buffer.from(await paint(width, height, plain), 'base64'))
  writeFileSync(join(generatedDir, file.replace('.png', '.json')), JSON.stringify({ file, round: 'round-1', label, model: 'google/nano-banana-2.1/edit', name: 'Nano Banana 2.1', prompt: 'A bright photo of a cafe counter.', size, parameters: { aspect_ratio: '4:5', resolution: '1k' }, pixels: [width, height], prediction: `prediction-${label}-${n}`, created: new Date(Date.UTC(2026, 11, 6, 9, n)).toISOString(), seconds: 4 }))
}
await keep(TALL, 1, [864, 1080], [1080, 1350])
await keep(TALL, 2, [864, 1080], [1080, 1350], true)
await keep(STORY, 1, [540, 960], [1080, 1920])
await painter.close()

const LAYERS = {
  headline: { id: 'headline', region: '#headline', text: 'Clock in with one tap', font: 'Test Sans', fontFile: 'brand/test-sans.ttf', weight: 700, size: 64, color: '#FFFFFF', lineHeight: 1.05, lines: 2, shade: { kind: 'gradient', color: '#182830', opacity: 0.85 } },
  caption: { id: 'caption', region: '#caption', text: 'Every shift, on time', font: 'Test Sans', fontFile: 'brand/test-sans.ttf', weight: 700, size: 44, color: '#FFFFFF', valign: 'middle', shade: { kind: 'darken', color: '#000000', opacity: 0.9 } },
  cta: { id: 'cta', region: '#cta', text: 'Start free', font: 'Mock Sans', weight: 700, size: 20, color: '#FFFFFF', valign: 'middle' },
  logo: { id: 'logo', region: '#logo', logo: 'brand/logo.svg', valign: 'middle' },
}
const writeText = (label, layers, extra = {}) => writeFileSync(textPath(label), `${JSON.stringify({ ...extra, layers }, null, 2)}\n`)
const layersWith = changes => Object.values(LAYERS).map(layer => ({ ...layer, ...changes[layer.id] }))
const resultOf = label => JSON.parse(readFileSync(textPath(label), 'utf8')).result
const lineOf = (out, id) => out.split('\n').find(line => line.startsWith(`  ${id}: `)) ?? ''
const contrastIn = line => Number(/contrast ([\d.]+):1/.exec(line)?.[1])

// What the text file must say before anything is drawn.
const noScreen = await compose()
assert.equal(noScreen.code, 1)
assert.match(noScreen.out, /^round-1 has no screen A-poster\. Its screens: A-poster--1080x1350, A-poster--1080x1920/, 'A-poster has two sizes, so --screen names one')
const none = await compose('--screen', '1080x1350')
assert.equal(none.code, 1)
assert.match(none.out, /^No text file at \.blockout\/text\/round-1\/A-poster--1080x1350\.text\.json\. Write it first/)
writeText(TALL, [{ ...LAYERS.headline, colour: '#FFFFFF' }, { ...LAYERS.logo, region: '#title' }])
const typo = await compose('--screen', '1080x1350')
assert.equal(typo.code, 1, typo.out)
assert.ok(typo.out.includes('headline: "colour" is not a field; the fields are id, region, text, logo, font, fontFile'), typo.out)
writeText(TALL, [LAYERS.headline, { ...LAYERS.logo, region: '#title' }])
const noRegion = await compose('--screen', '1080x1350')
assert.equal(noRegion.code, 1, noRegion.out)
assert.ok(noRegion.out.includes('logo: the blockout has no region #title; its regions are #photo, #headline, #caption, #cta, #logo'), noRegion.out)
console.log('ok  compose.mjs stops on a screen the round lacks, a missing text file, a field the format lacks ("colour") and a region the blockout lacks, naming the regions it has')

// A good text file: with no result named, the newest; then --result 1, written into the file.
writeText(TALL, Object.values(LAYERS))
const newest = await compose('--screen', '1080x1350')
assert.equal(newest.code, 0, newest.out)
assert.match(newest.out, new RegExp(`^\\.blockout/text/round-1-shots/${TALL}\\.text\\.png  1080 × 1350  over generated/${RESULT(TALL, 2)}  in [\\d.]+ s\\n`))
assert.equal(resultOf(TALL), RESULT(TALL, 2), 'the newest result, written into the text file')
const good = await compose('--screen', '1080x1350', '--result', '1')
assert.equal(good.code, 0, good.out)
assert.equal(resultOf(TALL), RESULT(TALL, 1), '--result 1 is written into the text file, for the studio and Final')
assert.ok(good.out.includes(`over generated/${RESULT(TALL, 1)}`), good.out)
for (const [id, pattern] of Object.entries({
  headline: /^ {2}headline: 1 line of Test Sans 700 at 64 px in #headline, contrast [\d.]+:1 \(needs 3:1\), gradient shade, calm under it$/m,
  caption: /^ {2}caption: 1 line of Test Sans 700 at 44 px in #caption, contrast [\d.]+:1 \(needs 3:1\), darken shade, busy under it$/m,
  cta: /^ {2}cta: 1 line of Mock Sans 700 at 20 px in #cta, contrast [\d.]+:1 \(needs 4\.5:1\), calm under it$/m,
  logo: /^ {2}logo: logo\.svg 60 px high in #logo, calm under it$/m,
})) assert.match(good.out, pattern, `${id}:\n${good.out}`)
assert.match(good.out, /^ {2}calm: the image is busy under caption, \d+% edges, most at the [a-z ]+ of the image; the words may be hard to read\./m, 'a busy image under the caption warns')
assert.ok(!/network:|font:/.test(good.out), good.out)
const goodChecks = checksOf(TALL)
assert.deepEqual(Object.keys(goodChecks), ['headline', 'caption', 'cta', 'logo'], 'the check file has every layer')
assert.deepEqual([goodChecks.headline.fits, goodChecks.headline.lines, goodChecks.headline.needs, goodChecks.caption.calm, goodChecks.cta.needs, goodChecks.logo.logo, goodChecks.logo.contrast], [true, 1, 3, false, 4.5, 'kept', null], JSON.stringify(goodChecks))
assert.ok(goodChecks.headline.contrast >= 3 && goodChecks.cta.contrast >= 4.5, 'the contrast each layer reached')
assert.deepEqual(pngSize(composedPath(TALL)), [1080, 1350], 'the composed image is at the exact output size, though the result is 864 x 1080')
// Mock Sans came from the mock once, asked for as Chrome asks, and is kept inlined in the font cache.
assert.deepEqual(fontRequests.map(request => request.url), ['/css2?family=Mock+Sans:wght@700&display=block', '/s/mock-sans.ttf'], 'Google Fonts is asked once, then the cache answers')
assert.match(fontRequests[0].agent, /Chrome\/\d+/)
assert.match(readFileSync(join(fontCache, 'Mock-Sans-700.css'), 'utf8'), /src: url\(data:font\/ttf;base64,/)

// Where the words are: white pixels in each layer's region, none above the headline's region, and the
// image itself where no layer or shade is.
const look = await browser.newPage()
async function pixels(file, probes) {
  return look.evaluate(async ({ source, probes }) => {
    const image = new Image()
    image.src = source
    await image.decode()
    const draw = new OffscreenCanvas(image.width, image.height).getContext('2d')
    draw.drawImage(image, 0, 0)
    const { data, width } = draw.getImageData(0, 0, image.width, image.height)
    const at = ([x, y]) => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 3)]
    const whites = ([left, top, right, bottom]) => {
      let count = 0
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const [r, g, b] = at([x, y])
          if (r > 245 && g > 245 && b > 245) count++
        }
      }
      return count
    }
    return { points: probes.points.map(at), whites: probes.boxes.map(whites), size: [image.width, image.height] }
  }, { source: `data:image/png;base64,${readFileSync(file).toString('base64')}`, probes })
}
const tall = await pixels(composedPath(TALL), { points: [[1000, 1000]], boxes: [[60, 70, 1020, 370], [60, 520, 1020, 720], [60, 1080, 660, 1190], [60, 1250, 360, 1310], [700, 1000, 1080, 1350]] })
assert.deepEqual(tall.points[0], [24, 40, 48], 'away from the layers the image is as the model drew it')
const [inHeadline, inCaption, inCta, inLogo, nowhere] = tall.whites
assert.ok(inHeadline > 3000 && inCta > 150 && inLogo > 1000 && nowhere === 0, `white words in each region and nowhere else: ${tall.whites}`)
assert.ok(inCaption > 1000, 'the caption over the stripes, its shade under it')
console.log(`ok  compose.mjs sets a text file over the newest result, then over result 1 with --result 1, written into the file; the PNG is 1080 x 1350 from an 864 x 1080 result, the words in their regions, the image untouched elsewhere; a local font file and Mock Sans fetched once from Google Fonts, inlined; the caption over stripes warns:\n    ${good.out.trim().split('\n').join('\n    ')}`)

// Contrast: white words on the light top fail without their shade, with a shade that would reach the
// minimum; that shade passes, and the brand's gradient raises the contrast further.
writeText(TALL, layersWith({ headline: { shade: undefined } }), { result: RESULT(TALL, 1) })
const bare = await compose('--screen', '1080x1350')
assert.equal(bare.code, 1, bare.out)
const failed = /^ {2}contrast: headline is ([\d.]+):1 against the image under it, and needs 3:1 at 64 px\. Add a shade, such as (\{.*?\}), which reaches ([\d.]+):1/m.exec(bare.out)
assert.ok(failed, bare.out)
const suggested = JSON.parse(failed[2])
assert.deepEqual(Object.keys(suggested), ['kind', 'color', 'opacity'])
assert.equal(suggested.color, '#000000', 'black under white words when the layer has no shade colour')
writeText(TALL, layersWith({ headline: { shade: suggested } }), { result: RESULT(TALL, 1) })
const fixed = await compose('--screen', '1080x1350')
assert.equal(fixed.code, 0, fixed.out)
const [without, withSuggested, withBrand] = [Number(failed[1]), contrastIn(lineOf(fixed.out, 'headline')), contrastIn(lineOf(good.out, 'headline'))]
assert.ok(without < 3 && withSuggested >= 3 && withBrand > withSuggested, `the shade raises the contrast: ${without}:1 bare, ${withSuggested}:1 with the suggested shade, ${withBrand}:1 with the brand's`)
writeText(TALL, layersWith({ cta: { region: '#caption' } }).filter(layer => layer.id !== 'caption'), { result: RESULT(TALL, 1) })
const smallOnStripes = await compose('--screen', '1080x1350')
assert.match(smallOnStripes.out, /^ {2}contrast: cta is [\d.]+:1 against the image under it, and needs 4\.5:1 at 20 px\./m, 'text of 24 px or less needs 4.5:1')
console.log(`ok  contrast: the headline is ${without}:1 on the light top without a shade, which fails; the suggested ${JSON.stringify(suggested)} reaches ${withSuggested}:1 and the brand's gradient ${withBrand}:1; 20 px text needs 4.5:1:\n    ${failed[0].trim()}`)

// Overflow, the line count, the logo and the fonts.
writeText(TALL, layersWith({ headline: { size: 200 }, logo: { logo: 'brand/missing.svg' }, cta: { font: 'Nope Sans' } }), { result: RESULT(TALL, 1) })
const broken = await compose('--screen', '1080x1350')
assert.equal(broken.code, 1, broken.out)
for (const part of [
  /^ {2}overflow: headline runs past #headline, \d+ px below it\. Make it smaller or shorter, or give it a larger region$/m,
  /^ {2}lines: headline sets on \d+ lines at 200 px; it takes 2\. Make it smaller or shorter$/m,
  /^ {2}logo: no file at brand\/missing\.svg, the logo of logo$/m,
  /^ {2}font: Google Fonts has no Nope Sans at weight 700 \(it answered 400\)\. Give the font's file in fontFile$/m,
  /^Not ready: fix the 4 problems above in \.blockout\/text\/round-1\/A-poster--1080x1350\.text\.json, then compose again\.$/m,
]) assert.match(broken.out, part)
assert.deepEqual([checksOf(TALL).headline.fits, checksOf(TALL).headline.lines > checksOf(TALL).headline.takes, checksOf(TALL).logo.logo], [false, true, 'missing'], 'the check file says what failed')
writeText(TALL, layersWith({ headline: { text: 'Clock in with one tap, every shift, on time', lines: 1 }, logo: { width: 300, height: 60 }, caption: { fontFile: 'brand/none.ttf' } }), { result: RESULT(TALL, 1) })
const stretched = await compose('--screen', '1080x1350')
assert.equal(stretched.code, 1, stretched.out)
for (const part of [
  /^ {2}lines: headline sets on 2 lines at 64 px; it takes 1\./m,
  /^ {2}logo: logo is drawn 300 × 60, which stretches brand\/logo\.svg from its own shape, 200 × 60\. Give its height only$/m,
  /^ {2}font: no file at brand\/none\.ttf, the fontFile of caption$/m,
]) assert.match(stretched.out, part)
assert.ok(!/overflow:/.test(stretched.out), 'two lines fit the region')
assert.equal(checksOf(TALL).logo.logo, 'stretched')
console.log(`ok  the checks fire: overflow, the line count, a missing and a stretched logo, a missing font file and a family Google Fonts lacks:\n    ${[...broken.out.split('\n').filter(line => /^ {2}(overflow|lines|logo|font):/.test(line)), ...stretched.out.split('\n').filter(line => /^ {2}(lines|logo|font):/.test(line))].map(line => line.trim()).join('\n    ')}`)

// Each size has its own text file, set in that screen's own regions. round.mjs warns while one has no
// composed image, and when a text file changed after its image.
writeText(TALL, Object.values(LAYERS), { result: RESULT(TALL, 1) })
assert.equal((await compose('--screen', '1080x1350')).code, 0)
writeText(STORY, Object.values(LAYERS))
const missing = await node('round.mjs', `${folder}/round-1`)
assert.ok(missing.out.includes(`text: ${STORY}.text.json has no composed image yet, so the studio has no With text for ${STORY}. Run compose.mjs`), missing.out)
const story = await compose('--screen', '1080x1920')
assert.equal(story.code, 0, story.out)
assert.deepEqual(pngSize(composedPath(STORY)), [1080, 1920])
const tallStory = await pixels(composedPath(STORY), { points: [], boxes: [[60, 0, 1020, 150], [60, 160, 1020, 560], [60, 1800, 360, 1870]] })
assert.ok(tallStory.whites[0] === 0 && tallStory.whites[1] > 3000 && tallStory.whites[2] > 1000, `the 9:16 headline and logo sit in that screen's regions: ${tallStory.whites}`)
const later = Date.now() / 1000 + 5
utimesSync(textPath(STORY), later, later)
const stale = await node('round.mjs', `${folder}/round-1`)
assert.ok(stale.out.includes(`text: ${STORY}.text.json changed after ${STORY}.text.png was composed. Run compose.mjs again`), stale.out)
writeFileSync(textPath(STORY), readFileSync(textPath(STORY)))
assert.equal((await compose('--screen', '1080x1920')).code, 0)
const rebuilt = await node('round.mjs', `${folder}/round-1`)
assert.equal(rebuilt.code, 0, rebuilt.out)
assert.ok(!rebuilt.out.includes('text:'), rebuilt.out)
const packed = JSON.parse(/^const GENERATED = (.*);$/m.exec(readFileSync(join(imageDir, 'round-1.html'), 'utf8'))[1]).texts
assert.deepEqual(Object.keys(packed), [TALL, STORY])
// Each layer's words, font, colour and logo, and what the check found, for the studio's Text and logo.
const font = (family, size) => ({ family, weight: 700, size })
assert.deepEqual({ ...packed[TALL], checks: packed[TALL].checks.map(check => check.id), src: packed[TALL].src.slice(0, 22) }, { file: `round-1/${TALL}.text.json`, png: `round-1-shots/${TALL}.text.png`, result: RESULT(TALL, 1), layers: [
  { id: 'headline', region: 'headline', text: 'Clock in with one tap', font: font('Test Sans', 64), color: '#FFFFFF', logo: null },
  { id: 'caption', region: 'caption', text: 'Every shift, on time', font: font('Test Sans', 44), color: '#FFFFFF', logo: null },
  { id: 'cta', region: 'cta', text: 'Start free', font: font('Mock Sans', 20), color: '#FFFFFF', logo: null },
  { id: 'logo', region: 'logo', text: null, font: null, color: null, logo: { file: 'logo.svg', height: null } },
], checks: ['headline', 'caption', 'cta', 'logo'], src: 'data:image/png;base64,' })
console.log('ok  each size has its own text file in its own regions; round.mjs warns while one has no composed image or is older than its file, and packs both into the round file')

// The studio: With text by key T, by the switch and from its card, at the exact size.
const errors = []
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] })
const page = await context.newPage()
page.on('pageerror', error => errors.push(error.message))
page.on('console', message => message.type() === 'error' && errors.push(message.text()))
const roundUrl = pathToFileURL(join(imageDir, 'round-1.html')).href
await page.goto(roundUrl)
await page.waitForSelector('body[data-ready="true"]')
const state = () => page.evaluate(() => ({
  text: document.body.dataset.text,
  result: document.body.dataset.result,
  file: document.getElementById('result-image').dataset.file ?? null,
  pressed: [...document.querySelectorAll('#result-switch button')].map(button => `${button.textContent.replace(/[BT]$/, '')} ${button.getAttribute('aria-pressed')}`),
}))
assert.equal(await page.locator('#show-text').isVisible(), true, 'a screen with a text layer has With text in the switch')
assert.deepEqual([await page.locator('#stepper li[aria-current]').textContent(), await page.locator('#step-now').textContent()], ['Text and logo', 'Check the words and the logo, and add notes on them, or export it.'], 'the step bar: a round with a text layer')
assert.deepEqual([await page.locator('#step-primary .label').textContent(), await page.locator('#step-primary kbd').textContent()], ['Export', 'F'], 'Export, key F, at Text and logo alone')
assert.deepEqual(await state(), { text: 'shown', result: 'shown', file: `round-1-shots/${TALL}.text.png`, pressed: ['Blockout false', 'Result false', 'With text true'] }, 'Text and logo opens on With text')
// The Image panel leads with the text layer; the picture's prompt, Generate and Results fold under it.
assert.deepEqual(await page.evaluate(() => [...document.getElementById('image-scroll').children].filter(child => child.checkVisibility()).map(child => child.id)), ['text-layer', 'picture-fold'], 'the text layer, then The picture, folded')
assert.deepEqual(await page.locator('.text-layer-item .prompt-title').allTextContents(), ['Headline', 'Caption', 'Cta', 'Logo'])
await page.click('#picture-fold')
// With text sits apart, above Results and under its own title: it is a result with the agent's text
// over it, not an image the model made, so Results · 2 heads the two results alone. The titles, the
// cards and what a screen reader hears agree.
const imagePanel = await page.evaluate(() => {
  const [withText, results] = ['text-result', 'results-head'].map(id => document.getElementById(id).getBoundingClientRect())
  return {
    order: withText.bottom <= results.top,
    count: Number(document.getElementById('results-count').textContent),
    cards: document.querySelectorAll('#results .result-card').length,
    card: [...document.querySelectorAll('#text-result .text-card :is(.result-model, .result-when)')].map(line => line.textContent),
  }
})
assert.deepEqual(imagePanel, { order: true, count: 2, cards: 2, card: ['Headline, caption, cta, logo', 'Over Result 1'] }, 'With text above Results, which count and show the two results')
const spoken = (await page.locator('#results-panel').ariaSnapshot()).split('\n').filter(line => /^- (heading|button "(With|Result))/.test(line)).map(line => line.replace(/, \d\d:\d\d[^"]*"/, '"').replace(/: .*$/, ''))
assert.deepEqual(spoken, [
  '- heading "With text" [level=2]',
  '- button "With text, headline, caption, cta, logo over Result 1" [pressed]',
  '- heading "Results 2" [level=2]',
  '- button "Result 2, Nano Banana 2.1"',
  '- button "Result 1, Nano Banana 2.1"',
], 'a screen reader hears With text, then Results 2 and its two results')
await page.keyboard.press('t')
assert.deepEqual(await state(), { text: 'hidden', result: 'shown', file: RESULT(TALL, 1), pressed: ['Blockout false', 'Result true', 'With text false'] }, 'T leaves the result With text was set over')
await page.keyboard.press('t')
assert.deepEqual(await state(), { text: 'shown', result: 'shown', file: `round-1-shots/${TALL}.text.png`, pressed: ['Blockout false', 'Result false', 'With text true'] }, 'key T shows With text')
assert.match(page.url(), /&k=text&w=text&r=1$/, 'the address keeps With text, the step it was chosen at and the result under it')
assert.deepEqual(await page.locator('#result-image').evaluate(image => [image.naturalWidth, image.naturalHeight]), [1080, 1350])
await page.keyboard.press('z')
assert.deepEqual(await page.locator('#result-image').evaluate(image => [image.getBoundingClientRect().width, image.getBoundingClientRect().height]), [1080, 1350], 'at actual size it is drawn 1080 x 1350')
await page.keyboard.press('z')
await page.keyboard.press('t')
assert.deepEqual(await state(), { text: 'hidden', result: 'shown', file: RESULT(TALL, 1), pressed: ['Blockout false', 'Result true', 'With text false'] }, 'T again leaves the result it was set over')
await page.click('#show-text')
assert.equal((await state()).text, 'shown', 'the switch shows With text')
await page.click('#show-blockout')
assert.deepEqual(await state(), { text: 'hidden', result: 'hidden', file: `round-1-shots/${TALL}.text.png`, pressed: ['Blockout true', 'Result false', 'With text false'] })
await page.click('#text-result .text-thumb')
assert.equal((await state()).text, 'shown', 'the With text thumb shows it')
assert.deepEqual(await page.locator('#results-panel .result-thumb[aria-pressed="true"]').evaluateAll(thumbs => thumbs.map(thumb => thumb.getAttribute('aria-label'))), ['With text, headline, caption, cta, logo over Result 1'], 'only With text is pressed')
const saved = await download(page, () => page.keyboard.press('s'))
assert.match(saved, /text_round-1_A-poster--1080x1350_text\.png$/)
assert.ok(readFileSync(saved).equals(readFileSync(composedPath(TALL))), 'S saves the composed PNG')
const savedByCard = await download(page, () => page.click('#text-result .text-card .result-save'))
assert.ok(readFileSync(savedByCard).equals(readFileSync(composedPath(TALL))), 'the card\'s download saves the composed PNG')
await page.keyboard.press('?')
assert.equal(await page.locator('#help dd', { hasText: 'With text: show the result with the headline, captions and logo' }).isVisible(), true, '? lists key T')
await page.keyboard.press('Escape')
await page.keyboard.press('ArrowDown')
assert.equal((await state()).file, `round-1-shots/${STORY}.text.png`, 'another size keeps With text, with its own text layer')
await page.keyboard.press('ArrowUp')
await page.keyboard.press('b')
await page.reload()
await page.waitForSelector('body[data-ready="true"]')
assert.equal((await state()).result, 'hidden', 'B sticks through a reload, at the same step')
await page.keyboard.press('t')
await page.reload()
await page.waitForSelector('body[data-ready="true"]')
assert.equal((await state()).text, 'shown', 'a reload keeps With text')
console.log('ok  studio: Text and logo opens on With text, the text layer first in the Image panel; With text sits above Results · 2, under its own title, and a screen reader hears the same; key T, the switch and its thumb show the composed image at 1080 x 1350, T again leaves the result under it; S saves the composed PNG; ? lists T; each size shows its own; a reload keeps the view')

// Notes on With text: a pin names the region and the layer in it, shows on With text only, and the
// message says the note is about the text layer, with the text file to change.
const screenBox = () => page.locator('#screen').boundingBox()
await page.keyboard.press('c')
let box = await screenBox()
await page.mouse.click(box.x + 300 * box.width / 1080, box.y + 200 * box.width / 1080)
await page.locator('#note-text').waitFor()
assert.equal(await page.locator('#note-target').textContent(), '#headline, labelled "headline, 5 words, set later"')
await page.locator('#note-text').fill('Make the headline bigger.')
await page.keyboard.press('Enter')
assert.deepEqual(await page.locator('#notes-list .note-where').allTextContents(), ['A-poster · 1080x1350 · With text'])
assert.equal(await page.locator('#pins .pin').count(), 1)
await page.keyboard.press('Escape')
await page.keyboard.press('t')
assert.equal(await page.locator('#pins .pin').count(), 0, 'a note on the text layer is not on the result')
await page.keyboard.press('b')
assert.equal(await page.locator('#pins .pin').count(), 0, 'nor on the blockout')
await page.locator('#notes-list .note-row').first().click()
assert.equal((await state()).text, 'shown', 'opening the note goes back to With text')
await page.keyboard.press('Escape')
if (shotsDir) await page.screenshot({ path: join(shotsDir, 'text-note.png') })
await page.keyboard.press('ControlOrMeta+Enter')
await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Couldn\'t reach your agent. The message is copied'))
const notesMessage = await page.evaluate(() => navigator.clipboard.readText())
for (const part of [
  `- Pin 1, on the text layer over the generated image ${RESULT(TALL, 1)}: Make the headline bigger.\n  Text layer: ${folder}/round-1/${TALL}.text.json, composed as ${folder}/round-1-shots/${TALL}.text.png. Layer: headline, in #headline.\n  Region: #headline, labelled "headline, 5 words, set later"\n  Box: `,
  'Pins on the text layer are about the headline, captions and logo set over the generated image. Change the text file in place, not the scene, the Style paragraph or the prompt, then compose it again with compose.mjs and build round-1 again.',
  `Next: use the blockout skill, 4. Text and logo. In ${folder}, apply every note above to the text file it names, in place, log each note in brief.md, compose again with compose.mjs and build round-1 again. Do not copy the round or generate again. In your reply, say what you changed for each note.`,
]) assert.ok(notesMessage.includes(part), `the message lacks: ${part}\n${notesMessage}`)
assert.ok(!notesMessage.includes('Pins on the generated image'), 'a text note is not about what the model drew')
console.log(`ok  notes on With text name the region and its layer, show on With text only, and the message says they are about the text layer, with its file and what to change\n\n----- clipboard -----\n${notesMessage}----- end -----\n`)

// Both themes, in tokens only: the pressed With text, its thumb and the round list's text line take
// their colours from the studio's light and dark sets.
for (const theme of ['light', 'dark']) {
  if (await page.evaluate(() => document.documentElement.dataset.theme) !== theme) await page.keyboard.press('l')
  const colours = await page.evaluate(async () => {
    const css = (element, property) => getComputedStyle(element)[property]
    const token = (name) => {
      const probe = document.createElement('div')
      probe.style.color = `var(${name})`
      document.body.append(probe)
      const value = getComputedStyle(probe).color
      probe.remove()
      return value
    }
    await Promise.all(document.getAnimations().map(animation => animation.finished))
    const button = document.getElementById('show-text')
    const thumb = document.querySelector('.text-thumb')
    return {
      button: [css(button, 'backgroundColor'), css(button, 'color')],
      buttonTokens: [token('--selected'), token('--selected-text')],
      thumb: [css(thumb.querySelector('img'), 'boxShadow').replace(/ 0px 0px 0px \dpx/g, ''), css(thumb.querySelector('.result-model'), 'color'), css(thumb.querySelector('.result-when'), 'color')],
      thumbTokens: [`${token('--chrome')}, ${token('--accent')}`, token('--text'), token('--text-2')],
    }
  })
  assert.deepEqual(colours.button, colours.buttonTokens, `${theme}: the pressed With text is --selected with --selected-text`)
  assert.deepEqual(colours.thumb, colours.thumbTokens, `${theme}: the pressed With text card rings in --accent on --chrome, its text --text and --text-2`)
  if (shotsDir) await page.screenshot({ path: join(shotsDir, `text-with-text-${theme}.png`) })
}
console.log('ok  light and dark: the pressed With text and its thumb take their colours from the light and dark sets')

// Export: the confirm lists the files it writes, the picture with its words first, and the message
// lists each size's text layer and asks for its .with-text.png.
await page.keyboard.press('f')
assert.deepEqual([await page.locator('#final-title').textContent(), await page.locator('#final-next').textContent(), await page.locator('#final-confirm').textContent()], ['Export A Poster?', 'Your agent writes these to .blockout/text/final:', 'Export and copy'])
assert.deepEqual(await page.locator('#final-screens li').allTextContents(), [
  `${TALL}.with-text.png, the picture with its words and logo`, `${TALL}.clean.png, the blockout for the image model`, `${TALL}.png, the blockout with its labels`,
  `${STORY}.with-text.png, the picture with its words and logo`, `${STORY}.clean.png, the blockout for the image model`, `${STORY}.png, the blockout with its labels`,
  'prompt.md and layout.md',
])
if (shotsDir) await page.screenshot({ path: join(shotsDir, 'text-export-confirm.png') })
await page.click('#final-confirm')
await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Couldn\'t reach your agent.'))
const finalMessage = await page.evaluate(() => navigator.clipboard.readText())
for (const part of [
  `Text layer: round-1/${TALL}.text.json, exported as final/${TALL}.with-text.png\nText layer: round-1/${STORY}.text.json, exported as final/${STORY}.with-text.png\n`,
  `Then take A-poster in round-1 as final: run 5. Final (export the clean PNG, the labelled PNG and the prompt), and give the paths. The export also writes final/${TALL}.with-text.png and final/${STORY}.with-text.png, the image with its text layer: give their paths too.`,
]) assert.ok(finalMessage.includes(part), `the Final message lacks: ${part}\n${finalMessage}`)
await context.close()
console.log(`ok  Export lists the files, .with-text.png first, and its message asks for the .with-text.png\n\n----- clipboard -----\n${finalMessage}----- end -----\n`)

// export.mjs writes the image with its text for each size that has a text file, the same image compose
// made, and refuses while a text layer has a problem.
const exported = await node('export.mjs', `${folder}/round-1`, 'A-poster')
assert.equal(exported.code, 0, exported.out)
for (const label of [TALL, STORY]) {
  const file = join(imageDir, 'final', `${label}.with-text.png`)
  assert.ok(exported.out.includes(`${folder}/final/${label}.with-text.png`), exported.out)
  assert.deepEqual(pngSize(file), pngSize(composedPath(label)))
  const [exportedPixels, composedPixels] = await Promise.all([file, composedPath(label)].map(png => look.evaluate(async (source) => {
    const image = new Image()
    image.src = source
    await image.decode()
    const draw = new OffscreenCanvas(image.width, image.height).getContext('2d')
    draw.drawImage(image, 0, 0)
    return [...draw.getImageData(0, 0, image.width, image.height).data.filter((_, at) => at % 997 === 0)]
  }, `data:image/png;base64,${readFileSync(png).toString('base64')}`)))
  assert.deepEqual(exportedPixels, composedPixels, `final/${label}.with-text.png is the composed image`)
}
writeText(TALL, layersWith({ cta: { size: 300 } }), { result: RESULT(TALL, 1) })
const refused = await node('export.mjs', `${folder}/round-1`, 'A-poster')
assert.equal(refused.code, 1, refused.out)
assert.match(refused.out, new RegExp(`Not exported\\. Fix these, then run verify\\.mjs:\\n[\\s\\S]*${TALL}\\.text\\.json: overflow: cta runs past #cta`))
assert.ok(!existsSync(join(imageDir, 'final', `${STORY}.with-text.png`)), 'a refused export leaves no PNG')
writeText(TALL, Object.values(LAYERS), { result: RESULT(TALL, 1) })
console.log(`ok  export.mjs writes final/<size>.with-text.png for each size with a text file, the image compose.mjs made, and refuses while a text layer overflows\n    ${exported.out.trim().split('\n').join('\n    ')}`)

// The round list names the text layers of a round. Rounds load only for a browser that is not driven,
// so the test hides that it is.
cpSync(join(here, 'text'), join(imageDir, 'round-2'), { recursive: true, filter: source => !source.endsWith('logo.svg') })
assert.equal((await node('round.mjs', `${folder}/round-2`)).code, 0)
const listing = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await listing.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
const rounds = await listing.newPage()
await rounds.goto(pathToFileURL(join(imageDir, 'round-2.html')).href)
await rounds.waitForSelector('body[data-live="true"]')
await rounds.keyboard.press('r')
const rows = await rounds.locator('#round-menu .round-row').evaluateAll(list => list.map(row => [row.querySelector('.round-row-title').firstChild.textContent, row.querySelector('.round-row-text')?.textContent ?? '']))
assert.deepEqual(rows, [['Round 2', ''], ['Round 1 · Text and logo', 'Text: A Poster · 1080x1350, headline, caption, cta and logo; A Poster · 1080x1920, headline, caption, cta and logo']])
for (const theme of ['light', 'dark']) {
  if (await rounds.evaluate(() => document.documentElement.dataset.theme) !== theme) await rounds.evaluate(() => toggleTheme())
  const [colour, token] = await rounds.evaluate(() => {
    const probe = document.createElement('div')
    probe.style.color = 'var(--text-2)'
    document.body.append(probe)
    return [getComputedStyle(document.querySelector('.round-row-text')).color, getComputedStyle(probe).color]
  })
  assert.equal(colour, token, `${theme}: the round list's text line is --text-2`)
  if (shotsDir) await rounds.screenshot({ path: join(shotsDir, `text-rounds-${theme}.png`) })
}
console.log(`ok  the round list names the text layers a round holds: ${rows[1][1]}`)

// The top bar of a blockout with the round switcher and With text: one row from 1440 px, where a long
// folder name gives way with an ellipsis; narrower it drops key hints and the wordmark, then wraps, and
// nothing ever overlaps. With labels is under Download's ▾.
const bar = await listing.newPage()
await bar.goto(`${roundUrl}#t=1`)
await bar.waitForSelector('body[data-rounds="true"]')
await bar.waitForFunction(() => document.body.dataset.text === 'shown')
const layout = () => bar.evaluate(() => {
  const shown = [...document.querySelectorAll('.topbar button, .topbar .brand-mark, .topbar .brand-name, .topbar .mode-badge, .topbar .screen-name, .topbar .crumb-sep, .topbar .round-keys')].filter(element => element.checkVisibility() && !element.closest('[role="group"][hidden], .generate-menu, .round-menu'))
  const boxes = shown.map(element => [element, element.getBoundingClientRect()])
  const overlaps = []
  for (const [at, [a, boxA]] of boxes.entries()) {
    for (const [b, boxB] of boxes.slice(at + 1)) {
      if (a.contains(b) || b.contains(a)) continue
      if (Math.min(boxA.right, boxB.right) - Math.max(boxA.left, boxB.left) > 0.5 && Math.min(boxA.bottom, boxB.bottom) - Math.max(boxA.top, boxB.top) > 0.5) overlaps.push(`${a.id || a.className} over ${b.id || b.className}`)
    }
  }
  const middles = [...document.querySelector('.topbar').children].map((group) => {
    const box = group.getBoundingClientRect()
    return Math.round(box.top + box.height / 2)
  })
  const name = document.querySelector('.screen-name')
  return { rows: new Set(middles).size, overlaps, sideways: document.scrollingElement.scrollWidth > innerWidth, keys: document.querySelector('#download-clean kbd').checkVisibility(), wordmark: document.querySelector('.brand-name').checkVisibility(), cut: name.scrollWidth > name.clientWidth }
})
const atWidth = async (width) => {
  await bar.setViewportSize({ width, height: 900 })
  return layout()
}
for (const width of [1920, 1440]) assert.deepEqual(await atWidth(width), { rows: 1, overlaps: [], sideways: false, keys: true, wordmark: true, cut: false }, `${width} px: one row, with key hints and the wordmark`)
for (const width of [1439, 1280, 1180]) assert.deepEqual(await atWidth(width), { rows: 1, overlaps: [], sideways: false, keys: false, wordmark: false, cut: false }, `${width} px: one row, without key hints and the wordmark`)
for (const width of [1080, 960, 820]) {
  const narrow = await atWidth(width)
  assert.deepEqual([narrow.rows > 1, narrow.overlaps, narrow.sideways], [true, [], false], `${width} px: the bar wraps, with nothing overlapping`)
}
const folderName = await bar.locator('.screen-name').textContent()
await bar.locator('.screen-name').evaluate((name) => { name.textContent = 'acme-app-spring-launch-hero-for-the-instagram-feed-and-the-story' })
assert.deepEqual(await atWidth(1440), { rows: 1, overlaps: [], sideways: false, keys: true, wordmark: true, cut: true }, 'a long folder name gives way with an ellipsis, and the bar keeps one row')
await bar.locator('.screen-name').evaluate((name, text) => { name.textContent = text }, folderName)
await atWidth(1440)
// Download's ▾: With labels, with its key, the colours of the tokens in both themes; Esc closes it.
await bar.click('#download-more')
assert.deepEqual([await bar.locator('#download-menu').isVisible(), await bar.locator('#download-more').getAttribute('aria-expanded'), await bar.locator('#download-menu').innerText()], [true, 'true', 'Download with labels\n⇧S'])
assert.equal(await bar.evaluate(() => document.activeElement.id), 'download-labels', 'the menu opens with focus on its row')
for (const theme of ['light', 'dark']) {
  if (await bar.evaluate(() => document.documentElement.dataset.theme) !== theme) await bar.evaluate(() => toggleTheme())
  const colours = await bar.evaluate(() => {
    const probe = document.createElement('div')
    document.body.append(probe)
    const token = (name) => {
      probe.style.color = `var(${name})`
      return getComputedStyle(probe).color
    }
    const menu = getComputedStyle(document.getElementById('download-menu'))
    const tokens = [token('--chrome'), token('--line'), token('--text')]
    probe.remove()
    return [[menu.backgroundColor, menu.borderTopColor, getComputedStyle(document.getElementById('download-labels')).color], tokens]
  })
  assert.deepEqual(colours[0], colours[1], `${theme}: the menu is --chrome with a --line border, its row --text`)
  for (const width of shotsDir ? [1440, 1280] : []) {
    await bar.setViewportSize({ width, height: 900 })
    await bar.screenshot({ path: join(shotsDir, `text-topbar-${width}-${theme}.png`), clip: { x: 0, y: 0, width, height: 120 } })
  }
  await bar.setViewportSize({ width: 1440, height: 900 })
}
await bar.keyboard.press('Escape')
assert.deepEqual([await bar.locator('#download-menu').isVisible(), await bar.evaluate(() => document.activeElement.id)], [false, 'download-more'], 'Esc closes it, back on ▾')
const labelled = await download(bar, async () => {
  await bar.click('#download-more')
  await bar.click('#download-labels')
})
assert.equal(basename(labelled), `text_round-1_${TALL}_labels.png`, 'its row downloads the blockout with its labels')
assert.equal(await bar.locator('#download-menu').isVisible(), false, 'and closes the menu')
await listing.close()
console.log('ok  the top bar of a blockout with rounds and With text: one row from 1440 px with key hints, a long folder name cut with an ellipsis; one row down to 1180 px without key hints and the wordmark; wrapped, with nothing overlapping, below; Download\'s ▾ holds With labels, in the tokens of both themes')

// On a phone the switch is not shown: Text and logo opens on With text, the text layer leads the Image
// sheet, and the With text thumb under The picture turns it off and on.
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
for (const theme of ['light', 'dark']) {
  const phoneContext = await browser.newContext({ ...PHONE, colorScheme: theme })
  const phone = await phoneContext.newPage()
  phone.on('pageerror', error => errors.push(error.message))
  await phone.goto(roundUrl)
  await phone.waitForSelector('body[data-ready="true"]')
  const tap = async (selector) => {
    const { x, y, width, height } = await phone.locator(selector).boundingBox()
    await phone.touchscreen.tap(x + width / 2, y + height / 2)
  }
  assert.equal(await phone.locator('#result-switch').isVisible(), false, 'a phone has no switch in its top bar')
  assert.equal(await phone.locator('#step-toggle .label').textContent(), 'Step 3 of 4 · Text and logo', 'the step line: the text layer')
  assert.deepEqual(await phone.locator('#phone-bar .bar-button').evaluateAll(buttons => buttons.filter(button => button.offsetParent).map(button => button.querySelector('.label').textContent)), ['Notes', 'Image', 'Export'], 'Export is the primary')
  assert.equal(await phone.evaluate(() => document.body.dataset.text), 'shown', 'the phone opens Text and logo on With text')
  await tap('#bar-image')
  await phone.waitForFunction(() => document.body.dataset.sheet === 'image')
  assert.equal(await phone.evaluate(() => [...document.getElementById('image-scroll').children].find(child => child.checkVisibility())?.id), 'text-layer', 'the text layer leads the Image sheet')
  await phone.locator('#picture-fold').scrollIntoViewIfNeeded()
  await tap('#picture-fold')
  const thumb = phone.locator('#text-result .text-thumb')
  await thumb.scrollIntoViewIfNeeded()
  assert.ok((await thumb.boundingBox()).height >= 44, 'the thumb is a 44 px target or more')
  await tap('#text-result .text-thumb')
  await phone.waitForFunction(() => document.body.dataset.text === 'hidden')
  await tap('#text-result .text-thumb')
  await phone.waitForFunction(() => document.body.dataset.text === 'shown')
  assert.equal(await phone.evaluate(() => document.getElementById('result-image').dataset.file), `round-1-shots/${TALL}.text.png`)
  await tap('#bar-image')
  await phone.waitForFunction(() => !document.body.dataset.sheet)
  const [scrollWidth, scrolled] = await phone.evaluate(() => [document.scrollingElement.scrollWidth, window.scrollX])
  assert.deepEqual([scrollWidth <= 390, scrolled], [true, 0], `${theme}: no sideways scroll, scrollWidth ${scrollWidth}`)
  const image = await phone.locator('#result-image').boundingBox()
  assert.ok(image.width > 300 && image.x >= 0 && image.x + image.width <= 390, `${theme}: the composed image fits across the phone: ${JSON.stringify(image)}`)
  assert.equal(await phone.evaluate(() => document.documentElement.dataset.theme), theme)
  if (shotsDir) await phone.screenshot({ path: join(shotsDir, `text-phone-${theme}.png`) })
  await phoneContext.close()
}
console.log('ok  phone, light and dark: no switch in the top bar; the With text thumb in the Image sheet, 44 px or more, shows the composed image across the screen with no sideways scroll')

await look.close()
await browser.close()
fonts.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('text layer checks passed')
