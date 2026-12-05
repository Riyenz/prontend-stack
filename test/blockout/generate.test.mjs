// Generate, with Atlas Cloud's API mocked: generate.mjs sends the clean PNG of the image on screen, its
// prompt and the model's size parameter, never the key; keeps each image with a record and packs them
// into the round file; reports a clear message when the API refuses. Then the studio: results under
// the prompt, one on the canvas in the blockout's place, the toggle, Download, notes on a result, the
// message Generate copies with no helper, and Generate through inbox.mjs with progress, an error and
// a cancel. blockout.test.mjs runs it after the 3D scenes; it also runs on its own.
// Run: node test/blockout/generate.test.mjs [folder for screenshots]
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { MODELS } from '../../skills/blockout/scripts/models.mjs'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { MOCK_KEY, startAtlasMock } from './atlas-mock.mjs'
import { checkClean, download, here, pngSize, promptsOf, renderLikeExport, repo, run, shotsDir } from './helpers.mjs'

const scripts = resolve(here, '../../skills')
const imageDir = join(repo, '.blockout/gen')
const generatedDir = join(imageDir, 'generated')
const LABEL = 'B-split--1080x1350'
const FILE = number => `round-1-${LABEL}-${number}.png`
cpSync(join(here, 'round-1'), join(imageDir, 'round-1'), { recursive: true })
writeFileSync(join(imageDir, 'brief.md'), '# Clock-in post\n\nOutput: 1080x1350, 1080x1920\n\nStyle: A bright, natural photo for a feed post: a cashier clocks in with one tap at a cafe counter.\n\n- round-1: Photo on top, phone on the right.\n')
assert.equal(run('round.mjs', '.blockout/gen/round-1').code, 0)
const htmlFile = join(imageDir, 'round-1.html')
const shownPrompt = promptsOf(htmlFile)[LABEL]

// The image the mocked model sends back: 864 x 1080, in colour, unlike any blockout.
const browser = await launchChromium()
const painter = await browser.newPage()
const modelImage = Buffer.from(await painter.evaluate(() => {
  const canvas = document.createElement('canvas')
  canvas.width = 864
  canvas.height = 1080
  const draw = canvas.getContext('2d')
  draw.fillStyle = 'seagreen'
  draw.fillRect(0, 0, 864, 1080)
  draw.fillStyle = 'gold'
  draw.fillRect(320, 330, 230, 640)
  return canvas.toDataURL('image/png').split(',')[1]
}), 'base64')
await painter.close()
const mock = await startAtlasMock({ output: modelImage })
const env = { ATLASCLOUD_API_KEY: MOCK_KEY, ATLASCLOUD_API_BASE: mock.base, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'blockout-test-no-such-item' }

// generate.mjs runs as a child while the mock answers in this process, so it runs async.
function generate(args, extra = {}) {
  const child = spawn(process.execPath, [join(scripts, 'blockout/scripts/generate.mjs'), '.blockout/gen', ...args], { cwd: repo, env: { ...process.env, ...env, ...extra } })
  let [out, stdout] = ['', '']
  child.stdout.on('data', (chunk) => {
    out += chunk
    stdout += chunk
  })
  child.stderr.on('data', (chunk) => { out += chunk })
  return new Promise(done => child.on('close', code => done({ code, out, stdout })))
}
const files = () => (existsSync(generatedDir) ? readdirSync(generatedDir).sort() : [])
const bodyOf = request => JSON.parse(request.body.toString('utf8'))
const submitted = () => mock.requests.filter(request => request.path === '/api/v1/model/generateImage')

// No key: it says where the key goes, and nothing is sent.
const noKey = await generate(['--round', '1', '--variant', 'B-split', '--screen', '1080x1350'], { ATLASCLOUD_API_KEY: '' })
assert.equal(noKey.code, 1, noKey.out)
for (const part of ['No Atlas Cloud API key', 'ATLASCLOUD_API_KEY', 'security add-generic-password -s blockout-test-no-such-item -a "$USER" -w']) assert.ok(noKey.out.includes(part), `no key: expected "${part}" in:\n${noKey.out}`)
const several = await generate(['--round', '1', '--variant', 'B-split'])
assert.match(several.out, /B-split has several sizes in round-1; name one with --screen: 1080x1350, 1080x1920/)
assert.equal(mock.requests.length, 0, 'nothing goes to Atlas Cloud without a key or a screen')
console.log(`ok  generate.mjs with no key says where it goes, and sends nothing:\n    ${noKey.out.trim().split('\n').join('\n    ')}`)

// One image: the clean PNG goes up once, then the request carries its URL, the prompt the studio shows
// and the size as the model's own parameters. The key goes in the Authorization header to the API only.
const first = await generate(['--round', '1', '--variant', 'B-split', '--screen', '1080x1350'])
assert.equal(first.code, 0, first.out)
assert.equal(first.stdout.trim(), `.blockout/gen/generated/${FILE(1)}`, 'it prints the path of each image')
assert.match(first.out, /^Drawing the clean PNG\nUploading the clean PNG to Atlas Cloud\nWaiting for Nano Banana Pro\nNano Banana Pro: processing\nSaved 1 of 1\n/, 'and its steps on stderr')
assert.equal(mock.uploads.length, 1)
const uploaded = join(repo, 'uploaded.png')
writeFileSync(uploaded, mock.uploads[0])
assert.deepEqual(pngSize(uploaded), [1080, 1350], 'the upload is a PNG at the exact size')
const svgFile = join(imageDir, `round-1/${LABEL}.svg`)
const labelled = await renderLikeExport(svgFile, [1080, 1350])
await checkClean(svgFile, labelled.png, uploaded)
const [request] = submitted()
assert.deepEqual(bodyOf(request), { model: 'google/nano-banana-pro/edit', prompt: shownPrompt, images: [`${mock.base}/media/1.png`], aspect_ratio: '4:5', resolution: '2k', output_format: 'png' })
assert.equal(request.headers['x-atlascloud-object-expiration-hours'], '24', 'Atlas Cloud keeps the image a day, not longer')
for (const [name, pattern] of Object.entries({ 'a size such as 1080 x 1350': /\d\s*[x×*]\s*\d/, 'a ratio such as 4:5': /\b\d+\s*:\s*\d+\b/, 'pixels': /\bpx\b|\bpixels?\b/i })) assert.doesNotMatch(bodyOf(request).prompt, pattern, `the prompt carries ${name}`)
for (const sent of mock.requests) {
  assert.ok(!sent.url.includes(MOCK_KEY) && !sent.body.includes(MOCK_KEY), `${sent.path} carries the key in its URL or body`)
  assert.equal(sent.headers.authorization, sent.path.startsWith('/api/') ? `Bearer ${MOCK_KEY}` : undefined, `${sent.path}: the key goes to the API only`)
}
assert.deepEqual(files(), [FILE(1).replace('.png', '.json'), FILE(1)])
assert.ok(readFileSync(join(generatedDir, FILE(1))).equals(modelImage), 'the PNG is kept as it came back')
const record = JSON.parse(readFileSync(join(generatedDir, FILE(1).replace('.png', '.json')), 'utf8'))
assert.deepEqual({ ...record, created: typeof record.created, seconds: typeof record.seconds }, { file: FILE(1), round: 'round-1', label: LABEL, model: 'google/nano-banana-pro/edit', name: 'Nano Banana Pro', prompt: shownPrompt, size: [1080, 1350], parameters: { aspect_ratio: '4:5', resolution: '2k' }, pixels: [864, 1080], prediction: 'prediction-1', created: 'string', seconds: 'number' })
console.log(`ok  generate.mjs uploads the clean PNG (the blockout without its labels), sends the studio's prompt with aspect_ratio 4:5 and resolution 2k, keeps the image as it came back with its record, and sends the key to the API only\n    request: ${JSON.stringify({ ...bodyOf(request), prompt: `${shownPrompt.slice(0, 60)}…` })}`)

// Two more with another model, which takes its image as reference_image_urls and its size in pixels.
// They take the next numbers; the first image stays as it was.
const two = await generate(['--round', '1', '--variant', 'B-split', '--screen', '1080x1350', '--model', 'qwen-image-3.0/edit', '--count', '2', '--seed', '7'])
assert.equal(two.code, 0, two.out)
assert.equal(mock.uploads.length, 2, 'the clean PNG goes up once for both')
const qwen = submitted().slice(1)
assert.equal(qwen.length, 2)
for (const sent of qwen) assert.deepEqual(bodyOf(sent), { model: 'qwen-image-3.0/edit', prompt: shownPrompt, reference_image_urls: [`${mock.base}/media/2.png`], size: '1088*1344', seed: 7 })
assert.deepEqual(files(), [1, 2, 3].flatMap(number => [FILE(number).replace('.png', '.json'), FILE(number)]).sort())
assert.ok(readFileSync(join(generatedDir, FILE(1))).equals(modelImage))
assert.equal(JSON.parse(readFileSync(join(generatedDir, FILE(3).replace('.png', '.json')), 'utf8')).seed, 7, 'the record has the seed when one is given')
console.log('ok  --count 2 with Qwen Image 3.0: one upload, two requests with reference_image_urls and size 1088*1344, saved as 2 and 3; image 1 is kept')

// Every model maps its image field and size, and Seedream and GPT Image pick one of their sizes.
const sizes = Object.fromEntries(MODELS.map(model => [model.id, model.size([1600, 900])]))
assert.deepEqual(sizes, {
  'google/nano-banana-pro/edit': { aspect_ratio: '16:9', resolution: '2k' },
  'google/nano-banana-2/edit': { aspect_ratio: '16:9', resolution: '2k' },
  'openai/gpt-image-2/edit': { size: '2048x1152' },
  'bytedance/seedream-v5.0-pro/edit': { size: '2048*1152' },
  'qwen-image-3.0/edit': { size: '1440*816' },
})
console.log(`ok  the size of a 1600 x 900 image, in each model's own parameter: ${JSON.stringify(sizes)}`)

// The API refuses, or the model fails: a clear message, and nothing saved.
mock.state.mode = 'balance'
const broke = await generate(['--round', '1', '--variant', 'B-split', '--screen', '1080x1350'])
assert.equal(broke.code, 1)
assert.match(broke.out, /Atlas Cloud refused generateImage: 402 insufficient balance\. Top up at https:\/\/www\.atlascloud\.ai\/console\/billing/)
mock.state.mode = 'failed'
const flagged = await generate(['--round', '1', '--variant', 'B-split', '--screen', '1080x1350'])
assert.equal(flagged.code, 1)
assert.match(flagged.out, /Nano Banana Pro failed: Prompt contains disallowed content \(code 1039\)/)
mock.state.mode = 'ok'
assert.equal(files().length, 6, 'a refusal saves nothing')
for (const output of [noKey, first, two, broke, flagged]) assert.ok(!output.out.includes(MOCK_KEY), 'no output shows the key')
console.log(`ok  a refusal or a failed image says why and saves nothing:\n    ${broke.out.trim()}\n    ${flagged.out.trim()}`)

// The round file holds the images, packed by generate.mjs in place and again by a build, newest first.
const packed = () => JSON.parse(/^const GENERATED = (.*);$/m.exec(readFileSync(htmlFile, 'utf8'))[1])
assert.deepEqual(packed().results.map(result => result.file).sort(), [FILE(1), FILE(2), FILE(3)])
assert.equal(packed().results.at(-1).file, FILE(1), 'newest first')
assert.equal(packed().model, 'google/nano-banana-pro/edit', 'the default model')
writeFileSync(join(imageDir, 'brief.md'), `${readFileSync(join(imageDir, 'brief.md'), 'utf8')}\nModel: qwen-image-3.0/edit\n`)
assert.equal(run('round.mjs', '.blockout/gen/round-1').code, 0)
assert.deepEqual(packed().results.map(result => result.file).sort(), [FILE(1), FILE(2), FILE(3)], 'a build packs them too')
assert.equal(packed().model, 'qwen-image-3.0/edit', 'brief.md\'s Model line picks the image\'s model')
assert.ok(packed().results.every(result => result.src.startsWith('data:image/png;base64,')))
for (const file of [htmlFile, join(imageDir, 'rounds.js'), join(imageDir, 'inbox.js'), ...readdirSync(generatedDir).filter(file => file.endsWith('.json')).map(file => join(generatedDir, file))]) assert.ok(!readFileSync(file, 'utf8').includes(MOCK_KEY), `${basename(file)} holds no key`)
writeFileSync(join(imageDir, 'brief.md'), readFileSync(join(imageDir, 'brief.md'), 'utf8').replace('\nModel: qwen-image-3.0/edit\n', ''))
assert.equal(run('round.mjs', '.blockout/gen/round-1').code, 0)
console.log('ok  the round file packs every image of the round, newest first, from generate.mjs and from a build; brief.md\'s Model line sets the model; no file holds the key')

// The studio with no helper: results under the prompt, one on the canvas in the blockout's place.
const errors = []
const studioContext = async (live) => {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true })
  // Playwright sets navigator.webdriver, which stops the studio from reading inbox.js. Hide it.
  if (live) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  await page.goto(`${pathToFileURL(htmlFile).href}#v=2&s=1`)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const page = await studioContext(false)
const thumbs = () => page.locator('#results .result-thumb').evaluateAll(buttons => buttons.map(button => `${button.dataset.file}: ${button.querySelector('.result-model').textContent}${button.getAttribute('aria-pressed') === 'true' ? '*' : ''}`))
const onCanvas = () => page.evaluate(() => {
  const image = document.getElementById('result-image')
  return image.hidden ? null : image.dataset.file
})
assert.equal(await page.evaluate(() => document.body.dataset.variant), LABEL)
assert.equal(await page.locator('#generate-button').isVisible(), true, 'the Prompt section has Generate')
assert.equal(await page.locator('#generate-model').inputValue(), 'google/nano-banana-pro/edit')
assert.deepEqual(await page.locator('#generate-model option').allTextContents(), MODELS.map(model => `${model.name} · ${model.price}`))
assert.deepEqual(await page.locator('#generate-count option').allTextContents(), ['1 image', '2 images', '3 images', '4 images'])
const listed = await thumbs()
assert.equal(listed.length, 3)
assert.equal(listed.at(-1), `${FILE(1)}: Nano Banana Pro`, 'newest first, each with its model')
assert.match(await page.locator('#results .result-thumb .detail').last().textContent(), /^Result 1 · \d{2}:\d{2}$/, 'and its time')
assert.equal(await onCanvas(), null, 'the blockout shows first')
await page.locator(`#results .result-thumb[data-file="${FILE(1)}"]`).click()
assert.equal(await onCanvas(), FILE(1), 'a click shows the result on the canvas')
const boxes = await page.evaluate(() => [document.getElementById('screen'), document.getElementById('result-image')].map((element) => {
  const box = element.getBoundingClientRect()
  return [box.left, box.top, box.width, box.height].map(Math.round)
}))
assert.deepEqual(boxes[1], boxes[0], 'the result covers the blockout exactly, at the image\'s size')
assert.ok(page.url().endsWith('&r=1'), 'the address keeps the result on screen')
await page.keyboard.press('b')
assert.equal(await onCanvas(), null, 'B shows the blockout')
await page.keyboard.press('b')
assert.equal(await onCanvas(), FILE(1), 'B brings the same result back')
assert.equal(await page.locator('#result-switch').isVisible(), true, 'the top bar has the Blockout and Result switch')
await page.click('#show-blockout')
assert.equal(await onCanvas(), null, 'so does its Blockout button')
await page.click('#show-result')
assert.equal(await onCanvas(), FILE(1), 'and its Result button')
const saved = await download(page, () => page.click('#result-download'))
assert.equal(basename(saved), FILE(1))
assert.ok(readFileSync(saved).equals(modelImage), 'Download saves the PNG as it came back')
const byKey = await download(page, () => page.keyboard.press('s'))
assert.ok(readFileSync(byKey).equals(modelImage), 'key S saves the result on screen')
await page.keyboard.press('?')
for (const [key, text] of [['I', 'Generate: send the clean PNG and its prompt'], ['B', 'Show the blockout or the generated result']]) assert.equal(await page.locator('#help dd', { hasText: text }).isVisible(), true, `? lists key ${key}`)
await page.keyboard.press('Escape')
if (shotsDir) await page.screenshot({ path: join(shotsDir, 'generate-result.png') })
console.log(`ok  studio: results under the prompt newest first with model and time (${listed.join(', ')}); a click shows one over the blockout at its exact box; B and the top bar's switch go between them; Download and S save the PNG as it came back`)

// Notes on a result: a pin names the blockout's region under it, and the message marks it as on the
// generated image.
await page.keyboard.press('c')
const screenBox = await page.locator('#screen').boundingBox()
await page.mouse.click(screenBox.x + 540 * screenBox.width / 1080, screenBox.y + 800 * screenBox.width / 1080)
await page.locator('#note-text').waitFor()
assert.equal(await page.locator('#note-target').textContent(), '#phone, labelled "phone, front on"', 'a pin on the result names the region under it')
await page.locator('#note-text').fill('Draw the phone face on, not tilted.')
await page.keyboard.press('Enter')
await page.click('#screen-button')
await page.locator('#note-text').fill('Too dark overall.')
await page.keyboard.press('Enter')
assert.deepEqual(await page.locator('#notes-list .note-where').allTextContents(), [`B-split · 1080x1350 · Result 1`, `Whole image · B-split · 1080x1350 · Result 1`])
assert.equal(await page.locator('#pins .pin').count(), 2)
await page.keyboard.press('b')
assert.equal(await page.locator('#pins .pin').count(), 0, 'notes on a result show on the result only')
await page.keyboard.press('b')
await page.keyboard.press('ControlOrMeta+Enter')
await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('No agent is waiting. Copied 2 notes.'))
const notesMessage = await page.evaluate(() => navigator.clipboard.readText())
for (const part of [
  `- Pin 1, on the generated image ${FILE(1)}: Draw the phone face on, not tilted.\n  Generated image: .blockout/gen/generated/${FILE(1)}, by google/nano-banana-pro/edit. The pin is where the blockout's region sits under it.\n  Region: #phone, labelled "phone, front on"\n  Box: `,
  `- Pin 2, whole image, on the generated image ${FILE(1)}: Too dark overall.\n  Generated image: `,
  'Pins on the generated image are about what the image model drew from this blockout. Change the blockout, the Style paragraph in brief.md or the labels',
]) assert.ok(notesMessage.includes(part), `the message lacks: ${part}\n${notesMessage}`)
await page.keyboard.press('c')
console.log(`ok  notes on a result: pins by the blockout's regions, shown on that result only, sent marked as on the generated image\n\n----- clipboard -----\n${notesMessage}----- end -----\n`)

// Generate with no helper copies a message for the agent.
await page.keyboard.press('b')
await page.keyboard.press('i')
await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('No helper is running. Copied: Generate B Split with Nano Banana Pro.'))
const generateMessage = await page.evaluate(() => navigator.clipboard.readText())
assert.equal(generateMessage, `Generate B Split, screen 1080x1350, in round 1 with Nano Banana Pro

Image folder: .blockout/gen
Round: round-1 (.blockout/gen/round-1.html)
Image: ${LABEL}, 4:5, 1080 × 1350
Model: google/nano-banana-pro/edit, 1 image

Next: use the blockout skill. Run generate.mjs .blockout/gen --round round-1 --variant B-split --screen 1080x1350 --model google/nano-banana-pro/edit --count 1, then build round-1 again so the studio shows the images.
`)
await page.selectOption('#generate-model', 'openai/gpt-image-2/edit')
await page.selectOption('#generate-count', '2')
await page.click('#generate-button')
await page.waitForFunction(() => document.getElementById('toast').textContent.includes('with GPT Image 2.'))
assert.match(await page.evaluate(() => navigator.clipboard.readText()), /--model openai\/gpt-image-2\/edit --count 2,/)
assert.equal(await onCanvas(), null, 'the blockout stays')
await page.context().close()
console.log(`ok  Generate with no helper (key I or the button) copies a message for the agent, with the model and count picked\n\n----- clipboard -----\n${generateMessage}----- end -----\n`)

// Through the helper: inbox.mjs runs generate.mjs and streams its steps; the image shows when it comes.
const helper = spawn(process.execPath, [join(scripts, 'design-loop/scripts/inbox.mjs'), '.blockout/gen'], { cwd: repo, env: { ...process.env, ...env } })
let helperOut = ''
helper.stdout.on('data', (chunk) => { helperOut += chunk })
helper.stderr.on('data', (chunk) => { helperOut += chunk })
const helperExit = new Promise(done => helper.on('exit', done))
const live = await studioContext(true)
await live.waitForFunction(() => document.body.dataset.agent === 'waiting', null, { timeout: 5000 })
const status = () => live.evaluate(() => {
  const line = document.getElementById('generate-status')
  return line.hidden ? null : `${line.dataset.state}: ${document.getElementById('generate-text').textContent}`
})
const progress = []
const watch = setInterval(async () => {
  const now = await status().catch(() => null)
  if (now && progress.at(-1) !== now) progress.push(now)
}, 30)
await live.keyboard.press('i')
await live.waitForFunction(() => document.getElementById('generate-status').dataset.state === 'done', null, { timeout: 20000 })
clearInterval(watch)
assert.ok(progress.some(line => line.startsWith('running: ')), `the studio shows progress while it runs: ${progress.join(' / ')}`)
assert.match(await status(), /^done: Generated 1 image with Nano Banana Pro in [\d.]+ s\.$/)
assert.equal(await live.evaluate(() => document.querySelector('#results .result-thumb').dataset.file), FILE(4), 'the new image comes first')
assert.equal(await live.evaluate(() => document.getElementById('result-image').dataset.file), FILE(4), 'and shows on the canvas')
assert.ok(existsSync(join(generatedDir, FILE(4))))
assert.ok(packed().results.some(result => result.file === FILE(4)), 'generate.mjs packed it into the round file')
if (shotsDir) await live.screenshot({ path: join(shotsDir, 'generate-live.png') })

// The API refuses: a clear message, and the blockout stays on the canvas.
await live.keyboard.press('b')
mock.state.mode = 'balance'
await live.keyboard.press('i')
await live.waitForFunction(() => document.getElementById('generate-status').dataset.state === 'error', null, { timeout: 20000 })
assert.match(await status(), /^error: Atlas Cloud refused generateImage: 402 insufficient balance\. Top up at/)
assert.equal(await live.evaluate(() => document.getElementById('result-image').hidden), true, 'the blockout stays')
assert.equal(await live.locator('#results .result-thumb').count(), 4)
if (shotsDir) await live.screenshot({ path: join(shotsDir, 'generate-error.png') })

// Cancel: the helper stops generate.mjs, and nothing more is saved.
mock.state.mode = 'slow'
await live.keyboard.press('i')
await live.waitForFunction(() => /processing/.test(document.getElementById('generate-text').textContent), null, { timeout: 20000 })
assert.equal(await live.locator('#generate-cancel').isVisible(), true)
await live.click('#generate-cancel')
await live.waitForFunction(() => document.getElementById('generate-status').dataset.state === 'error')
assert.equal(await status(), 'error: Cancelled.')
const polls = () => mock.requests.filter(request => request.path.startsWith('/api/v1/model/prediction/')).length
await live.waitForTimeout(400)
const pollsAfterCancel = polls()
await live.waitForTimeout(400)
assert.equal(polls(), pollsAfterCancel, 'generate.mjs stops asking once the studio cancels')
mock.state.mode = 'ok'
assert.equal(files().filter(file => file.endsWith('.png')).length, 4, 'a cancel saves nothing')
assert.equal(await live.evaluate(() => document.body.dataset.agent), 'waiting', 'the helper keeps waiting for notes after Generate')
assert.ok(!readFileSync(join(imageDir, 'inbox.js'), 'utf8').includes(MOCK_KEY), 'inbox.js holds no key')

// A reload shows every image from the round file, with no helper needed.
await live.reload()
await live.waitForSelector('body[data-ready="true"]')
assert.equal(await live.locator('#results .result-thumb').count(), 4)
for (const theme of ['light', 'dark']) {
  if (await live.evaluate(() => document.documentElement.dataset.theme) !== theme) await live.keyboard.press('l')
  if (shotsDir) await live.screenshot({ path: join(shotsDir, `generate-${theme}.png`) })
}
await live.context().close()
helper.kill('SIGTERM')
await helperExit
assert.ok(helperOut.includes(`Generated .blockout/gen/generated/${FILE(4)} with google/nano-banana-pro/edit`), helperOut)
assert.ok(!helperOut.includes(MOCK_KEY), 'the helper prints no key')
await browser.close()
await mock.close()
assert.deepEqual(errors, [], 'no page errors')
console.log(`ok  Generate through inbox.mjs: progress (${progress.join(' / ')}), the image first in the row and on the canvas; a refusal shows its message and keeps the blockout; Cancel stops it and saves nothing; the helper keeps waiting; a reload shows all 4 from the round file`)
