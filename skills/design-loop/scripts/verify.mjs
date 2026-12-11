import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { findChangedAreas, parentRound, saveAreas, saveNowAreas } from './changes.mjs'
import { launchChromium } from './chromium.mjs'
import { isImprove, NOW, nowLabelFor, nowPaths, nowPictures, writeInfo } from './improve.mjs'
import { repackChanges, repackImprove } from './studio.mjs'

const htmlArg = process.argv[2]
if (!htmlArg) {
  console.error(`Usage: node ${process.argv[1]} <round html>, e.g. .design-lab/settings/round-1.html`)
  process.exit(1)
}

const htmlFile = resolve(process.cwd(), htmlArg)
const fileUrl = pathToFileURL(htmlFile).href
const designDir = dirname(htmlFile)
const round = basename(htmlFile, '.html')
// In Improve mode now.html's pictures are Now's, taken once into now/render and frozen there: a later
// check of now.html takes its pictures in a scratch folder and leaves Now's as they are.
const improve = isImprove(designDir)
const frozenNow = round === NOW ? nowPictures(designDir) : null
const shotsDir = round === NOW ? (frozenNow ? mkdtempSync(join(tmpdir(), 'design-loop-now-')) : nowPaths(designDir).render) : join(designDir, `${round}-shots`)
mkdirSync(shotsDir, { recursive: true })
const shotName = ({ device, label }) => `${device}-${label.trim().replace(/[^\w.-]+/g, '_')}.png`

const problems = []
const shots = []
// { label, device, file } for each shot, to compare with the round this one came from.
const taken = []
const slop = new Map()
const layout = new Map()

// Runs inside the screen. The 4 tells of references/ui-slop.md that computed styles can show.
function findSlop() {
  const found = []
  const describe = (element) => {
    const text = (element.innerText || element.textContent || '').trim().replace(/\s+/g, ' ')
    const classes = typeof element.className === 'string' ? element.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : []
    return element.tagName.toLowerCase() + classes.map(name => `.${name}`).join('') + (text ? ` "${text.slice(0, 50)}${text.length > 50 ? '…' : ''}"` : '')
  }
  const shown = (style, box) => box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none'
  const alpha = (color) => {
    if (color === 'transparent') return 0
    const slash = color.match(/\/\s*([\d.]+)(%?)\s*\)$/)
    if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1)
    const rgba = color.match(/^rgba\((?:[^,]+,){3}\s*([\d.]+)\)$/)
    return rgba ? Number(rgba[1]) : 1
  }
  for (const element of document.body.querySelectorAll('*')) {
    const style = getComputedStyle(element)
    const box = element.getBoundingClientRect()
    if (!shown(style, box)) continue
    for (const [side, opposite] of [['left', 'right'], ['right', 'left']]) {
      const width = Number.parseFloat(style.getPropertyValue(`border-${side}-width`))
      const oppositeWidth = Number.parseFloat(style.getPropertyValue(`border-${opposite}-width`))
      const visible = style.getPropertyValue(`border-${side}-style`) !== 'none' && alpha(style.getPropertyValue(`border-${side}-color`)) > 0
      if (visible && width >= 2 && width > oppositeWidth && box.width >= 40 && box.height >= 24) found.push(`side stripe (${width}px ${side} border) on ${describe(element)}`)
    }
    const clip = `${style.getPropertyValue('background-clip')} ${style.getPropertyValue('-webkit-background-clip')}`
    if (clip.includes('text') && style.backgroundImage.includes('gradient')) found.push(`gradient text on ${describe(element)}`)
    const backdrop = `${style.getPropertyValue('backdrop-filter')} ${style.getPropertyValue('-webkit-backdrop-filter')}`
    // A see-through panel in the page flow. Sticky bars and modal overlays have content behind them, so blur is fair there.
    const seeThrough = alpha(style.backgroundColor) > 0.05 && alpha(style.backgroundColor) < 0.85
    const floating = style.position === 'fixed' || style.position === 'sticky'
    if (backdrop.includes('blur') && seeThrough && !floating) found.push(`frosted glass on ${describe(element)}`)
  }
  const emoji = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F/u
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement
    if (parent && emoji.test(node.data) && shown(getComputedStyle(parent), parent.getBoundingClientRect())) found.push(`emoji as icon in ${describe(parent)}`)
  }
  return found
}

// Runs inside the screen, at each device. Layout faults a person sees at once: text squeezed to
// one word a line, a label cut down to a few letters, a page wider than the device.
function findLayout() {
  const found = []
  const describe = (element) => {
    const text = (element.innerText || element.textContent || '').trim().replace(/\s+/g, ' ')
    return element.tagName.toLowerCase() + (text ? ` "${text.slice(0, 50)}${text.length > 50 ? '…' : ''}"` : '')
  }
  const root = document.documentElement
  if (root.scrollWidth > window.innerWidth + 1) found.push(`the page is ${root.scrollWidth - window.innerWidth}px wider than the screen`)
  const squeezed = new Set()
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const words = node.data.trim().split(/\s+/).filter(Boolean).length
    const parent = node.parentElement
    if (words < 3 || !parent || squeezed.has(parent)) continue
    const range = document.createRange()
    range.selectNodeContents(node)
    const lines = new Set([...range.getClientRects()].filter(rect => rect.width > 0).map(rect => Math.round(rect.top))).size
    if (lines >= 3 && words / lines < 1.5) {
      squeezed.add(parent)
      found.push(`text squeezed to one word a line in ${describe(parent)}`)
    }
  }
  for (const element of document.body.querySelectorAll('*')) {
    const style = getComputedStyle(element)
    if (style.textOverflow !== 'ellipsis' || element.scrollWidth <= element.clientWidth + 1 || !element.clientWidth) continue
    if (element.clientWidth < 3 * Number.parseFloat(style.fontSize)) found.push(`label cut to a few letters in ${describe(element)}`)
  }
  return found
}

const browser = await launchChromium()
const context = await browser.newContext({ viewport: { width: 1760, height: 1100 }, deviceScaleFactor: 2 })
const page = await context.newPage()

page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') problems.push(`console.${message.type()}: ${message.text().slice(0, 300)}`)
})
page.on('pageerror', error => problems.push(`page error: ${error.message.slice(0, 300)}`))
page.on('request', (request) => {
  const url = request.url()
  if (/^(data|blob|about):/.test(url) || url.split('#')[0] === fileUrl) return
  problems.push(`network: ${request.method()} ${url}`)
})

await page.goto(fileUrl)
try {
  await page.waitForSelector('body[data-ready="true"]', { timeout: 20000 })
}
catch {
  problems.push('the screen never sent design-lab:ready (blank or crashed lab page)')
}
// The pictures are of the screen alone: Improve mode's review pins and outlines stay off them, as Now's
// pictures are what every round is compared with.
await page.addStyleTag({ content: '#review-pins, #review-boxes, #compare-boxes, .compare-tags, .compare-note { display: none !important; }' })

// Every screen of every variant: a variant button, then each of its screen buttons when the round has
// screens. Tablet is shot only for the changed areas; the layout checks run at desktop and phone.
const labels = new Set()
const variantButtons = page.locator('[data-design-variants] button[data-index]')
const screenButtons = page.locator('[data-design-screens] button')
for (const device of ['desktop', 'tablet', 'phone']) {
  await page.click(`[data-design-devices] button[data-device="${device}"]`)
  for (let variant = 0; variant < await variantButtons.count(); variant++) {
    await variantButtons.nth(variant).click()
    const screens = await screenButtons.count()
    for (let screen = 0; screen < Math.max(screens, 1); screen++) {
      if (screens) await screenButtons.nth(screen).click()
      await page.waitForTimeout(900)
      const label = await page.evaluate(() => document.body.dataset.variant)
      labels.add(label)
      const path = join(shotsDir, shotName({ device, label }))
      await page.locator('#screen').screenshot({ path })
      shots.push(path)
      taken.push({ label, device, file: path })
      const screenFrame = await (await page.$('#screen')).contentFrame()
      if (device === 'desktop') {
        for (const line of await screenFrame.evaluate(findSlop)) {
          if (!slop.has(line)) slop.set(line, label)
        }
      }
      if (device === 'tablet') continue
      for (const line of await screenFrame.evaluate(findLayout)) {
        const key = `${device}: ${line}`
        if (!layout.has(key)) layout.set(key, label)
      }
    }
  }
}

// Annotate mode on the first screen: a click on a text element opens a note that names it, typing in
// the note fires no studio key, and Esc leaves no pin.
async function checkAnnotate() {
  await page.click('[data-design-devices] button[data-device="desktop"]')
  await variantButtons.first().click()
  if (await screenButtons.count()) await screenButtons.first().click()
  await page.waitForTimeout(900)
  const screenFrame = await (await page.$('#screen')).contentFrame()
  const spot = await screenFrame.evaluate(() => {
    const inView = (box) => box.width > 0 && box.height > 0 && box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth
    const leaf = [...document.body.querySelectorAll('*')].find(node => !node.children.length && node.textContent.trim() && inView(node.getBoundingClientRect()))
    const box = (leaf ?? document.body).getBoundingClientRect()
    return { x: (box.left + box.width / 2) / innerWidth, y: (box.top + box.height / 2) / innerHeight }
  })
  const frameBox = await page.locator('#screen').boundingBox()
  const view = () => page.evaluate(() => `${document.body.dataset.variant} ${document.body.dataset.device}`)
  const before = await view()
  await page.keyboard.press('c')
  await page.mouse.click(frameBox.x + spot.x * frameBox.width, frameBox.y + spot.y * frameBox.height)
  const note = page.locator('#note-text')
  try {
    await note.waitFor({ timeout: 3000 })
  }
  catch {
    problems.push('annotate: a click on the screen in annotate mode opened no note')
    return
  }
  if (!(await page.locator('#note-target').textContent()).trim()) problems.push('annotate: the studio cannot read the element under a pin, so notes carry no element hint')
  await note.pressSequentially('1 2 p t d ? n c h')
  for (const key of ['ArrowRight', 'ArrowDown']) await page.keyboard.press(key)
  const after = await view()
  if (after !== before || await page.locator('#help').isVisible() || await page.evaluate(() => document.body.dataset.changes === 'shown')) problems.push(`annotate: typing in a note fired studio keys (${before} became ${after})`)
  await page.keyboard.press('Escape')
  if (await page.locator('#pins .pin').count()) problems.push('annotate: Esc left a pin behind')
}

// Each screen against the same variant, screen and device in the round this one came from. The boxes
// go in <round>/changes.json and into the built file, for the studio's Show changes.
async function findChanges() {
  const roundDir = join(designDir, round)
  const from = existsSync(roundDir) && parentRound(roundDir)
  if (!from) return null
  const parentShotsDir = join(designDir, `${from}-shots`)
  if (!existsSync(parentShotsDir)) return `changes: no ${from}-shots to compare with; run verify.mjs on ${from} first`
  const areas = await findChangedAreas(browser, { shots: taken, parentShotsDir, shotName })
  saveAreas(roundDir, from, areas)
  const packed = repackChanges(designDir, round)
  const changed = Object.entries(areas).map(([label, devices]) => {
    const shown = Object.entries(devices).filter(([, boxes]) => boxes.length)
    if (!shown.length) return ''
    return shown.some(([, boxes]) => boxes[0].why === 'new') ? `${label} (new)` : `${label} (${shown.map(([device, boxes]) => `${device} ${boxes.length}`).join(', ')})`
  }).filter(Boolean)
  return `changes since ${from}: ${changed.join(', ') || 'none'}${packed ? '' : `. ${round}.html is older than Show changes; build it again with round.mjs`}`
}
// Improve mode: each screen against Now's picture of the same screen at the same device. A screen Now
// does not have is new. The boxes go in changes.json as nowAreas, for the studio's Compare with now.
async function findNowChanges() {
  const now = nowPictures(designDir)
  if (!now) return `changes from now: Now has no pictures yet; build ${NOW}/ with round.mjs and run verify.mjs on ${NOW}.html first`
  const roundDir = join(designDir, round)
  const nowShot = ({ label, device }) => shotName({ label: nowLabelFor(label, now.labels) ?? `${label}--not-in-now`, device })
  const areas = await findChangedAreas(browser, { shots: taken, parentShotsDir: nowPaths(designDir).render, shotName: nowShot, moves: true })
  mkdirSync(roundDir, { recursive: true })
  saveNowAreas(roundDir, areas)
  repackImprove(designDir, round)
  const changed = Object.entries(areas).map(([label, devices]) => {
    const shown = Object.entries(devices).filter(([, boxes]) => boxes.length)
    if (!shown.length) return `${label} (none)`
    return shown.some(([, boxes]) => boxes[0].why === 'new') ? `${label} (new screen)` : `${label} (${shown.map(([device, boxes]) => `${device} ${boxes.length}`).join(', ')})`
  })
  return `changes from now: ${changed.join(', ')}`
}

const changesLine = labels.size ? await findChanges() : null
const nowLine = labels.size && improve && round !== NOW ? await findNowChanges() : null
if (labels.size) await checkAnnotate()
await browser.close()

if (round === NOW && frozenNow) rmSync(shotsDir, { recursive: true, force: true })
else if (round === NOW && labels.size) writeInfo(designDir, { rendered: new Date().toISOString(), labels: [...labels] })
console.log(round === NOW && frozenNow ? `now: frozen since ${frozenNow.rendered}; its pictures in ${relative(process.cwd(), nowPaths(designDir).render)} stay as they are` : shots.join('\n'))
console.log(`screens: ${labels.size}  problems: ${problems.length}  slop: ${slop.size}  layout: ${layout.size}`)
if (changesLine) console.log(changesLine)
if (nowLine) console.log(nowLine)
for (const line of problems) console.log(`  ${line}`)
for (const [line, label] of slop) console.log(`  slop: ${line}  (first in ${label})`)
for (const [line, label] of layout) console.log(`  layout: ${line}  (first in ${label})`)
process.exit(problems.length || !labels.size ? 1 : 0)
