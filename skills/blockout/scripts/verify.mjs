import { existsSync, mkdirSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { findChangedAreas, parentRound, saveAreas } from '../../design-loop/scripts/changes.mjs'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { repackChanges } from '../../design-loop/scripts/studio.mjs'
import { readStyle, toolSettingIn } from './prompt.mjs'
import { renderPage } from './page.mjs'
import { blockNetwork, renderSvg } from './render.mjs'
import { hasRatio, mediumCheck, photoInGraphic, readOutputSizes, readRound, shapeInName, variantOf } from './screens.mjs'

const htmlArg = process.argv[2]
if (!htmlArg) {
  console.error(`Usage: node ${process.argv[1]} <round html or folder>, e.g. .blockout/clock-in-post/round-1.html`)
  process.exit(1)
}
// The round's html file or its folder: either names the round.
const roundDir = resolve(process.cwd(), htmlArg).replace(/\.html$/, '')
const htmlFile = `${roundDir}.html`
const imageDir = dirname(htmlFile)
if (!existsSync(htmlFile) || !existsSync(roundDir)) {
  console.error(`Build the round first: no ${relative(process.cwd(), existsSync(htmlFile) ? roundDir : htmlFile)}`)
  process.exit(1)
}
const shotsDir = join(imageDir, `${basename(roundDir)}-shots`)
mkdirSync(shotsDir, { recursive: true })

const problems = []
const warnings = []
const shots = []
const sizeText = ([width, height]) => `${width}x${height}`
const outputs = readOutputSizes(imageDir)
if (!outputs.length) problems.push('brief.md has no "Output: 1080x1350" line, so no size to check the viewBoxes against')

const screens = await readRound(roundDir)
// Files of another kind than the Medium line names fail, with the fix; no Medium line only warns.
const medium = screens.length ? mediumCheck(roundDir, screens) : { problem: null, warning: null }
if (medium.problem) problems.push(medium.problem)
if (medium.warning) warnings.push(medium.warning)
// A Design is the final image, with no prompt: it needs no Style paragraph.
const design = screens.length > 0 && screens.every(screen => screen.kind === 'html')
for (const variant of design ? [] : new Set(screens.map(screen => variantOf(screen.label)))) {
  const style = readStyle(imageDir, variant)
  if (!style) warnings.push(`prompt: brief.md has no Style paragraph, so the prompt for ${variant} opens with a placeholder. Write one: what the image is, its mood, light, medium and brand`)
  const setting = style && toolSettingIn(style)
  if (setting) warnings.push(`prompt: the Style paragraph for ${variant} says "${setting}". The image tool sets the size, ratio and resolution itself, so take them out of the Style paragraph`)
}
const browser = await launchChromium()
const found = new Map()

// Draws one screen on its own at its exact size, when asked into png: an SVG, or a Design's page.
const render = (screen, png) => (screen.kind === 'html' ? renderPage(browser, screen, { png }) : renderSvg(browser, screen, { png }))

// Each screen on its own, at its exact size: the size it states, its regions, its colours, its requests.
for (const screen of screens) {
  const say = line => problems.push(`${screen.label}: ${line}`)
  for (const line of screen.problems) say(line)
  for (const line of screen.warnings) warnings.push(`scene: ${line}  (${screen.label})`)
  for (const line of screen.pageProblems ?? []) say(line)
  if (!screen.file) continue
  if (!screen.size) {
    if (screen.kind !== 'html') say('the svg has no viewBox, so it states no size')
    continue
  }
  const path = join(shotsDir, `${screen.label}.png`)
  const result = await render(screen, path)
  found.set(screen.label, { ...result, size: screen.size })
  shots.push(path)
  if (screen.kind === 'html') {
    checkPageSize(screen, say)
    for (const line of new Set([...result.problems, ...result.requests.map(request => `network: ${request}`)])) say(line)
    for (const line of result.warnings) warnings.push(`${line}  (${screen.label})`)
    if (!result.regions.length && !result.problems.length) say('no regions; give each part of the image data-region="<name>", such as <h1 data-region="headline">')
    continue
  }
  const viewBox = result.attributes?.viewBox?.trim().split(/[\s,]+/).map(Number) ?? []
  if (viewBox[0] !== 0 || viewBox[1] !== 0) say(`the viewBox starts at ${viewBox[0]} ${viewBox[1]}; start it at 0 0`)
  // A screen may take a size the Output line does not list when its file name gives the size or
  // ratio, as a ratio note from the studio makes it, or when it is a 3D scene, whose "size" gives it.
  const named = shapeInName(screen.label)
  if (outputs.length && !named && screen.kind !== 'scene' && !outputs.some(size => sizeText(size) === sizeText(screen.size))) {
    say(`the viewBox is ${sizeText(screen.size)}, but brief.md states Output ${outputs.map(sizeText).join(', ')}. A screen of another size gives it in its file name, as ${variantOf(screen.label)}--${sizeText(screen.size)}`)
  }
  if (named?.size && sizeText(named.size) !== sizeText(screen.size)) say(`the file name says ${sizeText(named.size)}, but the viewBox is ${sizeText(screen.size)}`)
  if (named?.ratio && !hasRatio(screen.size, named.ratio)) say(`the file name says ${named.ratio.join(':')}, but the viewBox is ${sizeText(screen.size)}`)
  for (const side of ['width', 'height']) {
    const stated = result.attributes?.[side]
    const expected = screen.size[side === 'width' ? 0 : 1]
    if (stated && Number.parseFloat(stated) !== expected) say(`the svg's ${side} is ${stated}, but its viewBox makes it ${expected}`)
  }
  for (const line of result.problems) say(line)
  for (const request of result.requests) say(`network: ${request}`)
  for (const line of result.warnings) warnings.push(`${line}  (${screen.label})`)
  if (!result.regions.length && !result.problems.length) say('no regions; each part of the image is a <g id> with a grey box and a label')
}

// A Graphic that asks for a photo, or holds one, is a Photo drawn flat.
const svgRegions = Object.fromEntries(screens.filter(screen => screen.kind === 'svg' && found.has(screen.label)).map(screen => [screen.label, found.get(screen.label).regions]))
problems.push(...photoInGraphic(roundDir, screens, svgRegions))

// A page's size, as it lays itself out, against the Output line or the size or ratio its file name gives.
function checkPageSize(screen, say) {
  const named = shapeInName(screen.label)
  const page = sizeText(screen.size)
  if (named?.size && sizeText(named.size) !== page) say(`the file name says ${sizeText(named.size)}, but the page is ${page}. Give html and body width: ${named.size[0]}px and height: ${named.size[1]}px`)
  else if (named?.ratio && !hasRatio(screen.size, named.ratio)) say(`the file name says ${named.ratio.join(':')}, but the page is ${page}`)
  else if (!named && outputs.length && !outputs.some(size => sizeText(size) === page)) say(`the page is ${page}, but brief.md states Output ${outputs.map(sizeText).join(', ')}. Give html and body margin: 0 and the width and height in px, such as width: ${outputs[0][0]}px; height: ${outputs[0][1]}px, or name another size in the file name, as ${variantOf(screen.label)}--${page}`)
}

// Each image against the same one in the round this one came from, before the studio opens, so the
// boxes are in the built file it checks. The parent's images are drawn again now, so only what the
// round changed shows, not a change of the renderer since. A ratio change makes all of it changed.
let changesLine = null
const from = parentRound(roundDir)
if (from) {
  const shotName = ({ label }) => `${label}.png`
  const parentShotsDir = join(imageDir, '.build', from, 'shots')
  mkdirSync(parentShotsDir, { recursive: true })
  for (const screen of await readRound(join(imageDir, from))) {
    if (screen.file && screen.size) await render(screen, join(parentShotsDir, shotName(screen)))
  }
  const taken = [...found.keys()].map(label => ({ label, device: 'image', file: join(shotsDir, shotName({ label })) }))
  const areas = await findChangedAreas(browser, { shots: taken, parentShotsDir, shotName })
  saveAreas(roundDir, from, areas)
  const packed = repackChanges(imageDir, basename(roundDir))
  const changed = Object.entries(areas).filter(([, { image }]) => image.length).map(([label, { image }]) => `${label} (${image[0].why ?? `${image.length} ${image.length === 1 ? 'area' : 'areas'}`})`)
  changesLine = `changes since ${from}: ${changed.join(', ') || 'none'}${packed ? '' : `. ${basename(htmlFile)} is older than Show changes; build it again with round.mjs`}`
}

// The studio: every screen at its own size, and a pin on every region names that region.
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
const fileUrl = pathToFileURL(htmlFile).href
const studioRequests = await blockNetwork(context, [fileUrl])
const page = await context.newPage()
page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') problems.push(`studio: console.${message.type()}: ${message.text().slice(0, 300)}`)
})
page.on('pageerror', error => problems.push(`studio: page error: ${error.message.slice(0, 300)}`))
await page.goto(fileUrl)
let ready = true
try {
  await page.waitForSelector('body[data-ready="true"]', { timeout: 20000 })
}
catch {
  ready = false
  problems.push('studio: the round never loaded (rebuild it with round.mjs)')
}

// Waits until the screen has handled every message the studio sent it, such as a switch to another SVG.
const settle = () => page.evaluate(() => new Promise((done) => {
  const screenWindow = document.getElementById('screen').contentWindow
  screenWindow.addEventListener('message', function onPing(event) {
    if (event.data !== 'verify:settle') return
    screenWindow.removeEventListener('message', onPing)
    done()
  })
  screenWindow.postMessage('verify:settle', '*')
}))

async function checkPins(label, result) {
  const say = line => problems.push(`${label}: studio: ${line}`)
  const box = await page.locator('#screen').boundingBox()
  const scale = box.width / found.get(label).size[0]
  // The note names a page's region by its data-region and words, an SVG's by its id and label.
  const named = region => (design ? `data-region="${region.id}"${region.label ? `, saying "${region.label.slice(0, 60)}` : ''}` : `#${region.id}, labelled "${region.label.slice(0, 60)}`)
  const targets = result.regions.filter(region => region.point).map(region => ({ point: region.point, expected: named(region) }))
  if (result.emptyPoint) targets.push({ point: result.emptyPoint, expected: 'Whole image' })
  if (await page.evaluate(() => document.body.dataset.annotate) !== 'true') await page.keyboard.press('c')
  for (const { point, expected } of targets) {
    await page.mouse.click(box.x + point[0] * scale, box.y + point[1] * scale)
    try {
      await page.locator('#note-text').waitFor({ timeout: 3000 })
    }
    catch {
      say(`a click meant for ${expected} opened no note`)
      continue
    }
    const named = (await page.locator('#note-target').textContent()).trim()
    if (!named.startsWith(expected)) say(`a pin meant for ${expected} names ${named || 'nothing'}`)
    await page.keyboard.press('Escape')
  }
  await page.keyboard.press('Escape')
  if (await page.locator('#pins .pin').count()) say('Esc left a pin behind')
}

const variantButtons = page.locator('[data-design-variants] button[data-index]')
const screenButtons = page.locator('[data-design-screens] button')
const studied = new Set()
for (let variant = 0; ready && variant < await variantButtons.count(); variant++) {
  await variantButtons.nth(variant).click()
  const count = await page.evaluate(() => document.body.dataset.screens === 'true') ? await screenButtons.count() : 0
  for (let index = 0; index < Math.max(count, 1); index++) {
    if (count) await screenButtons.nth(index).click()
    await settle()
    const label = await page.evaluate(() => document.body.dataset.variant)
    studied.add(label)
    const result = found.get(label)
    if (!result) continue
    const drawn = await page.evaluate(() => [document.getElementById('screen').offsetWidth, document.getElementById('screen').offsetHeight])
    if (sizeText(drawn) !== sizeText(result.size)) problems.push(`${label}: studio: shown at ${sizeText(drawn)}, not ${sizeText(result.size)}`)
    await checkPins(label, result)
  }
}
for (const screen of screens) {
  if (ready && !studied.has(screen.label)) problems.push(`${screen.label}: studio: not in the round; rebuild it with round.mjs`)
}
for (const request of studioRequests) problems.push(`studio: network: ${request}`)
await browser.close()

console.log(shots.join('\n'))
const regionCount = [...found.values()].reduce((sum, result) => sum + result.regions.length, 0)
console.log(`screens: ${screens.length}  regions: ${regionCount}  problems: ${problems.length}  warnings: ${warnings.length}`)
if (changesLine) console.log(changesLine)
for (const line of problems) console.log(`  ${line}`)
for (const line of warnings) console.log(`  ${line}`)
process.exit(problems.length || !screens.length ? 1 : 0)
