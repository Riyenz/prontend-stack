// The cast, the picture prompt's parts and checks, and the picture check, on a generic board of a bike
// repair shop: 4 shots, Mara in shots 1, 3 and 4, Theo in 2 and 3, and shot 3 continuing from shot 2.
// The prompt parts joined in order, each person named by their reference; the prompt check catching each
// case and passing a clean prompt; the brand colours in plain colour words, never their names; the
// picture check's words and price; the clip lengths. Then the studio against the studio server and the
// media mock, so no key is needed and nothing is spent: the Cast folded to a line a person; pictures that never
// wait for a look, with a calm line whose link opens the person; making 2 options and approving one; a
// picture already made used as a look, with no call to Atlas Cloud; the images each picture sends (the
// sketch, each approved look and the shot before's chosen picture), the models a shot may use, the parts
// with their own Note, a check warning in the shot panel and one on a picture. Last the phone at 390 x
// 844 and the desktop at 1440 x 900, light and dark; then the shot panel's names and the narrator's line
// in its quote marks, with longer names. storyboard.test.mjs runs it after makeview.test.mjs.
// Run: node test/storyboard/cast.test.mjs [folder for screenshots]
import { ledgerJobs } from '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { checkCost, checkQuestion, checkWarnings, CHECK_MODEL } from '../../skills/blockout/scripts/check.mjs'
import { estimatePrice, findModel, modelChoices, MODELS } from '../../skills/blockout/scripts/models.mjs'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { readCast } from '../../skills/storyboard/scripts/people.mjs'
import { checkPrompt, colourWords, joinParts, PART_KEYS, pictureParts, PROMPT_MAX } from '../../skills/storyboard/scripts/picture.mjs'
import { clipSeconds, findVideoModel } from '../../skills/storyboard/scripts/video-models.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-cast-'))
const videoDir = join(repo, '.storyboard/bikes')
cpSync(join(here, 'cast'), videoDir, { recursive: true })
const quiet = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
const round = () => execFileSync(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), '.storyboard/bikes/round-1'], { cwd: repo, env: quiet, encoding: 'utf8' })
const roundFile = join(videoDir, 'round-1.html')
const packed = name => JSON.parse(new RegExp(`^const ${name} = (.*);$`, 'm').exec(readFileSync(roundFile, 'utf8'))[1])
const money = amount => '$' + (amount < 0.1 ? (Math.round(amount * 1000) / 1000).toFixed(3) : (Math.round(amount * 100) / 100).toFixed(2))
function runScript(script, args, env) {
  try {
    return { code: 0, out: execFileSync(process.execPath, [join(skills, script), ...args], { cwd: repo, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }
  }
  catch (error) {
    return { code: error.status, out: `${error.stdout}${error.stderr}` }
  }
}

// ---- The cast and the prompt's parts, as the round packs them.
const built = round()
assert.match(built, /prompt: the picture prompt: Time of day: it says morning and night\. Keep one\.\s+\(A-ride--ride\)/)
assert.doesNotMatch(built, /prompt: .*\(A-ride--(hook|fix|handoff)\)/, 'the other shots\' prompts pass the check')
const board = packed('BOARD')
const prompts = packed('PROMPTS')
assert.deepEqual(board.cast.map(person => [person.id, person.name, person.shots, person.options.length, person.approved]), [
  ['mara', 'Mara', ['A-ride--hook', 'A-ride--handoff', 'A-ride--ride'], 0, null],
  ['theo', 'Theo', ['A-ride--fix', 'A-ride--handoff'], 0, null],
])
const handoff = board.shots['A-ride--handoff']
assert.deepEqual([handoff.cast, handoff.follows], [['mara', 'theo'], 'A-ride--fix'])
assert.deepEqual(prompts['A-ride--handoff'].references, [{ kind: 'shot', label: 'A-ride--fix', n: 2 }], 'no look is approved yet, so none goes with it')
assert.deepEqual(handoff.parts.map(part => part.key), PART_KEYS, 'every part, in its order')
assert.equal(handoff.prompts.start, joinParts(handoff.parts), 'the prompt is the parts joined')
assert.deepEqual(handoff.prompts.start.split('\n').map(line => line.split(':')[0]), ['Use', 'Scene', 'Set', 'People', 'Composition', 'Camera', 'Avoid'], 'a labelled line a part with words')
assert.match(handoff.prompts.start, /^People: Mara is a woman in her 30s, round face, short dark curls, .*\. Theo is a man in his 60s, lean face, .*\./m, 'a person with no look yet is described in words')
assert.match(handoff.prompts.start, /Reference 1 is the layout: .* Reference 2 is the moment before: keep the same place, light and colours\./)
assert.match(handoff.prompts.start, /closed-mouth smiles/, 'the skill\'s default look of people')
assert.match(handoff.prompts.start, /never bare/, 'and of places')
const hook = board.shots['A-ride--hook']
assert.match(hook.prompts.start, /^Composition: .*Keep the top centre plain and empty for the edit\.$/m, 'the caption band, named in Composition')
assert.match(hook.prompts.start, /^Avoid: .*the brand's colours, deep teal and dark blue\.$/m, 'a hook keeps the brand\'s colours out, in plain colour words')
assert.doesNotMatch(hook.prompts.start.split('\n').find(line => line.startsWith('Avoid:')), /night/, 'the colour the brand calls night is never named: a night scene would avoid night')
assert.doesNotMatch(board.shots['A-ride--ride'].prompts.start, /deep teal and dark blue/, 'only the hook does')
assert.deepEqual(['#059669', '#0F2028', '#0b1020', '#f97316', '#fcc419', '#d1fae5', '#111111', '#f5f5f4'].map(colourWords), ['deep green', 'dark teal', 'dark blue', 'orange', 'yellow', 'pale green', 'black', 'white'])
const nightHook = pictureParts({ size: 'MS', angle: 'eye level' }, { scene: 'A street market at night under strings of bulbs' }, { brief: { brand: [{ name: 'night', hex: '#0b1020' }] }, hook: true }).find(part => part.key === 'avoid').text
assert.match(nightHook, /the brand's colours, dark blue\.$/)
assert.doesNotMatch(nightHook, /night/)
assert.deepEqual(prompts['A-ride--hook'].check, { band: { words: 'top centre', box: hook.superBox } }, 'the picture check knows where the caption goes')
assert.deepEqual(readCast(join(here, 'cast/round-1')).problems, [])
ok('the cast and the parts: who is in each shot, the images each picture sends, the parts in order joined as labelled lines, each person with no look yet described in words, the default look, the caption band, and the hook\'s brand colours in plain colour words, "night" as dark blue')

// ---- The prompt check: each kind caught, a clean prompt passed, Avoid left out.
const parts = fields => PART_KEYS.map(key => ({ key, head: key, text: fields[key] ?? '' }))
const kinds = fields => checkPrompt(parts(fields)).map(line => line.kind)
assert.deepEqual(checkPrompt(hook.parts, { angle: hook.angle }), [], 'a clean prompt passes')
assert.deepEqual(checkPrompt(board.shots['A-ride--fix'].parts, { angle: 'high' }), [])
assert.deepEqual(kinds({ camera: 'Eye level.', scene: 'A bird\'s-eye view of the bench.' }), ['camera'])
assert.deepEqual(checkPrompt(parts({ camera: 'Eye level, looking straight on.' }), { angle: 'high' }).map(line => line.text), ['Camera height: it says eye level and high. Keep one.'])
assert.deepEqual(kinds({ scene: 'She looks down at the tyre.', light: 'Light from above.', camera: 'Eye level.' }), [], 'light from above and a look down are no camera height')
assert.deepEqual(kinds({ scene: 'A quiet street at night.', light: 'Morning sun.' }), ['time'])
assert.deepEqual(kinds({ scene: 'A sunny daylight street.', light: 'Evening glow.' }), [], 'daylight goes with evening')
assert.deepEqual(kinds({ light: 'Soft diffused light, hard shadows.' }), ['light'])
assert.deepEqual(kinds({ scene: 'Indoors at the bench.', set: 'An outdoor market.' }), ['place'])
assert.deepEqual(checkPrompt(parts({ scene: 'The mannequin stands by the grey box, a third of the frame wide.' })).map(line => line.text), ['Words from the sketch: mannequin, grey box, a third of the frame. Name the real thing instead.'])
assert.deepEqual(kinds({ scene: 'The bike takes 40% of the frame, by the label.' }), ['sketch'])
assert.deepEqual(kinds({ scene: 'x'.repeat(PROMPT_MAX) }), ['long'])
assert.deepEqual(checkPrompt(parts({ scene: 'A sign that reads OPEN, the shop\'s logo, the phone screen shows the app.' })).map(line => line.text), ['Asks the model to draw text: sign that reads. It goes on in the edit.', 'Asks the model to draw a logo: logo. It goes on in the edit.', 'Asks the model to draw an app screen: screen shows. The real screen goes in the edit.'])
assert.deepEqual(kinds({ avoid: 'text, logos, lit phone screens, the mannequin' }), [], 'Avoid names what to keep out')
ok('the prompt check: camera height, time of day, light, indoors and outdoors, words from the sketch, over 900 characters, and asking for text, a logo or an app screen, each caught; a clean prompt and Avoid pass')

// ---- The picture check: its words, its price on the button, and the clips' lengths.
const answer = json => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] } }], usageMetadata: { promptTokenCount: 1420, candidatesTokenCount: 60 } })
const band = { words: 'top centre', box: { x: 29.2, y: 5.6, w: 41.7, h: 14.8 } }
assert.deepEqual(checkWarnings(answer({ teeth: true, text: false, hands: true, band: 'text', screen: true }), band), ['Teeth showing', 'Extra or broken fingers', 'Text in the caption band', 'A drawn phone screen'])
assert.deepEqual(checkWarnings(answer({ teeth: false, text: true, band: 'busy' }), band), ['Garbled or made-up text', 'Something in the caption band'])
assert.deepEqual(checkWarnings(answer({ band: 'text' }), null), [], 'no caption, no band to look at')
assert.match(checkQuestion(band), /from 29\.2% to 70\.9% of the width/)
assert.ok(checkCost(answer({})) < CHECK_MODEL.price, `a check costs ${checkCost(answer({}))}, under the ${CHECK_MODEL.price} the button adds`)
const nano = findModel('google/nano-banana-2.1/edit')
const priced = modelChoices({ 'A-ride--handoff': { size: [1920, 1080], prompt: handoff.prompts.start, references: 4, extra: CHECK_MODEL.price } }).find(model => model.id === nano.id)
assert.equal(priced.prices['A-ride--handoff'], Math.round((estimatePrice(nano, [1920, 1080], handoff.prompts.start, 4) + CHECK_MODEL.price) * 1e6) / 1e6, 'the button\'s price has the sketch, 3 references and the check')
assert.deepEqual(MODELS.map(model => [model.id, model.references]).filter(([, count]) => count < 4), [['qwen-image-3.0/edit', 3]], 'one model takes fewer than 4 images')
const seedance = findVideoModel('bytedance/seedance-2.0/image-to-video')
assert.deepEqual([hook.hook, hook.clipSeconds[seedance.id], board.shots['A-ride--ride'].clipSeconds['kwaivgi/kling-v3.0-std/image-to-video']], [true, clipSeconds(seedance, 3), 3], 'a 3 s hook is made 4 s, Seedance\'s shortest; a 2 s shot on Kling 3 s')
ok('the picture check: plain words for teeth, made-up text, fingers, the caption band and a drawn screen; its price in the button\'s; clips sized to the shot')

// ---- What the scripts refuse, before anything is sent.
const mockMedia = join(repo, 'media')
mkdirSync(mockMedia)
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24', '-t', '4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(mockMedia, 'clip.mp4')])
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=24000', '-t', '1.5', join(mockMedia, 'line.wav')])
const browser = await launchChromium()
const painter = await browser.newPage({ viewport: { width: 1536, height: 1024 } })
await painter.setContent('<body style="margin:0;display:grid;place-items:center;height:100vh;background:#c9a36b;color:#fff;font:700 120px system-ui">picture</body>')
const image = await painter.screenshot()
await painter.close()
const mock = await startMediaMock({ video: readFileSync(join(mockMedia, 'clip.mp4')), audio: readFileSync(join(mockMedia, 'line.wav')), image, lastFrame: image })
const atlas = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
const env = { ...process.env, ...atlas }
const generate = (label, extra = []) => runScript('blockout/scripts/generate.mjs', ['.storyboard/bikes', '--round', '1', '--variant', 'A-ride', '--screen', label, ...extra], env)
assert.match(generate('handoff', ['--model', 'qwen-image-3.0/edit']).out, /Make shot 2's picture first: this shot continues from it, so it goes with the sketch\./)
assert.equal(mock.requests.length, 0, 'nothing went to Atlas Cloud')
ok('the scripts refuse before anything is sent: a shot whose shot before has no picture; a look not approved yet stops nothing')

// ---- A helper keeps running while the skills update: it reads jobs.mjs again once it changed, so a job
// added since it started runs. One started before Cast answered "not found" to Make options.
const jobsCopy = join(repo, 'jobs-copy/jobs.mjs')
mkdirSync(join(repo, 'jobs-copy'))
cpSync(join(skills, 'design-loop/scripts/jobs.mjs'), jobsCopy)
cpSync(join(skills, 'design-loop/scripts/agent-status.mjs'), join(repo, 'jobs-copy/agent-status.mjs'))
const startedJobs = await import(pathToFileURL(jobsCopy).href)
assert.ok((await startedJobs.jobsNow()).JOBS.includes('cast'))
writeFileSync(jobsCopy, readFileSync(jobsCopy, 'utf8').replace('  cast: script(', "  look: script('../../storyboard/scripts/cast.mjs'),\n  cast: script("))
utimesSync(jobsCopy, new Date(), new Date(Date.now() + 5000))
assert.deepEqual([startedJobs.JOBS.includes('look'), (await startedJobs.jobsNow()).JOBS.includes('look')], [false, true], 'the job added since runs')
ok('a running helper reads jobs.mjs again once it changed: a job added since it started runs')

// ---- The studio, with the studio server, which makes everything, and a helper waiting for notes.
const studio = await startStudio(atlas)
const inbox = spawn(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), '.storyboard/bikes'], { cwd: repo, env })
process.on('exit', () => inbox.kill())
let inboxOut = ''
inbox.stdout.on('data', (chunk) => { inboxOut += chunk })
inbox.stderr.on('data', (chunk) => { inboxOut += chunk })
const errors = []
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open({ colorScheme = 'light', options = DESKTOP, hash = '#b=make' } = {}) {
  const context = await browser.newContext({ ...options, colorScheme, permissions: ['clipboard-read', 'clipboard-write'] })
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
  await page.goto(pathToFileURL(roundFile).href + hash)
  await page.waitForSelector('body[data-ready="true"]')
  await page.waitForFunction(() => document.body.dataset.agent === 'listening', null, { timeout: 8000 })
  return page
}
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
const words = locator => locator.evaluate(node => node.innerText.replace(/\s+/g, ' ').trim())
const castCard = (target, id) => target.locator(`.cast-card[data-person="${id}"]`)
const cell = (target, id, kind) => target.locator(`.make-row[data-shot="A-ride--${id}"] .make-cell[data-kind="${kind}"]`)
const generated = () => mock.requests.filter(request => request.path === '/api/v1/model/generateImage').map(request => JSON.parse(request.body))
const uploads = () => mock.requests.filter(request => request.path === '/api/v1/model/uploadMedia').map(request => /filename="([^"]+)"/.exec(request.body.toString('latin1'))?.[1])
const imagesOf = body => Object.values(body).find(Array.isArray)
const settle = page => page.waitForFunction(() => jobs.size === 0, null, { timeout: 60000 })

const page = await open()
assert.equal(await page.evaluate(() => document.body.dataset.boardView), 'make')
assert.equal(await page.locator('#cast .cast-title').textContent(), 'Cast')
// Folded: a line a person, and no card until one is opened.
assert.deepEqual(await page.locator('.cast-row-words').allTextContents(), ['Mara · no look yet · in shots 1, 3 and 4', 'Theo · no look yet · in shots 2 and 3'])
assert.equal(await page.locator('.cast-card').count(), 0)
assert.ok(await page.locator('#cast').evaluate(cast => cast.getBoundingClientRect().height) < 200, 'the folded Cast takes little of the page')
// Pictures never wait for a look: Make with its price, and a calm line whose last words open the person.
const firstHookPrice = await page.evaluate(() => picturePrice(BOARD.shots['A-ride--hook']))
assert.equal(await words(cell(page, 'hook', 'picture').locator('.board-main')), `Make · ${money(firstHookPrice)}`)
assert.equal(await words(cell(page, 'hook', 'picture').locator('.make-looks-line')), 'Mara\'s look isn\'t approved yet, so she may look different from shot to shot. Approve her look')
assert.equal(await words(cell(page, 'fix', 'picture').locator('.make-looks-line')), 'Theo\'s look isn\'t approved yet, so he may look different from shot to shot. Approve his look')
assert.deepEqual(await page.locator('.make-head[data-column="picture"] .make-looks-line').allTextContents(), ['Mara\'s and Theo\'s looks aren\'t approved yet, so they may look different from shot to shot. Approve their looks'], 'once in the column')
const left = await page.evaluate(() => { const left = leftToMake(); return { pictures: left.pictures.map(shot => shot.n), cost: money(left.cost) } })
assert.deepEqual(left.pictures, [1, 2, 3, 4], 'shot 3\'s picture counts, though it waits for shot 2\'s')
assert.equal(await words(page.locator('#make-view .make-all-button')), `Make all · about ${left.cost}`, 'Make all makes the 4 pictures, shot 3\'s once shot 2\'s is made')
assert.equal(await page.locator('.make-done', { hasText: 'look approved in the Cast' }).count(), 0)
assert.equal(await words(cell(page, 'hook', 'clip')), 'Not made Choose a picture first Film this yourself Find a free clip', 'a clip never waits on a look: it starts from the chosen picture')
await cell(page, 'hook', 'picture').locator('.board-looks-link').click()
assert.equal(await page.evaluate(() => document.activeElement.dataset.person), 'mara', 'the link opens her card')
assert.equal(await page.locator('.cast-row[aria-expanded="true"] .cast-row-words').textContent(), 'Mara · no look yet · in shots 1, 3 and 4')
assert.equal(await castCard(page, 'mara').locator('.cast-pill').textContent(), 'No look yet')
assert.equal(await words(castCard(page, 'mara').locator('.cast-line')), 'No look yet. Make 2 to 4 options, then pick one with Use this look.')
assert.equal(await words(castCard(page, 'mara').locator('.cast-shots')), 'In shots 1, 3 and 4')
assert.equal(await castCard(page, 'mara').locator('.cast-pick-made').count(), 0, 'nothing made of her shots to pick from yet')
const lookEach = board.castPrices['google/nano-banana-2.1/edit']
assert.equal(await words(castCard(page, 'mara').locator('.cast-make')), `Make 2 options · ${money(2 * lookEach)}`)
await page.locator('.cast-count button', { hasText: '3' }).click()
assert.equal(await words(castCard(page, 'mara').locator('.cast-make')), `Make 3 options · ${money(3 * lookEach)}`, 'How many moves the price')
await page.locator('.cast-count button', { hasText: '2' }).click()
// A studio server older than the page answers "not found" to Make options: the card says so in plain words,
// with Try again, and nothing is spent.
await page.route(/\/cast\?/, route => route.fulfill({ status: 404, body: 'not found', headers: { 'Access-Control-Allow-Origin': 'null', 'Content-Type': 'text/plain; charset=utf-8' } }))
await castCard(page, 'mara').locator('.cast-make').click()
await page.waitForFunction(() => document.querySelector('.cast-card[data-person="mara"] .cast-pill')?.textContent === 'Didn\'t work')
assert.equal(await words(castCard(page, 'mara').locator('.cast-line')), 'The studio on this Mac is older than this page, so it can\'t make the look. Ask your agent to restart it: serve.mjs start.')
assert.equal(await words(castCard(page, 'mara').locator('.cast-make')), `Try again · ${money(2 * lookEach)}`)
assert.ok(await castCard(page, 'mara').locator('.cast-make').evaluate(button => button.classList.contains('primary')))
await page.unroute(/\/cast\?/)
assert.deepEqual([generated().length, uploads().length], [0, 0], 'nothing was made or sent')
ok('the Cast folded to a line a person; pictures never wait for a look: Make with its price and "Mara\'s look isn\'t approved yet, so she may look different from shot to shot. Approve her look", once in the column too, whose link opens her card; Make all for pictures; a studio server older than the page said plainly, with Try again')

// Make 2 options of Mara: the look sheet and the cast prompt, on the picture model picked.
await castCard(page, 'mara').locator('.cast-make').click()
await page.waitForFunction(() => document.querySelector('.cast-card[data-person="mara"] .board-progress-line'))
await settle(page)
assert.equal(await castCard(page, 'mara').locator('.cast-option').count(), 2)
assert.equal(await castCard(page, 'mara').locator('.cast-pill').textContent(), 'Pick one')
assert.deepEqual(await castCard(page, 'mara').locator('.cast-use').allTextContents(), ['Use this look', 'Use this look'])
const lookRequests = generated()
assert.equal(lookRequests.length, 2)
assert.ok(lookRequests.every(body => body.model === 'google/nano-banana-2.1/edit' && imagesOf(body).length === 1 && /^People: Mara, a woman in her 30s, round face, short dark curls/m.test(body.prompt)), JSON.stringify(lookRequests[0]))
assert.deepEqual(uploads(), ['cast-mara.png'])
assert.ok(existsSync(join(videoDir, 'cast/mara-1.png')) && existsSync(join(videoDir, 'cast/mara-2.json')))
// The clips wait on a picture: each clip cell says so, and the Clip head has only its Model.
assert.equal(await page.locator('.make-head[data-column="clip"] .make-done').count(), 0)
if (shotsDir) {
  await page.locator('#cast').scrollIntoViewIfNeeded()
  await shoot(page, 'cast-strip-options-1440.png')
}
// Use this look on the second option, from the large view; its button under it does the same.
const chosen = await castCard(page, 'mara').locator('.cast-option').nth(1).getAttribute('data-file')
await castCard(page, 'mara').locator('.cast-option').first().locator('.cast-open').click()
const largeWords = () => page.locator('#large-view').evaluate(view => ['.large-title', '.large-about', '.large-count', '.large-use'].map(part => view.querySelector(part).textContent))
assert.deepEqual([(await largeWords())[0], ...(await largeWords()).slice(2)], ['Mara\'s look', '1 of 2', 'Use this look'], 'a look opens large')
await page.keyboard.press('ArrowRight')
await page.keyboard.press('Enter')
await settle(page)
await page.waitForFunction(() => document.querySelector('#large-view .large-use').textContent === 'Chosen ✓')
await page.keyboard.press('Escape')
assert.ok(await page.evaluate(() => document.activeElement.classList.contains('cast-open')), 'back on the look that opened it')
assert.equal(await castCard(page, 'mara').locator('.cast-pill').textContent(), 'Approved ✓')
assert.equal(await words(castCard(page, 'mara').locator('.cast-line')), 'Every picture of Mara is made with this look.')
assert.equal(await castCard(page, 'mara').locator(`.cast-option[data-file="${chosen}"] .cast-use`).textContent(), 'Using this look ✓')
assert.deepEqual(JSON.parse(readFileSync(join(videoDir, 'cast/approved.json'), 'utf8')), { mara: chosen })
assert.equal(await cell(page, 'hook', 'picture').locator('.make-looks-line').count(), 0, 'Mara has her look')
assert.equal(await page.locator('.cast-row[data-state="approved"] .cast-row-words').textContent(), 'Mara · look approved ✓ · in shots 1, 3 and 4')
assert.deepEqual(await page.locator('.make-head[data-column="picture"] .make-looks-line').allTextContents(), ['Theo\'s look isn\'t approved yet, so he may look different from shot to shot. Approve his look'])
assert.equal(await page.evaluate(() => PROMPTS['A-ride--hook'].references.map(item => item.file).join()), `cast/${chosen}`, 'shot 1 sends her look now, with no reload')
assert.match(await page.evaluate(() => BOARD.shots['A-ride--hook'].prompts.start), /^People: The woman in reference 2 is Mara: keep her face, hair and outfit exactly\./m)
assert.equal(generated().length, 2, 'approving sends nothing to Atlas Cloud')
ok('making and approving a look: 2 options from the look sheet with the cast prompt, Pick one, Use this look, Approved ✓ in place with no reload; approval costs nothing; shot 1 sends her look and names it at once')

// Shot 1's picture sends the sketch and Mara's look; the check finds teeth and words in the band.
mock.state.check = { teeth: true, band: 'text' }
const hookPrice = await page.evaluate(() => picturePrice(BOARD.shots['A-ride--hook']))
assert.equal(await words(cell(page, 'hook', 'picture').locator('.board-main')), `Make · ${money(hookPrice)}`)
const spentBefore = await page.evaluate(() => spentHere)
await cell(page, 'hook', 'picture').locator('.board-main').click()
await settle(page)
mock.state.check = {}
const hookRequest = generated().at(-1)
assert.equal(imagesOf(hookRequest).length, 2, 'the sketch and Mara\'s look')
assert.deepEqual(uploads().slice(-2), ['round-1-A-ride--hook.png', chosen])
assert.equal(hookRequest.prompt, await page.evaluate(() => PROMPTS['A-ride--hook'].text), 'the prompt as built again with her look')
const hookRecord = JSON.parse(readFileSync(join(videoDir, 'generated/round-1-A-ride--hook-1.json'), 'utf8'))
assert.deepEqual(hookRecord.check.warnings, ['Teeth showing', 'Text in the caption band'])
assert.deepEqual(hookRecord.references, [{ kind: 'cast', id: 'mara', file: `cast/${chosen}` }])
assert.equal(await words(cell(page, 'hook', 'picture').locator('.make-check-line')), 'Teeth showing · Text in the caption band')
const check = mock.requests.filter(request => request.path.endsWith(':generateContent')).at(-1)
assert.equal(check.path, `/v1/models/${CHECK_MODEL.id}:generateContent`)
assert.match(JSON.parse(check.body).contents[0].parts[1].text, /the caption band, top centre/)
const checkJob = ledgerJobs().filter(job => job.model === CHECK_MODEL.id).at(-1)
assert.ok((checkJob.billed ?? checkJob.estimate) > 0, 'the check is in the ledger at its price')
assert.deepEqual([hookRecord.fake, hookRecord.cost ?? 0, hookRecord.check.cost, await page.evaluate(() => spentHere)], [true, 0, 0, spentBefore], 'the fake\'s record keeps the picture and its check at 0, so nothing is added to what was spent')
ok('shot 1\'s picture: the sketch and Mara\'s look go up and to the model, the prompt as built; the picture check runs in the same job and its warnings show in the cell')

// Shot 2's picture, made before Theo has a look: the sketch alone goes, and the prompt describes him.
assert.equal(await words(cell(page, 'handoff', 'picture')), 'Not made Make shot 2\'s picture first: this shot continues from it, so it goes with the sketch.')
await cell(page, 'fix', 'picture').locator('.board-main').click()
await settle(page)
const fixRequest = generated().at(-1)
assert.equal(imagesOf(fixRequest).length, 1, 'the sketch alone')
assert.match(fixRequest.prompt, /^People: Theo is a man in his 60s, lean face, short grey beard/m)
assert.equal(await cell(page, 'fix', 'picture').locator('.make-pill').textContent(), 'Chosen ✓')
assert.equal(await words(cell(page, 'fix', 'picture').locator('.make-use-look')), 'Use as Theo\'s look')
// Theo's card lists the pictures made of his shots; one becomes his look with no call to Atlas Cloud.
await page.locator('.cast-item[data-person="theo"] .cast-row').click()
await castCard(page, 'theo').locator('.cast-pick-made').click()
assert.deepEqual(await castCard(page, 'theo').locator('.cast-made-option').evaluateAll(items => items.map(item => [item.dataset.file, item.innerText.replace(/\s+/g, ' ').trim()])), [['round-1-A-ride--fix-1.png', 'Shot 2 · chosen Use this look']], 'each shot\'s chosen picture first')
assert.equal(await castCard(page, 'theo').locator('.cast-made-all').count(), 0, 'no Show all when the chosen ones are all there is')
await shoot(page, 'cast-pick-made-1440.png')
const atlasCalls = mock.requests.length
await castCard(page, 'theo').locator('.cast-made-use').click()
await settle(page)
assert.deepEqual(mock.requests.slice(atlasCalls).map(request => request.path).filter(path => path !== '/public/v1/balance'), [], 'nothing was made or sent: the studio only asked the balance after the job')
const theoLook = JSON.parse(readFileSync(join(videoDir, 'cast/approved.json'), 'utf8')).theo
assert.equal(theoLook, 'theo-1.png')
const theoRecord = JSON.parse(readFileSync(join(videoDir, 'cast/theo-1.json'), 'utf8'))
assert.deepEqual([theoRecord.from, theoRecord.cost, theoRecord.name], ['generated/round-1-A-ride--fix-1.png', 0, 'From shot 2'])
assert.ok(readFileSync(join(videoDir, 'cast/theo-1.png')).equals(readFileSync(join(videoDir, 'generated/round-1-A-ride--fix-1.png'))), 'the picture itself is his look')
assert.equal(await castCard(page, 'theo').locator('.cast-pill').textContent(), 'Approved ✓')
assert.deepEqual([await cell(page, 'fix', 'picture').locator('.make-use-look').count(), await page.locator('.make-looks-line').count()], [0, 0], 'everyone has a look: no line, no Use as')
// Shot 3 sends 4 images now: a model that takes 3 refuses before anything is sent.
const beforeRefuse = mock.requests.length
assert.match(generate('handoff', ['--model', 'qwen-image-3.0/edit']).out, /Qwen Image 3\.0 takes 3 reference images, and this shot needs 4: its sketch, Mara's look, Theo's look, shot 2's picture\. Pick a model that takes more\./)
assert.equal(mock.requests.length, beforeRefuse)
await cell(page, 'handoff', 'picture').locator('.board-main').click()
await settle(page)
const handoffRequest = generated().at(-1)
assert.equal(imagesOf(handoffRequest).length, 4, 'the sketch, Mara, Theo and shot 2\'s picture')
assert.deepEqual(uploads().slice(-4), ['round-1-A-ride--handoff.png', chosen, theoLook, 'round-1-A-ride--fix-1.png'])
assert.deepEqual(JSON.parse(readFileSync(join(videoDir, 'generated/round-1-A-ride--handoff-1.json'), 'utf8')).references.map(item => item.file), [`cast/${chosen}`, `cast/${theoLook}`, 'generated/round-1-A-ride--fix-1.png'])
ok('a picture made becomes a look: shot 2\'s picture, made while Theo had no look, sends the sketch alone and describes him; Pick from pictures you made lists it and Use this look approves it with no call to Atlas Cloud; then shot 3 sends the sketch, both looks and shot 2\'s chosen picture, in the order its prompt names them, and a model that takes 3 images refuses it')

// The models: shot 3 sends 4 images, so a model that takes 3 is not offered there; shot 1 may use it.
await page.evaluate(() => pickModel('qwen-image-3.0/edit'))
assert.deepEqual(await page.evaluate(() => [modelFor('A-ride--hook').id, modelFor('A-ride--handoff').id]), ['qwen-image-3.0/edit', 'google/nano-banana-2.1/edit'])
await page.keyboard.press('m')
await page.evaluate(() => { showShot('A-ride--handoff'); setTab('make') })
assert.equal(await page.evaluate(() => document.body.dataset.boardView), 'board')
assert.equal(await page.locator('#model-name').textContent(), 'Nano Banana 2.1', 'shot 3 shows the model it is made with')
assert.equal(await page.locator('#model-list [data-id="qwen-image-3.0/edit"]').getAttribute('aria-disabled'), 'true')
assert.match(await page.locator('#model-list [data-id="qwen-image-3.0/edit"] .model-option-hint').textContent(), /^Takes 3 images at most\. This shot sends 4/)
await page.evaluate(() => pickModel('google/nano-banana-2.1/edit'))
ok('the models: a shot with people is offered only models that take every image it sends; the picked one is used where it fits')

// The shot panel: the faces, the parts with their own Note, and Full prompt folded below.
assert.deepEqual(await page.locator('.board-shot-head .board-face-name').allTextContents(), ['Mara', 'Theo'])
assert.ok(await page.locator('.board-shot-head .board-face img').count() === 2, 'each face is the approved look')
assert.deepEqual(await page.locator('.board-part .board-part-name').allTextContents(), ['Use', 'Scene', 'Set', 'People', 'Composition', 'Camera', 'Avoid'])
assert.equal(await page.locator('.board-part .prompt-note-button').count(), 7, 'a Note on each part')
assert.equal(await page.locator('details[data-fold="picture"] summary').textContent(), 'Full prompt')
assert.equal(await page.locator('details[data-fold="picture"]').evaluate(details => details.open), false)
await page.locator('.board-part[data-part="camera"] .prompt-note-button').click()
assert.equal(await page.locator('.prompt-note textarea').getAttribute('placeholder'), 'What should change in this part?')
await page.keyboard.type('Make it a low angle, looking up at them.')
await page.keyboard.press('Enter')
const message = await page.evaluate(() => promptNoteLines({ pins: notes.pins }).join('\n'))
assert.match(message, /- Pin \d+, Shot 3 \(Hand back\) · picture prompt, Camera part: Make it a low angle, looking up at them\.\n {2}Field: "start\.camera" of shot handoff in \.storyboard\/bikes\/round-1\/A-ride\.board\.json\./)
assert.match(message, /write start as parts first when it is one line/)
// Shot 4's prompt check, one line in the panel.
await page.evaluate(() => showShot('A-ride--ride'))
assert.deepEqual(await page.locator('.board-checks .board-check').allTextContents(), ['Time of day: it says morning and night. Keep one.'])
// The check and the parts under it, at the top of the panel.
if (shotsDir) await page.locator('.board-checks').evaluate(list => list.scrollIntoView({ block: 'start' }))
await shoot(page, 'shot-panel-parts-check-1440.png')
// Shot 1's picture card: the picture, with what the check found under it.
await page.evaluate(() => showShot('A-ride--hook'))
assert.equal(await words(page.locator('.board-picture-check')), 'Teeth showing · Text in the caption band')
assert.equal(await page.locator('.board-picture-check').getAttribute('data-found'), 'true')
assert.match(await page.locator('#results .result-check').first().textContent(), /^⚠ Teeth showing · Text in the caption band$/)
await page.locator('.board-picture-check').scrollIntoViewIfNeeded()
await shoot(page, 'picture-check-warning-1440.png')
ok('the shot panel: a face per person, the picture prompt as labelled parts each with its own Note, whose note names "start.camera"; Full prompt folded; shot 4\'s prompt check as one line; the picture check under the chosen picture and on its thumbnail')
await page.context().close()

// ---- Phone and desktop, light and dark: the Cast fits, 44 px targets on the phone, no sideways scroll.
for (const colorScheme of ['light', 'dark']) {
  const phone = await open({ colorScheme, options: PHONE })
  assert.equal(await phone.evaluate(() => document.body.dataset.boardView), 'make')
  assert.deepEqual(await phone.locator('.cast-row-words').allTextContents(), ['Mara · look approved ✓ · in shots 1, 3 and 4', 'Theo · look approved ✓ · in shots 2 and 3'])
  await phone.locator('.cast-item[data-person="mara"] .cast-row').tap()
  assert.equal(await phone.locator('.cast-card').count(), 1)
  assert.ok(await phone.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.make-view, .cast')].every(node => node.scrollWidth <= node.clientWidth + 1)), 'no sideways scroll')
  const small = await phone.evaluate(() => [...document.querySelectorAll('.cast button, .board-looks-link, .make-use-look')].filter(button => button.checkVisibility()).map(button => [button.textContent.trim(), button.getBoundingClientRect()]).filter(([, box]) => box.height < 44 || box.width < 44).map(([text]) => text))
  assert.deepEqual(small, [], 'every Cast button is 44 px or more')
  await phone.locator('#cast').scrollIntoViewIfNeeded()
  await shoot(phone, `cast-phone-${colorScheme}.png`)
  await phone.context().close()
  const desktop = await open({ colorScheme })
  assert.ok(await desktop.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth))
  if (colorScheme === 'dark') await shoot(desktop, 'cast-strip-dark-1440.png')
  await desktop.context().close()
  ok(`${colorScheme}: the Cast on a phone at 390 x 844, cards stacked, 44 px targets, no sideways scroll; on a desktop at 1440 x 900`)
}

// ---- The shot panel's names and the narrator's line, in a video of longer names, on its second round, so
// the panel's head says what changed too.
const folder = join(repo, '.storyboard/names')
cpSync(join(here, 'cast'), folder, { recursive: true })
const people = JSON.parse(readFileSync(join(folder, 'round-1/cast.json'), 'utf8')).cast
writeFileSync(join(folder, 'round-1/cast.json'), JSON.stringify({ cast: [...people, { ...people[0], id: 'eva', name: 'Evangeline' }, { ...people[1], id: 'bart', name: 'Bartholomew' }] }))
const buildNames = name => execFileSync(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), `.storyboard/names/${name}`], { cwd: repo, env: quiet })
buildNames('round-1')
cpSync(join(folder, 'round-1'), join(folder, 'round-2'), { recursive: true })
const ride = JSON.parse(readFileSync(join(folder, 'round-2/A-ride.board.json'), 'utf8'))
const [first, second, third, last] = ride.shots
Object.assign(first, { vo: '"Flat tyre before work?"' })
Object.assign(second, { cast: ['theo', 'eva'], action: 'Theo and Evangeline fit a new inner tube.', vo: '“It is fixed while you wait.”' })
Object.assign(third, { cast: ['mara', 'theo', 'eva', 'bart'], vo: '"Ready?" she asks. "Ready."' })
Object.assign(last, { vo: 'Say "book a repair" today.' })
writeFileSync(join(folder, 'round-2/A-ride.board.json'), JSON.stringify(ride))
buildNames('round-2')
for (const [size, options] of [['1500', { viewport: { width: 1500, height: 900 } }], ['phone', PHONE]]) {
  const context = await browser.newContext(options)
  const panel = await context.newPage()
  await panel.goto(pathToFileURL(join(folder, 'round-2.html')).href + '#b=board')
  await panel.waitForSelector('body[data-ready="true"]')
  if (size === 'phone') await panel.locator('#bar-image').tap()
  const head = id => panel.evaluate((label) => {
    showShot(label)
    const edge = document.querySelector('.board-shot-head').getBoundingClientRect()
    const chips = [...document.querySelectorAll('.board-shot-head .board-face')].map(chip => chip.getBoundingClientRect())
    return { chips: chips.length, rows: new Set(chips.map(chip => Math.round(chip.top))).size, out: chips.filter(chip => chip.left < edge.left || chip.right > edge.right - 12).length, cut: [...document.querySelectorAll('.board-shot-head .board-face-name')].filter(name => name.scrollWidth > name.clientWidth).length, line: document.querySelector('.board-vo-line').textContent }
  }, `A-ride--${id}`)
  assert.equal((await head('hook')).line, 'Flat tyre before work?', 'the marks round the line are the panel\'s own')
  assert.deepEqual(await head('fix'), { chips: 2, rows: 1, out: 0, cut: 0, line: 'It is fixed while you wait.' }, size)
  await panel.waitForTimeout(300)
  await shoot(panel, `shot-panel-names-${size}.png`)
  assert.deepEqual(await head('handoff'), { chips: 4, rows: 2, out: 0, cut: 0, line: '"Ready?" she asks. "Ready."' }, size)
  assert.equal((await head('ride')).line, 'Say "book a repair" today.', 'marks inside a line stay')
  await context.close()
}
ok('the shot panel at 1500 px and on a phone: the names in the shot whole and inside it, on two rows when one is short; a line with its own quote marks in one pair')

// ---- Export: each start-frame prompt says which images go with it, and the approved looks come along.
const exported = runScript('storyboard/scripts/export.mjs', ['.storyboard/bikes/round-1'], quiet)
assert.equal(exported.code, 0, exported.out)
const shotsMd = readFileSync(join(videoDir, 'final/shots.md'), 'utf8')
assert.match(shotsMd, /> Send these images, in this order: 1 03-handoff\.start\.png, 2 look-mara\.png \(Mara's look\), 3 look-theo\.png \(Theo's look\), 4 shot 2's approved picture/)
assert.ok(['look-mara.png', 'look-theo.png'].every(file => existsSync(join(videoDir, 'final', file))))
ok('export: each start-frame prompt names the images that go with it, in order, and the approved looks are copied in')

assert.deepEqual(errors, [], 'no page errors')
assert.ok(!inboxOut.includes(MOCK_KEY), 'the inbox prints no key')
inbox.kill()
await mock.close()
await browser.close()
await studio.stop()
console.log('cast checks passed')
