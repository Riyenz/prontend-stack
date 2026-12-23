// Ready to post when the agent forgot the captions. An agent's build of a locked board stops and says
// what to write and where; the studio's own quiet build goes on and prints it. A round built without them,
// as before the check, opens and asks the agent by itself, once, from however many pages: the request waits
// in the queue while no one listens, then the step says the agent is writing. The press waits meanwhile, no
// word on the page tells the user to write, and a caption typed all the same is kept. Built again, the page
// comes back to Ready to post with the captions to edit, and the rendered film still counts. The brand is
// made up, the film is a short test picture, and nothing is spent. storyboard.test.mjs runs it.
// Run: node test/storyboard/ready-captions.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { readLabs, readToken } from '../../skills/design-loop/scripts/labs.mjs'
import { analyseRound } from '../../skills/storyboard/scripts/analyse.mjs'
import { buildRound } from '../../skills/storyboard/scripts/build.mjs'
import { filmStamp, planFilm } from '../../skills/storyboard/scripts/film.mjs'
import { startStudio } from '../studio.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = realpathSync(mkdtempSync(join(tmpdir(), 'storyboard-captions-')))
const folder = '.storyboard/film'
const videoDir = join(repo, folder)
const roundDir = join(videoDir, 'round-1')
cpSync(join(here, 'film/video'), videoDir, { recursive: true })
cpSync(join(here, 'film/demo'), join(repo, 'videos/demo'), { recursive: true })
const ffmpeg = args => assert.equal(spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]).status, 0)
ffmpeg(['-f', 'lavfi', '-i', 'sine=f=1200:d=0.4', join(repo, 'videos/demo/tick.wav')])
mkdirSync(join(videoDir, 'music'))
ffmpeg(['-f', 'lavfi', '-i', 'sine=f=220:d=8', join(videoDir, 'music/bed.wav')])
mkdirSync(join(repo, 'fonts'))
copyFileSync('/System/Library/Fonts/Supplemental/Arial Black.ttf', join(repo, 'fonts/display.ttf'))
rmSync(join(videoDir, 'captions.json'), { force: true })
// Every shot approved: the Make step, whose next is Ready to post.
for (const name of readdirSync(roundDir).filter(name => name.endsWith('.board.json'))) {
  const board = JSON.parse(readFileSync(join(roundDir, name), 'utf8'))
  for (const shot of board.shots) shot.approved = true
  writeFileSync(join(roundDir, name), JSON.stringify(board, null, 2))
}
const env = { ...process.env, PRONTEND_AGENT: 'bot:Mira' }
const node = (script, ...args) => {
  const result = spawnSync(process.execPath, [join(skills, script), ...args], { cwd: repo, env, encoding: 'utf8' })
  return { code: result.status, out: result.stdout + result.stderr }
}
const build = () => node('storyboard/scripts/round.mjs', `${folder}/round-1`)
const boardIn = () => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, 'round-1.html'), 'utf8'))[1]).boards[0]
const status = () => JSON.parse(/^designLabStatus\((.*)\)\s*$/s.exec(readFileSync(join(videoDir, 'status.js'), 'utf8'))[1])
const queued = () => readdirSync(join(videoDir, 'notes/queue')).filter(name => name.endsWith('.md'))
async function until(check, what, ms = 10000) {
  const started = Date.now()
  while (!await check()) {
    if (Date.now() - started > ms) assert.fail(what)
    await new Promise(done => setTimeout(done, 100))
  }
}
const FEED = 'Fresh loaves at 7.\nSourdough, rye and seeded, baked every morning on Main Street.'
const TALL = 'Fresh loaves at 7, every morning.\nSourdough, rye and seeded on Main Street. #Bakery'

// ---- The agent's build stops; the studio's own goes on, and prints it.
{
  const stopped = build()
  assert.equal(stopped.code, 1, stopped.out)
  assert.match(stopped.out, /Not built:\n\s+captions: none yet for Facebook · Instagram, TikTok\. Write them yourself/)
  assert.ok(stopped.out.includes(`in ${folder}/captions.json`), stopped.out)
  assert.ok(!readdirSync(videoDir).includes('round-1.html'), 'nothing is built')
  assert.equal(status().making, null, 'the studio does not say a round is being made')
}
const browser = await launchChromium()
const printed = []
const error = console.error
console.error = line => printed.push(String(line))
const quiet = await buildRound(roundDir, { browser, quiet: true })
console.error = error
assert.deepEqual(quiet.blocking, [])
assert.match(printed.join('\n'), /captions: none yet for Facebook · Instagram, TikTok/)
ok('with every frame approved and no captions, round.mjs stops and says which, where and how; the studio\'s own build goes on and prints it')

// ---- A render, as render.mjs leaves one, with the stamp of the plan it was made from.
const plan = planFilm(await analyseRound(roundDir, browser), 'A-cut', { videoDir, round: 'round-1' })
mkdirSync(join(videoDir, 'final'), { recursive: true })
const film = join(videoDir, 'final/film-final.mp4')
ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=270x480:rate=30', '-t', '2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', film])
writeFileSync(join(videoDir, 'final/film-final.json'), JSON.stringify({ file: 'film-final.mp4', round: 'round-1', variant: 'A-cut', quality: 'final', seconds: 2, bytes: statSync(film).size, size: [270, 480], lufs: null, hyperframes: '0.8.231', hyperframesFrom: 'brief.md', music: null, musicLine: '', missing: plan.missing, stills: [], stamp: filmStamp(plan, videoDir), pictures: {}, created: '2026-12-09T10:00:00.000Z', took: 1 }))
console.error = () => {}
await buildRound(roundDir, { browser, quiet: true })
console.error = error
// The first build of the video, which rounds.js needs, was the studio's here: list the round.
writeFileSync(join(videoDir, 'rounds.js'), `designLabRounds(${JSON.stringify({ latest: 'round-1.html', built: 1, rounds: [{ file: 'round-1.html', built: 1, summary: '', step: 'make' }] })})\n`)
assert.equal(boardIn().film.renders.final.stale, false)

const studio = await startStudio()
const lab = readLabs().find(item => item.dir === videoDir)
const url = `http://127.0.0.1:${studio.port}/${readToken()}/${lab.id}/round-1.html#b=export`
const errors = []
const DESKTOP = { viewport: { width: 1280, height: 860 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(options, live = true, at = url) {
  const context = await browser.newContext(options)
  if (live) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', failure => errors.push(failure.message))
  await page.goto(at)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
const line = page => page.locator(page.viewportSize().width < 700 ? '.ready-state' : '#step-now').innerText().then(text => text.replace(/\s+/g, ' ').trim())
const button = page => page.locator(page.viewportSize().width < 700 ? '#bar-action' : '#step-primary')
const press = async page => [(await button(page).locator('.label').innerText()).trim(), await button(page).getAttribute('aria-disabled')]
const caption = (page, place) => page.locator(`.caption-card[data-place="${place}"] [data-caption-text]`)
const lineIs = (page, wanted) => until(async () => wanted.test(await line(page)), `the line never said ${wanted}`).catch(async failure => { throw new Error(`${failure.message}: ${await line(page)}`) })

// ---- A page that only looks, as verify.mjs's, asks for nothing.
{
  const looking = await open(DESKTOP, false)
  await looking.waitForTimeout(2500)
  assert.deepEqual(status().sends, [])
  await looking.context().close()
}

// ---- Opened on the Mac and the phone at once, with no agent listening: one request, saved.
const [mac, phone] = await Promise.all([open(DESKTOP), open(PHONE)])
await Promise.all([mac, phone].map(page => lineIs(page, /^Saved \d\d:\d\d \w+( \w+)? gets the request for the captions when it listens again\.$/)))
await mac.waitForTimeout(3500)
assert.equal(queued().length, 1, 'one request, from two pages')
assert.deepEqual(status().sends.map(send => [send.id, send.notes, send.via]), [['captions-round-1-1', ['captions'], 'queue']])
const request = readFileSync(join(videoDir, 'notes/queue', queued()[0]), 'utf8')
for (const words of ['Captions needed, from the storyboard studio.', 'Write captions: Facebook · Instagram, TikTok\n', `${folder}/captions.json`, 'build round-1 again', 'render nothing']) assert.ok(request.includes(words), `${words}\n${request}`)
for (const page of [mac, phone]) {
  assert.deepEqual(await press(page), [page === mac ? 'Waiting for the captions' : 'Waiting for captions', 'true'])
  const words = await page.locator('#ready-view').innerText()
  assert.ok(!/captions\.json|write|type each|ask /i.test(words), words)
}
await shoot(mac, 'captions-saved-desktop.png')
await shoot(phone, 'captions-saved-phone.png')
await mac.locator('#step-primary').dispatchEvent('click')
assert.equal(queued().length, 1, 'the waiting press sends nothing')
await mac.reload()
await mac.waitForSelector('body[data-ready="true"]')
await mac.waitForTimeout(3500)
assert.equal(status().sends.length, 1, 'a reload does not ask again')
ok('opened with no captions on the Mac and the phone at once, the studio asks once; with no one listening the request is saved, the press waits, and nothing tells the user to write')

// ---- The agent listens, and has it: it is writing.
{
  const helper = spawn(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), folder], { cwd: repo, env })
  let heard = ''
  helper.stdout.on('data', (chunk) => { heard += chunk })
  await new Promise(done => helper.on('exit', done))
  assert.ok(heard.includes('Write captions: Facebook · Instagram, TikTok'), heard)
  await Promise.all([mac, phone].map(page => lineIs(page, /^Mira is writing the captions\. They show here for you to edit\.$/)))
  await shoot(mac, 'captions-writing-desktop.png')
  await shoot(phone, 'captions-writing-phone.png')
}
// One typed all the same is kept, over the agent's own, with Undo. Its letters are no shortcuts: an o once
// showed the safe zones on Board.
await caption(mac, 'tiktok').click()
await mac.keyboard.type('My own words.')
await mac.locator('.ready-title').click()
assert.deepEqual(await press(mac), ['Waiting for the captions', 'true'], 'the other caption is still the agent\'s to write')

// ---- Built again with them: both pages show them in Ready to post, and the film is not old.
writeFileSync(join(videoDir, 'captions.json'), JSON.stringify({ places: { 'facebook-instagram': { English: FEED }, 'tiktok': { English: TALL } } }))
const built = build()
assert.equal(built.code, 0, built.out)
assert.equal(boardIn().film.renders.final.stale, false, 'captions do not make the film old')
await until(async () => await caption(phone, 'tiktok').textContent().catch(() => '') === TALL, 'the phone never showed the captions')
await until(async () => await caption(mac, 'facebook-instagram').textContent().catch(() => '') === FEED, 'the Mac never showed the captions')
await until(async () => await mac.locator('#ready-view').isVisible(), 'the Mac left Ready to post')
assert.equal(await caption(mac, 'tiktok').textContent(), 'My own words.')
await mac.locator('.caption-card[data-place="tiktok"] .caption-edited .text-button').click()
assert.equal(await caption(mac, 'tiktok').textContent(), TALL)
for (const page of [mac, phone]) {
  await until(async () => (await press(page))[1] === 'false', 'the press still waits')
  assert.match((await press(page))[0], /^Approve and send/)
  assert.equal(await page.locator('.film-stale').count(), 0, 'no note that the film is old')
  assert.equal(await caption(page, 'tiktok').evaluate(text => text.isContentEditable), true)
}
assert.equal(status().sends[0].built, 'round-1')
await mac.waitForTimeout(2500)
assert.equal(status().sends.length, 1, 'nothing more is asked')
await shoot(mac, 'captions-ready-desktop.png')
await shoot(phone, 'captions-ready-phone.png')
writeFileSync(join(videoDir, 'captions.json'), JSON.stringify({ places: { 'facebook-instagram': { English: `${FEED} Come by.` }, 'tiktok': { English: TALL } } }))
assert.equal(build().code, 0)
assert.equal(boardIn().film.renders.final.stale, false, 'nor does a changed one')
ok('the agent takes the request and the step says it is writing; built again, both pages show the captions in Ready to post, editable with Undo, words typed meanwhile kept; the rendered film still counts')

// ---- A caption emptied: the press waits, and the line says Undo puts it back. Nothing goes to the agent.
await until(async () => (await caption(mac, 'facebook-instagram').textContent().catch(() => '')).endsWith('Come by.'), 'the changed caption never showed')
await caption(mac, 'facebook-instagram').click()
await mac.keyboard.press('ControlOrMeta+A')
await mac.keyboard.press('Backspace')
assert.equal(await line(mac), 'The caption for Facebook · Instagram is empty. Undo puts it back.')
assert.equal((await press(mac))[1], 'true')
await shoot(mac, 'captions-emptied-desktop.png')
await mac.waitForTimeout(2500)
assert.equal(status().sends.length, 1)
await mac.locator('.caption-card[data-place="facebook-instagram"] .caption-edited .text-button').click()
assert.equal((await press(mac))[1], 'false')
ok('a caption the user empties holds the press until Undo or new words, and asks the agent for nothing')

// ---- The agent could not: the step says why.
{
  rmSync(join(videoDir, 'captions.json'))
  console.error = () => {}
  await buildRound(roundDir, { browser, quiet: true })
  console.error = error
  await phone.reload()
  await until(() => status().sends.length === 2, 'missing again after a build, it asks again')
  const said = node('design-loop/scripts/status.mjs', folder, '--not-done', 'captions', 'The brief names no place to post.')
  assert.equal(said.code, 0, said.out)
  await lineIs(phone, /^Not done The brief names no place to post\.$/)
  await shoot(phone, 'captions-not-done-phone.png')
  ok('when the agent cannot write them, the step says why')
}
await Promise.all([mac, phone].map(page => page.context().close()))

// ---- From the file with no studio on this Mac: the press copies the request for the agent's chat.
{
  await studio.stop()
  writeFileSync(join(videoDir, 'status.js'), 'designLabStatus(null)\n')
  rmSync(join(videoDir, 'studio.js'), { force: true })
  const file = await open({ ...DESKTOP, permissions: ['clipboard-read', 'clipboard-write'] }, true, `${pathToFileURL(join(videoDir, 'round-1.html')).href}#b=export`)
  await file.waitForTimeout(2000)
  assert.deepEqual(await press(file), ['Copy the request for your agent', 'false'])
  await file.click('#step-primary')
  await until(async () => (await file.locator('#toast').textContent()).startsWith('The request for the captions is copied.'), 'no toast')
  assert.match(await file.evaluate(() => navigator.clipboard.readText()), /^Captions needed, from the storyboard studio\./)
  await shoot(file, 'captions-copy-desktop.png')
  await file.context().close()
  ok('from the file with no studio, the press copies the request')
}
assert.deepEqual(errors, [])
await browser.close()
