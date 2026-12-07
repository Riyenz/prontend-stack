import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { repackGenerated, withRoundLock } from '../../design-loop/scripts/studio.mjs'
import { atlasClient, NO_KEY, outputsOf, readApiKey, reportedCost } from './atlas.mjs'
import { briefModel, GENERATED_DIR, generatedFor, nextResultNumber, readBuiltRound, resultPrefix } from './generated.mjs'
import { estimatePrice, findModel, MODELS, requestBody } from './models.mjs'
import { shape } from './prompt.mjs'
import { renderSvg } from './render.mjs'

// Sends the clean PNG of one screen of a built blockout round, and its prompt, to an image model on
// Atlas Cloud, waits for the images, and keeps each in <image folder>/generated/ with a .json of how it
// was made. Then packs them into the round file, so the studio shows them. It runs only when the user
// asks: the studio's Generate button, through inbox.mjs, or the agent on the user's word.
// The API key and the calls to Atlas Cloud are atlas.mjs's.

const usage = `Usage: node ${basename(process.argv[1])} <image folder> --round <n> --variant <name> [--screen <name>] [--model <id>] [--count 1-4] [--seed <n>] [--json]
  e.g. node generate.mjs .blockout/clock-in-post --round 4 --variant B-counter
Models: ${MODELS.map(model => model.id).join(', ')}`

const { values: options, positionals } = (() => {
  try {
    return parseArgs({ allowPositionals: true, options: { round: { type: 'string' }, variant: { type: 'string' }, screen: { type: 'string' }, model: { type: 'string' }, count: { type: 'string' }, seed: { type: 'string' }, json: { type: 'boolean' } } })
  }
  catch (error) {
    console.error(`${error.message}\n${usage}`)
    process.exit(1)
  }
})()

// With --json, each step is one line of JSON for inbox.mjs to pass to the studio: { type: 'status',
// text }, { type: 'result', result }, { type: 'error', text }, then { type: 'done', files }.
const say = (type, payload) => {
  if (options.json) console.log(JSON.stringify({ type, ...payload }))
  else if (type === 'status') console.error(payload.text)
}
let apiKey = ''
const scrub = text => (apiKey ? String(text).replaceAll(apiKey, '***') : String(text))
function fail(text) {
  if (options.json) say('error', { text: scrub(text) })
  else console.error(scrub(text))
  process.exit(1)
}

const [folderArg] = positionals
if (!folderArg || !options.round || !options.variant) fail(usage)
const imageDir = resolve(process.cwd(), folderArg)
const round = /^\d+$/.test(options.round) ? `round-${options.round}` : options.round
const label = options.screen ? `${options.variant}--${options.screen}` : options.variant
const count = Number(options.count ?? 1)
if (!Number.isInteger(count) || count < 1 || count > 4) fail(`--count is 1 to 4, not ${options.count}`)
const seed = options.seed === undefined ? undefined : Number(options.seed)
if (seed !== undefined && !Number.isInteger(seed)) fail(`--seed is a whole number, not ${options.seed}`)

const htmlFile = join(imageDir, `${round}.html`)
const built = readBuiltRound(htmlFile)
if (!built) fail(`No built blockout round at ${relative(process.cwd(), htmlFile)}. Build it with round.mjs first.`)
if (!built.svgs[label]) {
  const variantScreens = Object.keys(built.svgs).filter(name => name.split('--')[0] === options.variant)
  fail(variantScreens.length
    ? `${options.variant} has several sizes in ${round}; name one with --screen: ${variantScreens.map(name => name.split('--')[1]).filter(Boolean).join(', ')}`
    : `No ${label} in ${round}. Its images: ${Object.keys(built.svgs).join(', ')}`)
}
const modelId = options.model ?? briefModel(imageDir)
const model = findModel(modelId)
if (!model) fail(`Generate does not know the model ${modelId}. Pick one of: ${MODELS.map(item => item.id).join(', ')}. To add one, read its llms.txt on atlascloud.ai and add it to models.mjs.`)
if (seed !== undefined && !model.seed) fail(`${model.id} takes no seed.`)

apiKey = readApiKey()
if (!apiKey) fail(NO_KEY)

// Cancel in the studio, or Ctrl+C: stop waiting, keep the images already saved, and pack them.
const cancel = new AbortController()
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => cancel.abort())
const atlas = atlasClient({ key: apiKey, signal: cancel.signal, onStatus: text => say('status', { text }) })

const size = built.canvas[label]
const prompt = built.prompts[label].text
const started = Date.now()
const browser = await launchChromium()
const saved = []
try {
  say('status', { text: 'Drawing the clean PNG' })
  const clean = await cleanPng(browser, built.svgs[label], size)
  say('status', { text: 'Uploading the clean PNG to Atlas Cloud' })
  const imageUrl = await atlas.upload(clean, `${round}-${label}.png`, 'image/png')
  const first = nextResultNumber(imageDir, round, label)
  const body = requestBody(model, { prompt, imageUrl, size, seed })
  say('status', { text: `Waiting for ${model.name}` })
  const settled = await Promise.allSettled(Array.from({ length: count }, (_, index) => generateOne(body, first + index)))
  const failures = settled.filter(outcome => outcome.status === 'rejected').map(outcome => outcome.reason)
  if (cancel.signal.aborted) throw new Error(`Cancelled. ${saved.length ? `Kept ${saved.length} image${saved.length === 1 ? '' : 's'} that came back first.` : 'Nothing was saved.'}`)
  if (failures.length) throw failures[0]
}
catch (error) {
  await finish()
  fail(error?.message || error)
}
await finish()
if (!options.json) for (const file of saved) console.log(relative(process.cwd(), join(imageDir, GENERATED_DIR, file)))
say('done', { files: saved })

async function finish() {
  await browser.close().catch(() => {})
  // The round file shows every saved image, also after a cancel or a failure of the others.
  if (saved.length) await withRoundLock(imageDir, round, () => repackGenerated(imageDir, round, generatedFor(imageDir, round, built)))
}

// The image on screen without its labels: the round file's SVG, drawn at its exact size the way
// export.mjs draws its clean PNG.
async function cleanPng(browser, svg, size) {
  const workDir = join(imageDir, '.build', round)
  mkdirSync(workDir, { recursive: true })
  const svgFile = join(workDir, `${label}.generate.svg`)
  const pngFile = join(workDir, `${label}.generate.clean.png`)
  writeFileSync(svgFile, svg)
  await renderSvg(browser, { size, file: svgFile, kind: 'scene' }, { clean: pngFile })
  return readFileSync(pngFile)
}

// One image, kept with its .json. One that fails keeps a .json alone, <prefix>failed-<time>.json, with
// the error, so the storyboard's studio lists it; it takes no number, and costs nothing, as it made
// nothing to bill.
async function generateOne(body, number) {
  try {
    return await drawOne(body, number)
  }
  catch (error) {
    if (!cancel.signal.aborted) {
      const dir = join(imageDir, GENERATED_DIR)
      const created = new Date().toISOString()
      const name = `${resultPrefix(round, label)}failed-${created.replace(/[:.]/g, '-')}-${number}`
      mkdirSync(dir, { recursive: true })
      const failed = { file: `${name}.png`, round, label, model: model.id, name: model.name, prompt, size, estimate: estimatePrice(model, size, prompt), cost: 0, error: String(error?.message ?? error), created, seconds: Math.round((Date.now() - started) / 100) / 10 }
      writeFileSync(join(dir, `${name}.json`), `${JSON.stringify(failed, null, 2)}\n`, { flag: 'wx' })
    }
    throw error
  }
}

async function drawOne(body, number) {
  const prediction = await atlas.run('generateImage', body, model.name)
  const id = prediction.id
  const [output] = outputsOf(prediction)
  if (!output) throw new Error(`${model.name} finished with no image.`)
  const png = await asPng(await atlas.download(output, 'the image'))
  const file = `${resultPrefix(round, label)}${number}.png`
  const dir = join(imageDir, GENERATED_DIR)
  mkdirSync(dir, { recursive: true })
  // wx: never write over an image that is there.
  writeFileSync(join(dir, file), png, { flag: 'wx' })
  const cost = reportedCost(prediction)
  const result = {
    file,
    round,
    label,
    model: model.id,
    name: model.name,
    prompt,
    size,
    parameters: model.size(size),
    pixels: pngSize(png),
    ...(seed === undefined ? {} : { seed }),
    ...(cost === undefined ? {} : { cost }),
    prediction: id,
    created: new Date().toISOString(),
    seconds: Math.round((Date.now() - started) / 100) / 10,
  }
  writeFileSync(join(dir, file.replace(/\.png$/, '.json')), `${JSON.stringify(result, null, 2)}\n`, { flag: 'wx' })
  saved.push(file)
  say('status', { text: `Saved ${saved.length} of ${count}` })
  if (options.json) say('result', { result: { ...result, src: `data:image/png;base64,${png.toString('base64')}` } })
  return result
}

function isPng(bytes) {
  return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
}

// A model asked for a PNG may still send a JPEG or WebP: it is kept as a PNG of the same pixels.
async function asPng(bytes) {
  if (isPng(bytes)) return bytes
  const type = bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : bytes.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : 'image/png'
  const page = await browser.newPage()
  const dataUrl = await page.evaluate(async (source) => {
    const image = new Image()
    image.src = source
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    canvas.getContext('2d').drawImage(image, 0, 0)
    return canvas.toDataURL('image/png')
  }, `data:${type};base64,${bytes.toString('base64')}`)
  await page.close()
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
}

function pngSize(png) {
  return [png.readUInt32BE(16), png.readUInt32BE(20)]
}
