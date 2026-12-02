import { existsSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { writeStudioRound } from '../../design-loop/scripts/studio.mjs'
import { readScreens, screenPage } from './screens.mjs'

const roundArg = process.argv[2]
if (!roundArg) {
  console.error(`Usage: node ${process.argv[1]} <round folder>, e.g. .blockout/clock-in-post/round-1`)
  process.exit(1)
}
const roundDir = resolve(process.cwd(), roundArg)
if (!existsSync(roundDir)) {
  console.error(`No such folder: ${roundDir}`)
  process.exit(1)
}

const started = Date.now()
const screens = readScreens(roundDir)
if (!screens.length) {
  console.error(`No .svg files in ${relative(process.cwd(), roundDir)}. Each variant is one SVG file.`)
  process.exit(1)
}
const unsized = screens.filter(screen => !screen.size)
if (unsized.length) {
  console.error(`No viewBox, so no size, in: ${unsized.map(screen => basename(screen.file)).join(', ')}`)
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
const { htmlFile, bytes } = writeStudioRound({ designDir: imageDir, round, folder, screen: screenPage(screens), canvas })

const kilobytes = Math.round(bytes / 1024)
console.log(`${relative(process.cwd(), htmlFile)}  ${kilobytes} KB  ${screens.length} screens  built in ${((Date.now() - started) / 1000).toFixed(1)} s`)
