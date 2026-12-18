import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { approveCaptions, captionsForPage, isCaptionFile, placeInfo, readCaptions, screensFor } from './captions.mjs'
import { withRoundLock } from './studio.mjs'

// Ready to post's Approve and send, as the studio server runs it, or an agent: each place's files into
// final/<place>/, and the captions as approved, --captions, else as captions.json has them, into
// captions.json and final/<place>/caption*.md. A blockout
// Design's screens are rendered there by size, each place taking the sizes it posts (see captions.mjs);
// a storyboard's rendered film, --film, goes to every place. A place's earlier files go first; its
// captions stay, so a later round's files never wipe an approved caption. Then the round is built again,
// quietly, so the page shows the captions approved. The studio sends the agent the message itself.
// With --json each step is a line of JSON for the studio, as design.mjs writes them.
const usage = `Usage: node ${basename(process.argv[1])} <piece folder> --round <round> --variant <variant> [--captions='{"<place>":{"<language>":"<caption>"}}'] [--film <file in final/>] [--json]`
let options
let positionals
try {
  ({ values: options, positionals } = parseArgs({ allowPositionals: true, options: { round: { type: 'string' }, variant: { type: 'string' }, captions: { type: 'string' }, film: { type: 'string' }, json: { type: 'boolean' } } }))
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
const folder = resolve(process.cwd(), positionals[0] ?? '')
const round = options.round ?? ''
const variant = options.variant ?? ''
const roundDir = join(folder, round)
if (!positionals[0] || !round || !variant) fail(usage)
if (!existsSync(roundDir)) fail(`No round ${round} in ${relative(process.cwd(), folder)}.`)
let captions = null
if (options.captions) {
  try { captions = JSON.parse(options.captions) }
  catch { fail('--captions is not JSON.') }
}
const film = options.film ? join(folder, 'final', basename(options.film)) : null
if (film && !existsSync(film)) fail(`No film ${relative(process.cwd(), film)}: render it first.`)

// A place's folder, emptied of what an earlier export left, its captions kept.
function clearPlace(dir) {
  mkdirSync(dir, { recursive: true })
  for (const name of readdirSync(dir)) {
    if (!name.startsWith('.') && !isCaptionFile(name)) rmSync(join(dir, name), { recursive: true, force: true })
  }
}

const saved = {}
const refused = await withRoundLock(folder, round, async () => {
  let screens = null
  let sizes = {}
  if (!film) {
    const { readRound, variantOf } = await import('../../blockout/scripts/screens.mjs')
    screens = (await readRound(roundDir)).filter(screen => variantOf(screen.label) === variant)
    if (!screens.length) return `${round} has no variant ${variant}.`
    if (screens.some(screen => screen.kind !== 'html')) return `${variant} in ${round} is not a Design: export it with export.mjs.`
    sizes = Object.fromEntries(screens.map(screen => [screen.label, screen.size]))
  }
  const places = captions ? Object.keys(captions) : captionsForPage(folder, { sizes, video: Boolean(film) }).places.map(place => place.key)
  let browser = null
  try {
    for (const place of places) {
      const dir = join(folder, 'final', place)
      if (film) {
        say('status', { text: `Saving the film for ${placeInfo(place).title}` })
        clearPlace(dir)
        const name = `${basename(folder)}-${variant}.mp4`
        try { linkSync(film, join(dir, name)) }
        catch { copyFileSync(film, join(dir, name)) }
        saved[place] = [name]
        continue
      }
      const labels = screensFor(place, sizes)
      if (!labels.length) {
        saved[place] = []
        continue
      }
      say('status', { text: `Saving ${labels.length === 1 ? 'the image' : `${labels.length} slides`} for ${placeInfo(place).title}` })
      if (!browser) {
        const { launchChromium } = await import('./chromium.mjs')
        browser = await launchChromium()
      }
      const { exportPages } = await import('../../blockout/scripts/page.mjs')
      clearPlace(dir)
      const done = await exportPages(browser, screens.filter(screen => labels.includes(screen.label)), dir, { zipName: `${variant}.zip` })
      if (done.problems.length) return `Not saved: ${done.problems.join('; ')}`
      saved[place] = [...done.files, ...(done.zip ? [done.zip] : [])]
    }
  }
  finally {
    await browser?.close()
  }
  const approved = captions ?? readCaptions(folder)?.places ?? {}
  try {
    saved.captions = Object.keys(approved).length ? approveCaptions(folder, approved) : []
  }
  catch (error) {
    return `The captions were not saved: ${error.message}`
  }
  return null
})
if (refused) fail(refused)

// The round again, quietly, so a reload shows the captions approved and the files saved.
say('status', { text: 'Saving the captions' })
if (film) {
  const { buildRound } = await import('../../storyboard/scripts/build.mjs')
  await buildRound(roundDir, { quiet: true })
}
else {
  const { spawnSync } = await import('node:child_process')
  const { fileURLToPath } = await import('node:url')
  const built = spawnSync(process.execPath, [fileURLToPath(new URL('../../blockout/scripts/round.mjs', import.meta.url)), roundDir, '--quiet'], { cwd: process.cwd(), encoding: 'utf8' })
  if (built.status !== 0) say('status', { text: `The round did not build again: ${(built.stderr || built.stdout).trim().split('\n').at(-1)}` })
}
const { captions: written, ...places } = saved
const files = Object.fromEntries(Object.entries(places).map(([place, names]) => [place, names.map(name => `final/${place}/${name}`)]))
for (const file of [...Object.values(files).flat(), ...written]) console.error(relative(process.cwd(), join(folder, file)))
say('result', { result: { round, variant, files, captions: written, at: Date.now() }, text: `Saved ${Object.values(files).flat().length} files and ${written.length} captions in ${relative(process.cwd(), join(folder, 'final'))}` })
