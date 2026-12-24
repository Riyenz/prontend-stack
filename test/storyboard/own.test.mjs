// Real footage in a storyboard: videos and photos made here with ffmpeg as phones save them (HEVC in a
// .mov, HDR, sideways, 60 fps, no sound, a HEIC photo, one turned by its EXIF), each made a take of a shot
// at the film's size; the seconds and the frame chosen, a shot that got longer, the film's plan, its check
// and the export. Then the studio, on the studio server with mock CLIs, at 1280 x 800 and 390 x 844: a file
// dropped on a shot and one chosen, its progress, the takes, the large view, Trim and move, the sound
// switch, what to film, free clips from a stand-in for Pexels with its key saved on the Mac alone, and what
// Make all, the prices and the counts leave out. No real person or place is in a file, no stock service is
// asked and nothing is spent. storyboard.test.mjs runs it.
// Run: node test/storyboard/own.test.mjs [folder for screenshots]
import '../fake-env.mjs'
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isDeepStrictEqual, promisify } from 'node:util'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { addPiece, startUpload, takeUpload } from '../../skills/design-loop/scripts/upload.mjs'
import { analyseRound } from '../../skills/storyboard/scripts/analyse.mjs'
import { planFilm } from '../../skills/storyboard/scripts/film.mjs'
import { readClips } from '../../skills/storyboard/scripts/media.mjs'
import { addOwn, centredOn, makeOwnTake, probe, readOwn, subjectOf } from '../../skills/storyboard/scripts/own.mjs'
import { studioSandbox, TAILSCALE_IP } from '../design-loop/serve-mocks/studio-server.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const work = mkdtempSync(join(tmpdir(), 'own-test-'))
process.on('exit', () => rmSync(work, { recursive: true, force: true }))
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args])
const media = name => join(work, name)
const near = (value, want, by, what) => assert.ok(Math.abs(value - want) <= by, `${what}: ${value} is about ${want}`)

// ---- Files as phones save them.
const X265 = ['-c:v', 'libx265', '-preset', 'ultrafast', '-x265-params', 'log-level=error', '-tag:v', 'hvc1']
// Sideways on the sensor, HDR, 60 fps, with sound: an iPhone's own. The picture gets lighter by the second.
ffmpeg('-f', 'lavfi', '-t', '8', '-i', 'testsrc2=s=1280x720:r=60,format=yuv420p10le,setparams=color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc', '-f', 'lavfi', '-t', '8', '-i', 'sine=f=330', ...X265, '-pix_fmt', 'yuv420p10le', '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc', '-c:a', 'aac', media('flat.mov'))
ffmpeg('-display_rotation', '90', '-i', media('flat.mov'), '-c', 'copy', media('IMG_0001.mov'))
// Wide and silent, the subject to the right on a plain wall, and shorter than most shots.
ffmpeg('-f', 'lavfi', '-t', '2', '-i', 'color=0xd8d2c4:s=1280x720:r=24,drawbox=x=900:y=240:w=200:h=300:color=0xb03020:t=fill', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', media('wide.mp4'))
ffmpeg('-f', 'lavfi', '-i', 'color=0x3a6b4f:s=1200x900,drawbox=x=700:y=300:w=200:h=300:color=0xf2e9d8:t=fill', '-frames:v', '1', media('photo.jpg'))
execFileSync('/usr/bin/sips', ['-s', 'format', 'heic', media('photo.jpg'), '--out', media('photo.heic')], { stdio: 'ignore' })
writeFileSync(media('notes.mov'), 'not a video at all')

const lab = media('lab')
mkdirSync(lab)
const SIZE = [1080, 1920]
const where = { shot: 'door', label: 'A--door', round: 'round-1', need: 3, size: SIZE }
const said = []
const phone = await addOwn(lab, { path: media('IMG_0001.mov'), name: 'IMG_0001.mov' }, { say: (text, share) => said.push([text, share]) })
assert.deepEqual([phone.width, phone.height, phone.hdr, phone.sound, phone.photo], [720, 1280, true, true, false], 'the right way up')
near(phone.seconds, 8, 0.1, 'its length')
assert.ok(said.length > 1 && said.every(([, share], index) => !index || share >= said[index - 1][1]), 'how far it is only grows')
assert.ok(readFileSync(join(lab, 'own', phone.file)).equals(readFileSync(media('IMG_0001.mov'))), 'the file as it came is kept')
const first = await makeOwnTake(lab, phone, where)
const inFilm = await probe(join(lab, 'clips', first.file))
assert.deepEqual([inFilm.width, inFilm.height, inFilm.hdr, inFilm.sound], [...SIZE, false, false], 'at the film\'s size, in its colours, silent at first')
near(inFilm.seconds, 3, 0.05, 'as long as the shot')
near(first.own.from, 2.5, 0.05, 'from the middle')
assert.deepEqual([first.file, first.name, first.cost, first.own.hasSound, readClips(lab).get('door').length], ['door-clip-1.mp4', 'Your clip', 0, true, 1])
const rate = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=r_frame_rate,codec_name', '-of', 'csv=p=0', join(lab, 'clips', first.file)], { encoding: 'utf8' }).trim()
assert.equal(rate, 'h264,30/1')
// Fitted again: a new cut, and the one before stays for an older round's page.
const second = await makeOwnTake(lab, phone, { ...where, take: first, fit: { from: 6.9, x: 0.5, y: 0, sound: true } })
assert.deepEqual([second.file, second.own.sound, (await probe(join(lab, 'clips', second.file))).sound], ['door-clip-1-fit2.mp4', true, true])
near(second.own.from, phone.seconds - 3, 0.01, 'never past its end')
assert.ok(existsSync(join(lab, 'clips', first.file)) && readClips(lab).get('door').length === 1, 'still one take')
const wide = await addOwn(lab, { path: media('wide.mp4'), name: 'wide.mp4' })
const short = await makeOwnTake(lab, wide, { ...where, fit: null })
assert.deepEqual([short.file, short.seconds, short.own.hasSound], ['door-clip-2.mp4', 2, false], 'a second take, all of a video shorter than the shot')
assert.deepEqual(centredOn({ width: 1280, height: 720, subject: { x: 0.78, y: 0.5 } }, SIZE), { x: 0.91, y: 0.5 }, 'centred on the subject')
assert.deepEqual(centredOn({ width: 1280, height: 720, subject: { x: 0.02, y: 0.5 } }, SIZE), { x: 0, y: 0.5 }, 'as far as the picture goes')
near(wide.subject.x, 0.78, 0.05, 'the subject, to the right')
assert.deepEqual(await subjectOf([media('none.jpg')]), { x: 0.5, y: 0.5 }, 'the middle when this Mac cannot say')
const still = await addOwn(lab, { path: media('photo.heic'), name: 'photo.heic' })
const moving = await makeOwnTake(lab, still, where)
assert.deepEqual([still.photo, still.width, still.height, moving.own.photo], [true, 1200, 900, true])
near((await probe(join(lab, 'clips', moving.file))).seconds, 3, 0.05, 'a photo as long as the shot')
const before = readdirSync(join(lab, 'own')).length
await assert.rejects(addOwn(lab, { path: media('notes.mov'), name: 'notes.mov' }), /could not read that file/)
const stopped = new AbortController()
setTimeout(() => stopped.abort(), 150)
await assert.rejects(addOwn(lab, { path: media('IMG_0001.mov'), name: 'x' }, { signal: stopped.signal }))
assert.equal(readdirSync(join(lab, 'own')).length, before, 'one that fails or is stopped leaves nothing')
ok('convert: HEVC .mov, HDR, sideways, 60 fps, no sound, a HEIC photo: the right way up, h264 30 fps at the film\'s size, silent at first, from the middle and on the subject; the file kept, a fit cuts anew; a file that is no video leaves nothing')

// A photo only where one is asked for; the reel's upload still takes videos alone.
const jpeg = readFileSync(media('photo.jpg'))
const taken = startUpload(lab, { name: 'photo.jpg', size: jpeg.length, photos: true })
assert.ok(addPiece(lab, taken.id, 0, jpeg).done && takeUpload(lab, taken.id).path.endsWith('.jpg'))
const refused = startUpload(lab, { name: 'photo.jpg', size: jpeg.length })
assert.throws(() => addPiece(lab, refused.id, 0, jpeg), /That is not a video\. Choose/)
const text = startUpload(lab, { name: 'a.mov', size: 18, photos: true })
assert.throws(() => addPiece(lab, text.id, 0, readFileSync(media('notes.mov'))), /not a video or a photo/)
ok('upload: a photo where one is asked for, by its first bytes')

assert.doesNotMatch(readFileSync(join(skills, 'design-loop/scripts/own.css'), 'utf8'), /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklch\(/i, 'the studio\'s own colours alone')

// ---- A stand-in for Pexels: a search, two clips and their files; the key it takes is stock-key-1234.
const STOCK_KEY = 'stock-key-1234567890'
const asked = []
ffmpeg('-f', 'lavfi', '-t', '6', '-i', 'testsrc2=s=720x1280:r=25', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', media('stock.mp4'))
const pexels = createServer((question, answer) => {
  const url = new URL(question.url, 'http://x')
  if (url.pathname === '/stock.mp4' || url.pathname === '/photo.jpg') {
    const bytes = readFileSync(media(url.pathname.slice(1)))
    answer.writeHead(200, { 'Content-Type': url.pathname === '/stock.mp4' ? 'video/mp4' : 'image/jpeg', 'Content-Length': bytes.length })
    return answer.end(bytes)
  }
  asked.push({ path: url.pathname, ...Object.fromEntries(url.searchParams), key: question.headers.authorization, agent: question.headers['user-agent'] })
  const json = (status, value) => {
    answer.writeHead(status, { 'Content-Type': 'application/json' })
    answer.end(JSON.stringify(value))
  }
  if (question.headers.authorization !== STOCK_KEY) return json(401, { error: 'no' })
  const at = `http://127.0.0.1:${pexels.address().port}`
  const video = (id, seconds, more = {}) => ({ id, duration: seconds, url: `${at}/video/${id}/`, image: `${at}/photo.jpg`, user: { name: `Maker ${id}`, url: `${at}/@maker` }, video_files: [[2160, 3840], [1080, 1920], [360, 640]].map(([width, height], index) => ({ id: index, file_type: 'video/mp4', width, height, link: `${at}/stock.mp4?w=${width}` })), ...more })
  if (/nothing/.test(url.searchParams.get('query'))) return json(200, { videos: [] })
  // The last names a file elsewhere, which the studio never fetches.
  return json(200, { videos: [video(1, 6), video(2, 2), video(3, 400), video(4, 9, { video_files: [{ file_type: 'video/mp4', width: 1080, height: 1920, link: 'https://files.example.com/x.mp4' }] })] })
})
await new Promise(done => pexels.listen(0, '127.0.0.1', done))

// ---- The board: 5 shots at 1080 x 1920, every one approved, so the round is at Make.
const sandbox = await studioSandbox()
const env = { ...sandbox.env, PATH: `${sandbox.env.PATH}:${process.env.PATH}`, PRONTEND_STOCK_BASE: `http://127.0.0.1:${pexels.address().port}` }
const repo = join(sandbox.root, 'repo')
const exec = promisify(execFile)
const node = (file, args, options) => exec(process.execPath, [join(skills, file), ...args], { encoding: 'utf8', cwd: repo, env, maxBuffer: 1 << 26, ...options }).then(({ stdout, stderr }) => ({ code: 0, out: stdout + stderr }), error => ({ code: error.code, out: `${error.stdout}${error.stderr}` }))
const labOf = size => join(repo, `.storyboard/own-${size}`)
const ROUND = 'round-2'
for (const size of ['desktop', 'phone']) {
  const dir = labOf(size)
  cpSync(join(here, 'beats'), dir, { recursive: true })
  rmSync(join(dir, 'round-1'), { recursive: true })
  const file = join(dir, ROUND, 'A-water.board.json')
  const board = JSON.parse(readFileSync(file, 'utf8'))
  for (const shot of board.shots) shot.approved = true
  // The third shot goes on from the second's last frame, and the last is searched by the board's own words.
  Object.assign(board.shots.find(shot => shot.id === 'remind'), { continues: true })
  board.shots.find(shot => shot.id === 'end').stock = 'watering plants at home'
  writeFileSync(file, JSON.stringify(board, null, 2))
  const built = await node('storyboard/scripts/round.mjs', [join(dir, ROUND)])
  assert.equal(built.code, 0, built.out)
}
const boardOf = dir => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(dir, `${ROUND}.html`), 'utf8'))[1])

// ---- From the command line, as the agent does it.
const cli = labOf('phone')
const add = await node('storyboard/scripts/own-clip.mjs', [cli, '--round', '2', '--shot', 'A-water--logo', '--file', media('IMG_0001.mov')])
assert.equal(add.code, 0, add.out)
let built = boardOf(cli)
const logo = built.shots['A-water--logo']
assert.deepEqual([logo.clipChosen, logo.clips[0].name, logo.clips[0].own.name, built.spent], ['logo-clip-1.mp4', 'Your clip', 'IMG_0001.mov', 0])
const guarded = await node('storyboard/scripts/clip.mjs', [cli, '--round', '2', '--shot', 'A-water--remind'])
assert.ok(guarded.code && /real footage, which never goes to a model by itself/.test(guarded.out), guarded.out)
const fitted = await node('storyboard/scripts/own-clip.mjs', [cli, '--round', '2', '--shot', 'A-water--logo', '--take', 'logo-clip-1.mp4', '--from', '1', '--sound', 'on'])
assert.equal(fitted.code, 0, fitted.out)
// The shot gets longer, as once its voice is made: the take is cut again from the same second.
const boardFile = join(cli, ROUND, 'A-water.board.json')
const longer = JSON.parse(readFileSync(boardFile, 'utf8'))
const wasLong = longer.shots.find(shot => shot.id === 'logo').duration
longer.shots.find(shot => shot.id === 'logo').duration = wasLong + 2
writeFileSync(boardFile, JSON.stringify(longer, null, 2))
assert.equal((await node('storyboard/scripts/round.mjs', [join(cli, ROUND)])).code, 0)
built = boardOf(cli)
const [grown] = built.shots['A-water--logo'].clips
assert.deepEqual([built.shots['A-water--logo'].clipChosen, grown.own.from, grown.own.sound], ['logo-clip-1-fit3.mp4', 1, true])
assert.ok(grown.seconds >= wasLong + 2 - 0.01, `${grown.seconds}`)
const browser = await launchChromium()
const result = await analyseRound(join(cli, ROUND), browser)
const plan = planFilm(result, 'A-water', { videoDir: cli, round: ROUND })
assert.deepEqual(plan.shots.map(shot => [shot.source.type, Boolean(shot.sound)]), [['sketch', false], ['clip', true], ['sketch', false], ['sketch', false], ['sketch', false]], 'the film plays it, with its sound once that is on')
const exported = await node('storyboard/scripts/export.mjs', [join(cli, ROUND), 'A-water'])
assert.equal(exported.code, 0, exported.out)
const shotsMd = readFileSync(join(cli, 'final/shots.md'), 'utf8').split('\n## ').find(part => part.startsWith('2.'))
assert.match(shotsMd, /Real footage, no model\n\nclips\/logo-clip-1-fit3\.mp4, filmed by the user: seconds 1–[\d.]+ of IMG_0001\.mov, with its own sound\. The whole file: own\/[0-9a-f]{12}\.mov\./)
assert.doesNotMatch(shotsMd, /video model/)
const none = await node('storyboard/scripts/clip.mjs', [cli, '--round', '2', '--shot', 'A-water--logo', '--use', 'none'])
assert.equal(none.code, 0, none.out)
assert.deepEqual([boardOf(cli).shots['A-water--logo'].clipChosen, boardOf(cli).shots['A-water--logo'].clips.length], [null, 1], 'not used, and still there')
ok('board: own-clip.mjs adds and fits, a longer shot cuts it again, the film and the export take it as a clip, clip.mjs never sends its last frame unasked, --use none leaves it out')
rmSync(join(cli, 'clips'), { recursive: true })
assert.equal((await node('storyboard/scripts/round.mjs', [join(cli, ROUND)])).code, 0)

// ---- The studio.
const started = await node('design-loop/scripts/serve.mjs', ['start'])
assert.equal(started.code, 0, started.out)
const labs = JSON.parse(readFileSync(join(sandbox.cache, 'labs.json'), 'utf8')).labs
const baseOf = dir => `http://127.0.0.1:${sandbox.port}/${sandbox.token()}/${Object.keys(labs).find(id => labs[id].dir === dir)}/`
const errors = []
process.on('exit', () => { if (process.exitCode) console.error('Page errors:', errors) })
const DESKTOP = { viewport: { width: 1280, height: 800 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(url, options, mac = true) {
  const context = await browser.newContext(options)
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  page.on('pageerror', error => errors.push(error.message))
  // A phone's page is told it is not on the Mac, as over Tailscale.
  if (!mac) {
    await page.route(/\/inbox\.js/, async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('"mac":true', '"mac":false') })
    })
  }
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const shoot = async (page, name) => {
  if (!shotsDir) return
  await page.waitForTimeout(350)
  await page.screenshot({ path: join(shotsDir, `${name}.png`) })
}
const label = id => `A-water--${id}`
const cell = (page, id, kind = 'clip') => page.locator(`.make-row[data-shot="${label(id)}"] .make-cell[data-kind="${kind}"]`)
const link = (page, id, name) => cell(page, id).locator('.own-links button', { hasText: name })
const post = (dir, path, body, host) => new Promise((done, fail) => {
  const url = new URL(baseOf(dir) + 'api/' + path)
  const asking = request({ host: host ? '::1' : '127.0.0.1', port: sandbox.port, path: url.pathname, method: 'POST', headers: { Host: `${host ?? '127.0.0.1'}:${sandbox.port}` } }, (response) => {
    let text = ''
    response.on('data', (chunk) => { text += chunk })
    response.on('end', () => done({ status: response.statusCode, text }))
  })
  asking.on('error', fail)
  asking.end(JSON.stringify(body))
})
// Nothing wider than the page, and on a phone nothing to press smaller than 44 px.
async function fits(page, what) {
  const found = await page.evaluate(() => {
    const view = document.getElementById('own-view')
    const root = view.open ? view : document.getElementById('make-view')
    return {
      wide: document.documentElement.scrollWidth > innerWidth || root.scrollWidth > root.clientWidth,
      small: innerWidth > 700 ? [] : [...root.querySelectorAll(view.open ? 'button, input:not([hidden]):not([type="checkbox"]), .own-sound' : '.own-links button, .own-progress button')].filter(node => node.checkVisibility() && !node.closest('.own-hint') && !node.classList.contains('atlas-eye') && node.getBoundingClientRect().height < 43.5).map(node => node.innerText || node.className),
    }
  })
  assert.deepEqual(found, { wide: false, small: [] }, what)
}
const drop = (page, selector, file, name) => page.evaluate(async ([selector, bytes, name]) => {
  const data = new DataTransfer()
  data.items.add(new File([Uint8Array.from(atob(bytes), char => char.charCodeAt(0))], name))
  const target = document.querySelector(selector)
  for (const type of ['dragover', 'drop']) target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }))
}, [selector, readFileSync(file).toString('base64'), name])
const counts = page => page.evaluate(() => {
  const left = leftToMake()
  return { clips: left.clips.map(shot => shot.id), pictures: left.pictures.map(shot => shot.id), made: left.made, all: makeAllItems().filter(item => item.kind === 'clip').map(item => item.label.split('--')[1]), cost: Math.round(left.cost * 1000) / 1000 }
})
const played = (page, id, file) => page.waitForFunction(([label, file]) => BOARD.shots[label].clipChosen === file, [label(id), file])

async function walk(size, options, mac) {
  const dir = labOf(size)
  const page = await open(baseOf(dir) + `${ROUND}.html`, options, mac)
  assert.equal(await page.evaluate(() => boardView), 'make')
  const start = await counts(page)
  assert.deepEqual([start.made, start.clips.length], [0, 5])
  await fits(page, `${size}: Make`)
  await shoot(page, `${size}-1-make`)

  // What to film.
  await link(page, 'hook', 'Film this yourself').click()
  const guide = await page.locator('.own-list').innerText()
  assert.match(guide, /What happens\s+Mia finds her fern dry and brown\.\s+Hold the phone\s+Upright\. Show the person from the waist up\.\s+Hold it at eye level\.\s+Walk slowly closer while you film\.\s+How long\s+Film about \d+ seconds\. The shot uses 3 s; you choose which after\./)
  assert.match(guide, /Sound\s+It doesn't matter: the narrator talks over this shot\./)
  await fits(page, `${size}: what to film`)
  await shoot(page, `${size}-2-film-this`)

  // The key, on the Mac alone.
  await page.locator('[data-own-tab="stock"]').click()
  if (mac) {
    await page.locator('.own-key input').fill('wrong-key-1234')
    await page.locator('.own-key .button').click()
    await page.locator('.own-key .atlas-message', { hasText: 'didn\'t accept this key' }).waitFor()
    await shoot(page, `${size}-3-stock-key`)
    await page.locator('.own-key input').fill(STOCK_KEY)
    await page.locator('.own-key .button').click()
  }
  else {
    await page.locator('.own-line', { hasText: 'open the studio on your Mac and save a free Pexels key' }).waitFor()
    await shoot(page, `${size}-3-stock-off`)
    assert.equal(await page.locator('.own-key').count(), 0)
    const away = await post(dir, 'stock/key', { key: STOCK_KEY }, TAILSCALE_IP)
    assert.deepEqual([away.status, JSON.parse(away.text).error], [403, 'Save the key on your Mac.'])
    assert.deepEqual(JSON.parse((await post(dir, 'stock/key', { key: STOCK_KEY })).text), { key: 'saved', ending: STOCK_KEY.slice(-4) })
    await page.keyboard.press('Escape')
    await page.reload()
    await page.waitForSelector('body[data-ready="true"]')
    await link(page, 'hook', 'Find a free clip').click()
  }
  await page.locator('.own-card').first().waitFor()
  assert.equal(await page.locator('.own-card').count(), 2, 'not the one of 400 s, nor the one kept elsewhere')
  const query = asked.filter(each => each.per_page !== '1').at(-1)
  assert.deepEqual([query.query, query.orientation, query.key], ['finds fern dry brown', 'portrait', STOCK_KEY], 'plain words, no name of a person')
  assert.doesNotMatch(JSON.stringify(asked), /own-desktop|own-phone|Leafy|storyboard/i)
  await page.locator('.own-still').first().click()
  await page.waitForFunction(() => document.querySelector('.own-still video')?.muted)
  await fits(page, `${size}: free clips`)
  await shoot(page, `${size}-4-stock`)
  await page.locator('.own-use').first().click()
  await played(page, 'hook', 'hook-clip-1.mp4')
  assert.equal(await cell(page, 'hook').locator('.make-made-by').innerText(), 'Pexels · Maker 1')
  const { stock } = readClips(dir).get('hook')[0]
  assert.deepEqual([stock.source, stock.author, stock.licence, stock.licencePage, /\/video\/1\/$/.test(stock.page)], ['Pexels', 'Maker 1', 'Pexels License', 'https://www.pexels.com/license/', true])

  // The owner's file: dropped on the row on the Mac, chosen on the phone.
  if (mac) await drop(page, `.make-row[data-shot="${label('logo')}"]`, media('IMG_0001.mov'), 'IMG_0001.mov')
  else {
    await link(page, 'logo', 'Film this yourself').click()
    await page.locator('#own-pick').setInputFiles(media('IMG_0001.mov'))
  }
  await cell(page, 'logo').locator('.own-progress').waitFor()
  assert.equal(await page.locator('#own-view').evaluate(view => view.open), false, 'the page goes on')
  const during = await counts(page)
  assert.ok(!during.clips.includes('logo') && !during.all.includes('logo') && during.made === 1, 'nothing makes a clip meanwhile')
  await page.waitForFunction(() => /ready|subject|Fitting/.test(document.querySelector('.own-progress')?.innerText))
  await fits(page, `${size}: adding`)
  await shoot(page, `${size}-5-adding`)
  await played(page, 'logo', 'logo-clip-1.mp4')

  // It counts as made, asks for no picture, and the shot that goes on from it is left to the owner.
  const after = await counts(page)
  assert.deepEqual([after.made, after.clips, after.all], [2, ['remind', 'water', 'end'], ['water', 'end']])
  assert.ok(!after.pictures.includes('logo') && !after.pictures.includes('hook') && after.cost < start.cost, JSON.stringify([start, after]))
  assert.match(await cell(page, 'logo', 'picture').innerText(), /Not needed/)
  assert.equal(await cell(page, 'logo').locator('.board-main').count(), 0, 'no price on it')
  assert.match(await cell(page, 'remind', 'picture').innerText(), /Starts where shot 2 ends/)
  assert.match(await cell(page, 'remind').innerText(), /Shot 2 is real footage\. Its last picture would go to the video model\./)
  assert.equal(await cell(page, 'remind').locator('.board-main').count(), 1, 'a press on it alone makes it')
  await fits(page, `${size}: added`)
  await cell(page, 'logo').scrollIntoViewIfNeeded()
  await shoot(page, `${size}-6-added`)

  // Large, as any take.
  await cell(page, 'logo').locator('.make-poster').click()
  assert.equal(await page.locator('.large-about').innerText(), 'Clip 1 · Your clip')
  await shoot(page, `${size}-7-large`)
  await page.keyboard.press('Escape')

  // Which seconds, and where the frame sits.
  await link(page, 'logo', 'Trim and move').click()
  const slider = page.locator('.own-window')
  const strip = await page.locator('.own-strip').boundingBox()
  const from = await slider.boundingBox()
  await page.waitForFunction(() => document.querySelector('.own-media')?.readyState >= 2)
  await page.mouse.move(from.x + from.width / 2, from.y + 20)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + strip.width / 8, from.y + 20, { steps: 4 })
  await page.mouse.up()
  const dragged = Number(await slider.getAttribute('aria-valuenow'))
  near(dragged, readClips(dir).get('logo')[0].own.from + phone.seconds / 8, 0.15, 'an eighth along')
  await slider.focus()
  await page.keyboard.press('ArrowRight')
  near(Number(await slider.getAttribute('aria-valuenow')), dragged + 0.1, 0.06, 'a tenth by key')
  assert.equal(await page.evaluate(() => document.querySelector('.own-media').muted), true)
  await page.locator('.own-sound input').check()
  await fits(page, `${size}: fit`)
  await shoot(page, `${size}-8-fit`)
  await page.locator('.own-keep').click()
  await played(page, 'logo', 'logo-clip-1-fit2.mp4')
  const kept = readClips(dir).get('logo')[0].own
  near(kept.from, dragged + 0.1, 0.06, 'kept')
  assert.equal(kept.sound, true)

  // A wide picture moves sideways in the tall frame.
  await cell(page, 'water').scrollIntoViewIfNeeded()
  await link(page, 'water', 'Film this yourself').click()
  await page.locator('#own-pick').setInputFiles(media('wide.mp4'))
  await played(page, 'water', 'water-clip-1.mp4')
  await link(page, 'water', 'Trim and move').click()
  await page.waitForFunction(() => document.querySelector('.own-box')?.dataset.moves === 'true')
  assert.match(await page.locator('.own-side').innerText(), /Your video is shorter than the shot/)
  assert.equal(await page.locator('.own-sound').count(), 0, 'no switch for a video with no sound')
  await shoot(page, `${size}-9-wide`)
  const x = () => page.locator('.own-media').evaluate(media => parseFloat(media.style.objectPosition))
  const at = await x()
  const box = await page.locator('.own-box').boundingBox()
  await page.mouse.move(box.x + 60, box.y + 60)
  await page.mouse.down()
  await page.mouse.move(box.x + 120, box.y + 60, { steps: 3 })
  await page.mouse.up()
  assert.ok(await x() < at, 'the picture follows the finger')
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(() => BOARD.shots['A-water--water'].clipChosen), 'water-clip-1.mp4', 'Close keeps it as it was')

  // Not used after all; and a file that is no video says so.
  await link(page, 'water', 'Don\'t use it').click()
  await page.waitForFunction(() => leftToMake().clips.some(shot => shot.id === 'water'))
  await page.waitForFunction(() => /Yours stays in its takes/.test(document.getElementById('toast').textContent))
  assert.equal(await cell(page, 'water').locator('.make-poster').count(), 1)
  await link(page, 'end', 'Film this yourself').click()
  await page.locator('#own-pick').setInputFiles(media('notes.mov'))
  await cell(page, 'end').locator('.own-problem', { hasText: 'not a video or a photo' }).waitFor()

  // The shot panel says the same, and the animatic plays it.
  await page.evaluate(() => openShotMake('A-water--logo'))
  await page.locator('.board-step[data-own] .own-links button', { hasText: 'Trim and move' }).waitFor()
  assert.match(await page.locator('body').innerText(), /Filmed look · your clip/)
  await shoot(page, `${size}-10-panel`)

  // Stop: nothing is added. A file dropped on the open dialog goes to its shot.
  if (mac) {
    await page.evaluate(() => openOwn('A-water--end', 'film', ''))
    await drop(page, '#own-view', media('IMG_0001.mov'), 'IMG_0001.mov')
    await cell(page, 'end').locator('.own-progress button').click()
    await cell(page, 'end').locator('.own-progress').waitFor({ state: 'detached' })
    assert.equal(await page.evaluate(() => BOARD.shots['A-water--end'].clips.length), 0)
  }

  // As built, once the builds in line are through, and none of the files as they came is served.
  const now = await page.evaluate(() => Object.fromEntries(Object.values(BOARD.shots).map(shot => [shot.id, shot.clipChosen])))
  const inFile = () => Object.fromEntries(Object.values(boardOf(dir).shots).map(shot => [shot.id, shot.clipChosen]))
  for (const until = Date.now() + 90000; !isDeepStrictEqual(inFile(), now) && Date.now() < until;) await new Promise(done => setTimeout(done, 500))
  assert.deepEqual(inFile(), now)
  const file = readOwn(dir, kept.id)
  const got = path => page.evaluate(path => fetch(path).then(response => response.status), path)
  assert.deepEqual([await got(`own/${file.id}-view.mp4`), await got(`own/${file.file}`), await got(`own/${file.id}.json`)], [200, 404, 404])
  assert.deepEqual(readdirSync(join(dir, 'uploads')), [], 'nothing left over')
  await page.context().close()
}
await walk('desktop', DESKTOP, true)
ok('studio at 1280 x 800: what to film, the key, free clips, a file dropped on a shot, its progress, the takes, the large view, Trim and move, the sound switch, not using it, the counts and prices')
// The phone starts with no key again.
assert.equal((await post(labOf('desktop'), 'stock/remove', {})).status, 200)
await walk('phone', PHONE, false)
ok('studio at 390 x 844: the same, the key saved on the Mac alone, every target 44 px')
assert.deepEqual(errors, [], 'no page errors')
assert.doesNotMatch(readFileSync(join(sandbox.root, 'security/runs.jsonl'), 'utf8').split('\n').filter(line => line.includes('"args"')).map(line => JSON.stringify(JSON.parse(line).args)).join(), new RegExp(STOCK_KEY), 'the key is never in a command line')
await browser.close()
await node('design-loop/scripts/serve.mjs', ['stop', '--anyway'])
pexels.closeAllConnections()
pexels.close()
