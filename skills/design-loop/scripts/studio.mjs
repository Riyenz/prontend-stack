import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { ensureStatus } from './agent-status.mjs'
import { captionsForPage } from './captions.mjs'
import { readChanges } from './changes.mjs'
import { NOW, readImprove } from './improve.mjs'
import { registerLab } from './labs.mjs'

const studioFile = name => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')
const json = value => JSON.stringify(value).replace(/</g, '\\u003c')
const plain = text => text.replace(/[<>&"]/g, '')

// Packs one round into Prontend Studio: viewer.html with viewer.css, images.css, agent-status.css,
// brand.css and phone.css, and images.js, prompts.js, agent-status.js, brand.js, viewer.js and phone.js inlined, then the round's
// screen page. Writes <round>.html next to the round folder, rounds.js for open tabs to follow new
// builds, and an empty inbox.js and status.js when there are none. canvas is null for app
// screens shown at device sizes; for a blockout, the size of each image by label, as [width,
// height]. prompts is null, or for a blockout, by label, { text, size }: the prompt for the image
// model, and the size, such as "16:9, 1600 x 900", that the studio shows above it for the image
// tool's own settings. generated is null, or for a blockout, { models, model, results }: the image
// models Generate offers, the image's own, and the images already generated from this round, newest
// first. The round's changes.json goes in too; warnings are its problems, for round.mjs to print.
// board is null, or for a storyboard, its shots, timeline and models: the studio then adds
// board.css and board.js, after frame-draw.js and with super.css, the camera move over a still and
// the super as the animatic and the film draw them, subtitles.css and subtitles.js, the subtitles
// (subtitle-draw.js draws them for both), motion.css and motion.js, its motion graphics and
// transitions, motion-notes.css and motion-notes.js, notes on its motion graphics, beats.css with
// beats.js, its script as a beat table, checks.js, the safe zones and the round's checks, takes.js,
// every try at a picture, clip, voice-over or music, film.css and film.js, its film in Ready to post, make.css
// and make.js, its Make view, large.css and large.js, a made picture or clip opened large, upload.js with own.css
// and own.js, real footage for a shot, talking.js, someone who says the line in the picture, cast.css and cast.js, its Cast, music.css and music.js, the film's
// music, sound.css and sound.js, its Sound & voice view, voices.css and voices.js, that view with a voice for each speaker, draft.js, its free draft voice, words.css and words.js, its words changed in place, told.css and told.js, how the video is told, and on its concepts page reel.css
// and reel.js, a video the user likes to start from. modules is HTML put after them: for a storyboard with 3D sets, the module scripts that draw
// them live. repo is the repo the lab is in: the lab is registered with it for serve.mjs, the studio
// server, which serves every lab built.
// step is the state of the round in its skill's loop, a key of the studio's LOOPS, such as "frames":
// the page carries it, and rounds.js lists it, so the studio names each round's step. quiet leaves
// rounds.js as it is, so no open tab moves: a job's build, whose tab shows what it made already.
// medium is a blockout's kind, { kind, design, colours }: with it the page gets design.css and
// design.js, the concepts' kind switch, and in a Design, Edit words, Background and Export.
// improve is null, or in Improve mode what improve.mjs's readImprove gives the page: Now's screens, the
// review pins, the pins each variant fixes and the areas changed from Now; the page then gets improve.css
// and improve.js. nowShots is Now's pictures, by label and device, for every page but the Review page.
// A Design and a storyboard end in Ready to post: the page gets ready.css and ready.js, and the piece's
// captions and places as captions.mjs reads them; their problems are warnings too.
export function writeStudioRound({ designDir, repo, round, folder, screen, step, canvas = null, prompts = null, generated = null, board = null, medium = null, improve = null, nowShots = null, modules = '', quiet = false }) {
  const name = basename(designDir)
  const { changes, problems } = readChanges(join(designDir, round))
  // A film goes to every place, whatever its size; a Design's screens each to the places of their size.
  const captions = medium?.design || board ? captionsForPage(designDir, { sizes: canvas ?? {}, repo, video: Boolean(board) }) : null
  const viewer = studioFile('viewer.html')
    .replace('__STYLE__', () => `${studioFile('viewer.css')}\n${studioFile('images.css')}\n${studioFile('agent-status.css')}\n${studioFile('brand.css')}\n${improve ? studioFile('improve.css') : ''}\n${captions ? studioFile('ready.css') : ''}\n${studioFile('phone.css')}`)
    .replace('__SCRIPT__', () => `${studioFile('images.js')}\n${studioFile('prompts.js')}\n${studioFile('agent-status.js')}\n${studioFile('brand.js')}\n${medium ? studioFile('design.js') : ''}\n${captions ? studioFile('ready.js') : ''}\n${improve ? studioFile('improve.js') : ''}\n${studioFile('viewer.js')}\n${studioFile('phone.js')}`)
    .replace('__BOARD_STYLE__', () => (medium ? studioFile('design.css') : board ? `${studioFile('board.css')}\n${studioFile('super.css')}\n${studioFile('subtitles.css')}\n${studioFile('motion.css')}\n${studioFile('motion-notes.css')}\n${studioFile('beats.css')}\n${studioFile('film.css')}\n${studioFile('make.css')}\n${studioFile('large.css')}\n${studioFile('own.css')}\n${studioFile('cast.css')}\n${studioFile('music.css')}\n${studioFile('sound.css')}\n${studioFile('voices.css')}\n${studioFile('words.css')}\n${studioFile('told.css')}\n${board.stage === 'concepts' ? studioFile('reel.css') : ''}` : ''))
    .replace('__BOARD_SCRIPT__', () => (board ? `${studioFile('frame-draw.js')}\n${studioFile('board.js')}\n${studioFile('motion.js')}\n${studioFile('motion-notes.js')}\n${studioFile('subtitle-draw.js')}\n${studioFile('subtitles.js')}\n${studioFile('beats.js')}\n${studioFile('checks.js')}\n${studioFile('takes.js')}\n${studioFile('large.js')}\n${studioFile('upload.js')}\n${studioFile('own.js')}\n${studioFile('talking.js')}\n${studioFile('cast.js')}\n${studioFile('music.js')}\n${studioFile('sound.js')}\n${studioFile('voices.js')}\n${studioFile('draft.js')}\n${studioFile('words.js')}\n${studioFile('film.js')}\n${board.stage === 'concepts' ? studioFile('reel.js') : ''}\n${studioFile('told.js')}\n${studioFile('make.js')}` : ''))
    .replace('__BOARD_MODULES__', () => (board ? modules : ''))
    .replaceAll('__TITLE__', plain(`${name} · ${round}`))
    .replaceAll('__NAME__', plain(name))
    .replace('__STEP__', () => plain(step))
    .replace('__CANVAS__', () => json(canvas))
    .replace('__PROMPTS__', () => json(prompts))
    .replace('__GENERATED__', () => json(generated))
    .replace('__FOLDER__', () => json(folder))
    .replace('__CHANGES__', () => json(changes))
    .replace('__BOARD__', () => json(board))
    .replace('__MEDIUM__', () => json(medium))
    .replace('__CAPTIONS__', () => json(captions))
    .replace('__IMPROVE__', () => json(improve))
    .replace('__NOW_SHOTS__', () => json(nowShots))
    .replace('__SCREEN__', () => json(screen))
  const htmlFile = join(designDir, `${round}.html`)
  const temp = join(designDir, `.${round}.html.tmp`)
  writeFileSync(temp, viewer)
  renameSync(temp, htmlFile)
  if (!quiet) writeRounds(designDir, basename(htmlFile))
  // Open tabs read inbox.js to see whether inbox.mjs waits for notes. An empty one keeps them from
  // asking for a missing file.
  if (!existsSync(join(designDir, 'inbox.js'))) writeFileSync(join(designDir, 'inbox.js'), 'designLabInbox(null)\n')
  ensureStatus(designDir)
  registerLab({ dir: designDir, repo, folder })
  return { htmlFile, bytes: Buffer.byteLength(viewer), warnings: [...problems, ...(captions?.problems ?? []).map(line => `captions.json: ${line}`)] }
}

// The CHANGES line of viewer.js in a built round: one line, as JSON has no line breaks.
const CHANGES_LINE = /^const CHANGES = .*;$/m

// verify.mjs finds the changed areas after round.mjs built the round, so it puts them in the built
// file here. When that is the newest round, rounds.js changes too and an open tab reloads to show them.
export function repackChanges(designDir, round) {
  const htmlFile = join(designDir, `${round}.html`)
  const html = readFileSync(htmlFile, 'utf8')
  if (!CHANGES_LINE.test(html)) return false
  const { changes } = readChanges(join(designDir, round))
  const packed = html.replace(CHANGES_LINE, () => `const CHANGES = ${json(changes)};`)
  if (packed === html) return true
  writeFileSync(htmlFile, packed)
  if (newestRound(designDir) === basename(htmlFile)) writeRounds(designDir, basename(htmlFile))
  return true
}

// verify.mjs finds the areas changed from Now after round.mjs built the round, so it puts them in the
// built file here, as repackChanges does.
export function repackImprove(designDir, round) {
  const htmlFile = join(designDir, `${round}.html`)
  const html = readFileSync(htmlFile, 'utf8')
  const line = /^const IMPROVE = .*;$/m
  if (!line.test(html)) return false
  const { improve } = readImprove(designDir, round)
  const packed = html.replace(line, () => `const IMPROVE = ${json(improve)};`)
  if (packed !== html) writeFileSync(htmlFile, packed)
  return true
}

function newestRound(dir) {
  try {
    return JSON.parse(/^designLabRounds\((.*)\)\s*$/s.exec(readFileSync(join(dir, 'rounds.js'), 'utf8'))[1]).latest
  }
  catch {
    return null
  }
}

// Puts a round's generated images into its round file in place, with no build. rounds.js stays as it
// is, so no open tab moves: a tab that generated has the images already, and a reload shows them.
export function repackGenerated(designDir, round, generated) {
  const htmlFile = join(designDir, `${round}.html`)
  const html = readFileSync(htmlFile, 'utf8')
  const pattern = /^const GENERATED = .*;$/m
  if (!pattern.test(html)) throw new Error(`${htmlFile} has no generated images to update. Build it again with round.mjs.`)
  const temp = join(designDir, `.${round}.html.tmp`)
  writeFileSync(temp, html.replace(pattern, () => `const GENERATED = ${json(generated)};`))
  renameSync(temp, htmlFile)
}

// Runs work while it holds the round's lock, a .<round>.lock file in the folder, so jobs that finish
// side by side build or repack the round file one after another, each reading what the others saved. A
// lock older than 10 minutes is from a run that died.
export async function withRoundLock(designDir, round, work) {
  const lock = join(designDir, `.${round}.lock`)
  for (;;) {
    try {
      closeSync(openSync(lock, 'wx'))
      break
    }
    catch (error) {
      if (error.code !== 'EEXIST') throw error
      try {
        if (Date.now() - statSync(lock).mtimeMs > 600000) rmSync(lock, { force: true })
      }
      catch {}
      await new Promise(done => setTimeout(done, 100))
    }
  }
  try {
    return await work()
  }
  finally {
    rmSync(lock, { force: true })
  }
}

// What changed in each round, from the "- round-2: ..." lines of brief.md, for the studio's Rounds list.
function roundSummaries(dir) {
  const brief = join(dir, 'brief.md')
  const summaries = {}
  if (!existsSync(brief)) return summaries
  for (const [, round, text] of readFileSync(brief, 'utf8').matchAll(/^[-*]\s*(concepts|now|round-\d+):\s*(.+)$/gim)) summaries[round.toLowerCase()] = text.trim()
  return summaries
}

// The text layers a blockout round holds, for the Rounds list: each <label>.text.json in the round's
// folder as { label, layers }, the ids of its layers.
function textLayers(roundDir) {
  if (!existsSync(roundDir)) return []
  return readdirSync(roundDir).filter(file => file.endsWith('.text.json')).sort().map((file) => {
    let layers = []
    try { layers = JSON.parse(readFileSync(join(roundDir, file), 'utf8')).layers.map(layer => String(layer.id)) }
    catch {}
    return { label: file.slice(0, -'.text.json'.length), layers }
  })
}

// The step a built round page carries in its head, or null for a page built before pages carried one.
function roundStep(htmlFile) {
  const head = Buffer.alloc(1024)
  const fd = openSync(htmlFile, 'r')
  try { readSync(fd, head, 0, head.length, 0) }
  finally { closeSync(fd) }
  return /<meta name="studio-step" content="([\w-]+)">/.exec(head.toString('utf8'))?.[1] ?? null
}

// Open round pages poll rounds.js and move to the newest build, so one tab follows the whole loop. In
// Improve mode the Review page, now.html, comes first.
function writeRounds(dir, latest) {
  const summaries = roundSummaries(dir)
  const page = file => file.replace(/\.html$/, '')
  const rounds = readdirSync(dir)
    .filter(file => file.endsWith('.html'))
    // Compare names without « .html », so « concepts » comes before « concepts-2 ».
    .sort((a, b) => (page(b) === NOW) - (page(a) === NOW) || page(a).localeCompare(page(b), undefined, { numeric: true }))
    .map((file) => {
      const texts = textLayers(join(dir, basename(file, '.html')))
      const step = roundStep(join(dir, file))
      return { file, built: Math.round(statSync(join(dir, file)).mtimeMs), summary: summaries[basename(file, '.html')] ?? '', ...(step ? { step } : {}), ...(texts.length ? { texts } : {}) }
    })
  const latestBuilt = rounds.find(round => round.file === latest).built
  const temp = join(dir, '.rounds.js.tmp')
  writeFileSync(temp, `designLabRounds(${JSON.stringify({ latest, built: latestBuilt, rounds })})\n`)
  renameSync(temp, join(dir, 'rounds.js'))
}
