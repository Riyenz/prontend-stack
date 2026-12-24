import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { analyseRound } from './analyse.mjs'
import { buildRound } from './build.mjs'
import { clock, FILM_CHECKS, findingLines } from './film-findings.mjs'
import { checkPicture } from './film-picture.mjs'
import { checkText } from './film-text.mjs'
import { checkVoice } from './film-voice.mjs'
import { FILM_DIR, filmStamp, FINAL_DIR, planFilm, QUALITIES } from './film.mjs'
import { startJob } from './job.mjs'
import { timeWritten } from './subtitles.mjs'
import { clipRate, DEFAULT_SPEAKING_MODEL, DEFAULT_VIDEO_MODEL, findSpeakingModel, findVideoModel, findVoiceModel, takeText, VOICE_MODEL, voiceCost } from './video-models.mjs'

// The check of a finished film, from the file itself, on this Mac and for free: render.mjs runs it
// after every render, once the film can be watched, and its findings go into the film's record, to the
// studio's list of checks and to the agent. It listens (film-voice.mjs), looks (film-picture.mjs) and
// reads (film-text.mjs), side by side.
//
// { findings: [{ id, name, label, n, text, at, still, fix: { by, text, cost }, kept }], checked, skipped, failed, took }: at
// in seconds of the film, still that moment as a small JPEG, fix.by 'agent' for what costs nothing or
// 'owner' for what needs money or a choice, cost in dollars; checked and skipped what it could and could
// not check, in words, and failed the parts that stopped on an error, so nothing found there means nothing.
//
// Run by hand, it checks a film rendered before: node film-check.mjs <video folder> --round <n>
// --variant <board> [--quality draft].

const run = promisify(execFile)

export async function checkFilm({ film, dir, plan, result, videoDir, browser, signal }) {
  const started = Date.now()
  const { size, total } = plan
  const shots = plan.shots.map(shot => ({ ...shot, out: shot.in + shot.duration, end: shot.in + shot.duration + shot.tail, file: shot.file ?? cutOf(dir, shot), words: [] }))
  const shotAt = at => shots.findLast(shot => shot.in <= at + 1e-6) ?? shots[0]
  const lines = linesOf(plan, result, videoDir)
  for (const line of lines) shots.find(shot => shot.label === line.label).words = (timeWritten(line.vo, line.words) ?? []).map(word => ({ ...word, start: word.start + line.at }))
  const workDir = mkdtempSync(join(tmpdir(), 'film-check-'))
  const heard = []
  const seen = []
  const text = []
  const skipped = []
  const failed = []
  const ears = async () => {
    if (!lines.length) return []
    const { found, by } = await checkVoice({ film, lines, total }, signal)
    heard.push(`The voice, against its take${by.speech ? ' and the script' : ''}`)
    if (!by.speech) skipped.push('The order of the words: this Mac has no speech-to-text')
    return found
  }
  const eyes = async () => {
    const found = await checkPicture({ film, size, total, joins: shots.filter(shot => shot.transitionIn?.seconds).map(shot => ({ at: shot.in, seconds: shot.transitionIn.seconds })), mask: plan.subtitles?.box ?? null, clips: await clipEnds(shots, videoDir), hasSound: Boolean(plan.voice || plan.music.file || plan.effects.length) }, signal)
    seen.push('Every frame, for empty pictures and pictures that stop', 'The first 2 seconds')
    return found
  }
  const reading = async () => {
    const { found, read, unsure } = await checkText({ film, lines, dir, size, shots, chunks: plan.subtitles?.chunks ?? [], folders: result.folders, browser, workDir: join(workDir, 'frames') }, signal)
    text.push('Headlines and subtitles, against the apps\' buttons and each other')
    if (shots.some(shot => shot.composition && shot.words.length)) text.push('Words in the motion graphics, against the voice')
    if (!read) skipped.push('Subtitles over words in the picture: this Mac cannot read text in pictures')
    skipped.push(...unsure)
    return found
  }
  try {
    const parts = await Promise.all([[ears, 'The voice'], [eyes, 'The picture'], [reading, 'The text']].map(async ([part, name]) => {
      try { return await part() }
      catch (error) {
        if (signal?.aborted) throw error
        failed.push(`${name}: ${String(error?.message || error).split('\n')[0]}`)
        return []
      }
    }))
    const found = [...parts.flat(), ...missingMedia(shots, plan, result)]
    const order = Object.keys(FILM_CHECKS)
    const findings = found.map((item) => {
      const at = Math.round(Math.max(0, Math.min(item.at, total - 0.1)) * 100) / 100
      const shot = shots.find(each => each.label === item.label) ?? shotAt(at)
      return { id: item.id, name: FILM_CHECKS[item.id], label: shot.label, n: shot.n, text: item.text, at, fix: fixFor(item, shot, result, plan), kept: result.shots[shot.label]?.allow?.[item.id] ?? null }
    }).sort((a, b) => a.at - b.at || order.indexOf(a.id) - order.indexOf(b.id))
      // The same fault again in a shot is mended with the first.
      .filter((item, index, all) => all.findIndex(other => other.id === item.id && other.label === item.label) === index)
    await Promise.all(findings.map(async (item) => { item.still = await stillAt(film, item.at, signal) }))
    return { findings, checked: [...heard, ...seen, ...text], skipped, failed, took: Math.round((Date.now() - started) / 100) / 10 }
  }
  finally {
    rmSync(workDir, { recursive: true, force: true })
  }
}

// A shot's cut in the film's project, as writeProject named it.
function cutOf(dir, shot) {
  const name = `${String(shot.n).padStart(2, '0')}-${shot.id}.`
  const file = existsSync(join(dir, 'media')) && readdirSync(join(dir, 'media')).find(each => each.startsWith(name))
  return file ? `media/${file}` : ''
}

// The narrator's lines as the film lays them, in play order.
function linesOf(plan, result, videoDir) {
  const speaking = plan.shots.map(shot => result.shots[shot.label]).filter(shot => shot.vo && shot.voice)
  if (!plan.voice || !speaking.length) return []
  return speaking.map((shot) => {
    const whole = typeof shot.voice.at === 'number' && shot.voice.take && existsSync(join(videoDir, shot.voice.take))
    return {
      label: shot.label,
      n: shot.n,
      vo: shot.vo,
      said: shot.spoken || shot.vo,
      file: join(videoDir, whole ? shot.voice.take : shot.voice.src),
      takeAt: whole ? shot.voice.at : 0,
      at: plan.voice.take ? plan.voice.take.at + shot.voice.at : shot.in,
      seconds: shot.voice.seconds,
      words: shot.voice.words ?? [],
    }
  })
}

// Where each shot's clip is shorter than the shot, which holds its last frame from there.
async function clipEnds(shots, videoDir) {
  const ends = await Promise.all(shots.filter(shot => shot.source.type === 'clip').map(async (shot) => {
    const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=duration', '-of', 'csv=p=0', join(videoDir, shot.source.file)])
    const long = Number.parseFloat(stdout) - shot.source.lead
    return long > 0 ? { label: shot.label, from: shot.in + long, to: shot.out, overlaid: Boolean(shot.composition) } : null
  }))
  return ends.filter(end => end && end.to > end.from)
}

// What the plan knows is not there: a shot on its sketch, and a line no take says.
function missingMedia(shots, plan, result) {
  const found = shots.filter(shot => shot.source.type === 'sketch').map(shot => ({ id: 'film-sketch', label: shot.label, at: shot.in, text: shot.kind === 'motion' ? 'The film shows this shot\'s sketch: its motion graphics are not made yet.' : 'The film shows this shot\'s sketch: it has no clip yet.' }))
  const speaking = shots.filter(shot => result.shots[shot.label].vo)
  if (!speaking.length) return found
  if (!plan.voice) return [...found, { id: 'film-voice-missing', label: speaking[0].label, at: speaking[0].in, take: true, text: 'The film has no voice-over yet.' }]
  return [...found, ...speaking.filter(shot => !result.shots[shot.label].voice).map(shot => ({ id: 'film-voice-missing', label: shot.label, at: shot.in, take: true, text: `The line “${result.shots[shot.label].vo}” is not heard.` }))]
}

const dollars = cost => `about $${cost.toFixed(2)}`

// What to do about a finding, and who: the agent for what this Mac does for free, the owner for what
// costs money, with the price.
function fixFor(item, shot, result, plan) {
  const free = text => ({ by: 'agent', text })
  const paid = (what, cost) => ({ by: 'owner', text: `${what}${cost ? `, ${dollars(cost)}` : ''}.`, cost: cost || null })
  const own = result.shots[shot.label]
  const newTake = () => {
    const model = findVoiceModel(result.board.picks?.voice) ?? undefined
    const board = result.board.boards.find(each => each.labels.includes(shot.label))
    if (board?.speakers) {
      const needs = board.speakers.filter(speaker => speaker.needs)
      return paid('Make the voices in Sound & voice', (needs.length ? needs : board.speakers).reduce((sum, speaker) => sum + speaker.chars / 1000 * (model ?? VOICE_MODEL).pricePerThousand, 0))
    }
    return paid(plan.voice ? 'Make the voice-over again' : 'Make the voice-over', voiceCost(takeText(result.brief.voice?.direction, plan.shots.map(each => result.shots[each.label]).filter(each => each.vo && !each.speech?.leftOut).map(each => each.spoken || each.vo)), model))
  }
  // Real footage is never answered with a clip to pay for: other seconds of it, or filming it again.
  const footage = own.clips?.find(clip => clip.file === own.clipChosen)?.own
  const newClip = (what, real) => {
    if (footage) return { by: 'owner', text: real, cost: null }
    const model = (own.onCamera ? findSpeakingModel(result.board.picks?.speaking ?? DEFAULT_SPEAKING_MODEL) : findVideoModel(result.board.picks?.clip ?? DEFAULT_VIDEO_MODEL)) ?? findVideoModel(DEFAULT_VIDEO_MODEL)
    const long = own.clipSeconds?.[model.id]
    return paid(`${what} on ${model.name}`, long ? clipRate(model, own.clipSound || model.speaks === 'itself') * long : null)
  }
  const filmed = shot.source.type === 'clip'
  // A voice that is a clip's own is made again with the clip.
  if ((own.speech?.by === 'clip' || own.speech?.leftOut) && ['film-voice-missing', 'film-voice-order', 'film-voice-cut'].includes(item.id)) return newClip('Its clip again', 'Choose other seconds of it, or film it again.')
  switch (item.id) {
    case 'film-voice-missing': return item.take ? newTake() : free('Lay the voice again: check the shot\'s length and the take that plays, then render again.')
    case 'film-voice-order': return item.take ? newTake() : free('Lay the voice again in the order of the shots, then render again.')
    case 'film-voice-cut': return free(item.end && item.at >= plan.total - 0.2 ? 'Make the last shot longer, so the voice ends before the film does.' : 'Cut the line again from its take and give its shot the line\'s whole length.')
    case 'film-voice-over': return free('Make the first of the two shots as long as its line.')
    case 'film-blank': return free('Check the cut or the graphics at that moment, then render again.')
    case 'film-clip-held': return own.voice && own.voice.seconds > shot.duration - item.short ? newClip('A longer clip', 'Film a longer one, or choose another clip.') : free('End the shot where its clip ends.')
    case 'film-still':
    case 'film-open-still': return filmed ? newClip('A new clip that moves', 'Choose seconds where something moves, or film it again.') : free('Add movement there, or give allow the reason it holds.')
    case 'film-sketch': return shot.kind === 'motion' ? free('Write its motion graphics.') : newClip('Make its clip')
    case 'film-open-silent': return free('Start the music or the voice at 0:00.')
    case 'film-open-empty': return free('Start on a frame that shows what the film is about.')
    case 'film-text-zone': return free('Move it out from under the apps\' buttons and text.')
    case 'film-text-small': return free('Make it larger, or use fewer words.')
    case 'film-text-over': return free(item.picture ? 'Cut to the next shot sooner, or turn the subtitles off on this shot with "subtitles": false.' : 'Move the words up in the motion graphics, clear of the subtitles.')
    case 'film-words-late': return free('Show the words as the voice says them, from the take\'s word times.')
  }
}

async function stillAt(film, at, signal) {
  const { stdout } = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-ss', String(at), '-i', film, '-frames:v', '1', '-vf', 'scale=180:-2', '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '5', '-'], { signal, encoding: 'buffer', maxBuffer: 1 << 24 })
  return `data:image/jpeg;base64,${stdout.toString('base64')}`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { options, videoDir, round, fail, cancel } = startJob(`Usage: node film-check.mjs <video folder> --round <n> --variant <board> [--quality draft|final]
  Checks a film rendered before, as render.mjs checks each new one.`, { variant: { type: 'string' }, quality: { type: 'string', default: 'final' } })
  const finalDir = join(videoDir, FINAL_DIR)
  const recordFile = join(finalDir, `film-${options.quality}.json`)
  if (!options.variant || !QUALITIES[options.quality]) fail('Name the board with --variant, and the render with --quality draft or final.')
  if (!existsSync(recordFile)) fail(`No ${options.quality} film in ${relative(process.cwd(), finalDir)}. Render it first with render.mjs.`)
  const record = JSON.parse(readFileSync(recordFile, 'utf8'))
  const browser = await launchChromium()
  try {
    const result = await analyseRound(join(videoDir, round), browser)
    const plan = planFilm(result, options.variant, { videoDir, round, pictures: record.pictures })
    if (record.variant !== options.variant || filmStamp(plan, videoDir) !== record.stamp) fail('The board changed since this film was rendered. Render it again with render.mjs, which checks it too.')
    const check = await checkFilm({ film: join(finalDir, record.file), dir: join(finalDir, FILM_DIR), plan, result, videoDir, browser, signal: cancel.signal })
    writeFileSync(recordFile, `${JSON.stringify({ ...record, check }, null, 2)}\n`)
    printCheck(check)
  }
  catch (error) { fail(error?.message || error) }
  finally { await browser.close() }
  await buildRound(join(videoDir, round), { quiet: true })
}

// The check in the terminal, for the agent that ran it.
export function printCheck(check) {
  const lines = findingLines(check)
  console.log(lines.length ? `film check: ${lines.length} to fix or decide` : 'film check: nothing found')
  for (const line of lines) console.log(`  check: ${line}`)
  for (const item of check.findings.filter(each => each.kept)) console.log(`  kept: ${clock(item.at)} shot ${item.n} ${item.id}: ${item.kept}`)
  for (const line of [...check.skipped, ...check.failed]) console.log(`  not checked: ${line}`)
}
