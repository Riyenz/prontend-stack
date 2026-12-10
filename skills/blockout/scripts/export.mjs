import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { GENERATED_DIR, readRecords } from './generated.mjs'
import { exportPages } from './page.mjs'
import { place, promptFor, readReferences, shape } from './prompt.mjs'
import { renderSvg } from './render.mjs'
import { readRound, variantOf } from './screens.mjs'
import { composeText, readTextLayer, textFile } from './text.mjs'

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
  console.error(`Name the variant to export: ${variants.join(', ') || 'this round has no .svg, .scene.json or .html files'}`)
  process.exit(1)
}
const screens = all.filter(screen => variantOf(screen.label) === variant)

const imageDir = dirname(roundDir)
const round = basename(roundDir)
const workRoot = dirname(imageDir)
const repoDir = basename(workRoot) === '.blockout' ? dirname(workRoot) : process.cwd()
const finalDir = join(imageDir, 'final')
mkdirSync(finalDir, { recursive: true })
for (const file of readdirSync(finalDir)) {
  if (file.endsWith('.png')) rmSync(join(finalDir, file))
}

// A Design is the final image: each screen as a PNG at its exact size, and a zip of them when there are
// several. No labels, no layout and no prompt, as no image model draws it.
if (screens.every(screen => screen.kind === 'html')) {
  const browser = await launchChromium()
  const { files, zip, problems } = await exportPages(browser, screens, finalDir, { zipName: `${variant}.zip` })
  await browser.close()
  if (problems.length) {
    console.error(`Not exported. Fix these, then run verify.mjs:\n  ${problems.join('\n  ')}`)
    process.exit(1)
  }
  for (const name of [...files, ...(zip ? [zip] : [])]) console.log(relative(process.cwd(), join(finalDir, name)))
  process.exit(0)
}

const browser = await launchChromium()
const problems = []
const sections = []
const prompts = []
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
  const references = readReferences(imageDir, variant).filter(file => existsSync(join(imageDir, file)))
  for (const file of references) copyFileSync(join(imageDir, file), join(finalDir, basename(file)))
  const sendAfter = references.length ? `\n> Send these images, in this order: ${[basename(clean), ...references.map(file => basename(file))].map((file, index) => `${index + 1} ${file}`).join(', ')}` : ''
  prompts.push(`## ${basename(clean)}\n\n> Set in your image tool: ${shape(screen.size)}${sendAfter}\n\n${promptFor(imageDir, variant, screen, result.regions)}`)
  console.log(`${relative(process.cwd(), png)}\n${relative(process.cwd(), clean)}`)
  // A size with a text layer is also exported with it, set over the result its text file names.
  const text = textFile(roundDir, screen.label)
  if (!existsSync(text)) continue
  const { spec, problems: textProblems } = readTextLayer(text)
  const record = spec && readRecords(imageDir, round).filter(found => found.label === screen.label).find(found => !spec.result || found.file === spec.result)
  if (textProblems.length || !record) {
    problems.push(...(textProblems.length ? textProblems : [`no generated image ${spec.result ?? `of ${screen.label}`} in ${round} to set its text layer over`]).map(line => `${basename(text)}: ${line}`))
    continue
  }
  const withText = join(finalDir, `${screen.label}.with-text.png`)
  const composed = await composeText(browser, { spec, size: screen.size, regions: result.regions, image: join(imageDir, GENERATED_DIR, record.file), repoDir, png: withText })
  for (const line of composed.problems) problems.push(`${basename(text)}: ${line}`)
  for (const line of composed.warnings) console.log(`  ${line}`)
  console.log(relative(process.cwd(), withText))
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
layout reference, not the look. The .png keeps the labels, for the user and the brief. The clean
PNG has no labels, so prompt.md gives each region's label with the place and size given here.

${sections.join('\n\n')}
`)
console.log(relative(process.cwd(), layout))

// The prompt of each size, the text the studio's Prompt section shows for it, under the size to set
// in the image tool, which the prompt leaves out.
const prompt = join(finalDir, 'prompt.md')
writeFileSync(prompt, `# Prompt for ${basename(imageDir)}

From ${basename(roundDir)}, variant ${variant}, by export.mjs: the text the studio shows under Prompt.
Under each clean PNG's name, the > line is for the image tool's own settings, not the prompt. The
paragraphs after it are the prompt: send them to the image model with the clean PNG.

${prompts.join('\n\n')}
`)
console.log(relative(process.cwd(), prompt))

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
