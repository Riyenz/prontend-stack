import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { queueNote, readListener, waitingInbox } from '../../design-loop/scripts/listen.mjs'
import { analyseRound } from './analyse.mjs'
import { buildRound } from './build.mjs'
import { checkFilm, printCheck } from './film-check.mjs'
import { findingLines } from './film-findings.mjs'
import { FILM_DIR, filmStamp, filmStills, FINAL_DIR, hyperframesVersion, mediaSeconds, planFilm, QUALITIES, renderFilm, writeProject } from './film.mjs'
import { startJob } from './job.mjs'
import { voiceFaults } from './take-check.mjs'

// Renders the whole film of one board on this Mac, at no cost: the HyperFrames project in
// final/film/, then final/film-<quality>.mp4 with film-<quality>.json beside it, its record, which keeps
// the stamp of what it was made of and the start pictures it was given. draft is
// quick, to watch the cut; final is full quality, to post. A final stops before anything is rendered when a
// line is missing from the voice, cut short or in the free draft voice, unless --anyway says the user wants it
// as it is. --picture <label>=<file in generated/>
// names the start picture a shot with no clip shows, as the studio shows it. Run it when the user
// presses Render in the studio's Export step, or asks. Once the film can be watched, film-check.mjs
// checks the file, and what it finds goes into the record, to the studio, and to the agent: printed here
// when it ran the render, or sent as a note when the studio did and an agent listens.

const job = startJob(`Usage: node render.mjs <video folder> --round <n> --variant <board> --quality draft|final [--anyway] [--picture <label>=<file>]... [--json]
  e.g. node render.mjs .storyboard/acme-demo --round 4 --variant A-tour --quality draft`, { variant: { type: 'string' }, quality: { type: 'string' }, picture: { type: 'string', multiple: true }, anyway: { type: 'boolean' } })
const { options, videoDir, round, say, fail, cancel } = job
if (!options.variant || !QUALITIES[options.quality]) fail('Name the board with --variant and the render with --quality draft or --quality final.')
const roundDir = join(videoDir, round)
if (!existsSync(roundDir)) fail(`No round folder ${relative(process.cwd(), roundDir)}.`)
const quality = options.quality
const pictures = Object.fromEntries((options.picture ?? []).map(pair => pair.split('=')).filter(pair => pair.length === 2))

const started = Date.now()
// Progress as one line of plain words and a share of the whole: reading the round is the first 5 %,
// the motion graphics and the cuts the next 35 %, HyperFrames drawing the film up to 95 %.
const status = (text, share) => say('status', { text: `${text}${share === undefined ? '' : ` · ${Math.round(share * 100)} %`}`, share })
const browser = await launchChromium()
let record
try {
  status('Reading the round', 0)
  const result = await analyseRound(roundDir, browser)
  if (!result.board.boards.some(item => item.variant === options.variant)) fail(`No board ${options.variant} in ${round}: ${result.board.boards.map(item => item.variant).join(', ')}`)
  const faults = voiceFaults(result.board.boards.find(item => item.variant === options.variant), result.shots)
  if (faults.length && quality === 'final' && !options.anyway) fail(`The film is not made: its voice is not finished. ${faults.join(' ')} To render it as it is, press Render anyway in the studio, or add --anyway.`)
  if (faults.length) say('status', { text: faults.join(' ') })
  const plan = planFilm(result, options.variant, { videoDir, round, pictures })
  // What the film is made of, before the render: a later build compares the board with it.
  const stamp = filmStamp(plan, videoDir)
  const found = await hyperframesVersion(videoDir, result.brief, plan.shots.filter(shot => shot.composition).map(shot => join(shot.composition.path, '..')))
  if (!found) fail('HyperFrames is not on this Mac and npm cannot be reached to fetch it. Connect once, or name a version on a HyperFrames: line in brief.md.')
  const finalDir = join(videoDir, FINAL_DIR)
  const dir = join(finalDir, FILM_DIR)
  mkdirSync(dir, { recursive: true })
  await writeProject(plan, { result, browser, videoDir, dir, quality, version: found.version, signal: cancel.signal, say: (text, share) => status(text, 0.05 + share * 0.35) })
  const file = `film-${quality}.mp4`
  const lufs = await renderFilm(dir, join(finalDir, file), { version: found.version, quality, signal: cancel.signal, say: (text, share) => status(`Rendering the ${quality === 'final' ? 'film' : 'draft'}: ${text}`, 0.4 + share * 0.55) })
  status('Taking a still of each shot', 0.97)
  record = {
    file,
    round,
    variant: options.variant,
    quality,
    seconds: Math.round(await mediaSeconds(join(finalDir, file)) * 100) / 100,
    bytes: statSync(join(finalDir, file)).size,
    size: plan.size,
    lufs: lufs === null ? null : Math.round(lufs * 10) / 10,
    hyperframes: found.version,
    hyperframesFrom: found.from,
    music: plan.music.file,
    musicLine: plan.music.line,
    missing: [...faults, ...plan.held, ...plan.missing],
    stills: await filmStills(join(finalDir, file), plan, cancel.signal),
    stamp,
    pictures,
    created: new Date().toISOString(),
    took: Math.round((Date.now() - started) / 100) / 10,
  }
  const save = () => writeFileSync(join(finalDir, `film-${quality}.json`), `${JSON.stringify(record, null, 2)}\n`)
  save()
  // The whole record each time, so a round built before the check takes the second as it took the first.
  const land = () => say('result', { result: { ...record, src: `${FINAL_DIR}/${file}`, stale: false } })
  land()
  status('Checking the film')
  record.check = await checkFilm({ film: join(finalDir, file), dir, plan, result, videoDir, browser, signal: cancel.signal })
    .catch(error => (cancel.signal.aborted ? null : { findings: [], checked: [], skipped: [], failed: [`The film: ${String(error?.message || error).split('\n')[0]}`], took: 0 }))
  await browser.close()
  if (record.check) {
    save()
    const lines = findingLines(record.check)
    land()
    if (options.json && lines.length) await tellAgent(lines)
  }
  say('status', { text: 'Building the round again with the film' })
  await buildRound(roundDir, { quiet: true })
}
catch (error) {
  await browser.close().catch(() => {})
  fail(cancel.signal.aborted ? 'Cancelled. The film was not rendered.' : error?.message || error)
}
if (!options.json) {
  console.log(relative(process.cwd(), join(videoDir, FINAL_DIR, record.file)))
  if (record.check) printCheck(record.check)
}
say('done', { files: [record.file] })

// What the check found, to the agent that listens for the lab's notes, so it mends what is free before
// the user looks. With none listening, the studio's list has it.
async function tellAgent(lines) {
  if (!readListener(videoDir) && !await waitingInbox(videoDir)) return
  const folder = relative(process.cwd(), videoDir)
  queueNote(videoDir, [
    `The film of ${options.variant} in ${round} is rendered, and its check found ${lines.length === 1 ? 'one thing' : `${lines.length} things`}.`,
    '',
    `Video folder: ${folder}`,
    `Round: ${round} (${folder}/${round}.html)`,
    '',
    ...lines.map(line => `- ${line}`),
    '',
    `Next: use the storyboard skill. Look at each moment in ${folder}/${FINAL_DIR}/${record.file}, mend what is free, and render again. What is for the user to decide costs money: tell them, with the price, and make nothing yet.`,
  ].join('\n'))
}
