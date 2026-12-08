import { existsSync, mkdirSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { blockNetwork } from '../../blockout/scripts/render.mjs'
import { findChangedAreas, parentRound, saveAreas } from '../../design-loop/scripts/changes.mjs'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { repackChanges } from '../../design-loop/scripts/studio.mjs'
import { analyseRound } from './analyse.mjs'
import { readBuiltBoard } from './build.mjs'
import { shotPngs } from './frames.mjs'
import { motionUrls } from './motion.mjs'

// Checks a built storyboard round before the user sees it. The boards, frames and prompts keep the
// rules board.mjs and blockout hold them to; each frame is saved as a PNG with its marks and a clean
// one, in <round>-shots/; then the studio is driven: every shot shows in the timeline, the shot panel
// and the script, a pin on every region names it, the animatic plays and stops, and each motion
// graphics composition loads with its timeline, so the animatic can play it. It exits 1 on
// each problem it prints, and prints the timing:, copy:, prompt: and layout: lines to fix as well.

const htmlArg = process.argv[2]
if (!htmlArg) {
  console.error(`Usage: node ${process.argv[1]} <round html or folder>, e.g. .storyboard/clocktap-demo/round-2.html`)
  process.exit(1)
}
const roundDir = resolve(process.cwd(), htmlArg).replace(/\.html$/, '')
const htmlFile = `${roundDir}.html`
const videoDir = dirname(roundDir)
if (!existsSync(htmlFile) || !existsSync(roundDir)) {
  console.error(`Build the round first: no ${relative(process.cwd(), existsSync(htmlFile) ? roundDir : htmlFile)}`)
  process.exit(1)
}
const shotsDir = join(videoDir, `${basename(roundDir)}-shots`)
const workDir = join(videoDir, '.build', basename(roundDir))
mkdirSync(shotsDir, { recursive: true })
mkdirSync(workDir, { recursive: true })

const browser = await launchChromium()
const result = await analyseRound(roundDir, browser)
const problems = [...result.problems]
const warnings = [...result.warnings]
for (const screen of result.screens) {
  const shot = result.shots[screen.label]
  await shotPngs(browser, { ...screen, overlay: shot.overlay }, result.size, { workDir, board: join(shotsDir, `${screen.label}.png`), clean: join(shotsDir, `${screen.label}.clean.png`) })
}

// Each frame against the same shot in the round this one came from, with its labels and without the
// marks, whose timecodes move whenever a shot before changes length. Both rounds are drawn now, so
// only what the round changed shows. The boxes go into changes.json and the built file.
let changesLine = null
const from = parentRound(roundDir)
if (from) {
  const shotName = ({ label }) => `${label}.png`
  const frames = async (dir, screens) => {
    mkdirSync(dir, { recursive: true })
    for (const screen of screens) await shotPngs(browser, { ...screen, overlay: '' }, result.size, { workDir, board: join(dir, shotName(screen)) })
  }
  const parentShotsDir = join(videoDir, '.build', from, 'shots')
  const thisShotsDir = join(workDir, 'shots')
  await frames(parentShotsDir, (await analyseRound(join(videoDir, from), browser)).screens)
  await frames(thisShotsDir, result.screens)
  const taken = result.screens.map(({ label }) => ({ label, device: 'image', file: join(thisShotsDir, shotName({ label })) }))
  const areas = await findChangedAreas(browser, { shots: taken, parentShotsDir, shotName })
  saveAreas(roundDir, from, areas)
  const packed = repackChanges(videoDir, basename(roundDir))
  const changed = Object.entries(areas).filter(([, { image }]) => image.length).map(([label, { image }]) => `${label} (${image[0].why ?? `${image.length} ${image.length === 1 ? 'area' : 'areas'}`})`)
  changesLine = `changes since ${from}: ${changed.join(', ') || 'none'}${packed ? '' : `. ${basename(htmlFile)} is older than Show changes; build it again with round.mjs`}`
}

// The studio.
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
const fileUrl = pathToFileURL(htmlFile).href
// The round file, and the clips, takes of the voice-over and their cuts, old stills, and a cast look
// with no thumbnail packed in, it shows from beside it: they are too big to pack in. Motion graphics
// load their kit, GSAP and fonts from motion/.
const built = readBuiltBoard(htmlFile)
const media = [
  ...Object.values(built?.shots ?? {}).flatMap(shot => [...(shot.clips ?? []).map(clip => clip.src), shot.voice?.src, shot.oldPicture?.src]),
  ...(built?.boards ?? []).flatMap(board => (board.takes ?? []).flatMap(take => [take.src, ...Object.values(take.lines).map(line => line.src)])),
  ...(built?.cast ?? []).flatMap(person => person.options.filter(option => !option.thumb).map(option => option.src)),
].filter(Boolean)
const studioRequests = await blockNetwork(context, [fileUrl, ...media.map(src => pathToFileURL(join(videoDir, src)).href), ...motionUrls(result.folders)])
const page = await context.newPage()
// A GL driver's performance note is the headless browser reading the live 3D canvas back to show
// it, not a fault in the studio.
page.on('console', (message) => {
  if (/^\[\.WebGL-[^\]]*\]GL Driver Message/.test(message.text())) return
  if (message.type() === 'error' || message.type() === 'warning') problems.push(`studio: console.${message.type()}: ${message.text().slice(0, 300)}`)
})
page.on('pageerror', error => problems.push(`studio: page error: ${error.message.slice(0, 300)}`))
await page.goto(`${fileUrl}#b=board`)
let ready = true
try {
  await page.waitForSelector('body[data-ready="true"]', { timeout: 20000 })
}
catch {
  ready = false
  problems.push('studio: the round never loaded (rebuild it with round.mjs)')
}
const settle = () => page.evaluate(() => new Promise((done) => {
  const screenWindow = document.getElementById('screen').contentWindow
  screenWindow.addEventListener('message', function onPing(event) {
    if (event.data !== 'verify:settle') return
    screenWindow.removeEventListener('message', onPing)
    done()
  })
  screenWindow.postMessage('verify:settle', '*')
}))

let pinned = 0
for (const label of ready ? Object.keys(result.shots) : []) {
  const shot = result.shots[label]
  const say = line => problems.push(`${label}: studio: ${line}`)
  const block = page.locator(`.board-block[data-shot="${label}"]`)
  if (!await block.count()) {
    say('no block on the timeline')
    continue
  }
  await block.click()
  await settle()
  if (await page.evaluate(() => document.body.dataset.variant) !== label) say('a click on its block did not show it')
  const count = (await page.locator('.board-count').textContent()).trim()
  if (!count.startsWith(`Shot ${shot.n} of `)) say(`the shot panel shows "${count}"`)
  // A pin on every region names it.
  const box = await page.locator('#screen').boundingBox()
  const scale = box.width / result.size[0]
  if (await page.evaluate(() => document.body.dataset.annotate) !== 'true') await page.keyboard.press('c')
  for (const region of shot.regions.filter(item => item.point)) {
    await page.mouse.click(box.x + region.point[0] * scale, box.y + region.point[1] * scale)
    try {
      await page.locator('#note-text').waitFor({ timeout: 3000 })
    }
    catch {
      say(`a click meant for #${region.id} opened no note`)
      continue
    }
    const named = (await page.locator('#note-target').textContent()).trim()
    if (!named.startsWith(`#${region.id}`)) say(`a pin meant for #${region.id} names ${named || 'nothing'}`)
    else pinned++
    await page.keyboard.press('Escape')
  }
  await page.keyboard.press('Escape')
}

if (ready) {
  // The animatic plays from the start, moves the playhead and stops on Esc.
  const first = Object.keys(result.shots)[0]
  await page.locator(`.board-block[data-shot="${first}"]`).click()
  await page.keyboard.press('Space')
  await page.waitForTimeout(700)
  const played = await page.evaluate(() => ({ playing: document.body.dataset.playing, time: document.getElementById('board-time')?.textContent }))
  if (played.playing !== 'true') problems.push('studio: Space did not play the animatic')
  if (played.time?.startsWith('0:00 /')) problems.push(`studio: the playhead did not move: ${played.time}`)
  await page.keyboard.press('Escape')
  if (await page.evaluate(() => document.body.dataset.playing) === 'true') problems.push('studio: Esc did not stop the animatic')
  // Each 3D set draws live, at the end of its camera move, for the animatic.
  const sets = Object.keys(result.shots).filter(label => result.shots[label].set)
  const loaded = sets.length && await page.waitForFunction(() => typeof window.boardLive === 'function', null, { timeout: 10000 }).then(() => true, () => false)
  if (sets.length && !loaded) problems.push('studio: the 3D sets did not load, so the animatic moves their frames flat')
  for (const label of loaded ? sets : []) {
    const failed = await page.evaluate(async (label) => {
      const shot = BOARD.shots[label]
      try {
        await live().draw(label, liveInput(shot), { kind: shot.moveKind, speed: shot.moveSpeed, t: 1 })
        return null
      }
      catch (error) {
        return String(error?.message ?? error)
      }
    }, label)
    if (failed) problems.push(`${label}: studio: its 3D set does not draw live: ${failed}`)
  }
  // Each composition loads in the studio with its timeline, which the animatic seeks.
  const compositions = Object.keys(result.shots).filter(label => result.shots[label].composition)
  const unplayable = compositions.length ? await page.evaluate(async (labels) => {
    for (const board of BOARD.boards) prepareMotion(board)
    const ready = label => motionGroups.get(label)?.ready
    for (const deadline = Date.now() + 10000; Date.now() < deadline && !labels.every(ready);) await new Promise(done => setTimeout(done, 100))
    return labels.filter(label => !ready(label))
  }, compositions) : []
  for (const label of unplayable) problems.push(`${label}: studio: its composition loaded with no timeline the animatic can seek`)
  // The script view's beat table lists every shot of the board on screen.
  await page.keyboard.press('v')
  const rows = await page.locator('.beats-shot[data-shot]').count()
  const expected = result.board.boards.find(board => board.labels.includes(first)).labels.length
  if (rows !== expected) problems.push(`studio: the script view lists ${rows} shots, not ${expected}`)
  await page.keyboard.press('v')
}
for (const request of studioRequests) problems.push(`studio: network: ${request}`)
await browser.close()

const shots = Object.keys(result.shots).length
const runtime = result.board.boards.map(board => `${board.variant} ${Math.round(board.total * 10) / 10} s`).join(', ')
console.log(`shots: ${shots}  runtime: ${runtime}  stage: ${result.board.stage}  pins: ${pinned}  problems: ${problems.length}  warnings: ${warnings.length}`)
console.log(`PNGs: ${relative(process.cwd(), shotsDir)}/`)
if (changesLine) console.log(changesLine)
for (const line of problems) console.log(`  problem: ${line}`)
for (const line of warnings) console.log(`  ${line}`)
process.exit(problems.length ? 1 : 0)
