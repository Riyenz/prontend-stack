import { pathToFileURL } from 'node:url'

// The image models Generate can call on Atlas Cloud (atlascloud.ai). Each takes the clean PNG as a
// reference image and follows its layout. Each names its reference image in its own field and takes
// the size in its own parameter, from the screen's size: the prompt never carries the size. Fields,
// options and prices are from each model's https://www.atlascloud.ai/models/<id>/llms.txt, read
// 2026-12-05. To find models the list lacks, run `node models.mjs --refresh`; to add one, read its
// llms.txt and add a row.

export const DEFAULT_MODEL = 'google/nano-banana-2.1/edit'

// Edit models left out on purpose, with why; --refresh does not offer them again.
export const LEFT_OUT = {
  'google/nano-banana-2/edit': 'Nano Banana 2.1 replaces it at half the price',
  'openai/gpt-image-2/edit': 'GPT Image 2.6 replaces it; it is billed by tokens, so not reliably cheaper',
  'bytedance/seedream-v5.0-pro/edit': 'Seedream 5.5 replaces it at a lower price',
  'openai/gpt-image-2.6-sunburst/edit': 'the same schema and price as Flare, whose own example is an edit that keeps the subject; Sunburst\'s composes a new scene',
  'midjourney/v8.2/image-to-image': 'it takes the image as inspiration, not a layout to keep, sends one image as a string, and caps the prompt at 1024 characters, under any blockout prompt',
}

const GEMINI_RATIOS = ['1:1', '3:2', '2:3', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9']
const NANO_BANANA_21_RATIOS = [...GEMINI_RATIOS, '4:1', '1:4', '8:1', '1:8']
const FLUX_3_RATIOS = ['21:9', '2:1', '16:9', '3:2', '7:5', '4:3', '5:4', '1:1', '4:5', '3:4', '5:7', '2:3', '9:16', '1:2']
const SEEDREAM_55_SIZES = ['2880*2880', '3264*2448', '2448*3264', '3840*2160', '2160*3840', '3504*2336', '2336*3504', '4368*1872', '2048*2048', '2368*1776', '1776*2368', '2816*1584', '1584*2816', '2496*1664', '1664*2496', '3136*1344', '1536*1536', '1792*1344', '1344*1792', '2048*1152', '1152*2048', '1872*1248', '1248*1872', '2352*1008', '1024*1024', '1152*864', '864*1152', '1424*800', '800*1424', '1248*832', '832*1248', '1568*672']

// id is Atlas Cloud's model id; name and price are for the studio's picker, newest marks the newest
// model there. image is the field that takes the reference image, as a list of URLs. size gives the
// size parameters for a screen of [width, height]. seed says whether the model takes a seed. extra
// goes with every request.
export const MODELS = [
  { id: 'google/nano-banana-2.1/edit', name: 'Nano Banana 2.1', price: '$0.04', newest: true, image: 'reference_images', size: geminiSize(NANO_BANANA_21_RATIOS), seed: true, extra: {} },
  { id: 'google/nano-banana-pro/edit', name: 'Nano Banana Pro', price: '$0.14', image: 'images', size: geminiSize(GEMINI_RATIOS), seed: true, extra: { output_format: 'png' } },
  { id: 'openai/gpt-image-2.6-flare/edit', name: 'GPT Image 2.6', price: '$0.0934', image: 'images', size: gptImageSize, seed: false, extra: { output_format: 'png' } },
  { id: 'bytedance/seedream-v5.5/edit', name: 'Seedream 5.5', price: '$0.0344', image: 'reference_images', size: preset(SEEDREAM_55_SIZES, '*'), seed: false, extra: { output_format: 'png' } },
  // FLUX 3's resolution tier sets its price: it stays at 1k, the tier $0.0226 is for.
  { id: 'black-forest-labs/flux-3/edit', name: 'FLUX 3', price: '$0.0226', image: 'reference_images', size: fluxSize, seed: false, extra: { output_format: 'png' } },
  { id: 'qwen-image-3.0/edit', name: 'Qwen Image 3.0', price: '$0.03', image: 'reference_image_urls', size: qwenSize, seed: true, extra: {} },
]

export function findModel(id) {
  return MODELS.find(model => model.id === id) ?? null
}

// What the studio's picker shows of each model.
export function modelChoices() {
  return MODELS.map(({ id, name, price, newest = false }) => ({ id, name, price, newest }))
}

// The body of one generateImage request: the model, the prompt, the uploaded clean PNG in the
// model's own field, the size parameters for the screen, and the seed when one is given.
export function requestBody(model, { prompt, imageUrl, size, seed }) {
  return { model: model.id, prompt, [model.image]: [imageUrl], ...model.size(size), ...model.extra, ...(seed === undefined ? {} : { seed }) }
}

// How far apart two shapes are, as the distance of their ratios on a log scale: 16:9 is as far from
// 1:1 as 9:16 is.
const shapeDistance = ([w1, h1], [w2, h2]) => Math.abs(Math.log(w1 / h1) - Math.log(w2 / h2))

// The ratio of names like "4:5" nearest the screen's shape.
function nearestRatio(names, size) {
  const ratios = names.map(name => [name, name.split(':').map(Number)])
  return ratios.reduce((best, next) => (shapeDistance(next[1], size) < shapeDistance(best[1], size) ? next : best))[0]
}

// Gemini image models take an aspect ratio from a list, and a resolution tier. The tier is the smallest
// whose long side is at least the screen's: 1k is about 1024 pixels on the long side, 2k about 2048.
function geminiSize(ratios) {
  return function gemini(size) {
    const long = Math.max(...size)
    return { aspect_ratio: nearestRatio(ratios, size), resolution: long <= 1024 ? '1k' : long <= 2048 ? '2k' : '4k' }
  }
}

function fluxSize(size) {
  return { aspect_ratio: nearestRatio(FLUX_3_RATIOS, size), resolution: '1k' }
}

// Models that take one of a list of sizes: the nearest shape, and of that shape the smallest size at
// least as long as the screen, else the largest.
function preset(sizes, separator) {
  return function presetSize(size) {
    const options = sizes.map(name => [name, name.split(separator).map(Number)])
    const nearest = Math.min(...options.map(([, pair]) => shapeDistance(pair, size)))
    const shaped = options.filter(([, pair]) => shapeDistance(pair, size) - nearest < 1e-9).sort((a, b) => Math.max(...a[1]) - Math.max(...b[1]))
    const [name] = shaped.find(([, pair]) => Math.max(...pair) >= Math.max(...size)) ?? shaped[shaped.length - 1]
    return { size: name }
  }
}

// GPT Image 2.6 takes any WIDTHxHEIGHT in steps of 16, from 1:3 to 3:1. Above 2560 x 1440 is
// experimental, so the screen's shape is scaled into that, or up to OpenAI's floor of 655,360 pixels.
function gptImageSize([width, height]) {
  const [across, down] = width >= height ? [width, Math.max(height, width / 3)] : [Math.max(width, height / 3), height]
  const shrink = Math.min(1, 2560 / Math.max(across, down), 1440 / Math.min(across, down))
  const scale = Math.max(shrink, Math.sqrt(655360 / (across * down)))
  const side = value => Math.round(value * scale / 16) * 16
  return { size: `${side(across)}x${side(down)}` }
}

// Qwen Image 3.0 takes any width*height from 512 to 1440 a side: the screen's shape, scaled into that
// range, in steps of 16.
function qwenSize([width, height]) {
  const scale = Math.min(1440 / Math.max(width, height), Math.max(1, 512 / Math.min(width, height)))
  const side = value => Math.min(1440, Math.max(512, Math.round(value * scale / 16) * 16))
  return { size: `${side(width)}*${side(height)}` }
}

// --refresh: the image edit models Atlas Cloud lists that MODELS lacks, each with its price and the
// field that takes the reference image, for an agent to read and add. It reads only public pages and
// needs no API key. It runs only by hand, never on a build.

export const CATALOG_URL = 'https://www.atlascloud.ai/models/media.md'
export const referenceUrl = id => `https://www.atlascloud.ai/models/${id}/llms.txt`

// An edit model: an image model that takes an image and changes it, not a blend, a cut-out, an upscale,
// a layer split or a sequence.
const EDIT_TASK = /\/(?:image-)?edit(?:-developer|-ultra)?$|\/image-to-image$/

// The catalog page is a Next.js page: its model list sits in the self.__next_f.push([1, "..."])
// strings, as JSON objects { uuid, model, type, displayName, categories, price }. A string may end
// mid-object, so the strings are joined before the objects are read.
export function parseCatalog(html) {
  const flight = [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map(match => JSON.parse(match[1])).join('')
  const models = new Map()
  for (const match of flight.matchAll(/\{"uuid":"ms-/g)) {
    const entry = readObject(flight, match.index)
    if (entry?.model && !models.has(entry.model)) models.set(entry.model, entry)
  }
  return [...models.values()].map(entry => ({
    id: entry.model,
    name: entry.displayName ?? entry.model,
    type: entry.type ?? '',
    categories: entry.categories ?? [],
    price: catalogPrice(entry.price?.actual),
  }))
}

// The JSON object that starts at start, or null.
function readObject(text, start) {
  let depth = 0
  let quoted = false
  for (let index = start; index < text.length; index++) {
    const char = text[index]
    if (quoted) {
      if (char === '\\') index++
      else if (char === '"') quoted = false
    }
    else if (char === '"') quoted = true
    else if (char === '{') depth++
    else if (char === '}' && --depth === 0) {
      try { return JSON.parse(text.slice(start, index + 1)) }
      catch { return null }
    }
  }
  return null
}

function catalogPrice(actual) {
  if (!actual?.base_price || Number.isNaN(Number(actual.base_price))) return ''
  return `$${actual.base_price}${actual.unit ? ` per ${actual.unit}` : ''}`
}

export function isEditModel(entry) {
  return entry.type === 'Image' && entry.categories.includes('IMAGE-TO-IMAGE') && EDIT_TASK.test(entry.id)
}

// From a model's llms.txt: the price line under "Pricing on Atlas Cloud", and the input that takes the
// reference image, { field, list }: list true for an array of URLs, false for one URL.
export function parseReference(text) {
  const pricing = /^## Pricing on Atlas Cloud\s*\n+- (.+)$/m.exec(text)?.[1]?.trim() ?? ''
  const schema = /^### Input Schema$([\s\S]*?)(?:^\*\*Required Parameters Example\*\*|^### Output Schema)/m.exec(text)?.[1] ?? ''
  const inputs = [...schema.matchAll(/^- \*\*`([\w.]+)`\*\* \(`([^`]+)`, _(required|optional)_\)/gm)].map(([, field, type, need]) => ({ field, type, required: need === 'required' }))
  const images = inputs.filter(input => /image/i.test(input.field) && !/^enable_|search|mask|markup|size|resolution|format|count/i.test(input.field) && /^(array\[string\]|string)$/.test(input.type))
  const reference = images.find(input => input.required) ?? images[0]
  return { price: pricing, image: reference ? { field: reference.field, list: reference.type.startsWith('array') } : null }
}

// fetchText(url) returns the page's text. Returns { listed, missing }: how many edit models the
// catalog lists, and those neither in MODELS nor LEFT_OUT, each with its price and reference field.
export async function refresh(fetchText, { concurrency = 6 } = {}) {
  const listed = parseCatalog(await fetchText(CATALOG_URL)).filter(isEditModel)
  const missing = listed.filter(entry => !findModel(entry.id) && !LEFT_OUT[entry.id]).sort((a, b) => a.id.localeCompare(b.id))
  const queue = [...missing]
  const details = new Map()
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    for (let entry = queue.shift(); entry; entry = queue.shift()) {
      try { details.set(entry.id, parseReference(await fetchText(referenceUrl(entry.id)))) }
      catch (error) { details.set(entry.id, { price: '', image: null, error: error.message }) }
    }
  }))
  return {
    listed: listed.length,
    missing: missing.map(entry => {
      const detail = details.get(entry.id)
      return { id: entry.id, name: entry.name, price: detail.price || entry.price, image: detail.image, ...(detail.error ? { error: detail.error } : {}) }
    }),
  }
}

async function fetchPublic(url) {
  const response = await fetch(url, { headers: { 'User-Agent': 'prontend-blockout-models' }, signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response.text()
}

function referenceText(image) {
  if (!image) return 'reference field not found'
  return `${image.field} (${image.list ? 'a list of URLs' : 'one URL'})`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] !== '--refresh') {
    console.log(`Generate's models, default first:\n${MODELS.map(model => `  ${model.id}  ${model.name}  ${model.price}${model.id === DEFAULT_MODEL ? '  (default)' : ''}`).join('\n')}\n\nnode ${process.argv[1].split('/').pop()} --refresh lists Atlas Cloud's image edit models that are not here yet.`)
    process.exit(0)
  }
  try {
    const { listed, missing } = await refresh(fetchPublic)
    if (!listed) throw new Error(`found no image edit models in ${CATALOG_URL}: the page may have changed shape`)
    console.log(`Atlas Cloud lists ${listed} image edit models; Generate has ${MODELS.length} and leaves out ${Object.keys(LEFT_OUT).length} on purpose (LEFT_OUT in models.mjs). ${missing.length ? `Not in the list yet, ${missing.length}:` : 'Every other one is in the list.'}`)
    for (const entry of missing) console.log(`  ${entry.id}  ${entry.name}  ${entry.price || 'price not found'}  ${entry.error ? `llms.txt failed: ${entry.error}` : referenceText(entry.image)}`)
    if (missing.length) console.log(`\nTo add one, read ${referenceUrl('<id>')} for its size, ratio and seed fields, and add a row to MODELS in models.mjs.`)
  }
  catch (error) {
    console.error(`Could not read Atlas Cloud's catalog: ${error.message}`)
    process.exit(1)
  }
}
