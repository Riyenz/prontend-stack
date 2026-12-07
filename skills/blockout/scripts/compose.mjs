import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { GENERATED_DIR, readBuiltRound, readRecords } from './generated.mjs'
import { renderSvg } from './render.mjs'
import { checkFile, composedFile, composeText, readTextLayer, textFile } from './text.mjs'

// Sets the text layer of one screen of a built blockout round, <round>/<label>.text.json, over a result
// the image model drew from it, at the image's exact size, and checks it: each text fits its region and
// its line count, reads at 4.5:1 against the pixels under it (3:1 above 24 px), sits on a calm area,
// and each logo exists and keeps its shape. Saves <round>-shots/<label>.text.png and, for the studio's
// Text and logo step, what the check found as <label>.text.check.json beside it; prints one line per
// layer and one per problem, and exits 1 on a problem. The result is the one --result names, else the
// one the text file names, else the newest; it is written into the text file, so the studio and Final
// set the text over the same image.

const usage = `Usage: node ${basename(process.argv[1])} <image folder> --round <n> --variant <name> [--screen <name>] [--result <n>]
  e.g. node compose.mjs .blockout/holiday-cutoff --round 3 --variant B-closer`

const { values: options, positionals } = (() => {
  try {
    return parseArgs({ allowPositionals: true, options: { round: { type: 'string' }, variant: { type: 'string' }, screen: { type: 'string' }, result: { type: 'string' } } })
  }
  catch (error) {
    console.error(`${error.message}\n${usage}`)
    process.exit(1)
  }
})()
function fail(text) {
  console.error(text)
  process.exit(1)
}

const [folderArg] = positionals
if (!folderArg || !options.round || !options.variant) fail(usage)
const started = Date.now()
const imageDir = resolve(process.cwd(), folderArg)
const round = /^\d+$/.test(options.round) ? `round-${options.round}` : options.round
const label = options.screen ? `${options.variant}--${options.screen}` : options.variant
const show = file => relative(process.cwd(), file)

const htmlFile = join(imageDir, `${round}.html`)
const built = readBuiltRound(htmlFile)
if (!built) fail(`No built blockout round at ${show(htmlFile)}. Build it with round.mjs first.`)
if (!built.svgs[label]) fail(`${round} has no screen ${label}. Its screens: ${Object.keys(built.svgs).join(', ')}`)
const file = textFile(join(imageDir, round), label)
if (!existsSync(file)) fail(`No text file at ${show(file)}. Write it first: one layer for each headline, caption, call to action and logo, each in its region.`)
const { spec, problems: specProblems } = readTextLayer(file)
if (specProblems.length) fail(`Not composed. Fix ${basename(file)}:\n  ${specProblems.join('\n  ')}`)

// The result to set the text over.
const records = readRecords(imageDir, round).filter(record => record.label === label)
if (!records.length) fail(`No generated image of ${label} in ${round} to set the text over. Generate one first.`)
const wanted = options.result ? `${round}-${label}-${options.result}.png` : spec.result
const record = wanted ? records.find(found => found.file === wanted) : records[0]
if (!record) fail(`${round} has no generated image ${wanted} of ${label}. It has ${records.map(found => found.file).join(', ')}.`)
if (spec.result !== record.file) {
  const raw = JSON.parse(readFileSync(file, 'utf8'))
  const rest = Object.entries(raw).filter(([key]) => key !== 'result')
  writeFileSync(file, `${JSON.stringify({ result: record.file, ...Object.fromEntries(rest) }, null, 2)}\n`)
}

// The blockout's regions, from the round file as the studio shows it.
const workRoot = dirname(imageDir)
const repoDir = basename(workRoot) === '.blockout' ? dirname(workRoot) : process.cwd()
const size = built.canvas[label]
const scratch = mkdtempSync(join(tmpdir(), 'blockout-compose-'))
const svgFile = join(scratch, `${label}.svg`)
writeFileSync(svgFile, built.svgs[label])
const browser = await launchChromium()
const { regions } = await renderSvg(browser, { size, file: svgFile, kind: 'scene' })
rmSync(scratch, { recursive: true, force: true })
const png = composedFile(imageDir, round, label)
mkdirSync(dirname(png), { recursive: true })
const composed = await composeText(browser, { spec, size, regions, image: join(imageDir, GENERATED_DIR, record.file), repoDir, png })
await browser.close()
// What the check found, for the studio's Text and logo step, beside the composed image.
writeFileSync(checkFile(imageDir, round, label), `${JSON.stringify({ result: record.file, checks: composed.checks, problems: composed.problems, warnings: composed.warnings }, null, 2)}\n`)

console.log(`${show(png)}  ${size.join(' × ')}  over ${GENERATED_DIR}/${record.file}  in ${((Date.now() - started) / 1000).toFixed(1)} s`)
for (const line of [...composed.lines, ...composed.warnings, ...composed.problems]) console.log(`  ${line}`)
if (composed.problems.length) {
  console.error(`Not ready: fix ${composed.problems.length === 1 ? 'the problem' : `the ${composed.problems.length} problems`} above in ${show(file)}, then compose again.`)
  process.exit(1)
}
