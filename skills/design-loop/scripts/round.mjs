import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { finishMaking, startMaking } from './agent-status.mjs'
import { brandLines } from './brand-file.mjs'
import { forgetNow, frozenScreen, isImprove, NOW, readImprove, saveScreen } from './improve.mjs'
import { inlineSite } from './inline.mjs'
import { writeStudioRound } from './studio.mjs'

const LAB_CONFIG = '.claude/skills/design-lab/lab.json'

const roundArg = process.argv[2]
const again = process.argv.includes('--again')
if (!roundArg) {
  console.error(`Usage: node ${process.argv[1]} <round folder>, e.g. .design-lab/settings/round-1, or <screen>/now [--again] in Improve mode`)
  process.exit(1)
}
const roundDir = resolve(process.cwd(), roundArg)
if (!existsSync(roundDir)) {
  console.error(`No such folder: ${roundDir}`)
  process.exit(1)
}

function findRepoRoot(from) {
  let dir = from
  while (dir !== dirname(dir)) {
    if (existsSync(join(dir, LAB_CONFIG))) return dir
    dir = dirname(dir)
  }
  return null
}

const repoDir = findRepoRoot(roundDir)
if (!repoDir) {
  console.error(`No ${LAB_CONFIG} above ${roundDir}. Run the create-design-lab skill in this repo first.`)
  process.exit(1)
}
const lab = JSON.parse(readFileSync(join(repoDir, LAB_CONFIG), 'utf8'))

const designDir = dirname(roundDir)
const workRoot = dirname(designDir)
if (basename(workRoot) === '.design-lab' && !existsSync(join(workRoot, '.gitignore'))) {
  writeFileSync(join(workRoot, '.gitignore'), '*\n')
}

const round = basename(roundDir)
// Improve mode: brief.md says `Mode: improve`. now/ is Now, the screen as it is today, built once and kept
// frozen in now/render/, so every round compares with where the loop began; --again builds it again from
// the code as it is.
const improve = isImprove(designDir)
if (round === NOW && !improve) {
  console.error(`${relative(process.cwd(), join(designDir, 'brief.md'))} has no "Mode: improve" line. ${NOW}/ is the screen as it is today, for Improve mode only: add the line, or build the concepts.`)
  process.exit(1)
}
if (round === NOW && again) forgetNow(designDir)
const frozen = round === NOW ? frozenScreen(designDir) : null
const buildDir = join(designDir, '.build', round)
const distDir = join(buildDir, 'dist')
const logFile = join(buildDir, 'build.log')
rmSync(distDir, { recursive: true, force: true })
mkdirSync(buildDir, { recursive: true })

const command = lab.build
  .replaceAll('{round}', JSON.stringify(roundDir))
  .replaceAll('{dist}', JSON.stringify(distDir))
  .replaceAll('{build}', JSON.stringify(buildDir))

// The studio's status bar says the round is being made until the build ends, built or not.
const started = Date.now()
startMaking(designDir, round)
process.on('exit', code => code && finishMaking(designDir, round, { built: false }))
if (!frozen) try {
  const output = execSync(`${command} 2>&1`, { cwd: repoDir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  writeFileSync(logFile, output)
}
catch (error) {
  writeFileSync(logFile, String(error.stdout ?? error))
  const lines = String(error.stdout ?? error).split('\n')
  const errors = lines.filter(line => /error/i.test(line)).slice(0, 15)
  console.error(`Lab build failed. Log: ${relative(process.cwd(), logFile)}`)
  console.error((errors.length ? errors : lines.slice(-25)).join('\n'))
  process.exit(1)
}
const built = Date.now()

if (!frozen && !existsSync(join(distDir, 'index.html'))) {
  console.error(`The lab build wrote no ${relative(process.cwd(), join(distDir, 'index.html'))}. Check ${LAB_CONFIG}.`)
  process.exit(1)
}

const publicDir = lab.public ? join(repoDir, lab.public) : undefined
const { html: screen, leftovers, inlinedAssets } = frozen ? { html: frozen.html, leftovers: [], inlinedAssets: [] } : await inlineSite(distDir, { publicDir })
if (leftovers.length) {
  console.warn(`Not inlined (the lab must bundle into one script and one stylesheet): ${leftovers.join(', ')}`)
}
if (round === NOW && !frozen) saveScreen(designDir, screen)

const folder = relative(repoDir, designDir).split(sep).join('/')
// A round with one variant left is at Final, which the studio sees from the variants the lab sends.
const { improve: improveData = null, nowShots = null, problems: improveProblems = [] } = improve ? readImprove(designDir, round) : {}
const step = round === 'concepts' ? 'concepts' : round === NOW ? 'review' : 'rounds'
const { htmlFile, bytes, warnings } = writeStudioRound({ designDir, repo: repoDir, round, folder, screen, step, improve: improveData, nowShots })
finishMaking(designDir, round, { built: true })

const megabytes = (bytes / 1024 / 1024).toFixed(2)
const images = inlinedAssets.length ? `, ${inlinedAssets.length} files inlined` : ''
const how = frozen ? `Now frozen since ${frozen.built ?? 'its first build'}, from the page as it was then; --again builds it from the code as it is` : `lab ${((built - started) / 1000).toFixed(1)} s`
console.log(`${relative(process.cwd(), htmlFile)}  ${megabytes} MB  built in ${((Date.now() - started) / 1000).toFixed(1)} s (${how})${images}`)
for (const line of [...warnings, ...improveProblems, ...brandLines(designDir)]) console.log(`  ${line}`)
