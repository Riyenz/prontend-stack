// The check of a finished film (film-check.mjs), on films made here with known faults and a made-up shop.
// The voice: four lines spoken with say under a tone, laid as the take has them, then with a line's end
// cut, its start cut, a line gone, one over the one before, and two swapped; with whisper-cli here, a
// line the take itself leaves out. The picture: a moving test pattern, then with black frames, a held
// clip, a long still, and an opening that is empty, still and silent; a dip through black in a join and
// a short white flash are meant. The text: a small film page and composition with a subtitle and
// headline that are fine, then in a zone the apps cover, off the screen, too small, over other words,
// and out of step with the voice; then a film of graphics that speaks, where a line that builds word by
// word, one that leaves letter by letter and one slid under a cover are fine, one that is late is found
// by the film's own sound, and what that sound cannot settle is not checked; subtitles over words in a clip, where macOS can read them. Then the
// whole check of the film fixture, with who mends each fault and its price, a reason in allow that keeps
// one with no new render, and the studio at 1280 x 800 and 390 x 844: the film playing on while
// its check runs, a quiet Checked, the things to check in the one list, and a press that goes to the
// moment. Nothing is spent. storyboard.test.mjs runs it after film-save.test.mjs.
// Run: node test/storyboard/film-check.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { readLabs, readToken } from '../../skills/design-loop/scripts/labs.mjs'
import { analyseRound } from '../../skills/storyboard/scripts/analyse.mjs'
import { alignerMissing } from '../../skills/storyboard/scripts/align.mjs'
import { checkFilm } from '../../skills/storyboard/scripts/film-check.mjs'
import { findingLines } from '../../skills/storyboard/scripts/film-findings.mjs'
import { checkPicture } from '../../skills/storyboard/scripts/film-picture.mjs'
import { checkText } from '../../skills/storyboard/scripts/film-text.mjs'
import { checkVoice } from '../../skills/storyboard/scripts/film-voice.mjs'
import { filmStamp, planFilm, writeProject } from '../../skills/storyboard/scripts/film.mjs'
import { localSpeech } from '../../skills/storyboard/scripts/take.mjs'
import { startStudio } from '../studio.mjs'
import { sayLines, sayWords } from './say-take.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const exec = promisify(execFile)
const ffmpeg = args => exec('ffmpeg', ['-y', '-loglevel', 'error', ...args])
const work = mkdtempSync(join(tmpdir(), 'storyboard-film-check-'))
const ids = found => found.map(item => item.id)

// ---- The voice.
const LINES = ['Fresh bread comes out of the oven at seven every morning.', 'The first people are already waiting by the green door.', 'Take a warm loaf home before the rain starts again.', 'Find us beside the old clock tower on Mill Street.']
const takeFile = join(work, 'take.wav')
const take = sayLines(takeFile, LINES, [600, 600, 600])
const total = take.lines.at(-1).end + 0.6
const lines = LINES.map((said, index) => {
  const from = Math.max(0, take.lines[index].start - 0.1)
  return { label: `shot-${index + 1}`, n: index + 1, vo: said, said, file: takeFile, takeAt: from, at: from, seconds: take.lines[index].end - from + 0.1, words: [{ start: take.lines[index].start - from, end: take.lines[index].end - from }] }
})
// The take in pieces, [from, to, at] in seconds, under a tone, as the film's sound.
async function voiced(name, pieces) {
  const file = join(work, `${name}.wav`)
  const cuts = pieces.map(([from, to, at], index) => `[0:a]atrim=${from}:${to},asetpts=PTS-STARTPTS,adelay=${Math.round(at * 1000)}:all=1[p${index}]`)
  await ffmpeg(['-i', takeFile, '-f', 'lavfi', '-i', `aevalsrc=0.03*sin(2*PI*330*t)+0.02*sin(2*PI*495*t):d=${total}:s=24000`, '-filter_complex', `${cuts.join(';')};${pieces.map((_, index) => `[p${index}]`).join('')}[1:a]amix=inputs=${pieces.length + 1}:normalize=0:duration=longest[a]`, '-map', '[a]', '-t', String(total), file])
  return file
}
const [one, two, three] = take.lines
const voices = {
  good: [[0, total, 0]],
  end: [[0, one.end - 0.35, 0], [one.end + 0.05, total, one.end + 0.05]],
  start: [[0, two.start - 0.05, 0], [two.start + 0.35, total, two.start + 0.35]],
  gone: [[0, two.start - 0.05, 0], [two.end + 0.05, total, two.end + 0.05]],
  over: [[0, three.start - 0.05, 0], [three.start - 0.05, three.end + 0.05, three.start - 1.05], [three.end + 0.05, total, three.end + 0.05]],
}
const heard = Object.fromEntries(await Promise.all(Object.entries(voices).map(async ([name, pieces]) => [name, (await checkVoice({ film: await voiced(name, pieces), lines, total })).found])))
assert.deepEqual(heard.good, [], 'the take as it was laid')
assert.deepEqual([ids(heard.end), heard.end[0].label], [['film-voice-cut'], 'shot-1'])
assert.match(heard.end[0].text, /^The voice is cut off before the end of “Fresh bread/)
assert.ok(Math.abs(heard.end[0].at - (one.end - 0.35)) < 0.25, `the moment it is cut: ${heard.end[0].at}, cut at ${one.end - 0.35}`)
assert.deepEqual([ids(heard.start), heard.start[0].label], [['film-voice-cut'], 'shot-2'])
assert.match(heard.start[0].text, /^The voice is cut off at the start of “The first people/)
assert.deepEqual([ids(heard.gone), heard.gone[0].label], [['film-voice-missing'], 'shot-2'])
assert.deepEqual([ids(heard.over), heard.over[0].label], [['film-voice-over'], 'shot-3'])
ok('the voice: nothing found on the take as it was laid; a cut end, a cut start, a line gone and two lines at once each found once, on its shot, at its moment')
if (localSpeech()) {
  const whole = await voiced('left-out', voices.good)
  const extra = { ...lines[3], label: 'shot-5', n: 5, vo: 'Every loaf is baked by hand with flour from our own mill.', said: 'Every loaf is baked by hand with flour from our own mill.' }
  const left = (await checkVoice({ film: whole, lines: [...lines, extra], total })).found
  assert.ok(left.some(item => item.id === 'film-voice-missing' && item.label === 'shot-5' && item.take), 'a line the take never says')
  const swapped = (await checkVoice({ film: whole, lines: lines.map((line, index) => ({ ...line, vo: LINES[[0, 2, 1, 3][index]], said: LINES[[0, 2, 1, 3][index]] })), total })).found
  assert.ok(swapped.some(item => item.id === 'film-voice-order' && item.take), 'the take says two lines the other way round')
  ok('the words: a line the take never says, and two it says the other way round')
}
else console.log('--  no speech-to-text on this Mac: the take\'s own words were not checked')

// ---- The picture. Each film is 6 s of a moving pattern with something done to it.
const SIZE = [270, 480]
async function pictured(name, filter = 'null', sound = 'sine=f=300') {
  const file = join(work, `${name}.mp4`)
  await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=270x480:rate=30:duration=6', '-f', 'lavfi', '-i', sound, '-filter_complex', `[0:v]${filter}[v]`, '-map', '[v]', '-map', '1:a', '-t', '6', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', file])
  return file
}
const paint = (colour, from, to) => `drawbox=color=${colour}:t=fill:enable='between(t,${from},${to})'`
const freeze = (from, seconds) => `split[x][y];[x]trim=0:${from + 0.03},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${seconds}[c];[y]trim=${from + 0.03 + seconds},setpts=PTS-STARTPTS[d];[c][d]concat=n=2:v=1`
const look = async (film, more = {}) => checkPicture({ film, size: SIZE, total: 6, joins: [], mask: null, clips: [], hasSound: true, ...more })
const [moving, black, flash, held, still, opening] = await Promise.all([
  pictured('moving'), pictured('black', paint('black', 3, 3.08)), pictured('flash', paint('white', 3, 3.08)), pictured('held', freeze(1, 1)), pictured('still', freeze(2.2, 3.5)),
  pictured('opening', `${freeze(0, 2.2)},${paint('black', 0, 0.02)}`, 'aevalsrc=\'if(gt(t,2.1),0.3*sin(2*PI*300*t),0)\':s=48000'),
])
assert.deepEqual(await look(moving), [], 'a film that moves')
assert.deepEqual(await look(flash), [], 'a short white flash is a cut that was meant')
const dark = await look(black)
assert.deepEqual([ids(dark), dark[0].at], [['film-blank'], 3])
assert.deepEqual(await look(black, { joins: [{ at: 2.8, seconds: 0.5 }] }), [], 'a dip through black in a join is meant')
const ran = await look(held, { clips: [{ label: 'shot-1', n: 1, from: 1, to: 2 }] })
assert.deepEqual([ids(ran), ran[0].label, ran[0].text], [['film-clip-held'], 'shot-1', 'The clip ran out, so its last frame is held for 1 s.'])
assert.deepEqual(await look(moving, { clips: [{ label: 'shot-1', n: 1, from: 1, to: 2 }] }), [], 'a clip said to be short whose picture moves on')
const long = await look(still)
assert.deepEqual([ids(long), Math.abs(long[0].at - 2.2) < 0.1], [['film-still'], true])
assert.deepEqual(ids(await look(opening)).sort(), ['film-open-empty', 'film-open-silent'], 'an empty first frame and a silent opening')
assert.deepEqual(ids(await look(await pictured('stands', freeze(0, 2.2)))), ['film-open-still'])
ok('the picture: nothing on a film that moves, a white flash or a dip in a join; black frames, a clip that ran out, a long still, and an opening that is empty, still or silent each found')

// ---- The text. A film page as the renderer reads it, and a composition of four headlines.
const browser = await launchChromium()
const page = join(work, 'page')
mkdirSync(join(page, 'media'), { recursive: true })
const W = 1080
const H = 1920
const script = body => `<script>window.__timelines = { ${body} }</script>`
writeFileSync(join(page, 'index.html'), `<!doctype html><style>body{margin:0;width:${W}px;height:${H}px;position:relative;font:700 64px Arial}.board-super,.board-subs-line{position:absolute;white-space:nowrap}</style><div class="board-super"></div><div class="board-subs-line"></div>
${script(`film: { seek(t) {
  const [head, line] = document.querySelectorAll('div')
  head.textContent = t < 2 ? 'Warm bread' : 'Under the buttons'
  Object.assign(head.style, t < 2 ? { left: '200px', top: '400px', fontSize: '90px' } : { left: '900px', top: '1250px', fontSize: '20px' })
  line.textContent = t < 2 ? 'comes out' : 'at seven'
  Object.assign(line.style, { left: t < 2 ? '390px' : '-90px', top: '1200px' })
} }`)}`)
writeFileSync(join(page, 'graphics.html'), `<!doctype html><style>body{margin:0;width:${W}px;height:${H}px;position:relative;font:700 90px Arial}h1{position:absolute;left:200px;margin:0;font:inherit;visibility:hidden}</style>
<h1 style="top:300px">early bird</h1><h1 style="top:500px">warm loaf</h1><h1 style="top:1180px">mill street</h1>
${script('g: { seek(t) { document.querySelectorAll(\'h1\').forEach((node, index) => { node.style.visibility = t >= [0.5, 1.6, 0.5][index] ? \'visible\' : \'hidden\' }) } }')}`)
const shot = (n, from, more = {}) => ({ label: `shot-${n}`, n, in: from, out: from + 2, file: '', super: '', words: [], ...more })
const chunk = (start, text, over = 'motion') => ({ start, end: start + 1.4, over, words: text.split(' ').map(word => ({ text: word, start })) })
const read = async (shots, chunks) => (await checkText({ dir: page, size: [W, H], shots, chunks, folders: [page], browser, workDir: join(work, 'frames') })).found
assert.deepEqual(await read([shot(1, 0, { super: 'Warm bread' })], [chunk(0.2, 'comes out')]), [], 'a headline and a subtitle in their places')
const placed = await read([shot(1, 0, { super: 'Warm bread' }), shot(2, 2, { super: 'Under the buttons' })], [chunk(0.2, 'comes out'), chunk(2.2, 'at seven')])
assert.deepEqual(placed.map(item => [item.id, item.label]).sort(), [['film-text-small', 'shot-2'], ['film-text-zone', 'shot-2'], ['film-text-zone', 'shot-2']], 'a small headline under the buttons and a subtitle off the screen')
assert.ok(placed.some(item => item.text === 'The subtitle “at seven” runs off the screen.'))
const graphics = { path: join(page, 'graphics.html'), id: 'g', from: 0 }
const said = (early, warm, mill) => [['early', early], ['bird', early + 0.2], ['warm', warm], ['loaf', warm + 0.2], ['mill', mill], ['street', mill + 0.2]].map(([text, start]) => ({ text, start }))
assert.deepEqual(await read([shot(1, 0, { composition: graphics, words: said(0.4, 1.4, 0.5) })], []), [], 'words that show as they are said')
const cutOf = async (name, at) => {
  const tab = await browser.newPage({ viewport: { width: W, height: H } })
  await tab.goto(pathToFileURL(graphics.path).href)
  await tab.evaluate(at => window.__timelines.g.seek(at), at)
  await tab.screenshot({ path: join(work, `${name}.png`) })
  await tab.close()
  await ffmpeg(['-loop', '1', '-t', '2', '-r', '30', '-i', join(work, `${name}.png`), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(page, `media/${name}.mp4`)])
  return `media/${name}.mp4`
}
const over = await checkText({ dir: page, size: [W, H], shots: [shot(1, 0, { file: await cutOf('graphics', 1.8), composition: graphics, words: said(0.4, 1.4, 0.5) })], chunks: [chunk(0.2, 'comes out')], folders: [page], browser, workDir: join(work, 'frames') })
if (over.read) assert.deepEqual(over.found.map(item => [item.id, item.text]), [['film-text-over', 'The subtitle “comes out” covers the words “mill street”.']])
else assert.deepEqual([over.found, over.unsure.length], [[], 1], 'what the picture cannot confirm is not checked')
ok('the text: nothing on words in their places and in step; a headline too small and under the apps\' buttons, a subtitle off the screen, and a subtitle over the graphics\' own words each found')

// A film of graphics that speaks. Four shots, a line each, every word's moment known: the first builds
// word by word as it is said, the second leaves letter by letter, the third slides half off the screen
// under a cover the page does not know of, and the fourth shows 1.5 s after the voice says it, under the
// apps' caption.
if (alignerMissing()) console.log('--  this Mac cannot place words: graphics against the film\'s own sound were not checked')
else {
  const SPOKEN = ['Fresh bread comes every morning', 'Turn one loaf into breakfast', 'Take the green door', 'Every street sells honey']
  const LATE_BY = 1.5
  const sound = join(work, 'graphics.wav')
  const { words } = sayWords(sound, SPOKEN, { pauses: [2, 2, 2], tail: 3 })
  let taken = 0
  const spoken = SPOKEN.map((vo) => {
    const own = words.slice(taken, taken += vo.split(' ').length)
    return { vo, words: own, start: own[0].start, end: own.at(-1).end }
  })
  const [, leaves, slides, behind] = spoken
  const total = spoken.at(-1).end + 3
  writeFileSync(join(page, 'spoken.html'), `<!doctype html><style>body{margin:0;width:${W}px;height:${H}px;position:relative;overflow:hidden;font:700 90px Arial}p{position:absolute;left:120px;top:500px;width:900px;margin:0;visibility:hidden}p:last-of-type{top:1640px}i{position:absolute;inset:0;background:#0a5;visibility:hidden}</style>
${SPOKEN.map((line, index) => `<p>${index === 1 ? line.split('').map(letter => `<span>${letter}</span>`).join('') : line.split(' ').map(word => `<span>${word}</span>`).join(' ')}</p>`).join('')}<i></i>
${script(`s: { seek(t) {
  const spoken = ${JSON.stringify(spoken)}
  const show = (node, on) => { node.style.visibility = on ? 'visible' : 'hidden' }
  document.querySelectorAll('p').forEach((line, index) => {
    const { start, end, words } = spoken[index]
    const gone = end + 1.7
    line.querySelectorAll('span').forEach((part, n) => show(part, t < gone && t >= [words[n]?.start, start, start, start + ${LATE_BY}][index] && !(index === 1 && t > end + 0.3 + n * 0.05)))
    if (index === 2) line.style.left = t > end + 0.3 ? '-210px' : '120px'
  })
  show(document.querySelector('i'), t > spoken[2].end + 0.3 && t < spoken[2].end + 1.7)
} }`)}`)
  // The film, a still for each moment its picture changes.
  const moments = [0, ...spoken[0].words.map(word => word.start), ...spoken.map(line => line.end + 1.7), leaves.start, ...leaves.vo.split('').map((_, n) => leaves.end + 0.3 + n * 0.05), slides.start, slides.end + 0.3, behind.start + LATE_BY].sort((a, b) => a - b)
  const tab = await browser.newPage({ viewport: { width: W, height: H } })
  await tab.goto(pathToFileURL(join(page, 'spoken.html')).href)
  const list = []
  for (const [index, at] of moments.entries()) {
    await tab.evaluate(at => window.__timelines.s.seek(at), at + 0.001)
    await tab.screenshot({ path: join(work, `spoken-${index}.png`) })
    list.push(`file 'spoken-${index}.png'\nduration ${(moments[index + 1] ?? total) - at}`)
  }
  await tab.close()
  writeFileSync(join(work, 'spoken.txt'), `${list.join('\n')}\nfile 'spoken-${moments.length - 1}.png'\n`)
  const spokenFilm = async (name, audio) => {
    const file = join(work, `${name}.mp4`)
    await ffmpeg(['-f', 'concat', '-i', join(work, 'spoken.txt'), ...audio, '-map', '0:v', '-map', '1:a', '-r', '30', '-t', String(total), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', file])
    return file
  }
  const [talks, silent] = await Promise.all([spokenFilm('talks', ['-i', sound]), spokenFilm('silent', ['-f', 'lavfi', '-i', 'anullsrc=r=24000'])])
  const starts = spoken.map((line, index) => index ? line.start - 0.2 : 0)
  // The shots as planned, the voice's words moved by slip seconds in the plan and not in the film.
  const against = (film, only, slip = 0) => checkText({ film, lines: SPOKEN.map((vo, index) => ({ label: `shot-${index + 1}`, vo, said: vo })), dir: page, size: [W, H], shots: only.map(index => shot(index + 1, starts[index], { out: starts[index + 1] ?? total, composition: { path: join(page, 'spoken.html'), id: 's', from: starts[index] }, words: spoken[index].words.map(({ word, start }) => ({ text: word, start: start + slip })) })), chunks: [], folders: [page], browser, workDir: join(work, `spoken-${only.join('')}${slip}`) })
  assert.deepEqual(await against(talks, [0, 1, 2]), { found: [], read: true, unsure: [] }, 'a line that builds as it is said, one that leaves letter by letter, and one slid under a cover')
  const late = await against(talks, [0, 1, 2, 3])
  assert.deepEqual(late.found.map(item => [item.id, item.label]), [['film-text-zone', 'shot-4'], ['film-words-late', 'shot-4']])
  assert.match(late.found[1].text, /^“Every street sells honey” shows 1\.[456] s after the voice says it\.$/)
  assert.deepEqual(await against(talks, [0], -1.5), { found: [], read: true, unsure: [] }, 'late by the plan, and in step by the film\'s own sound')
  const unheard = await against(silent, [3])
  assert.deepEqual([ids(unheard.found), unheard.unsure], [['film-text-zone'], ['“Every street sells honey” against the voice: its words could not be placed on the film\'s own sound']])
  ok('graphics against the film\'s own sound: nothing on a line that builds word by word, leaves letter by letter or slides under a cover, nor on one late only in the plan; one 1.5 s late and under the caption found; without the voice in the sound, not checked')
}

// A clip with words where the subtitle goes, white on it with no pill.
const sign = await browser.newPage({ viewport: { width: 540, height: 960 } })
await sign.setContent('<body style="margin:0;background:#fff;font:700 40px Arial"><p style="position:absolute;left:150px;top:597px;margin:0">Opening hours</p>')
await sign.screenshot({ path: join(work, 'sign.png') })
await sign.close()
await ffmpeg(['-loop', '1', '-t', '2', '-r', '30', '-i', join(work, 'sign.png'), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(page, 'media/01-sign.mp4')])
const signed = await checkText({ dir: page, size: [W, H], shots: [shot(1, 0, { file: 'media/01-sign.mp4' })], chunks: [chunk(0.2, 'comes out', 'footage')], folders: [page], browser, workDir: join(work, 'frames') })
if (signed.read) {
  assert.deepEqual(ids(signed.found), ['film-text-over'])
  assert.match(signed.found[0].text, /^The subtitle “comes out” runs over other words in the picture for 1\.\d s\.$/)
  ok('a subtitle over words in the clip, read from its frames')
}
else console.log('--  this Mac cannot read text in pictures: subtitles over a clip\'s words were not checked')

// ---- The whole check, on the film fixture: a filmed shot whose clip is 1 s of its 2, two shots of
// graphics, and lines with no voice-over yet.
const repo = join(work, 'repo')
const videoDir = join(repo, '.storyboard/film')
cpSync(join(here, 'film/video'), videoDir, { recursive: true })
cpSync(join(here, 'film/demo'), join(repo, 'videos/demo'), { recursive: true })
await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=1200:d=0.4', join(repo, 'videos/demo/tick.wav')])
mkdirSync(join(videoDir, 'music'))
await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=220:d=8', join(videoDir, 'music/bed.wav')])
mkdirSync(join(repo, 'fonts'))
copyFileSync('/System/Library/Fonts/Supplemental/Arial Black.ttf', join(repo, 'fonts/display.ttf'))
const env = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none' }
async function build() {
  try { await exec(process.execPath, [join(skills, 'storyboard/scripts/round.mjs'), '.storyboard/film/round-1'], { cwd: repo, env, maxBuffer: 1 << 26 }) }
  catch (error) { assert.fail(`${error.stdout}${error.stderr}`) }
  return JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(videoDir, 'round-1.html'), 'utf8'))[1])
}
let board = await build()
mkdirSync(join(videoDir, 'clips'))
await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=270x480:rate=30', '-t', '1', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(videoDir, 'clips/open-clip-1.mp4')])
writeFileSync(join(videoDir, 'clips/open-clip-1.json'), JSON.stringify({ file: 'open-clip-1.mp4', round: 'round-1', shot: 'open', label: 'A-cut--open', model: 'kwaivgi/kling-v3.0-std/image-to-video', name: 'Kling 3.0 Std', seconds: 1, prompt: board.shots['A-cut--open'].prompts.motion, start: { kind: 'still' }, estimate: 0, created: '2026-12-01T11:00:00.000Z' }))
await build()
const result = await analyseRound(join(videoDir, 'round-1'), browser)
const plan = planFilm(result, 'A-cut', { videoDir, round: 'round-1' })
const stamp = filmStamp(plan, videoDir)
const finalDir = join(videoDir, 'final')
const dir = join(finalDir, 'film')
mkdirSync(dir, { recursive: true })
await writeProject(plan, { result, browser, videoDir, dir, quality: 'draft', version: '0.8.231', say: () => {} })
const filmFile = join(finalDir, 'film-final.mp4')
copyFileSync(await pictured('fixture', freeze(1, 1)), filmFile)
const check = await checkFilm({ film: filmFile, dir, plan, result, videoDir, browser })
assert.deepEqual(check.failed, [])
assert.deepEqual(check.findings.map(item => [item.id, item.n, item.fix.by]), [['film-voice-missing', 1, 'owner'], ['film-clip-held', 1, 'agent']])
const [missing, short] = check.findings
assert.match(missing.fix.text, /^Make the voice-over, about \$\d+\.\d\d\.$/, 'a new take has its price')
assert.ok(missing.fix.cost > 0 && short.fix.cost === undefined)
assert.ok(check.findings.every(item => item.still.startsWith('data:image/jpeg;base64,') && item.still.length < 40000), 'a small still each')
assert.match(findingLines(check)[1], /^0:0[01] shot 1 film-clip-held: The clip ran out, so its last frame is held for \d(?:\.\d)? s\. Fix it for free: End the shot where its clip ends\.$/)
ok(`the whole check in ${check.took} s: who mends each fault, and what a new voice-over costs`)

// ---- In the studio. The record as render.mjs leaves it, with the check.
const recordFile = join(finalDir, 'film-final.json')
const record = { file: 'film-final.mp4', round: 'round-1', variant: 'A-cut', quality: 'final', seconds: 6, bytes: statSync(filmFile).size, size: [270, 480], lufs: -15.1, hyperframes: '0.8.231', hyperframesFrom: 'brief.md', music: null, musicLine: '', missing: plan.missing, stills: [], stamp, pictures: {}, created: '2026-12-09T10:00:00.000Z', took: 1 }
const keep = value => writeFileSync(recordFile, JSON.stringify({ ...record, ...(value ? { check: value } : {}) }))
const clean = { findings: [], checked: check.checked, skipped: ['Subtitles over words in the picture: this Mac cannot read text in pictures'], failed: [], took: 4 }
const cut = () => board.boards.find(item => item.variant === 'A-cut')
keep(check)
board = await build()
assert.deepEqual([cut().film.renders.final.stale, cut().film.renders.final.check.findings.map(item => item.kept)], [false, [null, null]])
// A reason written in the board after the render keeps the finding, and the film is still of the board.
const boardFile = join(videoDir, 'round-1/A-cut.board.json')
const written = readFileSync(boardFile, 'utf8')
writeFileSync(boardFile, written.replace('"id": "open",', '"id": "open", "allow": { "film-clip-held": "the door stays open on purpose" },'))
board = await build()
assert.deepEqual([cut().film.renders.final.stale, cut().film.renders.final.check.findings.map(item => item.kept)], [false, [null, 'the door stays open on purpose']])
ok('a reason in allow keeps a finding with no new render')

rmSync(join(videoDir, 'studio.js'), { force: true })
const studio = await startStudio({ PRONTEND_ATLAS_FAKE_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none' })
const lab = readLabs().find(item => item.dir.endsWith('repo/.storyboard/film'))
const url = `http://127.0.0.1:${studio.port}/${readToken()}/${lab.id}/round-1.html#b=export`
const errors = []
const DEVICES = { desktop: { viewport: { width: 1280, height: 800 } }, phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } }
async function open(device) {
  const context = await browser.newContext(DEVICES[device])
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const tab = await context.newPage()
  tab.on('pageerror', error => errors.push(error.message))
  await tab.goto(url)
  await tab.waitForSelector('body[data-ready="true"]')
  await tab.waitForFunction(() => document.querySelector('.film-video')?.readyState >= 2)
  return tab
}
const shoot = (tab, name) => shotsDir && tab.screenshot({ path: join(shotsDir, `film-check-${name}.png`) })
const press = (tab, selector) => (tab.viewportSize().width < 700 ? tab.tap(selector) : tab.click(selector))
const inside = tab => tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

for (const device of ['desktop', 'phone']) {
  const tab = await open(device)
  // Two things to check, one kept: the button under the film opens the one list, with both.
  assert.equal(await tab.locator('.film-check-open').innerText(), '1 thing to check in the film')
  if (device === 'phone') assert.ok((await tab.locator('.film-check-open').boundingBox()).height >= 44, 'a 44 px target')
  await tab.locator('.film-check-open').scrollIntoViewIfNeeded()
  await shoot(tab, `found-${device}`)
  await press(tab, '.film-check-open')
  const rows = await tab.locator('.checks-open[data-film]').evaluateAll(nodes => nodes.map(node => ({ where: node.querySelector('.checks-where').textContent, text: node.querySelector('.checks-text').textContent, fix: node.querySelector('.checks-fix')?.textContent ?? null, kept: node.querySelector('.checks-kept')?.textContent ?? null, still: node.querySelector('img').naturalWidth > 0 })))
  assert.deepEqual(rows.map(row => [row.fix !== null, row.kept, row.still]), [[true, null, true], [false, 'Kept: the door stays open on purpose', true]])
  assert.equal(rows[0].where, 'Shot 1 · Doors open · 0:00')
  assert.equal(rows[0].fix, missing.fix.text)
  assert.ok(await inside(tab))
  await shoot(tab, `list-${device}`)
  // A press goes to that moment of the film.
  await press(tab, '.checks-item[data-kept="true"] .checks-open')
  await tab.waitForFunction(at => Math.abs(document.querySelector('.film-video').currentTime - at) < 0.05, short.at)
  assert.deepEqual(await tab.evaluate(() => [document.getElementById('checks-panel').hidden, document.querySelector('.film-video').paused, document.body.dataset.boardView]), [true, true, 'export'])
  await shoot(tab, `moment-${device}`)
  await tab.context().close()
}
ok('things to check: one button under the film, the studio\'s one list with the moment, a still and the price, and a press goes to the moment')

// The film lands and plays while its check runs, plays on as the check comes in, and is not sent with
// something open. runInStudio stands in for the server, so each step can be looked at.
writeFileSync(boardFile, written)
keep(clean)
board = await build()
for (const device of ['desktop', 'phone']) {
  const tab = await open(device)
  assert.equal(await tab.locator('.film-check').innerText(), 'Checked', 'all clear: one quiet word')
  assert.equal(await tab.locator('.film-checked').isVisible(), false)
  await tab.locator('.film-check').scrollIntoViewIfNeeded()
  await shoot(tab, `clear-${device}`)
  await press(tab, '.film-check')
  assert.deepEqual(await tab.locator('.film-checked li').allInnerTexts(), [...clean.checked.map(line => `${line}.`), `Not checked. ${clean.skipped[0]}.`])
  assert.ok(await inside(tab))
  await shoot(tab, `clear-open-${device}`)
  await tab.evaluate(() => {
    runInStudio = (path, body, { onStarted, onEvent }) => new Promise((done) => {
      onStarted()
      window.studioSays = onEvent
      window.studioDone = done
    })
    const film = structuredClone(BOARD.boards.find(item => item.variant === 'A-cut').film.renders.final)
    delete film.check
    window.fresh = { ...film, created: '2026-12-09T11:00:00.000Z' }
    window.sent = 0
    renderFilm((open) => { window.sent += open ? 0 : 1 })
  })
  await tab.waitForSelector('.film-progress')
  await tab.evaluate(() => {
    window.studioSays({ type: 'result', result: window.fresh })
    window.studioSays({ type: 'status', text: 'Checking the film' })
  })
  await tab.waitForFunction(() => document.querySelector('.film-check')?.textContent === 'Checking the film…')
  assert.equal(await tab.locator('.film-progress').count(), 0, 'the render\'s progress is gone once the film can be watched')
  await tab.evaluate(async () => {
    window.player = document.querySelector('.film-video')
    window.player.muted = true
    window.pauses = 0
    window.player.addEventListener('pause', () => { window.pauses += 1 })
    await window.player.play()
  })
  await shoot(tab, `checking-${device}`)
  await tab.evaluate((found) => {
    window.studioSays({ type: 'result', result: { ...window.fresh, check: found } })
    window.studioDone(null)
  }, check)
  await tab.waitForFunction(() => document.querySelector('.film-check')?.textContent === '2 things to check in the film')
  await tab.waitForTimeout(300)
  assert.deepEqual(await tab.evaluate(() => [document.querySelector('.film-video') === window.player, window.player.paused, window.pauses, window.sent]), [true, false, 0, 0], 'the film plays on, and is not sent with things to check')
  await tab.context().close()
}
ok('while it checks: the film is there and plays on as the check comes in; all clear is one quiet Checked with what was checked behind it; Approve and send waits when something is found')

// A render with nothing found goes on to what waited for it, and a part that stopped says so.
{
  const tab = await open('desktop')
  const words = await tab.evaluate(async ({ clean }) => {
    runInStudio = async (path, body, { onStarted, onEvent }) => {
      onStarted()
      const film = structuredClone(BOARD.boards.find(item => item.variant === 'A-cut').film.renders.final)
      delete film.check
      film.created = '2026-12-09T12:00:00.000Z'
      onEvent({ type: 'result', result: film })
      onEvent({ type: 'result', result: { ...film, check: { ...clean, failed: ['The voice: it could not be read'] } } })
      return null
    }
    window.sent = 0
    renderFilm((open) => { window.sent += open ? 0 : 1 })
    await new Promise(done => setTimeout(done, 300))
    return [window.sent, document.querySelector('.film-check').textContent]
  }, { clean })
  assert.deepEqual(words, [1, 'Not fully checked'])
  await tab.context().close()
}
assert.deepEqual(errors, [])
await browser.close()
await studio.stop()
ok('a check with a part that stopped says Not fully checked')
console.log('film check checks passed')
