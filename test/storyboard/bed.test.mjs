// The music bed under the voice in the exported film, mixed as the reels made with HyperFrames'
// voiceover carve were: a film of one still, a voice-over spoken with say and evened to -16 LUFS as
// voice.mjs evens a take, two lines with a music-only pause between them, and a take of a steady
// 118 bpm groove made with ffmpeg. Checks: the levels board.mjs keeps; a take's loudness kept in its
// record, measured once for a take made before records kept it, and the gain from it in what the
// export plays; the film at Normal rendered with HyperFrames, its bed carved under the voice, faded in
// and out, the voice over the music-only parts by what Normal gives these sounds, measured as the
// reels were, the film at -15 LUFS with its true peaks under -1.5 dBTP; and the dip, as the animatic
// plays it, in a film made where the carve cannot load. Nothing is spent.
// storyboard.test.mjs runs it after film.test.mjs.
// Run: node test/storyboard/bed.test.mjs
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { CUT, MUSIC_CARVE, MUSIC_FADE, MUSIC_HOLD, MUSIC_LEVELS, MUSIC_LUFS, MUSIC_RAMP, MUSIC_RELEASE } from '../../skills/storyboard/scripts/board.mjs'
import { hyperframes, loudness, musicBed, renderFilm, writeProject } from '../../skills/storyboard/scripts/film.mjs'
import { MUSIC_DIR, readMusic, writeMusicUse } from '../../skills/storyboard/scripts/media.mjs'
import { sayTake } from './say-take.mjs'

const ok = text => console.log(`ok  ${text}`)
const exec = promisify(execFile)
const ffmpeg = args => exec('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args])
const meter = async (file, filter) => (await exec('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', filter, '-f', 'null', '-'], { maxBuffer: 1 << 26 })).stderr
const VERSION = '0.8.231'
const repo = mkdtempSync(join(tmpdir(), 'storyboard-bed-'))
const videoDir = join(repo, '.storyboard/bed')
const musicDir = join(videoDir, MUSIC_DIR)
mkdirSync(musicDir, { recursive: true })

// ---- The levels: Normal is what every new reel gets, Quiet 3 dB under it, Loud where Normal was
// before the carve; every take is first evened to -14 LUFS, and the film carves the bed at 0.4, which
// takes it 9 dB down under the voice, 10 dB at Loud, as the animatic dips it.
assert.deepEqual(MUSIC_LEVELS, { quiet: { gain: -11, dip: 9 }, normal: { gain: -8, dip: 9 }, loud: { gain: -3, dip: 10 } })
assert.equal(MUSIC_LEVELS.normal.gain - MUSIC_LEVELS.quiet.gain, 3)
assert.deepEqual([MUSIC_LUFS, MUSIC_CARVE, MUSIC_RAMP, MUSIC_RELEASE, MUSIC_HOLD, MUSIC_FADE], [-14, 0.4, 0.25, 2.4, 0.5, { in: 0.3, out: 1.3 }])
ok('the levels: Quiet -11 dB, Normal -8 dB, Loud -3 dB on a bed evened to -14 LUFS, carved at 0.4, dipped 9, 9 and 10 dB')

// ---- The take: a steady groove, a kick on each beat, a hat off it, a bass and a soft chord, made 6 dB
// quieter than a mastered track, as a take of its own record that has no loudness yet.
const beat = 60 / 118
const groove = [
  `0.5*sin(2*PI*60*t)*exp(-mod(t,${beat})*18)`,
  `0.15*sin(2*PI*110*t)*(0.6+0.4*cos(2*PI*t/${beat}))`,
  `0.12*(sin(2*PI*220*t)+sin(2*PI*277.2*t)+sin(2*PI*329.6*t))`,
  `0.05*(sin(2*PI*880*t)+sin(2*PI*1318.5*t))*(0.5+0.5*cos(PI*t/${beat}))`,
].join('+')
await ffmpeg(['-f', 'lavfi', '-i', `aevalsrc='${groove}':s=48000:d=20`, '-f', 'lavfi', '-i', 'anoisesrc=r=48000:a=0.5:d=20:seed=7', '-filter_complex', `[1]highpass=f=7000,volume='1.5*exp(-mod(t+${beat / 2},${beat})*40)':eval=frame[hat];[0][hat]amix=inputs=2:normalize=0,volume=-6dB,aformat=channel_layouts=stereo`, '-b:a', '192k', join(musicDir, 'take-1.mp3')])
writeFileSync(join(musicDir, 'take-1.json'), `${JSON.stringify({ n: 1, file: 'take-1.mp3', model: 'own', seconds: 20, price: 0 }, null, 2)}\n`)
writeMusicUse(videoDir, { use: 1, level: 'normal' })
const made = Number(/Integrated loudness:\s*I:\s*(-?[\d.]+) LUFS/.exec(await meter(join(musicDir, 'take-1.mp3'), 'ebur128'))[1])
const [take] = readMusic(videoDir).takes
assert.equal(take.lufs, made, 'measured once for a take made before records kept it')
assert.equal(JSON.parse(readFileSync(join(musicDir, 'take-1.json'), 'utf8')).lufs, made, 'and kept in its record')
assert.equal(take.gain, Math.round((MUSIC_LUFS - made) * 10) / 10, 'the gain that evens it to -14 LUFS')
writeFileSync(join(musicDir, 'take-1.json'), `${JSON.stringify({ ...take, gain: undefined, lufs: -20 }, null, 2)}\n`)
assert.deepEqual([readMusic(videoDir).takes[0].lufs, readMusic(videoDir).takes[0].gain], [-20, 6], 'a kept loudness is read, not measured again')
writeFileSync(join(musicDir, 'take-1.json'), `${JSON.stringify({ ...take, gain: undefined }, null, 2)}\n`)
const bed = musicBed(readMusic(videoDir), {}, videoDir)
assert.deepEqual([bed.file, bed.level, bed.gain], ['music/take-1.mp3', 'normal', take.gain])
ok(`the take: ${made} LUFS, measured once and kept in its record, evened by ${take.gain} dB in what the export plays`)

// ---- The film at Normal: a still, two lines with a pause between, the bed carved under them.
const voice = join(videoDir, 'voice.wav')
sayTake(`${voice}.said.wav`, [
  'Every morning the bakery opens before the sun is up, and the first trays come out of the oven warm.',
  'By noon the shelves are nearly empty, so the baker starts the dough for tomorrow.',
], [4200])
await ffmpeg(['-i', `${voice}.said.wav`, '-af', 'acompressor=threshold=-30dB:ratio=6:attack=5:release=60:makeup=4,loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-ac', '1', voice])
const spoken = Number(/Duration: 00:00:([\d.]+)/.exec((await exec('ffprobe', ['-hide_banner', voice])).stderr)[1])
const total = Math.ceil(spoken + 2.5)
await ffmpeg(['-f', 'lavfi', '-i', 'color=c=0x205040:s=360x640', '-frames:v', '1', join(videoDir, 'still.png')])
const planOf = music => ({
  variant: 'A-bed',
  size: [360, 640],
  total,
  shots: [{ n: 1, id: 'still', label: 'A-bed--still', kind: 'footage', in: 0, duration: total, tail: 0, source: { type: 'picture', file: 'still.png' }, transitionIn: CUT, move: null, super: null }],
  voice: { take: { file: 'voice.wav', at: 0 }, cuts: [] },
  music,
  effects: [],
  subtitles: null,
  font: null,
})
const dir = join(repo, 'film')
const plan = planOf({ ...bed })
await writeProject(plan, { result: { screens: [] }, browser: null, videoDir, dir, quality: 'draft', version: VERSION, say: () => {} })
const html = readFileSync(join(dir, 'index.html'), 'utf8')
const tag = /<audio id="music"[^>]*>/.exec(html)?.[0] ?? ''
const attribute = name => JSON.parse((new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1] ?? 'null').replace(/&quot;/g, '"').replace(/&amp;/g, '&'))
assert.deepEqual(attribute('data-fx-carve'), { enabled: true, sources: ['voice'], strength: MUSIC_CARVE }, 'the bed carved against the voice at 0.4')
assert.ok(attribute('data-fx-chain').nodes.some(node => node.type === 'peaking') && attribute('data-fx-chain').nodes.at(-1).type === 'gain', 'cuts in the voice\'s bands and a gain after them')
assert.ok(attribute('data-automation').lanes.length >= 2, 'each following the voice')
assert.match(html, /<audio id="voice" class="clip" src="media\/voice\.wav"/)
// The bed as made, evened and at Normal, so the carve does all of the dipping; faded in and out.
const bedAt = async (from, to) => Number(/mean_volume: (-?[\d.]+) dB/.exec((await exec('ffmpeg', ['-hide_banner', '-ss', String(from), '-t', String(to - from), '-i', join(dir, 'media/music.wav'), '-af', 'volumedetect', '-f', 'null', '-'])).stderr)[1])
const sourceAt = Number(/mean_volume: (-?[\d.]+) dB/.exec((await exec('ffmpeg', ['-hide_banner', '-ss', '2', '-t', '4', '-i', join(musicDir, 'take-1.mp3'), '-af', 'volumedetect', '-f', 'null', '-'])).stderr)[1])
assert.ok(Math.abs(await bedAt(2, 6) - (sourceAt + take.gain + MUSIC_LEVELS.normal.gain)) < 0.5, 'evened, then at Normal, with no dip of its own')
assert.ok(await bedAt(0, 0.1) < await bedAt(2, 6) - 6, 'faded in')
assert.ok(await bedAt(total - 0.3, total) < await bedAt(2, 6) - 10, 'faded out over its last 1.3 s')
const film = join(repo, 'film-draft.mp4')
const lufs = await renderFilm(dir, film, { version: VERSION, quality: 'draft', say: () => {} })
const truePeak = Number(/True peak:\s*Peak:\s*(-?[\d.]+) dBFS/.exec(await meter(film, 'ebur128=peak=true'))[1])
assert.ok(Math.abs(lufs + 15) <= 0.5, `the film at -15 LUFS: ${lufs}`)
assert.ok(truePeak < -1.5, `its true peaks under -1.5 dBTP: ${truePeak}`)

// How far the voice sits over the music-only parts of a film, as the reels were measured: the
// momentary loudness, 400 ms, of the film where the narrator speaks against where nobody does, 0.1 s
// clear of each line, past the first 0.5 s and short of the last 1.5 s, each averaged by power.
const spans = []
let from = 0
for (const [, edge, at] of (await meter(join(dir, 'media/voice.wav'), `silencedetect=n=-40dB:d=${MUSIC_HOLD}`)).matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
  if (edge === 'start' && Number(at) > from) spans.push([from, Number(at)])
  from = edge === 'end' ? Number(at) : Infinity
}
if (from < total) spans.push([from, total])
const moments = [...(await meter(film, 'ebur128=framelog=info')).matchAll(/t:\s*([\d.]+)\s+TARGET:[^M]*M:\s*(-?[\d.]+)/g)].map(([, at, m]) => [Number(at), Number(m)])
const power = list => 10 * Math.log10(list.reduce((sum, value) => sum + 10 ** (value / 10), 0) / list.length)
const kept = moments.filter(([at]) => at - 0.4 >= 0.5 && at <= total - 1.5)
const speech = kept.filter(([at]) => spans.some(([a, b]) => at - 0.4 >= a && at <= b)).map(([, m]) => m)
const music = kept.filter(([at]) => spans.every(([a, b]) => at <= a - 0.1 || at - 0.4 >= b + 0.1)).map(([, m]) => m)
const gap = Math.round((power(speech) - power(music)) * 10) / 10
assert.ok(music.length >= 20, `${music.length / 10} s of music on its own`)
// The carve follows the sounds, so the gap does too. On these sounds it measures 12.7 dB, within the
// 12.0 to 15.4 the reels made with the carve measure: say's voice and this made-up groove are not a
// voice model's take and a made bed. The voice is in both channels at its full level, as HyperFrames
// and the animatic play a mono voice.
assert.ok(Math.abs(gap - 12.7) <= 1, `the voice ${gap} dB over the music-only parts, not about 12.7`)
ok(`the film at Normal: the bed evened, carved under the voice and faded; the voice ${gap} dB over the music-only parts, ${lufs} LUFS, true peaks at ${truePeak} dBTP`)

// The bed alone as the film carves it: the same project with its voice silenced after the carve is
// written, rendered by HyperFrames with no evening of the loudness after. While the narrator speaks
// it sits down by the level's dip from the bed as made, as the animatic plays it, and no more than
// 18 dB under the voice, so it is heard.
const bedOnly = join(repo, 'film-bed')
cpSync(dir, bedOnly, { recursive: true })
await ffmpeg(['-i', join(dir, 'media/voice.wav'), '-af', 'volume=0', join(bedOnly, 'media/voice.wav')])
await hyperframes(VERSION, ['render', bedOnly, '-o', join(repo, 'film-bed.mp4'), '-q', 'draft', '--fps', '30'], { say: () => {} })
const samples = async (file) => {
  const { stdout } = await exec('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'], { encoding: 'buffer', maxBuffer: 1 << 28 })
  return new Float32Array(stdout.buffer, stdout.byteOffset, stdout.length / 4)
}
const [said, asMade, carved] = await Promise.all([join(dir, 'media/voice.wav'), join(dir, 'media/music.wav'), join(repo, 'film-bed.mp4')].map(samples))
const WINDOW = 4800
const windowDb = (sound, at) => 10 * Math.log10(sound.slice(at, at + WINDOW).reduce((sum, value) => sum + value * value, 0) / WINDOW + 1e-12)
const median = list => list.sort((a, b) => a - b)[Math.floor(list.length / 2)]
const voiced = []
for (let at = 0; at + WINDOW <= Math.min(said.length, asMade.length, carved.length); at += WINDOW) if (spans.some(([a, b]) => at / 48000 >= a + 0.5 && (at + WINDOW) / 48000 <= b)) voiced.push(at)
assert.ok(voiced.length >= 40, `${voiced.length / 10} s of speech to measure`)
const carveDepth = median(voiced.map(at => windowDb(asMade, at) - windowDb(carved, at)))
const underVoice = median(voiced.map(at => windowDb(said, at) - windowDb(carved, at)))
assert.ok(Math.abs(carveDepth - MUSIC_LEVELS.normal.dip) <= 2, `the carve takes the bed ${carveDepth.toFixed(1)} dB down while the narrator speaks, not about the ${MUSIC_LEVELS.normal.dip} dB the animatic dips it`)
// At 0.7 the bed sat 22 dB under a real voice, and went unheard.
assert.ok(underVoice <= 18, `the bed ${underVoice.toFixed(1)} dB under the voice while the narrator speaks, too far to be heard`)
ok(`the bed alone in the film at Normal: carved ${carveDepth.toFixed(1)} dB down while the narrator speaks, as the animatic dips it by ${MUSIC_LEVELS.normal.dip}, and ${underVoice.toFixed(1)} dB under the voice`)

// ---- Where the carve cannot load, the film dips the bed as the animatic does: down by dip while the
// narrator speaks, back up by MUSIC_RELEASE.
// A HyperFrames version whose core has no carve, as the cache keeps it.
mkdirSync(join(process.env.PRONTEND_CACHE, 'hyperframes-core/0.0.1'), { recursive: true })
writeFileSync(join(process.env.PRONTEND_CACHE, 'hyperframes-core/0.0.1/package.json'), JSON.stringify({ exports: {} }))
const old = join(repo, 'film-no-carve')
await writeProject(planOf({ ...bed }), { result: { screens: [] }, browser: null, videoDir, dir: old, quality: 'draft', version: '0.0.1', say: () => {} })
assert.doesNotMatch(readFileSync(join(old, 'index.html'), 'utf8'), /data-fx-carve/)
const [line] = spans
const dipped = await bedAt(2, 3) - Number(/mean_volume: (-?[\d.]+) dB/.exec((await exec('ffmpeg', ['-hide_banner', '-ss', '2', '-t', '1', '-i', join(old, 'media/music.wav'), '-af', 'volumedetect', '-f', 'null', '-'])).stderr)[1])
assert.ok(Math.abs(dipped - MUSIC_LEVELS.normal.dip) < 0.5, `down by ${MUSIC_LEVELS.normal.dip} dB while the narrator speaks: ${dipped}`)
const back = line[1] + MUSIC_RELEASE
const backAt = await bedAt(back, back + 0.2) - Number(/mean_volume: (-?[\d.]+) dB/.exec((await exec('ffmpeg', ['-hide_banner', '-ss', String(back), '-t', '0.2', '-i', join(old, 'media/music.wav'), '-af', 'volumedetect', '-f', 'null', '-'])).stderr)[1])
assert.ok(Math.abs(backAt - MUSIC_LEVELS.normal.dip / Math.E) < 1.5, `a third of the way down, ${MUSIC_RELEASE} s after the line: ${backAt} dB`)
ok(`where the carve cannot load: the bed dips ${dipped.toFixed(1)} dB under the voice and comes back by ${MUSIC_RELEASE} s`)
