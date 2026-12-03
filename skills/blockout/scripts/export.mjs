import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { renderSvg } from './render.mjs'
import { readRound, variantOf } from './screens.mjs'

const [roundArg, variantArg] = process.argv.slice(2)
if (!roundArg) {
  console.error(`Usage: node ${process.argv[1]} <final round folder> [variant], e.g. .blockout/clock-in-post/round-3 A-split`)
  process.exit(1)
}
const roundDir = resolve(process.cwd(), roundArg)
if (!existsSync(roundDir)) {
  console.error(`No such folder: ${roundDir}`)
  process.exit(1)
}
const all = await readRound(roundDir)
const variants = [...new Set(all.map(screen => variantOf(screen.label)))]
const variant = variantArg ?? (variants.length === 1 ? variants[0] : null)
if (!variants.includes(variant)) {
  console.error(`Name the variant to export: ${variants.join(', ') || 'this round has no .svg files'}`)
  process.exit(1)
}
const screens = all.filter(screen => variantOf(screen.label) === variant)

const imageDir = dirname(roundDir)
const finalDir = join(imageDir, 'final')
mkdirSync(finalDir, { recursive: true })
// prompt.md is the agent's; only the PNGs and layout.md are this script's to replace.
for (const file of readdirSync(finalDir)) {
  if (file.endsWith('.png')) rmSync(join(finalDir, file))
}

const browser = await launchChromium()
const problems = []
const sections = []
for (const screen of screens) {
  for (const line of screen.problems) problems.push(`${screen.label}: ${line}`)
  if (!screen.file || !screen.size) {
    if (!screen.problems.length) problems.push(`${screen.label}: no viewBox`)
    continue
  }
  const png = join(finalDir, `${screen.label}.png`)
  const clean = join(finalDir, `${screen.label}.clean.png`)
  const result = await renderSvg(browser, screen, { png, clean })
  for (const line of [...result.problems, ...result.requests.map(request => `network: ${request}`)]) problems.push(`${screen.label}: ${line}`)
  sections.push(layoutSection(screen, basename(clean), basename(png), result.regions))
  console.log(`${relative(process.cwd(), png)}\n${relative(process.cwd(), clean)}`)
}
await browser.close()
if (problems.length) {
  console.error(`Not exported. Fix these, then run verify.mjs:\n  ${problems.join('\n  ')}`)
  for (const file of readdirSync(finalDir)) {
    if (file.endsWith('.png')) rmSync(join(finalDir, file))
  }
  process.exit(1)
}

const layout = join(finalDir, 'layout.md')
writeFileSync(layout, `# Layout of ${basename(imageDir)}

From ${basename(roundDir)}, variant ${variant}, by export.mjs. Each size is two PNGs at the image's
exact size. The .clean.png has the grey shapes without labels: it goes to the image model as a
layout reference, not the look. The .png keeps the labels, for the user and the brief. The model
never sees a label, so prompt.md names each region by the place and size given here.

${sections.join('\n\n')}
`)
console.log(relative(process.cwd(), layout))

// "1080 x 1350, 4:5", with the shape as a ratio of small numbers when it has one.
function shape([width, height]) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a)
  const divisor = gcd(width, height)
  const ratio = width / divisor <= 32 ? `${width / divisor}:${height / divisor}` : `${(width / height).toFixed(2)}:1`
  return `${width} x ${height}, ${ratio}`
}

// Where a box sits, in words: by thirds of the image, from the box's middle.
function place(box, [width, height]) {
  if (box.w >= width * 0.95 && box.h >= height * 0.95) return 'the whole image'
  const third = (middle, total) => Math.min(2, Math.floor(middle / total * 3))
  const across = ['left', 'centre', 'right'][third(box.x + box.w / 2, width)]
  const down = ['top', 'middle', 'bottom'][third(box.y + box.h / 2, height)]
  if (box.w >= width * 0.95) return `full width, ${down === 'middle' ? 'across the middle' : `at the ${down}`}`
  if (down === 'middle') return across === 'centre' ? 'centre' : `middle ${across}`
  return across === 'centre' ? `${down} centre` : `${down} ${across}`
}

function layoutSection(screen, clean, png, regions) {
  const [width, height] = screen.size
  const percent = (value, total) => Math.round(value / total * 100)
  const lines = regions.map((region) => {
    const { x, y, w, h } = region.box
    const inside = region.parent ? `, inside ${region.parent}` : ''
    return `- ${region.id}${inside}, labelled "${region.label}": ${place(region.box, screen.size)}; ${percent(w, width)}% wide, ${percent(h, height)}% high, from ${percent(x, width)}% across and ${percent(y, height)}% down.`
  })
  return `## ${clean}: ${shape(screen.size)}, labelled in ${png}

Regions from back to front:

${lines.join('\n')}`
}
