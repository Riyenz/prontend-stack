import { pathToFileURL } from 'node:url'

// The image models Generate can call on Atlas Cloud (atlascloud.ai). Each takes the clean PNG as a
// reference image and follows its layout. Each names its reference image in its own field and takes
// the size in its own parameter, from the screen's size: the prompt never carries the size. Fields
// and options are from each model's https://www.atlascloud.ai/models/<id>/llms.txt, and prices from
// the Pricing section of its readme, the full text llms.txt cuts short, read 2026-12-05. To find
// models the list lacks, and each model's pricing as Atlas Cloud gives it now, run
// `node models.mjs --refresh`; to add one, read its llms.txt and readme and add a row.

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

// id is Atlas Cloud's model id; name, hint and newest are for the studio's picker: hint is one line on
// how the model did in our test, round 4 of greybox-hall, and newest marks the newest model. image is
// the field that takes the reference images, as a list of URLs, and references the most it takes, from
// its llms.txt, read 2026-12-07: a storyboard shot sends its layout, each person's approved look and the
// shot it continues from, so it is offered only the models that take that many. size gives the size parameters for a
// screen of [width, height]. seed says whether the model takes a seed. extra goes with every request.
// pricing is how Atlas Cloud bills one image, read by estimatePrice below.
export const MODELS = [
  {
    id: 'google/nano-banana-2.1/edit',
    name: 'Nano Banana 2.1',
    hint: 'Kept the layout, pose and windows in our test',
    newest: true,
    image: 'reference_images',
    references: 14,
    size: geminiSize(NANO_BANANA_21_RATIOS),
    seed: true,
    extra: {},
    pricing: { per: 'tier', param: 'resolution', tiers: { '1k': 0.05, '2k': 0.075, '4k': 0.14 }, perReference: 0.00168, discount: 0.8, listed: 0.04 },
  },
  {
    id: 'google/nano-banana-pro/edit',
    name: 'Nano Banana Pro',
    hint: 'Costly; moved the camera in our test',
    image: 'images',
    references: 10,
    size: geminiSize(GEMINI_RATIOS),
    seed: true,
    extra: { output_format: 'png' },
    // Its readme has no Pricing section: llms.txt's one price, which the 2k bill matched.
    pricing: { per: 'image', price: 0.14, discount: 1, listed: 0.14 },
  },
  {
    id: 'openai/gpt-image-2.6-flare/edit',
    name: 'GPT Image 2.6',
    hint: 'Restyles freely; changed the windows in our test',
    image: 'images',
    references: 16,
    size: gptImageSize,
    seed: false,
    extra: { output_format: 'png' },
    pricing: {
      per: 'token',
      // OpenAI's prices a million tokens, from the readme.
      perMillion: { text: 5, imageIn: 8, imageOut: 30 },
      // The tokens of an image a megapixel, at medium, the default quality. Out: the readme's GIF
      // measure, 974 tokens for a sheet of eight 512 x 512 frames. In: what the round-4 bill leaves,
      // $0.0398 at 1280 x 1600.
      tokensPerMegapixel: { imageIn: 1115, imageOut: 464 },
      charactersPerToken: 4,
      discount: 0.8,
      listed: 0.0934,
      about: 'Atlas Cloud bills it by the tokens OpenAI counts, and neither says how many tokens an image takes: the estimate counts them by megapixel, fitted to one bill.',
    },
  },
  {
    id: 'bytedance/seedream-v5.5/edit',
    name: 'Seedream 5.5',
    hint: 'Cheapest; changed the ratio in our test',
    image: 'reference_images',
    references: 10,
    size: preset(SEEDREAM_55_SIZES, '*'),
    seed: false,
    extra: { output_format: 'png' },
    pricing: { per: 'megapixels', tiers: [[2.61, 0.02], [4.63, 0.035], [Infinity, 0.079]], perReference: 0.008, discount: 0.8, listed: 0.0344 },
  },
  {
    id: 'black-forest-labs/flux-3/edit',
    name: 'FLUX 3',
    hint: 'Keeps the room; moved the car indoors in our test',
    image: 'reference_images',
    references: 10,
    size: fluxSize,
    seed: false,
    extra: { output_format: 'png' },
    // Its resolution tier sets its price, and only 1k's is given: the size stays at 1k.
    pricing: {
      per: 'tier',
      param: 'resolution',
      tiers: { '1k': 0.0226 },
      perReference: 0,
      surcharge: 0.0049,
      discount: 1,
      listed: 0.0226,
      about: 'Atlas Cloud billed $0.0275 for a 1k image on 2026-12-05, $0.0049 over the one flat price its docs give: the estimate adds the difference.',
    },
  },
  {
    id: 'qwen-image-3.0/edit',
    name: 'Qwen Image 3.0',
    hint: 'Not tested yet',
    image: 'reference_image_urls',
    references: 3,
    size: qwenSize,
    seed: true,
    extra: {},
    // Its readme has no Pricing section: llms.txt's one price.
    pricing: { per: 'image', price: 0.03, discount: 1, listed: 0.03 },
  },
]

export function findModel(id) {
  return MODELS.find(model => model.id === id) ?? null
}

// What the studio's picker shows of each model, with its price for each screen of a round: screens
// is, by label, { size, prompt, references, extra }, references how many images go with it, 1 when it
// is the clean PNG alone, and extra what else one image costs, such as its picture check. about says
// why the model's prices are estimates, when they are.
export function modelChoices(screens = {}) {
  return MODELS.map(model => ({
    id: model.id,
    name: model.name,
    hint: model.hint,
    newest: model.newest ?? false,
    references: model.references,
    about: model.pricing.about ?? '',
    prices: Object.fromEntries(Object.entries(screens).map(([label, { size, prompt, references = 1, extra = 0 }]) => [label, Math.round((estimatePrice(model, size, prompt, references) + extra) * 1e6) / 1e6])),
  }))
}

// The body of one generateImage request: the model, the prompt, the uploaded clean PNG and any other
// reference images in order, in the model's own field, the size parameters for the screen, and the seed
// when one is given.
export function requestBody(model, { prompt, imageUrls, size, seed }) {
  return { model: model.id, prompt, [model.image]: imageUrls, ...model.size(size), ...model.extra, ...(seed === undefined ? {} : { seed }) }
}

// What one image of a screen of [width, height] costs, in US dollars: the model's pricing applied to
// the size parameters requestBody sends, never the screen's own pixels, with the references reference
// images Generate sends, each taken as the screen's size. prompt counts only for a model billed by
// tokens. pricing.per names the rule:
//   image       one price for any size.
//   tier        a price for each value of one size parameter, such as resolution 2k.
//   megapixels  a price by the megapixels of the size sent, as tiers of [up to, price].
//   token       a price a million tokens of the prompt, the reference image and the image made.
// Each adds perReference for each reference image and surcharge for what the bills show and the docs
// do not. discount is the part of the readme's price Atlas Cloud charges: its catalog's
// price.discount over 100. listed is the one price llms.txt and the catalog give, which --refresh
// checks. about says why the estimate may miss the bill.
export function estimatePrice(model, size, prompt = '', references = 1) {
  const { pricing } = model
  const parameters = model.size(size)
  const price = BILLING[pricing.per](pricing, parameters, size, prompt, references) + (pricing.perReference ?? 0) * references + (pricing.surcharge ?? 0)
  return Math.round(price * pricing.discount * 1e6) / 1e6
}

const BILLING = {
  image: pricing => pricing.price,
  tier(pricing, parameters) {
    const price = pricing.tiers[parameters[pricing.param]]
    if (price === undefined) throw new Error(`no price for ${pricing.param} ${parameters[pricing.param]}: add it to the model's pricing`)
    return price
  },
  megapixels: (pricing, parameters) => pricing.tiers.find(([most]) => megapixels(parameters.size) <= most)[1],
  token(pricing, parameters, [width, height], prompt, references) {
    const tokens = {
      text: prompt.length / pricing.charactersPerToken,
      imageIn: pricing.tokensPerMegapixel.imageIn * width * height / 1e6 * references,
      imageOut: pricing.tokensPerMegapixel.imageOut * megapixels(parameters.size),
    }
    return Object.entries(tokens).reduce((sum, [kind, count]) => sum + count * pricing.perMillion[kind] / 1e6, 0)
  },
}

// "1344*1792" or "1280x1600" in megapixels.
function megapixels(size) {
  const [width, height] = size.split(/[*x]/).map(Number)
  return width * height / 1e6
}

// A model's pricing in a few words, as --refresh and the model list print it.
export function pricingText({ pricing }) {
  const money = value => `$${value}`
  const rule = {
    image: () => `${money(pricing.price)} an image`,
    tier: () => `${Object.entries(pricing.tiers).map(([tier, price]) => `${money(price)} at ${tier}`).join(', ')} by ${pricing.param}`,
    megapixels: () => pricing.tiers.map(([most, price]) => `${money(price)} ${most === Infinity ? 'above' : `to ${most} MP`}`).join(', '),
    token: () => `by tokens: ${Object.entries(pricing.perMillion).map(([kind, price]) => `${money(price)} a million ${kind}`).join(', ')}`,
  }[pricing.per]()
  const extras = [pricing.perReference ? `+ ${money(pricing.perReference)} a reference image` : '', pricing.surcharge ? `+ ${money(pricing.surcharge)} seen on bills` : '', pricing.discount === 1 ? '' : `at ${pricing.discount * 100}%`]
  return [rule, ...extras].filter(Boolean).join(' ')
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

// --refresh: each model's pricing as Atlas Cloud gives it now, flagged where it moved from MODELS', and
// the image edit models Atlas Cloud lists that MODELS lacks, each with its price, pricing and the field
// that takes the reference image, for an agent to read and add. It reads only public pages and needs
// no API key. It runs only by hand, never on a build.

export const CATALOG_URL = 'https://www.atlascloud.ai/models/media.md'
export const referenceUrl = id => `https://www.atlascloud.ai/models/${id}/llms.txt`

// An edit model: an image model that takes an image and changes it, not a blend, a cut-out, an upscale,
// a layer split or a sequence.
const EDIT_TASK = /\/(?:image-)?edit(?:-developer|-ultra)?$|\/image-to-image$/

// The catalog page is a Next.js page: its model list sits in the self.__next_f.push([1, "..."])
// strings, as JSON objects { uuid, model, type, displayName, categories, readme, price }. A string
// may end mid-object, so the strings are joined before the objects are read. price is { discount,
// actual: { base_price, unit } }: discount is the percent of the readme's prices Atlas Cloud charges,
// and base_price one image at the defaults, after it.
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
    listed: Number(entry.price?.actual?.base_price) || null,
    discount: (Number(entry.price?.discount) || 100) / 100,
    readme: typeof entry.readme === 'string' ? entry.readme : '',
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

// From a model's readme, the full text its llms.txt cuts short: the rule that sets its price. The
// Pricing section's first paragraph as summary, and its unit prices as units, each { sku, what,
// price }. A readme with no Pricing section gives its lines with a price in them as notes instead.
export function parseReadmePricing(text) {
  const section = /^##[^\n#]*\bPricing\b[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text)?.[1] ?? ''
  const plain = line => line.replace(/^[-*]\s+/, '').replace(/\*\*|`/g, '').trim()
  const summary = plain(section.split(/\n\s*\n/).map(part => part.trim()).find(part => part && !/^[#|`]/.test(part)) ?? '')
  const units = [...section.matchAll(/^\|\s*`([\w.-]+)`\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*$/gm)].map(([, sku, what, price]) => ({ sku, what: plain(what), price: plain(price) }))
  const notes = section ? [] : text.split('\n').filter(line => /\$\d|\bpric(?:e|ing)\b/i.test(line) && !/^\s*[#|]/.test(line)).map(plain).slice(0, 4)
  return { summary, units, notes }
}

// fetchText(url) returns the page's text. Returns { listed, pricing, missing }: how many edit models
// the catalog lists; for each model in MODELS, its pricing as Atlas Cloud gives it now, with changed
// naming what moved from its pricing in MODELS; and the edit models neither in MODELS nor LEFT_OUT,
// each with its price, pricing and reference field.
export async function refresh(fetchText, { concurrency = 6 } = {}) {
  const listed = parseCatalog(await fetchText(CATALOG_URL)).filter(isEditModel)
  const missing = listed.filter(entry => !findModel(entry.id) && !LEFT_OUT[entry.id]).sort((a, b) => a.id.localeCompare(b.id))
  const queue = [...listed.filter(entry => findModel(entry.id)), ...missing]
  const details = new Map()
  const readmeOf = async entry => (entry.readme ? parseReadmePricing(await fetchText(entry.readme)) : null)
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    for (let entry = queue.shift(); entry; entry = queue.shift()) {
      const [reference, readme] = await Promise.allSettled([fetchText(referenceUrl(entry.id)).then(parseReference), readmeOf(entry)])
      details.set(entry.id, {
        ...(reference.status === 'fulfilled' ? reference.value : { price: '', image: null, error: `llms.txt failed: ${reference.reason.message}` }),
        readme: readme.status === 'fulfilled' ? readme.value : null,
        ...(readme.status === 'rejected' ? { readmeError: `readme failed: ${readme.reason.message}` } : {}),
      })
    }
  }))
  const pricingOf = entry => ({ listed: details.get(entry.id).price || entry.price, discount: entry.discount, readme: details.get(entry.id).readme, ...pick(details.get(entry.id), ['error', 'readmeError']) })
  return {
    listed: listed.length,
    pricing: MODELS.map((model) => {
      const entry = listed.find(item => item.id === model.id)
      if (!entry) return { id: model.id, name: model.name, error: 'not in the catalog', changed: [] }
      const changed = [
        entry.listed !== null && entry.listed !== model.pricing.listed ? `lists $${entry.listed} an image, models.mjs $${model.pricing.listed}` : '',
        entry.discount !== model.pricing.discount ? `charges ${entry.discount * 100}% of the readme's prices, models.mjs ${model.pricing.discount * 100}%` : '',
      ].filter(Boolean)
      return { id: model.id, name: model.name, ...pricingOf(entry), changed }
    }),
    missing: missing.map(entry => ({ id: entry.id, name: entry.name, price: details.get(entry.id).price || entry.price, image: details.get(entry.id).image, ...pricingOf(entry) })),
  }
}

function pick(object, keys) {
  return Object.fromEntries(keys.filter(key => object[key] !== undefined).map(key => [key, object[key]]))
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

// The pricing --refresh found, as lines under a model.
function pricingLines({ listed, discount, readme, error, readmeError }) {
  const lines = [`Atlas Cloud: ${listed || 'no price found'}${discount === 1 ? '' : `, at ${discount * 100}% of the readme's prices`}`]
  if (readme?.summary) lines.push(`readme: ${readme.summary}`)
  for (const unit of readme?.units ?? []) lines.push(`  ${unit.sku}  ${unit.what}  ${unit.price}`)
  for (const note of readme?.notes ?? []) lines.push(`readme: ${note}`)
  if (readme && !readme.summary && !readme.units.length && !readme.notes.length) lines.push('readme: says nothing of price')
  return [...lines, ...[error, readmeError].filter(Boolean)]
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] !== '--refresh') {
    console.log(`Generate's models, default first, with how Atlas Cloud bills each:\n${MODELS.map(model => `  ${model.id}  ${model.name}${model.id === DEFAULT_MODEL ? '  (default)' : ''}\n    ${pricingText(model)}${model.pricing.about ? `, about: ${model.pricing.about}` : ''}`).join('\n')}\n\nnode ${process.argv[1].split('/').pop()} --refresh reads each model's pricing from Atlas Cloud again, and lists its image edit models that are not here yet.`)
    process.exit(0)
  }
  try {
    const { listed, pricing, missing } = await refresh(fetchPublic)
    if (!listed) throw new Error(`found no image edit models in ${CATALOG_URL}: the page may have changed shape`)
    console.log('Pricing of Generate\'s models, from each one\'s llms.txt, readme and catalog entry:')
    for (const entry of pricing) {
      console.log(`  ${entry.id}  ${entry.name}${entry.changed.length ? `  CHANGED: ${entry.changed.join('; ')}` : ''}\n    models.mjs: ${pricingText(findModel(entry.id))}`)
      for (const line of entry.error === 'not in the catalog' ? [entry.error] : pricingLines(entry)) console.log(`    ${line}`)
    }
    const moved = pricing.filter(entry => entry.changed.length)
    console.log(moved.length ? `\n${moved.length} changed: read each one's readme and llms.txt and update its pricing in MODELS, then check the estimates against a bill.\n` : '\nEach model\'s price and discount match models.mjs.\n')
    console.log(`Atlas Cloud lists ${listed} image edit models; Generate has ${MODELS.length} and leaves out ${Object.keys(LEFT_OUT).length} on purpose (LEFT_OUT in models.mjs). ${missing.length ? `Not in the list yet, ${missing.length}:` : 'Every other one is in the list.'}`)
    for (const entry of missing) {
      console.log(`  ${entry.id}  ${entry.name}  ${entry.price || 'price not found'}  ${entry.error ?? referenceText(entry.image)}`)
      for (const line of pricingLines(entry).slice(1)) console.log(`    ${line}`)
    }
    if (missing.length) console.log(`\nTo add one, read ${referenceUrl('<id>')} for its size, ratio and seed fields and its readme for its pricing, and add a row to MODELS in models.mjs.`)
  }
  catch (error) {
    console.error(`Could not read Atlas Cloud's catalog: ${error.message}`)
    process.exit(1)
  }
}
