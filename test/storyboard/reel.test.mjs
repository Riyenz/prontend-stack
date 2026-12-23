// Start from a video you like: the study of videos made here with ffmpeg and say (cut, talking, with no
// one talking, in Taglish, silent, HEVC from an iPhone, over 3 minutes), a link through a stand-in for
// yt-dlp that works and one that is refused, what the agent writes down, and that nothing of the video
// gets into an idea. Then the studio, on the studio server with mock CLIs: the Idea step's two tabs, a
// video dropped or chosen and sent in pieces, one lost on the way, a link that can't be read with the
// drop place under it, stop, what was learned with a line turned off, and Make 3 ideas like this, on a
// desktop and at 390 x 844, and from the file. No real site is asked, no real reel is here and nothing
// is spent. storyboard.test.mjs runs it.
// Run: node test/storyboard/reel.test.mjs [folder for screenshots]
import '../fake-env.mjs'
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { queuedNotes } from '../../skills/design-loop/scripts/listen.mjs'
import { addPiece, PIECE_BYTES, sniffVideo, startUpload, takeUpload } from '../../skills/design-loop/scripts/upload.mjs'
import { CANT_READ, publicLink } from '../../skills/storyboard/scripts/reel-link.mjs'
import { isSpeech, stillTimes } from '../../skills/storyboard/scripts/reel-study.mjs'
import { checkLearned, copiedWords, fromReel, reelShown } from '../../skills/storyboard/scripts/reels.mjs'
import { localSpeech } from '../../skills/storyboard/scripts/take.mjs'
import { studioSandbox } from '../design-loop/serve-mocks/studio-server.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const work = mkdtempSync(join(tmpdir(), 'reel-test-'))
process.on('exit', () => rmSync(work, { recursive: true, force: true }))

// ---- The videos.
const ffmpeg = args => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args])
const say = (name, text) => {
  const file = join(work, name)
  execFileSync('say', ['-v', 'Samantha', '-o', file, text])
  return file
}
const SHOTS = [['0x3a6b4f', 2], ['0xe8b04a', 1.5], ['0x2b4c7e', 2], ['0xc8553d', 3], ['0xf2e9d8', 2]]
const SAID = 'You are losing an hour every single day and you do not even know it. Here is what we changed. Try it for one week and see.'
const cutVideo = (name, sound, more = []) => {
  const file = join(work, name)
  const inputs = SHOTS.flatMap(([colour, seconds]) => ['-f', 'lavfi', '-t', String(seconds), '-i', `color=${colour}:s=360x640:r=30,drawbox=x=60:y=${Math.round(seconds * 120)}:w=240:h=90:color=white@0.8:t=fill`])
  const joined = `${SHOTS.map((_, index) => `[${index}:v]`).join('')}concat=n=${SHOTS.length}:v=1[v]`
  ffmpeg([...inputs, ...(sound ? ['-i', sound, '-f', 'lavfi', '-t', '10.5', '-i', 'sine=f=220:r=48000'] : []), '-filter_complex', sound ? `${joined};[${SHOTS.length + 1}:a]volume=0.12[low];[${SHOTS.length}:a]aresample=48000,apad[talk];[talk][low]amix=duration=shortest:normalize=0[a]` : joined, '-map', '[v]', ...(sound ? ['-map', '[a]', '-shortest'] : []), '-pix_fmt', 'yuv420p', ...more, file])
  return file
}
const talk = cutVideo('talk.mp4', say('talk.aiff', SAID))
const taglish = cutVideo('taglish.mp4', say('taglish.aiff', 'Late ka na naman ba? Isang tap lang, clock in ka na. Kita agad ng boss mo, so wala nang away sa payday.'))
const silent = cutVideo('silent.mp4', null)
const long = join(work, 'long.mp4')
ffmpeg(['-f', 'lavfi', '-t', '200', '-i', 'testsrc=s=180x320:r=5', '-pix_fmt', 'yuv420p', long])
const iphone = join(work, 'IMG_0001.mov')
ffmpeg(['-f', 'lavfi', '-t', '4', '-i', 'testsrc2=s=1080x1920:r=60', '-f', 'lavfi', '-t', '4', '-i', 'sine=f=330', '-c:v', 'libx265', '-preset', 'ultrafast', '-x265-params', 'log-level=error', '-crf', '12', '-tag:v', 'hvc1', '-pix_fmt', 'yuv420p10le', '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc', iphone])

// A stand-in for yt-dlp: a link with "good" in it gives the talking video, any other is refused.
const ytdlp = join(work, 'yt-dlp')
writeFileSync(ytdlp, `#!${process.execPath}
const { appendFileSync, copyFileSync } = require('node:fs')
const args = process.argv.slice(2)
appendFileSync(${JSON.stringify(join(work, 'yt-dlp.jsonl'))}, JSON.stringify(args) + '\\n')
if (args[0] === '--version') process.exit(0)
if (args.includes('--dump-single-json')) {
  if (!args.at(-1).includes('good')) { console.error('Sign in to see this'); process.exit(1) }
  console.log(JSON.stringify({ duration: 10.5 }))
}
else copyFileSync(${JSON.stringify(talk)}, args[args.indexOf('-o') + 1].replace('%(ext)s', 'mp4'))
`)
chmodSync(ytdlp, 0o755)

// ---- The study.
const lab = join(work, 'lab')
mkdirSync(lab)
const exec = promisify(execFile)
const node = (file, args, options) => exec(process.execPath, [join(skills, file), ...args], { encoding: 'utf8', ...options }).then(({ stdout, stderr }) => ({ status: 0, out: stdout + stderr }), error => ({ status: error.code, out: `${error.stdout}${error.stderr}` }))
// In a lab of its own, unless one is given.
const study = async (args, env = {}, dir = mkdtempSync(join(work, 'lab-'))) => {
  const { status, out } = await node('storyboard/scripts/reel.mjs', [dir, ...args], { env: { ...process.env, PRONTEND_YTDLP: ytdlp, ...env } })
  const root = join(dir, 'reels')
  const id = existsSync(root) ? readdirSync(root).sort((a, b) => a.slice(5) - b.slice(5)).at(-1) : null
  return { status, out, dir: id && join(root, id), reel: id && JSON.parse(readFileSync(join(root, id, 'reel.json'), 'utf8')) }
}
const speech = Boolean(localSpeech())
const near = (list, want) => assert.ok(list.length === want.length && list.every((value, index) => Math.abs(value - want[index]) < 0.1), `${list} is about ${want}`)

const notVideo = join(work, 'notes.mp4')
writeFileSync(notVideo, 'not a video at all')
const [talked, quiet, mixed, unheard, phoneClip, longOne] = await Promise.all([
  study(['--file', talk], {}, lab),
  study(['--file', silent]),
  study(['--file', taglish]),
  study(['--file', talk], { WHISPER_CLI: 'none' }),
  study(['--file', iphone]),
  study(['--file', long]),
])
assert.equal(talked.status, 0, talked.out)
near(talked.reel.shots.map(shot => shot.start), [0, 2, 3.5, 5.5, 8.5])
assert.equal(talked.reel.stills.length, 5, 'a still a shot')
for (const name of ['source.mp4', 'opening.jpg', 'sheet.jpg', ...talked.reel.stills.map(still => still.file)]) assert.ok(statSync(join(talked.dir, name)).size > 500, name)
assert.ok(existsSync(talk), 'the user\'s own file stays where it was')
if (speech) {
  assert.equal(talked.reel.sound.speech, true)
  assert.match(talked.reel.words.map(item => item.word).join(' '), /losing an hour/i)
  assert.ok(talked.reel.words.every((item, index, all) => item.end >= item.start && (!index || item.start >= all[index - 1].start)), 'word times in order')
}
assert.deepEqual([quiet.status, quiet.reel.sound, quiet.reel.words, quiet.reel.pace.cuts], [0, { any: false, speech: false }, [], 4], 'a silent video')
assert.equal(mixed.status, 0, mixed.out)
if (speech) assert.ok(mixed.reel.sound.speech && mixed.reel.words.length >= 10, `Taglish is heard as speech: ${mixed.out}`)
assert.deepEqual([unheard.status, unheard.reel.sound], [0, { any: true, speech: null }], 'no speech-to-text on the Mac')
assert.deepEqual([phoneClip.status, phoneClip.reel.source, phoneClip.reel.pace.cuts, phoneClip.reel.sound.speech], [0, 'source.mov', 0, speech ? false : null], `an iPhone's HEVC .mov with no one talking: ${phoneClip.out}`)
assert.deepEqual([longOne.status, longOne.reel.seconds, longOne.reel.studied], [0, 200, 180], longOne.out)
assert.match(longOne.out, /180 s of 200 s, the first part alone/)
const refused = await study(['--file', notVideo], {}, lab)
assert.deepEqual([refused.status, refused.reel.state, refused.reel.text], [1, 'failed', 'That file has no video in it. Try another one.'])
assert.equal(reelShown(lab).id, 'reel-1', 'one that could not be studied leaves the one before it in use')
assert.deepEqual(stillTimes([{ start: 0, end: 2 }, { start: 2, end: 14 }]), [1, 4, 8, 12])
assert.equal(isSpeech(['you', 'you', 'you', 'you', 'you'].map(word => ({ word })), 10), false, 'one word over and over is not speech')
ok(`study: exact cuts, stills, ${speech ? 'words with times, Taglish' : 'NOT words (no whisper-cli here)'}, no one talking, silent, HEVC .mov, the first 3 minutes of a long one, a file that is no video`)

// ---- Links.
const linked = await study(['--link', 'https://video.example.com/good/1'])
assert.deepEqual([linked.status, linked.reel.state, linked.reel.from], [0, 'studied', { kind: 'link', url: 'https://video.example.com/good/1', site: 'video.example.com' }], linked.out)
const blocked = await study(['--link=https://video.example.com/private/1'])
assert.deepEqual([blocked.status, blocked.reel.state, blocked.reel.text], [1, 'failed', CANT_READ])
assert.equal(CANT_READ, 'This one can\'t be read from its link. Save the video on your phone and drop it here.')
for (const args of readFileSync(join(work, 'yt-dlp.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line)).filter(args => args[0] !== '--version')) {
  assert.ok(['--ignore-config', '--no-cookies', '--no-cookies-from-browser'].every(flag => args.includes(flag)), 'no cookies and no settings of the user\'s')
  assert.ok(!args.some(arg => /^--(?:cookies|username|password|netrc|impersonate|proxy|extractor-args)/.test(arg)), 'no login and no way round a block')
}
assert.match((await study(['--link', 'https://video.example.com/good/1'], { PRONTEND_YTDLP: join(work, 'none') })).reel.text, /^Links need yt-dlp/)
for (const bad of ['file:///etc/hosts', 'http://localhost:8123/x', 'http://127.0.0.1/x', 'http://[::1]/x', 'http://192.168.1.4/x', 'http://2130706433/x', 'http://mac.local/x', 'https://me:pw@example.com/x', 'http://studio.tail1.ts.net/', 'hello there']) assert.throws(() => publicLink(bad), undefined, bad)
assert.equal(publicLink(' example.com/v/1 ').href, 'https://example.com/v/1')
ok('links: got as anyone sees them, with no cookies, login or settings; one that is refused says to save the video; nothing on this Mac or its network')

// ---- What the agent writes down, and never copy.
const learned = {
  opening: 'A bold question fills the frame before anything else happens.',
  cuts: 'Quick: a new picture every 2 seconds, and one longer hold on the result.',
  text: 'One short line at a time, big, in the middle, on every shot.',
  sound: 'One calm voice, a bit fast, over a low, steady beat.',
  ending: 'It holds on the result and asks for one small thing.',
  why: 'It names a loss you feel at once, then shows the way out before you can scroll on.',
  parts: [
    { name: 'Hook', from: 0, to: 2, what: 'Says what you are losing' },
    { name: 'Problem', from: 2, to: 5.5, what: 'Two quick looks at the mess' },
    { name: 'Fix', from: 5.5, to: 8.5, what: 'One long look at the new way' },
    { name: 'Ask', from: 8.5, to: 10.5, what: 'One small thing to try' },
  ],
  keep: ['Open on what they are losing', 'A new picture every 2 seconds', 'One long look at the fix', 'End on one small ask'],
  change: ['Your product and its real screens', 'Every word, in your own voice', 'Your colours, logo and music'],
}
assert.deepEqual(checkLearned(learned, 10.5), [])
const { why: _why, ...noWhy } = learned
assert.deepEqual(checkLearned(noWhy, 10.5), ['needs "why": why it works, in a sentence'])
assert.match(checkLearned({ ...learned, parts: learned.parts.toSpliced(1, 1) }, 10.5)[0], /part 2 starts at 5\.5 s, but part 1 ends at 2 s/)
assert.match(checkLearned({ ...learned, parts: learned.parts.slice(0, 2) }, 10.5)[0], /ends at 5\.5 s, but 10\.5 s were studied/)
assert.match(checkLearned({ ...learned, keep: ['One'] }, 10.5)[0], /needs "keep": 2 to 6/)
assert.deepEqual(checkLearned(null, 10.5), ['not valid JSON'])
const heard = [SAID.toLowerCase().replace(/[^a-z ]/g, '').split(' ')]
assert.equal(copiedWords('So: you are LOSING an hour, every day', heard), 'you are losing an hour every')
assert.equal(copiedWords('Your team loses an hour a week', heard), null)
const taken = join(work, 'taken.jpg')
copyFileSync(join(talked.dir, 'still-01.jpg'), taken)
assert.deepEqual([fromReel(lab, taken), fromReel(lab, talk), fromReel(lab, notVideo)], [true, true, false], 'a copy of a file of the video is still the video')
ok('learned.json: every field, the parts end to end; six words in a row or a file of the video are copying')

// ---- Uploads.
const bytes = readFileSync(iphone)
assert.ok(bytes.length > PIECE_BYTES, 'more than one piece')
const upload = startUpload(lab, { name: '../IMG_0001.mov', size: bytes.length })
const first = bytes.subarray(0, PIECE_BYTES)
assert.deepEqual(addPiece(lab, upload.id, 0, first), { have: PIECE_BYTES })
assert.deepEqual(addPiece(lab, upload.id, 0, first), { have: PIECE_BYTES }, 'a piece sent twice counts once')
assert.equal(takeUpload(lab, upload.id), null, 'not there until it is whole')
let at = PIECE_BYTES
while (at < bytes.length) at = addPiece(lab, upload.id, at, bytes.subarray(at, at + PIECE_BYTES)).have
const whole = takeUpload(lab, upload.id)
assert.ok(readFileSync(whole.path).equals(bytes) && whole.path.endsWith(`${upload.id}.mov`) && !/[/\\]/.test(whole.name))
const photo = startUpload(lab, { name: 'photo.mov', size: 40 })
assert.throws(() => addPiece(lab, photo.id, 0, Buffer.from('\xff\xd8\xff\xe0 a photo with a video name, not a video', 'latin1').subarray(0, 40)), /That is not a video/)
assert.throws(() => addPiece(lab, '../../etc', 0, first), /gone/)
assert.throws(() => startUpload(lab, { name: 'big.mov', size: 3 * 1024 ** 3 }), /over 2 GB/)
assert.throws(() => startUpload(lab, { name: 'none.mov', size: 0 }), /empty/)
assert.deepEqual([sniffVideo(bytes), sniffVideo(readFileSync(talk)), sniffVideo(Buffer.from('hello, not a video'))], ['mov', 'mp4', null])
ok('upload: pieces join in order, one sent twice counts once, its kind by its bytes, a photo, a wrong id and a file over 2 GB refused')

// ---- The studio server, on a storyboard with three ideas and one with none.
const sandbox = await studioSandbox()
// The server finds the stand-in on its PATH, ahead of a real yt-dlp.
copyFileSync(ytdlp, join(sandbox.env.PATH.split(':')[0], 'yt-dlp'))
const env = { ...sandbox.env, PATH: `${sandbox.env.PATH}:${process.env.PATH}` }
const repo = join(sandbox.root, 'repo')
// A lab a size, so the two run side by side.
const labOf = size => join(repo, `.storyboard/ideas-${size}`)
for (const size of ['desktop', 'phone']) cpSync(join(here, 'reel'), labOf(size), { recursive: true })
const script = async (name, args) => {
  const { status, out } = await node(name, args, { cwd: repo, env })
  return { code: status, out }
}
const build = dir => script('storyboard/scripts/round.mjs', [join(dir, 'concepts')])
// In turn: two builds at once can lose a lab from labs.json.
for (const size of ['desktop', 'phone']) {
  const { code, out } = await build(labOf(size))
  assert.equal(code, 0, out)
}

// A storyboard started from a video: the page opens on it, with no idea yet.
const emptyDir = join(repo, '.storyboard/from-video')
mkdirSync(join(emptyDir, 'concepts'), { recursive: true })
copyFileSync(join(here, 'reel/brief.md'), join(emptyDir, 'brief.md'))
const chat = await study(['--link', 'https://video.example.com/good/1'], {}, emptyDir)
assert.match((await build(emptyDir)).out, /no <variant>\.board\.json[^]*reels\/reel-1\/learned\.json/, 'nothing to show before it is written down')
writeFileSync(join(chat.dir, 'learned.json'), JSON.stringify({ ...learned, ending: '' }))
assert.match((await build(emptyDir)).out, /reels\/reel-1\/learned\.json: needs "ending"/)
writeFileSync(join(chat.dir, 'learned.json'), JSON.stringify(learned))
const emptyBuild = await build(emptyDir)
assert.equal(emptyBuild.code, 0, emptyBuild.out)
const emptyCheck = await script('storyboard/scripts/verify.mjs', ['.storyboard/from-video/concepts'])
assert.equal(emptyCheck.code, 0, emptyCheck.out)
ok('a storyboard with no ideas yet builds and checks on what was learned')

const started = await script('design-loop/scripts/serve.mjs', ['start'])
assert.equal(started.code, 0, started.out)
const labs = JSON.parse(readFileSync(join(sandbox.cache, 'labs.json'), 'utf8')).labs
const urlOf = dir => `http://127.0.0.1:${sandbox.port}/${sandbox.token()}/${Object.keys(labs).find(id => labs[id].dir === dir)}/concepts.html`

const browser = await launchChromium()
const errors = []
process.on('exit', () => { if (process.exitCode) console.error('Page errors:', errors) })
const DESKTOP = { viewport: { width: 1280, height: 800 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(url, options, before = null) {
  const context = await browser.newContext({ ...options, permissions: ['clipboard-read', 'clipboard-write'] })
  // Playwright sets navigator.webdriver, which stops the studio from reading inbox.js. Hide it.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror', error => errors.push(error.message))
  await before?.(page)
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const shoot = async (page, name) => {
  if (!shotsDir) return
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(shotsDir, `${name}.png`) })
}
const state = page => page.locator('.reel-body').getAttribute('data-state')
const until = (page, want, ms = 20000) => page.locator(`.reel-body[data-state="${want}"]`).waitFor({ timeout: ms })
const primary = page => page.evaluate(() => ['step-primary', 'bar-action'].map(id => document.getElementById(id)).filter(button => button.checkVisibility()).map(button => ({ text: button.innerText.trim(), off: button.getAttribute('aria-disabled') === 'true' }))[0] ?? null)
// Nothing wider than the page, and on a phone nothing to press smaller than 44 px.
async function fits(page, what) {
  const found = await page.evaluate(() => ({
    wide: document.documentElement.scrollWidth > innerWidth || document.querySelector('.reel-view').scrollWidth > document.querySelector('.reel-view').clientWidth,
    small: innerWidth > 700 ? [] : [...document.querySelectorAll('.idea-tabs button, .reel-view :is(button, .reel-link, .reel-row, summary)')].filter(node => node.checkVisibility() && node.getBoundingClientRect().height < 43.5).map(node => node.innerText || node.className),
  }))
  assert.deepEqual(found, { wide: false, small: [] }, what)
}
const tab = page => page.locator('.idea-tabs button', { hasText: 'From a video you like' })
async function walk(size, options) {
  const videoDir = labOf(size)
  const url = urlOf(videoDir)
  const before = queuedNotes(videoDir).length
  // One piece of the upload is lost on the way, and the next pieces wait until the test has looked.
  let lost = 0
  let release
  const looked = new Promise((done) => { release = done })
  const page = await open(url, options, page => page.route(/\/upload\/[0-9a-f]{24}\.\d+$/, async (route) => {
    if (!/\.0$/.test(route.request().url())) {
      if (!lost++) return route.abort()
      await looked
    }
    return route.continue()
  }))
  assert.equal(await page.evaluate(() => boardView), 'board', 'the ideas come first')
  assert.ok(await page.locator('#device').isVisible())
  await shoot(page, `${size}-1-ideas`)
  await tab(page).click()
  assert.equal(await state(page), 'empty')
  assert.equal(await page.locator('#device').isVisible(), false)
  assert.equal(await primary(page), null, 'nothing to make yet')
  assert.ok(await page.locator('.reel-form button').isDisabled())
  await fits(page, `${size}: empty`)
  await shoot(page, `${size}-2-empty`)
  if (size === 'desktop') {
    // The keys of the board do nothing here, but typing does.
    await page.locator('.reel-title').click()
    for (const key of ['a', 'c', 'Space', '2']) await page.keyboard.press(key)
    assert.equal(await page.evaluate(() => boardView + ' ' + annotating + ' ' + currentGroup), 'reel false 0')
    await page.keyboard.press('v')
    assert.equal(await page.evaluate(() => boardView), 'script')
    await tab(page).click()
  }

  // A link that can't be read says so, with the drop place right there, also after a reload.
  await page.locator('.reel-link').fill('https://video.example.com/private/1')
  await page.locator('.reel-form button').click()
  await page.locator('.reel-problem').waitFor({ timeout: 20000 })
  assert.equal(await page.locator('.reel-problem').innerText(), CANT_READ)
  assert.ok(await page.locator('.reel-drop').isVisible())
  await fits(page, `${size}: a link that can't be read`)
  await shoot(page, `${size}-3-cant-read`)
  await page.reload()
  await page.waitForSelector('body[data-ready="true"]')
  await page.locator('.reel-problem').waitFor({ timeout: 10000 })
  assert.equal(queuedNotes(videoDir).length, before, 'the agent hears nothing of it')

  // The iPhone's video, chosen or dropped, in pieces.
  if (size === 'phone') await page.locator('.reel-drop input').setInputFiles(iphone)
  else {
    const data = await page.evaluateHandle(() => { const data = new DataTransfer(); data.items.add(new File(['a photo, not a video at all'], 'photo.jpg', { type: 'image/jpeg' })); return data })
    await page.locator('.reel-drop').dispatchEvent('drop', { dataTransfer: data })
    await page.locator('.reel-problem', { hasText: 'That is not a video' }).waitFor()
    await page.locator('.reel-drop input').setInputFiles(iphone)
  }
  await until(page, 'sending')
  await page.waitForFunction(() => parseInt(document.querySelector('.reel-wait-line').textContent) > 0)
  await fits(page, `${size}: sending`)
  await shoot(page, `${size}-4-sending`)
  release()
  await until(page, 'working')
  await shoot(page, `${size}-5-studying`)
  await until(page, 'studied')
  assert.ok(lost > 1, 'the lost piece went again')
  assert.ok(readFileSync(join(videoDir, 'reels/reel-2/source.mov')).equals(bytes), 'the whole video, byte for byte')
  assert.deepEqual(readdirSync(join(videoDir, 'uploads')), [], 'nothing left of the upload')
  const asked = queuedNotes(videoDir)
  assert.equal(asked.length, before + 1)
  assert.match(readFileSync(join(videoDir, 'notes/queue', asked.at(-1)), 'utf8'), /Video the user likes: \.storyboard\/ideas-\w+\/reels\/reel-2[^]*write learned\.json there[^]*make no new ideas yet/)
  await fits(page, `${size}: studied`)
  await shoot(page, `${size}-6-studied`)

  // Another one, by its link, with the talk in it; the agent writes down what it learned, and the page
  // shows it with no reload.
  await page.locator('.reel-view button', { hasText: 'Use another video' }).click()
  await page.locator('.reel-link').fill('video.example.com/good/1')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => reel?.id === 'reel-3' && reel.state === 'studied', undefined, { timeout: 20000 })
  writeFileSync(join(videoDir, 'reels/reel-3/learned.json'), JSON.stringify(learned))
  await until(page, 'learned')
  assert.deepEqual(await page.locator('.reel-part-name').evaluateAll(names => names.map(name => name.firstChild.data)), ['Hook', 'Problem', 'Fix', 'Ask'])
  assert.deepEqual(await page.locator('.reel-label').allInnerTexts(), ['What we keep', 'What we change'])
  assert.equal(await page.locator('.reel-row input:checked').count(), 4)
  assert.equal(await page.locator('.reel-facts').innerText(), 'video.example.com · 11 seconds · a cut about every 2.1 seconds')
  assert.deepEqual(await primary(page), { text: size === 'phone' ? 'Make 3 ideas' : 'Make 3 ideas like this', off: false })
  await fits(page, `${size}: learned`)
  await shoot(page, `${size}-7-learned`)
  if (size === 'phone') {
    await page.locator('.reel-choices').scrollIntoViewIfNeeded()
    await page.locator('.reel-view').evaluate(view => view.scrollTo(0, view.scrollHeight))
    await shoot(page, `${size}-7b-learned-end`)
  }
  await page.locator('.reel-more summary').click()
  await page.locator('.reel-more dd').first().scrollIntoViewIfNeeded()
  await fits(page, `${size}: how it is made`)
  await shoot(page, `${size}-8-details`)

  // A line turned off stays off, and is named in the ask.
  await page.locator('.reel-row', { hasText: 'One long look at the fix' }).click()
  await page.reload()
  await page.waitForSelector('body[data-ready="true"]')
  await until(page, 'learned')
  assert.equal(await page.locator('.reel-row input:checked').count(), 3)
  await page.locator('.reel-row input:checked').evaluateAll(boxes => boxes.forEach(box => box.click()))
  assert.equal((await primary(page)).off, true, 'nothing kept, nothing to make')
  for (const line of learned.keep.toSpliced(2, 1)) await page.locator('.reel-row', { hasText: line }).click()
  await page.locator(size === 'phone' ? '#bar-action' : '#step-primary').click()
  await page.waitForFunction(() => document.getElementById('step-now').textContent.startsWith('Sent'))
  const ask = readFileSync(join(videoDir, 'notes/queue', queuedNotes(videoDir).at(-1)), 'utf8')
  assert.match(ask, /^Ideas from a video, from the storyboard studio\.\n/)
  assert.match(ask, /Keep:\n- Open on what they are losing\n- A new picture every 2 seconds\n- End on one small ask\n\nDo not keep:\n- One long look at the fix\n\nChange:\n- Your product/)
  assert.match(ask, /reels\/reel-3[^]*write 3 new concepts[^]*concepts-before-<n>\/[^]*"like": \{ "reel": "reel-3"/)
  assert.equal((await primary(page)).off, true)
  await shoot(page, `${size}-9-sent`)

  // The agent makes the ideas: each says what it kept, and the page opens on them.
  const kept = ['Opens on what they are losing', 'A new picture every 2 seconds']
  const saved = new Map()
  for (const name of readdirSync(join(videoDir, 'concepts')).filter(name => name.endsWith('.board.json'))) {
    const file = join(videoDir, 'concepts', name)
    saved.set(file, readFileSync(file, 'utf8'))
    writeFileSync(file, JSON.stringify({ ...JSON.parse(saved.get(file)), like: { reel: 'reel-3', kept } }))
  }
  const made = await build(videoDir)
  assert.equal(made.code, 0, made.out)
  await page.reload()
  await page.waitForSelector('body[data-ready="true"]')
  assert.equal(await page.evaluate(() => boardView), 'board', 'the new ideas are what the page opens on')
  assert.equal(await page.locator('.idea-kept').innerText(), `Kept from the video ${kept.join(' · ')}`)
  await shoot(page, `${size}-10-new-ideas`)
  if (size === 'desktop') {
    const check = await script('storyboard/scripts/verify.mjs', [join(videoDir, 'concepts')])
    assert.equal(check.code, 0, check.out)
    // A copy of a still of the video, or its words, in an idea.
    const [file] = saved.keys()
    const board = JSON.parse(readFileSync(file, 'utf8'))
    const copied = structuredClone(board)
    const passed = 'notes-media/3f9a0c1d2e4b5a6c7d8e9f01.jpg'
    mkdirSync(join(videoDir, 'notes-media'), { recursive: true })
    copyFileSync(join(videoDir, 'reels/reel-3/still-01.jpg'), join(videoDir, passed))
    copied.shots[0].referenceImages = [passed]
    writeFileSync(file, JSON.stringify(copied))
    const still = await build(videoDir)
    assert.ok(still.code !== 0 && /9f01\.jpg is taken from the video the user likes/.test(still.out), still.out)
    if (speech) {
      const words = structuredClone(board)
      words.shots[0].vo = 'You are losing an hour every single day.'
      writeFileSync(file, JSON.stringify(words))
      assert.match((await build(videoDir)).out, /says "you are losing an hour every", as the video the user likes does/)
    }
  }
  for (const [file, text] of saved) writeFileSync(file, text)
  await page.context().close()
  ok(`${size}: the two tabs, a link that can't be read, a video sent in pieces with one lost, the study, what was learned, a line turned off, the ask, and the ideas that came of it`)
}
await Promise.all([walk('desktop', DESKTOP), walk('phone', PHONE)])

// ---- Stop, and a video that fails after one was learned.
{
  const videoDir = labOf('desktop')
  const page = await open(urlOf(videoDir), DESKTOP)
  if (await page.evaluate(() => boardView) !== 'reel') await tab(page).click()
  await until(page, 'learned')
  const another = page.locator('.reel-view button', { hasText: 'Use another video' })
  await another.click()
  await page.locator('.reel-link').fill('https://video.example.com/private/2')
  await page.keyboard.press('Enter')
  await page.locator('.reel-problem', { hasText: 'can\'t be read' }).waitFor({ timeout: 20000 })
  await page.locator('.reel-view button', { hasText: 'Back' }).click()
  assert.equal(await state(page), 'learned', 'the one before is still there')
  await another.click()
  const queued = queuedNotes(videoDir).length
  await page.locator('.reel-drop input').setInputFiles(iphone)
  await until(page, 'working')
  const { jobs } = await (await fetch(`http://127.0.0.1:${sandbox.port}/${sandbox.token()}/health`)).json()
  assert.deepEqual(jobs.map(job => [job.folder, job.kind]), [['.storyboard/ideas-desktop', 'reel']], 'a restart of the server waits for the study')
  await page.locator('.reel-view button', { hasText: 'Stop' }).click()
  await until(page, 'learned')
  assert.equal(queuedNotes(videoDir).length, queued, 'a stopped study asks for nothing')
  await page.context().close()
  ok('stop, and a link that fails, leave the video studied before')
}

// ---- No ideas yet: the video alone, on both sizes; and the page opened from its file.
for (const [name, target, options] of [['desktop-11-only', urlOf(emptyDir), DESKTOP], ['phone-11-only', urlOf(emptyDir), PHONE], ['desktop-12-file', pathToFileURL(join(emptyDir, 'concepts.html')).href, DESKTOP]]) {
  const page = await open(target, options)
  await until(page, 'learned')
  assert.equal(await page.locator('.idea-tabs').isVisible(), false)
  for (const key of ['v', '2', 'Space', 'a']) await page.keyboard.press(key)
  assert.equal(await page.evaluate(() => boardView), 'reel')
  await fits(page, name)
  await shoot(page, name)
  if (name.endsWith('file')) {
    await page.locator('.reel-view button', { hasText: 'Use another video' }).click()
    await page.locator('.reel-drop input').setInputFiles(iphone)
    await page.waitForFunction(() => reel?.id === 'reel-2' && reel.state === 'studied', undefined, { timeout: 20000 })
    assert.ok(readFileSync(join(emptyDir, 'reels/reel-2/source.mov')).equals(bytes), 'and from the file')
  }
  await page.context().close()
}
ok('a storyboard with no ideas yet opens on the video, and a page opened from its file sends a video too')

// The liked video is on no path the studio serves.
for (const path of ['reels/reel-3/source.mp4', 'reels/reel-3/still-01.jpg', 'reels/reel-3/reel.json', 'uploads/']) assert.equal((await fetch(urlOf(labOf('desktop')).replace('concepts.html', path))).status, 404, path)
ok('the video the user likes is on no served path')

await browser.close()
await script('design-loop/scripts/serve.mjs', ['stop'])
assert.deepEqual(errors, [], 'no page errors')
console.log('all checks passed')
