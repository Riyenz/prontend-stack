// Light and dark studio. Builds a design-loop round as two round files and a blockout round in a temp
// repo, then checks: the studio follows the system both ways, live, from the first paint; the toggle
// (key L or its button) wins over the system, is kept for the next round file, and still toggles when
// the page may not use storage; a switch keeps notes, pins, the variant, the zoom and an open menu;
// the design in the frame keeps its pixels, to 2 levels on a rounded edge; text contrast in both
// modes, with each text and tag colour on every surface it sits on; and no colour is written outside
// viewer.css's light and dark sets. studio.test.mjs runs it last.
// Run: node test/design-loop/theme.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const viewerFile = name => readFileSync(join(skills, 'design-loop/scripts', name), 'utf8')
const shotsDir = process.argv[2] ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })

const repo = mkdtempSync(join(tmpdir(), 'studio-theme-test-'))
const build = (script, round) => execFileSync(process.execPath, [join(skills, script), round], { cwd: repo, encoding: 'utf8' })
mkdirSync(join(repo, '.claude/skills/design-lab'), { recursive: true })
writeFileSync(join(repo, '.claude/skills/design-lab/lab.json'), JSON.stringify({ build: `node ${JSON.stringify(join(here, 'lab/build.mjs'))} {round} {dist}` }))
for (const round of ['round-1', 'round-2']) {
  cpSync(join(here, 'round-1'), join(repo, '.design-lab/billing', round), { recursive: true })
  build('design-loop/scripts/round.mjs', `.design-lab/billing/${round}`)
}
cpSync(join(here, '../blockout/round-1'), join(repo, '.blockout/post/round-1'), { recursive: true })
writeFileSync(join(repo, '.blockout/post/brief.md'), '# Clock-in post\n\nOutput: 1080x1350, 1080x1920\n\nStyle: A bright, natural photo for a feed post.\n')
build('blockout/scripts/round.mjs', '.blockout/post/round-1')
const designRound = file => pathToFileURL(join(repo, '.design-lab/billing', file)).href
const blockoutRound = pathToFileURL(join(repo, '.blockout/post/round-1.html')).href

const browser = await launchChromium()
const errors = []

// The theme on the page and on the toggle: the mode, the button's tooltip, and which icon shows.
const themeOf = page => page.evaluate(() => {
  const button = document.getElementById('theme-button')
  const shown = [...button.querySelectorAll('svg')].find(icon => getComputedStyle(icon).display !== 'none')
  return `${document.documentElement.dataset.theme}: ${button.title}, ${shown.classList[1]}`
})
const LIGHT = 'light: Dark mode, key L, theme-moon'
const DARK = 'dark: Light mode, key L, theme-sun'

// live: rounds.js is read, which lists the rounds. Playwright's navigator.webdriver stops that.
async function openStudio(url, { colorScheme = 'light', storage = true, live = false, context = null } = {}) {
  context ??= await browser.newContext({ viewport: { width: 1600, height: 1000 }, colorScheme })
  // The theme and the backdrop as they are when <body> first appears, before anything can paint.
  await context.addInitScript(() => {
    new MutationObserver(function onParse(_, observer) {
      if (!document.body) return
      observer.disconnect()
      window.atFirstBody = `${document.documentElement.dataset.theme} ${getComputedStyle(document.body).backgroundColor}`
    }).observe(document, { childList: true, subtree: true })
  })
  if (!storage) await context.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('This page may not use storage.', 'SecurityError') } }))
  if (live) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}

// The first paint already has the theme: the backdrop at the first <body> is the final one.
async function paintedFromStart(page, theme) {
  const final = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  assert.equal(await page.evaluate(() => window.atFirstBody), `${theme} ${final}`, 'the theme is set before the first paint')
}

// The design's pixels, inside the frame's rounded corners, which show the backdrop.
async function framePixels(page) {
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
  const box = await page.locator('#screen').boundingBox()
  const inset = 12
  return page.screenshot({ clip: { x: box.x + inset, y: box.y + inset, width: Math.min(box.width, 1600 - box.x) - 2 * inset, height: Math.min(box.height, 1000 - box.y) - 2 * inset } })
}

// How far two screenshots of the frame differ, decoded in a blank page of their own: the most any
// channel of a pixel moved, in levels of 255, how many pixels moved more than TOLERANCE, and how many
// moved at all. Under load Chromium can draw an anti-aliased rounded corner up to 2 levels apart from
// one paint to the next: 94 pixels on the UI variant's card, field and buttons, in about two runs of
// three when 8 run at once. So a pixel may move that much, and at most 1 in 1,000 may move at all;
// a design that took the studio's theme would move far more pixels, by far more.
const TOLERANCE = 2
const decoder = await browser.newPage()
async function pixelDiff(before, after) {
  return decoder.evaluate(async ([tolerance, ...pngs]) => {
    const [one, two] = await Promise.all(pngs.map(async (png) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
      context.drawImage(bitmap, 0, 0)
      return context.getImageData(0, 0, bitmap.width, bitmap.height)
    }))
    if (one.width !== two.width || one.height !== two.height) return { size: [one.width, one.height, two.width, two.height] }
    let [most, over, moved] = [0, 0, 0]
    for (let at = 0; at < one.data.length; at += 4) {
      const step = Math.max(...[0, 1, 2, 3].map(channel => Math.abs(one.data[at + channel] - two.data[at + channel])))
      most = Math.max(most, step)
      if (step > tolerance) over++
      if (step) moved++
    }
    return { pixels: one.width * one.height, most, over, moved }
  }, [TOLERANCE, before.toString('base64'), after.toString('base64')])
}

async function shot(page, name) {
  if (shotsDir) await page.screenshot({ path: join(shotsDir, name) })
}

// System light, then dark, live, and the other way round. Nothing reloads.
for (const [system, other] of [['light', 'dark'], ['dark', 'light']]) {
  const page = await openStudio(designRound('round-1.html'), { colorScheme: system })
  await paintedFromStart(page, system)
  assert.equal(await themeOf(page), system === 'light' ? LIGHT : DARK, `system ${system}`)
  await page.evaluate(() => { window.sameLoad = true })
  await page.emulateMedia({ colorScheme: other })
  // The browser reports a system change at its next frame.
  await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, other, { timeout: 2000 }).catch(() => {})
  assert.equal(await themeOf(page), other === 'light' ? LIGHT : DARK, `the system turns ${other} while the studio is open`)
  assert.equal(await page.evaluate(() => window.sameLoad), true, 'following the system does not reload')
  await page.context().close()
}
console.log('ok  the studio follows the system, light or dark, from the first paint, and changes with it live')

// The toggle wins over the system and keeps the page as it was: a note and its pin, the variant, the
// zoom and the open round list.
const page = await openStudio(designRound('round-1.html'), { live: true })
await page.waitForSelector('body[data-live="true"]')
await page.keyboard.press('2')
await page.click('#screen-button')
await page.locator('#note-text').fill('Make the total stand out.')
await page.keyboard.press('Enter')
await page.keyboard.press('z')
await page.keyboard.press('r')
const pageState = () => page.evaluate(() => ({
  sameLoad: window.sameLoad,
  notes: [...document.querySelectorAll('#notes-list .note-row')].map(row => row.textContent),
  pins: document.querySelectorAll('#pins .pin').length,
  variant: document.body.dataset.variant,
  zoom: document.body.dataset.zoom,
  roundMenu: !document.getElementById('round-menu').hidden,
}))
await page.evaluate(() => { window.sameLoad = true })
const before = await pageState()
assert.deepEqual([before.notes.length, before.pins, before.zoom, before.roundMenu], [1, 1, 'actual', true], JSON.stringify(before))
await shot(page, 'design-loop-light.png')
await page.keyboard.press('l')
assert.equal(await themeOf(page), DARK, 'key L')
assert.deepEqual(await pageState(), before, 'a switch by key keeps the page')
await shot(page, 'design-loop-dark.png')
await page.click('#theme-button')
assert.equal(await themeOf(page), LIGHT, 'the button')
assert.deepEqual(await pageState(), before, 'a switch by the button keeps the page, with the round list open')
await page.keyboard.press('Escape')
await page.keyboard.press('?')
assert.ok((await page.locator('#help').textContent()).includes('Light or dark studio'), 'the shortcuts card lists key L')
await page.keyboard.press('?')
await page.keyboard.press('l')
await page.emulateMedia({ colorScheme: 'light' })
await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
assert.equal(await themeOf(page), DARK, 'the choice wins over the system')
await page.goto(designRound('round-2.html'))
await page.waitForSelector('body[data-ready="true"]')
await paintedFromStart(page, 'dark')
assert.equal(await themeOf(page), DARK, 'the next round file opens in the chosen mode')
await page.context().close()
console.log('ok  key L or the button switches; the choice wins over the system and opens the next round file in the same mode; notes, pins, variant, zoom and the open round list stay')

// Storage refused, as a file:// page may be: the toggle still works for the open page.
const refused = await openStudio(designRound('round-1.html'), { colorScheme: 'dark', storage: false })
assert.equal(await themeOf(refused), DARK)
await refused.keyboard.press('l')
assert.equal(await themeOf(refused), LIGHT, 'key L with no storage')
await refused.click('#theme-button')
assert.equal(await themeOf(refused), DARK, 'the button with no storage')
await refused.context().close()
console.log('ok  with storage refused the toggle still switches the open page')

// The design keeps every pixel: a UI variant, with its form field, and a blockout with its labels.
// A design that follows the system's mode sees the same in both.
for (const [kind, url] of [['UI variant', designRound('round-1.html')], ['blockout', blockoutRound]]) {
  const view = await openStudio(url, { colorScheme: 'dark' })
  const frameScheme = () => view.frames()[1].evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const dark = [await framePixels(view), await frameScheme()]
  await view.keyboard.press('l')
  assert.equal(await themeOf(view), LIGHT)
  const light = [await framePixels(view), await frameScheme()]
  const diff = await pixelDiff(dark[0], light[0])
  assert.ok(diff.pixels > 10000 && diff.over === 0 && diff.moved <= diff.pixels / 1000, `the ${kind} has the same pixels in light and dark, but for an edge a level or two apart: ${JSON.stringify(diff)}`)
  assert.equal(dark[1], light[1], `the ${kind} sees the same system mode in light and dark`)
  if (kind === 'blockout') {
    await shot(view, 'blockout-light.png')
    await view.click('#ratio-trigger')
    await view.keyboard.press('l')
    assert.equal(await view.evaluate(() => document.getElementById('ratio-menu').hidden), false, 'a switch keeps the ratio menu open')
    await view.keyboard.press('Escape')
    await shot(view, 'blockout-dark.png')
  }
  await view.context().close()
}
console.log(`ok  the design in the frame has the same pixels in light and dark, for a UI variant and a blockout, but for an edge up to ${TOLERANCE} levels apart on at most 1 pixel in 1,000`)

// Contrast, in both modes: text 4.5:1 against what is behind it, icons and Send's outline 3:1.
const contrast = await openStudio(blockoutRound)
const CHECKED = [
  ['main text', '.screen-name', 4.5],
  ['badge', '#mode-badge', 4.5],
  ['panel title', '.section-title', 4.5],
  ['panel row', '#variants button[data-index][aria-pressed="false"]', 4.5],
  ['panel hint', '#send-status', 4.5],
  ['step sentence', '#step-now', 4.5],
  ['step now', '#stepper li[aria-current] .stepper-step', 4.5],
  ['step later', '#stepper li[data-state="later"] .stepper-step', 4.5],
  ['step primary', '#step-primary .label', 4.5],
  ['Send notes', '#send-button .label', 4.5],
  ['Send outline', '#send-button', 3, 'borderTopColor'],
  ['confirm panel', '#final-agent', 4.5],
  ['Picked line', '#pick-text', 4.5],
  ['Clear the pick', '#pick-clear', 4.5],
  ['Pick check', '.pick[aria-pressed="false"]', 3],
  ['Generate', '#generate-button .label', 4.5],
  ['model picker', '#model-trigger .model-name', 4.5],
  ['count', '#count-value', 4.5],
  ['Generate total', '#generate-price', 4.5],
  ['Results count', '.results-count', 4.5],
  ['model list price', '.model-option-price', 4.5],
  ['model list hint', '.model-option-hint', 4.5],
  ['model list footer', '#model-foot', 4.5],
  ['toggle icon', '#theme-button', 3],
]
// K picks the variant on screen, so the line above Send notes shows, and Send notes with it.
await contrast.keyboard.press('k')
for (const theme of ['light', 'dark']) {
  if (await contrast.evaluate(() => document.documentElement.dataset.theme) !== theme) await contrast.keyboard.press('l')
  await contrast.evaluate(() => { document.getElementById('send-status').textContent ||= 'No agent is waiting.' })
  const ratios = await contrast.evaluate((checked) => {
    const rgb = (text) => {
      const probe = document.createElement('canvas').getContext('2d')
      probe.fillStyle = text
      const value = probe.fillStyle
      if (value.startsWith('#')) return [1, 3, 5].map(at => Number.parseInt(value.slice(at, at + 2), 16)).concat(1)
      const [r, g, b, a = 1] = value.match(/[\d.]+/g).map(Number)
      // A color-mix() comes back as color(srgb r g b), each from 0 to 1.
      return value.startsWith('color(srgb') ? [r * 255, g * 255, b * 255, a] : [r, g, b, a]
    }
    const behind = (element) => {
      for (let at = element; at; at = at.parentElement) {
        const color = rgb(getComputedStyle(at).backgroundColor)
        if (color[3] > 0) return color
      }
      return [255, 255, 255, 1]
    }
    const channel = (value) => {
      const c = value / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }
    const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    return checked.map(([name, selector, least, property = 'color']) => {
      const element = document.querySelector(selector)
      const [fore, back] = [rgb(getComputedStyle(element)[property]), behind(element)]
      const [high, low] = [luminance(fore), luminance(back)].sort((a, b) => b - a)
      return { name, least, ratio: Math.round((high + 0.05) / (low + 0.05) * 100) / 100 }
    })
  }, CHECKED)
  const failed = ratios.filter(({ ratio, least }) => ratio < least)
  assert.deepEqual(failed, [], `${theme}: ${JSON.stringify(ratios)}`)
  console.log(`ok  ${theme} contrast: ${ratios.map(({ name, ratio }) => `${name} ${ratio}`).join(', ')}`)
  if (shotsDir) {
    await contrast.keyboard.press('f')
    await shot(contrast, `final-${theme}.png`)
    await contrast.keyboard.press('Escape')
  }
}

// Every text, tag and pin colour against each surface it can sit on, in both modes: 4.5:1 for text
// under 18px, which is all the studio's text, 3:1 for larger text and icons. A surface is the token
// that paints it; a tag or a pin, new, sent or selected, adds its own fill over what it sits on. A
// token viewer.css uses as a text colour and missing here fails the test, so a new one has to name
// its surfaces. A sent pin stays grey beside a new red one.
const SURFACES = {
  panel: '--chrome',
  bar: '--chrome',
  menu: '--chrome', // the round and ratio lists, the note box, the dialogs, the toast
  canvas: '--canvas',
  hover: '--chrome-2', // a row under the pointer
  'button hover': '--chrome-3', // a button or a segment under the pointer
  selected: '--chrome-3', // the picked row, a pressed tool
  'selected segment': '--selected', // the picked device, a picked crumb, the primary button
  tooltip: '--accent', // the label over what a click would note; button titles are the browser's
  'ratio label': '--text', // the label on a ratio frame
  primary: '--accent', // the step's primary, the one filled button
  'primary hover': '--accent-hover',
  count: '--accent', // the count of notes on Notes
  paper: '--paper', // the design, under its pins
}
const GREY = ['panel', 'bar', 'menu', 'canvas', 'hover', 'button hover', 'selected']
const ROW = ['menu', 'hover', 'selected']
const BADGE = ['panel', 'hover'] // a pin's number again, on its row in the notes list
const ON_SURFACES = [
  ['--text', GREY, 4.5],
  ['--text-2', GREY, 4.5],
  ['--text-3', GREY, 4.5],
  ['--accent-text', GREY, 4.5],
  ['--selected-text', ['selected segment'], 4.5],
  ['--on-accent', ['primary', 'primary hover', 'count', 'tooltip'], 4.5],
  // The filled Pick check, an icon: on the tab on screen, another tab, a hovered tab, or under the pointer.
  ['--accent', ['panel', 'canvas', 'hover', 'button hover'], 3],
  ['--chrome', ['ratio label'], 4.5],
  ['.round-tag', ROW, 4.5],
  ['.round-final', ROW, 4.5],
  ['.round-pick', ROW, 4.5],
  ['.pin', ['paper'], 4.5],
  ['.pin[data-sent="true"]', ['paper'], 4.5],
  ['.pin[data-active="true"]', ['paper'], 4.5],
  ['.pin[data-sent="true"][data-active="true"]', ['paper'], 4.5],
  ['.badge', BADGE, 4.5],
  ['.badge[data-sent="true"]', BADGE, 4.5],
]
const textTokens = new Set([...`${viewerFile('viewer.css')}\n${viewerFile('phone.css')}`.matchAll(/[{;\s]color: var\((--[\w-]+)\)/g)].map(([, token]) => token))
assert.deepEqual([...textTokens].filter(token => !ON_SURFACES.some(([on]) => on === token)), [], 'every text colour in viewer.css and phone.css names the surfaces it sits on')
const surfaces = await openStudio(designRound('round-2.html'), { live: true })
await surfaces.waitForSelector('body[data-live="true"]')
if (shotsDir) {
  for (const text of ['Tighten the header.', 'Lighter dividers.', 'Make the total stand out.']) {
    if (text.startsWith('Make')) {
      await surfaces.keyboard.press('ControlOrMeta+Enter')
      await surfaces.waitForFunction(() => !document.getElementById('toast').hidden || !document.getElementById('copy-dialog').hidden)
      if (await surfaces.locator('#copy-dialog').isVisible()) await surfaces.click('#copy-close')
    }
    await surfaces.click('#screen-button')
    await surfaces.locator('#note-text').fill(text)
    await surfaces.keyboard.press('Enter')
  }
}
for (const theme of ['light', 'dark']) {
  if (await surfaces.evaluate(() => document.documentElement.dataset.theme) !== theme) await surfaces.keyboard.press('l')
  const ratios = await surfaces.evaluate(({ named, checks }) => {
    const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    // The colour layers paint, the first at the bottom, as the browser composes them.
    const paint = (...layers) => {
      probe.clearRect(0, 0, 1, 1)
      for (const layer of layers) {
        if (!CSS.supports('color', layer)) throw new Error(`not a colour: ${layer}`)
        probe.fillStyle = layer
        probe.fillRect(0, 0, 1, 1)
      }
      return [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)]
    }
    const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    const channel = (value) => {
      const c = value / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }
    const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    return checks.flatMap(([on, surfaceNames, least]) => {
      let [fore, tagBack] = [token(on), 'transparent']
      if (on.startsWith('.')) {
        const tag = document.body.appendChild(document.createElement('span'))
        tag.className = on.match(/^\.([\w-]+)/)[1]
        for (const [, name, value] of on.matchAll(/\[([\w-]+)="([^"]*)"\]/g)) tag.setAttribute(name, value)
        ;[fore, tagBack] = [getComputedStyle(tag).color, getComputedStyle(tag).backgroundColor]
        tag.remove()
      }
      return surfaceNames.map((surface) => {
        const back = paint(token(named[surface]), tagBack)
        const [high, low] = [luminance(paint(`rgb(${back})`, fore)), luminance(back)].sort((a, b) => b - a)
        return { on, surface, least, back, ratio: Math.round((high + 0.05) / (low + 0.05) * 100) / 100 }
      })
    })
  }, { named: SURFACES, checks: ON_SURFACES })
  const failed = ratios.filter(({ ratio, least }) => ratio < least)
  assert.deepEqual(failed, [], `${theme}: text below its least contrast`)
  const colour = on => ((fill) => Math.max(...fill) - Math.min(...fill))(ratios.find(row => row.on === on).back)
  assert.ok(colour('.pin[data-sent="true"]') * 4 < colour('.pin'), `${theme}: a sent pin is grey beside a new red one`)
  const lowest = ON_SURFACES.map(([on]) => {
    const { surface, ratio } = ratios.filter(row => row.on === on).sort((a, b) => a.ratio - b.ratio)[0]
    return `${on} ${ratio} on ${surface}`
  })
  console.log(`ok  ${theme}, every text, tag and pin colour on every surface it sits on, lowest: ${lowest.join(', ')}`)
  if (shotsDir) {
    // For the report: sent pins 1 and 2, grey, beside new pin 3, red; then pin 1 selected, its note open.
    await surfaces.screenshot({ path: join(shotsDir, `pins-${theme}.png`) })
    await surfaces.locator('#pins .pin').first().click()
    await surfaces.screenshot({ path: join(shotsDir, `pin-selected-${theme}.png`), clip: { x: 0, y: 52, width: 640, height: 520 } })
    await surfaces.keyboard.press('Escape')
  }
  if (theme === 'light' && shotsDir) {
    // For the report: the round list open on the latest round, and a panel row under the pointer.
    await surfaces.keyboard.press('r')
    const near = async (...selectors) => {
      const boxes = await Promise.all(selectors.map(selector => surfaces.locator(selector).boundingBox()))
      const [x, y] = [Math.min(...boxes.map(box => box.x)) - 16, Math.min(...boxes.map(box => box.y)) - 16]
      return { x: Math.max(0, x), y: Math.max(0, y), width: Math.max(...boxes.map(box => box.x + box.width)) - x + 16, height: Math.max(...boxes.map(box => box.y + box.height)) - y + 16 }
    }
    await surfaces.screenshot({ path: join(shotsDir, 'round-list-light.png'), clip: await near('#round-trigger', '#round-menu') })
    await surfaces.keyboard.press('Escape')
    await surfaces.hover('#variants button[data-index][aria-pressed="false"]')
    await surfaces.screenshot({ path: join(shotsDir, 'panel-row-hover-light.png'), clip: await near('#variants') })
    await surfaces.mouse.move(0, 0)
  }
}
await surfaces.context().close()

// No colour written outside viewer.css's two sets: no hex, no colour function and no colour name in
// a rule of viewer.css or phone.css, in the markup or in the scripts. The favicon is a file, drawn once
// in fixed colours.
const css = viewerFile('viewer.css').replace(/\/\*[\s\S]*?\*\//g, '')
const tokenSets = css.match(/:root(?:\[data-theme="dark"\])? \{[^}]*\}/g)
assert.equal(tokenSets.length, 2, 'viewer.css has a light and a dark set')
const rules = `${tokenSets.reduce((rest, set) => rest.replace(set, ''), css)}\n${viewerFile('phone.css').replace(/\/\*[\s\S]*?\*\//g, '')}`
const values = [...rules.matchAll(/\{([^{}]*)\}/g)].flatMap(([, block]) => block.split(';').map(line => line.slice(line.indexOf(':') + 1)))
const markup = viewerFile('viewer.html').replace(/<link rel="icon"[^>]*>/, '')
const script = `${viewerFile('prompts.js')}\n${viewerFile('viewer.js')}\n${viewerFile('phone.js')}`
const HEX = /#[0-9a-f]{3,8}\b(?![-\w])/gi
const FUNCTION = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi
const words = text => text.replace(/var\(--[\w-]+\)/g, '').replace(/(['"])(?:(?!\1).)*\1/g, '').match(/[a-z][\w-]*/gi) ?? []
const named = await contrast.evaluate(list => [...new Set(list)].filter(word => CSS.supports('color', word) && !/^(?:transparent|currentcolor|inherit|initial|unset|revert|revert-layer)$/i.test(word)), [
  ...values.flatMap(words),
  ...[...markup.matchAll(/\b(?:fill|stroke|color|style)="([^"]*)"/g)].flatMap(([, value]) => words(value)),
])
const written = {
  'viewer.css and phone.css': [...values.join(';').matchAll(HEX), ...values.join(';').matchAll(FUNCTION)].map(([text]) => text),
  'viewer.html': [...markup.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>/g, '').matchAll(HEX), ...markup.matchAll(FUNCTION)].map(([text]) => text),
  'prompts.js, viewer.js, phone.js and the head script': [...`${script}\n${markup.match(/<script>([\s\S]*?)<\/script>/)[1]}`.matchAll(/['"`]#[0-9a-f]{3,8}['"`]|\b(?:rgba?|hsla?)\(/gi)].map(([text]) => text),
  'colour names': named,
}
assert.deepEqual(Object.values(written).flat(), [], `colours written outside the light and dark sets: ${JSON.stringify(written)}`)
await contrast.context().close()
console.log('ok  every studio colour comes from the light or the dark set')

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('theme checks passed')
