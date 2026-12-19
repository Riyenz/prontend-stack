// Reference images in notes, with mock tailscale, orca, security and launchctl CLIs, never the real
// ones. The studio server: an upload needs the token, the Host and the Origin, as every request does,
// or a file page's key; it takes PNG, JPEG, WebP and GIF by their first bytes, turns a HEIC photo into a
// JPEG, refuses SVG, a text file named .png and anything over 10 MB, keeps each in the lab's
// notes-media/ under a random name, and serves it back as an image alone. The studio, on a blockout
// round served at 1440 x 900, light: images pasted, dropped and added with Add image, in a pin's note,
// the general note and a prompt note; the 6-image limit; a removed image; the larger view, which Esc
// closes and leaves the note open; Send to the chat in Orca that listens, through the mocked orca,
// whose message lists each image's path on this Mac under its note's words; the thumbnails after sending, which can no longer be removed. A
// design-loop round opened from its file, dark, adds an image through the server's file route. On a
// phone at 390 x 844, light and dark: Add image opens the picker, 44 px targets, no sideways scroll, and
// with the studio stopped the copy sheet's message lists the paths too. studio.test.mjs runs it after
// phone.test.mjs.
// Run: node test/design-loop/images.test.mjs [folder for screenshots]
import '../fake-env.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { deflateSync } from 'node:zlib'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { fileKey } from '../../skills/design-loop/scripts/labs.mjs'
import { sniffImage } from '../../skills/design-loop/scripts/notes-media.mjs'
import { studioSandbox, TAILSCALE_NAME } from './serve-mocks/studio-server.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)

// ---- Pictures to add: solid PNGs of a colour, and things that are not images.
function crc(bytes) {
  let value = ~0
  for (const byte of bytes) {
    value ^= byte
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (0xEDB88320 & -(value & 1))
  }
  return ~value >>> 0
}
function png(width, height, [r, g, b]) {
  const chunk = (type, data) => {
    const head = Buffer.alloc(4)
    head.writeUInt32BE(data.length)
    const sum = Buffer.alloc(4)
    sum.writeUInt32BE(crc(Buffer.concat([Buffer.from(type), data])))
    return Buffer.concat([head, Buffer.from(type), data, sum])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [r, g, b]).flat())])
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), chunk('IEND', Buffer.alloc(0))])
}
const COLOURS = [[214, 120, 64], [72, 140, 200], [96, 168, 110], [200, 170, 70], [150, 100, 180], [60, 60, 60], [230, 90, 120]]
const pictures = COLOURS.map(colour => png(320, 200, colour))
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>')
const TEXT = Buffer.from('Not an image at all, only words in a file named like one.\n')

// ---- First bytes, never names.
assert.equal(sniffImage(pictures[0]), 'png')
assert.equal(sniffImage(Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 0])), 'jpg')
assert.equal(sniffImage(Buffer.from('GIF89a\x01\x00', 'latin1')), 'gif')
assert.equal(sniffImage(Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1')), 'webp')
assert.equal(sniffImage(Buffer.from('\x00\x00\x00\x18ftypheic\x00\x00\x00\x00', 'latin1')), 'heic')
assert.equal(sniffImage(SVG), null)
assert.equal(sniffImage(TEXT), null)
assert.equal(sniffImage(Buffer.from('\x00\x00\x00\x18ftypavif\x00\x00\x00\x00', 'latin1')), null, 'AVIF is not taken')
ok('an image is known by its first bytes: PNG, JPEG, GIF, WebP and HEIC; SVG, text and AVIF are not images here')

// ---- Two labs, a blockout served and a design-loop opened from its file, and the server with mocks.
const sandbox = await studioSandbox()
const { env, port } = sandbox
const repo = join(sandbox.root, 'repo')
const labDir = join(repo, '.blockout/post')
mkdirSync(labDir, { recursive: true })
cpSync(join(here, '../blockout/round-1'), join(labDir, 'round-1'), { recursive: true })
writeFileSync(join(labDir, 'brief.md'), '# Clock-in post\n\nOutput: 1080x1350, 1080x1920\n\nMedium: SVG\n\nStyle: A flat vector illustration for a feed post.\n')
execFileSync(process.execPath, [join(skills, 'blockout/scripts/round.mjs'), '.blockout/post/round-1'], { cwd: repo, env, encoding: 'utf8' })
mkdirSync(join(repo, '.claude/skills/design-lab'), { recursive: true })
writeFileSync(join(repo, '.claude/skills/design-lab/lab.json'), JSON.stringify({ build: `node ${JSON.stringify(join(here, 'lab/build.mjs'))} {round} {dist}` }))
const screenDir = join(repo, '.design-lab/billing')
cpSync(join(here, 'round-1'), join(screenDir, 'round-1'), { recursive: true })
execFileSync(process.execPath, [join(skills, 'design-loop/scripts/round.mjs'), '.design-lab/billing/round-1'], { cwd: repo, env, encoding: 'utf8' })
// Both labs' notes go to a chat in Orca that listens, here the mocked orca's.
for (const folder of ['.blockout/post', '.design-lab/billing']) execFileSync(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), folder], { cwd: repo, env: { ...env, ORCA_AGENT_SESSION_ID: 'chat-nova' }, encoding: 'utf8' })
const lastSent = () => sandbox.orcaRuns().filter(run => run.args[1] === 'send').at(-1).args[3]
const started = sandbox.serve(['start'])
assert.equal(started.code, 0, started.err + started.out)
const token = sandbox.token()
const labs = JSON.parse(readFileSync(join(sandbox.cache, 'labs.json'), 'utf8')).labs
const labId = Object.keys(labs).find(id => labs[id].dir === labDir)
const screenLab = Object.keys(labs).find(id => labs[id].dir === screenDir)
const phoneLink = `http://${TAILSCALE_NAME}:${port}/${token}/${labId}/round-1.html`
const macLink = `http://127.0.0.1:${port}/${token}/${labId}/round-1.html`

function ask(path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((done, fail) => {
    const sending = request({ host: '127.0.0.1', port, path, method, agent: false, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (response) => {
      const chunks = []
      response.on('data', chunk => chunks.push(chunk))
      response.on('end', () => done({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }))
    })
    sending.on('error', error => (error.code === 'EPIPE' || error.code === 'ECONNRESET' ? done({ status: 'reset' }) : fail(error)))
    sending.end(body)
  })
}
const same = { Origin: `http://127.0.0.1:${port}` }
const at = path => `/${token}/${labId}/${path}`
const upload = (body, headers = same, path = at('api/media')) => ask(path, { method: 'POST', headers: { 'Content-Type': 'text/plain', ...headers }, body })
const json = answer => JSON.parse(answer.body.toString('utf8'))
const mediaFiles = () => (existsSync(join(labDir, 'notes-media')) ? readdirSync(join(labDir, 'notes-media')).filter(name => !name.startsWith('.')) : [])

// ---- The server: the token, the Host and the Origin, as for every request.
const wrong = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')
for (const path of [`/${wrong}/${labId}/api/media`, `/${labId}/api/media`, `/${token}/nolab-000000/api/media`]) assert.equal((await upload(pictures[0], same, path)).status, 404, `no upload without the token and the lab: ${path.replace(token, '<token>')}`)
assert.equal((await upload(pictures[0], { Origin: 'https://example.com' })).status, 403, 'another origin is refused')
assert.equal((await upload(pictures[0], { ...same, Host: `attacker.example:${port}` })).status, 403, 'another Host is refused')
assert.equal((await upload(pictures[0], { Origin: 'null' })).status, 403, 'a file page goes through file/ with its key, not here')
assert.deepEqual(mediaFiles(), [], 'nothing refused was kept')
const kept = await upload(pictures[0])
assert.equal(kept.status, 200, kept.body.toString())
const keptAnswer = json(kept)
assert.match(keptAnswer.file, /^notes-media\/[0-9a-f]{24}\.png$/)
assert.equal(keptAnswer.path, join(labDir, keptAnswer.file))
assert.deepEqual(readFileSync(keptAnswer.path), pictures[0], 'kept as it came')
assert.equal(keptAnswer.type, 'image/png')
assert.ok(!kept.headers['access-control-allow-origin'], 'no CORS header')
const second = json(await upload(pictures[0]))
assert.notEqual(second.file, keptAnswer.file, 'each upload has its own random name')
// The type by first bytes: SVG, a text file, and an SVG named photo.png all refused.
for (const [bytes, what] of [[SVG, 'SVG'], [TEXT, 'a text file'], [Buffer.concat([Buffer.from('<?xml version="1.0"?>'), SVG]), 'SVG with an XML head']]) {
  const refused = await upload(bytes)
  assert.equal(refused.status, 415, what)
  assert.equal(json(refused).error, 'Only PNG, JPEG, WebP and GIF images can go in a note.')
}
const big = Buffer.alloc(10 * 1024 * 1024 + 1)
pictures[0].copy(big)
const tooBig = await upload(big)
assert.ok(tooBig.status === 413 || tooBig.status === 'reset', `over 10 MB refused: ${tooBig.status}`)
if (tooBig.status === 413) assert.equal(json(tooBig).error, 'That image is over 10 MB.')
const exactly = Buffer.alloc(10 * 1024 * 1024)
pictures[0].copy(exactly)
assert.equal((await upload(exactly)).status, 200, '10 MB exactly is taken')
// A phone's HEIC photo comes back a JPEG.
const heicPng = join(sandbox.root, 'photo.png')
writeFileSync(heicPng, png(64, 48, [40, 120, 90]))
execFileSync('/usr/bin/sips', ['-s', 'format', 'heic', heicPng, '--out', join(sandbox.root, 'photo.heic')], { stdio: 'ignore' })
const heic = json(await upload(readFileSync(join(sandbox.root, 'photo.heic'))))
assert.match(heic.file, /^notes-media\/[0-9a-f]{24}\.jpg$/)
assert.equal(sniffImage(readFileSync(heic.path)), 'jpg', 'the HEIC photo is a JPEG now')
assert.equal(heic.type, 'image/jpeg')
assert.ok(mediaFiles().every(name => /^[0-9a-f]{24}\.(png|jpg)$/.test(name)), mediaFiles().join(', '))
// Served back as an image alone, by its random name only.
const served = await ask(at(keptAnswer.file))
assert.deepEqual([served.status, served.headers['content-type'], served.headers['x-content-type-options'], served.headers['content-security-policy']], [200, 'image/png', 'nosniff', 'default-src \'none\'; sandbox'])
assert.deepEqual(served.body, pictures[0])
assert.equal((await ask(at(heic.file))).headers['content-type'], 'image/jpeg')
writeFileSync(join(labDir, 'notes-media/0123456789abcdef01234567.svg'), SVG)
for (const path of ['notes-media/0123456789abcdef01234567.svg', 'notes-media/../brief.md', 'notes-media/brief.png', `notes-media/${keptAnswer.file.slice(12, -4)}.html`]) assert.equal((await ask(at(path))).status, 404, `not served: ${path}`)
assert.equal((await ask(`/${wrong}/${labId}/${keptAnswer.file}`)).status, 404, 'not without the token')
// A file page: the file route on 127.0.0.1, Origin null and the lab's key.
const key = fileKey(token, screenLab)
const fileUpload = (headers, path = `/file/${screenLab}/media?key=${key}`) => upload(pictures[1], headers, path)
assert.equal((await fileUpload({ Origin: 'null' }, `/file/${screenLab}/media`)).status, 404, 'no key')
assert.equal((await fileUpload({ Origin: 'null' }, `/file/${screenLab}/media?key=${fileKey(token, labId)}`)).status, 404, 'another lab\'s key')
assert.equal((await fileUpload({ Origin: 'https://example.com' })).status, 403, 'another origin')
const fromFile = await fileUpload({ Origin: 'null' })
assert.equal(fromFile.status, 200)
assert.equal(fromFile.headers['access-control-allow-origin'], 'null')
assert.ok(json(fromFile).path.startsWith(join(screenDir, 'notes-media/')))
ok('the server: an upload needs the token, the Host and the Origin, or a file page\'s key; PNG taken under a random name, a HEIC photo turned into a JPEG; SVG, text and over 10 MB refused; served back as an image alone, by name')

// ---- The studio.
const browser = await launchChromium({ args: [`--host-resolver-rules=MAP ${TAILSCALE_NAME} [::1]`] })
const errors = []
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(url, { options = DESKTOP, colorScheme = 'light' } = {}) {
  const context = await browser.newContext({ ...options, colorScheme, permissions: ['clipboard-read', 'clipboard-write'] })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/the server responded with a status of 4\d\d/.test(message.text()) && errors.push(message.text()))
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const shot = async (page, name) => {
  if (!shotsDir) return
  await page.evaluate(() => { document.getElementById('toast').hidden = true })
  await page.screenshot({ path: join(shotsDir, name) })
}
const asFiles = (list) => list.map(([bytes, name, type = 'image/png']) => ({ name, type, base64: bytes.toString('base64') }))
// A paste of files into a field, and a drop of files on a box, as the browser sends them.
const paste = (page, selector, files) => page.evaluate(({ selector, files }) => {
  const data = new DataTransfer()
  for (const { name, type, base64 } of files) data.items.add(new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], name, { type }))
  document.querySelector(selector).dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
}, { selector, files: asFiles(files) })
const drop = (page, selector, files) => page.evaluate(({ selector, files }) => {
  const data = new DataTransfer()
  for (const { name, type, base64 } of files) data.items.add(new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], name, { type }))
  const target = document.querySelector(selector)
  target.dispatchEvent(new DragEvent('dragover', { dataTransfer: data, bubbles: true, cancelable: true }))
  target.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
}, { selector, files: asFiles(files) })
// The small thumbnails of the Notes list.
const thumbs = page => page.locator('#notes-list .note-thumbs img')
const loaded = (page, scope, count) => page.waitForFunction(({ scope, count }) => {
  const images = [...document.querySelectorAll(`${scope} .note-image:not([data-loading]) img`)]
  return images.length === count && images.every(image => image.complete && image.naturalWidth > 0) && !document.querySelector(`${scope} .note-image[data-loading]`)
}, { scope, count }, { timeout: 10000 })
const toastSays = (page, text) => page.waitForFunction(words => document.getElementById('toast').textContent.startsWith(words) && !document.getElementById('toast').hidden, text, { timeout: 5000 })
const canvasPoint = async (page, x, y) => {
  const frame = await page.locator('#screen').boundingBox()
  return [frame.x + x * frame.width / 1080, frame.y + y * frame.width / 1080]
}
const pathsIn = text => [...text.matchAll(/Reference image \d+: (\S+)/g)].map(match => match[1])

// A pin's note on the headline: two images pasted, one dropped, one added with Add image.
const page = await open(macLink)
await page.keyboard.press('c')
await page.mouse.click(...await canvasPoint(page, 200, 940))
await page.locator('#note-text').waitFor()
assert.equal(await page.locator('.note-box .note-image-add').innerText(), 'Add image')
assert.equal(await page.locator('.note-box .note-image-input').getAttribute('accept'), 'image/*')
assert.equal(await page.locator('.note-box .note-image-hint').innerText(), 'Or paste or drop one here. Up to 6.')
await page.locator('#note-text').fill('Match the light in these.')
await paste(page, '#note-text', [[pictures[0], 'image.png'], [pictures[1], 'image.png']])
await loaded(page, '.note-box', 2)
assert.equal(await page.locator('#note-text').inputValue(), 'Match the light in these.', 'the paste leaves the words as they were')
await shot(page, 'note-images-before-send.png')
await drop(page, '#note-box', [[pictures[2], 'lamp.png']])
await loaded(page, '.note-box', 3)
const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.note-box .note-image-add')])
assert.equal(chooser.isMultiple(), true)
await chooser.setFiles([{ name: 'room.png', mimeType: 'image/png', buffer: pictures[3] }])
await loaded(page, '.note-box', 4)
// A renamed SVG and a file over 10 MB never land.
await paste(page, '#note-text', [[SVG, 'photo.png']])
await toastSays(page, 'Only PNG, JPEG, WebP and GIF images can go in a note.')
await paste(page, '#note-text', [[big, 'huge.png']])
await toastSays(page, 'That image is over 10 MB.')
await loaded(page, '.note-box', 4)
// One removed before sending.
await page.click('.note-box .note-image-remove >> nth=2')
await loaded(page, '.note-box', 3)
// The larger view: Esc closes it, and the note stays open.
await page.click('.note-box .note-image-open >> nth=0')
await page.locator('#image-view').waitFor()
assert.match(await page.locator('.image-view-path').innerText(), new RegExp(`^${join(labDir, 'notes-media')}/[0-9a-f]{24}\\.png$`))
await page.keyboard.press('Escape')
await page.locator('#image-view').waitFor({ state: 'hidden' })
assert.equal(await page.locator('#note-box').isVisible(), true, 'Esc closed the larger view alone')
await page.locator('#note-text').press('Enter')
await page.locator('#note-box').waitFor({ state: 'hidden' })
assert.equal(await thumbs(page).count(), 3, 'the Notes list shows the note\'s images')
const pinImages = await page.evaluate(() => notes.pins[0].images)
assert.equal(pinImages.length, 3)
ok('a pin\'s note: 2 images pasted, 1 dropped, 1 from Add image, one removed; a renamed SVG and 11 MB refused; the larger view, Esc; the Notes list shows them')

// The 6-image limit, on a new note: 7 pasted, 6 kept, and Add image stops.
await page.mouse.click(...await canvasPoint(page, 540, 300))
await page.locator('#note-text').waitFor()
await paste(page, '#note-text', pictures.map(bytes => [bytes, 'image.png']))
await toastSays(page, 'A note holds up to 6 images.')
await loaded(page, '.note-box', 6)
assert.equal(await page.locator('.note-box .note-image-add').isDisabled(), true)
assert.equal(await page.locator('.note-box .note-image-hint').innerText(), '6 images, the most a note holds.')
await drop(page, '#note-box', [[pictures[0], 'more.png']])
await toastSays(page, 'A note holds up to 6 images.')
await loaded(page, '.note-box', 6)
await page.keyboard.press('Escape')
await page.locator('#note-box').waitFor({ state: 'hidden' })
assert.equal(await page.evaluate(() => notes.pins.length), 1, 'Esc drops the note and its images')
ok('6 images a note: a 7th pasted or dropped is refused, Add image stops')

// The general note: an image dropped, and words; and a note on the prompt, an image pasted.
await page.keyboard.press('Escape')
await page.click('#general-button')
await page.locator('#note-text').fill('Warmer, like this.')
await drop(page, '#note-box', [[pictures[4], 'warm.png']])
await loaded(page, '.note-box', 1)
await page.locator('#note-text').press('Enter')
await page.click('#prompt-note')
await page.locator('.prompt-note textarea').waitFor()
assert.equal(await page.locator('.prompt-note .note-image-add').isVisible(), true)
await page.locator('.prompt-note textarea').fill('Say golden hour.')
await paste(page, '.prompt-note textarea', [[pictures[5], 'sky.png']])
await loaded(page, '.prompt-note', 1)
await page.locator('.prompt-note textarea').press('Enter')
await page.waitForFunction(() => notes.pins.some(pin => pin.prompt && pin.images?.length === 1))
assert.equal(await thumbs(page).count(), 5, 'the Notes list shows every note\'s images')
ok('the general note and a prompt note take images too')

// Send: to the chat that listens, with each image's path under its note's words.
await page.keyboard.press('Meta+Enter')
await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Sent'), null, { timeout: 10000 })
const message = lastSent()
const lines = message.split('\n')
const pinLine = lines.findIndex(line => line.startsWith('- Pin 1') && line.endsWith('Match the light in these.'))
assert.ok(pinLine > 0, message)
assert.deepEqual(lines.slice(pinLine + 1, pinLine + 4), pinImages.map((image, index) => `  Reference image ${index + 1}: ${image.path}`), 'under the pin\'s words')
const general = lines.indexOf('Warmer, like this.')
assert.match(lines[general + 1], new RegExp(`^Reference image 1: ${join(labDir, 'notes-media')}/[0-9a-f]{24}\\.png$`))
const promptLine = lines.findIndex(line => /^- Pin 2, .*prompt.*: Say golden hour\.$/.test(line))
assert.match(lines[promptLine + 1], /^ {2}Reference image 1: \//, message)
assert.match(message, /\nReference images: the user added pictures to some notes\. Open every one before you act on its note/)
const sentPaths = pathsIn(message)
assert.equal(sentPaths.length, 5)
for (const path of sentPaths) assert.ok(existsSync(path) && statSync(path).size > 0 && path.startsWith(join(labDir, 'notes-media/')), path)
await page.waitForFunction(() => document.querySelectorAll('#notes-list .note-row .note-where').length && [...document.querySelectorAll('#notes-list .note-where, #notes-list .note-place')].every(line => line.querySelector('.note-chip')?.textContent === 'Sent'))
assert.equal(await thumbs(page).count(), 5, 'sent notes keep their images')
await shot(page, 'note-images-after-send.png')
await page.click('#notes-list .note-row:has(.badge:text-is("1"))')
await loaded(page, '.note-box', 3)
assert.deepEqual([await page.locator('.note-box .note-image-remove').count(), await page.locator('.note-box .note-image-add').isVisible()], [0, false], 'a sent note\'s images stay; none can be removed')
await page.keyboard.press('Escape')
ok('Send: the message to the chat lists each image\'s path on this Mac under its note\'s words; sent notes keep their thumbnails')

// A design-loop round from its file, dark: an image through the file route.
const filePage = await open(pathToFileURL(join(screenDir, 'round-1.html')).href, { colorScheme: 'dark' })
await filePage.evaluate(script => (0, eval)(script), readFileSync(join(screenDir, 'studio.js'), 'utf8'))
await filePage.keyboard.press('c')
const screen = await filePage.locator('#screen').boundingBox()
await filePage.mouse.click(screen.x + screen.width / 2, screen.y + 120)
await filePage.locator('#note-text').waitFor()
await filePage.locator('#note-text').fill('Use this layout.')
await paste(filePage, '#note-text', [[pictures[6], 'layout.png']])
await loaded(filePage, '.note-box', 1)
await shot(filePage, 'note-images-file-dark.png')
await filePage.locator('#note-text').press('Enter')
await filePage.keyboard.press('Meta+Enter')
await filePage.waitForFunction(() => /^Sent|^Couldn't/.test(document.getElementById('toast').textContent), null, { timeout: 10000 })
const fileMessage = lastSent()
assert.match(fileMessage, new RegExp(`Use this layout\\.\\n {2}Reference image 1: ${join(screenDir, 'notes-media')}/[0-9a-f]{24}\\.png\\n`))
ok('a design-loop round opened from its file, dark: an image through the server\'s file route, its path in the message')

// ---- The phone, light and dark: Add image opens the picker; once the studio stops, the copy sheet has
// the paths. The page's polls of the stopped studio fail, as they should; nothing else may.
const errorsBefore = errors.length
for (const colorScheme of ['light', 'dark']) {
  const phone = await open(phoneLink, { options: PHONE, colorScheme })
  const frame = await phone.locator('#screen').boundingBox()
  await phone.locator('#bar-notes').tap()
  await phone.locator('#annotate-button').tap()
  await phone.waitForTimeout(300)
  await phone.touchscreen.tap(frame.x + 200 * frame.width / 1080, frame.y + 940 * frame.width / 1080)
  await phone.locator('#note-text').waitFor()
  await phone.locator('#note-text').fill('This colour.')
  const add = await phone.locator('.note-box .note-image-add').boundingBox()
  assert.ok(add.height >= 44, `Add image is 44 px high: ${add.height}`)
  const [picker] = await Promise.all([phone.waitForEvent('filechooser'), phone.locator('.note-box .note-image-add').tap()])
  await picker.setFiles([{ name: 'IMG_0001.png', mimeType: 'image/png', buffer: pictures[1] }, { name: 'IMG_0002.png', mimeType: 'image/png', buffer: pictures[2] }])
  await loaded(phone, '.note-box', 2)
  assert.equal(await phone.locator('.note-box .note-image-hint').innerText(), 'Up to 6.')
  const small = await phone.evaluate(() => [...document.querySelectorAll('.note-box button')].filter(button => button.offsetParent).map(button => [button.className || button.id, button.getBoundingClientRect()]).filter(([, rect]) => rect.width < 43.5 || rect.height < 43.5).map(([name, rect]) => `${name} ${Math.round(rect.width)}x${Math.round(rect.height)}`))
  assert.deepEqual(small.filter(name => !/^button /.test(name) && !/^crumb/.test(name)), [], 'the images\' targets are 44 px or more')
  const [scrollWidth] = await phone.evaluate(() => [document.scrollingElement.scrollWidth])
  assert.ok(scrollWidth <= 390, `no sideways scroll: ${scrollWidth}`)
  await shot(phone, `phone-add-image-${colorScheme}.png`)
  await phone.locator('.note-box button[type="submit"]').tap()
  await phone.locator('#note-box').waitFor({ state: 'hidden' })
  assert.equal(sandbox.serve(['stop']).code, 0)
  await phone.locator('#bar-send').tap()
  await phone.locator('#copy-dialog').waitFor()
  const copied = await phone.locator('#copy-text').inputValue()
  const copiedPaths = pathsIn(copied)
  assert.equal(copiedPaths.length, 2, copied)
  assert.ok(copiedPaths.every(path => existsSync(path)))
  assert.match(copied, /This colour\.\n {2}Reference image 1: \/.*\n {2}Reference image 2: \//)
  await shot(phone, `phone-copy-images-${colorScheme}.png`)
  await phone.context().close()
  assert.equal(sandbox.serve(['start']).code, 0)
}
errors.push(...errors.splice(errorsBefore).filter(error => !error.includes('ERR_CONNECTION_REFUSED')))
ok('390x844, light and dark: Add image opens the picker for 2 photos, 44 px targets, no sideways scroll; with the studio stopped the copy sheet lists their paths')

assert.deepEqual(errors, [])
await browser.close()
assert.equal(sandbox.serve(['stop']).code, 0)
ok('no page errors')
