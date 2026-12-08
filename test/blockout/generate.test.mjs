// Generate, with Atlas Cloud's API mocked: generate.mjs sends the clean PNG of the image on screen, its
// prompt and the model's size parameter, never the key; keeps each image with a record and packs them
// into the round file; reports a clear message when the API refuses. Each model's price for the size it
// is sent matches what Atlas Cloud billed. Then the studio: Generate at rest, only its head, the model
// picker and the split row of the count and the button with the total; the model picker with its
// prices, the count's menu, results under the prompt with what they cost and how long they took, one on
// the canvas in the blockout's place, the toggle, Download, notes on a result, the message Generate
// copies with no studio server set up, and Generate through the studio server in each state: running with Cancel and Esc,
// done, an error with Retry and Details, an error with a key in it, a low balance, and both themes.
// blockout.test.mjs runs it after the 3D scenes; it also runs on its own.
// Run: node test/blockout/generate.test.mjs [folder for screenshots]
import { ledgerJob } from '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DEFAULT_MODEL, estimatePrice, findModel, LEFT_OUT, MODELS, modelChoices, parseCatalog, refresh } from '../../skills/blockout/scripts/models.mjs'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { startStudio } from '../studio.mjs'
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
// Nano Banana 2.1 reports what it cost, as Atlas Cloud did in round 4; Qwen Image 3.0 reports nothing.
mock.state.costs['google/nano-banana-2.1/edit'] = 0.061344
const env = { PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_API_BASE: mock.base, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'blockout-test-no-such-item' }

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
const noKey = await generate(['--round', '1', '--variant', 'B-split', '--screen', '1080x1350'], { PRONTEND_ATLAS_FAKE_KEY: '' })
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
assert.match(first.out, /^Drawing the clean PNG\nUploading the clean PNG to Atlas Cloud\nWaiting for Nano Banana 2.1\nNano Banana 2.1: processing\nSaved 1 of 1\n/, 'and its steps on stderr')
assert.equal(mock.uploads.length, 1)
const uploaded = join(repo, 'uploaded.png')
writeFileSync(uploaded, mock.uploads[0])
assert.deepEqual(pngSize(uploaded), [1080, 1350], 'the upload is a PNG at the exact size')
const svgFile = join(imageDir, `round-1/${LABEL}.svg`)
const labelled = await renderLikeExport(svgFile, [1080, 1350])
await checkClean(svgFile, labelled.png, uploaded)
const [request] = submitted()
assert.deepEqual(bodyOf(request), { model: 'google/nano-banana-2.1/edit', prompt: shownPrompt, reference_images: [`${mock.base}/media/1.png`], aspect_ratio: '4:5', resolution: '2k' })
assert.equal(request.headers['x-atlascloud-object-expiration-hours'], '24', 'Atlas Cloud keeps the image a day, not longer')
for (const [name, pattern] of Object.entries({ 'a size such as 1080 x 1350': /\d\s*[x×*]\s*\d/, 'a ratio such as 4:5': /\b\d+\s*:\s*\d+\b/, 'pixels': /\bpx\b|\bpixels?\b/i })) assert.doesNotMatch(bodyOf(request).prompt, pattern, `the prompt carries ${name}`)
for (const sent of mock.requests) {
  assert.ok(!sent.url.includes(MOCK_KEY) && !sent.body.includes(MOCK_KEY), `${sent.path} carries the key in its URL or body`)
  assert.equal(sent.headers.authorization, sent.path.startsWith('/api/') ? `Bearer ${MOCK_KEY}` : undefined, `${sent.path}: the key goes to the API only`)
}
assert.deepEqual(files(), [FILE(1).replace('.png', '.json'), FILE(1)])
assert.ok(readFileSync(join(generatedDir, FILE(1))).equals(modelImage), 'the PNG is kept as it came back')
const record = JSON.parse(readFileSync(join(generatedDir, FILE(1).replace('.png', '.json')), 'utf8'))
assert.deepEqual({ ...record, prediction: /^prediction-[0-9a-f]{6}-1$/.test(record.prediction), created: typeof record.created, seconds: typeof record.seconds }, { file: FILE(1), round: 'round-1', label: LABEL, model: 'google/nano-banana-2.1/edit', name: 'Nano Banana 2.1', prompt: shownPrompt, size: [1080, 1350], parameters: { aspect_ratio: '4:5', resolution: '2k' }, pixels: [864, 1080], cost: 0, prediction: true, created: 'string', seconds: 'number', fake: true })
assert.equal(ledgerJob(record.prediction).billed, 0.061344, 'the record, made on the mock, costs nothing; the ledger keeps what Atlas Cloud billed')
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

// The models, each with its own image field, seed, pricing rule and a hint from our test, and Nano
// Banana 2.1 first as the default and the newest.
const fields = MODELS.map(model => [model.id, model.name, model.image, model.seed, model.pricing.per])
assert.deepEqual(fields, [
  ['google/nano-banana-2.1/edit', 'Nano Banana 2.1', 'reference_images', true, 'tier'],
  ['google/nano-banana-pro/edit', 'Nano Banana Pro', 'images', true, 'image'],
  ['openai/gpt-image-2.6-flare/edit', 'GPT Image 2.6', 'images', false, 'token'],
  ['bytedance/seedream-v5.5/edit', 'Seedream 5.5', 'reference_images', false, 'megapixels'],
  ['black-forest-labs/flux-3/edit', 'FLUX 3', 'reference_images', false, 'tier'],
  ['qwen-image-3.0/edit', 'Qwen Image 3.0', 'reference_image_urls', true, 'image'],
])
assert.deepEqual(Object.fromEntries(MODELS.map(model => [model.name, model.hint])), {
  'Nano Banana 2.1': 'Kept the layout, pose and windows in our test',
  'Nano Banana Pro': 'Costly; moved the camera in our test',
  'GPT Image 2.6': 'Restyles freely; changed the windows in our test',
  'Seedream 5.5': 'Cheapest; changed the ratio in our test',
  'FLUX 3': 'Keeps the room; moved the car indoors in our test',
  'Qwen Image 3.0': 'Not tested yet',
})
assert.equal(DEFAULT_MODEL, 'google/nano-banana-2.1/edit')
assert.deepEqual(modelChoices().filter(model => model.newest).map(model => model.id), [DEFAULT_MODEL], 'the default is tagged Newest')
assert.deepEqual(MODELS.filter(model => model.pricing.about).map(model => model.name), ['GPT Image 2.6', 'FLUX 3'], 'the models whose docs cannot explain their bills say why')
assert.ok(MODELS.every(model => !(model.id in LEFT_OUT)), 'no model is both listed and left out')
console.log(`ok  the models with their image fields, pricing rules and hints; Nano Banana 2.1 is the default:\n    ${fields.map(([id, , image, , per]) => `${id} ${image}, priced by ${per}`).join('\n    ')}`)

// Each model's price for the size it is sent matches what Atlas Cloud billed for round 4 of
// greybox-hall, B Counter at 1280 x 1600, to within half a cent: the size parameters generate.mjs sent,
// not the blockout's pixels, set it.
const bills = JSON.parse(readFileSync(join(here, 'bills/round-4-B-counter.json'), 'utf8'))
const checked = bills.images.map((bill) => {
  const model = findModel(bill.model)
  assert.deepEqual(model.size(bills.size), bill.parameters, `${model.name} is priced for the parameters it was sent`)
  const estimate = estimatePrice(model, bills.size, bills.prompt)
  assert.ok(Math.abs(estimate - bill.cost) <= 0.005, `${model.name}: estimate $${estimate}, billed $${bill.cost}`)
  return `${model.name} $${estimate}, billed $${bill.cost}${bill.from ? ` (from the ${bill.from})` : ''}`
})
assert.equal(checked.length, 5)
console.log(`ok  each estimate at 1280 x 1600 is within half a cent of round 4's bill:\n    ${checked.join('\n    ')}`)

// The price follows the size each model is asked for: Nano Banana 2.1 by its resolution tier, Seedream
// 5.5 by the megapixels of its preset, GPT Image 2.6 by its tokens. Every model has a price for every
// shape from 1:4 to 4:1, small to large.
const at = (id, size) => estimatePrice(findModel(id), size, bills.prompt)
assert.deepEqual([[1024, 1024], [1280, 1600], [3000, 2000]].map(size => at('google/nano-banana-2.1/edit', size)), [0.041344, 0.061344, 0.113344], 'Nano Banana 2.1: 1k, 2k and 4k')
assert.deepEqual([[1280, 1600], [2048, 2048], [2880, 2880]].map(size => at('bytedance/seedream-v5.5/edit', size)), [0.0224, 0.0344, 0.0696], 'Seedream 5.5: its 1.5K, 2K and 3K tiers')
assert.ok(at('openai/gpt-image-2.6-flare/edit', [1080, 1920]) > at('openai/gpt-image-2.6-flare/edit', [1080, 1350]), 'GPT Image 2.6 costs more for more pixels')
for (const model of MODELS) {
  for (const [across, down] of [[1, 4], [9, 16], [4, 5], [1, 1], [16, 9], [21, 9], [4, 1]]) {
    for (const long of [800, 1600, 3200]) {
      const price = estimatePrice(model, across >= down ? [long, Math.round(long * down / across)] : [Math.round(long * across / down), long])
      assert.ok(price > 0 && price < 1, `${model.name} at ${across}:${down}, ${long} long: $${price}`)
    }
  }
}
console.log('ok  the price follows the size: Nano Banana 2.1 $0.041, $0.061, $0.113 at 1k, 2k, 4k; Seedream 5.5 $0.022, $0.034, $0.070 by megapixels; GPT Image 2.6 by pixels; every model has a price at every shape and size')

// Every model takes the size in its own parameter: a ratio and resolution, free pixels, or a preset.
const sizes = Object.fromEntries(MODELS.map(model => [model.id, model.size([1600, 900])]))
assert.deepEqual(sizes, {
  'google/nano-banana-2.1/edit': { aspect_ratio: '16:9', resolution: '2k' },
  'google/nano-banana-pro/edit': { aspect_ratio: '16:9', resolution: '2k' },
  'openai/gpt-image-2.6-flare/edit': { size: '1600x896' },
  'bytedance/seedream-v5.5/edit': { size: '2048*1152' },
  'black-forest-labs/flux-3/edit': { aspect_ratio: '16:9', resolution: '1k' },
  'qwen-image-3.0/edit': { size: '1440*816' },
})
assert.deepEqual(MODELS.find(model => model.id === 'openai/gpt-image-2.6-flare/edit').size([1080, 1920]), { size: '1088x1920' }, 'GPT Image 2.6 takes any size in steps of 16')
console.log(`ok  the size of a 1600 x 900 image, in each model's own parameter: ${JSON.stringify(sizes)}`)

// models.mjs --refresh reads Atlas Cloud's public catalog, each model's llms.txt and its readme: here
// a saved copy, cut down and split over two pushes as the page sends it. For each model in the list it
// gives the pricing as Atlas Cloud has it now, and says what moved; then it lists the edit models not
// in the list and not left out on purpose, with price, pricing and image field. Text-to-image, video
// and the rest stay out.
const catalogDir = join(here, 'atlas-catalog')
const catalog = readFileSync(join(catalogDir, 'media.html'), 'utf8')
assert.deepEqual(parseCatalog(catalog).map(entry => entry.id).sort(), ['bytedance/seedream-v5.5/layer-decomposition', 'bytedance/seedance-2.0/text-to-video', 'google/nano-banana-2.1-developer/edit', 'google/nano-banana-2.1/edit', 'google/nano-banana-2.1/text-to-image', 'google/nano-banana-2/edit', 'luma/uni-1/edit'].sort(), 'each model once')
const fetched = []
const fromDisk = catalogText => async (url) => {
  fetched.push(url)
  if (url.endsWith('/media.md')) return catalogText
  if (url.startsWith('https://static.atlascloud.ai/model/readme/')) return readFileSync(join(catalogDir, url.split('/').pop().replace(/\.md$/, '.readme.md')), 'utf8')
  return readFileSync(join(catalogDir, `${url.replace('https://www.atlascloud.ai/models/', '').replace('/llms.txt', '').replaceAll('/', '_')}.llms.txt`), 'utf8')
}
const found = await refresh(fromDisk(catalog))
const banana = found.pricing.find(entry => entry.id === 'google/nano-banana-2.1/edit')
assert.deepEqual([banana.listed, banana.discount, banana.changed], ['$0.04 per image', 0.8, []], 'Nano Banana 2.1 lists $0.04 at 80% of its readme\'s prices, as models.mjs has it')
assert.match(banana.readme.summary, /^Each request is billed for the output image at its resolution, plus a small fee for each input image/)
assert.deepEqual(banana.readme.units.slice(0, 4).map(unit => `${unit.sku} ${unit.price}`), ['sku_1k $0.05 per image', 'sku_2k $0.075 per image', 'sku_4k $0.14 per image', 'sku_input_image $0.00168 per image'], 'the readme\'s unit prices, which the rule in models.mjs follows')
assert.deepEqual(found.pricing.filter(entry => entry.error).map(entry => entry.id), MODELS.slice(1).map(model => model.id), 'the saved catalog lists only Nano Banana 2.1 of the six')
assert.deepEqual(found.missing.map(({ id, price, image }) => [id, price, image]), [
  ['google/nano-banana-2.1-developer/edit', '$0.0175 per image', { field: 'reference_images', list: true }],
  ['luma/uni-1/edit', '$0.0477 per image', { field: 'image', list: false }],
])
assert.deepEqual(found.missing.map(entry => [entry.discount, entry.readme.units.length, entry.readme.notes.length]), [[0.35, 6, 0], [1, 0, 0]], 'a missing model comes with its pricing too, or with none when its readme names none')
assert.ok(fetched.every(url => /^https:\/\/(?:www\.atlascloud\.ai\/models\/|static\.atlascloud\.ai\/model\/readme\/)/.test(url)), `public pages only: ${fetched.join(', ')}`)
// Atlas Cloud raises Nano Banana 2.1 and drops its discount: --refresh says so.
const raised = await refresh(fromDisk(catalog.replace('\\"discount\\":\\"80\\",\\"actual\\":{\\"base_price\\":\\"0.04\\"', '\\"discount\\":\\"100\\",\\"actual\\":{\\"base_price\\":\\"0.05\\"')))
assert.deepEqual(raised.pricing[0].changed, ['lists $0.05 an image, models.mjs $0.04', 'charges 100% of the readme\'s prices, models.mjs 80%'])
console.log(`ok  models.mjs --refresh gives each model's pricing from its llms.txt, readme and catalog entry, flags a price or discount that moved (${raised.pricing[0].changed.join('; ')}), and lists the edit models not yet in the list with theirs: ${found.missing.map(model => `${model.id} ${model.price}`).join(', ')}`)

// The API refuses, or the model fails: a clear message, and nothing saved.
mock.state.mode = 'balance'
const broke = await generate(['--round', '1', '--variant', 'B-split', '--screen', '1080x1350'])
assert.equal(broke.code, 1)
assert.match(broke.out, /Atlas Cloud refused generateImage: 402 insufficient balance\. Top up at https:\/\/www\.atlascloud\.ai\/console\/billing/)
mock.state.mode = 'failed'
const flagged = await generate(['--round', '1', '--variant', 'B-split', '--screen', '1080x1350'])
assert.equal(flagged.code, 1)
assert.match(flagged.out, /Nano Banana 2.1 failed: Prompt contains disallowed content \(code 1039\)/)
mock.state.mode = 'ok'
// Each keeps a .json of the try with its error, under its time, so the storyboard's studio lists it; no
// image, no number taken, nothing spent.
const failedTries = files().filter(file => file.includes('-failed-'))
assert.equal(files().length - failedTries.length, 6, 'a refusal saves no image')
assert.deepEqual(failedTries.map(file => JSON.parse(readFileSync(join(generatedDir, file), 'utf8'))).map(record => [record.cost, record.error.split(':')[0]]).sort(), [[0, 'Atlas Cloud refused generateImage'], [0, 'Nano Banana 2.1 failed']])
for (const output of [noKey, first, two, broke, flagged]) assert.ok(!output.out.includes(MOCK_KEY), 'no output shows the key')
console.log(`ok  a refusal or a failed image says why and saves no image, only a .json of the try with its error:\n    ${broke.out.trim()}\n    ${flagged.out.trim()}`)

// The round file holds the images, packed by generate.mjs in place and again by a build, newest first.
const packed = () => JSON.parse(/^const GENERATED = (.*);$/m.exec(readFileSync(htmlFile, 'utf8'))[1])
assert.deepEqual(packed().results.map(result => result.file).sort(), [FILE(1), FILE(2), FILE(3)])
assert.equal(packed().results.at(-1).file, FILE(1), 'newest first')
assert.equal(packed().model, DEFAULT_MODEL, 'the default model')
writeFileSync(join(imageDir, 'brief.md'), `${readFileSync(join(imageDir, 'brief.md'), 'utf8')}\nModel: qwen-image-3.0/edit\n`)
assert.equal(run('round.mjs', '.blockout/gen/round-1').code, 0)
assert.deepEqual(packed().results.map(result => result.file).sort(), [FILE(1), FILE(2), FILE(3)], 'a build packs them too')
assert.equal(packed().model, 'qwen-image-3.0/edit', 'brief.md\'s Model line picks the image\'s model')
assert.ok(packed().results.every(result => result.src.startsWith('data:image/png;base64,')))
for (const file of [htmlFile, join(imageDir, 'rounds.js'), join(imageDir, 'inbox.js'), ...readdirSync(generatedDir).filter(file => file.endsWith('.json')).map(file => join(generatedDir, file))]) assert.ok(!readFileSync(file, 'utf8').includes(MOCK_KEY), `${basename(file)} holds no key`)
writeFileSync(join(imageDir, 'brief.md'), readFileSync(join(imageDir, 'brief.md'), 'utf8').replace('\nModel: qwen-image-3.0/edit\n', ''))
assert.equal(run('round.mjs', '.blockout/gen/round-1').code, 0)
console.log('ok  the round file packs every image of the round, newest first, from generate.mjs and from a build; brief.md\'s Model line sets the model; no file holds the key')

// The studio with no studio server set up: results under the prompt, one on the canvas in the blockout's place.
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
// What Generate shows: its parts on screen, and their words.
const restParts = target => target.evaluate(() => [...document.getElementById('generate').children].filter(part => part.checkVisibility()).map(part => part.id || part.className))
const sectionText = target => target.evaluate(() => document.getElementById('generate').innerText.replace(/\s+/g, ' ').trim())
const generateState = target => target.evaluate(() => document.getElementById('generate').dataset.state)
// The Generate section alone, with a menu that opens out of it, and no toast, hover or focus ring left
// on it by the test.
async function sectionShot(target, name) {
  if (!shotsDir) return
  await target.mouse.move(0, 0)
  await target.evaluate(() => {
    document.getElementById('toast').hidden = true
    if (!document.activeElement?.closest('.generate-menu')) document.activeElement?.blur()
  })
  const clip = await target.evaluate(() => {
    const boxes = ['generate', 'atlas-menu', 'count-menu'].map(id => document.getElementById(id)).filter(part => part.checkVisibility()).map(part => part.getBoundingClientRect())
    const [left, top] = [Math.min(...boxes.map(box => box.left)), Math.min(...boxes.map(box => box.top))]
    return { x: left, y: top, width: Math.max(...boxes.map(box => box.right)) - left, height: Math.max(...boxes.map(box => box.bottom)) - top }
  })
  await target.screenshot({ path: join(shotsDir, name), clip })
}
const page = await studioContext(false)
const thumbs = () => page.locator('#results .result-thumb').evaluateAll(buttons => buttons.map(button => `${button.dataset.file}: ${button.querySelector('.result-model').textContent}${button.getAttribute('aria-pressed') === 'true' ? '*' : ''}`))
const onCanvas = () => page.evaluate(() => {
  const image = document.getElementById('result-image')
  return image.hidden ? null : image.dataset.file
})
assert.equal(await page.evaluate(() => document.body.dataset.variant), LABEL)
assert.equal(await page.locator('#generate-button').isVisible(), true, 'the Prompt section has Generate')
// At rest the trigger names the model alone; the button carries the count's total to the cent, and its
// tooltip the estimate to a tenth of a cent. Tags and each model's price are in the list.
const face = target => target.evaluate(() => [document.getElementById('model-trigger').textContent, document.getElementById('count-value').textContent, document.getElementById('generate-label').textContent, document.getElementById('generate-price').textContent, /about (\$[\d.]+)/.exec(document.getElementById('generate-button').title)?.[1]])
assert.deepEqual(await face(page), ['Nano Banana 2.1', '1', 'Generate', '· $0.06', '$0.061'], 'the trigger shows the model; the button 1 image\'s price at 1080 x 1350, which is 2k, to the cent, and the tooltip to a tenth of a cent')
assert.deepEqual(await restParts(page), ['section-title generate-head', 'model-picker', 'generate-row'], 'at rest: the head, the model and the split row; with no studio server, no ⋯')
assert.equal(await sectionText(page), 'Generate Nano Banana 2.1 1 Generate · $0.06 I', 'no connected line, no cost line, no done line')
const countBox = await page.locator('#count-trigger').boundingBox()
const buttonBox = await page.locator('#generate-button').boundingBox()
assert.ok(Math.abs(countBox.width - 56) <= 2 && Math.abs(countBox.x + countBox.width - buttonBox.x) < 1 && countBox.y === buttonBox.y && countBox.height === buttonBox.height, `the count is about 56 px, attached to the button's left as one control: ${JSON.stringify([countBox, buttonBox])}`)
const listed = await thumbs()
assert.equal(listed.length, 3)
assert.equal(listed.at(-1), `${FILE(1)}: Nano Banana 2.1`, 'newest first, each with its model')
// Each card: the model, then when and what it cost; the number is in the tooltip and the name a
// screen reader gets, not on the card.
const card = file => page.evaluate((file) => {
  const thumb = document.querySelector(`#results .result-thumb[data-file="${file}"]`)
  const save = thumb.closest('.result-card').querySelector('.result-save')
  return { text: thumb.innerText.replace(/\s+/g, ' ').trim(), when: thumb.querySelector('.result-when').textContent, name: thumb.getAttribute('aria-label'), title: thumb.title, save: save.title, saveName: save.getAttribute('aria-label') }
}, file)
const oldest = await card(FILE(1))
assert.match(oldest.when, /^\d{2}:\d{2} · \$0\.000$/, 'the time it came back, and what it cost when Atlas Cloud said: nothing, made on the mock')
assert.equal(oldest.text, `Nano Banana 2.1 ${oldest.when}`, 'two lines under the image, and no "Result 1"')
assert.match(oldest.name, /^Result 1, Nano Banana 2\.1, \d{2}:\d{2}, \$0\.000$/, 'a screen reader hears the number')
assert.match(oldest.title, /^Result 1: .*, by google\/nano-banana-2\.1\/edit in [\d.]+ s, at \d{2}:\d{2}, billed \$0$/, 'the tooltip has the number, the model, the time taken, when, and the bill')
assert.deepEqual([oldest.save, oldest.saveName], ['Download result 1', 'Download result 1'], 'its download says which')
assert.match((await card(FILE(2))).when, /^\d{2}:\d{2}$/, 'a result with no cost shows none')
// The head: Results and the count on one baseline, and nothing else.
const head = await page.evaluate(() => {
  const title = document.getElementById('results-head')
  const [name, count] = [...title.children].map(part => part.getBoundingClientRect())
  return { text: [...title.children].map(part => part.textContent).join(' '), parts: title.children.length, controls: title.querySelectorAll('button, a').length, bottoms: Math.round(Math.abs(name.bottom - count.bottom) * 2) / 2, download: document.getElementById('result-download').checkVisibility() }
})
assert.deepEqual(head, { text: 'Results · 3', parts: 2, controls: 0, bottoms: 0, download: false }, 'Results · 3 on one baseline, with no Download link in the head')
// Each image at its own ratio across the card's width: no bars beside it.
const shapes = await page.locator('#results img').evaluateAll(images => images.map(image => ({ ratio: Math.abs(image.clientWidth / image.clientHeight - image.naturalWidth / image.naturalHeight), across: image.closest('.result-card').clientWidth - image.clientWidth, fit: getComputedStyle(image).objectFit })))
assert.ok(shapes.every(shape => shape.ratio < 0.01 && shape.across === 0 && shape.fit === 'fill'), `each thumbnail keeps the image's 4:5, the card's width: ${JSON.stringify(shapes)}`)
assert.equal(await onCanvas(), FILE(3), 'a variant with pictures opens on its newest: the Rounds step shows its picture')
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
// Download on each result: on the selected one always; on another on hover or focus, and it saves
// that one without putting it on the canvas.
const saveShown = file => page.evaluate(file => getComputedStyle(document.querySelector(`#results .result-thumb[data-file="${file}"] + .result-save`)).opacity, file)
const saveComesUp = file => page.waitForFunction(file => getComputedStyle(document.querySelector(`#results .result-thumb[data-file="${file}"] + .result-save`)).opacity === '1', file, { timeout: 2000 })
await page.mouse.move(0, 0)
assert.deepEqual([await saveShown(FILE(1)), await saveShown(FILE(2))], ['1', '0'], 'the selected result shows its download; another hides it')
await page.hover(`#results .result-thumb[data-file="${FILE(2)}"]`)
await saveComesUp(FILE(2))
const other = await download(page, () => page.click(`#results .result-thumb[data-file="${FILE(2)}"] + .result-save`))
assert.deepEqual([basename(other), await onCanvas()], [FILE(2), FILE(1)], 'hovered, another result\'s download saves it and leaves the canvas as it is')
await page.mouse.move(0, 0)
await page.focus(`#results .result-thumb[data-file="${FILE(3)}"]`)
await saveComesUp(FILE(3))
const saved = await download(page, () => page.click(`#results .result-thumb[data-file="${FILE(1)}"] + .result-save`))
assert.equal(basename(saved), FILE(1))
assert.ok(readFileSync(saved).equals(modelImage), 'Download saves the PNG as it came back')
await page.evaluate(() => document.activeElement.blur())
const byKey = await download(page, () => page.keyboard.press('s'))
assert.equal(basename(byKey), FILE(1), 'key S saves the result selected')
assert.ok(readFileSync(byKey).equals(modelImage), 'key S saves the result on screen')
await page.keyboard.press('?')
for (const [key, text] of [['I', 'Generate: send the clean PNG and its prompt'], ['B', 'Show the blockout or the generated result']]) assert.equal(await page.locator('#help dd', { hasText: text }).isVisible(), true, `? lists key ${key}`)
await page.keyboard.press('Escape')
if (shotsDir) await page.screenshot({ path: join(shotsDir, 'generate-result.png') })
console.log(`ok  studio: results under the prompt newest first, each at its own ratio with its model, time and cost (${listed.join(', ')}); Results · 3 in the head; a click shows one over the blockout at its exact box; B and the top bar's switch go between them; each result's download and S save the PNG as it came back`)
// The Results section at 1440 x 900, light and dark, with three results and with one, the first
// selected.
async function resultsShots(target, count) {
  if (!shotsDir) return
  await target.setViewportSize({ width: 1440, height: 900 })
  for (const theme of ['light', 'dark']) {
    if (await target.evaluate(() => document.documentElement.dataset.theme) !== theme) await target.keyboard.press('l')
    await target.mouse.move(0, 0)
    await target.evaluate(() => {
      document.getElementById('toast').hidden = true
      document.activeElement?.blur()
    })
    await target.locator('#results-panel').screenshot({ path: join(shotsDir, `results-${count}-${theme}.png`) })
  }
  await target.keyboard.press('l')
  await target.setViewportSize({ width: 1600, height: 1000 })
}
await resultsShots(page, 3)
const one = await studioContext(false)
// One result: the round keeps only the first, as a round with one image would.
await one.evaluate(() => {
  results.splice(0, results.length - 1)
  renderResults()
})
await one.locator('#results .result-thumb').click()
const single = await one.evaluate(() => [[...document.getElementById('results-head').children].map(part => part.textContent).join(' '), document.querySelector('#results .result-card').clientWidth, document.getElementById('results').clientWidth])
assert.ok(single[0] === 'Results · 1' && single[1] < single[2] / 2, `one result takes one of the two columns: ${JSON.stringify(single)}`)
await resultsShots(one, 1)
await one.context().close()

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
await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Couldn\'t reach your agent. The message is copied'))
const notesMessage = await page.evaluate(() => navigator.clipboard.readText())
for (const part of [
  `- Pin 1, on the generated image ${FILE(1)}: Draw the phone face on, not tilted.\n  Generated image: .blockout/gen/generated/${FILE(1)}, by google/nano-banana-2.1/edit. The pin is where the blockout's region sits under it.\n  Region: #phone, labelled "phone, front on"\n  Box: `,
  `- Pin 2, whole image, on the generated image ${FILE(1)}: Too dark overall.\n  Generated image: `,
  'Pins on the generated image are about what the image model drew from this blockout. Change the blockout, the Style paragraph in brief.md or the labels',
]) assert.ok(notesMessage.includes(part), `the message lacks: ${part}\n${notesMessage}`)
await page.keyboard.press('c')
console.log(`ok  notes on a result: pins by the blockout's regions, shown on that result only, sent marked as on the generated image\n\n----- clipboard -----\n${notesMessage}----- end -----\n`)

// Generate with no studio server set up copies a message for the agent.
await page.keyboard.press('b')
await page.keyboard.press('i')
await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('The studio isn\'t set up on this Mac, so Generate can\'t run here. The message to generate B Split with Nano Banana 2.1 is copied'))
const generateMessage = await page.evaluate(() => navigator.clipboard.readText())
assert.equal(generateMessage, `Generate B Split, screen 1080x1350, in round 1 with Nano Banana 2.1

Image folder: .blockout/gen
Round: round-1 (.blockout/gen/round-1.html)
Image: ${LABEL}, 4:5, 1080 × 1350
Model: google/nano-banana-2.1/edit, 1 image

Next: use the blockout skill. Run generate.mjs .blockout/gen --round round-1 --variant B-split --screen 1080x1350 --model google/nano-banana-2.1/edit --count 1, then build round-1 again so the studio shows the images.
`)
await page.click('#model-trigger')
await page.click('#model-list [role="option"]:has-text("GPT Image 2.6")')
assert.deepEqual(await face(page), ['GPT Image 2.6', '1', 'Generate', '· $0.03', '$0.027'], 'the button follows the pick')
// The count's menu: 1 to 4 images with each total, the count picked marked; a pick sets the button.
await page.click('#count-trigger')
assert.deepEqual(await page.locator('#count-menu button').evaluateAll(rows => rows.map(row => row.innerText.replace(/\s+/g, ' ') + (row.getAttribute('aria-pressed') === 'true' ? '*' : ''))), ['1 image $0.03*', '2 images $0.05', '3 images $0.08', '4 images $0.11'], 'a short list of 1 to 4 images, with what each costs')
assert.equal(await page.evaluate(() => document.activeElement.dataset.count), '1', 'focus on the count picked')
if (shotsDir) await sectionShot(page, 'generate-count-light.png')
await page.click('#count-menu [data-count="2"]')
assert.deepEqual([await face(page), await page.locator('#count-menu').isVisible(), await page.evaluate(() => document.activeElement.id)], [['GPT Image 2.6', '2', 'Generate 2', '· $0.05', '$0.055'], false, 'count-trigger'], 'the button follows the count: Generate 2 and its total; the menu closes back to the count')
await page.keyboard.press('Enter')
await page.keyboard.press('ArrowDown')
await page.keyboard.press('Enter')
assert.equal((await face(page))[1], '3', 'Enter opens it from the count, Down and Enter pick')
await page.keyboard.press('Enter')
await page.keyboard.press('2')
assert.deepEqual([(await face(page)).slice(1, 3), await page.locator('#count-menu').isVisible()], [['2', 'Generate 2'], false], 'a digit picks in the open menu')
await page.click('#generate-button')
await page.waitForFunction(() => document.getElementById('toast').textContent.includes('with GPT Image 2.6 is copied'))
assert.match(await page.evaluate(() => navigator.clipboard.readText()), /--model openai\/gpt-image-2\.6-flare\/edit --count 2,/)
assert.equal(await onCanvas(), null, 'the blockout stays')
await page.context().close()
console.log(`ok  Generate with no studio server set up (key I or the button) copies a message for the agent, with the model and count picked\n\n----- clipboard -----\n${generateMessage}----- end -----\n`)

// The model picker: a listbox in a popover, opened by a click or key E, as wide as the panel or wider.
// Each row is about 52 px: the name with its Default and Newest tags, the price for this image, a hint
// from our test and a check on the model picked; a footer names the size. Up and Down, Home and End
// move, a letter jumps, Enter picks, Esc closes back to the trigger, and a click outside closes it. No
// studio key fires behind it. The prices and the button's total follow the model, the count and the
// screen's size, and the pick stays for the image folder after a reload.
const pickerPage = await studioContext(false)
await pickerPage.setViewportSize({ width: 1440, height: 900 })
const picker = () => pickerPage.evaluate(() => {
  const active = document.getElementById('model-list').getAttribute('aria-activedescendant')
  return { open: !document.getElementById('model-menu').hidden, expanded: document.getElementById('model-trigger').getAttribute('aria-expanded'), focus: document.activeElement.id, active: active ? document.getElementById(active).dataset.id : null }
})
const id = name => MODELS.find(model => model.name === name).id
assert.deepEqual(await picker(), { open: false, expanded: 'false', focus: '', active: null })
await pickerPage.keyboard.press('e')
assert.deepEqual(await picker(), { open: true, expanded: 'true', focus: 'model-list', active: DEFAULT_MODEL }, 'key E opens the list on the model picked, with focus on it')
const rows = await pickerPage.evaluate(() => [...document.querySelectorAll('#model-list > *')].map(row => [
  row.getAttribute('role'),
  row.querySelector('.model-option-name').textContent,
  [...row.querySelectorAll('.model-tag')].map(tag => tag.textContent).join(' '),
  row.querySelector('.model-option-price').textContent,
  row.querySelector('.model-option-hint').textContent,
  row.getAttribute('aria-selected') === 'true' && row.querySelector('.model-check').checkVisibility({ visibilityProperty: true }),
]))
assert.deepEqual(rows, [
  ['option', 'Nano Banana 2.1', 'Default Newest', '$0.061', 'Kept the layout, pose and windows in our test', true],
  ['option', 'Nano Banana Pro', '', '$0.14', 'Costly; moved the camera in our test', false],
  ['option', 'GPT Image 2.6', '', 'about $0.027', 'Restyles freely; changed the windows in our test', false],
  ['option', 'Seedream 5.5', '', '$0.022', 'Cheapest; changed the ratio in our test', false],
  ['option', 'FLUX 3', '', 'about $0.028', 'Keeps the room; moved the car indoors in our test', false],
  ['option', 'Qwen Image 3.0', '', '$0.030', 'Not tested yet', false],
], 'each row: its name and tags, its price for this image, its hint, and the check on the one picked')
const layout = await pickerPage.evaluate(() => {
  const menu = document.getElementById('model-menu').getBoundingClientRect()
  const content = document.getElementById('model-trigger').getBoundingClientRect()
  const cut = [...document.querySelectorAll('.model-option-name, .model-option-price, .model-option-hint, .model-option-title')].filter(part => part.scrollWidth > part.clientWidth + 1 || part.getBoundingClientRect().right > menu.right + 0.5).map(part => part.textContent)
  return { role: document.getElementById('model-list').getAttribute('role'), heights: [...document.querySelectorAll('.model-option')].map(row => Math.round(row.getBoundingClientRect().height)), width: Math.round(menu.width), content: Math.round(content.width), inside: menu.left >= 0 && menu.top >= 0 && menu.right <= innerWidth && menu.bottom <= innerHeight, cut, foot: document.getElementById('model-foot').textContent }
})
assert.equal(layout.role, 'listbox')
assert.ok(layout.heights.every(height => height >= 48 && height <= 56), `rows about 52 px tall: ${layout.heights}`)
assert.ok(layout.width >= layout.content && layout.width <= layout.content + 80, `as wide as the panel's content or a little wider: ${layout.width} px for ${layout.content}`)
assert.deepEqual([layout.inside, layout.cut, layout.foot], [true, [], 'Prices from Atlas Cloud for 1080 × 1350.'], 'inside the window, nothing cut off, and the size the prices are for')
const step = async (keys, name, why) => {
  for (const key of [keys].flat()) await pickerPage.keyboard.press(key)
  assert.equal((await picker()).active, id(name), why)
}
await step('ArrowDown', 'Nano Banana Pro', 'Down moves')
await step(['ArrowDown', 'ArrowDown'], 'Seedream 5.5', 'and again')
await step('ArrowUp', 'GPT Image 2.6', 'Up moves back')
await step('End', 'Qwen Image 3.0', 'End goes to the last')
await step('Home', 'Nano Banana 2.1', 'Home to the first')
await step('f', 'FLUX 3', 'a letter jumps to a model')
await step('q', 'Qwen Image 3.0', 'another letter, typed fast, jumps to its model')
await step('n', 'Nano Banana 2.1', 'n to the first Nano Banana')
await step('n', 'Nano Banana Pro', 'and again to the next')
await pickerPage.waitForTimeout(800)
await step(['s', 'e'], 'Seedream 5.5', 'letters typed fast spell a name')
const canvasBefore = await pickerPage.evaluate(() => document.body.dataset.result)
await step(['b', 'i', '?', '1'], 'Seedream 5.5', 'other keys move nothing')
assert.deepEqual(await pickerPage.evaluate(() => [document.getElementById('help').hidden, document.body.dataset.result, document.getElementById('toast').hidden]), [true, canvasBefore, true], 'and no studio key fires behind the list: no help card, the canvas as it was, no Generate')
await step('ArrowUp', 'GPT Image 2.6', 'Up again')
await pickerPage.keyboard.press('ArrowDown')
await pickerPage.keyboard.press('Enter')
assert.deepEqual(await picker(), { open: false, expanded: 'false', focus: 'model-trigger', active: null }, 'Enter picks, closes and returns focus to the trigger')
assert.deepEqual(await face(pickerPage), ['Seedream 5.5', '1', 'Generate', '· $0.02', '$0.022'], 'the trigger and the button follow the pick')
await pickerPage.click('#model-trigger')
assert.deepEqual(await picker(), { open: true, expanded: 'true', focus: 'model-list', active: id('Seedream 5.5') }, 'a click opens it too, on the model picked')
await pickerPage.keyboard.press('ArrowDown')
await pickerPage.keyboard.press('Escape')
assert.deepEqual([await picker(), (await face(pickerPage))[0]], [{ open: false, expanded: 'false', focus: 'model-trigger', active: null }, 'Seedream 5.5'], 'Esc closes, back on the trigger, and picks nothing')
await pickerPage.click('#model-trigger')
await pickerPage.click('#prompt-text')
assert.deepEqual([(await picker()).open, (await face(pickerPage))[0]], [false, 'Seedream 5.5'], 'a click outside closes it and picks nothing')
await pickerPage.click('#model-trigger')
await pickerPage.click('#model-list [role="option"]:has-text("GPT Image 2.6")')
await pickerPage.click('#count-trigger')
await pickerPage.click('#count-menu [data-count="3"]')
assert.deepEqual(await face(pickerPage), ['GPT Image 2.6', '3', 'Generate 3', '· $0.08', '$0.082'], 'a click on a row picks it; the button counts 3')
// Another screen of another ratio: the same model costs more for the pixels of 1080 x 1920.
await pickerPage.click('#stage')
await pickerPage.keyboard.press('ArrowDown')
assert.equal(await pickerPage.evaluate(() => document.body.dataset.variant), 'B-split--1080x1920')
assert.deepEqual((await face(pickerPage)).slice(0, 4), ['GPT Image 2.6', '3', 'Generate 3', '· $0.12'], 'the total follows the screen\'s ratio')
await pickerPage.keyboard.press('e')
assert.deepEqual([await pickerPage.locator('#model-foot').textContent(), await pickerPage.locator('#model-list [aria-selected="true"] .model-option-price').textContent()], ['Prices from Atlas Cloud for 1080 × 1920.', 'about $0.039'])
await pickerPage.keyboard.press('Escape')
await pickerPage.reload()
await pickerPage.waitForSelector('body[data-ready="true"]')
assert.equal((await face(pickerPage))[0], 'GPT Image 2.6', 'the pick stays for the image folder after a reload')
await pickerPage.keyboard.press('?')
assert.equal(await pickerPage.locator('#model-help').isVisible(), true, '? lists key E')
await pickerPage.keyboard.press('Escape')
// Both themes: the open list takes its colours from the tokens, and the theme button keeps it open.
const tokenColours = () => pickerPage.evaluate(() => {
  const probe = document.createElement('div')
  document.body.append(probe)
  const colour = token => {
    probe.style.background = `var(${token})`
    return getComputedStyle(probe).backgroundColor
  }
  const menu = getComputedStyle(document.getElementById('model-menu'))
  const picked = getComputedStyle(document.querySelector('#model-list [aria-selected="true"]'))
  const seen = { menu: menu.backgroundColor, border: menu.borderTopColor, picked: picked.backgroundColor, hint: getComputedStyle(document.querySelector('.model-option-hint')).color }
  const tokens = { menu: colour('--chrome'), border: colour('--line'), picked: colour('--chrome-3'), hint: colour('--text-2') }
  probe.remove()
  return { theme: document.documentElement.dataset.theme, seen, tokens }
})
const themes = []
for (const theme of ['light', 'dark']) {
  await pickerPage.click('#model-trigger')
  if (await pickerPage.evaluate(() => document.documentElement.dataset.theme) !== theme) await pickerPage.click('#theme-button')
  assert.equal((await picker()).open, true, 'the theme button keeps the list open')
  const colours = await tokenColours()
  assert.equal(colours.theme, theme)
  assert.deepEqual(colours.seen, colours.tokens, `${theme}: the list, its border, the picked row and the hints are the theme's tokens`)
  themes.push(`${theme} ${colours.seen.menu}`)
  if (shotsDir) await pickerPage.screenshot({ path: join(shotsDir, `model-picker-${theme}.png`) })
  await pickerPage.keyboard.press('Escape')
}
if (shotsDir) await pickerPage.screenshot({ path: join(shotsDir, 'model-picker-closed.png') })
await pickerPage.context().close()
console.log(`ok  model picker: key E and a click open a listbox of 6 rows ${layout.heights[1]} px tall in a ${layout.width} px popover for ${layout.content} px of panel, nothing cut off; Up, Down, Home, End and letters move it, Enter picks, Esc and a click outside close it, no studio key fires behind it; the trigger and the button's total follow the model, the count and the screen (GPT Image 2.6 about $0.027 at 1080 x 1350, $0.039 at 1080 x 1920); the pick survives a reload; tokens in ${themes.join(', ')}`)

// The Image panel: ] hides it to a rail and the canvas fits the room it leaves; the choice stays after a
// reload. Below a 1280 px window it starts as the rail. An image with no results says what will show there.
const panelPage = await studioContext(false)
await panelPage.setViewportSize({ width: 1300, height: 1000 })
const nextFrame = () => panelPage.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
await nextFrame()
const panelState = () => panelPage.evaluate(() => ({ panel: Math.round(document.getElementById('image-panel').getBoundingClientRect().width), body: !document.getElementById('image-body').checkVisibility(), canvas: Math.round(document.getElementById('screen').getBoundingClientRect().width) }))
const open = await panelState()
assert.deepEqual([open.panel, open.body], [352, false], 'the Image panel is 352 px wide and open')
assert.equal(await panelPage.locator('#image-title').textContent(), 'Image')
assert.equal(await panelPage.locator('#image-for').textContent(), 'B Split · 1080x1350')
await panelPage.keyboard.press(']')
await nextFrame()
const closed = await panelState()
assert.deepEqual([closed.panel, closed.body], [40, true], '] folds it to a 40 px rail')
assert.ok(closed.canvas > open.canvas, `Fit grows the canvas into the room: ${open.canvas} -> ${closed.canvas} px`)
await panelPage.reload()
await panelPage.waitForSelector('body[data-ready="true"]')
assert.equal((await panelState()).panel, 40, 'it stays folded after a reload')
await panelPage.click('#image-rail')
await nextFrame()
assert.deepEqual(await panelState(), open, 'the rail opens it again, and the canvas fits back')
await panelPage.keyboard.press('?')
assert.equal(await panelPage.locator('#image-help').isVisible(), true, '? lists ]')
await panelPage.keyboard.press('Escape')
await panelPage.keyboard.press('ArrowDown')
assert.equal(await panelPage.evaluate(() => document.body.dataset.variant), 'B-split--1080x1920')
assert.deepEqual([await panelPage.locator('#results-count').textContent(), await panelPage.locator('#result-download').isVisible(), await panelPage.locator('#results-empty').textContent()], ['none yet', false, 'Generated images for B Split · 1080x1920 show here, newest first. Click one to lay it over the blockout and compare.'], 'an image with no results says so')
await panelPage.context().close()
const small = await browser.newContext({ viewport: { width: 1200, height: 800 } })
const smallPage = await small.newPage()
await smallPage.goto(`${pathToFileURL(htmlFile).href}#v=2&s=1`)
await smallPage.waitForSelector('body[data-ready="true"]')
assert.deepEqual(await smallPage.evaluate(() => [Math.round(document.getElementById('image-panel').getBoundingClientRect().width), document.getElementById('image-rail').checkVisibility()]), [40, true], 'below 1280 px the panel starts as the rail')
await smallPage.keyboard.press(']')
assert.equal(await smallPage.evaluate(() => Math.round(document.getElementById('image-panel').getBoundingClientRect().width)), 352, 'and ] still opens it')
await small.close()
console.log(`ok  Image panel: ] folds it to a rail and back, the canvas fits ${open.canvas} -> ${closed.canvas} px, the choice survives a reload, it starts as a rail below 1280 px, and an image with no results says what shows there`)

// Through the studio server: serve.mjs runs generate.mjs and streams its steps, at 1440 x 900, with no
// agent waiting. The key comes from the environment, so ⋯ shows the balance and where the key is, and
// offers no Change or Remove.
const studio = await startStudio(env)
const live = await studioContext(true)
await live.setViewportSize({ width: 1440, height: 900 })
await live.locator('#atlas-more').waitFor({ timeout: 5000 })
const pngs = () => files().filter(file => file.endsWith('.png')).length
const polls = () => mock.requests.filter(request => request.path.startsWith('/api/v1/model/prediction/')).length
const label = () => live.locator('#generate-label').textContent()
assert.deepEqual(await restParts(live), ['section-title generate-head', 'model-picker', 'generate-row'], 'at rest: the head with ⋯, the model and the split row')
assert.equal(await sectionText(live), 'Generate Nano Banana 2.1 1 Generate · $0.06 I', 'no connected line, no cost line, no done line')
assert.equal(await live.locator('#atlas-more').getAttribute('title'), `Atlas Cloud account. Key …${MOCK_KEY.slice(-4)}, from the ATLASCLOUD_API_KEY environment variable`)
await sectionShot(live, 'generate-rest-light.png')
await live.click('#atlas-more')
assert.deepEqual(await live.locator('#atlas-menu > :visible').allInnerTexts(), ['Key from ATLASCLOUD_API_KEY', 'Balance $22.83'], 'a key from the environment: where it is and the balance, no Change key or Remove key')
await live.keyboard.press('Escape')
assert.deepEqual([await live.locator('#atlas-menu').isVisible(), await live.evaluate(() => document.activeElement.id)], [false, 'atlas-more'], 'Esc closes it back to ⋯')
console.log('ok  Generate at rest through the studio server: the head with ⋯ (the key\'s source and the balance), the model, and the count joined to Generate · $0.06; nothing else')

// Running: the button counts the seconds over a thin track, Cancel in the price's place, the picker
// and the count off. Esc cancels, and so does Cancel: back to rest, nothing saved, no more polls.
const runningPngs = pngs()
mock.state.mode = 'slow'
const progress = []
const watch = setInterval(async () => {
  const now = await live.evaluate(() => `${document.getElementById('generate-label').textContent} | ${document.getElementById('generate-button').title}`).catch(() => null)
  if (now && progress.at(-1) !== now) progress.push(now)
}, 30)
await live.keyboard.press('i')
await live.waitForFunction(() => /processing/.test(document.getElementById('generate-button').title), null, { timeout: 20000 })
const firstLabel = await label()
await live.waitForFunction(seen => document.getElementById('generate-label').textContent !== seen, firstLabel, { timeout: 3000 })
clearInterval(watch)
const runningView = await live.evaluate(() => ({
  state: document.getElementById('generate').dataset.state,
  disabled: ['generate-button', 'model-trigger', 'count-trigger'].map(id => document.getElementById(id).disabled),
  cancel: document.getElementById('generate-cancel').checkVisibility(),
  price: document.getElementById('generate-price').checkVisibility(),
  track: document.querySelector('.generate-track').getBoundingClientRect().height,
  fill: Number.parseFloat(document.getElementById('generate-fill').style.width),
}))
assert.match(firstLabel, /^Generating… \d+ s$/)
assert.match(await label(), /^Generating… \d+ s$/, 'and counts up')
assert.deepEqual({ ...runningView, fill: runningView.fill > 0 }, { state: 'running', disabled: [true, true, true], cancel: true, price: false, track: 3, fill: true }, 'Cancel takes the price\'s place over a thin track; the picker and the count are off')
assert.deepEqual(await restParts(live), ['section-title generate-head', 'model-picker', 'generate-row'], 'no line under the row while it runs')
await sectionShot(live, 'generate-running-light.png')
await live.keyboard.press('Escape')
await live.waitForFunction(() => document.getElementById('generate').dataset.state === 'rest')
assert.equal(await live.locator('#toast').textContent(), 'Cancelled.', 'Esc cancels')
await live.waitForTimeout(400)
const pollsAfterCancel = polls()
await live.waitForTimeout(400)
assert.equal(polls(), pollsAfterCancel, 'generate.mjs stops asking once the studio cancels')
await live.keyboard.press('i')
await live.waitForFunction(() => /processing/.test(document.getElementById('generate-button').title), null, { timeout: 20000 })
await live.click('#generate-cancel')
await live.waitForFunction(() => document.getElementById('generate').dataset.state === 'rest')
await live.waitForTimeout(400)
const pollsAfterButton = polls()
await live.waitForTimeout(400)
assert.equal(polls(), pollsAfterButton, 'and once Cancel is clicked')
assert.deepEqual([await label(), await restParts(live), pngs()], ['Generate', ['section-title generate-head', 'model-picker', 'generate-row'], runningPngs], 'Cancel too: back to rest, with no line, and nothing saved')
mock.state.mode = 'ok'
console.log(`ok  running: ${progress.map(line => line.split(' | ')[0]).filter((line, at, all) => all.indexOf(line) === at).join(' / ')}, Cancel in the price's place over a 3 px track, the picker and count off; Esc and Cancel stop it, save nothing, and generate.mjs stops polling`)

// Done: the I key generates; Added on the button for about 2 s, then rest. The new image comes first in
// Results, on the canvas, ringed once and scrolled into view, its model and time in its detail and
// tooltip and nowhere in Generate.
await live.keyboard.press('i')
await live.waitForFunction(() => document.getElementById('generate').dataset.state === 'done', null, { timeout: 20000 })
const doneAt = Date.now()
assert.equal(await sectionText(live), 'Generate Nano Banana 2.1 1 Added', 'Added, and no done line')
// It scrolls into view smoothly; wait for the scroll to end.
await live.waitForFunction(() => {
  const box = document.querySelector('#results .result-thumb').getBoundingClientRect()
  const scroll = document.getElementById('image-scroll').getBoundingClientRect()
  return box.top >= scroll.top - 1 && box.bottom <= scroll.bottom + 1
}, null, { timeout: 1500 }).catch(() => {})
const fresh = await live.evaluate(() => {
  const thumb = document.querySelector('#results .result-thumb')
  const box = thumb.getBoundingClientRect()
  const scroll = document.getElementById('image-scroll').getBoundingClientRect()
  return { file: thumb.dataset.file, fresh: thumb.dataset.fresh, seen: box.top >= scroll.top - 1 && box.bottom <= scroll.bottom + 1, detail: thumb.querySelector('.result-when').textContent, model: thumb.querySelector('.result-model').textContent, title: thumb.title, ring: getComputedStyle(thumb.querySelector('img')).animationName, canvas: document.getElementById('result-image').dataset.file }
})
assert.deepEqual({ ...fresh, detail: /^\d{2}:\d{2} · \$0\.000$/.test(fresh.detail), title: / by google\/nano-banana-2\.1\/edit in [\d.]+ s, at \d{2}:\d{2}, billed \$0$/.test(fresh.title) }, { file: FILE(4), fresh: 'true', seen: true, detail: true, model: 'Nano Banana 2.1', title: true, ring: 'result-fresh', canvas: FILE(4) }, `the new image first, ringed, in view, with its model and time: ${JSON.stringify(fresh)}`)
await sectionShot(live, 'generate-done-light.png')
await live.waitForFunction(() => document.getElementById('generate').dataset.state === 'rest', null, { timeout: 4000 })
const doneFor = Date.now() - doneAt
assert.ok(doneFor > 1200 && doneFor < 3000, `Added for about 2 s: ${doneFor} ms`)
assert.deepEqual([await label(), await live.locator('#results [data-fresh]').count()], ['Generate', 0], 'then rest, and the ring is gone')
assert.ok(existsSync(join(generatedDir, FILE(4))))
assert.ok(packed().results.some(result => result.file === FILE(4)), 'generate.mjs packed it into the round file')
if (shotsDir) await live.screenshot({ path: join(shotsDir, 'generate-live.png') })
console.log(`ok  done by key I: Added for ${doneFor} ms, then rest; ${FILE(4)} first in Results, ringed and in view, on the canvas, "${fresh.detail}"`)

// An error: one plain line under the row, in the error colour, with Retry, and Details for the full
// message. The blockout stays. Retry runs it again; the next Generate, or another model, clears it.
await live.keyboard.press('b')
mock.state.mode = 'balance'
await live.keyboard.press('i')
await live.locator('#generate-error').waitFor({ timeout: 20000 })
const errorView = () => live.evaluate(() => ({ text: document.getElementById('generate-error-text').textContent, details: document.getElementById('generate-details').checkVisibility() ? document.getElementById('generate-details').textContent : null, expanded: document.getElementById('generate-details-button').getAttribute('aria-expanded') }))
assert.deepEqual(await errorView(), { text: 'Out of Atlas credit. Top up on Atlas Cloud, then try again.', details: null, expanded: 'false' }, 'what failed in plain words')
assert.deepEqual(await restParts(live), ['section-title generate-head', 'model-picker', 'generate-row', 'generate-error'], 'one line under the row')
await live.click('#generate-details-button')
const opened = await errorView()
assert.match(opened.details, /^Atlas Cloud refused generateImage: 402 insufficient balance\. Top up at https:\/\/www\.atlascloud\.ai\/console\/billing$/, 'Details shows the full message')
assert.equal(opened.expanded, 'true')
assert.equal(await live.evaluate(() => document.getElementById('result-image').hidden), true, 'the blockout stays')
await sectionShot(live, 'generate-error-light.png')
mock.state.mode = 'ok'
await live.click('#generate-retry')
await live.waitForFunction(() => document.getElementById('generate').dataset.state === 'done', null, { timeout: 20000 })
assert.deepEqual([await live.locator('#generate-error').isVisible(), pngs()], [false, runningPngs + 2], 'Retry runs it again, and the line goes')
await live.waitForFunction(() => document.getElementById('generate').dataset.state === 'rest', null, { timeout: 4000 })
mock.state.mode = 'balance'
await live.keyboard.press('i')
await live.locator('#generate-error').waitFor({ timeout: 20000 })
await live.keyboard.press('e')
await live.keyboard.press('End')
await live.keyboard.press('Enter')
assert.deepEqual([await live.locator('#generate-error').isVisible(), (await face(live))[0]], [false, 'Qwen Image 3.0'], 'another model clears the line')
await live.keyboard.press('e')
await live.keyboard.press('Home')
await live.keyboard.press('Enter')
mock.state.mode = 'ok'
console.log(`ok  an error: "${opened.text}" under the row with Retry and Details ("${opened.details}"); the blockout stays; Retry generates again; the next Generate or another model clears it`)

// An error whose message carries a key: Details shows it without the key. The studio server's answer is
// routed here, as Atlas Cloud's own messages are scrubbed before they reach the studio.
const keyLike = 'tok-51Hc9f8e7d6c5b4a3928170f'
const isGenerate = url => url.pathname.endsWith('/generate')
await live.route(isGenerate, route => route.fulfill({ status: 200, headers: { 'Content-Type': 'application/x-ndjson', 'Access-Control-Allow-Origin': 'null' }, body: `${JSON.stringify({ type: 'status', text: 'Uploading the clean PNG to Atlas Cloud' })}\n${JSON.stringify({ type: 'error', text: `Could not reach Atlas Cloud at https://api.atlascloud.ai: connect ETIMEDOUT, sent with Authorization: Bearer ${MOCK_KEY}, apikey-live-7f3a9c and ${keyLike}` })}\n` }))
await live.keyboard.press('i')
await live.locator('#generate-error').waitFor({ timeout: 20000 })
await live.click('#generate-details-button')
const scrubbed = await errorView()
await live.unroute(isGenerate)
assert.equal(scrubbed.text, 'Atlas Cloud didn\'t answer.')
assert.equal(scrubbed.details, 'Could not reach Atlas Cloud at https://api.atlascloud.ai: connect ETIMEDOUT, sent with Authorization: Bearer … apikey-… and …', 'Details without the key or anything shaped like one')
assert.ok(!(await live.content()).includes(MOCK_KEY) && !(await live.content()).includes(keyLike), 'the page holds no key')
console.log(`ok  an error with a key in it: "${scrubbed.text}", Details "${scrubbed.details}"`)

// A low balance, once the studio server knows it: below the total, the button is off and says so, with the
// balance in its tooltip and Top up; a cheaper model or fewer images bring Generate back. A balance
// Atlas Cloud cannot say is not checked.
mock.state.balance = '0.050000'
await live.reload()
await live.waitForSelector('body[data-ready="true"]')
await live.waitForFunction(() => document.getElementById('generate').dataset.state === 'low', null, { timeout: 5000 })
const low = await live.evaluate(() => {
  const button = document.getElementById('generate-button')
  const topUp = document.getElementById('generate-topup')
  return { label: document.getElementById('generate-label').textContent, disabled: button.disabled, title: button.title, topUp: topUp.checkVisibility() && [topUp.textContent, topUp.href, topUp.target] }
})
assert.deepEqual(low, { label: 'Not enough balance', disabled: true, title: 'Your Atlas Cloud balance is $0.05, and 1 image with Nano Banana 2.1 cost about $0.061', topUp: ['Top up', 'https://www.atlascloud.ai/console', '_blank'] })
const sentBefore = submitted().length
await live.keyboard.press('i')
assert.equal(await live.locator('#toast').textContent(), 'Not enough balance: Atlas Cloud has $0.05, and this costs about $0.061.', 'key I says why, and sends nothing')
assert.equal(submitted().length, sentBefore)
if (shotsDir) await sectionShot(live, 'generate-low-light.png')
await live.click('#model-trigger')
await live.click('#model-list [role="option"]:has-text("Seedream 5.5")')
assert.deepEqual([await generateState(live), (await face(live)).slice(2, 4)], ['rest', ['Generate', '· $0.02']], 'a model under the balance can generate')
await live.click('#count-trigger')
await live.click('#count-menu [data-count="3"]')
assert.deepEqual([await generateState(live), await label()], ['low', 'Not enough balance'], '3 of them cost more than the balance')
await live.click('#count-trigger')
await live.click('#count-menu [data-count="1"]')
await live.click('#model-trigger')
await live.click('#model-list [role="option"]:has-text("Nano Banana 2.1")')
mock.state.mode = 'down'
await live.reload()
await live.waitForSelector('body[data-ready="true"]')
await live.locator('#atlas-more').waitFor({ timeout: 5000 })
await live.click('#atlas-more')
assert.deepEqual([await generateState(live), await live.locator('#atlas-menu > :visible').allInnerTexts()], ['rest', ['Key from ATLASCLOUD_API_KEY']], 'with no balance known, nothing is checked')
await live.keyboard.press('Escape')
mock.state.mode = 'ok'
mock.state.balance = '22.830000'
console.log(`ok  a low balance: "${low.label}", off, "${low.title}", Top up to ${low.topUp[1]}; key I sends nothing; a cheaper model brings Generate back; an unknown balance is not checked`)

// Both themes: the split control, ⋯ and the error line take the theme's tokens; then a reload shows
// every image from the round file.
await live.reload()
await live.waitForSelector('body[data-ready="true"]')
await live.locator('#atlas-more').waitFor({ timeout: 5000 })
assert.equal(await live.locator('#results .result-thumb').count(), 5)
const themed = []
for (const theme of ['light', 'dark']) {
  if (await live.evaluate(() => document.documentElement.dataset.theme) !== theme) await live.keyboard.press('l')
  const colours = await live.evaluate(() => {
    const probe = document.createElement('div')
    document.body.append(probe)
    const token = (name) => {
      probe.style.background = `var(${name})`
      return getComputedStyle(probe).backgroundColor
    }
    const style = id => getComputedStyle(document.getElementById(id))
    const seen = { count: style('count-trigger').backgroundColor, button: style('generate-button').backgroundColor, label: style('generate-label').color, more: style('atlas-more').color, trigger: style('model-trigger').backgroundColor }
    // In a blockout Generate is outlined: the step bar's Make the picture is the one filled button.
    const tokens = { count: token('--chrome'), button: token('--chrome'), label: token('--text'), more: token('--text-2'), trigger: token('--chrome') }
    probe.remove()
    return { seen, tokens }
  })
  assert.deepEqual(colours.seen, colours.tokens, `${theme}: Generate's tokens`)
  themed.push(`${theme} ${colours.seen.button}`)
  if (theme === 'dark') await sectionShot(live, 'generate-rest-dark.png')
}
await live.keyboard.press('l')
await live.context().close()
await studio.stop()
assert.ok(studio.output().includes(`Generated .blockout/gen/generated/${FILE(4)} with google/nano-banana-2.1/edit`), studio.output())
assert.ok(!studio.output().includes(MOCK_KEY), 'the studio server prints no key')
assert.ok(!readFileSync(join(imageDir, 'studio.js'), 'utf8').includes(MOCK_KEY), 'studio.js holds no key')
await browser.close()
await mock.close()
assert.deepEqual(errors, [], 'no page errors')
console.log(`ok  Generate's split control and ⋯ from the tokens in ${themed.join(', ')}; the studio server keeps no key; a reload shows all 5 from the round file`)
