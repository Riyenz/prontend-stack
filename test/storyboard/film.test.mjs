// The whole film, on the film fixture: a 6 s board of a filmed shot and one film-long composition
// played as two shots by range, the last the end card, joined by a fade, with a take of the voice-over
// spoken with say and its word times, a music take, a sound effect in the composition and subtitles;
// and a board of a shot for each thing a filmed shot can show. Its composition is a small one written
// for the test, its display font one of this Mac's. Checks: which subtitles show, with their look; in
// the studio, the composition seeked at from + t in both of its shots, within a frame, its sound effect
// in step under the Sound switch, and the subtitles drawn as the film draws them; Ready to post at
// 1440 x 900 and 390 x 844, light and dark, the film rendered from Render film through serve.mjs with
// HyperFrames, mid-render and done; the MP4's length, frames, burnt-in subtitles, music level and
// loudness read back; the project of the other board with each fallback and what it says is missing;
// the HyperFrames version from the brief, else a package.json, and the music lines. Nothing is spent.
// storyboard.test.mjs runs it after motion.test.mjs.
// Run: node test/storyboard/film.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { analyseRound } from '../../skills/storyboard/scripts/analyse.mjs'
import { MUSIC_CARVE, MUSIC_LEVELS, readBrief } from '../../skills/storyboard/scripts/board.mjs'
import { hyperframesVersion, loudness, musicBed, planFilm, writeProject } from '../../skills/storyboard/scripts/film.mjs'
import { readMusic } from '../../skills/storyboard/scripts/media.mjs'
import { startStudio } from '../studio.mjs'
import { sayTake } from './say-take.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const exec = promisify(execFile)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-film-'))
const videoDir = join(repo, '.storyboard/film')
cpSync(join(here, 'film/video'), videoDir, { recursive: true })
cpSync(join(here, 'film/demo'), join(repo, 'videos/demo'), { recursive: true })
const ffmpeg = args => exec('ffmpeg', ['-y', '-loglevel', 'error', ...args])
await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=1200:d=0.4', join(repo, 'videos/demo/tick.wav')])
mkdirSync(join(videoDir, 'music'))
await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=220:d=8', '-f', 'lavfi', '-i', 'sine=f=330:d=8', '-filter_complex', 'amix=inputs=2', join(videoDir, 'music/bed.wav')])
mkdirSync(join(repo, 'fonts'))
copyFileSync('/System/Library/Fonts/Supplemental/Arial Black.ttf', join(repo, 'fonts/display.ttf'))
// The mean level of a stretch of a sound file, in dB.
const level = async (file, from, to) => Number(/mean_volume: (-?[\d.]+) dB/.exec((await exec('ffmpeg', ['-hide_banner', '-ss', String(from), '-t', String(to - from), '-i', file, '-af', 'volumedetect', '-f', 'null', '-'])).stderr)[1])
// WHISPER_CLI=none: the take's word times are its own, as the voice model's speech-to-text sends them.
const quiet = { PRONTEND_CACHE: process.env.PRONTEND_CACHE, WHISPER_CLI: 'none' }
async function run(script, args) {
  try {
    const { stdout, stderr } = await exec(process.execPath, [join(skills, 'storyboard/scripts', script), ...args], { cwd: repo, env: { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', ...quiet }, encoding: 'utf8', maxBuffer: 1 << 26 })
    return { code: 0, out: stdout + stderr }
  }
  catch (error) {
    return { code: error.code, out: `${error.stdout}${error.stderr}` }
  }
}
const built = () => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, 'round-1.html'), 'utf8'))[1])
const build = async () => {
  const done = await run('round.mjs', ['.storyboard/film/round-1'])
  assert.equal(done.code, 0, done.out)
  return built()
}

// No colour written in film.css: only the studio's tokens.
const filmCss = readFileSync(join(skills, 'design-loop/scripts/film.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
assert.deepEqual(filmCss.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|lab)\(/gi) ?? [], [], 'film.css writes colours only as tokens')

// ---- One film-long composition played as two shots by range.
let board = await build()
const L = id => `A-cut--${id}`
const cut = board.boards.find(item => item.variant === 'A-cut')
assert.deepEqual(cut.subtitles, { on: true, chunks: [] }, 'no take yet, no words')
assert.deepEqual([board.brand[0].hex, board.displayFont.family, board.displayFont.src.slice(0, 21)], ['#e8590c', null, 'data:font/ttf;base64,'], 'the display font from the repo\'s root, as a data: URL')
assert.deepEqual(['grow', 'pop'].map(id => [board.shots[L(id)].composition.from, board.shots[L(id)].composition.to, board.shots[L(id)].composition.duration, board.shots[L(id)].composition.length]), [[0, 2, 2, 4], [2, 4, 2, 4]])
ok('one film-long composition played as two shots by range; the display font from the repo\'s root')

// ---- What was made: a clip for the filmed shot, a take of the voice-over, and for the other board two
// shots with takes of their clip and a picture. Some takes are from when a clip had a preview and a
// final: "final" has an old final and a newer take on Kling, and plays its final; "preview" has an old
// preview and a newer take, and plays the preview, the take chosen in use.json.
const media = join(repo, 'media')
mkdirSync(media)
mkdirSync(join(videoDir, 'clips'))
const clip = async (label, file, { colour, pass, model = 'bytedance/seedance-2.0/image-to-video', name = 'Seedance 2.0', created = '2026-12-01T10:00:00.000Z' } = {}) => {
  await ffmpeg(['-f', 'lavfi', '-i', `${colour ? `color=c=${colour}:` : 'testsrc2='}size=270x480:rate=30`, '-t', '3', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(videoDir, `clips/${file}`)])
  writeFileSync(join(videoDir, `clips/${file.replace(/\.mp4$/, '.json')}`), JSON.stringify({ file, round: 'round-1', shot: label.split('--')[1], label, ...(pass ? { pass } : {}), model, name, seconds: 3, prompt: board.shots[label].prompts.motion, start: { kind: 'still' }, estimate: 0, created }))
}
const KLING = { model: 'kwaivgi/kling-v3.0-std/image-to-video', name: 'Kling 3.0 Std', created: '2026-12-01T11:00:00.000Z' }
await clip(L('open'), 'open-clip-1.mp4', { colour: '0x4f6d8a' })
await clip('B-falls--final', 'final-final-1.mp4', { pass: 'final' })
await clip('B-falls--final', 'final-clip-2.mp4', KLING)
await clip('B-falls--preview', 'preview-draft-1.mp4', { pass: 'draft' })
await clip('B-falls--preview', 'preview-clip-2.mp4', KLING)
writeFileSync(join(videoDir, 'clips/use.json'), JSON.stringify({ preview: 'preview-draft-1.mp4' }))
mkdirSync(join(videoDir, 'generated'))
await ffmpeg(['-f', 'lavfi', '-i', 'color=c=0xb07a4a:size=270x480', '-frames:v', '1', join(videoDir, 'generated/round-1-B-falls--picture-1.png')])
writeFileSync(join(videoDir, 'generated/round-1-B-falls--picture-1.json'), JSON.stringify({ file: 'round-1-B-falls--picture-1.png', round: 'round-1', label: 'B-falls--picture', model: 'google/nano-banana-2.1/edit', name: 'Nano Banana 2.1', prompt: 'fixture', size: [270, 480], created: '2026-12-01T10:00:00.000Z', seconds: 20, cost: 0.039 }))
// The take: each line spoken with say, laid one after another with a pause, each cut kept.
mkdirSync(join(videoDir, 'voice'))
mkdirSync(join(videoDir, 'voice-takes'))
const lines = [['open', 'Doors open at seven.'], ['grow', 'Everyone clocks in.'], ['pop', 'Done.']]
const round = value => Math.round(value * 1000) / 1000
const takeLines = []
let at = 0.3
const parts = []
for (const [id, said] of lines) {
  const wav = join(media, `${id}.wav`)
  sayTake(wav, [said])
  await ffmpeg(['-i', wav, join(videoDir, `voice/${id}-take1.mp3`)])
  const seconds = Number((await exec('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(videoDir, `voice/${id}-take1.mp3`)])).stdout)
  // Its words spread over the speech, as the voice model's speech-to-text sends them back: say leads
  // with 0.25 s of quiet and ends with 0.3 s.
  const spoken = said.split(' ')
  const each = (seconds - 0.55) / spoken.length
  const words = spoken.map((word, index) => ({ word, start: round(0.25 + index * each), end: round(0.25 + (index + 1) * each) }))
  takeLines.push({ shot: id, said, file: `${id}-take1.mp3`, seconds, from: at, words })
  parts.push(wav)
  at += seconds + 0.4
}
// The take: 0.3 s of quiet, then each line with 0.4 s after it.
const inputs = ['-f', 'lavfi', '-t', '0.3', '-i', 'anullsrc=r=24000:cl=mono']
parts.forEach(part => inputs.push('-i', part, '-f', 'lavfi', '-t', '0.4', '-i', 'anullsrc=r=24000:cl=mono'))
await ffmpeg([...inputs, '-filter_complex', `${Array.from({ length: parts.length * 2 + 1 }, (_, index) => `[${index}:a]`).join('')}concat=n=${parts.length * 2 + 1}:v=0:a=1[take]`, '-map', '[take]', join(videoDir, 'voice-takes/take-1.mp3')])
writeFileSync(join(videoDir, 'voice-takes/take-1.json'), JSON.stringify({ file: 'take-1.mp3', take: 1, variant: 'A-cut', voice: 'Kore', seconds: at, created: '2026-12-01T10:00:00.000Z', cost: 0, words: { by: 'words' }, lines: takeLines }))
board = await build()
// The subtitles, from the take's words: a phrase of at most 3 words at a time, plain over footage and
// on a pill over motion graphics, none on the end card.
const track = board.boards.find(item => item.variant === 'A-cut').subtitles
assert.deepEqual(track.chunks.map(chunk => [chunk.words.map(word => word.text).join(' '), chunk.over]), [['Doors open', 'footage'], ['at seven.', 'footage'], ['Everyone clocks in.', 'motion']], 'none on the end card')
assert.deepEqual(board.boards.find(item => item.variant === 'A-cut').labels.map(label => board.shots[label].subtitleState), ['shown', 'shown', 'card'])
// The middle of each phrase, and the word being said then.
const middles = track.chunks.map(chunk => ({ at: (chunk.start + chunk.end) / 2, chunk }))
const saidAt = ({ at, chunk }) => chunk.words.filter(word => word.start <= at).at(-1)?.text ?? chunk.words[0].text
ok('subtitles from the take\'s words: phrases of at most 3 words, plain over footage, on a pill over motion graphics, none on the end card')
assert.equal(board.shots[L('open')].clipChosen, 'open-clip-1.mp4')
assert.ok(board.shots[L('grow')].voice && !board.boards.find(item => item.variant === 'A-cut').takes[0].stale, 'the take is fresh and cut per shot')
assert.deepEqual(board.boards.find(item => item.variant === 'A-cut').film.missing, [], 'the film has everything it needs')
assert.deepEqual({ takes: board.music.takes, use: board.music.use, level: board.music.level, startAt: board.music.startAt, brief: board.music.brief }, { takes: [], use: null, level: 'normal', startAt: 0, brief: 'music/bed.wav' })
assert.equal(board.boards.find(item => item.variant === 'A-cut').film.music, 'Music: music/bed.wav, dipping while the narrator speaks', 'with no take picked, the brief\'s bed')
// A music take picked in music/use.json: a second of quiet, then a tone; the film opens a second in.
await ffmpeg(['-f', 'lavfi', '-i', "aevalsrc='if(gte(t,1),0.25*sin(2*PI*330*t),0)|if(gte(t,1),0.25*sin(2*PI*330*t),0)':d=10:s=48000", join(videoDir, 'music/take-1.wav')])
writeFileSync(join(videoDir, 'music/take-1.json'), JSON.stringify({ n: 1, file: 'take-1.wav', model: 'fixture', prompt: 'a calm tone', seconds: 10, price: 0, at: '2026-12-01T10:00:00.000Z' }))
writeFileSync(join(videoDir, 'music/use.json'), JSON.stringify({ use: 1, level: 'normal', startAt: 1 }))
board = await build()
assert.deepEqual([board.music.use, board.boards.find(item => item.variant === 'A-cut').film.music], [1, 'Music: take 1, normal, dipping while the narrator speaks'])

// ---- The studio.
const browser = await launchChromium()
const errors = []
const roundUrl = pathToFileURL(join(videoDir, 'round-1.html')).href
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open({ colorScheme = 'light', options = DESKTOP, hash = '#b=board', helper = false } = {}) {
  const context = await browser.newContext({ ...options, colorScheme })
  // Playwright sets navigator.webdriver, which stops the studio from reading inbox.js. Hide it.
  if (helper) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
  page.on('request', request => !/^(file|data|blob|about):/.test(request.url()) && !request.url().startsWith('http://127.0.0.1:') && errors.push(`network: ${request.url()}`))
  await page.goto(roundUrl + hash)
  await page.waitForSelector('body[data-ready="true"]')
  if (helper) await page.waitForFunction(() => document.body.dataset.agent === 'listening', null, { timeout: 8000 })
  return page
}
const shoot = (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
const page = await open()
assert.ok(await page.evaluate(async () => {
  prepareMotion(currentBoard())
  for (const deadline = Date.now() + 10000; Date.now() < deadline;) {
    if ([...motionGroups.values()].every(group => group.ready)) return true
    await new Promise(done => setTimeout(done, 50))
  }
  return false
}), 'both shots of the composition load')

// One composition drives two shots: each seeks it at its from + t, within a frame of the playhead.
const samples = await page.evaluate(async (labels) => {
  stopPlaying()
  playhead = BOARD.shots[labels[0]].in
  startPlaying(BOARD.shots[labels[1]].out - 0.05)
  const seen = []
  await new Promise((done) => {
    const sample = () => {
      if (!playing) return done()
      const shot = shotAt(currentBoard(), playhead)
      const group = motionGroups.get(shot.label)
      if (labels.includes(shot.label) && group?.frame) seen.push([shot.label, shot.composition.from + playhead - shot.in, group.frame.contentWindow.__timelines.main.time()])
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  return seen
}, [L('grow'), L('pop')])
for (const label of [L('grow'), L('pop')]) assert.ok(samples.filter(([shot]) => shot === label).length > 20, `${label} sampled`)
const drift = Math.max(...samples.map(([, want, time]) => Math.abs(want - time)))
assert.ok(drift < 1 / 30, `each shot seeks the composition at from + t, within a frame: ${drift}`)
assert.ok(samples.some(([shot, , time]) => shot === L('pop') && time > 3), 'the second shot plays the second half')
ok(`one composition drives two shots: each seeks it at from + t, at most ${Math.round(drift * 1000)} ms off over ${samples.length} frames`)

// Its sound effect sounds in step, under the Sound switch.
const tick = await page.evaluate(async (label) => {
  const shot = BOARD.shots[label]
  const effect = shot.composition.effects[0]
  stopPlaying()
  voiceOn = true
  playhead = shot.in + effect.start - shot.composition.from + 0.05
  startPlaying(shot.in + effect.start - shot.composition.from + 0.35)
  await new Promise(done => setTimeout(done, 200))
  const audio = effectSounds.get(label + ' 0')
  const want = effect.mediaStart + (shot.composition.from + playhead - shot.in) - effect.start
  const step = { src: audio?.src.split('/').slice(-2).join('/'), playing: audio ? !audio.paused : false, off: Math.abs((audio?.currentTime ?? 0) - want) }
  stopPlaying()
  voiceOn = false
  playhead = shot.in + effect.start - shot.composition.from + 0.05
  startPlaying(shot.in + effect.start - shot.composition.from + 0.35)
  await new Promise(done => setTimeout(done, 150))
  step.mutedSilent = [...effectSounds.values()].every(item => item.paused)
  stopPlaying()
  voiceOn = true
  return step
}, L('pop'))
assert.deepEqual({ ...tick, off: tick.off < 0.2 }, { src: 'demo/tick.wav', playing: true, off: true, mutedSilent: true }, JSON.stringify(tick))
ok(`the composition's sound effect plays in step, ${Math.round(tick.off * 1000)} ms off, and not with the sound off`)

// The subtitles in the animatic as the film draws them: the phrase at the playhead in the display
// font, the word being said in the brand colour, plain over footage and a pill over motion graphics,
// the phrase's middle at 74 % of the frame, its type 0.0704 of the frame's width; none on the end card.
// Sound off, so the board keeps the film's time: with it on, the words follow the line the board plays,
// which starts from its shot's cut here (voice.test.mjs holds that).
const words = await page.evaluate(async (times) => {
  voiceOn = false
  const at = async (t) => {
    stopPlaying()
    playhead = t
    startPlaying(t + 0.3)
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
    playhead = t
    renderSubtitles()
    const box = deviceWrap.getBoundingClientRect()
    const shown = document.querySelector('.board-subs')
    const line = shown.querySelector('.board-subs-line')
    // Where the phrase sits in the film: the rise in, 0.12 em over 0.12 s, is the studio's alone.
    for (const animation of line.getAnimations()) animation.finish()
    const style = getComputedStyle(line)
    const where = line.getBoundingClientRect()
    const said = shown.querySelector('.board-sub-word[data-said="true"]')
    const seen = shown.hidden
      ? null
      : {
          text: line.textContent,
          said: said.textContent,
          colour: getComputedStyle(said).color,
          over: shown.dataset.over,
          middle: Math.round(((where.top + where.bottom) / 2 - box.top - deviceWrap.clientTop) / deviceWrap.clientHeight * 100),
          size: Math.round(Number.parseFloat(style.fontSize) / BOARD.frame[0] * 1000) / 1000,
          font: style.fontFamily.split(',')[0],
          loaded: document.fonts.check('900 12px "Board Display"'),
        }
    stopPlaying()
    return seen
  }
  const seen = []
  for (const time of times) seen.push(await at(time))
  voiceOn = true
  return seen
}, [...middles.map(item => item.at), 5])
const drawn = { colour: 'rgb(232, 89, 12)', middle: 74, font: '"Board Display"', loaded: true }
assert.deepEqual(words, [...middles.map(item => ({ ...drawn, text: item.chunk.words.map(word => word.text).join(''), said: saidAt(item), over: item.chunk.over, size: item.chunk.over === 'motion' ? 0.059 : 0.07 })), null])
await shoot(page, 'film-subtitles.png')
// Paused at times either side of each edge, in a phrase's lead, just before and after each word starts
// and before the phrase leaves: the phrase shown and its word marked, -1 for none, to hold against the
// film's page at the same times once it is written.
const edgeTimes = track.chunks.flatMap(chunk => [chunk.start + 0.01, ...chunk.words.flatMap(word => [word.start - 0.01, word.start + 0.01]), chunk.end - 0.01, chunk.end + 0.01]).filter(time => time >= 0)
const pausedFrames = await page.evaluate(times => times.map((time) => {
  seek(currentBoard(), time)
  const layer = document.querySelector('.board-subs')
  const shown = [...layer.querySelectorAll('.board-sub-word')]
  return [playhead, layer.hidden ? '' : `${shown.map(word => word.textContent).join(' ')} [${shown.findIndex(word => word.dataset.said === 'true')}]`]
}), edgeTimes)
assert.ok(pausedFrames.some(([, shown]) => shown.endsWith('[-1]')), 'paused in a phrase\'s lead, none of its words marked yet')
await page.context().close()
ok('subtitles in the animatic: the display font, the word being said in the brand colour, plain over footage, a pill over motion graphics, none on the end card')

// ---- Ready to post, through the studio server: Render film runs HyperFrames on this Mac. A helper
// waits for notes.
const studio = await startStudio({ PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none' })
const inbox = spawn(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), '.storyboard/film'], { cwd: repo, env: { ...process.env, ...quiet, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' } })
let inboxOut = ''
inbox.stdout.on('data', (chunk) => { inboxOut += chunk })
inbox.stderr.on('data', (chunk) => { inboxOut += chunk })
const exporter = await open({ hash: '#b=export', helper: true })
assert.equal(await exporter.evaluate(() => document.body.dataset.boardView), 'export')
assert.deepEqual(await exporter.locator('.film-render').allTextContents(), ['Render film'])
assert.match(await exporter.locator('.film-empty').innerText(), /^The film needs a render first\./)
assert.equal(await exporter.locator('.film-music').innerText(), 'Music: take 1, normal, dipping while the narrator speaks.')
assert.equal(await exporter.locator('.film-subtitles').innerText(), 'Subtitles: burned in.')
assert.match(await exporter.locator('.film-missing').innerText(), /Nothing missing/)
await exporter.click('.film-render')
await exporter.waitForFunction(() => /^Rendering the film: drawing frame/.test(document.querySelector('.film-progress-line')?.textContent ?? ''), null, { timeout: 120000 })
assert.match(await exporter.locator('.film-progress-line').innerText(), /^Rendering the film: drawing frame \d+ of 180 · \d+ %$/)
await shoot(exporter, 'film-export-rendering.png')
await exporter.waitForSelector('.film-video', { timeout: 480000 })
const card = await exporter.evaluate(() => ({
  src: document.querySelector('.film-video').getAttribute('src').split('?')[0],
  download: [document.querySelector('.film-download').getAttribute('href'), document.querySelector('.film-download').getAttribute('download'), document.querySelector('.film-download').textContent],
  stills: document.querySelectorAll('.film-still img').length,
  facts: document.querySelector('.film-facts').textContent,
  made: document.querySelector('.film-made').textContent,
  stale: document.querySelectorAll('.film-stale').length,
  loudness: document.querySelector('.film-loudness').textContent,
}))
assert.deepEqual({ ...card, facts: card.facts.split(' · ').slice(0, 4), made: /with HyperFrames 0\.8\.231\.$/.test(card.made) }, { src: 'final/film-final.mp4', download: ['final/film-final.mp4', 'film-A-cut-final.mp4', 'Download film'], stills: 3, facts: ['Film', 'MP4', '6 s', '270 × 480'], made: true, stale: 0, loudness: card.loudness })
// The film shows while its check runs; the round is built again once it ends. The fixture's shots are
// plain colours, so the check says they are empty and the opening is still, and finds the voice whole; the
// helper that waits for notes gets the same list.
await exporter.waitForFunction(() => jobs.size === 0, null, { timeout: 60000 })
// The record keeps the film's size and the stamp of what it was made of; the build after the render
// plans the same film, so the render is not stale.
const rendered = built().boards.find(item => item.variant === 'A-cut').film.renders.final
assert.deepEqual([rendered.bytes, rendered.stale, /^[0-9a-f]{16}$/.test(rendered.stamp)], [statSync(join(videoDir, 'final/film-final.mp4')).size, false, true], 'the render is made from the board as it is')
assert.deepEqual(rendered.check.failed, [])
const foundIn = rendered.check.findings.map(item => item.id)
assert.ok(foundIn.includes('film-open-empty') && foundIn.includes('film-open-still') && !foundIn.some(id => /voice|silent|text|sketch|held/.test(id)), `what the check found: ${foundIn}`)
assert.match(await exporter.locator('.film-check').innerText(), /^\d+ things to check in the film$/)
const notes = ['notes/queue', 'notes'].flatMap(folder => { try { return readdirSync(join(videoDir, folder)).filter(name => name.endsWith('.md')).map(name => readFileSync(join(videoDir, folder, name), 'utf8')) } catch { return [] } })
assert.equal(notes.length, 1, 'one note to the agent')
assert.match(notes[0], /its check found \d things\.[\s\S]*- 0:00 shot 1 film-open-empty: [\s\S]*Next: use the storyboard skill\./)
assert.match(card.loudness, /^Loudness −1[45]\.\d LUFS, on the aim of about −15\.$/)
await exporter.evaluate(() => new Promise(done => document.querySelector('.film-video').readyState >= 2 ? done() : document.querySelector('.film-video').addEventListener('loadeddata', done, { once: true })))
await shoot(exporter, 'film-export-done.png')
await exporter.context().close()
ok('Ready to post: Render film runs on this Mac through the studio server, its progress in plain words, then the film with Download film, its facts, a still a shot and its loudness, made from the board as it is; then its check, in the studio and to the agent')

for (const [size, options] of [['desktop', DESKTOP], ['phone', PHONE]]) {
  for (const colorScheme of ['light', 'dark']) {
    const view = await open({ colorScheme, options, hash: '#b=export' })
    await view.waitForSelector('.film-video')
    const fit = await view.evaluate(() => ({
      wide: document.documentElement.scrollWidth <= innerWidth,
      targets: [...document.querySelectorAll('.film-download, .film-again, .film-handoff-head')].map(node => Math.round(node.getBoundingClientRect().height)),
    }))
    assert.ok(fit.wide, `${size} ${colorScheme}: nothing wider than the screen`)
    if (size === 'phone') assert.ok(fit.targets.every(height => height >= 44), `44 px targets: ${fit.targets}`)
    await shoot(view, `film-export-${size}-${colorScheme}.png`)
    await view.context().close()
  }
}
inbox.kill('SIGTERM')
await studio.stop()
ok('Ready to post at 1440 x 900 and 390 x 844, light and dark: no sideways scroll, 44 px targets on a phone')

// ---- The render: its length, frames, subtitles and loudness, read back.
const film = join(videoDir, 'final/film-final.mp4')
const record = JSON.parse(readFileSync(join(videoDir, 'final/film-final.json'), 'utf8'))
const length = Number((await exec('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', film])).stdout)
assert.ok(Math.abs(length - 6) < 0.1, `the film runs 6 s: ${length}`)
const lufs = await loudness(film)
assert.ok(Math.abs(lufs - -15) <= 1, `about -15 LUFS: ${lufs}`)
assert.ok(Math.abs(lufs - record.lufs) <= 0.2, `the record's loudness is the file's: ${record.lufs} and ${lufs}`)
assert.deepEqual([record.hyperframes, record.hyperframesFrom, record.music, record.missing, record.stills.length], ['0.8.231', 'brief.md', 'music/take-1.wav', [], 3])
// A pixel of a frame, as [r, g, b].
const pixel = async (t, x, y) => [...(await exec('ffmpeg', ['-loglevel', 'error', '-ss', String(t), '-i', film, '-frames:v', '1', '-vf', `format=rgb24,crop=2:2:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' })).stdout].slice(0, 3)
const near = (rgb, hex, by = 40) => rgb.every((value, index) => Math.abs(value - Number.parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16)) <= by)
assert.ok(near(await pixel(0.7, 10, 10), '#4f6d8a'), 'shot 1 shows its clip')
assert.ok(near(await pixel(3.2, 10, 10), '#d9f2ea'), 'shot 2 shows the first half of the composition, on mint')
assert.ok(near(await pixel(5.5, 10, 10), '#1d2b4f'), 'shot 3 shows the second half, on navy')
assert.ok(near(await pixel(5.5, 135, 240), '#f4c542'), 'its dot has popped')
// The subtitles burnt in as the animatic draws them: white over footage, a white pill over the motion
// graphics, the word being said in coral, around 74 % of the height; none on the end card.
const band = async (t) => {
  const { stdout } = await exec('ffmpeg', ['-loglevel', 'error', '-ss', String(t), '-i', film, '-frames:v', '1', '-vf', 'crop=270:60:0:325', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer', maxBuffer: 1 << 24 })
  const count = { coral: 0, white: 0, dark: 0 }
  for (let i = 0; i < stdout.length; i += 3) {
    const [r, g, b] = [stdout[i], stdout[i + 1], stdout[i + 2]]
    if (r > 190 && g > 50 && g < 140 && b < 80) count.coral++
    if (r > 245 && g > 245 && b > 245) count.white++
    if (r < 70 && g < 70 && b < 70) count.dark++
  }
  return count
}
const overFootage = await band(middles[0].at)
const overGraphics = await band(middles[2].at)
const onEndCard = await band(5)
assert.ok(overFootage.coral > 15 && overFootage.white > 30 && overFootage.white < 1200, `plain white words over footage, the word being said in coral: ${JSON.stringify(overFootage)}`)
assert.ok(overGraphics.coral > 15 && overGraphics.white > 2000 && overGraphics.dark > 30, `dark words on a white pill over motion graphics: ${JSON.stringify(overGraphics)}`)
assert.deepEqual(onEndCard, { coral: 0, white: 0, dark: 0 }, 'none on the end card')
// Each shot's still is taken mid-line where its subtitles show, so the stills show them too.
const cuts = board.boards.find(item => item.variant === 'A-cut').subtitles.chunks
assert.deepEqual(record.stills.map(still => cuts.some(chunk => still.at > chunk.start && still.at < chunk.end)), [true, true, false], `stills at ${record.stills.map(still => still.at)}`)
for (const still of record.stills.slice(0, 2)) assert.ok((await band(still.at)).coral > 15, `shot ${still.n}'s still shows its subtitle`)
// The sound: the take laid whole from its first line on the first shot, the bed, the tick.
const project = join(videoDir, 'final/film')
// The film's page, the frames the render draws, at the times the animatic was paused: the same phrase
// and the same word marked at each.
const filmPage = await browser.newPage()
await filmPage.goto(pathToFileURL(join(project, 'index.html')).href)
await filmPage.waitForFunction(() => window.__timelines?.film)
const filmFrames = await filmPage.evaluate(times => times.map((time) => {
  window.__timelines.film.seek(time)
  const layer = document.querySelector('.board-subs')
  const shown = [...layer.querySelectorAll('.board-sub-word')]
  return layer.hidden ? '' : `${shown.map(word => word.textContent).join(' ')} [${shown.findIndex(word => word.dataset.said === 'true')}]`
}), pausedFrames.map(([time]) => time))
await filmPage.close()
assert.deepEqual(filmFrames, pausedFrames.map(([, shown]) => shown), 'the film\'s frame shows what the paused animatic does')
ok(`the film's frames and the paused animatic agree at ${pausedFrames.length} times around each phrase's and word's start and end: ${[...new Set(filmFrames.filter(Boolean))].join(' | ')}`)
assert.deepEqual(readdirSync(join(project, 'media')).sort(), ['01-open.mp4', '02-grow.mp4', '03-pop.mp4', 'display.ttf', 'music.wav', 'sounds.wav', 'voice.wav'])
// The music take from its second second, evened by the gain kept with it and at the normal level; the
// voice carves it in HyperFrames, so the file itself does not dip.
const source = await level(join(videoDir, 'music/take-1.wav'), 2, 4)
const even = readMusic(videoDir).takes.find(take => take.n === 1).gain
const { gain } = MUSIC_LEVELS.normal
const underVoice = await level(join(project, 'media/music.wav'), 0.5, 1)
assert.ok(Math.abs(underVoice - (source + even + gain)) < 1, `the music plays evened by ${even} dB at ${gain} dB: ${underVoice} dB from ${source} dB`)
const carve = /<audio id="music"[^>]*data-fx-carve="([^"]+)"/.exec(readFileSync(join(project, 'index.html'), 'utf8'))?.[1]
assert.deepEqual(JSON.parse(carve.replaceAll('&quot;', '"')), { enabled: true, sources: ['voice'], strength: MUSIC_CARVE }, 'the bed carved under the voice')
const { stderr: silences } = await exec('ffmpeg', ['-hide_banner', '-i', join(project, 'media/voice.wav'), '-af', 'silencedetect=n=-40dB:d=0.05', '-f', 'null', '-'])
const firstWord = Number(/silence_end: ([\d.]+)/.exec(silences)?.[1] ?? 0)
assert.ok(firstWord < 0.45, `the take's first line starts with the film: ${firstWord}`)
const html = readFileSync(join(project, 'index.html'), 'utf8')
assert.match(html, /data-composition-id="film"/)
assert.match(html, /"text":"clocks"/)
assert.match(readFileSync(join(project, 'package.json'), 'utf8'), /hyperframes@0\.8\.231 render/)
ok(`the film: ${length.toFixed(2)} s, ${lufs} LUFS read back, each half of the composition in its shot, the subtitles burnt in plain and on a pill and none on the end card, the take laid whole, the music under it and the tick`)

// ---- The other board's project: each fallback, and what it says is missing.
const result = await analyseRound(join(videoDir, 'round-1'), browser)
const plan = planFilm(result, 'B-falls', { videoDir, round: 'round-1' })
assert.deepEqual(plan.shots.map(shot => [shot.id, shot.source.type, shot.source.file ?? null]), [['final', 'clip', 'clips/final-final-1.mp4'], ['preview', 'clip', 'clips/preview-draft-1.mp4'], ['picture', 'picture', 'generated/round-1-B-falls--picture-1.png'], ['sketch', 'sketch', null], ['dots', 'motion', null]], 'each shot its chosen take, whatever model made it: an old final over a newer take, the take chosen over the newest')
assert.deepEqual([plan.held, plan.missing], [['Shot 3 has no clip yet, so it shows its start picture', 'Shot 4 has no clip or picture yet, so it shows its sketch'], []], 'the shots with no clip apart, as the studio writes those lines from its own count')
assert.deepEqual(plan.shots.map(shot => shot.super?.text ?? null), ['Hot cup', null, null, 'Chalk menu', null], 'each shot\'s super, burnt in over it')
const other = join(repo, 'other-film')
await writeProject(plan, { result, browser, videoDir, dir: other, quality: 'draft', version: '0.8.231', say: () => {} })
assert.deepEqual(readdirSync(join(other, 'media')).sort(), ['01-final.mp4', '02-preview.mp4', '03-picture.png', '04-sketch.png', '05-dots.mp4', 'display.ttf', 'music.wav', 'sounds.wav'], 'no voice-over, so no subtitles, and the display font for the supers')
const unspoken = await level(join(other, 'media/music.wav'), 1, 3)
assert.ok(Math.abs(unspoken - (source + even + gain)) < 1, `with no narrator the music stays at ${gain} dB: ${unspoken} dB from ${source} dB`)
const otherHtml = readFileSync(join(other, 'index.html'), 'utf8')
for (const file of ['01-final.mp4', '02-preview.mp4', '03-picture.png', '04-sketch.png', '05-dots.mp4']) assert.ok(otherHtml.includes(`media/${file}`), file)
assert.match(otherHtml, /"type":"dip","direction":null,"colour":"#[0-9a-f]{6}"/, 'the dip goes through its colour')
// A draft, which render.mjs makes on request, burns in the same subtitles: its project is the film's
// but for the quality of its parts.
const draftProject = join(repo, 'draft-film')
await writeProject(planFilm(result, 'A-cut', { videoDir, round: 'round-1' }), { result, browser, videoDir, dir: draftProject, quality: 'draft', version: '0.8.231', say: () => {} })
assert.equal(readFileSync(join(draftProject, 'index.html'), 'utf8'), readFileSync(join(project, 'index.html'), 'utf8'), 'the draft\'s page is the film\'s, subtitles and all')
ok('the other board\'s project: each shot\'s chosen take whatever its model, an old final over a newer take, a start picture held, a sketch and motion graphics, their supers, and the two lines of what is missing; a draft\'s project burns in the same subtitles')

// The HyperFrames version: the brief's line, else a package.json beside the composition; and no music.
const brief = readBrief(videoDir)
assert.deepEqual(await hyperframesVersion(videoDir, brief, [join(repo, 'videos/demo')]), { version: '0.8.231', from: 'brief.md' })
writeFileSync(join(repo, 'videos/demo/package.json'), JSON.stringify({ scripts: { render: 'npx --yes hyperframes@0.8.200 render' } }))
assert.deepEqual(await hyperframesVersion(videoDir, { ...brief, hyperframes: null }, [join(repo, 'videos/demo')]), { version: '0.8.200', from: 'videos/demo/package.json' })
const unpicked = { takes: [], use: null, level: 'normal', startAt: 0 }
assert.match(musicBed(unpicked, { ...brief, music: null }, videoDir).line, /^No music: the film is voice and sound only\./)
assert.match(musicBed(unpicked, { ...brief, music: 'music/none.mp3' }, videoDir).line, /^No music: brief\.md's Music: line names music\/none\.mp3, which is not in the video folder$/)
assert.ok(readdirSync(join(repo, 'videos/demo')).every(name => !/\.(?:mp4|webm)$/.test(name)), 'nothing rendered is left beside the composition')
ok('the HyperFrames version from the brief, else a package.json beside the composition; one line when there is no music')

await browser.close()
assert.deepEqual(errors, [], 'no page errors and no request off this computer')
console.log('film checks passed')
