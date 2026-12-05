// The image models Generate can call on Atlas Cloud (atlascloud.ai). Each takes the clean PNG as a
// reference image and follows its layout. Each names its reference image in its own field and takes
// the size in its own parameter, from the screen's size: the prompt never carries the size. Fields,
// options and prices are from each model's https://www.atlascloud.ai/models/<id>/llms.txt, read
// 2026-12-05. To add a model, read its llms.txt and add a row.

export const DEFAULT_MODEL = 'google/nano-banana-pro/edit'

const GEMINI_RATIOS = ['1:1', '3:2', '2:3', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9']
const SEEDREAM_SIZES = ['2048*2048', '2368*1776', '1776*2368', '2816*1584', '1584*2816', '2496*1664', '1664*2496', '3136*1344', '1024*1024', '1536*1536', '1776*1328', '1328*1776', '2048*1152', '1152*2048']
const GPT_IMAGE_SIZES = ['1024x1024', '1024x768', '768x1024', '1024x1536', '1536x1024', '2048x2048', '2048x1152', '1152x2048', '2560x1088', '1088x2560', '2880x2160', '2160x2880', '3840x2160', '2160x3840']

// id is Atlas Cloud's model id; name and price are for the studio's picker. image is the field that
// takes the reference image, as a list of URLs. size gives the size parameters for a screen of
// [width, height]. seed says whether the model takes a seed. extra goes with every request.
export const MODELS = [
  { id: 'google/nano-banana-pro/edit', name: 'Nano Banana Pro', price: '$0.14', image: 'images', size: geminiSize, seed: true, extra: { output_format: 'png' } },
  { id: 'google/nano-banana-2/edit', name: 'Nano Banana 2', price: '$0.08', image: 'images', size: geminiSize, seed: true, extra: { output_format: 'png' } },
  { id: 'openai/gpt-image-2/edit', name: 'GPT Image 2', price: 'by size', image: 'images', size: preset(GPT_IMAGE_SIZES, 'x'), seed: false, extra: { output_format: 'png' } },
  { id: 'bytedance/seedream-v5.0-pro/edit', name: 'Seedream 5.0 Pro', price: '$0.036', image: 'images', size: preset(SEEDREAM_SIZES, '*'), seed: false, extra: { output_format: 'png' } },
  { id: 'qwen-image-3.0/edit', name: 'Qwen Image 3.0', price: '$0.03', image: 'reference_image_urls', size: qwenSize, seed: true, extra: {} },
]

export function findModel(id) {
  return MODELS.find(model => model.id === id) ?? null
}

// What the studio's picker shows of each model.
export function modelChoices() {
  return MODELS.map(({ id, name, price }) => ({ id, name, price }))
}

// The body of one generateImage request: the model, the prompt, the uploaded clean PNG in the
// model's own field, the size parameters for the screen, and the seed when one is given.
export function requestBody(model, { prompt, imageUrl, size, seed }) {
  return { model: model.id, prompt, [model.image]: [imageUrl], ...model.size(size), ...model.extra, ...(seed === undefined ? {} : { seed }) }
}

// How far apart two shapes are, as the distance of their ratios on a log scale: 16:9 is as far from
// 1:1 as 9:16 is.
const shapeDistance = ([w1, h1], [w2, h2]) => Math.abs(Math.log(w1 / h1) - Math.log(w2 / h2))

// Gemini image models take an aspect ratio from a list, and a resolution tier. The tier is the smallest
// whose long side is at least the screen's: 1k is about 1024 pixels on the long side, 2k about 2048.
function geminiSize(size) {
  const ratios = GEMINI_RATIOS.map(name => [name, name.split(':').map(Number)])
  const [aspect] = ratios.reduce((best, next) => (shapeDistance(next[1], size) < shapeDistance(best[1], size) ? next : best))
  const long = Math.max(...size)
  return { aspect_ratio: aspect, resolution: long <= 1024 ? '1k' : long <= 2048 ? '2k' : '4k' }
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

// Qwen Image 3.0 takes any width*height from 512 to 1440 a side: the screen's shape, scaled into that
// range, in steps of 16.
function qwenSize([width, height]) {
  const scale = Math.min(1440 / Math.max(width, height), Math.max(1, 512 / Math.min(width, height)))
  const side = value => Math.min(1440, Math.max(512, Math.round(value * scale / 16) * 16))
  return { size: `${side(width)}*${side(height)}` }
}
