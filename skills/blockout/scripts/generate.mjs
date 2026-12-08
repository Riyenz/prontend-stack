import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { IMAGE_TYPES, MEDIA_PATH } from '../../design-loop/scripts/notes-media.mjs'
import { repackGenerated, withRoundLock } from '../../design-loop/scripts/studio.mjs'
import { atlasClient, jobRecord, outputsOf, reportedCost } from './atlas.mjs'
import { checkPicture } from './check.mjs'
import { briefModel, GENERATED_DIR, generatedFor, nextResultNumber, readBuiltRound, readRecords, resultPrefix } from './generated.mjs'
import { estimatePrice, findModel, MODELS, requestBody } from './models.mjs'
import { asPng, pngSize } from './png.mjs'
import { renderSvg } from './render.mjs'

// Sends the clean PNG of one screen of a built blockout round, and its prompt, to an image model on
// Atlas Cloud, waits for the images, and keeps each in <image folder>/generated/ with a .json of how it
// was made. Then packs them into the round file, so the studio shows them. It runs only when the user
// asks: the studio's Generate button, through inbox.mjs, or the agent on the user's word.
// A storyboard shot's prompt names more reference images, after the clean PNG: each person's approved
// look, the chosen picture of the shot it continues from, --follows or else its newest, and the images
// from studio notes its board's referenceImages names; a blockout image sends those its brief's
// References line names. A storyboard shot's pictures
// are checked as they come back (check.mjs). A shot whose start image is a real app screen is never sent.
// The API key and the calls to Atlas Cloud are atlas.mjs's.

const usage = `Usage: node ${basename(process.argv[1])} <image folder> --round <n> --variant <name> [--screen <name>] [--model <id>] [--count 1-4] [--seed <n>] [--follows <file in generated/>] [--json]
  e.g. node generate.mjs .blockout/clock-in-post --round 4 --variant B-counter
Models: ${MODELS.map(model => model.id).join(', ')}`

const { values: options, positionals } = (() => {
  try {
    return parseArgs({ allowPositionals: true, options: { round: { type: 'string' }, variant: { type: 'string' }, screen: { type: 'string' }, model: { type: 'string' }, count: { type: 'string' }, seed: { type: 'string' }, follows: { type: 'string' }, json: { type: 'boolean' } } })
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
const entry = built.prompts[label]
if (entry.realScreen) fail(`${label} starts from a real app screen. A picture model would redraw it and bend it, so it is never sent to one: make the shot motion graphics, with the real screen moved in the edit.`)
const wanted = entry.references ?? []
const what = item => (item.kind === 'cast' ? `${item.name}'s look` : item.kind === 'note' ? `the note image ${item.file}` : `shot ${item.n}'s picture`)
if (1 + wanted.length > (model.references ?? 1)) fail(`${model.name} takes ${model.references ?? 1} reference images, and this shot needs ${1 + wanted.length}: its sketch${wanted.map(item => `, ${what(item)}`).join('')}. Pick a model that takes more.`)
const references = wanted.map(findReference)

// Cancel in the studio, or Ctrl+C: stop waiting, keep the images already saved, and pack them.
const cancel = new AbortController()
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => cancel.abort())
let atlas
try { atlas = atlasClient({ lab: imageDir, kind: 'picture', signal: cancel.signal, onStatus: text => say('status', { text }) }) }
catch (error) { fail(error.message) }
apiKey = atlas.key

const size = built.canvas[label]
const prompt = entry.text
const started = Date.now()
const browser = await launchChromium()
const saved = []
try {
  say('status', { text: 'Drawing the clean PNG' })
  const clean = await cleanPng(browser, built.svgs[label], size)
  say('status', { text: references.length ? `Uploading the clean PNG and ${references.length} reference image${references.length === 1 ? '' : 's'} to Atlas Cloud` : 'Uploading the clean PNG to Atlas Cloud' })
  const imageUrls = [await atlas.upload(clean, `${round}-${label}.png`, 'image/png')]
  for (const reference of references) imageUrls.push(await atlas.upload(readFileSync(join(imageDir, reference.file)), reference.file.split('/').pop(), IMAGE_TYPES[reference.file.split('.').pop()] ?? 'image/png'))
  const first = nextResultNumber(imageDir, round, label)
  const body = requestBody(model, { prompt, imageUrls, size, seed })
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

// A reference image the prompt names after the clean PNG, as a file in the image folder: { kind, id or
// label, file }. A person's is their approved look, which the round names; the shot before's is
// --follows, or else that shot's newest picture of this round.
function findReference(reference) {
  if (reference.kind === 'note') {
    if (!MEDIA_PATH.test(reference.file ?? '') || !existsSync(join(imageDir, reference.file))) fail(`No note image ${reference.file} in this folder. Name one the studio saved, notes-media/<id>.<ext>.`)
    return { kind: 'note', file: reference.file }
  }
  if (reference.kind === 'cast') {
    if (!reference.file || !existsSync(join(imageDir, reference.file))) fail(`${reference.name}'s approved look, ${reference.file}, is not in the video folder. Approve a look again in the Cast at the top of the studio's Make view, or build the round again to make the picture without it.`)
    return { kind: 'cast', id: reference.id, file: reference.file }
  }
  const named = options.follows
  if (named && (!/^[\w.-]+\.png$/.test(named) || !existsSync(join(imageDir, GENERATED_DIR, named)))) fail(`No picture ${named} in ${GENERATED_DIR}/.`)
  const file = named ?? readRecords(imageDir, round).find(result => result.label === reference.label)?.file
  if (!file) fail(`Make shot ${reference.n}'s picture first: this shot continues from it, so it goes with the sketch.`)
  return { kind: 'shot', label: reference.label, file: `${GENERATED_DIR}/${file}` }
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
      const failed = jobRecord({ file: `${name}.png`, round, label, model: model.id, name: model.name, prompt, size, estimate: estimatePrice(model, size, prompt), cost: 0, error: String(error?.message ?? error), created, seconds: Math.round((Date.now() - started) / 100) / 10 })
      writeFileSync(join(dir, `${name}.json`), `${JSON.stringify(failed, null, 2)}\n`, { flag: 'wx' })
    }
    throw error
  }
}

async function drawOne(body, number) {
  const prediction = await atlas.run('generateImage', body, model.name, estimatePrice(model, size, prompt))
  const id = prediction.id
  const [output] = outputsOf(prediction)
  if (!output) throw new Error(`${model.name} finished with no image.`)
  const png = await asPng(browser, await atlas.download(output, 'the image'))
  const file = `${resultPrefix(round, label)}${number}.png`
  const dir = join(imageDir, GENERATED_DIR)
  mkdirSync(dir, { recursive: true })
  // wx: never write over an image that is there.
  writeFileSync(join(dir, file), png, { flag: 'wx' })
  const cost = reportedCost(prediction)
  if (entry.check) say('status', { text: 'Checking the picture' })
  const check = entry.check ? await checkPicture(atlas, png, entry.check.band) : null
  const result = jobRecord({
    file,
    round,
    label,
    model: model.id,
    name: model.name,
    prompt,
    size,
    parameters: model.size(size),
    pixels: pngSize(png),
    ...(references.length ? { references: references.map(({ kind, id, label: shot, file: path }) => ({ kind, ...(id ? { id } : shot ? { label: shot } : {}), file: path })) } : {}),
    ...(seed === undefined ? {} : { seed }),
    ...(cost === undefined ? {} : { cost }),
    ...(check ? { check } : {}),
    prediction: id,
    created: new Date().toISOString(),
    seconds: Math.round((Date.now() - started) / 100) / 10,
  })
  writeFileSync(join(dir, file.replace(/\.png$/, '.json')), `${JSON.stringify(result, null, 2)}\n`, { flag: 'wx' })
  saved.push(file)
  say('status', { text: `Saved ${saved.length} of ${count}` })
  if (options.json) say('result', { result: { ...result, src: `data:image/png;base64,${png.toString('base64')}` } })
  return result
}

