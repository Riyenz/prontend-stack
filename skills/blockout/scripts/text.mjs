import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net'
import { homedir } from 'node:os'
import { extname, isAbsolute, join, resolve } from 'node:path'
import { place } from './prompt.mjs'
import { blockNetwork } from './render.mjs'

// A text layer: the headline, captions, call to action and logo of one screen, set over an image the
// model generated, never drawn by the model. The agent writes it as <round>/<label>.text.json;
// composeText draws it in Chromium at the image's exact size, so the words and fonts are exact, and
// checks that each text fits its region, reads against the pixels under it and sits on a calm area.

export const TEXT_SUFFIX = '.text.json'
export const textFile = (roundDir, label) => join(roundDir, `${label}${TEXT_SUFFIX}`)
export const composedName = label => `${label}.text.png`
export const composedFile = (imageDir, round, label) => join(imageDir, `${round}-shots`, composedName(label))
// What compose.mjs found when it set the layer, beside the composed image, for the studio's Text and logo.
export const checkFile = (imageDir, round, label) => join(imageDir, `${round}-shots`, `${label}.text.check.json`)

// The fields of a layer and of its shade: a type, or the values it may take.
const LAYER_FIELDS = {
  id: 'string',
  region: 'string',
  text: 'string',
  logo: 'string',
  font: 'string',
  fontFile: 'string',
  weight: 'number',
  size: 'number',
  color: 'string',
  align: ['left', 'center', 'right'],
  valign: ['top', 'middle', 'bottom'],
  lineHeight: 'number',
  letterSpacing: 'number',
  lines: 'number',
  width: 'number',
  height: 'number',
  shade: 'object',
}
const SHADE_FIELDS = { kind: ['gradient', 'darken', 'box'], color: 'string', opacity: 'number', from: ['top', 'bottom', 'left', 'right'] }
const DEFAULTS = { weight: 400, align: 'left', valign: 'top', lineHeight: 1.15, letterSpacing: 0 }
// WCAG's minimum contrast: 4.5:1, or 3:1 for text larger than this, in pixels at the output size.
const LARGE_TEXT = 24
// A layer whose area has more of its pixels on an edge than this is busy. Measured on a generated
// photo of a family dinner: a plain wall 0%, a ceiling with a bare bulb 0.3%, a folded tablecloth
// 1.4%, a row of faces 18%, a Christmas tree in lights 20%.
const BUSY = 0.06

function fieldProblems(where, value, fields) {
  const problems = []
  for (const [name, given] of Object.entries(value)) {
    const want = fields[name]
    if (!want) problems.push(`${where}: "${name}" is not a field; the fields are ${Object.keys(fields).join(', ')}`)
    else if (Array.isArray(want) ? !want.includes(given) : want === 'list' ? !Array.isArray(given) : typeof given !== want || (want === 'object' && (given === null || Array.isArray(given)))) {
      problems.push(`${where}: ${name} is ${JSON.stringify(given)}; it takes ${Array.isArray(want) ? want.join(', ') : `a ${want}`}`)
    }
  }
  return problems
}

// Reads a text file as the agent wrote it: { spec: { result, layers }, problems }. Each layer gets its
// defaults; a field the format does not have, or of the wrong type, is a problem, so a typo such as
// "colour" stops the compose instead of drawing a default.
export function readTextLayer(file) {
  let raw
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'))
  }
  catch (error) {
    return { spec: null, problems: [`${file} is not JSON: ${error.message}`] }
  }
  const problems = fieldProblems('the text file', raw, { result: 'string', layers: 'list' })
  if (!Array.isArray(raw.layers) || !raw.layers.length) {
    problems.push('the text file has no layers: give one for each headline, caption, call to action and logo')
    return { spec: null, problems }
  }
  const layers = raw.layers.map((given, index) => {
    const id = typeof given?.id === 'string' && given.id ? given.id : `layer ${index + 1}`
    if (!given || typeof given !== 'object') {
      problems.push(`${id}: a layer is an object`)
      return null
    }
    problems.push(...fieldProblems(id, given, LAYER_FIELDS))
    if (given.id === undefined) problems.push(`${id}: give it an id, such as headline or logo`)
    if (!given.region) problems.push(`${id}: give the region it sits in, such as "#headline"`)
    if (given.text === undefined && given.logo === undefined) problems.push(`${id}: give its text, a logo file, or both for a logo with its name`)
    if (given.text !== undefined) {
      for (const name of ['font', 'size', 'color']) {
        if (given[name] === undefined) problems.push(`${id}: text needs ${name}`)
      }
    }
    if (given.shade) problems.push(...fieldProblems(`${id} shade`, given.shade, SHADE_FIELDS))
    if (given.shade && !given.shade.color) problems.push(`${id} shade: give its color, a brand colour such as the darkest`)
    if (given.lines !== undefined && !(Number.isInteger(given.lines) && given.lines > 0)) problems.push(`${id}: lines is a whole number of lines, 1 or more`)
    return { ...DEFAULTS, ...given, id, region: String(given.region ?? '').replace(/^#/, ''), shade: given.shade ? { opacity: 0.6, kind: 'gradient', ...given.shade } : null }
  })
  const ids = layers.filter(Boolean).map(layer => layer.id)
  for (const id of new Set(ids.filter((id, index) => ids.indexOf(id) !== index))) problems.push(`${id}: two layers have this id; each needs its own`)
  return { spec: { result: raw.result ?? null, layers: layers.filter(Boolean) }, problems }
}

// A path in a text file is from the repo root, the folder that holds .blockout, or absolute.
const fromRepo = (repoDir, path) => (isAbsolute(path) ? path : resolve(repoDir, path))

const MIME = { '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }
const dataUrl = (bytes, file) => `data:${MIME[extname(file).toLowerCase()] ?? 'application/octet-stream'};base64,${bytes.toString('base64')}`

const GENERIC_FONTS = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded'])
const FONT_CACHE = process.env.BLOCKOUT_FONT_CACHE || join(homedir(), '.cache/blockout/fonts')
const FONTS_API = (process.env.BLOCKOUT_FONTS_BASE || 'https://fonts.googleapis.com').replace(/\/+$/, '')
// Google Fonts answers a recent Chrome with woff2 files.
const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

// A fetch that tries twice. Node gives each address of a host 250 ms to connect, too little where IPv6
// is unreachable and IPv4 is slow, so it gets 2 s.
async function fetchTwice(url, init) {
  setDefaultAutoSelectFamilyAttemptTimeout(2000)
  try {
    return await fetch(url, init)
  }
  catch {
    return await fetch(url, init)
  }
}

// One family at one weight from Google Fonts, its files inlined, kept in the font cache so a compose
// fetches it once. The page that draws the layer then loads nothing over the network.
async function googleFont(family, weight) {
  const cached = join(FONT_CACHE, `${family.replace(/[^\w-]+/g, '-')}-${weight}.css`)
  if (existsSync(cached)) return { css: readFileSync(cached, 'utf8') }
  const url = `${FONTS_API}/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}:wght@${weight}&display=block`
  try {
    const response = await fetchTwice(url, { headers: { 'User-Agent': CHROME } })
    if (!response.ok) return { problem: `font: Google Fonts has no ${family} at weight ${weight} (it answered ${response.status}). Give the font's file in fontFile` }
    let css = await response.text()
    for (const source of new Set([...css.matchAll(/url\(([^)]+)\)/g)].map(match => match[1].replace(/["']/g, '')))) {
      const file = await fetchTwice(source)
      if (!file.ok) throw new Error(`${source} answered ${file.status}`)
      css = css.replaceAll(source, dataUrl(Buffer.from(await file.arrayBuffer()), new URL(source).pathname))
    }
    mkdirSync(FONT_CACHE, { recursive: true })
    writeFileSync(cached, css)
    return { css }
  }
  catch (error) {
    return { problem: `font: could not fetch ${family} ${weight} from Google Fonts (${error.message}). Give the font's file in fontFile, or compose again online` }
  }
}

// The @font-face rules for every font the layers use: a local file when fontFile names one, else the
// family from Google Fonts. A generic family such as sans-serif needs none.
async function fontFaces(layers, repoDir) {
  const css = []
  const problems = []
  const seen = new Set()
  for (const layer of layers.filter(layer => layer.text !== undefined)) {
    const key = `${layer.font}|${layer.weight}|${layer.fontFile ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    if (layer.fontFile) {
      const file = fromRepo(repoDir, layer.fontFile)
      if (!existsSync(file)) problems.push(`font: no file at ${layer.fontFile}, the fontFile of ${layer.id}`)
      else css.push(`@font-face { font-family: ${JSON.stringify(layer.font)}; font-weight: ${layer.weight}; src: url(${dataUrl(readFileSync(file), file)}); font-display: block; }`)
    }
    else if (!GENERIC_FONTS.has(layer.font.toLowerCase())) {
      const found = await googleFont(layer.font, layer.weight)
      if (found.problem) problems.push(found.problem)
      else css.push(found.css)
    }
  }
  return { css: css.join('\n'), problems }
}

const escape = text => String(text).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])

// The page that draws a text layer: the generated image filling the output size, a shade behind each
// layer that has one, and each layer in its region's box.
function composePage({ size: [width, height], image, layers, boxes, faces, logos }) {
  const justify = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }
  const items = { left: 'flex-start', center: 'center', right: 'flex-end' }
  const parts = layers.map((layer, index) => {
    const box = boxes[index]
    const font = layer.text === undefined ? '' : `font-family: ${escape(JSON.stringify(layer.font))}; font-weight: ${layer.weight}; font-size: ${layer.size}px; line-height: ${layer.lineHeight}; letter-spacing: ${layer.letterSpacing}em; color: ${escape(layer.color)};`
    const markSize = [layer.width ? `width: ${layer.width}px;` : '', `height: ${layer.height ?? (layer.text === undefined ? box.h : Math.round(layer.size * 1.1))}px;`].join(' ')
    const mark = logos[index] ? `<img class="logo" src="${logos[index]}" alt="" style="${markSize}">` : ''
    const words = layer.text === undefined ? '' : `<span class="words">${escape(layer.text)}</span>`
    const shade = layer.shade ? `<div class="shade" data-index="${index}" style="background: ${escape(layer.shade.color)}; opacity: ${layer.shade.opacity};"></div>` : ''
    return `${shade}<div class="layer" data-index="${index}" style="left: ${box.x}px; top: ${box.y}px; width: ${box.w}px; height: ${box.h}px; justify-content: ${justify[layer.valign]}; align-items: ${items[layer.align]};"><div class="content${mark && words ? ' lockup' : ''}" style="${font} text-align: ${layer.align};">${mark}${words}</div></div>`
  })
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
${faces}
html, body { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; background: #000; }
.base { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.shade { position: absolute; pointer-events: none; }
.layer { position: absolute; display: flex; flex-direction: column; }
.content { max-width: 100%; white-space: pre-line; overflow-wrap: normal; text-wrap: pretty; }
.lockup { display: flex; align-items: center; gap: 0.3em; white-space: nowrap; }
.logo { display: block; flex: none; }
</style></head><body><img class="base" src="${image}" alt="">${parts.join('')}</body></html>`
}

// Runs in the compose page once its fonts have loaded: places each shade round its layer's words, and
// measures each layer: its words' line boxes, how far it runs past its region, and its logo's shape.
function measureLayers({ layers, boxes }) {
  const [width, height] = [innerWidth, innerHeight]
  return layers.map((layer, index) => {
    const box = boxes[index]
    const content = document.querySelector(`.layer[data-index="${index}"] .content`)
    const words = content.querySelector('.words')
    const logo = content.querySelector('.logo')
    const rect = content.getBoundingClientRect()
    // One box per line: the words' fragments on the same line, joined.
    const lines = []
    if (words) {
      const range = document.createRange()
      range.selectNodeContents(words)
      for (const part of range.getClientRects()) {
        if (!part.width) continue
        const line = lines.find(found => Math.abs(found.top - part.top) < 2)
        if (line) Object.assign(line, { left: Math.min(line.left, part.left), right: Math.max(line.right, part.right), bottom: Math.max(line.bottom, part.bottom) })
        else lines.push({ left: part.left, top: part.top, right: part.right, bottom: part.bottom })
      }
    }
    const reach = {
      left: box.x - rect.left,
      top: box.y - rect.top,
      right: rect.right - (box.x + box.w),
      bottom: rect.bottom - (box.y + box.h),
    }
    const logoRect = logo?.getBoundingClientRect()
    const shade = document.querySelector(`.shade[data-index="${index}"]`)
    if (shade) {
      // Round the words with a margin of half the type size, or of a fifth of the logo's height.
      const pad = Math.round((layer.size ?? rect.height) * (layer.size ? 0.5 : 0.2))
      const around = { left: rect.left - pad, top: rect.top - pad, right: rect.right + pad, bottom: rect.bottom + pad }
      const kind = layer.shade.kind
      if (kind === 'gradient') {
        // From the image's edge nearest the region, solid to the far side of the words, then fading out
        // over as much again as the words are deep.
        const from = layer.shade.from ?? (box.y + box.h / 2 < height / 2 ? 'top' : 'bottom')
        const across = from === 'top' || from === 'bottom'
        const solid = { top: around.bottom, bottom: height - around.top, left: around.right, right: width - around.left }[from]
        const span = Math.min(across ? height : width, solid + (across ? rect.height : rect.width))
        const towards = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[from]
        Object.assign(shade.style, across
          ? { left: '0px', width: `${width}px`, height: `${span}px`, [from]: '0px' }
          : { top: '0px', height: `${height}px`, width: `${span}px`, [from]: '0px' })
        shade.style.background = `linear-gradient(to ${towards}, ${shade.style.backgroundColor} ${Math.round(solid / span * 100)}%, transparent 100%)`
      }
      else {
        Object.assign(shade.style, { left: `${around.left}px`, top: `${around.top}px`, width: `${around.right - around.left}px`, height: `${around.bottom - around.top}px` })
        if (kind === 'darken') Object.assign(shade.style, { borderRadius: `${pad * 2}px`, filter: `blur(${Math.round(pad * 0.8)}px)` })
        else shade.style.borderRadius = `${Math.round(pad / 2)}px`
      }
    }
    const textColor = words ? getComputedStyle(words).color : null
    return {
      lines,
      area: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
      reach,
      textColor,
      logo: logo ? { natural: [logo.naturalWidth, logo.naturalHeight], drawn: [logoRect.width, logoRect.height], box: { left: logoRect.left, top: logoRect.top, right: logoRect.right, bottom: logoRect.bottom } } : null,
    }
  })
}

// Runs in a blank page on two PNGs of the compose page, under (the image and its shades, no layers) and
// raw (the image alone): for each layer, the contrast of its words against the pixels under them, and a
// shade opacity that would reach the minimum when it falls short; and how busy the image is under it.
async function readPixels({ under, raw, measured, layers, busyEdge, large }) {
  const read = async (source) => {
    const image = new Image()
    image.src = source
    await image.decode()
    const draw = new OffscreenCanvas(image.width, image.height).getContext('2d')
    draw.drawImage(image, 0, 0)
    return { data: draw.getImageData(0, 0, image.width, image.height).data, width: image.width, height: image.height }
  }
  const [shaded, plain] = await Promise.all([read(under), read(raw)])
  const rgb = (text) => {
    const probe = new OffscreenCanvas(1, 1).getContext('2d')
    probe.fillStyle = text
    probe.fillRect(0, 0, 1, 1)
    return [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)]
  }
  const channel = (value) => {
    const c = value / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  const pixelsIn = ({ data, width, height }, boxes) => {
    const pixels = []
    for (const box of boxes) {
      for (let y = Math.max(0, Math.floor(box.top)); y < Math.min(height, Math.ceil(box.bottom)); y++) {
        for (let x = Math.max(0, Math.floor(box.left)); x < Math.min(width, Math.ceil(box.right)); x++) {
          const at = (y * width + x) * 4
          pixels.push([data[at], data[at + 1], data[at + 2]])
        }
      }
    }
    return pixels
  }
  // The contrast nearly every pixel reaches: the 5th lowest in a hundred, so a stray highlight does not
  // decide it and a bright bulb behind a word does.
  const low = (text, pixels) => {
    const ratios = pixels.map(pixel => ratio(text, luminance(pixel))).sort((a, b) => a - b)
    return ratios.length ? ratios[Math.floor(ratios.length * 0.05)] : null
  }
  return measured.map((found, index) => {
    const layer = layers[index]
    const report = { contrast: null, needs: null, suggest: null, busy: 0, busyAt: null }
    const boxes = found.lines.length ? found.lines : [found.area]
    if (found.textColor) {
      const text = luminance(rgb(found.textColor))
      report.needs = layer.size > large ? 3 : 4.5
      report.contrast = low(text, pixelsIn(shaded, found.lines))
      if (report.contrast !== null && report.contrast < report.needs) {
        // The opacity of an even shade of the layer's shade colour, or black under light words and white
        // under dark ones, over the image alone, that reaches the minimum.
        const color = rgb(layer.shade?.color ?? (text > 0.18 ? '#000000' : '#ffffff'))
        const pixels = pixelsIn(plain, found.lines)
        for (let opacity = 0.1; opacity < 0.96; opacity += 0.05) {
          const mixed = pixels.map(pixel => pixel.map((value, at) => value * (1 - opacity) + color[at] * opacity))
          if (low(text, mixed) >= report.needs) {
            report.suggest = { color: layer.shade?.color ?? (text > 0.18 ? '#000000' : '#FFFFFF'), opacity: Math.round(opacity * 100) / 100, reaches: low(text, mixed) }
            break
          }
        }
      }
    }
    // Busy: the share of pixels on an edge of the image alone, where the grey changes by more than
    // busyEdge levels across 2 pixels, and where in the image most of those edges are.
    const { data, width, height } = plain
    const grey = (x, y) => {
      const at = (y * width + x) * 4
      return 0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2]
    }
    let [count, edges, sumX, sumY] = [0, 0, 0, 0]
    for (const box of boxes) {
      for (let y = Math.max(1, Math.floor(box.top)); y < Math.min(height - 1, Math.ceil(box.bottom)); y++) {
        for (let x = Math.max(1, Math.floor(box.left)); x < Math.min(width - 1, Math.ceil(box.right)); x++) {
          count++
          if (Math.abs(grey(x + 1, y) - grey(x - 1, y)) + Math.abs(grey(x, y + 1) - grey(x, y - 1)) > busyEdge) {
            edges++
            sumX += x
            sumY += y
          }
        }
      }
    }
    report.busy = count ? edges / count : 0
    report.busyAt = edges ? [sumX / edges, sumY / edges] : null
    return report
  })
}

const round1 = value => Math.round(value * 10) / 10
const px = value => `${Math.round(value)} px`

// Composes a text layer over a generated image and checks it. spec is readTextLayer's; size the output
// [width, height]; regions the blockout's, as renderSvg reads them; image the generated PNG; repoDir the
// folder paths in the spec start from; png where the composed image goes. Returns { problems, warnings,
// layers }: each layer as one line to print, with what was measured.
export async function composeText(browser, { spec, size, regions, image, repoDir, png }) {
  const [width, height] = size
  const problems = []
  const warnings = []
  const byId = Object.fromEntries(regions.map(region => [region.id, region]))
  const layers = spec.layers.filter((layer) => {
    if (byId[layer.region]) return true
    problems.push(`${layer.id}: the blockout has no region #${layer.region}; its regions are ${regions.map(region => `#${region.id}`).join(', ')}`)
    return false
  })
  const boxes = layers.map(layer => byId[layer.region].box)
  const logos = layers.map((layer) => {
    if (layer.logo === undefined) return null
    const file = fromRepo(repoDir, layer.logo)
    if (existsSync(file)) return dataUrl(readFileSync(file), file)
    problems.push(`logo: no file at ${layer.logo}, the logo of ${layer.id}`)
    return null
  })
  const { css: faces, problems: fontProblems } = await fontFaces(layers, repoDir)
  problems.push(...fontProblems)

  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
  const requests = await blockNetwork(context, [])
  const page = await context.newPage()
  await page.setContent(composePage({ size, image: dataUrl(readFileSync(image), image), layers, boxes, faces, logos }))
  await page.evaluate(() => Promise.all([...document.images].map(picture => picture.decode().catch(() => {}))))
  const natural = await page.evaluate(() => [document.querySelector('.base').naturalWidth, document.querySelector('.base').naturalHeight])
  if (Math.abs(natural[0] / natural[1] - width / height) > width / height * 0.02) warnings.push(`image: the generated image is ${natural[0]} × ${natural[1]}, not the shape of ${width} × ${height}; it is cropped to fill it`)
  // Each family must load: a face that falls back to another draws other widths and other words.
  const unloaded = await page.evaluate(async (wanted) => {
    await document.fonts.ready
    const missing = []
    for (const { font, weight, size, text } of wanted) {
      const faces = await document.fonts.load(`${weight} ${size}px ${JSON.stringify(font)}`, text)
      if (!faces.length) missing.push(`${font} ${weight}`)
    }
    return missing
  }, layers.filter(layer => layer.text !== undefined && !GENERIC_FONTS.has(layer.font.toLowerCase())).map(({ font, weight, size, text }) => ({ font, weight, size, text })))
  for (const font of new Set(unloaded)) {
    if (!fontProblems.length) problems.push(`font: ${font} did not load, so the text fell back to another face`)
  }
  const measured = await page.evaluate(measureLayers, { layers, boxes })

  await page.screenshot({ path: png })
  await page.addStyleTag({ content: '.layer { visibility: hidden; }' })
  const under = await page.screenshot()
  await page.addStyleTag({ content: '.shade { visibility: hidden; }' })
  const raw = await page.screenshot()
  await page.goto('about:blank')
  const toUrl = bytes => `data:image/png;base64,${bytes.toString('base64')}`
  const pixels = await page.evaluate(readPixels, { under: toUrl(under), raw: toUrl(raw), measured, layers, busyEdge: 48, large: LARGE_TEXT })
  await context.close()
  for (const request of requests) problems.push(`network: the compose page asked for ${request}`)

  // Each layer's results in a form the studio words for the user: { id, fits, lines, takes, contrast,
  // needs, calm, logo }, logo 'kept', 'stretched' or 'missing' for a layer with a logo.
  const checks = []
  const lines = layers.map((layer, index) => {
    const found = measured[index]
    const { contrast, needs, suggest, busy, busyAt } = pixels[index]
    const region = `#${layer.region}`
    const past = Object.entries(found.reach).filter(([, by]) => by > 0.5).map(([side, by]) => `${px(by)} ${{ left: 'left of', top: 'above', right: 'right of', bottom: 'below' }[side]} it`)
    if (past.length) problems.push(`overflow: ${layer.id} runs past ${region}, ${past.join(' and ')}. Make it smaller or shorter, or give it a larger region`)
    if (layer.lines && found.lines.length > layer.lines) problems.push(`lines: ${layer.id} sets on ${found.lines.length} lines at ${layer.size} px; it takes ${layer.lines}. Make it smaller or shorter`)
    let logo = layer.logo === undefined ? null : 'missing'
    if (found.logo) {
      const [naturalWidth, naturalHeight] = found.logo.natural
      const [drawnWidth, drawnHeight] = found.logo.drawn
      if (!naturalWidth || !naturalHeight) problems.push(`logo: ${layer.logo} is not an image the browser can draw`)
      else if (Math.abs(drawnWidth / drawnHeight - naturalWidth / naturalHeight) > naturalWidth / naturalHeight * 0.01) {
        logo = 'stretched'
        problems.push(`logo: ${layer.id} is drawn ${Math.round(drawnWidth)} × ${Math.round(drawnHeight)}, which stretches ${layer.logo} from its own shape, ${naturalWidth} × ${naturalHeight}. Give its height only`)
      }
      else logo = 'kept'
    }
    checks.push({ id: layer.id, fits: !past.length, lines: layer.text === undefined ? null : found.lines.length, takes: layer.lines ?? null, contrast: contrast === null ? null : round1(contrast), needs, calm: busy <= BUSY, logo })
    if (contrast !== null && contrast < needs) {
      const fix = suggest ? `${layer.shade ? 'Strengthen its shade' : 'Add a shade'}, such as ${JSON.stringify({ kind: layer.shade?.kind ?? 'gradient', color: suggest.color, opacity: suggest.opacity })}, which reaches ${round1(suggest.reaches)}:1, or switch to a brand colour that stands out from the image here` : 'No shade reaches it here: switch to a brand colour that stands out from the image, or move the text'
      problems.push(`contrast: ${layer.id} is ${round1(contrast)}:1 against the image under it, and needs ${needs}:1 at ${layer.size} px. ${fix}`)
    }
    if (busy > BUSY) warnings.push(`calm: the image is busy under ${layer.id}, ${Math.round(busy * 100)}% edges, most at the ${place({ x: busyAt[0], y: busyAt[1], w: 0, h: 0 }, size)} of the image; the words may be hard to read. Add a shade, move the text, or ask the Style paragraph for a plainer area there`)
    const what = [
      layer.logo === undefined ? '' : `${layer.logo.split('/').pop()} ${found.logo ? px(found.logo.drawn[1]) : 'missing'} high`,
      layer.text === undefined ? '' : `${layer.logo === undefined ? `${found.lines.length} ${found.lines.length === 1 ? 'line' : 'lines'} of` : 'with'} ${layer.font} ${layer.weight} at ${layer.size} px`,
    ].filter(Boolean).join(' ')
    const read = contrast === null ? '' : `, contrast ${round1(contrast)}:1 (needs ${needs}:1)`
    return `${layer.id}: ${what} in ${region}${read}${layer.shade ? `, ${layer.shade.kind} shade` : ''}, ${busy > BUSY ? 'busy' : 'calm'} under it`
  })
  return { problems, warnings, lines, checks, layers: layers.map((layer, index) => ({ id: layer.id, region: layer.region, lines: measured[index].lines.length, ...pixels[index] })) }
}

// The text layers of a round, by label, as the studio shows them under With text and in Text and logo:
// the text file, the composed PNG as a data: URL in src, the result it was set over, each layer's id,
// region, words, font, colour and logo file, and checks, what compose.mjs found when it set them, or
// null when that is older than the composed image. A text file with no composed image yet is left out;
// textWarnings says so.
export function readTexts(imageDir, round) {
  const roundDir = join(imageDir, round)
  if (!existsSync(roundDir)) return {}
  const texts = {}
  for (const name of readdirSync(roundDir).filter(file => file.endsWith(TEXT_SUFFIX)).sort()) {
    const label = name.slice(0, -TEXT_SUFFIX.length)
    const png = composedFile(imageDir, round, label)
    const { spec } = readTextLayer(join(roundDir, name))
    if (!spec || !existsSync(png)) continue
    const check = checkFile(imageDir, round, label)
    const checked = existsSync(check) && statSync(check).mtimeMs >= statSync(png).mtimeMs ? JSON.parse(readFileSync(check, 'utf8')) : null
    texts[label] = {
      file: `${round}/${name}`,
      png: `${round}-shots/${composedName(label)}`,
      result: spec.result,
      layers: spec.layers.map(layer => ({ id: layer.id, region: layer.region, text: layer.text ?? null, font: layer.text === undefined ? null : { family: layer.font, weight: layer.weight, size: layer.size }, color: layer.color ?? null, logo: layer.logo === undefined ? null : { file: layer.logo.split('/').pop(), height: layer.height ?? null } })),
      checks: checked?.result === spec.result ? checked.checks : null,
      src: `data:image/png;base64,${readFileSync(png).toString('base64')}`,
    }
  }
  return texts
}

// One line per text file of a round whose composed image is missing or older than the file.
export function textWarnings(imageDir, round) {
  const roundDir = join(imageDir, round)
  if (!existsSync(roundDir)) return []
  return readdirSync(roundDir).filter(file => file.endsWith(TEXT_SUFFIX)).sort().flatMap((name) => {
    const label = name.slice(0, -TEXT_SUFFIX.length)
    const png = composedFile(imageDir, round, label)
    if (!existsSync(png)) return [`text: ${name} has no composed image yet, so the studio has no With text for ${label}. Run compose.mjs`]
    if (statSync(join(roundDir, name)).mtimeMs > statSync(png).mtimeMs + 1000) return [`text: ${name} changed after ${composedName(label)} was composed. Run compose.mjs again`]
    return []
  })
}
