// The music heard under the voice in the animatic, by the tab's own sound: Chromium captures what the
// page plays (getDisplayMedia on this tab) and measures it every 100 ms, so the test hears what a
// person would, not an element said to be playing; the browser opens no output device, so none of it
// reaches this Mac's speakers. A Make-step board of the Leafy reel with a voice-over said with say,
// its lines one after the other with short breaths, a narrator who never pauses long enough for the
// bed to come back up, and a take of a made-up groove at Normal.
// Opened as a file and from the studio server, at 1440 x 900 and 390 x 844, on Result and on Blockout:
// the music alone sits where its level and dip put it, and no more than 20 dB under this voice, so it is
// heard, where the old dip of 14 dB put it 24 dB under; Music off leaves the voice alone and Sound off
// is silent. bed.test.mjs holds the dip to the film's carve. Nothing is spent.
// storyboard.test.mjs runs it after bed.test.mjs.
// Run: node test/storyboard/heard.test.mjs
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { readLabs, readToken } from '../../skills/design-loop/scripts/labs.mjs'
import { MUSIC_LEVELS } from '../../skills/storyboard/scripts/board.mjs'
import { MUSIC_DIR, readMusic, writeMusicUse } from '../../skills/storyboard/scripts/media.mjs'
import { sayLines } from './say-take.mjs'
import { watchSpeakers } from '../speakers.mjs'
import { startStudio, stopStudio } from '../studio.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/storyboard/scripts')
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-heard-'))
const videoDir = join(repo, '.storyboard/beats')
cpSync(join(here, 'beats'), videoDir, { recursive: true })
const ffmpeg = args => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args])
const build = round => execFileSync(process.execPath, [join(scripts, 'round.mjs'), `.storyboard/beats/${round}`], { cwd: repo, env: { ...process.env, WHISPER_CLI: 'none' }, encoding: 'utf8' })
const builtBoard = round => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, `${round}.html`), 'utf8'))[1])

// ---- Round 3: round 2 with every shot approved, a picture for shot 1, so it has a Result, a take of
// the voice-over said with say, and a take of the music chosen at Normal.
build('round-1')
build('round-2')
cpSync(join(videoDir, 'round-2'), join(videoDir, 'round-3'), { recursive: true, filter: source => !source.endsWith('changes.json') })
const boardFile = join(videoDir, 'round-3/A-water.board.json')
const boardJson = JSON.parse(readFileSync(boardFile, 'utf8'))
for (const shot of boardJson.shots) shot.approved = true
writeFileSync(boardFile, JSON.stringify(boardJson, null, 2))
const ids = boardJson.shots.map(shot => shot.id)
const spoken = builtBoard('round-2').shots
for (const dir of ['voice-takes', 'voice', 'generated', MUSIC_DIR]) mkdirSync(join(videoDir, dir), { recursive: true })

// Each line said on its own and evened to -16 LUFS, as voice.mjs evens a take, with 0.3 s between.
const said = ids.map(id => spoken[`A-water--${id}`].spoken)
const raw = join(videoDir, 'voice-takes/take-1.raw.wav')
const { words, lines } = sayLines(raw, said, said.map(() => 300))
const take = join(videoDir, 'voice-takes/take-1.wav')
ffmpeg(['-i', raw, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '24000', take])
ffmpeg(['-i', take, '-b:a', '128k', join(videoDir, 'voice-takes/take-1.mp3')])
const seconds = lines.at(-1).end
const takeLines = ids.map((id, index) => {
  const { start, end } = lines[index]
  const file = `${id}-take1.mp3`
  ffmpeg(['-ss', String(start), '-t', String(end - start), '-i', take, '-b:a', '128k', join(videoDir, 'voice', file)])
  const own = words.filter(word => word.start >= start - 1e-6 && word.end <= end + 1e-6)
  return { shot: id, label: `A-water--${id}`, said: said[index], file, from: start, to: end, seconds: end - start, heard: said[index], words: own.map(word => ({ word: word.text, start: Math.round((word.start - start) * 1000) / 1000, end: Math.round((word.end - start) * 1000) / 1000 })) }
})
writeFileSync(join(videoDir, 'voice-takes/take-1.json'), JSON.stringify({ file: 'take-1.mp3', take: 1, round: 'round-3', variant: 'A-water', voice: 'Samantha', model: 'own', text: said.join(' '), estimate: 0, seconds, cut: 'words', note: null, checked: true, warnings: [], lines: takeLines, created: '2026-12-09T09:00:00.000Z', took: 0 }))

// A steady 118 bpm groove, as bed.test.mjs makes it: a kick on each beat, a hat off it, a bass and a
// soft chord, 20 s.
const beat = 60 / 118
const groove = [
  `0.5*sin(2*PI*60*t)*exp(-mod(t,${beat})*18)`,
  `0.15*sin(2*PI*110*t)*(0.6+0.4*cos(2*PI*t/${beat}))`,
  `0.12*(sin(2*PI*220*t)+sin(2*PI*277.2*t)+sin(2*PI*329.6*t))`,
  `0.05*(sin(2*PI*880*t)+sin(2*PI*1318.5*t))*(0.5+0.5*cos(PI*t/${beat}))`,
].join('+')
ffmpeg(['-f', 'lavfi', '-i', `aevalsrc='${groove}':s=48000:d=20`, '-f', 'lavfi', '-i', 'anoisesrc=r=48000:a=0.5:d=20:seed=7', '-filter_complex', `[1]highpass=f=7000,volume='1.5*exp(-mod(t+${beat / 2},${beat})*40)':eval=frame[hat];[0][hat]amix=inputs=2:normalize=0,volume=-6dB,aformat=channel_layouts=stereo`, '-b:a', '192k', join(videoDir, MUSIC_DIR, 'take-1.mp3')])
writeFileSync(join(videoDir, MUSIC_DIR, 'take-1.json'), JSON.stringify({ n: 1, file: 'take-1.mp3', model: 'own', seconds: 20, price: 0 }))
writeMusicUse(videoDir, { use: 1, level: 'normal' })

// A flat picture for shot 1, so the board has a Result as well as its Blockout.
ffmpeg(['-f', 'lavfi', '-i', 'color=c=2f9e44:s=1080x1920', '-frames:v', '1', join(videoDir, 'generated/round-3-A-water--hook-1.png')])
writeFileSync(join(videoDir, 'generated/round-3-A-water--hook-1.json'), JSON.stringify({ file: 'round-3-A-water--hook-1.png', round: 'round-3', label: 'A-water--hook', model: 'openai/gpt-image-2', name: 'GPT Image 2', prompt: 'fixture', size: [1080, 1920], created: '2026-12-09T09:00:00.000Z', seconds: 20 }))
build('round-3')
const board = builtBoard('round-3')
assert.equal(board.music.use, 1)
assert.deepEqual(board.boards[0].take, 'voice-takes/take-1.mp3')
const gain = readMusic(videoDir).takes[0].gain
ok(`round 3: a voice-over said with say, ${seconds.toFixed(1)} s with 0.3 s breaths, a groove evened by ${gain} dB at Normal, a picture for shot 1`)

// When the narrator speaks, in the board's seconds: from each line's first word to its last, as the
// animatic places the take's lines from the start of the board.
const firstIn = board.shots[`A-water--${ids[0]}`].in
const speech = takeLines.map(line => [firstIn + line.from + line.words[0].start, firstIn + line.from + line.words.at(-1).end])
const speaking = at => speech.some(([from, to]) => at >= from + 0.3 && at <= to)

// The groove as it should sound while the narrator speaks: its level a 100 ms window, as the page
// measures it, evened, at Normal and down by Normal's dip. The page hears the mean of the two channels;
// ffmpeg's -ac 1 would add them, 3 dB louder.
const pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', join(videoDir, MUSIC_DIR, 'take-1.mp3'), '-af', 'pan=mono|c0=0.5*c0+0.5*c1', '-ar', '48000', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 })
const grooveSamples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4)
const windowDb = at => {
  const from = Math.round(at * 48000)
  let sum = 0
  for (let i = from; i < from + 4096; i++) sum += grooveSamples[i] ** 2
  return 10 * Math.log10(sum / 4096)
}
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
const { gain: level, dip } = MUSIC_LEVELS.normal
const expected = median(Array.from({ length: 70 }, (_, i) => 0.5 + i / 10).filter(speaking).map(windowDb)) + gain + level - dip

// ---- Listening. The page captures its own tab after a real click gives it the user's gesture, and
// keeps each 100 ms window's level with the board's second it was taken at. The browser is launched for
// capture: full Chromium in its new headless mode, as the headless shell cannot capture a tab, unmuted,
// or the tab plays nothing to capture, and with no output device, so it plays nothing out loud. Should
// it ever open one, it would: the browser closes at once and the test fails.
const browser = await launchChromium({ args: ['--auto-accept-this-tab-capture'], capture: true })
const endWatch = watchSpeakers(async (held) => {
  await browser.close()
  console.error(`The capture browser opened an audio output (pid ${held.join(', ')}), so it would play out loud. Stopped.`)
  process.exit(1)
})
const errors = []
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }

async function open(url, options) {
  const page = await (await browser.newContext(options)).newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  await page.evaluate(() => {
    const button = Object.assign(document.createElement('button'), { id: 'test-listen', textContent: 'listen' })
    button.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;width:40px;height:40px'
    button.onclick = async () => {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, preferCurrentTab: true, selfBrowserSurface: 'include' })
        const context = new AudioContext()
        const analyser = context.createAnalyser()
        analyser.fftSize = 4096
        context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(analyser)
        const samples = new Float32Array(analyser.fftSize)
        window.heard = []
        window.listening = setInterval(() => {
          analyser.getFloatTimeDomainData(samples)
          const power = samples.reduce((sum, value) => sum + value * value, 0) / samples.length
          window.heard.push([playing ? playhead : null, power > 0 ? 10 * Math.log10(power) : -Infinity])
        }, 100)
        window.listened = 'yes'
      }
      catch (error) { window.listened = String(error) }
    }
    document.body.append(button)
  })
  await page.click('#test-listen')
  await page.waitForFunction(() => window.listened)
  assert.equal(await page.evaluate(() => window.listened), 'yes', 'the page captures its own sound')
  await page.evaluate(() => document.getElementById('test-listen').remove())
  return page
}

// Plays the board from 0:00 for 7 s, after half a second of quiet, and returns the median level while the narrator speaks and the
// loudest window, in dB. muteVoice silences the voice's own audio elements, so what is heard is the
// music alone.
async function listen(page, { muteVoice = false } = {}) {
  // The capture's last 85 ms still holds what played before: half a second of quiet first.
  await page.waitForTimeout(500)
  await page.evaluate((mute) => {
    preloadVoice(currentBoard())
    const silence = () => { for (const audio of lineAudio.values()) audio.muted = true }
    if (mute) silence()
    window.muting = mute && setInterval(silence, 10)
    seek(currentBoard(), 0)
    window.heard = []
  }, muteVoice)
  await page.click('#board-play')
  await page.waitForFunction(() => playhead > 7, null, { timeout: 20000 })
  await page.click('#board-play')
  const heard = await page.evaluate(() => {
    clearInterval(window.muting)
    for (const audio of lineAudio.values()) audio.muted = false
    return window.heard.filter(([at]) => at !== null).map(([at, db]) => [at, db === null ? -Infinity : db])
  })
  const voiced = heard.filter(([at]) => at > 0.5 && speaking(at)).map(([, db]) => db)
  assert.ok(voiced.length >= 30, `${voiced.length} windows heard while the narrator speaks`)
  return { speaking: median(voiced), loudest: Math.max(...heard.map(([, db]) => db)) }
}

const music = page => page.locator('.board-music')
const sound = page => page.locator('.board-voice')
const fileUrl = `${pathToFileURL(join(videoDir, 'round-3.html')).href}#b=board`

// ---- As a file, at 1440 x 900, on Result: the music alone, the voice alone, and with each switch off.
const page = await open(fileUrl, DESKTOP)
assert.equal(await page.evaluate(() => resultMode), true, 'it opens on Result')
const bed = await listen(page, { muteVoice: true })
assert.ok(Math.abs(bed.speaking - expected) <= 3, `the music alone at ${bed.speaking.toFixed(1)} dB while the narrator speaks, not about ${expected.toFixed(1)}`)
await music(page).click()
assert.equal(await music(page).textContent(), 'Music: off')
const voiceOnly = await listen(page)
const musicOff = await listen(page, { muteVoice: true })
await music(page).click()
assert.ok(musicOff.loudest < -70, `Music off and the voice muted, silence: ${musicOff.loudest.toFixed(1)} dB at the loudest`)
const under = voiceOnly.speaking - bed.speaking
// With the old dip of 14 dB it sat 24 dB under this voice.
assert.ok(under <= 20, `the music ${under.toFixed(1)} dB under the voice while the narrator speaks, too far to be heard`)
await sound(page).click()
const soundOff = await listen(page)
await sound(page).click()
assert.ok(soundOff.loudest < -70, `Sound off, silence: ${soundOff.loudest.toFixed(1)} dB at the loudest`)
ok(`as a file, on Result: the music alone ${bed.speaking.toFixed(1)} dB while the narrator speaks, as its level and dip put it (${expected.toFixed(1)}), ${under.toFixed(1)} dB under the voice; Music off leaves the voice alone, Sound off is silent`)

// On Blockout, the same.
await page.click('#show-blockout')
const blockout = await listen(page, { muteVoice: true })
assert.ok(Math.abs(blockout.speaking - expected) <= 3, `on Blockout the music alone at ${blockout.speaking.toFixed(1)} dB, not about ${expected.toFixed(1)}`)
await page.context().close()
ok(`as a file, on Blockout: the music alone ${blockout.speaking.toFixed(1)} dB while the narrator speaks`)

// As a file on a phone, at 390 x 844.
const phone = await open(fileUrl, PHONE)
const phoneBed = await listen(phone, { muteVoice: true })
assert.ok(Math.abs(phoneBed.speaking - expected) <= 3, `on a phone the music alone at ${phoneBed.speaking.toFixed(1)} dB, not about ${expected.toFixed(1)}`)
await phone.context().close()
ok(`as a file at 390 x 844: the music alone ${phoneBed.speaking.toFixed(1)} dB while the narrator speaks`)

// ---- From the studio server, at 1440 x 900 and 390 x 844.
const studio = await startStudio()
const lab = readLabs().find(item => item.dir === realpathSync(videoDir))
const served = `http://127.0.0.1:${studio.port}/${readToken()}/${lab.id}/round-3.html#b=board`
for (const [name, options] of [['1440 x 900', DESKTOP], ['390 x 844', PHONE]]) {
  const server = await open(served, options)
  const heard = await listen(server, { muteVoice: true })
  assert.ok(Math.abs(heard.speaking - expected) <= 3, `from the studio at ${name} the music alone at ${heard.speaking.toFixed(1)} dB, not about ${expected.toFixed(1)}`)
  const voice = await listen(server)
  assert.ok(voice.speaking - heard.speaking <= 20, `from the studio at ${name} the music ${(voice.speaking - heard.speaking).toFixed(1)} dB under the voice`)
  await server.context().close()
  ok(`from the studio at ${name}: the music alone ${heard.speaking.toFixed(1)} dB while the narrator speaks, ${(voice.speaking - heard.speaking).toFixed(1)} dB under the voice and music together`)
}
await stopStudio()
endWatch()
await browser.close()
assert.deepEqual(errors, [])
