import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { readRecords } from '../../blockout/scripts/generated.mjs'
import { MUSIC_CARVE, MUSIC_FADE, MUSIC_HOLD, MUSIC_LEVELS, MUSIC_RAMP, MUSIC_RELEASE, TRANSITIONS } from './board.mjs'
import { brandAsset } from '../../design-loop/scripts/brand-file.mjs'
import { shotPngs } from './frames.mjs'
import { evenGain, measureLufs, MUSIC_DIR } from './media.mjs'
import { folderStamp, projectRoot } from './motion.mjs'
import { carveBed } from './music-carve.mjs'
import { subtitleBoxShown } from './subtitles.mjs'
import { voiceFaults } from './take-check.mjs'

// The whole film of a final board, as a HyperFrames project in <video folder>/final/film/, rendered on
// this Mac at no cost to final/film-draft.mp4 or final/film-final.mp4. Each shot shows the best it has:
// a filmed shot its chosen take of the clip, whatever model made it, else its start picture with its
// camera move played over it, else its sketch; a motion shot its composition, or the part of one it
// plays; footage+motion its graphics over its footage. The project joins them with each shot's
// transitionIn, lays the voice-over take the board plays, the music bed at its level, carved under the
// voice, the compositions' sound effects, and burns in each shot's super and the subtitles as the
// animatic draws them: the camera move and the super by frame-draw.js with super.css, the subtitles by
// subtitle-draw.js with subtitles.css. Every composition is rendered first by HyperFrames in its own
// folder, so it finds its kit, and cut to its shots; the project itself is plain clips, a colour for
// dips and zooms, the words and a small timeline.
// Rendered, the film's loudness is evened to about LOUDNESS LUFS, and its record, film-<quality>.json,
// keeps its length, size in bytes, loudness, HyperFrames version, a still a shot, what was missing, and
// its stamp, what it was made of, so a later build can tell when the board changed since.

export const FINAL_DIR = 'final'
export const FILM_DIR = 'film'
export const LOUDNESS = -15
export const QUALITIES = {
  draft: { hyperframes: 'draft', crf: '26', preset: 'veryfast' },
  final: { hyperframes: 'delivery', crf: '16', preset: 'medium' },
}
const FPS = 30
const PICTURE = /^[\w.-]+\.(?:png|jpe?g|webp)$/i
// The words' look and drawing and the camera move, the studio's own, so the film draws them as the
// animatic does.
const STUDIO = join(dirname(fileURLToPath(import.meta.url)), '../../design-loop/scripts')
const SUBTITLES_CSS = join(STUDIO, 'subtitles.css')
const SUBTITLE_DRAW = join(STUDIO, 'subtitle-draw.js')
const SUPER_CSS = join(STUDIO, 'super.css')
const FRAME_DRAW = join(STUDIO, 'frame-draw.js')
const FONT_TYPES = { '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf' }

const run = promisify(execFile)
const ffmpeg = (args, signal) => run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { signal, maxBuffer: 1 << 26 })
const fixed = value => String(Math.round(value * 1000) / 1000)
const posix = path => path.split(sep).join('/')

// The HyperFrames version the film is rendered with: the brief's "HyperFrames:" line, else one a
// package.json pins beside a composition or at the project's root, else the newest 0.8 on npm, else
// the newest 0.8 this Mac already has. { version, from }.
export async function hyperframesVersion(videoDir, brief, compositionDirs) {
  const named = brief.hyperframes?.replace(/^hyperframes@/, '')
  if (named) return { version: named, from: 'brief.md' }
  const root = projectRoot(videoDir)
  for (const start of [...compositionDirs, root]) {
    for (let dir = start; ; dir = dirname(dir)) {
      const file = join(dir, 'package.json')
      const pinned = existsSync(file) && /hyperframes(?:@|"\s*:\s*"[\^~]?)(\d+\.\d+\.\d+)/.exec(readFileSync(file, 'utf8'))
      if (pinned) return { version: pinned[1], from: posix(relative(root, file)) }
      if (dir === root || dir === dirname(dir) || relative(root, dir).startsWith('..')) break
    }
  }
  try {
    const { stdout } = await run('npm', ['view', 'hyperframes@0.8', 'version', '--json'], { timeout: 20000 })
    const versions = [].concat(JSON.parse(stdout))
    if (versions.length) return { version: versions.at(-1), from: 'npm' }
  }
  catch {}
  const npx = join(homedir(), '.npm/_npx')
  const cached = existsSync(npx)
    ? readdirSync(npx).map(dir => join(npx, dir, 'node_modules/hyperframes/package.json')).filter(existsSync).map(file => JSON.parse(readFileSync(file, 'utf8')).version).filter(version => /^0\.8\.\d+$/.test(version))
    : []
  cached.sort((a, b) => Number(a.split('.')[2]) - Number(b.split('.')[2]))
  return cached.length ? { version: cached.at(-1), from: 'this Mac' } : null
}

// What the film of a board is made of, from the analysed round: each shot with what it shows, its
// camera move over a start picture and its super; the voice, the music, the sound effects, the
// subtitles, the display font when the film has words, and what is missing in plain words: held, the
// line of each filmed shot with no clip, and missing, the others. The studio writes its own held lines
// from the one count it keeps live (board.js's hasClip). pictures holds, by label, the start picture
// the studio shows for a shot, a file in generated/. A shot with graphics has no super, as in the
// animatic: they carry their own words.
export function planFilm(result, variant, { videoDir, round, pictures = {} }) {
  const board = result.board.boards.find(item => item.variant === variant)
  const shots = board.labels.map(label => result.shots[label])
  const root = projectRoot(videoDir)
  const records = readRecords(videoDir, round)
  const missing = []
  const held = []
  const planned = shots.map((shot, index) => {
    const next = shots[index + 1]
    const composition = shot.composition && { ...shot.composition, path: join(root, shot.composition.project) }
    const base = { n: shot.n, id: shot.id, label: shot.label, kind: shot.kind, in: shot.in, duration: shot.duration, tail: next?.transitionIn.seconds || 0, transitionIn: shot.transitionIn, composition: null, source: null, sound: false, move: null, super: shot.super && !composition ? { text: shot.super, box: shot.superBox ?? null } : null }
    if (shot.kind === 'motion') {
      if (composition) return { ...base, composition, source: { type: 'motion' } }
      missing.push(`Shot ${shot.n} has no motion graphics yet, so it shows its sketch`)
      return { ...base, source: { type: 'sketch' } }
    }
    if (shot.kind === 'footage+motion' && !composition) missing.push(`Shot ${shot.n} has no graphics yet, so it shows its footage alone`)
    const { source, line } = footageSource(shot, { videoDir, records, picture: pictures[shot.label] })
    if (line) held.push(line)
    return { ...base, composition, source, sound: source.type === 'clip' && source.sound, move: source.type === 'picture' ? shot.moveKind ?? null : null }
  })
  const voice = voiceTrack(board, shots, missing)
  const effects = planned.flatMap(shot => effectsOf(shot))
  const music = musicBed(result.board.music, result.brief, videoDir)
  const subtitles = board.subtitles?.on && board.subtitles.chunks.length ? { chunks: board.subtitles.chunks, box: subtitleBoxShown(result.size), said: result.brief.brand[0]?.hex ?? null } : null
  const display = result.brief.displayFont
  const font = display && (subtitles || planned.some(shot => shot.super)) ? { file: fontPath(videoDir, display.src), family: display.family ?? null } : null
  return { round, variant, size: result.size, total: board.total, shots: planned, voice, music, effects, subtitles, font, held, missing }
}

// A filmed shot's footage: the take it plays (clipChosen), else its start picture, else its sketch, with
// the line that says what it shows instead. A clip that ends on the next shot's first frame plays
// from where its last duration seconds start, so it ends on the cut.
function footageSource(shot, { videoDir, records, picture }) {
  const clip = shot.clips.find(item => item.file === shot.clipChosen && !item.stale)
  if (clip) {
    const lead = clip.endsOn ? Math.max(0, clip.seconds - shot.duration) : 0
    // Real footage says itself whether its sound is used; a made clip's comes from the shot. The clip of someone who
    // speaks on camera is silent: the voice is the voice-over's, or its own, laid as one (talking.mjs).
    return { source: { type: 'clip', file: clip.src, lead, sound: shot.speech?.by === 'clip' || clip.speech ? false : clip.own ? clip.own.sound : shot.clipSound }, line: null }
  }
  const none = `Shot ${shot.n}${shot.clips[0]?.odd ? `'s clip is out, ${shot.clips[0].odd},` : ' has no clip yet,'}`
  const held = `${none} so it shows its start picture`
  if (picture && PICTURE.test(picture) && existsSync(join(videoDir, 'generated', picture))) return { source: { type: 'picture', file: `generated/${picture}` }, line: held }
  if (shot.still === 'frame') return { source: { type: 'sketch' }, line: `${none} so it shows its start frame` }
  const made = records.find(record => record.label === shot.label)
  if (made) return { source: { type: 'picture', file: `generated/${made.file}` }, line: held }
  if (shot.oldPicture?.sameSketch) return { source: { type: 'picture', file: shot.oldPicture.src }, line: held }
  return { source: { type: 'sketch' }, line: `Shot ${shot.n} has no clip or picture yet, so it shows its sketch` }
}

// The voice the film lays: the take the board plays, whole, placed so each line lands on its shot as
// in the animatic, while the words are those it read; else, or byLine (board.mjs's
// voiceTimes), each shot's cut of a line at its shot's start. { take: { file, at } } or { cuts: [{ file, at }] }, null for none.
// A shot whose clip speaks for itself has that voice as its cut; one whose clip is still to come is silent.
function voiceTrack(board, shots, missing) {
  const itself = shots.filter(shot => shot.speech?.leftOut || shot.speech?.by === 'clip')
  const speaking = shots.filter(shot => shot.vo && !itself.includes(shot))
  const cutsOf = list => list.filter(shot => shot.voice).sort((a, b) => a.in - b.in).map(shot => ({ file: shot.voice.src, at: shot.in }))
  for (const shot of itself.filter(shot => !shot.voice)) missing.push(`Shot ${shot.n} is silent until its clip, which says the line, is made`)
  if (!speaking.length) return cutsOf(itself).length ? { cuts: cutsOf(itself) } : null
  const take = board.takes.find(item => item.src === board.take)
  if (!take) {
    missing.push('No voice-over yet, so the film is silent where the narrator speaks. Make it in Sound & voice')
    return cutsOf(itself).length ? { cuts: cutsOf(itself) } : null
  }
  if (!take.stale && speaking.every(shot => shot.voice && typeof shot.voice.at === 'number')) {
    if (board.byLine) return { cuts: cutsOf([...itself, ...speaking]) }
    return { take: { file: take.src, at: speaking[0].in - speaking[0].voice.at } }
  }
  // What the voice left out is said on its own, before the film is made (take-check.mjs's voiceFaults).
  const faulty = voiceFaults(board).length > 0
  if (!faulty && take.scene) missing.push('A voice is not made with the words as they are now, so each line plays on its own. Make the voices in Sound & voice before the final')
  else if (!faulty) missing.push(`The words changed since ${take.name}, so each line plays on its own. Make a new take before the final`)
  for (const shot of speaking.filter(item => !item.voice)) missing.push(take.scene ? `Shot ${shot.n} is silent until the voice of everyone in it is made` : `Shot ${shot.n}'s line is not in ${take.name}, so it is silent`)
  return { cuts: cutsOf([...itself, ...speaking]) }
}

// The sound effects of a shot's composition inside the part it plays, at their seconds of the film.
function effectsOf(shot) {
  if (!shot.composition) return []
  const { from, effects = [], path } = shot.composition
  return effects.flatMap((effect) => {
    const start = Math.max(effect.start, from)
    const end = Math.min(effect.duration === null ? Infinity : effect.start + effect.duration, from + shot.duration)
    if (end <= start) return []
    const file = join(dirname(path), effect.src)
    if (!existsSync(file)) return []
    return [{ file, at: shot.in + start - from, mediaStart: effect.mediaStart + start - effect.start, seconds: Number.isFinite(end) ? end - start : null, volume: effect.volume }]
  })
}

// The music bed: the take music/use.json picks, else the brief's "Music:" file. { file, startAt,
// level, gain, line }: file from the video folder, startAt the second of it the film opens on, level a
// key of MUSIC_LEVELS, gain the dB that evens it to MUSIC_LUFS, the take's own or the brief's file
// measured, and line what plays, or why nothing does, in words.
export function musicBed(music, brief, videoDir) {
  const take = music.takes.find(item => item.n === music.use)
  if (take) return { file: `${MUSIC_DIR}/${take.file}`, startAt: music.startAt, level: music.level, gain: take.gain, line: `Music: take ${take.n}, ${music.level}, dipping while the narrator speaks` }
  if (!brief.music) return { file: null, line: 'No music: the film is voice and sound only. Name a bed on a Music: line in brief.md, such as Music: music/bed.mp3' }
  const file = join(videoDir, brief.music)
  if (relative(videoDir, file).startsWith('..') || !existsSync(file)) return { file: null, line: `No music: brief.md's Music: line names ${brief.music}, which is not in the video folder` }
  return { file: posix(relative(videoDir, file)), startAt: 0, level: 'normal', gain: evenGain(measureLufs(file)), line: `Music: ${brief.music}, dipping while the narrator speaks` }
}

// The display font, a font file in the video folder, else from the project root, else, as the brand file
// names it, from the repo's main checkout: its path, or null when it is in none.
function fontPath(videoDir, file) {
  if (!file || !FONT_TYPES[extname(file).toLowerCase()]) return null
  return [join(videoDir, file), join(projectRoot(videoDir), file), brandAsset(videoDir, file)].find(path => existsSync(path)) ?? null
}

// The display font as a data: URL, for the studio; null when it is not a font file there.
export function fontUrl(videoDir, file) {
  const path = fontPath(videoDir, file)
  return path && `data:${FONT_TYPES[extname(path).toLowerCase()]};base64,${readFileSync(path).toString('base64')}`
}

// Writes the HyperFrames project of a plan into dir: media/ with a clip or picture a shot and the
// sound tracks, index.html and package.json. Compositions render first, into dir/.parts, once each
// for what they are and the quality. say(text, share) reports progress, share 0 to 1 of this step.
export async function writeProject(plan, { result, browser, videoDir, dir, quality, version, say, signal }) {
  const media = join(dir, 'media')
  const parts = join(dir, '.parts')
  rmSync(media, { recursive: true, force: true })
  mkdirSync(media, { recursive: true })
  mkdirSync(parts, { recursive: true })
  const settings = QUALITIES[quality]
  const [width, height] = plan.size
  const rendered = new Map()
  const withMotion = plan.shots.filter(shot => shot.composition)
  for (const [index, shot] of withMotion.entries()) {
    const overlay = shot.kind === 'footage+motion'
    const key = `${shot.composition.path} ${overlay}`
    if (rendered.has(key)) continue
    const say1 = (text, share) => say(`Rendering shot ${shot.n}'s motion graphics: ${text}`, (index + share) / withMotion.length)
    rendered.set(key, await renderPart(shot.composition, { parts, overlay, version, quality: settings.hyperframes, say: say1, signal }))
  }
  say('Cutting each shot to its length', 1)
  const encode = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', settings.preset, '-crf', settings.crf, '-r', String(FPS)]
  const fit = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=${FPS}`
  const sketches = join(parts, 'sketches')
  mkdirSync(sketches, { recursive: true })
  for (const shot of plan.shots) {
    const name = `${String(shot.n).padStart(2, '0')}-${shot.id}`
    const length = shot.duration + shot.tail
    const hold = `tpad=stop_mode=clone:stop_duration=${fixed(length)}`
    // The picture under a still shot: its start picture or its clean sketch.
    const still = async () => {
      if (shot.source.type === 'picture') return join(videoDir, shot.source.file)
      const clean = join(sketches, `${name}.png`)
      await shotPngs(browser, result.screens.find(item => item.label === shot.label), plan.size, { workDir: sketches, clean })
      return clean
    }
    const part = shot.composition && rendered.get(`${shot.composition.path} ${shot.kind === 'footage+motion'}`)
    if (shot.source.type === 'motion') {
      shot.file = `media/${name}.mp4`
      await ffmpeg(['-ss', fixed(shot.composition.from), '-i', part, '-an', '-vf', `${fit},${hold}`, '-t', fixed(length), ...encode, join(dir, shot.file)], signal)
      continue
    }
    const clip = shot.source.type === 'clip' && ['-ss', fixed(shot.source.lead), '-i', join(videoDir, shot.source.file)]
    if (part) {
      // The footage under the graphics: the clip, else the picture with its camera move, else a still.
      const base = clip || (shot.move
        ? ['-i', await movingPicture(shot, await still(), { parts, size: plan.size, length, version, quality: settings.hyperframes, say: text => say(`Moving shot ${shot.n}'s picture: ${text}`, 1), signal })]
        : ['-loop', '1', '-framerate', String(FPS), '-i', await still()])
      shot.file = `media/${name}.mp4`
      await ffmpeg([...base, '-ss', fixed(shot.composition.from), '-c:v', 'libvpx-vp9', '-i', part, '-filter_complex', `[0:v]${fit},${hold}[base];[1:v]scale=${width}:${height},fps=${FPS},${hold}[over];[base][over]overlay=format=auto[film]`, '-map', '[film]', '-t', fixed(length), ...encode, join(dir, shot.file)], signal)
    }
    else if (clip) {
      shot.file = `media/${name}.mp4`
      await ffmpeg([...clip, '-an', '-vf', `${fit},${hold}`, '-t', fixed(length), ...encode, join(dir, shot.file)], signal)
    }
    else {
      const picture = await still()
      shot.file = `media/${name}${extname(picture).toLowerCase()}`
      copyFileSync(picture, join(dir, shot.file))
    }
  }
  say('Mixing the voice, music and sound', 1)
  if (plan.font?.file) copyFileSync(plan.font.file, join(media, `display${extname(plan.font.file).toLowerCase()}`))
  const tracks = await writeSound(plan, { videoDir, media, version, signal })
  writeFileSync(join(dir, 'index.html'), filmHtml(plan, tracks))
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ name: `${plan.variant.toLowerCase()}-film`, private: true, type: 'module', scripts: { preview: `npx --yes hyperframes@${version} preview`, render: `npx --yes hyperframes@${version} render` } }, null, 2)}\n`)
}

// A start picture with its shot's camera move, length seconds of it, as an MP4 for graphics to go over:
// drawn by a page of the film of that shot alone, so it moves as the film and the animatic move it.
async function movingPicture(shot, picture, { parts, size, length, version, quality, say, signal }) {
  const dir = join(parts, `move-${shot.id}`)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(join(dir, 'media'), { recursive: true })
  const file = `media/picture${extname(picture).toLowerCase()}`
  copyFileSync(picture, join(dir, file))
  const alone = { ...shot, in: 0, tail: length - shot.duration, file, super: null, transitionIn: { seconds: 0 } }
  writeFileSync(join(dir, 'index.html'), filmHtml({ variant: shot.id, size, total: length, shots: [alone], subtitles: null, font: null }, {}))
  const out = join(parts, `move-${shot.id}.mp4`)
  await hyperframes(version, ['render', dir, '-o', out, '-q', quality, '--fps', String(FPS)], { say, signal })
  return out
}

// Renders one composition whole with HyperFrames in its own folder, so it finds what it loads: an MP4,
// or for graphics over footage a WebM that keeps the see-through parts. Kept in parts by a hash of its
// folder, the version and the quality.
async function renderPart(composition, { parts, overlay, version, quality, say, signal }) {
  const dir = dirname(composition.path)
  const hash = createHash('sha1').update([composition.path, folderStamp(dir), version, quality, overlay].join('\n')).digest('hex').slice(0, 12)
  const out = join(parts, `${hash}.${overlay ? 'webm' : 'mp4'}`)
  if (existsSync(out)) return out
  const args = ['render', dir, '-c', posix(relative(dir, composition.path)), '-o', `${out}.partial.${overlay ? 'webm' : 'mp4'}`, '-q', quality, '--format', overlay ? 'webm' : 'mp4', '--fps', String(FPS)]
  await hyperframes(version, args, { say, signal })
  copyFileSync(`${out}.partial.${overlay ? 'webm' : 'mp4'}`, out)
  rmSync(`${out}.partial.${overlay ? 'webm' : 'mp4'}`)
  return out
}

// Runs HyperFrames through npx, its progress lines as plain words. Its renderer's Chromium is started
// by HyperFrames, so silent-chrome.mjs, loaded into it, gives that Chromium the switches that keep its
// pages from speaking.
const SILENT_CHROME = new URL('../../design-loop/scripts/silent-chrome.mjs', import.meta.url).href
const STEPS = { compile: 'getting ready', extract_video: 'reading the clips', process_audio: 'reading the sound', start_browsers: 'opening the renderer', capture: 'drawing frames', encode: 'encoding', assemble: 'putting it together' }
export function hyperframes(version, args, { say, signal, cwd }) {
  return new Promise((done, fail) => {
    const child = spawn('npx', ['--yes', `hyperframes@${version}`, ...args], { cwd, signal, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${JSON.stringify(SILENT_CHROME)}`.trim(), NO_COLOR: '1', DO_NOT_TRACK: '1', HYPERFRAMES_TELEMETRY: '0' } })
    let tail = ''
    const read = (chunk) => {
      tail = (tail + chunk).slice(-4000)
      for (const line of String(chunk).split('\n')) {
        const progress = /@hf-progress (\{.*\})/.exec(line)
        if (!progress) continue
        let step
        try { step = JSON.parse(progress[1]) }
        catch { continue }
        const words = step.code === 'capture' && step.total ? `drawing frame ${step.done} of ${step.total}` : STEPS[step.code] ?? 'rendering'
        say(words, Math.max(0, Math.min(1, (step.pct ?? 0) / 100)))
      }
    }
    child.stdout.on('data', read)
    child.stderr.on('data', read)
    child.on('error', fail)
    child.on('close', code => (code === 0 ? done() : fail(new Error(`HyperFrames ${version} stopped: ${tail.trim().split('\n').filter(line => !line.includes('@hf-progress')).slice(-3).join(' ')}`))))
  })
}

// The sound tracks of the film, each as long as it and placed in its seconds, in media/: voice.wav,
// the take or the cuts; music.wav, the bed looped, evened, at its level and faded in and out, carved
// under the voice by HyperFrames from the carve's attributes on its <audio>, or where the carve cannot
// load, dipped as the animatic dips it; sounds.wav, the compositions' effects and the sound of clips
// made with it. Every track is stereo, a mono sound in both channels at its full level, as the
// browser plays it in the animatic and HyperFrames plays a mono file; ffmpeg's own upmix would set it
// 3 dB lower, the voice under the music by that much more than in the animatic. Returns the files
// written, each with the attributes its <audio> carries.
async function writeSound(plan, { videoDir, media, version, signal }) {
  const total = fixed(plan.total)
  const tracks = {}
  const pad = `apad=whole_dur=${total},atrim=0:${total}`
  const stereo = 'pan=stereo|FL=FL+FC|FR=FR+FC'
  const format = ['-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le']
  const delay = at => `adelay=${Math.round(Math.max(0, at) * 1000)}:all=1`
  if (plan.voice?.take) {
    const { file, at } = plan.voice.take
    await ffmpeg(['-i', join(videoDir, file), '-af', `aresample=48000,${stereo},atrim=start=${fixed(Math.max(0, -at))},asetpts=PTS-STARTPTS,${delay(at)},${pad}`, ...format, join(media, 'voice.wav')], signal)
    tracks['voice.wav'] = {}
  }
  else if (plan.voice?.cuts.length) {
    const cuts = plan.voice.cuts
    await ffmpeg([...cuts.flatMap(cut => ['-i', join(videoDir, cut.file)]), '-filter_complex', `${cuts.map((cut, index) => `[${index}:a]aresample=48000,${stereo},${delay(cut.at)}[v${index}]`).join(';')};${cuts.map((_, index) => `[v${index}]`).join('')}amix=inputs=${cuts.length}:normalize=0,${pad}[voice]`, '-map', '[voice]', ...format, join(media, 'voice.wav')], signal)
    tracks['voice.wav'] = {}
  }
  if (plan.music.file) {
    const { gain, dip } = MUSIC_LEVELS[plan.music.level]
    const fade = Math.min(MUSIC_FADE.out, plan.total / 4)
    const bed = (dipping = '') => ffmpeg(['-ss', fixed(plan.music.startAt), '-stream_loop', '-1', '-i', join(videoDir, plan.music.file), '-af', `aresample=48000,${stereo},asetpts=PTS-STARTPTS,volume=${fixed(plan.music.gain + gain)}dB${dipping},afade=t=in:d=${MUSIC_FADE.in},afade=t=out:st=${fixed(plan.total - fade)}:d=${fixed(fade)},${pad}`, '-t', total, ...format, join(media, 'music.wav')], signal)
    await bed()
    let carve = null
    if (tracks['voice.wav']) {
      carve = await carveBed(join(media, 'voice.wav'), join(media, 'music.wav'), { version, strength: MUSIC_CARVE, signal })
      const spans = carve ? [] : await speechSpans(join(media, 'voice.wav'), plan.total, signal)
      // Down over MUSIC_RAMP while the narrator speaks, back up by MUSIC_RELEASE after, in dB.
      const under = spans.map(([from, to]) => `if(lte(t,${fixed(to)}),clip((t-${fixed(from - MUSIC_RAMP)})/${MUSIC_RAMP},0,1),exp((${fixed(to)}-t)/${MUSIC_RELEASE}))`)
      if (under.length) await bed(`,volume='pow(10,-${dip}*${under.reduce((most, span) => `max(${most},${span})`)}/20)':eval=frame`)
    }
    tracks['music.wav'] = carve ?? {}
  }
  const sounds = [
    ...plan.effects.map(effect => ({ input: ['-ss', fixed(effect.mediaStart), ...(effect.seconds === null ? [] : ['-t', fixed(effect.seconds)]), '-i', effect.file], at: effect.at, volume: effect.volume })),
    ...await clipSounds(plan, videoDir),
  ]
  if (sounds.length) {
    await ffmpeg([...sounds.flatMap(sound => sound.input), '-filter_complex', `${sounds.map((sound, index) => `[${index}:a]aresample=48000,${stereo},volume=${fixed(sound.volume)},${delay(sound.at)}[s${index}]`).join(';')};${sounds.map((_, index) => `[s${index}]`).join('')}amix=inputs=${sounds.length}:normalize=0,${pad}[sounds]`, '-map', '[sounds]', ...format, join(media, 'sounds.wav')], signal)
    tracks['sounds.wav'] = {}
  }
  return tracks
}

// Where the narrator speaks in a voice track: [[from, to]] in seconds, a pause under MUSIC_HOLD kept
// inside its span.
async function speechSpans(file, seconds, signal) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', `silencedetect=n=-40dB:d=${MUSIC_HOLD}`, '-f', 'null', '-'], { signal, maxBuffer: 1 << 26 })
  const spans = []
  let from = 0
  let speaking = true
  for (const [, edge, at] of stderr.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    if (edge === 'start' && Number(at) > from) spans.push([from, Number(at)])
    speaking = edge === 'end'
    if (speaking) from = Number(at)
  }
  if (speaking && seconds > from) spans.push([from, seconds])
  return spans
}

// The sound of each clip made with its sound on, over its shot.
async function clipSounds(plan, videoDir) {
  const sounds = []
  for (const shot of plan.shots.filter(item => item.sound)) {
    const file = join(videoDir, shot.source.file)
    const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', file])
    if (stdout.trim()) sounds.push({ input: ['-ss', fixed(shot.source.lead), '-t', fixed(shot.duration), '-i', file], at: shot.in, volume: 1 })
  }
  return sounds
}

// The project's page: a layer a shot, its clip or picture shown from the shot's start to its end and
// the transition after it, a colour under dips and zooms, the super, the subtitles, and the sound
// tracks; and the timeline HyperFrames seeks, which plays each transition from the table in board.mjs,
// eased as the animatic eases it, a picture's camera move, the shot's super and the subtitles' phrase
// at each moment, drawn by frame-draw.js and subtitle-draw.js with super.css and subtitles.css, the
// studio's own, so a frame of the film is the animatic's frame at that time.
function filmHtml(plan, tracks) {
  const [width, height] = plan.size
  const font = plan.font?.file ? `display${extname(plan.font.file).toLowerCase()}` : null
  const layers = plan.shots.map((shot, index) => {
    const tag = shot.file.endsWith('.mp4') ? `<video class="clip" src="${shot.file}" muted playsinline data-start="${fixed(shot.in)}" data-duration="${fixed(shot.duration + shot.tail)}" data-track-index="${index + 1}"></video>` : `<img class="clip" src="${shot.file}" alt="" data-start="${fixed(shot.in)}" data-duration="${fixed(shot.duration + shot.tail)}" data-track-index="${index + 1}">`
    return `  <div class="shot" id="shot-${index + 1}" data-shot="${shot.id}">${tag}</div>`
  })
  const audio = Object.entries(tracks).map(([file, attributes], index) => `  <audio id="${basename(file, '.wav')}" class="clip" src="media/${file}" data-start="0" data-duration="${fixed(plan.total)}" data-track-index="${plan.shots.length + 10 + index}" data-volume="1"${Object.entries(attributes).map(([name, value]) => ` ${name}="${value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('')}></audio>`)
  const film = {
    total: plan.total,
    width,
    shots: plan.shots.map(shot => ({ in: shot.in, out: shot.in + shot.duration, end: shot.in + shot.duration + shot.tail, move: shot.file.endsWith('.mp4') ? null : shot.move, super: shot.super })),
    joins: plan.shots.slice(1).flatMap((shot, index) => (shot.transitionIn.seconds ? [{ at: shot.in, seconds: shot.transitionIn.seconds, out: index, in: index + 1, type: shot.transitionIn.type, direction: shot.transitionIn.direction, colour: shot.transitionIn.color }] : [])),
    keys: TRANSITIONS,
    subtitles: plan.subtitles?.chunks ?? [],
    subtitleBox: plan.subtitles?.box ?? null,
  }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${width}, height=${height}">
<title>${plan.variant}: the film</title>
<style>
  html, body { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; background: #000; }
  #root { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; }
  .shot, #colour { position: absolute; inset: 0; overflow: hidden; }
  .shot { transform-origin: 50% 50%; visibility: hidden; }
  .shot > video, .shot > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  #colour { display: none; }
${font ? `  @font-face { font-family: "Board Display"; src: url("media/${font}"); font-weight: 1 1000; font-display: block; }
` : ''}  #root { --frame-width: ${width}px; --board-display-font: ${[font && '"Board Display"', plan.font?.family && JSON.stringify(plan.font.family), '"Avenir Next"', 'Futura', 'sans-serif'].filter(Boolean).join(', ')};${plan.subtitles?.said ? ` --board-subs-said: ${plan.subtitles.said};` : ''} }
  #root > .board-super { z-index: 99; }
  #root > .board-subs { z-index: 100; }
${readFileSync(SUPER_CSS, 'utf8')}
${readFileSync(SUBTITLES_CSS, 'utf8')}</style>
</head>
<body>
<div id="root" data-composition-id="film" data-start="0" data-duration="${fixed(plan.total)}" data-width="${width}" data-height="${height}">
  <div id="colour"></div>
${layers.join('\n')}
${audio.join('\n')}
</div>
<script>
${readFileSync(FRAME_DRAW, 'utf8')}
${readFileSync(SUBTITLE_DRAW, 'utf8')}
(function () {
  var FILM = ${JSON.stringify(film)};
  var shots = Array.prototype.slice.call(document.querySelectorAll('.shot'));
  var colour = document.getElementById('colour');
  var headline = document.createElement('div');
  headline.className = 'board-super';
  headline.hidden = true;
  document.getElementById('root').append(headline);
  var subtitles = FILM.subtitleBox && subtitleLayer(FILM.subtitleBox);
  if (subtitles) document.getElementById('root').append(subtitles);
  // The display font loads now, so a super is fitted in it from its first frame.
  if (document.fonts) document.fonts.load('800 80px "Board Display"');
  function ease(p) { return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function side(keys, p, direction) {
    if (!keys) return { opacity: '', transform: '' };
    var span = keys.span || [0, 1];
    var eased = ease(Math.max(0, Math.min(1, (p - span[0]) / (span[1] - span[0]))));
    var value = function (pair, rest) { return pair ? pair[0] + (pair[1] - pair[0]) * eased : rest; };
    var x = value(keys.x, 0), y = value(keys.y, 0);
    if (direction === 'right') x = -x;
    if (direction === 'up') { y = x; x = 0; }
    if (direction === 'down') { y = -x; x = 0; }
    return { opacity: keys.opacity ? String(value(keys.opacity, 1)) : '', transform: 'translate(' + x + '%, ' + y + '%) scale(' + value(keys.scale, 1) + ')' };
  }
  function subtitle(t) {
    if (subtitles) drawSubtitle(subtitles, subtitleAt(FILM.subtitles, t), t);
  }
  function apply(t) {
    shots.forEach(function (layer, index) {
      var shot = FILM.shots[index];
      layer.style.visibility = t >= shot.in && t < shot.end ? 'visible' : 'hidden';
      layer.style.opacity = '';
      layer.style.transform = '';
      layer.style.zIndex = String(index + 1);
      if (shot.move) layer.firstElementChild.style.transform = cameraTransform(shot.move, Math.max(0, Math.min(1, (t - shot.in) / (shot.out - shot.in))));
    });
    var now = FILM.shots.find(function (shot) { return t < shot.out; }) || FILM.shots[FILM.shots.length - 1];
    drawSuper(headline, now.super && now.super.text, now.super && now.super.box, FILM.width);
    colour.style.display = 'none';
    FILM.joins.forEach(function (join) {
      if (t < join.at || t >= join.at + join.seconds) return;
      var p = (t - join.at) / join.seconds;
      var spec = FILM.keys[join.type];
      var out = side(spec.out, p, join.direction), into = side(spec.in, p, join.direction);
      shots[join.out].style.opacity = out.opacity;
      shots[join.out].style.transform = out.transform;
      shots[join.in].style.opacity = into.opacity;
      shots[join.in].style.transform = into.transform;
      shots[join.out].style.zIndex = spec.top === 'out' ? '60' : '50';
      shots[join.in].style.zIndex = spec.top === 'out' ? '50' : '60';
      if (join.colour) { colour.style.background = join.colour; colour.style.display = 'block'; colour.style.zIndex = '40'; }
    });
    subtitle(t);
  }
  var time = 0;
  var timeline = {
    seek: function (t) { time = t; apply(t); return timeline; },
    time: function (t) { return t === undefined ? time : timeline.seek(t); },
    totalTime: function (t) { return t === undefined ? time : timeline.seek(t); },
    duration: function () { return FILM.total; },
    totalDuration: function () { return FILM.total; },
    progress: function () { return time / FILM.total; },
    pause: function () { return timeline; },
    play: function () { return timeline; },
    paused: function () { return true; },
    eventCallback: function () { return timeline; },
    getChildren: function () { return []; },
    kill: function () {},
  };
  window.__timelines = window.__timelines || {};
  window.__timelines.film = timeline;
  apply(0);
})();
</script>
</body>
</html>
`
}

// The integrated loudness of a file's sound in LUFS, null when it has none.
export async function loudness(file, signal) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', file], { signal })
  if (!stdout.trim()) return null
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-map', '0:a', '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'], { signal, maxBuffer: 1 << 26 })
  const found = /Integrated loudness:\s*I:\s*(-?[\d.]+|-inf) LUFS/.exec(stderr)
  return found && found[1] !== '-inf' ? Number(found[1]) : null
}

// Renders the project in dir to out: HyperFrames draws it, then its sound is evened to LOUDNESS LUFS
// with a limiter at -2 dBFS, which keeps its true peaks under -1.5 dBTP once it is AAC, the picture
// copied as it is. The encoder gets 16-bit samples: from floats, ffmpeg's own AAC encoder can push a
// sharp hi-hat past full scale. Returns the loudness measured after.
export async function renderFilm(dir, out, { version, quality, say, signal }) {
  const raw = join(dir, `.render-${quality}.mp4`)
  await hyperframes(version, ['render', dir, '-o', raw, '-q', QUALITIES[quality].hyperframes, '--fps', String(FPS)], { say, signal })
  say('evening the loudness', 1)
  const before = await loudness(raw, signal)
  if (before === null) copyFileSync(raw, out)
  else await ffmpeg(['-i', raw, '-c:v', 'copy', '-af', `volume=${fixed(LOUDNESS - before)}dB,alimiter=limit=0.8:level=false,aformat=sample_fmts=s16`, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], signal)
  rmSync(raw, { force: true })
  return loudness(out, signal)
}

// A still a shot from the film, where stillAt says, as a small JPEG data URL.
export async function filmStills(file, plan, signal) {
  const stills = []
  for (const shot of plan.shots) {
    const at = stillAt(shot, plan.subtitles?.chunks ?? [])
    const { stdout } = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-ss', fixed(at), '-i', file, '-frames:v', '1', '-vf', 'scale=240:-2', '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '5', '-'], { signal, encoding: 'buffer', maxBuffer: 1 << 24 })
    stills.push({ label: shot.label, n: shot.n, at, src: `data:image/jpeg;base64,${stdout.toString('base64')}` })
  }
  return stills
}

// When a shot's still is taken: its middle, or with subtitles over it, the middle of the chunk nearest
// its middle, so the still shows them as the film does.
function stillAt(shot, chunks) {
  const middle = shot.in + shot.duration / 2
  const over = chunks.map(chunk => (chunk.start + chunk.end) / 2).filter(at => at >= shot.in && at < shot.in + shot.duration)
  return over.length ? over.reduce((best, at) => (Math.abs(at - middle) < Math.abs(best - middle) ? at : best)) : middle
}

// The length of a media file in seconds.
export async function mediaSeconds(file) {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
  return Number(stdout.trim())
}

// What a film is made of, as a short hash of its plan: every shot's source, the voice, music, effects,
// subtitles and font, each composition's page and the files of its folder, but not the round it was
// planned in or the lines on what is missing, held and missing; paths from the video folder, and no
// name of a composition's frames, which hashes where the lab sits, so a lab seen by another path keeps
// its stamps.
// A render keeps the stamp of the plan it rendered; a build that plans the board to another stamp shows
// that render as made before the change.
export function filmStamp(plan, videoDir) {
  const { round, held, missing, ...made } = plan
  const shots = made.shots.map(shot => (shot.composition ? { ...shot, composition: { ...shot.composition, frames: null, folder: folderStamp(dirname(shot.composition.path)) } } : shot))
  const text = JSON.stringify({ ...made, shots }, (key, value) => (typeof value === 'string' && isAbsolute(value) ? posix(relative(videoDir, value)) : value))
  return createHash('sha1').update(text).digest('hex').slice(0, 16)
}

// The renders kept for a video's boards, by variant: { draft, final }, each its record with its src
// and its size in bytes on disk.
export function readFilms(videoDir) {
  const dir = join(videoDir, FINAL_DIR)
  const films = {}
  for (const quality of Object.keys(QUALITIES)) {
    const file = join(dir, `film-${quality}.json`)
    if (!existsSync(file)) continue
    const record = JSON.parse(readFileSync(file, 'utf8'))
    if (!existsSync(join(dir, record.file))) continue
    films[record.variant] ??= {}
    films[record.variant][quality] = { ...record, src: `${FINAL_DIR}/${record.file}`, bytes: statSync(join(dir, record.file)).size }
  }
  return films
}
