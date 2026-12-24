import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { atlasClient, jobRecord, outputsOf, reportedCost } from '../../blockout/scripts/atlas.mjs'
import { GENERATED_DIR, readBuiltRound, readResults } from '../../blockout/scripts/generated.mjs'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { matchEnd, matchStart, motionPrompt } from './board.mjs'
import { buildRound, readFreshBoard } from './build.mjs'
import { shotPngs } from './frames.mjs'
import { startJob } from './job.mjs'
import { CLIPS_DIR, clipShown, keepFailure, nextClipNumber, readClips, writeClipUse } from './media.mjs'
import { speakingPrompt, speechWaits, writeLineSound } from './talking.mjs'
import { clipRate, DEFAULT_SPEAKING_MODEL, DEFAULT_VIDEO_MODEL, findSpeakingModel, findVideoModel, videoRequest } from './video-models.mjs'

// Makes a take of one shot's clip on Atlas Cloud: its start image and its motion prompt to the
// image-to-video model named with --model, else the one picked for the video's clips in the studio
// (picks.mjs), Kling 3.0 Std by default. The start image is, in order: the last frame of the motion shot
// before when the shot matches into it; the last frame of the shot before's chosen take when the shot
// continues it, or matches into a filmed one; the still named with --still; the clean frame when the
// shot's real screen is its own start image; else the newest still made for the shot with Make the
// picture. When the next shot is motion graphics that the shot matches into, the clip ends on that
// composition's first frame, sent as the model's end image, so the cut lands on the same picture. The
// take is kept as clips/<shot id>-clip-<n>.mp4 with a .json of how it was made, on which model and its
// cost, and its last frame as -last.png, and becomes the take the shot plays; then the round is built
// again so the animatic plays it in place of the frame. The clip is silent, as the voice and the sound
// are laid in the edit, unless the shot sets clipSound for sound made with it, such as someone speaking
// on camera; --sound on or off overrides that for one clip. It costs money each run: run it only when
// the user presses Make clip, or asks. --use picks another take of the shot to play, in the studio, the
// film and the export, and costs nothing; --use none goes back from real footage to what a model made, if
// anything. A shot that continues real footage (own.mjs) starts from its last frame, which then goes to
// the model: only with --own-frame, which the studio sends from a press that says so.
// Where someone speaks on camera (talking.mjs) the model is the one picked for that, HeyGen Avatar 6 by default. It gets
// the start picture and their line of the voice-over with quiet round it, as long as the shot, and the clip plays silent
// under the voice-over. A model that speaks the line itself gets the words in the prompt, and its clip is the shot's sound.

const job = startJob(`Usage: node clip.mjs <video folder> --round <n> --shot <label> [--model <id>] [--still <file in generated/>] [--sound on|off] [--own-frame] [--json]
  --use <file> plays that take of the shot instead, an earlier one. It costs nothing.
  e.g. node clip.mjs .storyboard/acme-demo --round 2 --shot A-shift--door`, { shot: { type: 'string' }, model: { type: 'string' }, still: { type: 'string' }, sound: { type: 'string' }, use: { type: 'string' }, 'own-frame': { type: 'boolean' } })
const { options, videoDir, round, say, fail, cancel } = job
if (!options.shot) fail('Name the shot with --shot.')
if (options.sound !== undefined && !['on', 'off'].includes(options.sound)) fail('--sound is on or off.')

const htmlFile = join(videoDir, `${round}.html`)
// Built again first when the user changed words since: a clip is never paid for old ones.
const board = await readFreshBoard(join(videoDir, round))
if (!board) fail(`No built storyboard round at ${relative(process.cwd(), htmlFile)}. Build it with round.mjs first.`)
const label = options.shot
const shot = board.shots[label]
if (!shot) fail(`No shot ${label} in ${round}. Its shots: ${Object.keys(board.shots).join(', ')}`)
if (options.use !== undefined) await useTake(options.use)
if (shot.kind === 'motion') fail(`Shot ${shot.n} is motion graphics, ${shot.composition?.file ?? `motion/${shot.id}.html`}: nothing to make. It plays live in the studio and is rendered with the film at export.`)
if (!shot.drawn || !shot.prompts?.motion) fail(`Shot ${shot.n} has no frame or no motion prompt yet in ${round}.`)
const model = shot.onCamera
  ? findSpeakingModel(options.model ?? board.picks?.speaking ?? DEFAULT_SPEAKING_MODEL) ?? findVideoModel(options.model)
  : findVideoModel(options.model ?? board.picks?.clip ?? DEFAULT_VIDEO_MODEL)
if (!model) fail(`The storyboard does not know the video model ${options.model}.`)
// The length the round's button shows and prices.
const seconds = shot.clipSeconds[model.id]
const speaks = shot.onCamera ? model.speaks ?? null : null
if (model.speaks === 'sound' && !speaks) fail(`${model.name} makes someone say a line on camera, and no one does in shot ${shot.n}. Turn on Speaks on camera for it, or pick another clip model.`)
const sound = speaks ? speaks === 'itself' : options.sound === undefined ? shot.clipSound === true : options.sound === 'on'
if (!seconds) fail(`Shot ${shot.n} is ${shot.duration} s, too long for ${model.name}'s longest clip of ${Math.max(...model.durations)} s. Split the shot, or pick another clip model.`)

const labels = board.boards.find(item => item.labels.includes(label)).labels
const waits = speaks === 'sound' && speechWaits(board.boards.find(item => item.labels.includes(label)), shot)
if (waits) fail(`Shot ${shot.n}: ${waits}`)
const prompt = speaks === 'itself' ? speakingPrompt(shot, board.voice.language) : speaks ? motionPrompt({ ...shot, clipSound: false }) : shot.prompts.motion
const speech = speaks && { speech: speaks === 'sound' ? { by: 'sound', who: shot.onCamera.id, said: shot.spoken, lines: shot.speech.sound.lines } : { by: 'clip', who: shot.onCamera.id, said: shot.spoken }, ...(prompt === shot.prompts.motion ? {} : { sent: prompt }) }
const before = board.shots[labels[labels.indexOf(label) - 1]] ?? null
const start = startImage()
const end = endImage()
let atlas
try { atlas = atlasClient({ lab: videoDir, kind: 'clip', signal: cancel.signal, onStatus: text => say('status', { text }), waitMinutes: 15 }) }
catch (error) { fail(error.message) }
job.hideKey(atlas.key)

const dir = join(videoDir, CLIPS_DIR)
mkdirSync(dir, { recursive: true })
const started = Date.now()
let record
let asked = false
try {
  const png = start.png ?? await cleanFrame()
  say('status', { text: `Uploading the start image (${start.kind === 'still' ? start.file : start.kind}) to Atlas Cloud` })
  const image = await atlas.upload(png, `${round}-${label}-start.png`, 'image/png')
  let endImage = null
  if (end) {
    say('status', { text: `Uploading the end image, shot ${end.next.n}'s first frame, to Atlas Cloud` })
    endImage = await atlas.upload(end.png, `${round}-${label}-end.png`, 'image/png')
  }
  const body = speaks === 'sound' ? { model: model.id, image, audio: await lineToSend(), motion_prompt: prompt } : videoRequest(model, { prompt, image, seconds, sound, lastFrame: true, endImage })
  say('status', { text: `Waiting for ${model.name}: a ${seconds} s clip` })
  asked = true
  const prediction = await atlas.run('generateVideo', body, model.name, Math.round(clipRate(model, sound) * seconds * 10000) / 10000)
  const [video, ...rest] = outputsOf(prediction)
  if (!video) throw new Error(`${model.name} finished with no video.`)
  const mp4 = await atlas.download(video, 'the clip')
  if (mp4.subarray(4, 8).toString('latin1') !== 'ftyp') throw new Error(`${model.name} sent something that is not an MP4 video.`)
  const number = nextClipNumber(videoDir, shot.id)
  const file = `${shot.id}-clip-${number}.mp4`
  // wx: never write over a clip that is there.
  writeFileSync(join(dir, file), mp4, { flag: 'wx' })
  const lastFrame = await saveLastFrame(file, rest[0])
  const cost = reportedCost(prediction)
  record = jobRecord({
    file,
    shot: shot.id,
    label,
    round,
    model: model.id,
    name: model.name,
    prompt: shot.prompts.motion,
    seconds,
    shotSeconds: shot.duration,
    start: { kind: start.kind, ...(start.file ? { file: start.file } : {}) },
    ...(end ? { end: { kind: 'first frame', shot: end.next.id, file: end.file } } : {}),
    sound: (sound && Boolean(model.audio)) || speaks === 'sound',
    ...speech,
    estimate: Math.round(clipRate(model, sound) * seconds * 10000) / 10000,
    ...(cost === undefined ? {} : { cost }),
    ...(lastFrame ? { lastFrame } : {}),
    prediction: prediction.id,
    created: new Date().toISOString(),
    took: Math.round((Date.now() - started) / 100) / 10,
  })
  writeFileSync(join(dir, file.replace(/\.mp4$/, '.json')), `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' })
  await writeClipUse(videoDir, shot.id, file)
  say('result', { result: record, shown: clipShown(record, shot.prompts.motion, readClips(videoDir).get(shot.id)?.length ?? number) })
  say('status', { text: 'Building the round again with the clip' })
  await buildRound(join(videoDir, round), { quiet: true })
}
catch (error) {
  // A clip the model was asked for and that failed stays listed in the studio, with its price.
  if (asked && !cancel.signal.aborted && !record) {
    keepFailure(dir, `${shot.id}-clip-`, '.mp4', { shot: shot.id, label, round, model: model.id, name: model.name, prompt: shot.prompts.motion, seconds, start: { kind: start.kind, ...(start.file ? { file: start.file } : {}) }, estimate: Math.round(clipRate(model, sound) * seconds * 10000) / 10000, took: Math.round((Date.now() - started) / 100) / 10 }, error)
  }
  fail(cancel.signal.aborted ? 'Cancelled. Nothing was saved.' : error?.message || error)
}
if (!options.json) console.log(relative(process.cwd(), join(dir, record.file)))
say('done', { files: [record.file] })

// Plays another take of the shot, a file in clips/: here, in the film and in the export.
async function useTake(file) {
  if (file === 'none') {
    await writeClipUse(videoDir, shot.id, null)
    await buildRound(join(videoDir, round), { quiet: true })
    say('done', { files: [], use: null })
    process.exit(0)
  }
  const take = readClips(videoDir).get(shot.id)?.find(record => record.file === file)
  if (!take) fail(`No take ${file} of shot ${shot.n}. Its takes: ${(readClips(videoDir).get(shot.id) ?? []).map(record => record.file).join(', ') || 'none yet'}`)
  await writeClipUse(videoDir, shot.id, file)
  await buildRound(join(videoDir, round), { quiet: true })
  if (!options.json) console.log(`Shot ${shot.n} plays ${file}`)
  say('done', { files: [], use: file })
  process.exit(0)
}

// The line as the voice-over has it, with quiet round it for as long as the shot plays, on Atlas Cloud: its address.
async function lineToSend() {
  const file = join(dir, `.${process.pid}-${shot.id}-line.mp3`)
  try {
    writeLineSound(videoDir, shot.speech.sound, seconds, file)
    say('status', { text: `Uploading ${shot.onCamera.name === 'Narrator' ? 'the line' : `${shot.onCamera.name}'s line`} to Atlas Cloud` })
    return await atlas.upload(readFileSync(file), `${round}-${label}-line.mp3`, 'audio/mpeg')
  }
  finally { rmSync(file, { force: true }) }
}

// The image the clip starts from: { kind, file, png }, png left out when the clean frame is drawn later.
function startImage() {
  const match = shot.transitionIn?.type === 'match' && before
  const graphics = matchStart(board, label, videoDir)
  if (graphics) {
    if (!graphics.drawn) fail(`Shot ${shot.n} matches out of shot ${graphics.before.n}'s motion graphics, but its last frame is not drawn: write ${graphics.before.composition?.file ?? `motion/${graphics.before.id}.html`}, then build ${round} again with round.mjs.`)
    return { kind: 'last frame', file: graphics.file, png: readFileSync(join(videoDir, graphics.file)) }
  }
  if (shot.continues || match) {
    if (!before) fail(`Shot ${shot.n} continues the shot before, but it is the first shot.`)
    const clip = before.clips.find(item => item.file === before.clipChosen && item.lastFrame) ?? before.clips.find(item => !item.own && !item.stale && item.lastFrame)
    if (!clip) fail(`Shot ${shot.n} continues shot ${before.n}: make shot ${before.n}'s clip first. Its last frame starts this one.`)
    if (clip.own && !options['own-frame']) fail(`Shot ${before.n} is real footage, which never goes to a model by itself. Make shot ${shot.n}'s clip from it with the button in the studio, or with --own-frame once the user says so.`)
    return { kind: 'last frame', file: clip.lastFrame, png: readFileSync(join(videoDir, clip.lastFrame)) }
  }
  if (options.still) {
    const file = join(videoDir, GENERATED_DIR, options.still)
    if (!/^[\w.-]+\.png$/.test(options.still) || !existsSync(file)) fail(`No still ${options.still} in ${GENERATED_DIR}/.`)
    return { kind: 'still', file: options.still, png: readFileSync(file) }
  }
  if (shot.still === 'frame') return { kind: 'frame' }
  const still = readResults(videoDir, round).find(result => result.label === label)
  if (!still) fail(`Shot ${shot.n} has no still yet. Make one with Make the picture (key I) in the studio's Make tab, pick it, then make the clip.`)
  return { kind: 'still', file: still.file, png: readFileSync(join(videoDir, GENERATED_DIR, still.file)) }
}

// The image the clip ends on, by matchEnd, the rule the export follows too: the first frame of the next
// shot's motion graphics when that shot matches into this one, { next, file, png }; else null.
function endImage() {
  const end = matchEnd(board, label, videoDir)
  if (!end) return null
  const { next } = end
  // Said in the round's warnings: a speaking model's clip ends where it ends.
  if (speaks && !model.end) return null
  if (!model.end) fail(`Shot ${shot.n} matches into shot ${next.n}, so its clip ends on that shot's first frame, but ${model.name} takes no end image. Pick a model that does, such as Kling 3.0 or Seedance 2.0.`)
  if (!end.drawn) fail(`Shot ${shot.n} matches into shot ${next.n}, but its first frame is not drawn: write ${next.composition?.file ?? `motion/${next.id}.html`}, then build ${round} again with round.mjs.`)
  return { next, file: end.file, png: readFileSync(join(videoDir, end.file)) }
}

// The shot's frame without labels or marks, at the video's size, from the round file: its real
// screenshot is the start image.
async function cleanFrame() {
  const built = readBuiltRound(htmlFile)
  const workDir = join(videoDir, '.build', round)
  mkdirSync(workDir, { recursive: true })
  const clean = join(workDir, `${label}.clip-start.png`)
  const browser = await launchChromium()
  try {
    await shotPngs(browser, { label, svg: built.svgs[label], overlay: '' }, built.canvas[label], { workDir, clean })
  }
  finally {
    await browser.close()
  }
  return readFileSync(clean)
}

// The clip's last frame, for a shot that continues this one: the image the model sent back with it,
// else the last frame ffmpeg finds. null when there is neither.
async function saveLastFrame(file, url) {
  const name = file.replace(/\.mp4$/, '-last.png')
  if (url) {
    const bytes = await atlas.download(url, 'the last frame')
    if (bytes.subarray(1, 4).toString('latin1') === 'PNG') {
      writeFileSync(join(dir, name), bytes)
      return name
    }
    const raw = join(dir, file.replace(/\.mp4$/, '-last.raw'))
    writeFileSync(raw, bytes)
    return ffmpegFrame(['-i', raw], name, raw)
  }
  return ffmpegFrame(['-sseof', '-0.1', '-i', join(dir, file)], name)
}

function ffmpegFrame(input, name, remove) {
  try {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...input, '-frames:v', '1', '-update', '1', join(dir, name)], { stdio: 'ignore' })
    return existsSync(join(dir, name)) ? name : null
  }
  catch {
    return null
  }
  finally {
    if (remove) rmSync(remove, { force: true })
  }
}
