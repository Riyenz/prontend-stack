// What the blockout tests share: a temp repo the scripts run in, and ways to read the PNGs and
// regions they make.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { renderSvg } from '../../skills/blockout/scripts/render.mjs'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'

export const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/blockout/scripts')
export const shotsDir = process.argv[2] ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })

export const repo = mkdtempSync(join(tmpdir(), 'blockout-test-'))
export const run = (script, ...args) => {
  const result = spawnSync(process.execPath, [join(scripts, script), ...args], { cwd: repo, encoding: 'utf8' })
  return { code: result.status, out: result.stdout + result.stderr }
}

export const pngSize = (file) => {
  const header = Buffer.alloc(24)
  readSync(openSync(file, 'r'), header, 0, 24, 0)
  return [header.readUInt32BE(16), header.readUInt32BE(20)]
}

// The clean PNG is the labelled PNG without its labels: it matches a render of the SVG with every
// <text> and leader taken out of the source, and differs from the labelled PNG only round them. tolerance
// is how many grey levels a pixel may differ from that render by, for a PNG drawn on a canvas, which
// smooths curved edges a little differently from a page.
export async function checkClean(svgFile, labelledPng, cleanPng, { tolerance = 0 } = {}) {
  const [width, height] = pngSize(labelledPng)
  assert.deepEqual(pngSize(cleanPng), [width, height], `${cleanPng} is not ${width} x ${height}`)
  const browser = await launchChromium()
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })).newPage()
  await page.goto(pathToFileURL(svgFile).href)
  const boxes = await page.evaluate(() => [...document.querySelectorAll('text, .leader')].map((label) => {
    const box = label.getBoundingClientRect()
    return [box.left - 6, box.top - 6, box.right + 6, box.bottom + 6]
  }))
  const unlabelled = join(repo, 'unlabelled.svg')
  writeFileSync(unlabelled, readFileSync(svgFile, 'utf8').replace(/<text\b[\s\S]*?<\/text>|<(path|circle) class="leader"[^>]*\/>/g, ''))
  await page.goto(pathToFileURL(unlabelled).href)
  const reference = `data:image/png;base64,${(await page.screenshot()).toString('base64')}`
  const dataUrl = file => `data:image/png;base64,${readFileSync(file).toString('base64')}`
  await page.goto('about:blank')
  const compared = await page.evaluate(async ({ sources, boxes, tolerance }) => {
    const read = async (source) => {
      const image = new Image()
      image.src = source
      await image.decode()
      const draw = new OffscreenCanvas(image.width, image.height).getContext('2d')
      draw.drawImage(image, 0, 0)
      return draw.getImageData(0, 0, image.width, image.height).data
    }
    const [labelled, clean, reference] = await Promise.all(sources.map(read))
    const same = (a, b, index, by = 0) => [0, 1, 2].every(channel => Math.abs(a[index + channel] - b[index + channel]) <= by)
    const counts = { labelPixels: 0, outsideLabels: 0, unlikeReference: 0 }
    for (let index = 0; index < labelled.length; index += 4) {
      if (!same(clean, reference, index, tolerance)) counts.unlikeReference++
      if (same(labelled, clean, index)) continue
      counts.labelPixels++
      const [x, y] = [(index / 4) % innerWidth, Math.floor(index / 4 / innerWidth)]
      if (!boxes.some(([left, top, right, bottom]) => x >= left && x <= right && y >= top && y <= bottom)) counts.outsideLabels++
    }
    return counts
  }, { sources: [dataUrl(labelledPng), dataUrl(cleanPng), reference], boxes, tolerance })
  await browser.close()
  assert.ok(compared.labelPixels > 500 && compared.outsideLabels === 0 && compared.unlikeReference === 0, `${cleanPng} is not the blockout without its labels: ${JSON.stringify(compared)}`)
  return compared
}

// How two PNGs of one size differ: count, the pixels that differ at all, and most, the largest
// difference of any pixel in grey levels.
async function differentPixels(fileA, fileB) {
  assert.deepEqual(pngSize(fileA), pngSize(fileB), `${fileA} and ${fileB} differ in size`)
  const browser = await launchChromium()
  const page = await browser.newPage()
  const dataUrl = file => `data:image/png;base64,${readFileSync(file).toString('base64')}`
  const found = await page.evaluate(async (sources) => {
    const read = async (source) => {
      const image = new Image()
      image.src = source
      await image.decode()
      const draw = new OffscreenCanvas(image.width, image.height).getContext('2d')
      draw.drawImage(image, 0, 0)
      return draw.getImageData(0, 0, image.width, image.height).data
    }
    const [a, b] = await Promise.all(sources.map(read))
    const found = { count: 0, most: 0 }
    for (let index = 0; index < a.length; index += 4) {
      const by = Math.max(...[0, 1, 2].map(channel => Math.abs(a[index + channel] - b[index + channel])))
      if (by) found.count++
      found.most = Math.max(found.most, by)
    }
    return found
  }, [dataUrl(fileA), dataUrl(fileB)])
  await browser.close()
  return found
}

// The labelled and clean PNGs export.mjs would make of one SVG as it is now. Export draws a 3D scene
// again, and two renders differ by a few grey levels, so a download is checked against its own SVG.
export async function renderLikeExport(svgFile, size) {
  const browser = await launchChromium()
  const name = join(repo, 'renders', basename(svgFile, '.svg'))
  mkdirSync(dirname(name), { recursive: true })
  await renderSvg(browser, { size, file: svgFile, kind: 'scene' }, { png: `${name}.png`, clean: `${name}.clean.png` })
  await browser.close()
  return { png: `${name}.png`, clean: `${name}.clean.png` }
}

// A PNG the studio drew on a canvas matches one export.mjs rendered as a page: the same pixels but
// for a few on curved edges, each within a few grey levels. Labels differ by a hundred or more.
export async function checkSameImage(canvasPng, pagePng) {
  const { count, most } = await differentPixels(canvasPng, pagePng)
  const [width, height] = pngSize(pagePng)
  assert.ok(most <= DRAWN_TOLERANCE && count < width * height / 1000, `${canvasPng} is not ${pagePng}: ${count} pixels differ, by up to ${most} grey levels`)
  return { count, most }
}

// A canvas and a page smooth curved edges a little differently: up to 4 grey levels apart, measured.
export const DRAWN_TOLERANCE = 8

// Clicks or presses what downloads from the studio, and saves the download in the temp repo.
export async function download(page, action) {
  const [file] = await Promise.all([page.waitForEvent('download'), action()])
  const saved = join(repo, 'downloads', file.suggestedFilename())
  await file.saveAs(saved)
  return saved
}

// The render a built scene SVG carries, as a data: URL.
export const renderOf = svgFile => /href="(data:image\/png;base64,[^"]+)"/.exec(readFileSync(svgFile, 'utf8'))[1]

// The grey (0 to 255) of a render at each [x, y], averaged over the 5 x 5 pixels round it, and
// whether any pixel of the render has colour. With frame, of the whole SVG as drawn, such as a split
// screen's panels and the white between them, not only its first render.
export async function readRender(page, svgFile, points, { frame = false } = {}) {
  const svg = readFileSync(svgFile, 'utf8')
  const size = frame ? /viewBox="0 0 (\d+) (\d+)"/.exec(svg).slice(1).map(Number) : null
  const source = frame ? `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` : renderOf(svgFile)
  return page.evaluate(async ({ source, size, points }) => {
    const image = new Image()
    image.src = source
    await image.decode()
    const [width, height] = size ?? [image.width, image.height]
    const draw = new OffscreenCanvas(width, height).getContext('2d')
    draw.drawImage(image, 0, 0, width, height)
    const { data } = draw.getImageData(0, 0, width, height)
    const grey = ([x, y]) => {
      let sum = 0
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) sum += data[((Math.round(y) + dy) * width + Math.round(x) + dx) * 4]
      }
      return sum / 25
    }
    let coloured = 0
    for (let at = 0; at < data.length; at += 4) {
      if (Math.abs(data[at] - data[at + 1]) > 2 || Math.abs(data[at + 1] - data[at + 2]) > 2) coloured++
    }
    return { greys: points.map(grey), coloured }
  }, { source, size, points })
}

// Each region of a built scene SVG and the box round its pixels, [left, top, right, bottom].
export function regionBoxes(svgFile) {
  const boxes = {}
  for (const [, id, d] of readFileSync(svgFile, 'utf8').matchAll(/<g id="([^"]+)">\s*<path d="([^"]*)"/g)) {
    const rects = [...d.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)/g)].map(match => match.slice(1).map(Number))
    boxes[id] = [Math.min(...rects.map(([x]) => x)), Math.min(...rects.map(([, y]) => y)), Math.max(...rects.map(([x, , w]) => x + w)), Math.max(...rects.map(([, y, , h]) => y + h))]
  }
  return boxes
}

// Where a point lands in an image taken by a camera at position, aimed at lookAt, with a lens in mm
// on a full-frame camera whose 36 mm side is the image's wider side.
export function project({ position, lookAt, lens }, point, [width, height]) {
  const minus = (a, b) => a.map((value, index) => value - b[index])
  const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0)
  const unit = a => a.map(value => value / Math.hypot(...a))
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const forward = unit(minus(lookAt, position))
  const right = unit(cross(forward, [0, 1, 0]))
  const up = cross(right, forward)
  const offset = minus(point, position)
  const depth = dot(offset, forward)
  const focal = Math.max(width, height) / 2 / (18 / lens)
  return [width / 2 + dot(offset, right) / depth * focal, height / 2 - dot(offset, up) / depth * focal]
}

// The prompt the studio shows for the image on screen, checked: three plain paragraphs in order,
// the style first, then a layout part that names every region layout.md lists for label, then the
// rules, with the 3D rules only for a scene. The size, such as '16:9, 1600 x 900', is on a line of
// its own above the prompt, for the image tool's settings, and nowhere in the prompt. Returns the
// prompt.
// The size line above the prompt as it reads, its sizes shown as chips: 'Set in your image tool: 16:9, 1600 x 900'.
export const sizeLine = page => page.locator('#prompt-settings').evaluate(line => `${line.firstChild.textContent.trim()} ${[...line.querySelectorAll('#prompt-size .chip')].map(chip => chip.textContent).join(', ')}`)

export async function checkPrompt(page, { style, layout, label, scene, size }) {
  assert.equal(await page.locator('#prompt-panel').isVisible(), true, 'a blockout round has a Prompt section')
  assert.equal(await page.evaluate(() => document.body.dataset.variant), label)
  assert.equal(await sizeLine(page), `Set in your image tool: ${size}`, `the studio shows the size of ${label} for the image tool`)
  assert.equal(await page.locator('#prompt-settings').isVisible(), true, 'the size line is on screen')
  const prompt = await page.locator('#prompt-text').textContent()
  for (const [name, pattern] of Object.entries({
    'a size in pixels': /\bpx\b|\bpixels?\b/i,
    'a size such as 1600 x 900': /\d\s*[x×]\s*\d/,
    'a ratio such as 16:9': /\b\d+(?:\.\d+)?\s*:\s*\d+\b/,
    'an aspect ratio or resolution': /\baspect\b|\bratio\b|\bresolution\b/i,
  })) assert.doesNotMatch(prompt, pattern, `the prompt for ${label} gives ${name}, which the image tool sets:\n${prompt}`)
  const parts = prompt.split('\n\n')
  assert.equal(parts.length, 3, `the prompt is three paragraphs:\n${prompt}`)
  if (style) assert.equal(parts[0], style, 'it opens with the brief\'s style for the variant')
  assert.match(parts[1], scene ? /^The camera has / : /^From back to front, with sizes as parts of the image: /)
  assert.ok(parts[2].startsWith('Use the attached image only as the layout and camera reference'), parts[2])
  assert.equal(/checker|mannequin/i.test(parts[2]), scene, `3D rules ${scene ? 'appear' : 'do not appear'} for ${label}`)
  assert.equal(/The camera has/.test(parts[1]), scene, `the camera is named ${scene ? 'for a 3D scene only' : 'only for a 3D scene'}`)
  assert.ok(!/[#*`]|^\s*-\s/m.test(prompt), `the prompt has no markdown:\n${prompt}`)
  if (layout) {
    const section = layout.split('\n## ').find(part => part.includes(`${label}.clean.png`))
    const labels = [...section.matchAll(/^- [\w-]+(?:, inside [\w-]+)?, labelled "(.+)": /gm)].map(match => match[1])
    assert.ok(labels.length, `layout.md lists the regions of ${label}`)
    for (const region of labels) assert.ok(parts[1].includes(`${region} (`), `the layout part names "${region}":\n${parts[1]}`)
  }
  return prompt
}

// The prompts a built round packs into its studio, by label, without the size line beside them.
export const promptsOf = htmlFile => Object.fromEntries(Object.entries(JSON.parse(/const PROMPTS = (.*);\n/.exec(readFileSync(htmlFile, 'utf8'))[1])).map(([label, prompt]) => [label, prompt.text]))
