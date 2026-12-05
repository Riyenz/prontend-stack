import { existsSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { generatedFor } from '../../blockout/scripts/generated.mjs'
import { screenPage } from '../../blockout/scripts/screens.mjs'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { writeStudioRound } from '../../design-loop/scripts/studio.mjs'
import { analyseRound } from './analyse.mjs'

// Builds one storyboard round into Prontend Studio: every shot's frame, the timeline, the animatic,
// the script and each shot's prompts, in one HTML file next to the round folder.
const roundArg = process.argv[2]
if (!roundArg) {
  console.error(`Usage: node ${process.argv[1]} <round folder>, e.g. .storyboard/clocktap-demo/round-1`)
  process.exit(1)
}
const roundDir = resolve(process.cwd(), roundArg)
if (!existsSync(roundDir)) {
  console.error(`No such folder: ${roundDir}`)
  process.exit(1)
}

const started = Date.now()
const browser = await launchChromium()
const result = await analyseRound(roundDir, browser)
await browser.close()
// A round with a broken board or frame is not built; rule breaks build, and verify.mjs fails on them.
const blocking = result.problems.filter(line => /not valid JSON|no shots|no <variant>|belongs to no shot|has no frame, while|no "Output|there is none|is not an object|needs an id|needs a duration|is used twice|not a valid SVG|no viewBox/.test(line))
if (blocking.length) {
  console.error(`Not built:\n  ${blocking.join('\n  ')}`)
  process.exit(1)
}

const videoDir = dirname(roundDir)
const workRoot = dirname(videoDir)
if (basename(workRoot) === '.storyboard' && !existsSync(join(workRoot, '.gitignore'))) writeFileSync(join(workRoot, '.gitignore'), '*\n')
// Notes name the video folder from the folder that holds .storyboard, the repo root.
const repoDir = basename(workRoot) === '.storyboard' ? dirname(workRoot) : process.cwd()
const folder = relative(repoDir, videoDir).split(sep).join('/')
const round = basename(roundDir)
const canvas = Object.fromEntries(result.screens.map(screen => [screen.label, result.size]))
const prompts = Object.fromEntries(result.screens.map(screen => [screen.label, { text: result.shots[screen.label].prompts.start ?? '', size: result.board.size }]))
// Generate still is blockout's Generate: the clean frame and its start-frame prompt to an image model.
const generated = result.stage === 'concepts' ? null : generatedFor(videoDir, round)
const { htmlFile, bytes, warnings: studioWarnings = [] } = writeStudioRound({ designDir: videoDir, round, folder, screen: screenPage(result.screens), canvas, prompts, generated, board: result.board })

const shots = result.screens.length
const runtime = result.board.boards.map(board => `${board.variant} ${Math.round(board.total * 10) / 10} s`).join(', ')
console.log(`${relative(process.cwd(), htmlFile)}  ${Math.round(bytes / 1024)} KB  ${shots} shots (${runtime})  ${result.board.stage}  built in ${((Date.now() - started) / 1000).toFixed(1)} s`)
for (const line of [...result.problems, ...result.warnings, ...studioWarnings]) console.log(`  ${line}`)
if (result.problems.length) console.log(`  ${result.problems.length} problems: verify.mjs fails until they are fixed`)
