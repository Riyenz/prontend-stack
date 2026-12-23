// Drives the design-loop studio in Chromium. Builds rounds with the fixture lab in a temp repo, then
// checks annotate mode, notes that survive a reload and a new round, the copy for the agent, and the
// old keys, and Final. Then runs theme.test.mjs, light and dark, changes.test.mjs, what changed
// since the round before, pick.test.mjs, the pick of one concept or variant, serve.test.mjs, the studio
// server for a phone over Tailscale, phone.test.mjs, the phone layout, improve.test.mjs, Improve mode,
// inbox.test.mjs, how inbox.mjs listens and ends, and captions.test.mjs, the captions of Ready to post.
// Run: node test/design-loop/studio.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { checkRoundCounter } from './round-counter.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/design-loop/scripts')
const shotsDir = process.argv[2] ? resolve(process.argv[2]) : null

const repo = mkdtempSync(join(tmpdir(), 'design-loop-test-'))
mkdirSync(join(repo, '.claude/skills/design-lab'), { recursive: true })
writeFileSync(join(repo, '.claude/skills/design-lab/lab.json'), JSON.stringify({ build: `node ${JSON.stringify(join(here, 'lab/build.mjs'))} {round} {dist}` }))
const screenDir = join(repo, '.design-lab/billing')
cpSync(join(here, 'round-1'), join(screenDir, 'round-1'), { recursive: true })
const run = (script, arg) => execFileSync(process.execPath, [join(scripts, script), arg], { cwd: repo, encoding: 'utf8' })
run('round.mjs', '.design-lab/billing/round-1')
console.log(`verify.mjs: ${run('verify.mjs', '.design-lab/billing/round-1.html').split('\n').find(line => line.startsWith('screens:'))}`)

const browser = await launchChromium()
const errors = []
const roundUrl = file => pathToFileURL(join(screenDir, file)).href

async function openStudio({ clipboard, url = roundUrl('round-1.html') }) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, permissions: clipboard ? ['clipboard-read', 'clipboard-write'] : [] })
  // Playwright sets navigator.webdriver, which stops the studio from following new rounds. Hide it.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  if (!clipboard) {
    await context.addInitScript(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'))
      document.execCommand = () => false
    })
  }
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  // A refused connection is expected once: the send to an inbox that is gone.
  page.on('console', message => message.type() === 'error' && !message.text().includes('ERR_CONNECTION_REFUSED') && errors.push(message.text()))
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}

const page = await openStudio({ clipboard: true })
const screen = page.frameLocator('#screen')
const noteText = page.locator('#note-text')
const view = () => page.evaluate(() => `${document.body.dataset.variant} ${document.body.dataset.device}`)
async function shot(name) {
  if (!shotsDir) return
  await settle()
  await page.screenshot({ path: join(shotsDir, name) })
}
const pinCount = () => page.locator('#pins .pin').count()
const rows = () => page.locator('#notes-list .note-row').allTextContents()

// Waits until the screen has handled every message the studio sent it, such as a variant switch.
const settle = () => page.evaluate(() => new Promise((resolve) => {
  const screenWindow = document.getElementById('screen').contentWindow
  screenWindow.addEventListener('message', function onPing(event) {
    if (event.data !== 'test:settle') return
    screenWindow.removeEventListener('message', onPing)
    resolve()
  })
  screenWindow.postMessage('test:settle', '*')
}))

// An element's box inside the scaled frame, in page pixels.
async function boxOnPage(target) {
  const box = await target.evaluate(element => element.getBoundingClientRect().toJSON())
  const frame = await page.evaluate(() => {
    const iframe = document.getElementById('screen')
    const rect = iframe.getBoundingClientRect()
    return { x: rect.x, y: rect.y, scale: rect.width / iframe.offsetWidth }
  })
  return { x: frame.x + box.x * frame.scale, y: frame.y + box.y * frame.scale, width: box.width * frame.scale, height: box.height * frame.scale }
}

async function pointOn(target) {
  const box = await boxOnPage(target)
  return [box.x + box.width / 2, box.y + box.height / 2]
}

async function clickScreen(selector) {
  await settle()
  const [x, y] = await pointOn(screen.locator(selector).first())
  await page.mouse.click(x, y)
  await noteText.waitFor()
}

async function pin(selector, text) {
  await clickScreen(selector)
  const hint = await page.locator('#note-target').textContent()
  await noteText.fill(text)
  await page.keyboard.press('Enter')
  await noteText.waitFor({ state: 'hidden' })
  return hint
}

const toastSays = text => page.waitForFunction(expected => document.getElementById('toast').textContent === expected, text, { timeout: 3000 })

async function key(name, expected) {
  await page.keyboard.press(name)
  if (expected) assert.equal(await view(), expected, `after key ${name}`)
}

// The mode badge says a design-loop round is UI; its device size is plain text, not a ratio menu.
const badge = page.locator('#mode-badge')
assert.equal(await badge.textContent(), 'UI')
assert.equal(await badge.getAttribute('title'), 'UI: a screen built from the repo\'s own components')
const [brandBox, badgeBox, nameBox] = await Promise.all(['.brand-name', '#mode-badge', '.screen-name'].map(selector => page.locator(selector).boundingBox()))
assert.ok(brandBox.x + brandBox.width <= badgeBox.x && badgeBox.x + badgeBox.width <= nameBox.x, 'the badge sits after the wordmark, before the screen name')
assert.deepEqual(await badge.evaluate(element => [getComputedStyle(element).fontSize, getComputedStyle(element).textTransform, getComputedStyle(element).backgroundColor]), ['13px', 'none', 'rgba(0, 0, 0, 0)'], 'the badge is quiet: the bar\'s text size, no uppercase, no fill')
assert.deepEqual([await page.locator('#size').isVisible(), await page.locator('#ratio-trigger').isVisible()], [true, false])
console.log('ok  the UI badge after the wordmark; no ratio menu in a design-loop round')

// Variants are tabs in a strip above the canvas: a click or a number key shows one, and its tab is filled.
const tabs = page.locator('.variant-strip #variants button[data-index]')
const [strip, stage] = await Promise.all(['.variant-strip', '#stage'].map(selector => page.locator(selector).boundingBox()))
assert.ok(strip.height === 48 && strip.y + strip.height <= stage.y, `a 48 px strip above the canvas: ${JSON.stringify(strip)}`)
const tabState = () => tabs.evaluateAll(buttons => buttons.map(button => [['.mark', '.label', 'kbd'].map(part => button.querySelector(part)?.textContent).join(' '), button.getAttribute('aria-pressed'), getComputedStyle(button).backgroundColor !== 'rgba(0, 0, 0, 0)']))
assert.deepEqual((await tabState()).map(([, pressed, filled]) => [pressed, filled]), [['true', true], ['false', false]], 'the first tab is shown and filled')
assert.deepEqual((await tabState()).map(([text]) => text), ['A Card 1', 'B List 2'], 'a tab shows its letter, name and number key')
await tabs.nth(1).click()
assert.deepEqual([await view(), (await tabState()).map(([, pressed]) => pressed)], ['B-list desktop', ['false', 'true']], 'a click on a tab shows it')
await page.keyboard.press('1')
assert.deepEqual([await view(), (await tabState()).map(([, pressed]) => pressed)], ['A-card desktop', ['true', 'false']], 'key 1 shows the first tab')
assert.equal(await page.locator('#strip-size').textContent(), 'Desktop · 1440 × 900', 'the device and size sit at the right of the strip')
console.log('ok  variant tabs above the canvas switch by click and by number key')

// A UI round has no Image panel and no ] key.
assert.equal(await page.locator('#image-panel').isVisible(), false, 'no Image panel in a UI round')
await page.keyboard.press(']')
assert.equal(await page.locator('#image-panel').isVisible(), false, '] does nothing')
await page.keyboard.press('?')
assert.deepEqual([await page.locator('#help').isVisible(), await page.locator('#image-help').isVisible()], [true, false], '? does not list ]')
await page.keyboard.press('Escape')
console.log('ok  no Image panel in a UI round')

// At 1280 × 720 the step's primary stays on screen, at the right end of the step bar.
await page.setViewportSize({ width: 1280, height: 720 })
const primaryBox = await page.locator('#step-primary').boundingBox()
assert.ok(primaryBox.y >= 0 && primaryBox.x + primaryBox.width <= 1280 && primaryBox.x + primaryBox.width > 1240, `the primary is inside the window, at the right: ${JSON.stringify(primaryBox)}`)
await page.setViewportSize({ width: 1600, height: 1000 })
console.log('ok  the step\'s primary stays visible at 1280 × 720')

// The old keys.
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
await page.waitForSelector('body[data-live="true"]')
assert.equal(await view(), 'A-card desktop')
await key('2', 'B-list desktop')
await key('ArrowDown', 'B-list--empty desktop')
await key('ArrowUp', 'B-list desktop')
await key('p', 'B-list phone')
await key('t', 'B-list tablet')
await key('d', 'B-list desktop')
await key('?')
assert.equal(await page.locator('#help').isVisible(), true, '? opens the shortcuts card')
assert.equal(await page.locator('#help').getByText('Download', { exact: false }).count(), 2, 'the card has the download keys in the markup')
assert.equal(await page.locator('#help').getByText('Download', { exact: false }).first().isVisible(), false, 'but a design-loop round does not list them')
await key('Escape')
assert.equal(await page.locator('#download').isVisible(), false, 'a design-loop round has no Download button')
assert.equal(await page.locator('#prompt-panel').isVisible(), false, 'a design-loop round has no Prompt section')
assert.equal(await page.locator('#help').getByText('Copy the prompt').isVisible(), false, 'nor lists its key')
let downloaded = false
page.once('download', () => { downloaded = true })
await key('s', 'B-list desktop')
assert.equal(downloaded, false, 'S downloads nothing in a design-loop round')
await key('g', 'B-list desktop')
assert.equal((await page.locator('#toast').textContent()).includes('prompt'), false, 'G copies no prompt in a design-loop round')
assert.equal(await page.locator('#help').isVisible(), false, 'Esc closes the shortcuts card')
await key('1', 'A-card desktop')
await screen.locator('#customer-note').click()
await page.keyboard.type('2p')
assert.equal(await view(), 'A-card desktop', 'typing in a field inside the screen fires no key')
await screen.locator('h1').click()
await key('2', 'B-list desktop')
await key('1', 'A-card desktop')
console.log('ok  old keys, also inside the screen')

// Annotate mode: C, then pins on 2 variants and 2 devices.
await key('c')
assert.equal(await page.evaluate(() => document.body.dataset.annotate), 'true')
await settle()
await page.mouse.move(...await pointOn(screen.locator('[data-testid="invoice-total"]')))
await page.locator('#hover-box').waitFor()
assert.equal(await page.locator('#hover-label').textContent(), 'dd', 'hover outlines the element a click selects')
await clickScreen('[data-testid="invoice-total"]')
assert.equal(await page.locator('#note-target').textContent(), 'dd "₱12,400.00", nearest [data-testid="invoice-total"]')
assert.deepEqual(await page.locator('#note-crumbs .crumb').allTextContents(), ['Whole screen', 'main.page', 'section#invoice-summary', 'dl.totals', 'div.total', 'dd'])
await page.locator('#note-crumbs .crumb', { hasText: 'dl.totals' }).click()
assert.match(await page.locator('#note-target').textContent(), /^dl "Subtotal .*", nearest #invoice-summary$/, 'a crumb widens the note to its container')
const outline = await page.locator('.pin-box[data-active="true"]').boundingBox()
const totals = await boxOnPage(screen.locator('dl.totals'))
assert.ok(['x', 'y', 'width', 'height'].every(side => Math.abs(outline[side] - totals[side]) < 2), `outline ${JSON.stringify(outline)} is not on dl.totals ${JSON.stringify(totals)}`)
await noteText.pressSequentially('Make the total the biggest thing on the card. 1 2 p t d n c ?')
for (const name of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) await page.keyboard.press(name)
assert.equal(await view(), 'A-card desktop', 'typing in a note switches no variant or device')
assert.equal(await page.locator('#help').isVisible(), false, 'typing ? in a note opens no card')
assert.equal(await page.evaluate(() => document.body.dataset.annotate), 'true', 'typing c in a note keeps annotate mode')
await noteText.fill('Make the total the biggest thing on the card.')
await shot('annotate-note-open.png')
await page.keyboard.press('Enter')
await noteText.waitFor({ state: 'hidden' })
await pin('[data-testid="send-invoice"]', 'Put Send invoice on the right, next to the total.')
await clickScreen('#customer-note')
assert.equal(await screen.locator('#customer-note').evaluate(input => input === document.activeElement), false, 'a click in annotate mode never reaches the screen')
await page.keyboard.press('Escape')
await key('p', 'A-card phone')
assert.equal(await pin('#customer-note', 'On phone this field is too low; move it above the totals.'), 'input "Thanks for your order", nearest #customer-note')
await key('2', 'B-list phone')
await pin('tbody tr:nth-child(2) td', 'Item names wrap on phone. Let the amount column shrink first.')
await key('d', 'B-list desktop')
assert.equal(await pin('.button:not(.primary)', 'Make Download PDF a text link.'), 'button "Download PDF", nearest button.button', 'the app\'s mount point is no hint')
assert.deepEqual(await page.locator('#pins .pin').allTextContents(), ['5'])
console.log('ok  hover outline, a note widened to its container, pins on A-card and B-list, desktop and phone; typing in a note fires no key')

// Esc cancels a new pin, and drops nothing.
await clickScreen('h1')
await noteText.fill('discard me')
await page.keyboard.press('Escape')
assert.equal(await noteText.isVisible(), false)
assert.equal(await pinCount(), 1, 'Esc leaves no pin')
assert.equal((await rows()).length, 5)
console.log('ok  Esc cancels a new note')

// One general note for the round.
await page.click('#general-button')
await noteText.fill('Too many boxes. Keep one level of card.')
await page.keyboard.press('Enter')
assert.equal(await page.locator('#general-button').isVisible(), false, 'only one general note per round')
console.log('ok  general note')

// Pins show only on their own screen and device.
await key('ArrowDown', 'B-list--empty desktop')
assert.equal(await pinCount(), 0)
await key('ArrowUp', 'B-list desktop')
await key('t', 'B-list tablet')
assert.equal(await pinCount(), 0)
await key('d', 'B-list desktop')
await key('1', 'A-card desktop')
assert.deepEqual(await page.locator('#pins .pin').allTextContents(), ['1', '2'])
console.log('ok  pins show only for their variant, screen and device')

// Shift+C hides the notes on the screen, and Z switches between fit and actual size.
await key('Shift+C')
assert.equal(await page.locator('#pins .pin').first().isVisible(), false, 'Shift+C hides the pins')
await key('Shift+C')
assert.equal(await page.locator('#pins .pin').first().isVisible(), true, 'Shift+C shows them again')
await key('z')
assert.equal(await page.evaluate(() => document.getElementById('screen').getBoundingClientRect().width), 1440, 'Z shows the screen at actual size')
assert.equal(await page.locator('#zoom-label').textContent(), '100%')
await key('z')
assert.equal(await page.locator('#zoom-label').textContent(), 'Fit')
console.log('ok  Shift+C hides and shows notes; Z toggles actual size')

// Pins keep their place when the frame shrinks to fit. A pin points from 75% across and down its badge.
const pinPlace = () => page.evaluate(() => {
  const device = document.getElementById('device').getBoundingClientRect()
  const pin = document.querySelector('#pins .pin').getBoundingClientRect()
  return [(pin.x + pin.width * 0.75 - device.x) / device.width, (pin.y + pin.height * 0.75 - device.y) / device.height, device.width]
})
const before = await pinPlace()
await page.setViewportSize({ width: 1100, height: 760 })
await page.waitForFunction(width => document.getElementById('device').getBoundingClientRect().width < width - 100, before[2])
const after = await pinPlace()
assert.ok(Math.abs(after[0] - before[0]) < 0.005 && Math.abs(after[1] - before[1]) < 0.005, `pin moved: ${before} -> ${after}`)
await shot('annotate-small-window.png')
await page.setViewportSize({ width: 1600, height: 1000 })
console.log(`ok  pin stays at ${(before[0] * 100).toFixed(1)}%, ${(before[1] * 100).toFixed(1)}% when the frame shrinks from ${Math.round(before[2])} to ${Math.round(after[2])} px`)

// Notes survive a reload.
await page.reload()
await page.waitForSelector('body[data-ready="true"]')
assert.equal((await rows()).length, 6)
assert.equal(await view(), 'A-card desktop')
assert.deepEqual(await page.locator('#pins .pin').allTextContents(), ['1', '2'])
console.log('ok  6 notes and their pins survive a reload')

// Outlines follow their element when the screen scrolls.
await screen.locator('body').evaluate((body) => { body.style.paddingBottom = '1500px' })
await settle()
const badgeTop = () => page.evaluate(() => document.querySelector('#pins .pin').getBoundingClientRect().top)
const topBefore = await badgeTop()
await screen.locator('body').evaluate(() => window.scrollBy(0, 150))
await page.waitForFunction(before => document.querySelector('#pins .pin').getBoundingClientRect().top < before - 50, topBefore)
const frameScale = await page.evaluate(() => document.getElementById('screen').getBoundingClientRect().width / 1440)
const moved = topBefore - await badgeTop()
assert.ok(Math.abs(moved - 150 * frameScale) < 2, `pin moved ${moved}px, expected ${150 * frameScale}`)
await screen.locator('body').evaluate((body) => {
  window.scrollTo(0, 0)
  body.style.paddingBottom = ''
})
console.log(`ok  a scroll of 150 px moves the pin ${moved.toFixed(1)} px at ${Math.round(frameScale * 100)}% scale`)

// The list: a click jumps to the pin and opens it to edit or delete.
await page.locator('#notes-list .note-row', { hasText: 'Item names wrap' }).click()
assert.equal(await view(), 'B-list phone')
assert.equal(await noteText.inputValue(), 'Item names wrap on phone. Let the amount column shrink first.')
await noteText.fill('Item names wrap on phone. Shrink the amount column first.')
await page.keyboard.press('Enter')
assert.ok((await rows()).some(row => row.includes('Shrink the amount column first.')))
await pin('h1', 'temporary')
await page.locator('#notes-list .note-row', { hasText: 'temporary' }).click()
await page.click('#note-delete')
assert.equal((await rows()).length, 6)
assert.ok(!(await rows()).some(row => row.includes('temporary')))
await key('Escape')
assert.equal(await page.evaluate(() => document.body.dataset.annotate), 'false', 'Esc with no note open stops annotating')
await key('1', 'A-card phone')
await key('d', 'A-card desktop')
await shot('annotate-notes-list.png')
console.log('ok  list jumps, edits and deletes')

// Send notes with no agent waiting copies the notes: ⌘↵ or Ctrl+↵.
assert.equal(await page.locator('#send-button .label').textContent(), 'Send 6 notes · another round')
await key('ControlOrMeta+Enter')
await toastSays('Couldn\'t reach your agent. The message is copied: paste it in its chat.')
await shot('copied.png')
const copied = await page.evaluate(() => navigator.clipboard.readText())
for (const part of [
  'Screen folder: .design-lab/billing',
  'Round: round-1 (.design-lab/billing/round-1.html)',
  '## General note\n\nToo many boxes. Keep one level of card.',
  '## Variant A-card\n\n### Screen Default (file round-1/A-card.*)\n\nDesktop, 1440 × 900:\n- Pin 1: Make the total the biggest thing on the card.',
  '  Element: dl "Subtotal',
  '  Path: main.page > section#invoice-summary > dl.totals\n  Box: ',
  '  Element: button "Send invoice", nearest [data-testid="send-invoice"]',
  'Phone, 390 × 844:\n- Pin 3:',
  '## Variant B-list',
  'Next: use the design-loop skill. In .design-lab/billing, copy round-1/ to round-2/',
]) assert.ok(copied.includes(part), `clipboard lacks: ${part}`)
assert.ok(copied.indexOf('## Variant A-card') < copied.indexOf('## Variant B-list'))
assert.ok(copied.indexOf('Pin 5') < copied.indexOf('Pin 4'), 'B-list desktop comes before B-list phone')
assert.ok((await rows()).every(row => row.includes('Sent')), 'every copied note is marked Sent')
assert.equal(await page.locator('#send-button').isVisible(), false, 'with every note sent, Send notes goes')
console.log(`ok  copy for agent\n\n----- clipboard -----\n${copied}----- end -----\n`)

// After a copy, C sends only new notes.
await key('c')
await pin('h1', 'Say which customer this is in the title.')
assert.equal(await page.locator('#send-button').getAttribute('title'), 'Couldn\'t reach anyone, so Send copies the message for you to paste in your agent\'s chat.')
assert.match(await page.locator('#agent-text').textContent(), /^Copied at \d\d:\d\d\. Paste it in your agent's chat: this tab moves on when round 2 is built\.$/, 'the status bar says the message was copied, and what it waits for')
await page.click('#send-button')
await toastSays('Couldn\'t reach your agent. The message is copied: paste it in its chat.')
const second = await page.evaluate(() => navigator.clipboard.readText())
assert.ok(second.includes('Pin 6: Say which customer') && !second.includes('Pin 1:'), 'second copy holds only the new note')
console.log('ok  a second send, from the panel button, holds only notes not sent yet')

// Send notes to a waiting agent: while inbox.mjs waits, C sends the notes straight to it.
const inboxFile = join(screenDir, 'inbox.js')
const readInbox = () => JSON.parse(readFileSync(inboxFile, 'utf8').match(/designLabInbox\((.*)\)/s)[1])
const post = (port, token, headers) => new Promise((resolve, reject) => {
  const sending = request({ host: '127.0.0.1', port, path: `/notes?token=${token}`, method: 'POST', headers: { 'Content-Type': 'text/plain', ...headers } }, (response) => {
    response.resume()
    resolve(response.statusCode)
  })
  sending.on('error', reject)
  sending.end('Pin 1: injected')
})
const agentIs = state => page.waitForFunction(expected => document.body.dataset.agent === expected, state, { timeout: 5000 })
assert.equal(readInbox(), null, 'round.mjs writes an empty inbox.js')
const helper = spawn(process.execPath, [join(scripts, 'inbox.mjs'), '.design-lab/billing'], { cwd: repo })
let helperOut = ''
helper.stdout.on('data', (chunk) => { helperOut += chunk })
const helperExit = new Promise(resolve => helper.on('exit', resolve))
await agentIs('listening')
const { port, token } = readInbox()
assert.equal(await post(port, 'wrong', {}), 403, 'a wrong token is refused')
assert.equal(await post(port, token, { Origin: 'https://example.com' }), 403, 'a web page is refused')
assert.equal(await page.locator('#send-button').getAttribute('title'), 'Sends to your agent, who is listening.')
await pin('h1', 'Name the bakery in the title.')
await key('ControlOrMeta+Enter')
await toastSays('Sent 1 note to your agent.')
assert.equal(await helperExit, 0)
assert.ok(helperOut.includes('Design notes from the design-loop studio.') && helperOut.includes('- Pin 7: Name the bakery in the title.'), helperOut)
assert.equal(readInbox(), null, 'inbox.mjs clears inbox.js when it ends')
assert.equal(readdirSync(join(screenDir, 'notes')).filter(name => name.endsWith('.md')).length, 1, 'inbox.mjs saves the notes')
await agentIs('away')
console.log(`ok  send notes to a waiting agent: inbox.mjs got the notes and ended\n\n----- inbox.mjs output -----\n${helperOut}----- end -----\n`)

// An inbox.js left by a helper that died: C falls back to the clipboard. The studio asks it again for
// about 10 s, saying so under Send, before it lets it go.
writeFileSync(inboxFile, `designLabInbox(${JSON.stringify({ port, token: 'left-behind' })})\n`)
await agentIs('listening')
await key('ControlOrMeta+Enter')
await toastSays('Couldn\'t reach your agent. The message is copied: paste it in its chat.')
assert.ok((await page.evaluate(() => navigator.clipboard.readText())).includes('Pin 7: Name the bakery'))
assert.equal(await page.locator('#send-button').getAttribute('title'), 'Checking that your agent still listens…')
await page.waitForFunction(() => document.body.dataset.agent === 'away', null, { timeout: 15000 })
await page.waitForTimeout(2000)
assert.equal(await page.evaluate(() => document.body.dataset.agent), 'away', 'a dead inbox is not offered again')
writeFileSync(inboxFile, 'designLabInbox(null)\n')
console.log('ok  a dead inbox falls back to copy')

// A new round: the tab waits while a note is open, then moves, keeping variant, screen, device and mode.
await key('2', 'B-list desktop')
await clickScreen('h1')
await noteText.fill('draft written while round 2 builds')
writeFileSync(join(screenDir, 'brief.md'), '# Billing\n\n- round-1: First take on the invoice.\n- round-2: Bigger total; Send invoice by email.\n')
cpSync(join(screenDir, 'round-1'), join(screenDir, 'round-2'), { recursive: true })
run('round.mjs', '.design-lab/billing/round-2')
await page.waitForTimeout(3500)
assert.ok(page.url().endsWith('round-1.html#v=2&s=1&d=desktop&n=1'), `moved while a note was open: ${page.url()}`)
await page.keyboard.press('Enter')
await page.waitForURL(/round-2\.html/, { timeout: 5000 })
await page.waitForSelector('body[data-ready="true"]')
assert.equal(await view(), 'B-list desktop')
assert.equal(await page.evaluate(() => document.body.dataset.annotate), 'true')
assert.equal((await rows()).length, 0, 'round 2 starts with no notes')
await page.waitForSelector('body[data-live="true"]')
await page.waitForFunction(() => document.querySelector('#round-count')?.textContent === 'of 2')
const trigger = page.locator('#round-trigger')
assert.equal(await page.locator('#round-current').textContent(), 'Round 2')
assert.equal(await page.locator('#round-count').textContent(), 'of 2', 'the switcher says how many rounds there are')
assert.equal(await page.locator('#round-next').isDisabled(), true, 'next is disabled on the latest round')
assert.equal(await page.locator('#round-prev').isDisabled(), false)
assert.equal(await page.locator('#round-menu').isVisible(), false, 'the round list starts closed')
await key('r')
await page.locator('#round-menu').waitFor()
const listed = await page.locator('#round-menu button').evaluateAll(rows => rows.map(row => `${row.querySelector('.round-row-title').firstChild.textContent}${row.querySelector('.round-tag') ? ' (Latest)' : ''}${row.getAttribute('aria-pressed') === 'true' ? '*' : ''}: ${row.querySelector('.round-row-summary')?.textContent}`))
assert.deepEqual(listed, ['Round 2 (Latest)*: Bigger total; Send invoice by email.', 'Round 1: First take on the invoice.'], 'the round list is newest first, the current round pressed, each with its summary')
for (const summary of ['Bigger total; Send invoice by email.', 'First take on the invoice.']) assert.equal(await page.locator('#round-menu').getByText(summary).isVisible(), true, `${summary} is visible in the list`)
assert.equal(await trigger.getAttribute('aria-expanded'), 'true')
await key('Escape')
await page.locator('#round-menu').waitFor({ state: 'hidden' })
assert.equal(await trigger.getAttribute('aria-expanded'), 'false', 'Esc closes the round list')
assert.equal(await page.locator('#older-strip').isVisible(), false, 'the latest round shows no older-round strip')
await key('ArrowLeft')
await page.waitForURL(/round-1\.html/)
await page.waitForSelector('body[data-ready="true"]')
assert.equal((await rows()).length, 9, 'round 1 keeps its notes, with the draft saved')
console.log(`ok  new round waits for the open note, then moves; round 1 keeps its notes\n    round list: ${listed.join(' / ')}`)

// Going back: an older round says so, and Continue asks for the next round from it.
await page.locator('#older-strip').waitFor()
assert.equal(await page.locator('#round-name').textContent(), 'Round 1')
await page.click('#continue-here')
await toastSays('Couldn\'t reach your agent. The message is copied: paste it in its chat. The next round starts from Round 1.')
const goBack = await page.evaluate(() => navigator.clipboard.readText())
for (const part of ['Go back: build the next round from round-1, not from round-2, the latest.', 'Pin 8: draft written while round 2 builds', 'copy round-1/ to round-3/, apply every note above there']) assert.ok(goBack.includes(part), `go-back message lacks: ${part}\n${goBack}`)
await page.click('#continue-here')
await toastSays('Couldn\'t reach your agent. The message is copied: paste it in its chat.')
const bareGoBack = await page.evaluate(() => navigator.clipboard.readText())
assert.ok(bareGoBack.includes('copy round-1/ to round-3/, log the go-back in brief.md, then build and check round-3.') && !bareGoBack.includes('- Pin'), bareGoBack)
assert.equal(await page.locator('#step-primary .label').textContent(), 'Go to round 2', 'on an older round the primary goes to the newest')
await page.click('#step-primary')
await page.waitForURL(/round-2\.html/)
console.log(`ok  going back: Continue from Round 1 asks for round-3 from round-1\n\n----- go-back message -----\n${bareGoBack}----- end -----\n`)

// Clipboard blocked: the text shows in a selected box instead.
const blocked = await openStudio({ clipboard: false })
await blocked.keyboard.press('c')
const blockedFrame = await blocked.evaluate(() => document.getElementById('screen').getBoundingClientRect().toJSON())
await blocked.mouse.click(blockedFrame.x + blockedFrame.width / 2, blockedFrame.y + 60)
await blocked.locator('#note-text').fill('Fallback check.')
await blocked.keyboard.press('Enter')
// Round 1 is an older round now, once the tab has read rounds.js: Send asks first, and says so.
await blocked.locator('#older-strip').waitFor()
await blocked.keyboard.press('ControlOrMeta+Enter')
await blocked.locator('#final-dialog').waitFor()
assert.deepEqual([await blocked.locator('#final-older').textContent(), await blocked.locator('#final-confirm').textContent()], ['You\'re on round 1. Round 2 is newer. Send from round 1 anyway?', 'Send anyway'], 'a send from an older round warns first')
await blocked.click('#final-confirm')
await blocked.locator('#copy-dialog').waitFor()
const selection = await blocked.evaluate(() => {
  const area = document.getElementById('copy-text')
  return { selected: area.selectionStart === 0 && area.selectionEnd === area.value.length, text: area.value }
})
assert.ok(selection.selected && selection.text.includes('Pin 1: Fallback check.'), 'fallback box holds the selected text')
if (shotsDir) await blocked.screenshot({ path: join(shotsDir, 'copy-fallback.png') })
await blocked.keyboard.press('Escape')
assert.equal(await blocked.locator('#copy-dialog').isVisible(), false)
console.log('ok  blocked clipboard falls back to a selected text box')

// Screens sort by number value, show readable names, and a variant switch keeps the screen by name.
const compareDir = join(repo, '.design-lab/compare/round-1')
mkdirSync(compareDir, { recursive: true })
for (const label of ['A-mine--1-start', 'A-mine--9-dossier', 'B-other--1-start', 'B-other--2-ask', 'B-other--9-dossier', 'B-other--10-end']) {
  writeFileSync(join(compareDir, `${label}.html`), `<main class="page"><h1>${label}</h1></main>\n`)
}
run('round.mjs', '.design-lab/compare/round-1')
const compare = await (await browser.newContext({ viewport: { width: 1600, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] })).newPage()
compare.on('pageerror', error => errors.push(error.message))
await compare.goto(pathToFileURL(join(repo, '.design-lab/compare/round-1.html')).href)
await compare.waitForSelector('body[data-ready="true"]')
const compareView = () => compare.evaluate(() => document.body.dataset.variant)
const tabNames = selector => compare.locator(selector).evaluateAll(tabs => tabs.map(tab => [...tab.querySelectorAll('.mark, .number, .label')].map(part => part.textContent).join(' ')))
assert.deepEqual(await tabNames('[data-design-variants] button[data-index]'), ['A Mine', 'B Other'])
await compare.keyboard.press('ArrowDown')
assert.equal(await compareView(), 'A-mine--9-dossier')
await compare.keyboard.press('2')
assert.equal(await compareView(), 'B-other--9-dossier', 'a variant switch keeps the screen with the same name')
assert.deepEqual(await tabNames('[data-design-screens] button'), ['1 Start', '2 Ask', '9 Dossier', '10 End'], 'screen 10 comes after screen 9')
await compare.keyboard.press('ArrowDown')
await compare.keyboard.press('1')
assert.equal(await compareView(), 'A-mine--9-dossier', 'a screen the variant does not have keeps the place in the list')
console.log('ok  screens in number order with readable names; a variant switch keeps the screen')

// A note on the whole screen: from the space round the screen in annotate mode, from the panel, or
// widened from a pin. It shows on its own screen and device, and the agent gets no element for it.
const compareNote = compare.locator('#note-text')
const saveNote = async (text) => {
  await compareNote.fill(text)
  await compare.keyboard.press('Enter')
  await compareNote.waitFor({ state: 'hidden' })
}
await compare.keyboard.press('c')
const aside = await compare.evaluate(() => {
  const box = document.getElementById('stage').getBoundingClientRect()
  return [box.x + 8, box.y + 8]
})
await compare.mouse.move(...aside)
await compare.locator('#hover-box').waitFor()
assert.equal(await compare.locator('#hover-label').textContent(), 'Whole screen', 'the space round the screen outlines the whole screen')
await compare.mouse.click(...aside)
assert.equal(await compare.locator('#note-target').textContent(), 'Whole screen')
await saveNote('Too much on one screen. Split the dossier in two.')
await compare.keyboard.press('Escape')
assert.equal(await compare.evaluate(() => document.body.dataset.annotate), 'false')
await compare.click('#screen-button')
assert.equal(await compare.locator('#note-target').textContent(), 'Whole screen', 'the panel button notes the screen without annotate mode')
await saveNote('Say whose dossier this is in the title.')
await compare.keyboard.press('c')
await compare.frameLocator('#screen').locator('h1').click()
const crumbs = compare.locator('#note-crumbs .crumb')
assert.equal(await crumbs.first().textContent(), 'Whole screen')
await crumbs.first().click()
assert.equal(await compare.locator('#note-target').textContent(), 'Whole screen', 'a pin widens to the whole screen')
await saveNote('Use the brand font here.')
const placed = await compare.evaluate(() => ({
  device: document.getElementById('device').getBoundingClientRect().toJSON(),
  pins: [...document.querySelectorAll('#pins .pin')].map(pin => pin.getBoundingClientRect().toJSON()),
}))
assert.equal(placed.pins.length, 3)
assert.ok(placed.pins.every((badge, index) => Math.abs(badge.x + badge.width * 0.75 - placed.device.x - index * 28) < 1 && Math.abs(badge.y + badge.height * 0.75 - placed.device.y) < 1), `whole-screen pins line up from the corner: ${JSON.stringify(placed)}`)
assert.ok((await compare.locator('#notes-list .note-row').allTextContents()).every(row => row.includes('Whole screen · A-mine · 9-dossier · Desktop')))
await compare.keyboard.press('ArrowUp')
assert.equal(await compare.locator('#pins .pin').count(), 0, 'a whole-screen note shows on its own screen only')
await compare.keyboard.press('ControlOrMeta+Enter')
await compare.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Couldn\'t reach your agent. The message is copied'))
const screenNotes = await compare.evaluate(() => navigator.clipboard.readText())
assert.ok(screenNotes.includes('### Screen 9-dossier (file round-1/A-mine--9-dossier.*)\n\nDesktop, 1440 × 900:\n- Pin 1, whole screen: Too much on one screen. Split the dossier in two.\n- Pin 2, whole screen: Say whose dossier this is in the title.\n- Pin 3, whole screen: Use the brand font here.\n'), screenNotes)
assert.ok(!screenNotes.includes('Element:') && !screenNotes.includes('Box:'), 'a whole-screen note names no element')
if (shotsDir) {
  await compare.keyboard.press('ArrowDown')
  await compare.locator('#notes-list .note-row').first().click()
  await compare.screenshot({ path: join(shotsDir, 'screen-note.png') })
}
console.log(`ok  whole-screen notes from the space round the screen, the panel and a crumb\n\n----- clipboard -----\n${screenNotes}----- end -----\n`)

// Mark final, the step's primary at the right of the step bar, names the variant on screen. F or a click
// opens a confirm panel in the studio, and Esc sends nothing. Confirm sends one message with the
// variant's screens and the notes not sent yet: copied when no agent waits, straight to a waiting
// inbox.mjs. The primary then says Sent until the round changes, and the round list tags the round Final.
const teamDir = join(repo, '.design-lab/team')
for (const round of ['round-1', 'round-2']) {
  cpSync(join(here, 'round-1'), join(teamDir, round), { recursive: true })
  run('round.mjs', `.design-lab/team/${round}`)
}
const final = await openStudio({ clipboard: true, url: pathToFileURL(join(teamDir, 'round-2.html')).href })
await final.waitForSelector('body[data-live="true"]')
const finalLabel = () => final.locator('#step-primary .label').textContent()
const finalNow = () => final.locator('#step-now').textContent()
const finalDialog = final.locator('#final-dialog')
const finalClipboard = () => final.evaluate(() => navigator.clipboard.readText())
const finalToast = text => final.waitForFunction(expected => document.getElementById('toast').textContent === expected, text, { timeout: 5000 })
const finalNote = async (text) => {
  await final.click('#screen-button')
  await final.locator('#note-text').fill(text)
  await final.keyboard.press('Enter')
  await final.locator('#note-text').waitFor({ state: 'hidden' })
}
assert.equal(await finalLabel(), 'Mark A final')
await final.keyboard.press('2')
assert.equal(await finalLabel(), 'Mark B final', 'the label follows a variant switch')
await final.keyboard.press('?')
assert.equal(await final.locator('#final-help').textContent(), 'Mark B final: Your agent builds it in the repo, following the brief.', '? lists key F')
await final.keyboard.press('?')
await finalNote('Tighten the rows.')
await final.evaluate(() => navigator.clipboard.writeText('untouched'))
await final.keyboard.press('f')
await finalDialog.waitFor()
assert.deepEqual([await final.locator('#final-title').textContent(), await final.locator('#final-next').textContent()], ['Mark B List final?', 'Your agent builds it in the repo, following the brief.'])
assert.equal(await final.locator('#final-list-title').textContent(), 'Screens')
assert.deepEqual(await final.locator('#final-screens li').allTextContents(), ['Default', 'Empty'], 'the panel lists every screen of the variant')
assert.equal(await final.locator('#final-notes').textContent(), '1 new note goes with it.')
assert.equal(await final.locator('#final-agent').textContent(), 'Couldn\'t reach anyone, so this copies the message for you to paste in your agent\'s chat.')
if (shotsDir) await final.screenshot({ path: join(shotsDir, 'final-confirm.png') })
await final.keyboard.press('Escape')
await finalDialog.waitFor({ state: 'hidden' })
assert.equal(await finalClipboard(), 'untouched', 'Esc copies nothing')
assert.equal(await final.locator('#send-button .label').textContent(), 'Send 1 note · another round', 'Esc leaves the note unsent')
assert.equal(await finalLabel(), 'Mark B final')
assert.equal(await final.locator('#toast').isVisible(), false, 'Esc says nothing was sent')
await final.click('#step-primary')
await finalDialog.waitFor()
await final.click('#final-cancel')
assert.equal(await finalDialog.isVisible(), false, 'Cancel closes the panel')
assert.equal(await finalClipboard(), 'untouched', 'Cancel copies nothing')

await final.click('#step-primary')
assert.equal(await final.locator('#final-confirm').textContent(), 'Mark final and copy')
await final.click('#final-confirm')
await finalToast('Couldn\'t reach your agent. The message is copied: paste it in its chat.')
const copiedFinal = await finalClipboard()
assert.ok(copiedFinal.startsWith('Design final from the design-loop studio.\n\nScreen folder: .design-lab/team\nRound: round-2 (.design-lab/team/round-2.html)\nVariant: B-list\nScreens:\n- Default (file round-2/B-list.*)\n- empty (file round-2/B-list--empty.*)\n\n## Variant B-list\n'), copiedFinal)
assert.ok(copiedFinal.includes('- Pin 1, whole screen: Tighten the rows.\n'), copiedFinal)
assert.ok(copiedFinal.endsWith('\nNext: use the design-loop skill. Apply any notes above as a new round first. Then take B-list in round-2 as final: run 6. Final and 7. Handoff, then build it in the repo following the repo\'s normal flow and the brief.\n'), copiedFinal)
assert.equal(await final.locator('#send-button').isVisible(), false, 'the note went with the final')
assert.equal(await finalLabel(), 'Sent')
assert.match(await final.locator('#agent-text').textContent(), /^Copied at \d\d:\d\d\. Paste it in your agent's chat\.$/, 'the status bar says the final was copied')
await final.evaluate(() => setOutbox(null))
assert.equal(await finalNow(), 'Sent · your agent builds B List in the repo.')
await final.keyboard.press('1')
assert.equal(await finalNow(), 'Sent · your agent builds B List in the repo.', 'the sentence keeps the variant that went, after a variant switch')
await final.keyboard.press('r')
await final.locator('#round-menu').waitFor()
const finalTags = () => final.locator('#round-menu .round-row').evaluateAll(rows => rows.map(row => [row.querySelector('.round-row-title').firstChild.textContent, row.querySelector('.round-final')?.textContent ?? '']))
assert.deepEqual(await finalTags(), [['Round 2', 'Final'], ['Round 1', '']], 'the round list tags the round Final')
assert.deepEqual(await final.locator('#round-menu .round-final').evaluate(tag => [getComputedStyle(tag).backgroundColor, getComputedStyle(tag).textTransform]), ['rgba(0, 0, 0, 0)', 'none'], 'the tag is quiet: no fill, sentence case')
if (shotsDir) await final.screenshot({ path: join(shotsDir, 'final-round-list.png') })
await final.keyboard.press('Escape')
console.log(`ok  Mark final names the variant on screen; Esc or Cancel sends nothing; confirm copies the final with the unsent note; the primary says Sent and the round list tags the round\n\n----- final, copied -----\n${copiedFinal}----- end -----\n`)

// Once sent, F does nothing. A new round starts with Mark final again, and the list keeps the tag.
await final.keyboard.press('f')
assert.equal(await finalDialog.isVisible(), false, 'F does nothing once the final went')
cpSync(join(teamDir, 'round-2'), join(teamDir, 'round-3'), { recursive: true })
run('round.mjs', '.design-lab/team/round-3')
await final.waitForURL(/round-3\.html/, { timeout: 5000 })
await final.waitForSelector('body[data-ready="true"]')
await final.waitForFunction(() => document.querySelector('#round-count')?.textContent === 'of 3')
assert.equal(await finalLabel(), 'Mark A final', 'a new round starts with Mark final again')
await final.keyboard.press('r')
assert.deepEqual(await finalTags(), [['Round 3', ''], ['Round 2', 'Final'], ['Round 1', '']], 'the round list keeps the tag on the round the final went from')
await final.keyboard.press('Escape')

const teamInbox = spawn(process.execPath, [join(scripts, 'inbox.mjs'), '.design-lab/team'], { cwd: repo })
let teamOut = ''
teamInbox.stdout.on('data', (chunk) => { teamOut += chunk })
const teamExit = new Promise(resolve => teamInbox.on('exit', resolve))
await final.waitForFunction(() => document.body.dataset.agent === 'listening', null, { timeout: 5000 })
await finalNote('Use the short date.')
await final.keyboard.press('f')
await finalDialog.waitFor()
assert.equal(await final.locator('#final-agent').textContent(), 'Your agent is listening, so this goes straight to it.')
assert.equal(await final.locator('#final-confirm').textContent(), 'Mark final and send')
await final.keyboard.press('Enter')
await finalToast('Sent the final for A Card with 1 note to your agent.')
assert.equal(await teamExit, 0)
for (const part of ['Design final from the design-loop studio.\n', 'Variant: A-card\nScreens:\n- Default (file round-3/A-card.*)\n- empty (file round-3/A-card--empty.*)\n', '- Pin 1, whole screen: Use the short date.\n', 'Then take A-card in round-3 as final: run 6. Final and 7. Handoff']) assert.ok(teamOut.includes(part), `inbox.mjs output lacks: ${part}\n${teamOut}`)
const has = /^Your agent has your notes · \d+ min$/
const barText = () => final.locator('#agent-text').textContent()
assert.equal(await finalNow(), 'Sent · your agent builds A Card in the repo.', 'the step bar says what comes')
await final.waitForFunction(() => document.getElementById('agent-bar').dataset.state === 'has', null, { timeout: 5000 })
assert.match(await barText(), has, 'the status bar says the agent has the notes')
await final.reload()
await final.waitForSelector('body[data-ready="true"]')
assert.equal(await finalLabel(), 'Sent', 'a reload keeps it sent')
await final.waitForFunction(() => document.getElementById('agent-bar').dataset.state === 'has', null, { timeout: 5000 })
assert.match(await barText(), has, 'and the status bar still knows, from status.js')
await final.evaluate(() => setOutbox(null))
assert.equal(await finalNow(), 'Sent · your agent builds A Card in the repo.')
console.log(`ok  once sent F does nothing; a new round starts with Mark final and the list keeps the tag; Mark final to a waiting inbox.mjs, with its note; a reload keeps it sent\n\n----- inbox.mjs output -----\n${teamOut}----- end -----\n`)

// The round switcher counts numbered rounds only: concepts and three rounds, then two rounds alone.
const buildRounds = (folder, rounds) => {
  for (const round of rounds) {
    cpSync(join(here, 'round-1'), join(repo, folder, round), { recursive: true })
    run('round.mjs', `${folder}/${round}`)
  }
  return join(repo, folder)
}
const counted = await checkRoundCounter(browser, { withConcepts: buildRounds('.design-lab/rounds', ['concepts', 'round-1', 'round-2', 'round-3']), noConcepts: buildRounds('.design-lab/two', ['round-1', 'round-2']), folder: '.design-lab/rounds' })
console.log(`ok  the switcher reads Concepts, then Round 1 of 3 to Round 3 of 3, or Round 2 of 2 with no concepts; ← → walk every page and stop at both ends\n    ← →: ${counted.visited.join(' / ')}\n    round list: ${counted.listed.join(' / ')}`)

await browser.close()
assert.deepEqual(errors, [], 'no page errors')

await import('./theme.test.mjs')
await import('./changes.test.mjs')
await import('./pick.test.mjs')
await import('./step.test.mjs')
await import('./labs.test.mjs')
await import('./serve.test.mjs')
await import('./serve-jobs.test.mjs')
await import('./phone.test.mjs')
await import('./images.test.mjs')
await import('./agent-status.test.mjs')
await import('./improve.test.mjs')
await import('./inbox.test.mjs')
await import('./captions.test.mjs')

console.log('all checks passed')
