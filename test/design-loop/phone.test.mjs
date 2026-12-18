// Prontend Studio on a phone, from the link serve.mjs prints, with mock tailscale and orca CLIs and a
// fake Orca webhook. At
// 390x844 with touch it checks: the bar at the foot with Notes, Image and the step's primary, Make picture; a
// top bar of the round, light or dark and ⋯; the image across the screen at Fit; no sideways scroll; 44 px targets;
// Notes and the Image panel as sheets of at most 85% of the screen, closed by a tap outside or a drag
// down; the Atlas Cloud card that says to save the key on the Mac; a swipe to the next and previous
// variant; a tap in annotate mode that pins a region and opens the note at the foot, focused; Send in
// the Notes sheet naming the variant on screen; Send notes to Nova in Orca, the bot config.json names, through its
// link; Make picture in the bar and Download under ⋯; dark;
// the copy sheet when Nova has no link, saying so; with no bot set, Send, the status bar and the copy sheet saying so and
// how to set one, and a bot set with no restart; and Generate in
// the Image sheet with a key and Atlas Cloud mocked, at rest and in each state. Keys still
// work on a tablet and on a phone with a keyboard, and at 1440x900, opened from disk, the page draws as
// it would without the phone's styles and parts. studio.test.mjs runs it after serve.test.mjs.
// Run: node test/design-loop/phone.test.mjs [folder for screenshots]
import '../fake-env.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { labId } from '../../skills/design-loop/scripts/labs.mjs'
import { MOCK_KEY, startAtlasMock } from '../blockout/atlas-mock.mjs'
import { studioSandbox, TAILSCALE_NAME } from './serve-mocks/studio-server.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })

const sandbox = await studioSandbox()
const { env, port } = sandbox
const repo = join(sandbox.root, 'repo')
const labDir = join(repo, '.blockout/post')
mkdirSync(labDir, { recursive: true })
cpSync(join(here, '../blockout/round-1'), join(labDir, 'round-1'), { recursive: true })
writeFileSync(join(labDir, 'brief.md'), '# Clock-in post\n\nOutput: 1080x1350, 1080x1920\n\nMedium: SVG\n\nStyle: A flat vector illustration for a feed post.\n')
cpSync(join(labDir, 'round-1'), join(labDir, 'round-2'), { recursive: true })
// Two rounds, so the top bar has the round menu; the link opens the latest.
for (const round of ['round-1', 'round-2']) execFileSync(process.execPath, [join(skills, 'blockout/scripts/round.mjs'), `.blockout/post/${round}`], { cwd: repo, env, encoding: 'utf8' })
// Notes of a lab no bot built go to the bot config.json names, through its Orca link.
sandbox.configure({ orcaTo: 'bot:Nova' })
const novaLink = sandbox.link('bot:Nova')
const started = sandbox.serve(['start'])
assert.equal(started.code, 0, started.err + started.out)
const link = started.out.split('\n').find(line => line.includes(`http://${TAILSCALE_NAME}:${port}/`)).trim()

// The phone reaches the server over Tailscale: the listen hook puts that socket on ::1.
const browser = await launchChromium({ args: [`--host-resolver-rules=MAP ${TAILSCALE_NAME} [::1]`] })
const errors = []
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }

async function open(url, options = PHONE) {
  const context = await browser.newContext({ ...options, colorScheme: 'light', permissions: ['clipboard-read', 'clipboard-write'] })
  // As on a real phone: Playwright's navigator.webdriver would stop the page reading rounds.js.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  // What moves: a sheet that slides at load shows on the phone as a flash.
  await context.addInitScript(() => addEventListener('transitionrun', event => (window.moved ??= []).push(`${event.target.id || event.target.className} ${event.propertyName}`), true))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  if (url.startsWith('http:')) await page.waitForSelector('body[data-rounds="true"]')
  return page
}

const box = (page, selector) => page.locator(selector).boundingBox()
const shown = (page, selector) => page.locator(selector).isVisible()
const sheet = page => page.evaluate(() => document.body.dataset.sheet || null)
const variant = page => page.evaluate(() => Number(document.querySelector('#variants [data-index][aria-pressed="true"]').dataset.index))
const toastSays = (page, start) => page.waitForFunction(text => document.getElementById('toast').textContent.startsWith(text), start, { timeout: 5000 })
// Sheets slide for 220 ms.
const settle = page => page.waitForTimeout(300)
const tap = async (page, selector) => {
  const { x, y, width, height } = await box(page, selector)
  await page.touchscreen.tap(x + width / 2, y + height / 2)
}

// A finger from one point to another, as the phone sends it: touch events, and pointer events from them.
async function drag(page, from, to) {
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, [x, y]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  await touch('touchStart', from)
  for (let step = 1; step <= 8; step++) await touch('touchMove', [from[0] + (to[0] - from[0]) * step / 8, from[1] + (to[1] - from[1]) * step / 8])
  await touch('touchEnd', to)
  await cdp.detach()
}

// The page never scrolls sideways: nothing reaches past the right edge, and a scroll to the right stays put.
async function noSideways(page, state) {
  const [scrollWidth, scrolled] = await page.evaluate(() => {
    window.scrollTo(200, 0)
    return [document.scrollingElement.scrollWidth, window.scrollX]
  })
  assert.deepEqual([scrollWidth <= 390, scrolled], [true, 0], `no sideways scroll ${state}: scrollWidth ${scrollWidth}`)
}

// Every control a finger can reach is 44 px or more each way. A pin draws at 24 px and takes taps 12 px
// round it, checked on its own.
async function smallTargets(page) {
  return page.evaluate(() => {
    const small = []
    for (const control of document.querySelectorAll('button, a[href], input, select, textarea, summary, [role="button"], [role="menuitem"]')) {
      if (control.closest('.pin')) continue
      const rect = control.getBoundingClientRect()
      if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) continue
      const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, rect.left + rect.width / 2)), Math.min(innerHeight - 1, Math.max(0, rect.top + rect.height / 2)))
      if (!hit || !(control === hit || control.contains(hit))) continue
      if (rect.width < 43.5 || rect.height < 43.5) small.push(`${control.id || control.className || control.tagName} ${Math.round(rect.width)}x${Math.round(rect.height)}`)
    }
    return small
  })
}

// Nothing covers it: what a finger at its middle reaches is it.
const onTop = (page, selector) => page.locator(selector).evaluate(element => {
  const rect = element.getBoundingClientRect()
  return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
})

// A screenshot without the toast over it.
async function shot(page, name) {
  if (!shotsDir) return
  await page.evaluate(() => { document.getElementById('toast').hidden = true })
  await page.screenshot({ path: join(shotsDir, name) })
}

// ---- The layout at 390x844, from the phone link.
const phone = await open(link)
assert.equal(await phone.evaluate(() => matchMedia('(max-width: 700px)').matches), true)
const bar = await box(phone, '#phone-bar')
assert.deepEqual([bar.x, bar.width, bar.y + bar.height], [0, 390, 844], 'the bar spans the foot of the screen')
assert.deepEqual(await phone.locator('#phone-bar .bar-button:visible').evaluateAll(buttons => buttons.map(button => button.textContent.replace(/\d+/g, '').trim())), ['Notes', 'Image', 'Make picture · $.'])
const topParts = await phone.locator('.topbar button:visible, .topbar a:visible').evaluateAll(parts => parts.map(part => part.id))
assert.deepEqual(topParts, ['round-trigger', 'theme-button', 'more-button'], 'the top bar has the round and its menu, light or dark, and ⋯')
for (const hidden of ['.brand', '#help-button', '#download', '#round-prev', '#round-next', '#zoom-button']) assert.equal(await shown(phone, hidden), false, `${hidden} is not in the phone's top bar`)
const image = await box(phone, '#screen')
assert.ok(Math.abs(image.x) < 0.5 && Math.abs(image.width - 390) < 0.5, `the image fills the width at Fit: ${JSON.stringify(image)}`)
assert.ok(image.y + image.height <= bar.y + 0.5, 'the image sits above the bar')
assert.deepEqual(await phone.evaluate(() => window.moved ?? []), [], 'nothing slides as the page loads')
await noSideways(phone, 'on the canvas')
assert.deepEqual(await smallTargets(phone), [], 'every target on the canvas is 44 px or more')
await shot(phone, 'phone-canvas-light.png')
console.log('ok  390x844: the bar with Notes, Image and Make picture; the round, light or dark and ⋯ above; the image across the screen; no sideways scroll; 44 px targets')

// ---- A swipe across the image: to the left the next variant, to the right the one before.
assert.equal(await variant(phone), 0)
await drag(phone, [320, image.y + 200], [60, image.y + 215])
await phone.waitForFunction(() => document.querySelector('#variants [data-index="1"]').getAttribute('aria-pressed') === 'true', null, { timeout: 3000 })
await drag(phone, [320, image.y + 200], [60, image.y + 215])
assert.equal(await variant(phone), 1, 'no variant after the last')
await drag(phone, [80, image.y + 200], [340, image.y + 190])
assert.equal(await variant(phone), 0, 'a swipe to the right goes back')
await drag(phone, [200, image.y + 100], [230, image.y + 300])
assert.equal(await variant(phone), 0, 'a drag down is not a swipe')
console.log('ok  a swipe on the image shows the next or previous variant; a drag down does not')

// ---- The Notes sheet: a tap outside closes it, and so does a drag down.
await tap(phone, '#bar-notes')
await settle(phone)
assert.equal(await sheet(phone), 'notes')
const notes = await box(phone, '#review-panel')
assert.ok(notes.height <= 0.85 * 844 + 0.5 && Math.abs(notes.y + notes.height - bar.y) < 1 && notes.width === 390, `the Notes sheet sits on the bar, at most 85% high: ${JSON.stringify(notes)}`)
assert.equal(await phone.locator('#bar-notes').getAttribute('aria-expanded'), 'true')
await noSideways(phone, 'with the Notes sheet open')
assert.deepEqual(await smallTargets(phone), [], 'every target in the Notes sheet is 44 px or more')
await phone.touchscreen.tap(195, notes.y / 2)
await settle(phone)
assert.equal(await sheet(phone), null, 'a tap outside closes the sheet')
assert.equal(await shown(phone, '#review-panel'), false)
await tap(phone, '#bar-notes')
await settle(phone)
const handle = await box(phone, '#review-panel .sheet-handle')
await drag(phone, [195, handle.y + 14], [195, handle.y + 30])
await settle(phone)
assert.equal(await sheet(phone), 'notes', 'a short drag leaves it open')
await drag(phone, [195, handle.y + 14], [195, handle.y + 200])
await settle(phone)
assert.equal(await sheet(phone), null, 'a drag down closes it')
console.log('ok  Notes opens as a sheet on the bar, at most 85% of the screen; a tap outside or a drag down closes it')

// ---- Annotate: a tap on a region pins it and opens the note at the foot, focused for the keyboard.
await tap(phone, '#bar-notes')
await settle(phone)
await tap(phone, '#annotate-button')
await settle(phone)
assert.deepEqual([await sheet(phone), await phone.evaluate(() => document.body.dataset.annotate)], [null, 'true'], 'Annotate closes the sheet to show the image')
assert.match(await phone.locator('#annotate-text').textContent(), /^Tap /, 'the hint says tap')
assert.doesNotMatch(await phone.locator('#annotate-text').textContent(), /Click|Esc/)
assert.equal(await shown(phone, '#annotate-done'), true)
const at = (x, y) => [image.x + x * image.width / 1080, image.y + y * image.width / 1080]
await phone.touchscreen.tap(...at(200, 940))
await phone.locator('#note-text').waitFor()
assert.equal(await phone.locator('#note-target').textContent(), '#headline, labelled "headline, 6 words"')
assert.equal(await phone.evaluate(() => document.activeElement.id), 'note-text', 'the note has focus, so the keyboard comes up')
const note = await box(phone, '#note-box')
assert.deepEqual([note.x, note.width, Math.round(note.y + note.height)], [0, 390, 844], 'the note is a sheet at the foot')
assert.equal(await phone.locator('#note-text').evaluate(text => getComputedStyle(text).fontSize), '16px', '16 px text, so the phone does not zoom in')
await noSideways(phone, 'with a note open')
assert.deepEqual(await smallTargets(phone), [], 'every target in the note is 44 px or more')
await phone.locator('#note-text').fill('Make the headline bigger.')
await tap(phone, '#note-box button[type="submit"]')
await phone.locator('#note-text').waitFor({ state: 'hidden' })
const pin = await box(phone, '#pins .pin')
// Points 20 px round its middle, those on the screen: a pin can sit at the edge.
const reach = [[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20]].map(([dx, dy]) => [pin.x + pin.width / 2 + dx, pin.y + pin.height / 2 + dy]).filter(([x, y]) => x >= 0 && x < 390 && y >= 0 && y < 844)
assert.ok(reach.length >= 4)
for (const point of reach) {
  const hit = await phone.evaluate(([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('.pin')), point)
  assert.equal(hit, true, `a tap at ${point} reaches the pin at ${JSON.stringify(pin)}`)
}
await tap(phone, '#annotate-done')
assert.equal(await phone.evaluate(() => document.body.dataset.annotate), 'false')
console.log('ok  in annotate mode a tap pins the headline and opens the note at the foot with focus; a pin takes taps 20 px round it')

// ---- Send note shows with the note; Pick in the Notes sheet, and the sheet with the pin.
const fits = selector => phone.locator(selector).evaluate(element => element.scrollWidth <= element.clientWidth)
assert.deepEqual([await phone.locator('#bar-send-label').textContent(), await phone.locator('#bar-count').textContent(), await fits('#bar-send-label')], ['Send note', '1', true], 'Send note and the count of new notes, in full')
await tap(phone, '#bar-notes')
await settle(phone)
assert.deepEqual(await phone.locator('#notes-list .note-row .note-text').allTextContents(), ['Make the headline bigger.'])
assert.equal(await phone.locator('#notes-hint').isVisible() ? await phone.locator('#notes-hint').textContent() : '', '', 'no hint with a note listed')
// A blockout has no Pick: Send takes the variant on screen, and says so on the desktop's button.
assert.equal(await shown(phone, '#pick-line'), false, 'no Pick line in a blockout')
assert.equal(await phone.locator('#send-button .label').textContent(), 'Send 1 note · next round from A')
assert.deepEqual(await smallTargets(phone), [], 'every target in the Notes sheet is 44 px or more')
await shot(phone, 'phone-notes-light.png')
await tap(phone, '#bar-notes')
await settle(phone)
console.log('ok  Send note shows with a note; in a blockout Send takes the variant on screen, with no Pick')

// ---- The Image sheet: the prompt, and Atlas Cloud's card says to save the key on the Mac.
await tap(phone, '#bar-image')
await settle(phone)
assert.equal(await sheet(phone), 'image')
const imagePanel = await box(phone, '#image-panel')
assert.ok(imagePanel.height <= 0.85 * 844 + 0.5 && Math.abs(imagePanel.y + imagePanel.height - bar.y) < 1, `the Image sheet sits on the bar, at most 85% high: ${JSON.stringify(imagePanel)}`)
await phone.locator('#atlas-card').scrollIntoViewIfNeeded()
assert.match(await phone.locator('#atlas-offline').textContent(), /^Save the key on your Mac/)
assert.deepEqual([await shown(phone, '#atlas-offline'), await shown(phone, '#atlas-form'), await shown(phone, '#atlas-more')], [true, false, false], 'no key field, and no ⋯ with Change key or Remove key, on the phone')
await noSideways(phone, 'with the Image sheet open')
assert.deepEqual(await smallTargets(phone), [], 'every target in the Image sheet is 44 px or more')
await phone.locator('#model-trigger').scrollIntoViewIfNeeded()
await tap(phone, '#model-trigger')
await phone.locator('#model-menu').waitFor()
assert.equal(await onTop(phone, '#model-menu'), true, 'the model menu shows over the sheet')
await phone.keyboard.press('Escape')
await phone.locator('#model-menu').waitFor({ state: 'hidden' })
assert.equal(await sheet(phone), 'image', 'Esc closes the menu, not the sheet')
await phone.locator('#image-scroll').evaluate(scroll => { scroll.scrollTop = 0 })
await shot(phone, 'phone-image-light.png')
await phone.touchscreen.tap(195, imagePanel.y / 2)
await settle(phone)
assert.equal(await sheet(phone), null)
console.log('ok  Image opens as a sheet; its Atlas Cloud card says to save the key on the Mac, with no key field')

// ---- ⋯: Download. Make picture is the bar's primary.
await tap(phone, '#more-button')
const rows = await phone.locator('#more-menu .more-row:visible').allTextContents()
assert.deepEqual(rows, ['Download', 'Download with labels'], 'the two downloads, no devices in a blockout')
assert.deepEqual(await smallTargets(phone), [], 'every row under ⋯ is 44 px or more')
const [download] = await Promise.all([phone.waitForEvent('download'), tap(phone, '#more-download')])
assert.match(download.suggestedFilename(), /^post_round-2_A-stack--1080x1350\.png$/)
assert.equal(await shown(phone, '#more-menu'), false, 'the menu closes after Download')
assert.match(await phone.locator('#bar-action .label').textContent(), /^Make picture · \$\d+\.\d\d$/, 'with no picture yet, the bar\'s primary makes one')
console.log(`ok  ⋯ holds Download: ${download.suggestedFilename()}; the bar's primary makes the picture`)

// ---- Send, with no agent waiting: to Nova in Orca, through its link, with the lab's folder and repo.
assert.equal(await phone.locator('#bar-send').evaluate(() => document.getElementById('send-button').title), 'Your agent isn\'t waiting, so notes go to Nova in Orca.')
assert.equal(await phone.locator('#agent-text').textContent(), 'Your agent isn\'t listening right now. Your notes are saved and wait for it.', 'the status bar says no one listens, and the notes keep')
await tap(phone, '#bar-send')
await toastSays(phone, 'Sent 1 note and your pick of A Stack to Nova in Orca.')
const layers = await phone.evaluate(() => ['toast', 'review-panel', 'image-panel', 'phone-bar'].map(id => Number(getComputedStyle(document.getElementById(id)).zIndex)))
assert.ok(layers[0] > Math.max(...layers.slice(1)), `the toast shows over the sheets and the bar: ${layers}`)
assert.equal(await phone.locator('#toast').evaluate(toast => getComputedStyle(toast).pointerEvents), 'none', 'a tap goes through the toast')
const toastBox = await box(phone, '#toast')
assert.ok(toastBox.y + toastBox.height <= bar.y, 'the toast shows above the bar')
const [sent] = sandbox.hooks.callsTo(novaLink)
assert.deepEqual({ ...sent.body, text: undefined }, { source: 'prontend-studio', kind: 'note', bot: 'bot:Nova', piece: labDir, text: undefined })
for (const part of ['Make the headline bigger.', `Lab folder: ${labDir}`, `Repo: ${repo}`, 'Pick: A Stack']) assert.ok(sent.body.text.includes(part), `the message has ${part}:\n${sent.body.text}`)
assert.equal(await shown(phone, '#bar-send'), false, 'once sent, Send note goes')
console.log('ok  Send note in the bar sends the notes and the pick to Nova in Orca')

// ---- Dark: the same views.
await tap(phone, '#theme-button')
assert.equal(await phone.evaluate(() => document.documentElement.dataset.theme), 'dark')
const barColour = page => page.locator('#phone-bar').evaluate(element => getComputedStyle(element).backgroundColor)
const darkBar = await barColour(phone)
await shot(phone, 'phone-canvas-dark.png')
await tap(phone, '#bar-notes')
await settle(phone)
await shot(phone, 'phone-notes-dark.png')
await tap(phone, '#bar-image')
await settle(phone)
assert.equal(await sheet(phone), 'image', 'Image swaps the open sheet')
await shot(phone, 'phone-image-dark.png')
await phone.touchscreen.tap(195, 20)
await settle(phone)
assert.equal(await sheet(phone), null, 'a tap on the top bar, outside the sheet, closes it')
await tap(phone, '#theme-button')
assert.notEqual(await barColour(phone), darkBar, 'the bar takes the theme\'s colours')
await phone.context().close()
console.log('ok  dark: the bar, the sheets and the canvas take the dark colours')

// ---- Keys: on a tablet with a keyboard, the desktop layout and its keys; on a phone with one, too.
const tablet = await open(link, { viewport: { width: 1024, height: 768 }, hasTouch: true })
assert.equal(await shown(tablet, '#phone-bar'), false, 'a tablet keeps the desktop layout')
await tablet.keyboard.press('2')
assert.equal(await variant(tablet), 1)
await tablet.keyboard.press('c')
assert.equal(await tablet.evaluate(() => document.body.dataset.annotate), 'true')
await tablet.keyboard.press('Escape')
// Narrowed to a phone, the Image panel turns into a closed sheet at once, with no slide.
await tablet.setViewportSize({ width: 390, height: 844 })
await tablet.locator('#phone-bar').waitFor()
await settle(tablet)
assert.deepEqual(await tablet.evaluate(() => (window.moved ?? []).filter(move => /panel/.test(move))), [], 'no sheet slides when the layout changes')
assert.deepEqual([await shown(tablet, '#image-panel'), await shown(tablet, '#review-panel'), await sheet(tablet)], [false, false, null])
await tablet.context().close()
const keyed = await open(link)
await keyed.keyboard.press('2')
assert.equal(await variant(keyed), 1, 'a phone with a keyboard takes keys too')
console.log('ok  keys work on a tablet and on a phone with a keyboard')

// ---- Nova has no Orca link: Send shows the notes in a sheet with a Copy button, and says why.
assert.deepEqual(sandbox.serve(['stop']).code, 0)
sandbox.unlink('bot:Nova')
const noOrca = sandbox.serve(['start'], sandbox.noOrca())
assert.equal(noOrca.code, 0, noOrca.err)
await keyed.reload()
await keyed.waitForSelector('body[data-ready="true"]')
await keyed.waitForFunction(() => document.body.dataset.reach === 'copy')
assert.equal(await keyed.locator('#send-button').getAttribute('title'), 'Nova has no Orca link yet, so Send copies the message for you to paste in its chat. Link it under Wake the agent, in the status bar.')
assert.equal(await keyed.locator('#agent-text').textContent(), 'Your notes are waiting for Nova in Orca', 'the status bar says the notes sent to Nova still wait for it')
await tap(keyed, '#bar-notes')
await settle(keyed)
await tap(keyed, '#general-button')
await keyed.locator('#note-text').fill('Warmer light.')
await tap(keyed, '#note-box button[type="submit"]')
await keyed.locator('#note-text').waitFor({ state: 'hidden' })
await tap(keyed, '#bar-send')
await keyed.locator('#copy-dialog').waitFor()
const copySheet = await box(keyed, '.copy-dialog')
assert.deepEqual([copySheet.x, copySheet.width, Math.round(copySheet.y + copySheet.height)], [0, 390, 844], 'the copy sheet sits at the foot')
assert.equal(await keyed.locator('#copy-why').textContent(), 'Nova has no Orca link yet. Copy the text, then paste it into your coding agent.')
const copyText = await keyed.locator('#copy-text').inputValue()
assert.ok(copyText.includes('Warmer light.'), copyText)
assert.deepEqual(await smallTargets(keyed), [], 'Copy and Close are 44 px or more')
await noSideways(keyed, 'with the copy sheet open')
assert.deepEqual([await onTop(keyed, '#copy-button'), await onTop(keyed, '#copy-close')], [true, true], 'the bar does not cover Copy or Close')
// Over plain HTTP on the Tailscale name the page is not a secure context, so it has no navigator.clipboard;
// the copy command copies what is selected.
assert.equal(await keyed.evaluate(() => window.isSecureContext || Boolean(navigator.clipboard)), false)
await keyed.evaluate(() => document.addEventListener('copy', () => {
  const text = document.activeElement
  window.copied = text.value.slice(text.selectionStart, text.selectionEnd)
}))
await tap(keyed, '#copy-button')
await toastSays(keyed, 'Copied. Paste it into your agent.')
assert.equal(await keyed.evaluate(() => window.copied), copyText)
assert.equal(sandbox.wakeCalls().length, 1, 'Nova was woken once, for the first Send')
await keyed.context().close()
console.log('ok  with no link for Nova, Send note shows the notes in a sheet with Copy, which copies them, and says why')

// ---- Orca here, but no bot set and none that built the lab: no bot is guessed. A fresh lab, with no
// note sent yet, so the status bar says it too. Send, the status bar and the copy sheet say no bot is
// set and how to set one; once config.json names one, with no restart, Send goes to it.
assert.equal(sandbox.serve(['stop']).code, 0)
sandbox.configure({})
sandbox.link('bot:Nova')
assert.equal(sandbox.serve(['start']).code, 0)
const freshDir = join(repo, '.blockout/fresh')
mkdirSync(freshDir, { recursive: true })
writeFileSync(join(freshDir, 'brief.md'), readFileSync(join(labDir, 'brief.md'), 'utf8'))
for (const round of ['round-1', 'round-2']) {
  cpSync(join(here, '../blockout/round-1'), join(freshDir, round), { recursive: true })
  execFileSync(process.execPath, [join(skills, 'blockout/scripts/round.mjs'), `.blockout/fresh/${round}`], { cwd: repo, env, encoding: 'utf8' })
}
const unset = await open(`http://${TAILSCALE_NAME}:${port}/${sandbox.token()}/${labId(freshDir)}/round-2.html`)
await unset.waitForFunction(() => document.body.dataset.reach === 'copy')
const SET_BOT = 'To send notes in Orca, set "orcaTo" in ~/.cache/prontend/config.json to the bot, such as "bot:Scout".'
assert.equal(await unset.locator('#send-button').getAttribute('title'), `No Orca bot is set to get this lab's notes yet, so Send copies the message for you to paste in your agent's chat. ${SET_BOT}`)
assert.equal(await unset.locator('#agent-text').textContent(), 'Your agent isn\'t listening right now, and no Orca bot is set to get notes, so Send copies them to paste in its chat.')
await tap(unset, '#bar-notes')
await settle(unset)
await tap(unset, '#general-button')
await unset.locator('#note-text').fill('Warmer light.')
await tap(unset, '#note-box button[type="submit"]')
await unset.locator('#note-text').waitFor({ state: 'hidden' })
await tap(unset, '#bar-send')
await unset.locator('#copy-dialog').waitFor()
assert.equal(await unset.locator('#copy-why').textContent(), `No Orca bot is set to get this lab's notes yet. Copy the text, then paste it into your coding agent. ${SET_BOT}`)
assert.ok((await unset.locator('#copy-text').inputValue()).includes('Warmer light.'))
assert.equal(sandbox.wakeCalls().length, 1, 'no bot was guessed: a bot was woken only for the first Send')
sandbox.configure({ orcaTo: 'bot:Nova' })
await unset.reload()
await unset.waitForFunction(() => document.body.dataset.reach === 'orca')
assert.equal(await unset.locator('#send-button').getAttribute('title'), 'Your agent isn\'t waiting, so notes go to Nova in Orca.', 'the bot set counts with no restart')
await unset.context().close()
console.log('ok  with no bot set, Send, the status bar and the copy sheet say so and how to set one, and no one is woken; a bot set in config.json counts with no restart')

// ---- Generate in the Image sheet, with a key in the Mac's environment and Atlas Cloud mocked: the same
// rest view as on a desktop, the same states, and every target 44 px or more.
const painter = await browser.newPage()
const modelImage = Buffer.from(await painter.evaluate(() => {
  const canvas = document.createElement('canvas')
  canvas.width = 864
  canvas.height = 1080
  const draw = canvas.getContext('2d')
  draw.fillStyle = 'seagreen'
  draw.fillRect(0, 0, 864, 1080)
  return canvas.toDataURL('image/png').split(',')[1]
}), 'base64')
await painter.close()
const atlas = await startAtlasMock({ output: modelImage })
assert.equal(sandbox.serve(['stop']).code, 0)
// launchd passes the server no key from the environment: it reads the Keychain's.
sandbox.saveKey(MOCK_KEY)
const withKey = sandbox.serve(['start'], { ATLASCLOUD_API_BASE: atlas.base, ATLASCLOUD_POLL_MS: '20' })
assert.equal(withKey.code, 0, withKey.err)
const gen = await open(link)
await tap(gen, '#bar-image')
await settle(gen)
await gen.waitForFunction(() => !document.getElementById('atlas-more').hidden, null, { timeout: 5000 })
await gen.locator('#generate').scrollIntoViewIfNeeded()
const genState = () => gen.evaluate(() => document.getElementById('generate').dataset.state)
const genParts = () => gen.evaluate(() => [...document.getElementById('generate').children].filter(part => part.checkVisibility()).map(part => part.id || part.className))
const genText = () => gen.evaluate(() => document.getElementById('generate').innerText.replace(/\s+/g, ' ').trim())
assert.deepEqual(await genParts(), ['section-title generate-head', 'model-picker', 'generate-row'], 'at rest: the head with ⋯, the model and the split row')
assert.equal(await genText(), 'Generate Nano Banana 2.1 1 Generate · $0.06', 'no connected line, no cost line, no key hints on a phone')
assert.deepEqual(await smallTargets(gen), [], 'every target of Generate at rest is 44 px or more')
await noSideways(gen, 'with Generate at rest')
if (shotsDir) {
  await gen.evaluate(() => { document.getElementById('toast').hidden = true })
  await gen.screenshot({ path: join(shotsDir, 'phone-generate-rest.png') })
  await gen.locator('#generate').screenshot({ path: join(shotsDir, 'phone-generate-rest-section.png') })
}
await tap(gen, '#atlas-more')
assert.deepEqual(await gen.locator('#atlas-menu > :visible').allInnerTexts(), ['Balance $22.83'], '⋯ on the phone: the balance alone; the key is changed on the Mac')
assert.equal(await onTop(gen, '#atlas-menu'), true)
await tap(gen, '#atlas-more')
assert.equal(await shown(gen, '#atlas-menu'), false, 'a second tap closes it')
await tap(gen, '#count-trigger')
assert.equal(await onTop(gen, '#count-menu'), true, 'the count\'s list shows over the sheet')
assert.deepEqual(await smallTargets(gen), [], 'its rows are 44 px or more')
await tap(gen, '#count-menu [data-count="2"]')
assert.deepEqual([await gen.locator('#generate-label').textContent(), await gen.locator('#generate-price').textContent()], ['Generate 2', '· $0.12'])
atlas.state.mode = 'slow'
await tap(gen, '#generate-button')
await gen.waitForFunction(() => /processing/.test(document.getElementById('generate-button').title), null, { timeout: 20000 })
assert.match(await gen.locator('#generate-label').textContent(), /^Generating… \d+ s$/)
assert.deepEqual(await smallTargets(gen), [], 'Cancel is 44 px or more')
await tap(gen, '#generate-cancel')
await gen.waitForFunction(() => document.getElementById('generate').dataset.state === 'rest')
await gen.waitForTimeout(500)
atlas.state.mode = 'ok'
await tap(gen, '#count-trigger')
await tap(gen, '#count-menu [data-count="1"]')
await tap(gen, '#generate-button')
await gen.waitForFunction(() => document.getElementById('generate').dataset.state === 'done', null, { timeout: 20000 })
assert.equal(await genText(), 'Generate Nano Banana 2.1 1 Added')
await gen.waitForFunction(() => document.getElementById('generate').dataset.state === 'rest', null, { timeout: 4000 })
atlas.state.mode = 'balance'
await gen.locator('#generate').scrollIntoViewIfNeeded()
await tap(gen, '#generate-button')
await gen.locator('#generate-error').waitFor({ timeout: 20000 })
assert.equal(await gen.locator('#generate-error-text').textContent(), 'Out of Atlas credit. Top up on Atlas Cloud, then try again.')
assert.deepEqual(await smallTargets(gen), [], 'Retry and Details are 44 px or more')
await tap(gen, '#generate-details-button')
assert.match(await gen.locator('#generate-details').textContent(), /^Atlas Cloud refused generateImage: 402 insufficient balance/)
await noSideways(gen, 'with an error under Generate')
atlas.state.mode = 'ok'
await tap(gen, '#generate-retry')
await gen.waitForFunction(() => document.getElementById('generate').dataset.state === 'done', null, { timeout: 20000 })
assert.equal(await shown(gen, '#generate-error'), false, 'Retry clears the line')
// Results in the sheet: the count in the head, and each result's download on with no hover, 44 px.
await gen.locator('#results').scrollIntoViewIfNeeded()
await gen.waitForTimeout(300)
const sheetResults = await gen.evaluate(() => ({
  head: [...document.getElementById('results-head').children].map(part => part.textContent).join(' '),
  saves: [...document.querySelectorAll('#results .result-save')].map((save) => {
    const box = save.getBoundingClientRect()
    return [save.title, getComputedStyle(save).opacity, Math.round(box.width), Math.round(box.height)]
  }),
}))
assert.deepEqual(sheetResults, { head: 'Results · 2', saves: [['Download result 2', '1', 44, 44], ['Download result 1', '1', 44, 44]] }, 'every result shows its download, 44 px')
assert.deepEqual(await smallTargets(gen), [], 'the results and their downloads are 44 px or more')
await noSideways(gen, 'with results in the sheet')
if (shotsDir) {
  await gen.evaluate(() => { document.getElementById('toast').hidden = true })
  await gen.locator('#results-panel').screenshot({ path: join(shotsDir, 'phone-results.png') })
}
const [savedResult] = await Promise.all([gen.waitForEvent('download'), tap(gen, '#results .result-card:last-child .result-save')])
assert.equal(savedResult.suggestedFilename(), await gen.locator('#results .result-card:last-child .result-thumb').getAttribute('data-file'), 'a tap saves that result')
await gen.context().close()
await atlas.close()
console.log('ok  Generate in the Image sheet: the head with ⋯, the model and the split row, 44 px targets; the count\'s list, running with Cancel, Added, and an error with Retry and Details, as on a desktop; Results · 2 with each download on and 44 px')

// ---- 1440x900 from disk: the page draws exactly as it does with the phone's styles and parts taken out.
const desktop = await open(pathToFileURL(join(labDir, 'round-2.html')).href, { viewport: { width: 1440, height: 900 } })
assert.deepEqual(await desktop.locator('.phone-only').evaluateAll(parts => parts.filter(part => getComputedStyle(part).display !== 'none').map(part => part.id || part.className)), [], 'no phone part shows on a desktop')
await desktop.mouse.move(1430, 890)
// The page settles first: studio.js, read on the first poll, redraws the Atlas Cloud card.
let before = await desktop.screenshot()
for (let tries = 0; tries < 20; tries++) {
  await desktop.waitForTimeout(250)
  const again = await desktop.screenshot()
  if (again.equals(before)) break
  before = again
}
await shot(desktop, 'desktop.png')
const phoneCss = readFileSync(join(skills, 'design-loop/scripts/phone.css'), 'utf8')
const stripped = await desktop.evaluate(css => {
  const style = [...document.querySelectorAll('style')].find(element => element.textContent.includes(css))
  if (!style) return false
  style.textContent = style.textContent.replace(css, '')
  for (const part of document.querySelectorAll('.phone-only')) part.remove()
  return true
}, phoneCss)
assert.equal(stripped, true, 'phone.css is in the page')
const after = await desktop.screenshot()
assert.ok(before.equals(after), 'the desktop draws the same without the phone\'s styles and parts')
await desktop.context().close()
console.log('ok  1440x900 from disk: no phone part shows, and the page is pixel for pixel the same without them')

await browser.close()
assert.equal(sandbox.serve(['stop']).code, 0)
assert.deepEqual(errors, [], 'no page errors')
console.log('phone checks passed')
