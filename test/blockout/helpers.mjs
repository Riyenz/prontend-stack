// What the blockout tests share: a temp repo the scripts run in, and ways to read the PNGs and
// regions they make.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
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
// <text> taken out of the source, and differs from the labelled PNG only round the labels.
export async function checkClean(svgFile, labelledPng, cleanPng) {
  const [width, height] = pngSize(labelledPng)
  assert.deepEqual(pngSize(cleanPng), [width, height], `${cleanPng} is not ${width} x ${height}`)
  const browser = await launchChromium()
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })).newPage()
  await page.goto(pathToFileURL(svgFile).href)
  const boxes = await page.evaluate(() => [...document.querySelectorAll('text')].map((text) => {
    const box = text.getBoundingClientRect()
    return [box.left - 6, box.top - 6, box.right + 6, box.bottom + 6]
  }))
  const unlabelled = join(repo, 'unlabelled.svg')
  writeFileSync(unlabelled, readFileSync(svgFile, 'utf8').replace(/<text\b[\s\S]*?<\/text>/g, ''))
  await page.goto(pathToFileURL(unlabelled).href)
  const reference = `data:image/png;base64,${(await page.screenshot()).toString('base64')}`
  const dataUrl = file => `data:image/png;base64,${readFileSync(file).toString('base64')}`
  await page.goto('about:blank')
  const compared = await page.evaluate(async ({ sources, boxes }) => {
    const read = async (source) => {
      const image = new Image()
      image.src = source
      await image.decode()
      const draw = new OffscreenCanvas(image.width, image.height).getContext('2d')
      draw.drawImage(image, 0, 0)
      return draw.getImageData(0, 0, image.width, image.height).data
    }
    const [labelled, clean, reference] = await Promise.all(sources.map(read))
    const same = (a, b, index) => a[index] === b[index] && a[index + 1] === b[index + 1] && a[index + 2] === b[index + 2]
    const counts = { labelPixels: 0, outsideLabels: 0, unlikeReference: 0 }
    for (let index = 0; index < labelled.length; index += 4) {
      if (!same(clean, reference, index)) counts.unlikeReference++
      if (same(labelled, clean, index)) continue
      counts.labelPixels++
      const [x, y] = [(index / 4) % innerWidth, Math.floor(index / 4 / innerWidth)]
      if (!boxes.some(([left, top, right, bottom]) => x >= left && x <= right && y >= top && y <= bottom)) counts.outsideLabels++
    }
    return counts
  }, { sources: [dataUrl(labelledPng), dataUrl(cleanPng), reference], boxes })
  await browser.close()
  assert.ok(compared.labelPixels > 500 && compared.outsideLabels === 0 && compared.unlikeReference === 0, `${cleanPng} is not the blockout without its labels: ${JSON.stringify(compared)}`)
  return compared
}

// The render a built scene SVG carries, as a data: URL.
export const renderOf = svgFile => /href="(data:image\/png;base64,[^"]+)"/.exec(readFileSync(svgFile, 'utf8'))[1]

// The grey (0 to 255) of a render at each [x, y], averaged over the 5 x 5 pixels round it, and
// whether any pixel of the render has colour.
export async function readRender(page, svgFile, points) {
  return page.evaluate(async ({ source, points }) => {
    const image = new Image()
    image.src = source
    await image.decode()
    const draw = new OffscreenCanvas(image.width, image.height).getContext('2d')
    draw.drawImage(image, 0, 0)
    const { data } = draw.getImageData(0, 0, image.width, image.height)
    const grey = ([x, y]) => {
      let sum = 0
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) sum += data[((Math.round(y) + dy) * image.width + Math.round(x) + dx) * 4]
      }
      return sum / 25
    }
    let coloured = 0
    for (let at = 0; at < data.length; at += 4) {
      if (Math.abs(data[at] - data[at + 1]) > 2 || Math.abs(data[at + 1] - data[at + 2]) > 2) coloured++
    }
    return { greys: points.map(grey), coloured }
  }, { source: renderOf(svgFile), points })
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
