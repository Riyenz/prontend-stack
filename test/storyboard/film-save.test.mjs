// Download film, on the film fixture with a render made by hand: a short MP4 and its record, the stamp
// of the plan it stands for, as render.mjs writes them, so no HyperFrames runs. Each way the studio
// saves it is checked as a file saved, its bytes the film's: from the board opened as a file in Chromium,
// through the studio server on this Mac, as Chrome saves no file such a page links to; through the
// server, sent as an attachment; on a phone, through the share sheet, and with no share sheet as the
// attachment Safari keeps in Files; and from the top bar's Download menu and the phone's More menu, in
// any view. Then the Export view before any render, the path shown when no way works, the server's
// headers, and the note when the film was made before the board's last changes, at 1440 x 900 and
// 390 x 844, light and dark. Nothing is spent. storyboard.test.mjs runs it after film.test.mjs.
// Run: node test/storyboard/film-save.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { fileKey, readLabs, readToken } from '../../skills/design-loop/scripts/labs.mjs'
import { analyseRound } from '../../skills/storyboard/scripts/analyse.mjs'
import { filmStamp, planFilm } from '../../skills/storyboard/scripts/film.mjs'
import { startStudio } from '../studio.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const exec = promisify(execFile)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-film-save-'))
const videoDir = join(repo, '.storyboard/film')
cpSync(join(here, 'film/video'), videoDir, { recursive: true })
cpSync(join(here, 'film/demo'), join(repo, 'videos/demo'), { recursive: true })
const ffmpeg = args => exec('ffmpeg', ['-y', '-loglevel', 'error', ...args])
await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=1200:d=0.4', join(repo, 'videos/demo/tick.wav')])
mkdirSync(join(videoDir, 'music'))
await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=220:d=8', join(videoDir, 'music/bed.wav')])
mkdirSync(join(repo, 'fonts'))
copyFileSync('/System/Library/Fonts/Supplemental/Arial Black.ttf', join(repo, 'fonts/display.ttf'))
const env = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none' }
async function build() {
  try { await exec(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), '.storyboard/film/round-1'], { cwd: repo, env, maxBuffer: 1 << 26 }) }
  catch (error) { assert.fail(`${error.stdout}${error.stderr}`) }
  return JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, 'round-1.html'), 'utf8'))[1])
}
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const cut = board => board.boards.find(item => item.variant === 'A-cut')

const browser = await launchChromium()
const errors = []
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const fileUrl = pathToFileURL(join(videoDir, 'round-1.html')).href
let servedUrl = null
// A share sheet that keeps what it was handed: each file's name, type and the hash of its bytes. With
// refuse, the first share is refused as one whose tap is too long ago.
function shareSheet(refuse) {
  window.shared = []
  Navigator.prototype.canShare = data => Array.isArray(data?.files) && data.files.length > 0
  Navigator.prototype.share = async (data) => {
    if (window.refuseOnce) {
      window.refuseOnce = false
      throw new DOMException('The tap is too long ago', 'NotAllowedError')
    }
    const file = data.files[0]
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    window.shared.push({ name: file.name, type: file.type, sha: [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('') })
  }
  window.refuseOnce = refuse
}
async function open({ colorScheme = 'light', options = DESKTOP, served = false, view = 'export', share = null } = {}) {
  const context = await browser.newContext({ ...options, colorScheme })
  // Playwright sets navigator.webdriver, which stops the studio from reading studio.js. Hide it.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  if (share) await context.addInitScript(shareSheet, share.refuse)
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
  page.on('request', request => !/^(file|data|blob|about):/.test(request.url()) && !request.url().startsWith('http://127.0.0.1:') && errors.push(`network: ${request.url()}`))
  await page.goto(`${served ? servedUrl : fileUrl}#b=${view}`)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
// Saves through what the page offers and returns the saved file's name and the hash of its bytes.
async function saved(page, press) {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), press()])
  return { name: download.suggestedFilename(), sha: sha(readFileSync(await download.path())) }
}
const menuRow = page => page.evaluate(() => {
  const row = document.getElementById('download-film')
  return { hidden: row.hidden, text: row.textContent, shown: row.getClientRects().length > 0 }
})

// ---- Before any render: the Export view says the film needs one, with the two renders, and no
// Download menu offers a film.
let board = await build()
assert.deepEqual(cut(board).film.renders, {})
for (const colorScheme of ['light', 'dark']) {
  const page = await open({ colorScheme })
  assert.equal(await page.locator('.film-empty-title').innerText(), 'The film needs a render first.')
  assert.deepEqual(await page.locator('.film-empty .film-render .label').allTextContents(), ['Render final', 'Render draft'])
  assert.equal(await page.locator('.film-empty .film-render.primary').getAttribute('data-quality'), 'final', 'Render final is the one primary action')
  assert.equal(await page.locator('.film-download').count(), 0)
  await page.click('#download-more')
  assert.deepEqual(await menuRow(page), { hidden: true, text: 'Film (MP4)', shown: false }, 'no film in the Download menu before a render')
  await page.keyboard.press('Escape')
  await shoot(page, `film-save-before-desktop-${colorScheme}.png`)
  await page.context().close()
}
const before = await open({ options: PHONE })
await shoot(before, 'film-save-before-phone-light.png')
await before.click('#more-button')
assert.equal(await before.locator('#more-film').isVisible(), false, 'no film in the phone\'s More menu before a render')
await before.context().close()
ok('before any render: the film needs a render first, Render final the one primary action, and no menu offers a film')

// ---- A render, as render.mjs leaves one: final/film-final.mp4 and its record with the plan's stamp.
const result = await analyseRound(join(videoDir, 'round-1'), browser)
const plan = planFilm(result, 'A-cut', { videoDir, round: 'round-1' })
mkdirSync(join(videoDir, 'final'))
const film = join(videoDir, 'final/film-final.mp4')
await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=270x480:rate=30', '-t', '2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', film])
const filmSha = sha(readFileSync(film))
const bytes = statSync(film).size
writeFileSync(join(videoDir, 'final/film-final.json'), JSON.stringify({ file: 'film-final.mp4', round: 'round-1', variant: 'A-cut', quality: 'final', seconds: 2, bytes, size: [270, 480], lufs: null, hyperframes: '0.8.231', hyperframesFrom: 'brief.md', music: null, musicLine: '', missing: plan.missing, stills: [], stamp: filmStamp(plan, videoDir), pictures: {}, created: '2026-12-09T10:00:00.000Z', took: 1 }))
board = await build()
const record = cut(board).film.renders.final
assert.deepEqual([record.src, record.bytes, record.stale], ['final/film-final.mp4', bytes, false], 'the build reads the render, its size, and finds it made from the board as it is')
const NAME = 'film-A-cut-final.mp4'

// From the file with no studio: Chrome saves no file a page opened from a file links to, so the page
// shows where the film is, with its path to copy, and stays where it is. A suite run before this one
// may have set a studio up, which the build's studio.js names.
rmSync(join(videoDir, 'studio.js'), { force: true })
const offline = await open()
assert.equal(await offline.evaluate(() => studioKnown()), false)
await offline.click('.film-download')
await offline.waitForSelector('.film-path')
assert.equal(offline.url().split('#')[0], fileUrl, 'the board stays on screen')
assert.equal(await offline.locator('.film-path-file').innerText(), film)
assert.match(await offline.locator('.film-path p').innerText(), /^Chrome can't save the film from a board opened as a file while the studio is off\./)
await shoot(offline, 'film-save-path-desktop-light.png')
await offline.context().close()
ok('from the file with no studio: the board stays, and the film\'s path shows with Copy path')

// ---- The studio server on this Mac.
const studio = await startStudio({ PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none' })
const token = readToken()
const lab = readLabs().find(item => item.dir === realpathSync(videoDir))
servedUrl = `http://127.0.0.1:${studio.port}/${token}/${lab.id}/round-1.html`

// From the file, through the studio server: the film saved, its bytes the film's.
const fromFile = await open()
await fromFile.waitForFunction(() => studioKnown(), null, { timeout: 15000 })
assert.deepEqual(await saved(fromFile, () => fromFile.click('.film-download')), { name: NAME, sha: filmSha })
assert.equal(fromFile.url().split('#')[0], fileUrl)
await fromFile.waitForFunction(() => /^Downloaded /.test(document.getElementById('toast')?.textContent ?? ''))
// From the Download menu in the Board view, the same.
await fromFile.click('.board-views [data-view="board"]')
await fromFile.click('#download-more')
assert.deepEqual(await menuRow(fromFile), { hidden: false, text: 'Film (MP4)', shown: true })
assert.deepEqual(await saved(fromFile, () => fromFile.click('#download-film')), { name: NAME, sha: filmSha })
await fromFile.context().close()
ok('from the file in Chromium: Download film and the Download menu\'s Film (MP4), in the Board view too, save the film through the studio server, its bytes the film\'s')

// Through the server: Download film saves it, sent as an attachment.
for (const colorScheme of ['light', 'dark']) {
  const page = await open({ colorScheme, served: true })
  await page.evaluate(() => new Promise(done => document.querySelector('.film-video').readyState >= 2 ? done() : document.querySelector('.film-video').addEventListener('loadeddata', done, { once: true })))
  const view = await page.evaluate(() => ({
    facts: document.querySelector('.film-facts').textContent,
    save: document.querySelector('.film-download').textContent,
    primary: document.querySelectorAll('.film-view .primary').length,
    again: document.querySelector('.film-again').textContent,
    stale: document.querySelectorAll('.film-stale').length,
    wide: document.documentElement.scrollWidth <= innerWidth,
    above: document.querySelector('.film-download').getBoundingClientRect().bottom <= innerHeight,
  }))
  assert.deepEqual(view, { facts: `Final · MP4 · 2 s · 270 × 480 · ${(bytes / 1e6).toFixed(1)} MB`, save: 'Download film', primary: 1, again: 'Render again', stale: 0, wide: true, above: true })
  await shoot(page, `film-save-desktop-${colorScheme}.png`)
  if (colorScheme === 'light') {
    assert.deepEqual(await saved(page, () => page.click('.film-download')), { name: NAME, sha: filmSha })
    await page.click('.board-views [data-view="script"]')
    await page.click('#download-more')
    await shoot(page, 'film-save-menu-desktop-light.png')
    assert.deepEqual(await saved(page, () => page.click('#download-film')), { name: NAME, sha: filmSha })
  }
  await page.context().close()
}
ok('through the studio server: Download film, the one primary action, above the fold with its facts in one line, and the Download menu from the Script view save the film, its bytes the film\'s')

// On a phone that can share files: the share sheet gets the film, its bytes the film's; when the tap is
// too long ago it waits as Save film for one more; the More menu offers it from any view.
for (const colorScheme of ['light', 'dark']) {
  const phone = await open({ colorScheme, options: PHONE, served: true, share: { refuse: colorScheme === 'dark' } })
  assert.equal(await phone.evaluate(() => filmSaveWay()), 'share')
  const fit = await phone.evaluate(() => ({
    wide: document.documentElement.scrollWidth <= innerWidth,
    targets: [...document.querySelectorAll('.film-download, .film-again, .film-other')].map(node => Math.round(node.getBoundingClientRect().height)),
    above: document.querySelector('.film-download').getBoundingClientRect().bottom <= document.getElementById('phone-bar').getBoundingClientRect().top,
  }))
  assert.ok(fit.wide, `phone ${colorScheme}: nothing wider than the screen`)
  assert.ok(fit.targets.every(height => height >= 44), `44 px targets: ${fit.targets}`)
  assert.ok(fit.above, 'Download film shows without scrolling')
  await shoot(phone, `film-save-phone-${colorScheme}.png`)
  await phone.tap('.film-download')
  if (colorScheme === 'dark') {
    await phone.waitForFunction(() => document.querySelector('.film-download')?.textContent === 'Save film')
    assert.equal(await phone.locator('.film-ready').innerText(), 'Ready. Tap Save film to keep it in Photos or Files.')
    await shoot(phone, 'film-save-ready-phone-dark.png')
    await phone.tap('.film-download')
  }
  await phone.waitForFunction(() => window.shared.length === 1)
  assert.deepEqual(await phone.evaluate(() => window.shared), [{ name: NAME, type: 'video/mp4', sha: filmSha }])
  await phone.waitForFunction(() => document.querySelector('.film-download')?.textContent === 'Download film')
  await phone.click('.board-views [data-view="board"]')
  await phone.tap('#more-button')
  assert.equal(await phone.locator('#more-film').isVisible(), true)
  await phone.tap('#more-film')
  await phone.waitForFunction(() => window.shared.length === 2)
  assert.deepEqual(await phone.evaluate(() => [window.shared[1].sha, document.body.dataset.boardView]), [filmSha, 'export'])
  await phone.context().close()
}
// On a phone with no share sheet: the film comes as an attachment to save, as Safari keeps it in Files.
const plainPhone = await open({ options: PHONE, served: true })
assert.equal(await plainPhone.evaluate(() => filmSaveWay()), 'link')
assert.deepEqual(await saved(plainPhone, () => plainPhone.tap('.film-download')), { name: NAME, sha: filmSha })
await plainPhone.context().close()
ok('on a phone at 390 x 844, light and dark: the share sheet gets the film, its bytes the film\'s, from Download film and the More menu, and waits as Save film when the tap is too long ago; with no share sheet it saves as an attachment')

// The server's headers: ?download=<name> sends a media file as an attachment, a plain request plays
// it; the file route hands a file page the film on 127.0.0.1 with the lab's key and Origin null alone.
function get(path, headers = {}) {
  return new Promise((done, fail) => {
    const asking = request({ host: '127.0.0.1', port: studio.port, path, headers }, (response) => {
      const parts = []
      response.on('data', chunk => parts.push(chunk))
      response.on('end', () => done({ status: response.statusCode, disposition: response.headers['content-disposition'] ?? null, origin: response.headers['access-control-allow-origin'] ?? null, sha: sha(Buffer.concat(parts)) }))
    })
    asking.on('error', fail)
    asking.end()
  })
}
const served = `/${token}/${lab.id}/final/film-final.mp4`
assert.deepEqual(await get(`${served}?download=${NAME}`), { status: 200, disposition: `attachment; filename="${NAME}"`, origin: null, sha: filmSha })
assert.equal((await get(served)).disposition, null, 'the film plays where no download is asked')
for (const name of ['film.png', 'a"b.mp4', '../x.mp4']) assert.equal((await get(`${served}?download=${encodeURIComponent(name)}`)).disposition, null, name)
const key = encodeURIComponent(fileKey(token, lab.id))
assert.deepEqual(await get(`/file/${lab.id}/film/final?key=${key}`, { Origin: 'null' }), { status: 200, disposition: 'attachment; filename="film-final.mp4"', origin: 'null', sha: filmSha })
assert.equal((await get(`/file/${lab.id}/film/final?key=${key}`)).status, 403, 'a file page alone, with Origin null')
assert.equal((await get(`/file/${lab.id}/film/final?key=wrong`, { Origin: 'null' })).status, 404)
assert.equal((await get(`/file/${lab.id}/film/draft?key=${key}`, { Origin: 'null' })).status, 404, 'no draft rendered')
assert.equal((await get(`/file/${lab.id}/film/look?key=${key}`, { Origin: 'null' })).status, 404)
ok('the server: ?download=<name> sends the film as an attachment and nothing else does; the file route gives the film to a file page alone, with the lab\'s key')

// ---- The board changes since the render: a clip for the first shot. The note says so quietly next to
// the button, with Render again, and Download still saves the film.
mkdirSync(join(videoDir, 'clips'))
await ffmpeg(['-f', 'lavfi', '-i', 'color=c=0x4f6d8a:size=270x480:rate=30', '-t', '3', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(videoDir, 'clips/open-clip-1.mp4')])
writeFileSync(join(videoDir, 'clips/open-clip-1.json'), JSON.stringify({ file: 'open-clip-1.mp4', round: 'round-1', shot: 'open', label: 'A-cut--open', model: 'bytedance/seedance-2.0/image-to-video', name: 'Seedance 2.0', seconds: 3, prompt: board.shots['A-cut--open'].prompts.motion, start: { kind: 'still' }, estimate: 0, created: '2026-12-09T11:00:00.000Z' }))
board = await build()
assert.equal(cut(board).film.renders.final.stale, true, 'a new clip makes the render stale')
for (const [size, options] of [['desktop', DESKTOP], ['phone', PHONE]]) {
  const page = await open({ options, served: true })
  const note = await page.evaluate(() => {
    const save = document.querySelector('.film-save')
    return { stale: save.querySelector('.film-stale')?.textContent, again: save.querySelector('.film-again')?.textContent, enabled: !save.querySelector('.film-again').disabled }
  })
  assert.deepEqual(note, { stale: 'Made before your last changes.', again: 'Render again', enabled: true })
  if (size === 'desktop') assert.deepEqual(await saved(page, () => page.click('.film-download')), { name: NAME, sha: filmSha }, 'the stale film still downloads')
  await shoot(page, `film-save-stale-${size}-light.png`)
  await page.context().close()
}
ok('made before the board\'s last changes: a quiet note next to Download film, Render again beside it, and the download not blocked')

// The studio named in studio.js but off: the page shows the path, as with no studio.
await studio.stop()
const stopped = await open()
await stopped.waitForFunction(() => studioKnown(), null, { timeout: 15000 })
await stopped.click('.film-download')
await stopped.waitForSelector('.film-path', { timeout: 15000 })
assert.equal(await stopped.locator('.film-path-file').innerText(), film)
await stopped.context().close()
ok('from the file with the studio named but off: the film\'s path, as with no studio')

await browser.close()
assert.deepEqual(errors, [], 'no page errors and no request off this computer')
console.log('film save checks passed')
