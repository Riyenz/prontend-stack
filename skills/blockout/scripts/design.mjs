import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { parentRound } from '../../design-loop/scripts/changes.mjs'
import { withRoundLock } from '../../design-loop/scripts/studio.mjs'
import { backgroundOf, exportPages, setBackground, setWords, wordsOf } from './page.mjs'
import { readRound, variantOf } from './screens.mjs'

// What the studio changes in a Design by itself, through the studio server: the words of one region, the
// background of one screen, and Export. An edit writes the page in the round on screen, builds the round
// again quietly, so its shot and the studio show it, and keeps a line in the round's changes.json, so
// the agent sees it. Export renders every screen of a variant to final/, and a zip of them when there
// are several. With --json each step is a line of JSON for the studio, as generate.mjs writes them.
const usage = `Usage: node ${basename(process.argv[1])} <image folder> --round <round> (--label <label> --words <region> --html=<words> | --label <label> --background <#RRGGBB> | --export <variant>) [--json]`
let options
let positionals
try {
  ({ values: options, positionals } = parseArgs({ allowPositionals: true, options: { round: { type: 'string' }, label: { type: 'string' }, words: { type: 'string' }, html: { type: 'string' }, background: { type: 'string' }, export: { type: 'string' }, json: { type: 'boolean' } } }))
}
catch (error) {
  console.error(`${error.message}\n${usage}`)
  process.exit(1)
}
const say = (type, payload) => {
  if (options.json) console.log(JSON.stringify({ type, ...payload }))
  else if (payload.text) console.log(payload.text)
}
const fail = (text) => {
  if (options.json) say('error', { text })
  else console.error(text)
  process.exit(1)
}

const imageDir = resolve(process.cwd(), positionals[0] ?? '')
const round = options.round ? (/^\d+$/.test(options.round) ? `round-${options.round}` : options.round) : ''
const roundDir = join(imageDir, round)
if (!positionals[0] || !round || !existsSync(roundDir)) fail(positionals[0] && round ? `No round ${round} in ${relative(process.cwd(), imageDir)}.` : usage)

if (options.export) {
  const variant = options.export
  const screens = (await readRound(roundDir)).filter(screen => variantOf(screen.label) === variant)
  if (!screens.length) fail(`${round} has no variant ${variant}.`)
  if (screens.some(screen => screen.kind !== 'html')) fail(`${variant} in ${round} is not a Design. Export a blockout with export.mjs.`)
  say('status', { text: `Rendering ${screens.length === 1 ? 'the image' : `${screens.length} screens`}` })
  const { launchChromium } = await import('../../design-loop/scripts/chromium.mjs')
  const browser = await launchChromium()
  const { files, zip, problems } = await exportPages(browser, screens, join(imageDir, 'final'), { zipName: `${variant}.zip` })
  await browser.close()
  if (problems.length) fail(`Not exported: ${problems.join('; ')}`)
  const file = zip ?? files[0]
  for (const name of [...files, ...(zip ? [zip] : [])]) console.error(relative(process.cwd(), join(imageDir, 'final', name)))
  say('result', { result: { file, files, round, variant }, text: `Exported ${files.length === 1 ? files[0] : `${files.length} screens in ${zip}`}` })
  process.exit(0)
}

const label = options.label ?? ''
const pageFile = join(roundDir, `${label}.html`)
if (!label || !existsSync(pageFile)) fail(`${round} has no page ${label}.html.`)
const [variant, screen = 'Default'] = label.split('--')
const plain = html => String(html ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

if (!options.words && !options.background) fail(usage)
// The lock is let go before any exit: a refusal comes back from it as the words to fail with.
const refused = await withRoundLock(imageDir, round, async () => {
  const html = readFileSync(pageFile, 'utf8')
  let changed
  let note
  try {
    if (options.words) {
      const before = plain(wordsOf(html, options.words))
      changed = setWords(html, options.words, options.html ?? '')
      note = `Words of ${options.words}: “${before}” → “${plain(wordsOf(changed, options.words))}”`
      say('status', { text: `Saving the words of ${options.words}` })
    }
    else {
      const before = backgroundOf(html)
      changed = setBackground(html, options.background)
      note = `Background: ${before} → ${options.background.toUpperCase()}`
      say('status', { text: 'Saving the background' })
    }
  }
  catch (error) {
    return error.message
  }
  if (changed === html) {
    say('done', { text: 'No change' })
    return null
  }
  // The edit goes into changes.json before the build, so the round the studio reloads lists it.
  const changesFile = join(roundDir, 'changes.json')
  const changesBefore = existsSync(changesFile) ? readFileSync(changesFile, 'utf8') : null
  writeFileSync(pageFile, changed)
  keepEdit({ pin: 'edit', variant, screen, note, status: 'applied', change: 'Edited in the studio', box: null })
  // The round again, quietly: its shots, and the page the studio holds, so a reload shows the edit.
  const built = spawnSync(process.execPath, [fileURLToPath(new URL('./round.mjs', import.meta.url)), roundDir, '--quiet'], { cwd: process.cwd(), encoding: 'utf8' })
  if (built.status !== 0) {
    writeFileSync(pageFile, html)
    if (changesBefore === null) rmSync(changesFile, { force: true })
    else writeFileSync(changesFile, changesBefore)
    return `The page did not build with the change, so it is as it was: ${(built.stderr || built.stdout).trim().split('\n').slice(-2).join(' ')}`
  }
  say('done', { text: 'Saved', edit: note })
  return null
})
if (refused) fail(refused)

// The edit as a line of the round's changes.json, with what the agent wrote there kept.
function keepEdit(entry) {
  const file = join(roundDir, 'changes.json')
  let data = null
  try { data = JSON.parse(readFileSync(file, 'utf8')) }
  catch {}
  if (!data || typeof data !== 'object' || (data.round && data.round !== round)) data = { round, from: parentRound(roundDir) }
  data.round = round
  data.notes = [...(Array.isArray(data.notes) ? data.notes : []), entry]
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
}
