import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import { generatedFor } from '../../blockout/scripts/generated.mjs'
import { estimatePrice, MODELS } from '../../blockout/scripts/models.mjs'
import { importMap } from '../../blockout/scripts/scene.mjs'
import { screenPage } from '../../blockout/scripts/screens.mjs'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { captionsGap } from '../../design-loop/scripts/captions.mjs'
import { withRoundLock, writeStudioRound } from '../../design-loop/scripts/studio.mjs'
import { analyseRound } from './analyse.mjs'
import { pictureKey } from './media.mjs'
import { lengthenOwn } from './own.mjs'
import { CAST_SIZE } from './people.mjs'
import { castPrompt } from './picture.mjs'
import { CAMERA_FILE } from './talking.mjs'
import { keepTold, TOLD_FILE } from './told.mjs'
import { keepWords, latestWords, wordsAt, wordsKept } from './words.mjs'

// A broken board or frame, or a file of the video the user likes in one, keeps a round from being built; rule breaks build, and verify.mjs fails on them.
const BLOCKING = /is taken from the video the user likes|learned\.json: |not valid JSON|no shots|no <variant>|belongs to no shot|has no frame, while|no "Output|there is none|is not an object|needs an id|needs a duration|is used twice|not a valid SVG|no viewBox/

// Builds one storyboard round into Prontend Studio: every shot's frame, the timeline, the animatic,
// the script, each shot's prompts, clips and voice, in one HTML file next to the round folder. round.mjs
// runs it, and clip.mjs and voice.mjs after they save, so the round shows what they made: theirs are
// quiet, so open tabs stay where they are, as the tab that made it shows it already. Builds of a round
// run one at a time, each reading what the others saved.
// A round that can go to Ready to post with a caption missing is not built for the agent, who writes them;
// a quiet build is the studio's own, so it goes on and prints what is missing.
// The user's own words (words.mjs) go into the boards first, whatever an agent wrote there from an older
// copy, and once more when they changed another line while it was built. How they chose to have the video told
// (told.mjs) goes back into brief.md the same way.
export async function buildRound(roundDir, { browser, quiet = false } = {}) {
  return withRoundLock(dirname(roundDir), basename(roundDir), async () => {
    for (let tries = 0; ; tries++) {
      const words = keepWords(roundDir)
      const told = keepTold(dirname(roundDir))
      const picked = settingsNow(dirname(roundDir))
      const built = await build(roundDir, { browser, quiet, words })
      if (!built.blocking.length && (latestWords(dirname(roundDir)) > words.latest || settingsNow(dirname(roundDir)) !== picked) && tries < 3) continue
      if (!built.blocking.length && !quiet) wordsKept(roundDir, words.latest)
      return { ...built, words: [...told, ...words.lines] }
    }
  })
}

// What the user set in the studio for how the video is told and who speaks on camera: changed while a round is built,
// it is built again with it.
const settingsNow = videoDir => [TOLD_FILE, CAMERA_FILE].map(name => (existsSync(join(videoDir, name)) ? readFileSync(join(videoDir, name), 'utf8') : '')).join('\n')

async function build(roundDir, { browser, quiet, words }) {
  const own = !browser
  browser ??= await launchChromium()
  let result
  try {
    result = await analyseRound(roundDir, browser)
    if (await lengthenOwn(dirname(roundDir), result)) result = await analyseRound(roundDir, browser)
  }
  finally {
    if (own) await browser.close()
  }
  const blocking = result.problems.filter(line => BLOCKING.test(line))
  if (blocking.length) return { blocking, result }

  const videoDir = dirname(roundDir)
  const workRoot = dirname(videoDir)
  if (basename(workRoot) === '.storyboard' && !existsSync(join(workRoot, '.gitignore'))) writeFileSync(join(workRoot, '.gitignore'), '*\n')
  // Notes name the video folder from the folder that holds .storyboard, the repo root.
  const repoDir = basename(workRoot) === '.storyboard' ? dirname(workRoot) : process.cwd()
  const folder = relative(repoDir, videoDir).split(sep).join('/')
  const round = basename(roundDir)
  // The round's step: the ideas, the script, the sound, the frames, or with every shot approved and locked, Make.
  const locked = Object.values(result.board.shots).every(shot => shot.approved)
  const step = result.board.stage === 'board' ? (locked ? 'make' : 'frames') : result.board.stage
  const gap = captionsGap(videoDir, { step, board: true, name: folder })
  if (gap.length && !quiet) return { blocking: gap, result }
  for (const line of gap) console.error(line)
  const canvas = Object.fromEntries(result.screens.map(screen => [screen.label, result.size]))
  // Make the picture is blockout's Generate: the clean frame and its start-frame prompt to an image model,
  // with the references the prompt names after it, and the picture check on what comes back. A shot that
  // starts from a real screen is never sent.
  const prompts = Object.fromEntries(result.screens.map(({ label }) => [label, promptFor(result.shots[label], result.board.size)]))
  const generated = result.stage === 'concepts' ? null : generatedFor(videoDir, round, { canvas, prompts })
  // Each picture with its key, so a take made from the same picture in an earlier round counts as
  // made from it (board.js's fromEarlierPicture).
  for (const picture of generated?.results ?? []) picture.key = pictureKey(videoDir, picture.file)
  // The picture model picked in the studio, else the brief's or the default, as blockout reads it.
  if (generated) {
    if (result.board.picks.picture) generated.model = result.board.picks.picture
    result.board.picks.picture = generated.model
  }
  // A person's look is made with the same models: what one option costs on each.
  if (generated) result.board.castPrices = Object.fromEntries(MODELS.map(model => [model.id, estimatePrice(model, CAST_SIZE, castPrompt(result.board.cast[0] ?? { name: 'Mara', look: 'a woman in her 30s' }, result.brief))]))
  result.board.words = { at: words.at }
  // The kind the agent wrote the round for, which a choice after it does not change.
  const { told } = result.board
  told.written = quiet ? readBuiltBoard(`${roundDir}.html`)?.told?.written ?? null : told.as
  const modules = Object.values(result.board.shots).some(shot => shot.set) ? liveModules() : ''
  const { htmlFile, bytes, warnings = [] } = writeStudioRound({ designDir: videoDir, repo: repoDir, round, folder, screen: screenPage(result.screens), step, canvas, prompts, generated, board: result.board, modules, quiet })
  return { blocking: [], result, htmlFile, bytes, studioWarnings: warnings }
}

// What Make the picture sends for a shot, as generate.mjs reads it from the round file: the prompt, the
// size for the image tool, the reference images after the sketch, { kind, id, name, file } for a person's
// approved look and { kind, label, n } for the shot it continues from, and check, the caption band the
// picture check looks at, or null band for a shot with none.
function promptFor(shot, size) {
  return {
    text: shot.prompts.start ?? '',
    size,
    ...(shot.references.length ? { references: shot.references } : {}),
    ...(shot.prompts.start ? { check: { band: shot.superBox ? { words: shot.band, box: shot.superBox } : null } } : {}),
    ...(shot.realScreen ? { realScreen: true } : {}),
  }
}

// What draws the 3D sets live in the studio: Three.js and blockout's scene modules in an import map,
// as data: URLs so the round stays one file, and a module that hands board.js the live view.
function liveModules() {
  const map = JSON.stringify(importMap(['live.mjs'], { minified: true })).replace(/</g, '\\u003c')
  return `<script type="importmap">${map}</script>
<script type="module">import { liveView } from 'blockout/live.mjs'; window.boardLive = liveView; document.dispatchEvent(new CustomEvent('board:live'));</script>
`
}

// The board a built round shows, read from its round file: clip.mjs and voice.mjs send what the user
// sees, whatever changed in the folder since the build.
export function readBuiltBoard(htmlFile) {
  if (!existsSync(htmlFile)) return null
  const line = /^const BOARD = (.*);$/m.exec(readFileSync(htmlFile, 'utf8'))
  if (!line) return null
  const board = JSON.parse(line[1])
  return board?.shots ? board : null
}

// The same, built again first when the user changed words since: a voice is never paid for old words.
export async function readFreshBoard(roundDir) {
  const htmlFile = `${roundDir}.html`
  const board = readBuiltBoard(htmlFile)
  if (!board || (board.words?.at ?? 0) >= wordsAt(dirname(roundDir), basename(roundDir))) return board
  await buildRound(roundDir, { quiet: true })
  return readBuiltBoard(htmlFile)
}
