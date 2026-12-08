// Connect Atlas Cloud, with Atlas Cloud's API and macOS's security mocked. The studio server takes the
// key from a round file; an agent's helper still answers a page built before, and refuses a request
// with no token, from a web page or not by POST, and lets no other site read its replies; with no key the
// studio shows the card in place of the Generate row; a key Atlas Cloud refuses shows the message, stays
// in the field and saves nothing; a good key is checked, saved in the Keychain through security's stdin,
// cleared from the page, and the card gives way to the Generate row, with the balance, Change key and
// Remove key under Generate's ⋯; Change key, and Remove key, which asks in the studio first; with no
// studio server set up the card says how to start one. Throughout, the
// key is in no file, page, storage, log, URL, reply or command line. Both themes, from the tokens, with
// no red. Last, when PRONTEND_TEST_REAL_KEYCHAIN=1 asks, the same save and remove on the real Keychain,
// with a test-only item it deletes.
// blockout.test.mjs runs it after generate.test.mjs; it also runs on its own.
// Run: node test/blockout/atlas-key.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { userInfo } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startAtlasMock } from './atlas-mock.mjs'
import { here, repo, run, shotsDir } from './helpers.mjs'

const scripts = resolve(here, '../../skills')
const imageDir = join(repo, '.blockout/key')
cpSync(join(here, 'round-1'), join(imageDir, 'round-1'), { recursive: true })
writeFileSync(join(imageDir, 'brief.md'), '# Clock-in post\n\nOutput: 1080x1350, 1080x1920\n\nStyle: A bright, natural photo for a feed post: a cashier clocks in with one tap at a cafe counter.\n\n- round-1: Photo on top, phone on the right.\n')
assert.equal(run('round.mjs', '.blockout/key/round-1').code, 0)
const htmlFile = join(imageDir, 'round-1.html')

// security, mocked, first on the PATH of the helper and of all it runs. Its runs are the command lines
// the helper spawned.
const securityDir = join(repo, 'security-mock')
mkdirSync(join(securityDir, 'bin'), { recursive: true })
writeFileSync(join(securityDir, 'bin/security'), `#!/bin/sh\nexec "${process.execPath}" "${join(here, 'security-mock.mjs')}" "$@"\n`)
chmodSync(join(securityDir, 'bin/security'), 0o755)
const ITEM = 'prontend-test-atlas'
const keychain = () => (existsSync(join(securityDir, 'items.json')) ? JSON.parse(readFileSync(join(securityDir, 'items.json'), 'utf8')) : [])
const securityRuns = () => (existsSync(join(securityDir, 'runs.jsonl')) ? readFileSync(join(securityDir, 'runs.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [])
const HEX = Buffer.from(MOCK_KEY, 'utf8').toString('hex')
const ENDING = MOCK_KEY.slice(-4)
const BAD = 'apikey-not-the-right-one-77ab'

const mock = await startAtlasMock({ output: Buffer.alloc(0) })
const env = { ...process.env, PATH: `${join(securityDir, 'bin')}:${process.env.PATH}`, MOCK_SECURITY_DIR: securityDir, PRONTEND_ATLAS_FAKE_KEYCHAIN: join(securityDir, 'bin/security'), PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_API_BASE: mock.base, ATLASCLOUD_KEYCHAIN: ITEM, ATLASCLOUD_POLL_MS: '20' }

// The studio server takes the key and runs Generate; the helper waits for notes and passes a job on.
const studio = await startStudio({ PATH: env.PATH, MOCK_SECURITY_DIR: securityDir, PRONTEND_ATLAS_FAKE_KEYCHAIN: join(securityDir, 'bin/security'), PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_API_BASE: mock.base, ATLASCLOUD_KEYCHAIN: ITEM, ATLASCLOUD_POLL_MS: '20' })
const helper = spawn(process.execPath, [join(scripts, 'design-loop/scripts/inbox.mjs'), '.blockout/key'], { cwd: repo, env })
let helperOut = ''
helper.stdout.on('data', (chunk) => { helperOut += chunk })
helper.stderr.on('data', (chunk) => { helperOut += chunk })
const helperExit = new Promise(done => helper.on('exit', done))
const inboxFile = join(imageDir, 'inbox.js')
for (let tries = 0; !(existsSync(inboxFile) && readFileSync(inboxFile, 'utf8').includes('"port"')); tries++) {
  assert.ok(tries < 100, `the helper wrote no inbox.js: ${helperOut}`)
  await new Promise(done => setTimeout(done, 50))
}
const { port, token } = JSON.parse(/designLabInbox\((.*)\)/.exec(readFileSync(inboxFile, 'utf8'))[1])

// A request to the helper as any client may send it, with any Origin or none.
const replies = []
function ask({ path, method = 'POST', origin, body = '' }) {
  return new Promise((done, failed) => {
    const sent = httpRequest({ host: '127.0.0.1', port, path, method, headers: { 'Content-Type': 'text/plain', ...(origin === undefined ? {} : { Origin: origin }) } }, (response) => {
      let text = ''
      response.setEncoding('utf8')
      response.on('data', (chunk) => { text += chunk })
      response.on('end', () => {
        replies.push(text)
        done({ status: response.statusCode, cors: response.headers['access-control-allow-origin'], text })
      })
    })
    sent.on('error', failed)
    sent.end(body)
  })
}
const withToken = path => `${path}?token=${token}`

// The helper: a token and the studio's Origin, null, or nothing; the key's routes by POST alone. A web
// page never gets a reply it may read: only null may read one, never *.
for (const [why, request] of [
  ['no token', { path: '/atlas/status', origin: 'null' }],
  ['a wrong token', { path: '/atlas/status?token=0123456789abcdef0123456789abcdef', origin: 'null' }],
  ['a web page', { path: withToken('/atlas/status'), origin: 'https://evil.example' }],
  ['a web page sending a key', { path: withToken('/atlas/key'), origin: 'https://evil.example', body: JSON.stringify({ key: MOCK_KEY }) }],
  ['a web page with no token sending a key', { path: '/atlas/key', origin: 'https://evil.example', body: JSON.stringify({ key: MOCK_KEY }) }],
  ['a web page removing the key', { path: withToken('/atlas/remove'), origin: 'https://evil.example' }],
  ['no Origin on the key\'s routes', { path: withToken('/atlas/status') }],
  ['a GET', { path: withToken('/atlas/status'), origin: 'null', method: 'GET' }],
  ['a web page asking to generate', { path: withToken('/generate'), origin: 'https://evil.example', body: '{}' }],
  ['a web page sending notes', { path: withToken('/notes'), origin: 'https://evil.example', body: 'notes' }],
]) {
  const answer = await ask(request)
  assert.equal(answer.status, 403, `${why}: ${answer.status} ${answer.text}`)
  assert.equal(answer.cors, request.origin === 'null' ? 'null' : undefined, `${why}: only the studio may read the reply`)
}
const none = await ask({ path: withToken('/atlas/status'), origin: 'null' })
const { week, ...noKey } = JSON.parse(none.text)
assert.deepEqual([none.status, none.cors, noKey, typeof week.spent, week.limit], [200, 'null', { key: 'none' }, 'number', null], 'the studio may read the helper\'s answer: no key, and this week\'s spend')
const noKeyJob = await ask({ path: withToken('/generate'), origin: 'null', body: JSON.stringify({ round: 'round-1', label: 'B-split--1080x1350', model: 'google/nano-banana-2.1/edit', count: 1 }) })
assert.deepEqual(noKeyJob.text.trim().split('\n').map(line => JSON.parse(line)), [{ type: 'started' }, { type: 'error', noKey: true, text: 'No Atlas Cloud API key yet. Connect Atlas Cloud in the panel, then try again.' }], 'with no key Generate, passed on to the studio server, runs nothing and says so in one line')
assert.ok(!existsSync(join(imageDir, 'generated')), 'nothing was generated')
assert.deepEqual([keychain(), mock.requests.filter(sent => sent.path !== '/public/v1/balance').length], [[], 0], 'no refused request saved a key or reached Atlas Cloud')
console.log('ok  the helper refuses no token, a wrong token, a web page\'s Origin, no Origin and a GET on the key\'s routes with 403, lets only Origin null read a reply, never *, and with no key runs no Generate')

// The studio, live with the helper, at 1440 x 900.
const browser = await launchChromium()
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] })
// Playwright sets navigator.webdriver, which stops the studio from reading inbox.js. Hide it.
await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
const page = await context.newPage()
const errors = []
const logs = []
const dialogs = []
const sent = []
page.on('pageerror', error => errors.push(error.message))
page.on('console', (message) => {
  logs.push(message.text())
  if (message.type() === 'error') errors.push(message.text())
})
page.on('dialog', (dialog) => {
  dialogs.push(dialog.message())
  dialog.dismiss()
})
page.on('request', request => sent.push({ method: request.method(), url: request.url(), body: request.postData() ?? '' }))
page.on('response', async (response) => {
  if (response.url().startsWith(`http://127.0.0.1:${port}/`) || response.url().startsWith(`http://127.0.0.1:${studio.port}/`)) replies.push(await response.text().catch(() => ''))
})
await page.goto(`${pathToFileURL(htmlFile).href}#v=2&s=1`)
await page.waitForSelector('body[data-ready="true"]')
await page.locator('#atlas-card').waitFor({ timeout: 5000 })
const shown = id => page.locator(`#${id}`).isVisible()
const visible = async ids => Object.fromEntries(await Promise.all(ids.map(async id => [id, await shown(id)])))
const PARTS = ['atlas-card', 'atlas-form', 'atlas-offline', 'atlas-more', 'atlas-confirm', 'model-picker', 'generate-button']
const message = () => page.locator('#atlas-message').evaluate(line => (line.hidden ? '' : line.textContent))
const field = () => page.locator('#atlas-key').evaluate(input => ({ value: input.value, type: input.type }))
const blur = () => page.evaluate(() => document.activeElement?.blur())

// Both themes: the card, its field and ⋯ take their colours from the tokens, and nothing in them is red.
// Then a screenshot of each.
const themed = []
async function inBothThemes(name) {
  for (const theme of ['light', 'dark']) {
    if (await page.evaluate(() => document.documentElement.dataset.theme) !== theme) await page.click('#theme-button')
    const colours = await page.evaluate(() => {
      const probe = document.createElement('div')
      document.body.append(probe)
      const token = (name) => {
        probe.style.background = `var(${name})`
        return getComputedStyle(probe).backgroundColor
      }
      const style = id => getComputedStyle(document.getElementById(id))
      const red = ['--accent', '--accent-hover', '--accent-text'].map(token)
      const painted = [...document.querySelectorAll('#atlas, #atlas *, #atlas-more, #atlas-menu, #atlas-menu *')].filter(part => part.checkVisibility()).flatMap(part => ['color', 'backgroundColor', 'borderTopColor', 'borderBottomColor'].map(property => [`${part.id || part.className.baseVal || part.className || part.tagName}.${property}`, getComputedStyle(part)[property]]))
      const card = document.getElementById('atlas-card').checkVisibility()
      const seen = card
        ? { card: style('atlas-card').backgroundColor, border: style('atlas-card').borderTopColor, field: style('atlas-key').backgroundColor, text: getComputedStyle(document.querySelector('.atlas-title')).color, about: getComputedStyle(document.querySelector('.atlas-about')).color }
        : { more: style('atlas-more').color }
      const tokens = card
        ? { card: token('--chrome-2'), border: token('--line'), field: token('--chrome'), text: token('--text'), about: token('--text-2') }
        : { more: token('--text-2') }
      probe.remove()
      return { seen, tokens, red: painted.filter(([, colour]) => red.includes(colour)).map(([where]) => where) }
    })
    assert.deepEqual(colours.seen, colours.tokens, `${name}, ${theme}: the theme's tokens`)
    assert.deepEqual(colours.red, [], `${name}, ${theme}: no red in a setup step`)
    themed.push(`${name} ${theme}`)
    if (!shotsDir) continue
    await page.waitForFunction(() => document.getElementById('toast').hidden, null, { timeout: 6000 })
    await page.screenshot({ path: join(shotsDir, `atlas-${name}-${theme}.png`) })
  }
}

// No key: the card in place of the Generate row, with the model picker under it.
assert.deepEqual(await visible(PARTS), { 'atlas-card': true, 'atlas-form': true, 'atlas-offline': false, 'atlas-more': false, 'atlas-confirm': false, 'model-picker': true, 'generate-button': false }, 'no key: the card stands in for the Generate row, and there is no ⋯')
const card = await page.evaluate(() => {
  const input = document.getElementById('atlas-key')
  const get = document.getElementById('atlas-get')
  return {
    title: document.querySelector('.atlas-title').textContent,
    about: document.querySelector('.atlas-about').textContent,
    field: [input.type, input.getAttribute('autocomplete'), input.getAttribute('spellcheck'), input.name, input.closest('form')],
    eye: document.getElementById('atlas-eye').getAttribute('aria-label'),
    save: document.getElementById('atlas-save').textContent,
    get: [get.textContent, get.href, get.target, get.rel],
    order: document.getElementById('atlas').compareDocumentPosition(document.getElementById('model-picker')) === Node.DOCUMENT_POSITION_FOLLOWING,
  }
})
assert.deepEqual(card, {
  title: 'Connect Atlas Cloud',
  about: 'Generate sends the image and prompt to Atlas Cloud with your API key. The key is saved in your Mac\'s Keychain, never in the studio\'s files.',
  field: ['password', 'off', 'false', '', null],
  eye: 'Show the key',
  save: 'Save key',
  get: ['Get a key', 'https://www.atlascloud.ai/console/api-keys', '_blank', 'noopener noreferrer'],
  order: true,
})
await page.keyboard.press('i')
assert.equal(await page.evaluate(() => document.activeElement.id), 'atlas-key', 'key I with no key goes to the key field')
assert.equal(await page.locator('#toast').textContent(), 'Connect Atlas Cloud first: paste your API key.')
await page.keyboard.press('Enter')
assert.equal(await message(), 'Paste your Atlas Cloud API key first.', 'Enter on an empty field asks for the key')
await page.locator('#atlas-key').fill('a')
await page.locator('#atlas-key').fill('')
assert.equal(await message(), '', 'and the line goes once the field is edited')
await blur()
await page.keyboard.press('?')
assert.equal(await page.locator('#atlas-help').isVisible(), true, '? lists Enter in the key field')
await page.keyboard.press('Escape')
await inBothThemes('card')
console.log('ok  no key: the Connect Atlas Cloud card stands in for the Generate row above the model picker, with a password field (autocomplete off, spellcheck off, no form), its eye, Save key and Get a key; key I goes to the field; ? lists Enter')

// A key Atlas Cloud refuses: the message, the key kept to fix, nothing saved.
await page.locator('#atlas-key').fill(BAD)
await page.locator('#atlas-key').press('Enter')
await page.waitForFunction(() => document.getElementById('atlas-message').textContent.startsWith('Atlas Cloud didn'))
assert.equal(await message(), 'Atlas Cloud didn\'t accept this key. Check it and try again.')
assert.deepEqual(await field(), { value: BAD, type: 'password' }, 'what was typed stays, hidden')
assert.equal(await page.locator('#atlas-key').getAttribute('aria-invalid'), 'true')
assert.deepEqual([keychain(), securityRuns().filter(run => run.args[0] !== 'find-generic-password')], [[], []], 'a refused key is saved nowhere')
assert.ok(mock.requests.some(request => request.path === '/public/v1/balance' && request.headers.authorization === `Bearer ${BAD}`), 'the helper asked Atlas Cloud\'s balance with it')
await inBothThemes('bad-key')
console.log(`ok  a key Atlas Cloud refuses: "${await message()}", the key stays in the field to fix, and nothing is saved`)

// The eye shows and hides it; a paste works.
await page.click('#atlas-eye')
assert.deepEqual([await field(), await page.locator('#atlas-eye').getAttribute('aria-pressed')], [{ value: BAD, type: 'text' }, 'true'], 'the eye shows the key')
await page.click('#atlas-eye')
assert.equal((await field()).type, 'password', 'and hides it again')
await page.locator('#atlas-key').fill('')
await page.evaluate(key => navigator.clipboard.writeText(key), MOCK_KEY)
await page.locator('#atlas-key').focus()
await page.keyboard.press('ControlOrMeta+V')
assert.equal((await field()).value, MOCK_KEY, 'a paste fills the field')
await page.evaluate(() => navigator.clipboard.writeText('the clipboard, after the paste'))

// A good key: Checking the key… while Atlas Cloud answers, then saved through security's stdin, and
// the card gives way to the Generate row; ⋯ has the balance; the field is emptied.
mock.state.balanceMs = 500
await page.click('#atlas-save')
await page.waitForFunction(() => document.getElementById('atlas-message').textContent === 'Checking the key…')
assert.equal(await page.locator('#atlas-save').isDisabled(), true, 'Save key waits while the key is checked')
await page.locator('#atlas-more').waitFor({ timeout: 5000 })
mock.state.balanceMs = 0
const menu = async () => {
  await page.click('#atlas-more')
  const rows = await page.locator('#atlas-menu > :visible').allInnerTexts()
  await page.keyboard.press('Escape')
  return rows
}
assert.deepEqual(await menu(), ['Balance $22.83', 'Change key', 'Remove key'], '⋯ holds the balance as a plain row, Change key and Remove key')
assert.equal(await page.locator('#atlas-more').getAttribute('title'), `Atlas Cloud account. Key …${ENDING}, in your Mac's Keychain`, '⋯ names the key by its last 4 characters')
assert.deepEqual(await field(), { value: '', type: 'password' }, 'the field is emptied')
assert.deepEqual(await visible(PARTS), { 'atlas-card': false, 'atlas-form': false, 'atlas-offline': false, 'atlas-more': true, 'atlas-confirm': false, 'model-picker': true, 'generate-button': true }, 'the Generate row is back, with ⋯ in the head')
assert.equal(await page.locator('#generate').evaluate(section => section.innerText.replace(/\s+/g, ' ').trim()), 'Generate Nano Banana 2.1 1 Generate · $0.06 I', 'and no connected line')
assert.deepEqual(keychain(), [{ service: ITEM, account: userInfo().username, label: ITEM, password: MOCK_KEY }], 'saved in the Keychain item')
const saving = securityRuns().filter(run => run.args[0] === '-i')
assert.equal(saving.length, 1)
assert.deepEqual(saving[0].args, ['-i'], 'security\'s command line is -i alone')
assert.ok(saving[0].stdin.startsWith(`add-generic-password -U -s ${ITEM} -a `) && saving[0].stdin.endsWith(` -X ${HEX}\n`), `the key goes as hex on stdin, updating the item: ${saving[0].stdin.replace(HEX, '<hex>')}`)
assert.equal(await page.locator('#toast').textContent(), 'Atlas Cloud connected. The key is in your Mac\'s Keychain.')
await blur()
await inBothThemes('connected')
// The ⋯ menu open in light, for the screenshots of Generate.
await page.waitForFunction(() => document.getElementById('toast').hidden, null, { timeout: 6000 })
if (await page.evaluate(() => document.documentElement.dataset.theme) !== 'light') await page.click('#theme-button')
await page.click('#atlas-more')
if (shotsDir) {
  const clip = await page.evaluate(() => {
    const [section, open] = ['generate', 'atlas-menu'].map(id => document.getElementById(id).getBoundingClientRect())
    return { x: section.left, y: section.top, width: section.width, height: Math.max(section.bottom, open.bottom) - section.top }
  })
  await page.screenshot({ path: join(shotsDir, 'generate-menu-light.png'), clip })
}
await page.keyboard.press('Escape')
await page.reload()
await page.waitForSelector('body[data-ready="true"]')
await page.locator('#atlas-more').waitFor({ timeout: 5000 })
assert.deepEqual(await menu(), ['Balance $22.83', 'Change key', 'Remove key'], 'a reload finds the key in the Keychain')
console.log('ok  a good key: "Checking the key…", then saved with security -i (the key as hex on stdin, -U), the field emptied, and the Generate row back with ⋯: Balance $22.83, Change key, Remove key; a reload finds it')

// The key goes from the Keychain behind the studio's back: Generate runs nothing, and the card is back.
writeFileSync(join(securityDir, 'items.json'), '[]')
await page.keyboard.press('i')
await page.locator('#atlas-card').waitFor({ timeout: 5000 })
assert.deepEqual([await shown('generate-status'), await page.evaluate(() => document.activeElement.id), mock.requests.filter(request => request.path.startsWith('/api/')).length], [false, 'atlas-key', 0], 'no error line, the field has focus, and nothing went to Atlas Cloud')
await page.locator('#atlas-key').fill(MOCK_KEY)
await page.locator('#atlas-key').press('Enter')
await page.locator('#atlas-more').waitFor({ timeout: 5000 })
assert.equal(keychain().length, 1)
console.log('ok  a Generate that finds no key shows the card again instead of an error, and the key can be pasted there')

// Change key, under ⋯, opens the card again, with Cancel; Esc goes back to ⋯. Remove key asks in the
// studio first.
await page.click('#atlas-more')
await page.click('#atlas-menu-change')
assert.deepEqual([await shown('atlas-card'), await shown('atlas-cancel'), await shown('atlas-menu'), await page.evaluate(() => document.activeElement.id)], [true, true, false, 'atlas-key'], 'Change key opens the card')
await page.keyboard.press('Escape')
assert.deepEqual([await shown('atlas-card'), await shown('generate-button'), await page.evaluate(() => document.activeElement.id)], [false, true, 'atlas-more'], 'Esc keeps the saved key')
await page.click('#atlas-more')
await page.click('#atlas-menu-remove')
assert.equal(await page.locator('#atlas-confirm-text').textContent(), `Remove the key …${ENDING} from your Keychain? Generate stops until you connect again.`)
assert.deepEqual([await shown('atlas-confirm'), await shown('atlas-menu'), await page.evaluate(() => document.activeElement.id)], [true, false, 'atlas-confirm-cancel'], 'Remove key asks in the panel, on Cancel')
await page.keyboard.press('Escape')
assert.deepEqual([await shown('atlas-confirm'), await page.evaluate(() => document.activeElement.id), keychain().length], [false, 'atlas-more', 1], 'Esc keeps the key')
await page.click('#atlas-more')
await page.click('#atlas-menu-remove')
await page.click('#atlas-confirm-remove')
await page.locator('#atlas-card').waitFor()
assert.deepEqual(keychain(), [], 'Remove deletes the Keychain item')
assert.deepEqual(securityRuns().filter(run => run.args[0] === 'delete-generic-password').map(run => run.args), [['delete-generic-password', '-s', ITEM]])
assert.deepEqual([await shown('atlas-card'), await shown('generate-button'), await shown('atlas-more'), await page.locator('#toast').textContent()], [true, false, false, 'Removed the Atlas Cloud key from your Keychain.'], 'and the card comes back, with no ⋯')
assert.deepEqual(dialogs, [], 'no browser dialog')
console.log('ok  under ⋯, Change key opens the card and Esc keeps the key; Remove key asks in the panel, Esc keeps the key, Remove key deletes the Keychain item and the card comes back; no browser dialog')

// Atlas Cloud cannot check the key, and says so with the key in its message: the studio shows the
// message without it, and nothing is saved.
mock.state.mode = 'down'
await page.locator('#atlas-key').fill(MOCK_KEY)
await page.locator('#atlas-key').press('Enter')
await page.waitForFunction(() => document.getElementById('atlas-message').textContent.startsWith('Atlas Cloud could not'))
mock.state.mode = 'ok'
assert.equal(await message(), 'Atlas Cloud could not check the key: 500 Balance lookup failed for …', 'Atlas Cloud\'s message, without the key')
assert.deepEqual(keychain(), [])
console.log(`ok  an error from Atlas Cloud that echoes the key comes through without it: "${await message()}"`)
await page.locator('#atlas-key').fill('')

// No studio server set up on this Mac: the card says how to start one, and offers no other place for
// the key. The helper waiting changes nothing.
await blur()
const studioScript = readFileSync(join(imageDir, 'studio.js'), 'utf8')
writeFileSync(join(imageDir, 'studio.js'), 'designLabStudio(null)\n')
await page.evaluate(() => { studioAsked = 0; poll() })
await page.locator('#atlas-offline').waitFor({ timeout: 5000 })
assert.deepEqual(await visible(PARTS), { 'atlas-card': true, 'atlas-form': false, 'atlas-offline': true, 'atlas-more': false, 'atlas-confirm': false, 'model-picker': true, 'generate-button': false })
assert.equal(await page.locator('#atlas-offline').textContent(), 'The studio isn\'t set up on this Mac, so the key can\'t be saved yet. Ask your agent to start it: serve.mjs start.')
await page.keyboard.press('i')
assert.equal(await page.locator('#toast').textContent(), 'Connect Atlas Cloud first. The studio isn\'t set up on this Mac: ask your agent to start it.')
if (shotsDir) await page.screenshot({ path: join(shotsDir, 'atlas-no-studio.png') })
console.log(`ok  with no studio server set up the card says "${await page.locator('#atlas-offline').textContent()}"`)
writeFileSync(join(imageDir, 'studio.js'), studioScript)
helper.kill('SIGTERM')
await helperExit
await studio.stop()

// The key went from the field to the studio server in a POST body, and nowhere else: no URL, no other
// request, not the page, its storage, the clipboard or the console; not the server's or the helper's
// output, their replies beyond the last 4 characters, a command line they spawned, or a file.
const carried = sent.filter(request => request.url.includes(MOCK_KEY) || request.body.includes(MOCK_KEY))
const keyRoute = new RegExp(`^http://127\\.0\\.0\\.1:${studio.port}/file/[\\w-]+/atlas/key\\?key=[\\w-]+$`)
assert.ok(carried.length >= 2 && carried.every(request => request.method === 'POST' && keyRoute.test(request.url) && !request.url.includes(MOCK_KEY)), `only POST bodies to the studio server carry the key: ${JSON.stringify(carried.map(request => request.url))}`)
assert.ok(!sent.some(request => request.url.includes('atlascloud')), 'the page itself never calls Atlas Cloud')
const pageState = await page.evaluate(() => ({ html: document.documentElement.outerHTML, field: document.getElementById('atlas-key').value, storage: JSON.stringify([{ ...localStorage }, { ...sessionStorage }]), url: location.href }))
for (const [where, text] of Object.entries({ ...pageState, clipboard: await page.evaluate(() => navigator.clipboard.readText()), console: logs.join('\n'), 'the helper\'s output': helperOut, 'the studio server\'s output': studio.output(), 'the replies': replies.join('\n') })) {
  assert.ok(!text.includes(MOCK_KEY) && !text.includes(HEX), `${where} holds the key`)
}
assert.ok(replies.some(reply => reply.includes(`"ending":"${ENDING}"`)), 'a reply names the key by its last 4 characters')
for (const { args } of securityRuns()) assert.ok(!args.join(' ').includes(MOCK_KEY) && !args.join(' ').includes(HEX), `a command line holds the key: security ${args.join(' ')}`)
const files = dir => readdirSync(dir).flatMap(name => (statSync(join(dir, name)).isDirectory() ? files(join(dir, name)) : [join(dir, name)]))
const leaked = files(repo).filter(file => !file.startsWith(securityDir) && readFileSync(file).includes(MOCK_KEY))
assert.deepEqual(leaked.map(file => relative(repo, file)), [], 'no file holds the key: the round file, rounds.js, inbox.js, notes')
assert.deepEqual(errors, [], 'no page errors')
await context.close()
await browser.close()
await mock.close()
console.log(`ok  the key went only in POST bodies to the studio server (${carried.length}); it is in no URL, file, page, storage, clipboard, console, server or helper output, reply (only "${ENDING}") or command line; themes: ${themed.join(', ')}`)

// The real Keychain, with a test-only item it deletes: security -i with the key as hex saves it, -U
// updates it, atlas.mjs reads it back, and Remove deletes it. Only when asked for with
// PRONTEND_TEST_REAL_KEYCHAIN=1, with the fake Atlas off for that one process: a test run never touches
// the Keychain otherwise, and the canary (test/run.mjs) fails one that does.
if (process.platform === 'darwin' && process.env.PRONTEND_TEST_REAL_KEYCHAIN === '1') {
  const item = `prontend-test-atlas-${process.pid}`
  const testKey = `apikey-prontend-test-${randomBytes(6).toString('hex')}`
  const atlasUrl = pathToFileURL(join(scripts, 'blockout/scripts/atlas.mjs')).href
  try {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
      const atlas = await import(${JSON.stringify(atlasUrl)})
      const key = process.env.TEST_KEY
      await atlas.saveApiKey(key)
      const first = atlas.findApiKey()
      await atlas.saveApiKey(key + '"\\\\$b')
      const second = atlas.readApiKey()
      await atlas.removeApiKey()
      console.log(JSON.stringify({ from: first.from, saved: first.key === key, updated: second === key + '"\\\\$b', removed: atlas.readApiKey() === '' }))
    `], { env: { ...process.env, PRONTEND_ATLAS: '', ATLASCLOUD_API_KEY: '', ATLASCLOUD_API_BASE: 'http://127.0.0.1:9', ATLASCLOUD_KEYCHAIN: item, TEST_KEY: testKey }, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(JSON.parse(result.stdout), { from: 'keychain', saved: true, updated: true, removed: true }, 'the real security saves, updates and removes the item')
  }
  finally {
    spawnSync('security', ['delete-generic-password', '-s', item], { stdio: 'ignore' })
  }
  assert.notEqual(spawnSync('security', ['find-generic-password', '-s', item], { stdio: 'ignore' }).status, 0, 'the test item is gone')
  console.log(`ok  the real Keychain, with the test-only item ${item}: saved through security -i, updated with -U, read back by atlas.mjs, removed`)
}
