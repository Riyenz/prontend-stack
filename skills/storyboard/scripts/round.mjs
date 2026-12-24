import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { finishMaking, startMaking } from '../../design-loop/scripts/agent-status.mjs'
import { buildRound } from './build.mjs'
import { wantDrafts } from './draft.mjs'

// Builds one storyboard round into Prontend Studio, in one HTML file next to the round folder.
const roundArg = process.argv[2]
if (!roundArg) {
  console.error(`Usage: node ${process.argv[1]} <round folder>, e.g. .storyboard/acme-demo/round-1`)
  process.exit(1)
}
const roundDir = resolve(process.cwd(), roundArg)
if (!existsSync(roundDir)) {
  console.error(`No such folder: ${roundDir}`)
  process.exit(1)
}

// The studio's status bar says the round is being made until the build ends, built or not.
const started = Date.now()
const videoDir = dirname(roundDir)
const round = basename(roundDir)
startMaking(videoDir, round, { total: countShots(roundDir), unit: 'shots' })
process.on('exit', code => code && finishMaking(videoDir, round, { built: false }))
const { blocking, result, htmlFile, bytes, studioWarnings, words } = await buildRound(roundDir)
if (blocking.length) {
  console.error(`Not built:\n  ${blocking.join('\n  ')}`)
  process.exit(1)
}
finishMaking(videoDir, round, { built: true })
const shots = result.screens.length
const runtime = result.board.boards.map(board => `${board.variant} ${Math.round(board.total * 10) / 10} s`).join(', ')
console.log(`${relative(process.cwd(), htmlFile)}  ${Math.round(bytes / 1024)} KB  ${shots} shots (${runtime})  ${result.board.stage}  built in ${((Date.now() - started) / 1000).toFixed(1)} s`)
// The lines nothing says yet get the free draft voice, in the background; the round is then built again with it.
if (wantDrafts(videoDir, round, { again: true })) console.log('  The draft voice is being made in the background. The round is then built again with it, quietly')
// The lengths the shots take from the voice-over, for the frames and the compositions drawn next.
for (const board of result.board.boards.filter(item => item.followsVoice && item.take)) console.log(`  ${board.variant} plays each shot for its line: ${board.labels.map(label => `${result.board.shots[label].id} ${result.board.shots[label].duration} s`).join(', ')}`)
for (const board of result.board.boards.filter(item => item.followsVoice && !item.take && item.draftSubtitles)) console.log(`  ${board.variant} plays each shot for its line in the draft voice, until the voice-over is made: ${board.labels.map(label => `${result.board.shots[label].id} ${result.board.shots[label].duration} s`).join(', ')}`)
for (const line of [...words, ...result.problems, ...result.warnings, ...studioWarnings, ...result.brandNotes]) console.log(`  ${line}`)
if (result.problems.length) console.log(`  ${result.problems.length} problems: verify.mjs fails until they are fixed`)

// The shots in the round's boards, for the status bar: "making round 4 · 6 shots".
function countShots(dir) {
  try {
    return readdirSync(dir).filter(file => file.endsWith('.board.json')).reduce((count, file) => count + (JSON.parse(readFileSync(join(dir, file), 'utf8')).shots?.length ?? 0), 0) || null
  }
  catch { return null }
}
