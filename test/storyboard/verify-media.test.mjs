// verify.mjs and the files a round opened from its file loads from beside it, too big to pack in, on
// the film fixture with a file in every folder that holds them: a clip, a take of the voice-over and
// its lines, a music take chosen and the brief's bed, a cast look with no thumbnail, a picture of
// another round, the exported film, an image in a note and a motion graphics frame. verify passes
// with nothing blocked, the music and the voice-over playing in its animatic; the same list,
// studioFiles, lets the round load a file from each of those folders and from no other; every file
// the built board names is on it, so a new folder fails here before it fails a round; the studio
// server sends a file of each folder; and the page plays the music take, from its file and served.
// storyboard.test.mjs runs it after film.test.mjs.
// Run: node test/storyboard/verify-media.test.mjs
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { blockNetwork } from '../../skills/blockout/scripts/render.mjs'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { readLabs, readToken } from '../../skills/design-loop/scripts/labs.mjs'
import { readBoards, readBrief } from '../../skills/storyboard/scripts/board.mjs'
import { readBuiltBoard } from '../../skills/storyboard/scripts/build.mjs'
import { motionFolders } from '../../skills/storyboard/scripts/motion.mjs'
import { MEDIA_FOLDERS, studioFiles } from '../../skills/storyboard/scripts/studio-files.mjs'
import { startStudio } from '../studio.mjs'
import { sayTake } from './say-take.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const ok = text => console.log(`ok  ${text}`)
const exec = promisify(execFile)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-verify-media-'))
const videoDir = join(repo, '.storyboard/film')
const roundDir = join(videoDir, 'round-1')
const htmlFile = join(videoDir, 'round-1.html')
// The A-cut board alone: the film.
cpSync(join(here, 'film/video'), videoDir, { recursive: true, filter: source => !/B-falls/.test(source) })
cpSync(join(here, 'film/demo'), join(repo, 'videos/demo'), { recursive: true })
mkdirSync(join(repo, 'fonts'))
cpSync('/System/Library/Fonts/Supplemental/Arial Black.ttf', join(repo, 'fonts/display.ttf'))
const ffmpeg = args => exec('ffmpeg', ['-y', '-loglevel', 'error', ...args])
const folder = name => mkdirSync(join(videoDir, name), { recursive: true })
// The composition's sound effect, from the Motion kit's folder.
await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=1200:d=0.4', join(repo, 'videos/demo/tick.wav')])
const png = (file, colour) => ffmpeg(['-f', 'lavfi', '-i', `color=c=${colour}:size=270x480`, '-frames:v', '1', join(videoDir, file)])
// PRONTEND_SIPS=false: no thumbnail of the cast look, so the studio shows it from cast/.
const env = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none', PRONTEND_SIPS: '/usr/bin/false' }
async function run(script, args) {
  try {
    const { stdout, stderr } = await exec(process.execPath, [join(skills, 'storyboard/scripts', script), ...args], { cwd: repo, env, encoding: 'utf8', maxBuffer: 1 << 26 })
    return { code: 0, out: stdout + stderr }
  }
  catch (error) {
    return { code: error.code, out: `${error.stdout}${error.stderr}` }
  }
}

// ---- A file in every folder that holds media.
// clips/: the filmed shot's clip, saved as a final, as clips were before every clip was a take.
folder('clips')
await ffmpeg(['-f', 'lavfi', '-i', 'color=c=0x4f6d8a:size=270x480:rate=30', '-t', '3', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(videoDir, 'clips/open-final-1.mp4')])
writeFileSync(join(videoDir, 'clips/open-final-1.json'), JSON.stringify({ file: 'open-final-1.mp4', round: 'round-1', shot: 'open', label: 'A-cut--open', pass: 'final', model: 'bytedance/seedance-2.0/image-to-video', name: 'Seedance 2.0', seconds: 3, start: { kind: 'still' }, estimate: 0, created: '2026-12-01T10:00:00.000Z' }))
// voice-takes/ and voice/: a take of the voice-over, each line spoken with say and cut.
folder('voice')
folder('voice-takes')
const lines = [['open', 'Doors open at seven.'], ['grow', 'Everyone clocks in.'], ['pop', 'Done.']]
const takeLines = []
let at = 0.3
for (const [id, said] of lines) {
  const wav = join(repo, `${id}.wav`)
  sayTake(wav, [said])
  await ffmpeg(['-i', wav, join(videoDir, `voice/${id}-take1.mp3`)])
  const seconds = Number((await exec('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(videoDir, `voice/${id}-take1.mp3`)])).stdout)
  takeLines.push({ shot: id, said, file: `${id}-take1.mp3`, seconds, from: at, words: [] })
  at += seconds + 0.4
}
await ffmpeg(['-f', 'lavfi', '-i', `sine=f=300:d=${at}`, join(videoDir, 'voice-takes/take-1.mp3')])
// draft-voice/: a line of the free draft voice.
folder('draft-voice')
cpSync(join(videoDir, 'voice-takes/take-1.mp3'), join(videoDir, 'draft-voice/0123456789ab.mp3'))
writeFileSync(join(videoDir, 'voice-takes/take-1.json'), JSON.stringify({ file: 'take-1.mp3', take: 1, variant: 'A-cut', voice: 'Kore', seconds: at, created: '2026-12-01T10:00:00.000Z', cost: 0, lines: takeLines }))
// music/: the brief's bed, and take 1 chosen, which the film plays instead.
folder('music')
await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=220:d=8', join(videoDir, 'music/bed.wav')])
await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=330:d=8', join(videoDir, 'music/take-1.mp3')])
writeFileSync(join(videoDir, 'music/take-1.json'), JSON.stringify({ n: 1, file: 'take-1.mp3', model: 'fixture', prompt: 'a calm tone', seconds: 8, price: 0, at: '2026-12-01T10:00:00.000Z' }))
writeFileSync(join(videoDir, 'music/use.json'), JSON.stringify({ use: 1, level: 'normal', startAt: 0 }))
// cast/: one person, her look approved.
folder('cast')
writeFileSync(join(roundDir, 'cast.json'), JSON.stringify({ cast: [{ id: 'mara', name: 'Mara', look: 'a woman in her 30s, round face, short dark curls, a mustard cardigan over a white tee' }] }))
await png('cast/mara-1.png', '0xc08a5a')
writeFileSync(join(videoDir, 'cast/mara-1.json'), JSON.stringify({ person: 'mara', file: 'mara-1.png', look: 'a woman in her 30s, round face, short dark curls, a mustard cardigan over a white tee', model: 'fixture', created: '2026-12-01T10:00:00.000Z' }))
writeFileSync(join(videoDir, 'cast/approved.json'), JSON.stringify({ mara: 'mara-1.png' }))
// generated/: a picture of another round.
folder('generated')
await png('generated/round-0-A-cut--open-1.png', '0xb07a4a')
// final/: the exported draft.
folder('final')
await ffmpeg(['-f', 'lavfi', '-i', 'color=c=0x334455:size=270x480:rate=30', '-t', '1', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(videoDir, 'final/film-draft.mp4')])
writeFileSync(join(videoDir, 'final/film-draft.json'), JSON.stringify({ variant: 'A-cut', file: 'film-draft.mp4', quality: 'draft', seconds: 1, created: '2026-12-01T10:00:00.000Z' }))
// notes-media/: an image pasted into a note.
folder('notes-media')
await png('notes-media/0a1b2c3d4e5f6a7b8c9d0e1f.png', '0x88aa55')
// motion/: a frame of a composition, as motion.mjs keeps it.
folder('motion/frames')
await png('motion/frames/grow-0-start.png', '0x5577aa')
// And a file in a folder of the video folder that holds none: the round must pack what it needs from
// there, so the studio never loads it.
folder('elsewhere')
await png('elsewhere/stray.png', '0xaa3355')

const built = await run('round.mjs', ['.storyboard/film/round-1'])
assert.equal(built.code, 0, built.out)
const board = readBuiltBoard(htmlFile)
assert.deepEqual([board.music.use, board.music.brief], [1, 'music/bed.wav'], 'take 1 chosen, the brief\'s bed beside it')
assert.deepEqual(board.cast.map(person => [person.id, person.approved, person.options[0].src, person.options[0].thumb]), [['mara', 'mara-1.png', 'cast/mara-1.png', null]], 'the look shows from cast/, with no thumbnail')
assert.equal(board.boards.find(item => item.variant === 'A-cut').takes[0].src, 'voice-takes/take-1.mp3')
ok('the film fixture with a file in clips/, voice/, voice-takes/, draft-voice/, music/, cast/, generated/, final/, notes-media/ and motion/, and one in a folder that holds no media')

// ---- verify: nothing blocked, the music and the voice-over playing in the animatic.
const verified = await run('verify.mjs', ['.storyboard/film/round-1.html'])
const blocked = verified.out.split('\n').filter(line => /network:|ERR_FAILED|Failed to load resource/.test(line))
assert.deepEqual(blocked, [], `verify blocked nothing:\n${verified.out}`)
assert.equal(verified.code, 0, verified.out)
ok('verify.mjs passes with the music take chosen and a take of the voice-over: nothing blocked')

// ---- studioFiles lets the round load a file from each folder that holds media, and no other.
const brief = readBrief(join(videoDir, 'brief.md'))
const allowed = studioFiles(htmlFile, board, motionFolders(videoDir, brief, readBoards(roundDir).flatMap(item => item.shots)))
assert.deepEqual([...MEDIA_FOLDERS].sort(), ['cast', 'clips', 'draft-voice', 'final', 'generated', 'motion', 'music', 'notes-media', 'voice', 'voice-takes'])
const browser = await launchChromium()
const context = await browser.newContext()
const requests = await blockNetwork(context, allowed)
const page = await context.newPage()
await page.goto(pathToFileURL(htmlFile).href)
await page.waitForSelector('body[data-ready="true"]')
// Each file through the element that would show it, as the studio does: loaded or not.
const files = ['clips/open-final-1.mp4', 'voice/open-take1.mp3', 'voice-takes/take-1.mp3', 'draft-voice/0123456789ab.mp3', 'music/take-1.mp3', 'music/bed.wav', 'cast/mara-1.png', 'generated/round-0-A-cut--open-1.png', 'final/film-draft.mp4', 'notes-media/0a1b2c3d4e5f6a7b8c9d0e1f.png', 'motion/frames/grow-0-start.png', 'elsewhere/stray.png']
const loaded = await page.evaluate(files => Promise.all(files.map(file => new Promise((done) => {
  const kind = /\.png$/.test(file) ? 'img' : /\.mp4$/.test(file) ? 'video' : 'audio'
  const element = document.createElement(kind)
  element.addEventListener(kind === 'img' ? 'load' : 'loadedmetadata', () => done([file, true]), { once: true })
  element.addEventListener('error', () => done([file, false]), { once: true })
  if (kind !== 'img') element.preload = 'metadata'
  element.src = file
}))), files)
await context.close()
assert.deepEqual(Object.fromEntries(loaded), Object.fromEntries(files.map(file => [file, !file.startsWith('elsewhere/')])), 'a file in each folder that holds media loads, and none from elsewhere')
assert.deepEqual(requests.map(request => request.split('/').slice(-2).join('/')), ['elsewhere/stray.png'], 'only the stray file was blocked')
ok(`studioFiles lets the round load from ${MEDIA_FOLDERS.map(name => `${name}/`).join(', ')} and the brief's Music: file; a file elsewhere in the video folder is blocked`)

// ---- Every file the built board names beside the round is on the list.
const named = new Set()
const walk = (value) => {
  if (typeof value === 'string') {
    if (/^[\w.-]+(?:\/[\w.-]+)+$/.test(value) && existsSync(join(videoDir, value))) named.add(value)
  }
  else if (value && typeof value === 'object') Object.values(value).forEach(walk)
}
walk(board)
const allows = href => allowed.some(entry => entry.endsWith('/') ? href.startsWith(entry) : href === entry)
const outside = [...named].filter(file => !allows(pathToFileURL(join(videoDir, file)).href))
assert.ok(named.size >= 6, `the board names the files beside it: ${[...named].join(', ')}`)
assert.deepEqual(outside, [], `every file the board names is on studioFiles' list: add the folder to MEDIA_FOLDERS in studio-files.mjs`)
assert.ok(!readFileSync(htmlFile, 'utf8').includes('elsewhere/stray.png'))
ok(`every file the built board names beside the round is on the list, in ${[...new Set([...named].map(file => file.startsWith('../') ? 'the motion kit' : file.split('/')[0]))].sort().join(', ')}`)

// ---- The studio server sends a file of each folder, and nothing else of the video folder.
const studio = await startStudio()
const lab = readLabs().find(item => item.dir === realpathSync(videoDir))
const served = `http://127.0.0.1:${studio.port}/${readToken()}/${lab.id}`
const statuses = Object.fromEntries(await Promise.all(files.map(async file => [file, (await fetch(`${served}/${file}`)).status])))
assert.deepEqual(statuses, Object.fromEntries(files.map(file => [file, file.startsWith('elsewhere/') ? 404 : 200])), 'served: each folder that holds media, and none other')
ok('the studio server sends a file of each of those folders, and 404 for the one elsewhere')

// ---- The page plays the music take under the animatic, from its file and served.
async function playsMusic(url) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  await page.goto(`${url}#b=board`)
  await page.waitForSelector('body[data-ready="true"]')
  await page.locator('.board-block').first().click()
  await page.keyboard.press('Space')
  await page.waitForFunction(() => !musicAudio.paused && musicAudio.currentTime > 0.5, null, { timeout: 10000 })
  const heard = await page.evaluate(() => ({ file: decodeURI(musicAudio.src).split('/').slice(-2).join('/'), error: musicAudio.error?.code ?? null }))
  await page.keyboard.press('Escape')
  await context.close()
  return { ...heard, errors }
}
for (const [where, url] of [['file://', pathToFileURL(htmlFile).href], ['served', `${served}/round-1.html`]]) {
  assert.deepEqual(await playsMusic(url), { file: 'music/take-1.mp3', error: null, errors: [] }, where)
}
await studio.stop()
await browser.close()
ok('the page plays music/take-1.mp3 under the animatic from its file and served by the studio server, with no error')

console.log('verify media checks passed')
