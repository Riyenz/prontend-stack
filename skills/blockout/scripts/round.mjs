import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { finishMaking, makingProgress, startMaking } from '../../design-loop/scripts/agent-status.mjs'
import { brandLines } from '../../design-loop/scripts/brand-file.mjs'
import { captionsGap } from '../../design-loop/scripts/captions.mjs'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { writeStudioRound } from '../../design-loop/scripts/studio.mjs'
import { generatedFor } from './generated.mjs'
import { renderPage } from './page.mjs'
import { promptFor, readReferences, shape } from './prompt.mjs'
import { renderSvg } from './render.mjs'
import { mediumCheck, photoInGraphic, readColours, readKind, readRound, screenPage, variantOf } from './screens.mjs'
import { textWarnings } from './text.mjs'

// --quiet builds the round for a tab that already shows it, as after an edit in the studio: no open tab
// moves, and the status bar says nothing of a build.
const quiet = process.argv.includes('--quiet')
const roundArg = process.argv.slice(2).find(arg => !arg.startsWith('--'))
if (!roundArg) {
  console.error(`Usage: node ${process.argv[1]} <round folder> [--quiet], e.g. .blockout/clock-in-post/round-1`)
  process.exit(1)
}
const roundDir = resolve(process.cwd(), roundArg)
if (!existsSync(roundDir)) {
  console.error(`No such folder: ${roundDir}`)
  process.exit(1)
}

// The studio's status bar says the round is being made, image by image, until the build ends.
const started = Date.now()
if (!quiet) {
  startMaking(dirname(roundDir), basename(roundDir), { unit: 'images' })
  process.on('exit', code => code && finishMaking(dirname(roundDir), basename(roundDir), { built: false }))
}
const screens = await readRound(roundDir)
if (!screens.length) {
  console.error(`No .svg, .scene.json or .html files in ${relative(process.cwd(), roundDir)}. Each variant is one .scene.json, SVG or .html file, as the Medium line of brief.md says.`)
  process.exit(1)
}
const checked = mediumCheck(roundDir, screens)
const medium = checked.problem ?? checked.warning
for (const screen of screens) {
  if (!screen.problems.length && !screen.size) screen.problems.push(screen.kind === 'html' ? 'the page has no size' : 'no viewBox, so no size')
}
const broken = screens.filter(screen => screen.problems.length)
if (broken.length) {
  console.error(`Not built:\n${broken.flatMap(screen => screen.problems.map(line => `  ${basename(screen.source)}: ${line}`)).join('\n')}${medium ? `\n  ${medium}` : ''}`)
  process.exit(1)
}

const imageDir = dirname(roundDir)
const workRoot = dirname(imageDir)
if (basename(workRoot) === '.blockout' && !existsSync(join(workRoot, '.gitignore'))) {
  writeFileSync(join(workRoot, '.gitignore'), '*\n')
}
// Notes name the image folder from the folder that holds .blockout, the repo root.
const repoDir = basename(workRoot) === '.blockout' ? dirname(workRoot) : process.cwd()
const folder = relative(repoDir, imageDir).split(sep).join('/')
const round = basename(roundDir)
const canvas = Object.fromEntries(screens.map(screen => [screen.label, screen.size]))
const kind = readKind(imageDir)
const design = screens.every(screen => screen.kind === 'html')
// What the studio needs of the kind: which one brief.md picks, for the concepts' kind switch, and for a
// Design the brief's colours, for its Background swatches.
const mediumInfo = { kind: kind?.kind ?? null, design, colours: design ? readColours(imageDir) : [] }
// A Design's variants can go to Ready to post, so its captions come with them. The studio's own quiet
// builds go on, and print what is missing.
const gap = captionsGap(imageDir, { step: round === 'concepts' ? 'concepts' : 'rounds', design, sizes: canvas, name: folder })
if (gap.length && !quiet) {
  console.error(`Not built:\n  ${gap.join('\n  ')}`)
  process.exit(1)
}
const browser = await launchChromium()
let prompts = null
let generated = null
const svgRegions = {}
if (design) {
  // A Design is the final image: each page drawn at its exact size into <round>-shots/, nothing to prompt
  // or generate.
  const shotsDir = join(imageDir, `${round}-shots`)
  mkdirSync(shotsDir, { recursive: true })
  for (const [index, screen] of screens.entries()) {
    if (!quiet) makingProgress(imageDir, index, screens.length)
    const found = await renderPage(browser, screen, { png: join(shotsDir, `${screen.label}.png`) })
    screen.warnings.push(...new Set([...screen.pageProblems, ...found.problems, ...found.warnings, ...found.requests.map(request => `network: ${request}`)]))
  }
}
else {
  // Each screen's prompt for the image model, from its regions as export.mjs reads them, the size to
  // set in the image tool, which the studio shows beside the prompt, and the images from studio notes
  // that brief.md's References line sends after the clean PNG.
  prompts = {}
  for (const [index, screen] of screens.entries()) {
    if (!quiet) makingProgress(imageDir, index, screens.length)
    const { regions } = await renderSvg(browser, screen)
    if (screen.kind === 'svg') svgRegions[screen.label] = regions
    const references = readReferences(imageDir, variantOf(screen.label)).map(file => ({ kind: 'note', file }))
    prompts[screen.label] = { text: promptFor(imageDir, variantOf(screen.label), screen, regions), size: shape(screen.size), ...(references.length ? { references } : {}) }
  }
  // The images Generate made from this round, and the text layers set over them, so the studio shows
  // them with no server.
  generated = generatedFor(imageDir, round, { canvas, prompts })
}
await browser.close()
// The round's step: the concepts, a text layer over a result, a picture to use, variants to pick between,
// or one alone.
const variants = new Set(screens.map(screen => variantOf(screen.label))).size
const step = round === 'concepts' ? 'concepts' : generated && Object.keys(generated.texts).length ? 'text' : generated?.results.length ? 'picture' : variants > 1 ? 'rounds' : 'alone'
const { htmlFile, bytes, warnings } = writeStudioRound({ designDir: imageDir, repo: repoDir, round, folder, screen: screenPage(screens), step, canvas, prompts, generated, medium: mediumInfo, quiet })
if (!quiet) finishMaking(imageDir, round, { built: true })

const kilobytes = Math.round(bytes / 1024)
console.log(`${relative(process.cwd(), htmlFile)}  ${kilobytes} KB  ${screens.length} screens  built in ${((Date.now() - started) / 1000).toFixed(1)} s`)
for (const screen of screens.filter(screen => screen.ms)) console.log(`  ${basename(screen.source)}: rendered in ${(screen.ms.render / 1000).toFixed(1)} s, regions read in ${(screen.ms.regions / 1000).toFixed(1)} s`)
for (const screen of screens) {
  for (const line of screen.warnings) console.log(`  ${basename(screen.source)}: ${line}`)
}
for (const line of [...gap, ...warnings, ...textWarnings(imageDir, round)]) console.log(`  ${line}`)
if (medium) console.log(`  ${medium}`)
// A Graphic that asks for a photo, or holds one: verify.mjs fails on it.
for (const line of design ? [] : photoInGraphic(roundDir, screens, svgRegions)) console.log(`  ${line}`)
// What the repo's brand file gives, and the user's rules to go through before they see the round.
for (const line of brandLines(imageDir)) console.log(`  ${line}`)
