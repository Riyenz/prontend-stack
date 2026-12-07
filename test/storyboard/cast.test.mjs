// The cast, the picture prompt's parts and checks, and the picture check, on a generic board of a bike
// repair shop: 4 shots, Mara in shots 1, 3 and 4, Theo in 2 and 3, and shot 3 continuing from shot 2.
// The prompt parts joined in order, each person named by their reference; the prompt check catching each
// case and passing a clean prompt; the picture check's words and price; the clip lengths. Then the studio
// against inbox.mjs and the media mock, so no key is needed and nothing is spent: the Cast strip's states,
// making 2 options and approving one, the shots that wait for a look saying so on their buttons, the
// images each picture sends (the sketch, each person's look and the shot before's chosen picture), the
// models a shot may use, the parts with their own Note, a check warning in the shot panel and one on a
// picture. Last the phone at 390 x 844 and the desktop at 1440 x 900, light and dark. storyboard.test.mjs
// runs it after makeview.test.mjs.
// Run: node test/storyboard/cast.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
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
import { checkPrompt, joinParts, PART_KEYS, PROMPT_MAX } from '../../skills/storyboard/scripts/picture.mjs'
import { clipSeconds, findVideoModel } from '../../skills/storyboard/scripts/video-models.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-cast-'))
const videoDir = join(repo, '.storyboard/bikes')
cpSync(join(here, 'cast'), videoDir, { recursive: true })
const quiet = { ...process.env, ATLASCLOUD_API_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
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
assert.deepEqual(prompts['A-ride--handoff'].references, [{ kind: 'cast', id: 'mara', name: 'Mara', file: null }, { kind: 'cast', id: 'theo', name: 'Theo', file: null }, { kind: 'shot', label: 'A-ride--fix', n: 2 }])
assert.deepEqual(handoff.parts.map(part => part.key), PART_KEYS, 'every part, in its order')
assert.equal(handoff.prompts.start, joinParts(handoff.parts), 'the prompt is the parts joined')
assert.deepEqual(handoff.prompts.start.split('\n').map(line => line.split(':')[0]), ['Use', 'Scene', 'Set', 'People', 'Composition', 'Camera', 'Avoid'], 'a labelled line a part with words')
assert.match(handoff.prompts.start, /^People: The woman in reference 2 is Mara: keep her face, hair and outfit exactly\. The man in reference 3 is Theo: keep his face, hair and outfit exactly\./m)
assert.match(handoff.prompts.start, /Reference 1 is the layout: .* Reference 4 is the moment before: keep the same place, light and colours\./)
assert.match(handoff.prompts.start, /closed-mouth smiles/, 'the skill\'s default look of people')
assert.match(handoff.prompts.start, /never bare/, 'and of places')
const hook = board.shots['A-ride--hook']
assert.match(hook.prompts.start, /^Composition: .*Keep the top centre plain and empty for the edit\.$/m, 'the caption band, named in Composition')
assert.match(hook.prompts.start, /^Avoid: .*the brand's colours, teal and orange\.$/m, 'a hook keeps the brand\'s colours out')
assert.doesNotMatch(board.shots['A-ride--ride'].prompts.start, /teal and orange/, 'only the hook does')
assert.deepEqual(prompts['A-ride--hook'].check, { band: { words: 'top centre', box: hook.superBox } }, 'the picture check knows where the caption goes')
assert.deepEqual(readCast(join(here, 'cast/round-1')).problems, [])
ok('the cast and the parts: who is in each shot, the images each picture sends, the parts in order joined as labelled lines, each person named by their reference, the default look, the caption band and the hook\'s brand colours')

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
assert.deepEqual([hook.hook, hook.clipSeconds.final, board.shots['A-ride--ride'].clipSeconds.draft], [true, clipSeconds(seedance, 3, { hook: true }), 3], 'a 3 s hook is made 4 s; a 2 s shot on Kling 3 s')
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
const env = { ...process.env, ATLASCLOUD_API_BASE: mock.base, ATLASCLOUD_API_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }
const generate = (label, extra = []) => runScript('blockout/scripts/generate.mjs', ['.storyboard/bikes', '--round', '1', '--variant', 'A-ride', '--screen', label, ...extra], env)
assert.match(generate('hook').out, /Approve Mara's look first: this shot sends it with the sketch/)
assert.match(generate('handoff', ['--model', 'qwen-image-3.0/edit']).out, /Qwen Image 3\.0 takes 3 reference images, and this shot needs 4: its sketch, Mara's look, Theo's look, shot 2's picture\. Pick a model that takes more\./)
assert.equal(mock.requests.length, 0, 'nothing went to Atlas Cloud')
ok('the scripts refuse before anything is sent: a shot whose person has no approved look, and a model that takes fewer images than the shot sends')

// ---- A helper keeps running while the skills update: it reads jobs.mjs again once it changed, so a job
// added since it started runs. One started before Cast answered "not found" to Make options.
const jobsCopy = join(repo, 'jobs-copy/jobs.mjs')
mkdirSync(join(repo, 'jobs-copy'))
cpSync(join(skills, 'design-loop/scripts/jobs.mjs'), jobsCopy)
const startedJobs = await import(pathToFileURL(jobsCopy).href)
assert.ok((await startedJobs.jobsNow()).JOBS.includes('cast'))
writeFileSync(jobsCopy, readFileSync(jobsCopy, 'utf8').replace('  cast: script(', "  look: script('../../storyboard/scripts/cast.mjs'),\n  cast: script("))
utimesSync(jobsCopy, new Date(), new Date(Date.now() + 5000))
assert.deepEqual([startedJobs.JOBS.includes('look'), (await startedJobs.jobsNow()).JOBS.includes('look')], [false, true], 'the job added since runs')
ok('a running helper reads jobs.mjs again once it changed: a job added since it started runs')

// ---- The studio, with the helper.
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
  await page.waitForFunction(() => document.body.dataset.agent === 'waiting', null, { timeout: 8000 })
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
assert.deepEqual(await page.locator('.cast-card .cast-name').allTextContents(), ['Mara', 'Theo'])
assert.deepEqual(await page.locator('.cast-card .cast-pill').allTextContents(), ['No look yet', 'No look yet'])
assert.equal(await words(castCard(page, 'mara').locator('.cast-line')), 'No look yet. Make 2 to 4 options, then pick one with Use this look.')
assert.equal(await words(castCard(page, 'mara').locator('.cast-shots')), 'In shots 1, 3 and 4')
const lookEach = board.castPrices['google/nano-banana-2.1/edit']
assert.equal(await words(castCard(page, 'mara').locator('.cast-make')), `Make 2 options · ${money(2 * lookEach)}`)
assert.equal(await words(cell(page, 'hook', 'picture').locator('.board-looks-first')), 'Approve Mara\'s look first')
assert.equal(await cell(page, 'hook', 'clip').locator('.board-looks-first').count(), 0, 'a clip never waits on a look: it starts from the chosen picture')
assert.equal(await words(cell(page, 'hook', 'clip')), 'Not made Choose a picture first')
assert.equal(await words(cell(page, 'handoff', 'picture').locator('.board-looks-first')), 'Approve Mara\'s and Theo\'s looks first')
assert.equal(await page.locator('.make-all[data-action="picture"]').count(), 0, 'no Make all for pictures that wait for a look')
await cell(page, 'handoff', 'picture').locator('.board-looks-first').click()
assert.equal(await page.evaluate(() => document.activeElement.dataset.person), 'mara', 'the button leads to the first person\'s card')
await page.locator('.cast-count button', { hasText: '3' }).click()
assert.equal(await words(castCard(page, 'mara').locator('.cast-make')), `Make 3 options · ${money(3 * lookEach)}`, 'How many moves the price')
await page.locator('.cast-count button', { hasText: '2' }).click()
// A helper older than the page answers "not found" to Make options: the card says so in plain words,
// with Try again, and nothing is spent.
await page.route(/\/cast\?/, route => route.fulfill({ status: 404, body: 'not found', headers: { 'Access-Control-Allow-Origin': 'null', 'Content-Type': 'text/plain; charset=utf-8' } }))
await castCard(page, 'mara').locator('.cast-make').click()
await page.waitForFunction(() => document.querySelector('.cast-card[data-person="mara"] .cast-pill')?.textContent === 'Didn\'t work')
assert.equal(await words(castCard(page, 'mara').locator('.cast-line')), 'Your agent\'s helper is older than this page, so it can\'t make the look. Ask your agent to restart its helper, then try again.')
assert.equal(await words(castCard(page, 'mara').locator('.cast-make')), `Try again · ${money(2 * lookEach)}`)
assert.ok(await castCard(page, 'mara').locator('.cast-make').evaluate(button => button.classList.contains('primary')))
await page.unroute(/\/cast\?/)
assert.deepEqual([generated().length, uploads().length], [0, 0], 'nothing was made or sent')
ok('the Cast: a card a person with their shots, "No look yet" in plain words, Make with its price; shots that send a look say "Approve Mara\'s look first" on their picture and clip, which leads to her card')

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
// The preview and the final wait on the same thing: the Clip column says it once.
assert.deepEqual(await page.locator('.make-head[data-column="clip"] .make-done').allTextContents(), ['The others need a picture chosen first.'])
if (shotsDir) {
  await page.locator('#cast').scrollIntoViewIfNeeded()
  await shoot(page, 'cast-strip-options-1440.png')
}
// Use this look on the second option.
const chosen = await castCard(page, 'mara').locator('.cast-option').nth(1).getAttribute('data-file')
await castCard(page, 'mara').locator('.cast-option').nth(1).locator('.cast-use').click()
await settle(page)
assert.equal(await castCard(page, 'mara').locator('.cast-pill').textContent(), 'Approved ✓')
assert.equal(await words(castCard(page, 'mara').locator('.cast-line')), 'Every picture of Mara is made with this look.')
assert.equal(await castCard(page, 'mara').locator(`.cast-option[data-file="${chosen}"] .cast-use`).textContent(), 'Using this look ✓')
assert.deepEqual(JSON.parse(readFileSync(join(videoDir, 'cast/approved.json'), 'utf8')), { mara: chosen })
assert.equal(await cell(page, 'hook', 'picture').locator('.board-looks-first').count(), 0, 'shot 1 can be made now')
assert.equal(await words(cell(page, 'handoff', 'picture').locator('.board-looks-first')), 'Approve Theo\'s look first')
assert.equal(generated().length, 2, 'approving sends nothing to Atlas Cloud')
ok('making and approving a look: 2 options from the look sheet with the cast prompt, Pick one, Use this look, Approved ✓ in place with no reload; approval costs nothing; shot 1 can be made, shot 3 waits for Theo')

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
assert.equal(hookRequest.prompt, hook.prompts.start)
const hookRecord = JSON.parse(readFileSync(join(videoDir, 'generated/round-1-A-ride--hook-1.json'), 'utf8'))
assert.deepEqual(hookRecord.check.warnings, ['Teeth showing', 'Text in the caption band'])
assert.deepEqual(hookRecord.references, [{ kind: 'cast', id: 'mara', file: `cast/${chosen}` }])
assert.equal(await words(cell(page, 'hook', 'picture').locator('.make-check-line')), 'Teeth showing · Text in the caption band')
const check = mock.requests.filter(request => request.path.endsWith(':generateContent')).at(-1)
assert.equal(check.path, `/v1/models/${CHECK_MODEL.id}:generateContent`)
assert.match(JSON.parse(check.body).contents[0].parts[1].text, /the caption band, top centre/)
assert.ok(hookRecord.check.cost > 0 && Math.abs(await page.evaluate(() => spentHere) - spentBefore - (hookRecord.cost ?? 0) - hookRecord.check.cost) < 1e-9, 'what was spent counts the check')
ok('shot 1\'s picture: the sketch and Mara\'s look go up and to the model, the prompt as built; the picture check runs in the same job and its warnings show in the cell')

// Theo, then shot 2, then shot 3, which sends both looks and shot 2's chosen picture.
await castCard(page, 'theo').locator('.cast-make').click()
await settle(page)
await castCard(page, 'theo').locator('.cast-option').first().locator('.cast-use').click()
await settle(page)
const theoLook = JSON.parse(readFileSync(join(videoDir, 'cast/approved.json'), 'utf8')).theo
assert.equal(await words(cell(page, 'handoff', 'picture')), 'Not made Make shot 2\'s picture first: this shot continues from it, so it goes with the sketch.')
await cell(page, 'fix', 'picture').locator('.board-main').click()
await settle(page)
await cell(page, 'handoff', 'picture').locator('.board-main').click()
await settle(page)
const handoffRequest = generated().at(-1)
assert.equal(imagesOf(handoffRequest).length, 4, 'the sketch, Mara, Theo and shot 2\'s picture')
assert.deepEqual(uploads().slice(-4), ['round-1-A-ride--handoff.png', chosen, theoLook, 'round-1-A-ride--fix-1.png'])
assert.deepEqual(JSON.parse(readFileSync(join(videoDir, 'generated/round-1-A-ride--handoff-1.json'), 'utf8')).references.map(item => item.file), [`cast/${chosen}`, `cast/${theoLook}`, 'generated/round-1-A-ride--fix-1.png'])
ok('shot 3, which continues from shot 2, waits for shot 2\'s picture, then sends the sketch, both looks and shot 2\'s chosen picture, in the order its prompt names them')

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
  assert.equal(await phone.locator('.cast-card').count(), 2)
  assert.ok(await phone.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.make-view, .cast')].every(node => node.scrollWidth <= node.clientWidth + 1)), 'no sideways scroll')
  const small = await phone.evaluate(() => [...document.querySelectorAll('.cast button, .board-looks-first')].filter(button => button.checkVisibility()).map(button => [button.textContent.trim(), button.getBoundingClientRect()]).filter(([, box]) => box.height < 44 || box.width < 44).map(([text]) => text))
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
console.log('cast checks passed')
