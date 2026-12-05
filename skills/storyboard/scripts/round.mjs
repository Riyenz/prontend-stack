import { existsSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { buildRound } from './build.mjs'

// Builds one storyboard round into Prontend Studio, in one HTML file next to the round folder.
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
const { blocking, result, htmlFile, bytes, studioWarnings } = await buildRound(roundDir)
if (blocking.length) {
  console.error(`Not built:\n  ${blocking.join('\n  ')}`)
  process.exit(1)
}
const shots = result.screens.length
const runtime = result.board.boards.map(board => `${board.variant} ${Math.round(board.total * 10) / 10} s`).join(', ')
console.log(`${relative(process.cwd(), htmlFile)}  ${Math.round(bytes / 1024)} KB  ${shots} shots (${runtime})  ${result.board.stage}  built in ${((Date.now() - started) / 1000).toFixed(1)} s`)
for (const line of [...result.problems, ...result.warnings, ...studioWarnings]) console.log(`  ${line}`)
if (result.problems.length) console.log(`  ${result.problems.length} problems: verify.mjs fails until they are fixed`)
