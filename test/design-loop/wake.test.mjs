// Wake the agent, the last section of the status bar's queue, with mock tailscale, orca, security and
// launchctl CLIs and a fake Orca webhook, never the real ones. On a blockout round the Orca bot Scout
// built with its chat, PRONTEND_CHAT, and config.json's Nova linked, Scout not: at 1440x900 on
// 127.0.0.1 Send copies and says Scout has no link, in its line, the toast and the bar; the section lists
// Scout first, Not linked, with a paste field, Save and one quiet line, and Nova Linked, with Test and
// Remove; Save with nothing pasted says so; Save links Scout with the link in a POST body alone, never
// in a URL or the page; Send then wakes Scout in the chat its build recorded; Test says Sent, check
// Orca, or the plain failure; a link that answers 500 copies the next Send and says why; Remove unlinks
// it. At 390x844 over Tailscale the rows show their states and Test, with no field and no Remove; at
// 390x844 on 127.0.0.1 every target is 44 px or more and nothing scrolls sideways. With a folder it saves
// the section in both states, at both widths, light and dark. studio.test.mjs runs it after
// agent-status.test.mjs.
// Run: node test/design-loop/wake.test.mjs [folder for screenshots]
import '../fake-env.mjs'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { labId } from '../../skills/design-loop/scripts/labs.mjs'
import { studioSandbox, TAILSCALE_NAME } from './serve-mocks/studio-server.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)

const sandbox = await studioSandbox()
const { env, port } = sandbox
const repo = join(sandbox.root, 'repo')
const labDir = join(repo, '.blockout/post')
mkdirSync(labDir, { recursive: true })
cpSync(join(here, '../blockout/round-1'), join(labDir, 'round-1'), { recursive: true })
writeFileSync(join(labDir, 'brief.md'), '# Acme post\n\nOutput: 1080x1350, 1080x1920\n\nMedium: SVG\n\nStyle: A flat vector illustration for a feed post.\n')
execFileSync(process.execPath, [join(skills, 'blockout/scripts/round.mjs'), '.blockout/post/round-1'], { cwd: repo, env: { ...env, PRONTEND_AGENT: 'bot:Scout', PRONTEND_CHAT: 'chat_1a2b3c' }, encoding: 'utf8' })
sandbox.configure({ orcaTo: 'bot:Nova' })
sandbox.link('bot:Nova')
const started = sandbox.serve(['start'])
assert.equal(started.code, 0, started.err + started.out)
const path = `/${sandbox.token()}/${labId(labDir)}/round-1.html`
const onMac = `http://127.0.0.1:${port}${path}`
const scoutLink = sandbox.hooks.link('scout')

const browser = await launchChromium({ args: [`--host-resolver-rules=MAP ${TAILSCALE_NAME} [::1]`] })
const errors = []
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const requests = []

async function open(url, { device = DESKTOP, colorScheme = 'light' } = {}) {
  const context = await browser.newContext({ ...device, colorScheme, permissions: ['clipboard-read', 'clipboard-write'] })
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  page.on('request', sent => requests.push({ url: sent.url(), body: sent.postData() ?? '' }))
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
// The toast starts with these words: a send's toast may say after them where the tab goes next.
const toastSays = (page, start) => page.waitForFunction(text => document.getElementById('toast').textContent.startsWith(text), start, { timeout: 15000 })
const barSays = (page, pattern) => page.waitForFunction(wanted => new RegExp(wanted).test(document.getElementById('agent-text').textContent), pattern.source, { timeout: 15000 })
// The general note: Add general note makes it, and its row in the notes list opens it again.
async function sendGeneral(page, text) {
  if (await page.locator('#general-button').isVisible()) await page.click('#general-button')
  else await page.locator('#notes-list .note-row[title="General note"]').click()
  await page.fill('#note-text', text)
  await page.keyboard.press('Enter')
  await page.click('#send-button')
}
async function openQueue(page, tap = false) {
  if (tap) await page.locator('#agent-line').tap()
  else await page.click('#agent-line')
  await page.waitForSelector('#wake:not([hidden]) .wake-row')
}
// Each row as the eye reads it: the name, the state, its buttons and fields, and the line under it.
const rows = page => page.locator('#wake-list .wake-row').evaluateAll(items => items.filter(item => item.offsetParent).map(item => ({
  name: item.querySelector('.wake-name').textContent,
  state: item.dataset.state,
  shows: [...item.querySelectorAll('button, input, .note-chip')].filter(part => part.offsetParent).map(part => part.tagName === 'INPUT' ? 'field' : part.textContent),
  line: item.querySelector('.wake-line').hidden ? '' : item.querySelector('.wake-line').textContent,
})))
const row = (page, name) => page.locator('#wake-list .wake-row', { has: page.locator('.wake-name', { hasText: name }) })
async function shot(page, name) {
  if (!shotsDir) return
  await page.locator('#wake').scrollIntoViewIfNeeded()
  // Without the toast over the rows.
  await page.evaluate(() => { document.getElementById('toast').hidden = true })
  await page.waitForTimeout(200)
  await page.screenshot({ path: join(shotsDir, name) })
}
const HINT = 'Paste the link from the automation\'s card in Orca. Until then, notes are copied for you to paste.'
const PHONE_HINT = 'Paste the link from the automation\'s card in Orca, on your Mac. Until then, notes are copied for you to paste.'

// ---- Scout has no link: Send copies, and every place says why.
const desk = await open(onMac)
await desk.waitForFunction(() => document.body.dataset.reach === 'copy')
assert.equal(await desk.locator('#send-button').getAttribute('title'), 'Scout has no Orca link yet, so Send copies the message for you to paste in its chat. Link it under Wake the agent, in the status bar.')
await barSays(desk, /^Scout isn't listening right now and has no Orca link yet, so Send copies your notes to paste in its chat\.$/)
await sendGeneral(desk, 'Warmer light on the left.')
await toastSays(desk, 'Scout has no Orca link yet, so the message is copied: paste it in Scout\'s chat.')
await barSays(desk, /^Copied at .+?: Scout has no Orca link yet\. Paste it in Scout's chat/)
assert.equal(sandbox.wakeCalls().length, 0, 'nothing was called')
ok('with no link for Scout, Send\'s line, the bar, the toast and the bar after Send say Scout has no Orca link yet, and the message is copied')

// ---- The section: Scout first, not linked; Nova linked.
await openQueue(desk)
assert.deepEqual(await rows(desk), [
  { name: 'Scout', state: 'unlinked', shows: ['field', 'Save'], line: HINT },
  { name: 'Nova', state: 'linked', shows: ['Linked', 'Test', 'Remove'], line: '' },
], 'one row per bot, this lab\'s first, each in one state')
assert.equal(await desk.locator('#wake-title').textContent(), 'Wake the agent')
assert.equal(await row(desk, 'Scout').locator('input').getAttribute('type'), 'password', 'the link is hidden as it is pasted')
await shot(desk, 'wake-desktop-not-linked.png')
await row(desk, 'Scout').getByRole('button', { name: 'Save' }).click()
await desk.waitForFunction(() => document.querySelector('#wake-list .wake-line').textContent === 'Paste the link first.')
ok('Wake the agent lists Scout, this lab\'s bot, not linked with a field, Save and one quiet line, and Nova linked with Test and Remove; Save with nothing pasted says so')

// ---- Save links Scout: the link in the POST body alone, the field emptied, the page told linked.
await row(desk, 'Scout').locator('input').fill(scoutLink)
await row(desk, 'Scout').locator('input').press('Enter')
await toastSays(desk, 'Scout is linked. Notes for Scout now wake it in Orca.')
assert.deepEqual((await rows(desk))[0], { name: 'Scout', state: 'linked', shows: ['Linked', 'Test', 'Remove'], line: '' })
await desk.waitForFunction(() => document.body.dataset.reach === 'orca')
assert.equal(await desk.locator('#send-button').getAttribute('title'), 'Your agent isn\'t waiting, so notes go to Scout in Orca.')
await barSays(desk, /^Copied at [^:]+:\d\d\. Paste it in Scout's chat/)
const secret = new URL(scoutLink).pathname
assert.deepEqual(requests.filter(sent => sent.body.includes(secret)).map(sent => new URL(sent.url).pathname.split('/').slice(3).join('/')), ['api/wake/link'], 'the link went once, in the body of wake/link')
assert.ok(requests.every(sent => !sent.url.includes(secret)), 'and in no URL')
assert.equal(await desk.evaluate(wanted => document.documentElement.outerHTML.includes(wanted) || [...document.querySelectorAll('input')].some(input => input.value.includes(wanted)), secret), false, 'the page holds no link once saved')
await shot(desk, 'wake-desktop-linked.png')
ok('Save links Scout: the link goes in a POST body alone and leaves the page; the row is Linked with Test and Remove, Send now goes to Scout in Orca, and the bar drops why the last send was copied')

// ---- Test, and Send through the link, in the chat Scout's build recorded.
await row(desk, 'Scout').getByRole('button', { name: 'Test' }).click()
await row(desk, 'Scout').locator('.wake-line', { hasText: 'Sent, check Orca' }).waitFor()
const tested = sandbox.hooks.callsTo(scoutLink).at(-1).body
assert.deepEqual([tested.kind, tested.bot, tested.chat, tested.piece], ['test', 'bot:Scout', 'chat_1a2b3c', labDir])
await desk.locator('#queue-close').click()
await sendGeneral(desk, 'Smaller logo.')
await desk.waitForFunction(() => / to Scout in Orca\./.test(document.getElementById('toast').textContent), null, { timeout: 15000 })
await barSays(desk, /^(Your notes? (is|are) waiting for Scout in Orca|Sent to Scout in Orca at .+)$/)
const woke = sandbox.hooks.callsTo(scoutLink).at(-1).body
assert.deepEqual([woke.source, woke.kind, woke.bot, woke.chat, woke.piece], ['prontend-studio', 'note', 'bot:Scout', 'chat_1a2b3c', labDir])
assert.ok(woke.text.includes('Smaller logo.') && woke.text.includes(`Lab folder: ${labDir}`), woke.text)
ok('Test says Sent, check Orca; Send wakes Scout through its link, as a note, in the chat its build recorded')

// ---- A link that answers 500: Test says so plainly, and Send copies and says why.
sandbox.hooks.answer(scoutLink, 500)
await openQueue(desk)
await row(desk, 'Scout').getByRole('button', { name: 'Test' }).click()
await row(desk, 'Scout').locator('.wake-line', { hasText: 'Orca answered 500.' }).waitFor()
await desk.locator('#queue-close').click()
await sendGeneral(desk, 'Bigger headline.')
await toastSays(desk, 'Orca answered 500, so the message is copied: paste it in Scout\'s chat.')
await barSays(desk, /^Copied at [^:]+:\d\d: Orca answered 500\. Paste it in Scout's chat/)
sandbox.hooks.answer(scoutLink, 200)
ok('with a link that answers 500, Test says "Orca answered 500." and Send copies the message and says why, in the toast and the bar')

// ---- Remove: Scout is not linked again.
await openQueue(desk)
await row(desk, 'Scout').getByRole('button', { name: 'Remove' }).click()
await toastSays(desk, 'Removed Scout\'s link. Notes for Scout are copied until you link it again.')
assert.deepEqual((await rows(desk))[0], { name: 'Scout', state: 'unlinked', shows: ['field', 'Save'], line: HINT })
assert.deepEqual(sandbox.keychainItems().filter(item => item.account === 'bot:Scout'), [], 'Scout\'s item is gone from the Keychain')
await desk.waitForFunction(() => document.body.dataset.reach === 'copy')
ok('Remove unlinks Scout: its row is Not linked again, the Keychain item is gone, and Send copies')

// ---- Over Tailscale, on a phone: the states and Test, no field and no Remove.
const phone = await open(`http://${TAILSCALE_NAME}:${port}${path}`, { device: PHONE })
await openQueue(phone, true)
assert.deepEqual(await rows(phone), [
  { name: 'Scout', state: 'unlinked', shows: [], line: PHONE_HINT },
  { name: 'Nova', state: 'linked', shows: ['Linked', 'Test'], line: '' },
], 'a phone sees each state and may test; a link is saved and removed on the Mac')
await row(phone, 'Nova').getByRole('button', { name: 'Test' }).tap()
await row(phone, 'Nova').locator('.wake-line', { hasText: 'Sent, check Orca' }).waitFor()
await shot(phone, 'wake-phone-tailscale.png')
ok('over Tailscale at 390x844 the rows show Not linked with a line to link it on the Mac, and Linked with Test alone; Test works')

// ---- 390x844 on the Mac: 44 px targets, no sideways scroll, in both states.
async function roomy(page) {
  const small = await page.locator('#wake').evaluate(section => [...section.querySelectorAll('button, input')].filter(part => part.offsetParent).map(part => [part.textContent || part.tagName, part.getBoundingClientRect()]).filter(([, box]) => box.height < 43.5 || box.width < 43.5).map(([name, box]) => `${name} ${Math.round(box.width)}x${Math.round(box.height)}`))
  assert.deepEqual(small, [], 'every target in the section is 44 px or more')
  assert.ok(await page.evaluate(() => document.scrollingElement.scrollWidth <= 390), 'no sideways scroll')
}
for (const colorScheme of ['light', 'dark']) {
  const narrow = await open(onMac, { device: PHONE, colorScheme })
  await openQueue(narrow, true)
  await roomy(narrow)
  await shot(narrow, `wake-phone-not-linked-${colorScheme}.png`)
  if (colorScheme === 'light') {
    await row(narrow, 'Scout').locator('input').fill(scoutLink)
    await row(narrow, 'Scout').getByRole('button', { name: 'Save' }).tap()
    await toastSays(narrow, 'Scout is linked. Notes for Scout now wake it in Orca.')
    await roomy(narrow)
  }
  else {
    await narrow.waitForFunction(() => document.querySelector('#wake-list .wake-row').dataset.state === 'unlinked')
  }
  if (colorScheme === 'light') {
    await shot(narrow, 'wake-phone-linked-light.png')
    await row(narrow, 'Scout').getByRole('button', { name: 'Remove' }).tap()
    await toastSays(narrow, 'Removed Scout\'s link.')
  }
  await narrow.context().close()
}
ok('at 390x844 on the Mac the section\'s targets are 44 px or more, linked or not, with no sideways scroll, light and dark')

// ---- Dark, on the desktop: both states.
if (shotsDir) {
  const dark = await open(onMac, { colorScheme: 'dark' })
  await openQueue(dark)
  await shot(dark, 'wake-desktop-dark.png')
  await dark.context().close()
  ok(`Wake the agent saved in ${shotsDir}`)
}

await browser.close()
sandbox.serve(['stop'])
assert.deepEqual(errors, [], `the pages logged errors:\n${errors.join('\n')}`)
ok('no page logged an error')
