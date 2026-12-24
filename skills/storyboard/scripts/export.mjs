import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { analyseRound } from './analyse.mjs'
import { matchEnd, matchStart, seconds, timecode } from './board.mjs'
import { shotPngs } from './frames.mjs'
import { readOwn } from './own.mjs'
import { subtitleBox } from './subtitles.mjs'
import { voiceFaults } from './take-check.mjs'
import { findSpeakingModel, findVideoModel } from './video-models.mjs'

// Exports the final board of a round into <video folder>/final/: for each shot, its start frame as a
// clean PNG at the video's size (no labels, no marks: the image the model gets) and as a board PNG
// with them, for people, and its line of the voice-over as <shot>.voice.mp3; for a filmed shot that
// matches into motion graphics, the frame its clip must end on, that composition's first frame, as
// <shot>.end.png, by matchEnd, the rule clip.mjs follows; for one that matches out of motion graphics,
// its start frame is that composition's last frame, by matchStart; voice-over.mp3, the
// board's whole take, the one to lay down; shots.md with every shot's fields and its prompts ready to
// send, with the settings for each tool on a line of their own, and the images each start-frame prompt
// names after the start frame, each person's approved look copied in as look-<id>.png and each image
// from a studio note under its own name; script.md, the A/V script with timecodes; and subtitles.json,
// the subtitles to burn in, with where they sit, their font and colour.

const [roundArg, variantArg] = process.argv.slice(2)
if (!roundArg) {
  console.error(`Usage: node ${process.argv[1]} <final round folder> [variant], e.g. .storyboard/acme-demo/round-4 A-tour`)
  process.exit(1)
}
const roundDir = resolve(process.cwd(), roundArg)
if (!existsSync(roundDir)) {
  console.error(`No such folder: ${roundDir}`)
  process.exit(1)
}
const videoDir = dirname(roundDir)
const browser = await launchChromium()
const result = await analyseRound(roundDir, browser)
const variants = result.board.boards.map(board => board.variant)
const variant = variantArg ?? (variants.length === 1 ? variants[0] : null)
if (!variants.includes(variant)) {
  await browser.close()
  console.error(`Name the board to export: ${variants.join(', ') || 'this round has no boards'}`)
  process.exit(1)
}
const board = result.board.boards.find(item => item.variant === variant)
const problems = result.problems.filter(line => board.labels.some(label => line.startsWith(label)) || !/^[A-Z]\S*--/.test(line))
const undrawn = board.labels.filter(label => !result.shots[label].drawn)
if (undrawn.length) problems.push(`no frame yet for ${undrawn.join(', ')}: export a board whose every shot has a frame`)
const ends = Object.fromEntries(board.labels.map(label => [label, matchEnd(result.board, label, videoDir)]))
for (const [label, end] of Object.entries(ends).filter(([, end]) => end && !end.drawn)) {
  problems.push(`${label}: its clip must end on shot ${end.next.n}'s first frame, which is not drawn yet. Fix ${end.next.composition?.file ?? `motion/${end.next.id}.html`} so the build draws it, then export again`)
}
const starts = Object.fromEntries(board.labels.map(label => [label, matchStart(result.board, label, videoDir)]))
for (const [label, start] of Object.entries(starts).filter(([, start]) => start && !start.drawn)) {
  problems.push(`${label}: its clip must start from shot ${start.before.n}'s last frame, which is not drawn yet. Fix ${start.before.composition?.file ?? `motion/${start.before.id}.html`} so the build draws it, then export again`)
}
if (problems.length) {
  await browser.close()
  console.error(`Not exported. Fix these, then run verify.mjs:\n  ${problems.join('\n  ')}`)
  process.exit(1)
}

const finalDir = join(videoDir, 'final')
mkdirSync(finalDir, { recursive: true })
for (const file of readdirSync(finalDir)) {
  if (file.endsWith('.png') || file.endsWith('.mp3') || file === 'subtitles.json') rmSync(join(finalDir, file))
}
// The take the board plays: in the edit it is laid down whole, and each shot's cut of it sits beside it.
const take = board.takes.find(item => item.src === board.take) ?? null
// Where a clip speaks for itself (talking.mjs), the voices are laid as the film has them, from its first second.
const spoken = board.labels.map(label => result.shots[label]).filter(shot => shot.voice)
const mixed = spoken.some(shot => shot.speech?.by === 'clip')
if (mixed) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...spoken.flatMap(shot => ['-i', join(videoDir, shot.voice.src)]), '-filter_complex', `${spoken.map((shot, index) => `[${index}:a]aresample=48000,adelay=${Math.round(shot.in * 1000)}:all=1[v${index}]`).join(';')};${spoken.map((_, index) => `[v${index}]`).join('')}amix=inputs=${spoken.length}:normalize=0,apad=whole_dur=${board.total},atrim=0:${board.total}[out]`, '-map', '[out]', '-ac', '1', '-b:a', '160k', join(finalDir, 'voice-over.mp3')])
else if (take) copyFileSync(join(videoDir, take.src), join(finalDir, 'voice-over.mp3'))
if (mixed || take) {
  console.log(relative(process.cwd(), join(finalDir, 'voice-over.mp3')))
}
const workDir = join(videoDir, '.build', basename(roundDir))
mkdirSync(workDir, { recursive: true })
const sections = []
const rows = []
// Each person's approved look, which every start frame of them is sent with.
for (const person of result.board.cast.filter(item => item.approved)) copyFileSync(join(videoDir, 'cast', person.approved), join(finalDir, `look-${person.id}.png`))
for (const label of board.labels) {
  const shot = result.shots[label]
  const name = `${String(shot.n).padStart(2, '0')}-${shot.id}`
  const screen = result.screens.find(item => item.label === label)
  // A shot that matches out of motion graphics starts from that composition's last frame, not its sketch.
  await shotPngs(browser, { ...screen, overlay: shot.overlay }, result.size, { workDir, board: join(finalDir, `${name}.board.png`), clean: !starts[label] && join(finalDir, `${name}.start.png`) })
  if (starts[label]) copyFileSync(join(videoDir, starts[label].file), join(finalDir, `${name}.start.png`))
  console.log(relative(process.cwd(), join(finalDir, `${name}.start.png`)))
  if (ends[label]) {
    copyFileSync(join(videoDir, ends[label].file), join(finalDir, `${name}.end.png`))
    console.log(relative(process.cwd(), join(finalDir, `${name}.end.png`)))
  }
  if (shot.voice) copyFileSync(join(videoDir, shot.voice.src), join(finalDir, `${name}.voice.mp3`))
  for (const line of shot.lines ?? []) if (line.voice) copyFileSync(join(videoDir, line.voice.src), join(finalDir, `${name}.${line.speaker}-${line.k + 1}.mp3`))
  for (const reference of shot.references.filter(item => item.kind === 'note' && existsSync(join(videoDir, item.file)))) copyFileSync(join(videoDir, reference.file), join(finalDir, basename(reference.file)))
  sections.push(shotSection(shot, name, ends[label], starts[label]))
  rows.push(`| ${shot.n} | ${timecode(shot.in)}–${timecode(shot.out)} (${seconds(shot.duration)}) | ${cell([shot.beat, shot.kind !== 'footage' && `${shot.kind === 'motion' ? 'Motion graphics' : 'Footage + motion'}: ${shot.composition?.file ?? 'no composition yet'}`, shot.n > 1 && shot.transitionIn.type !== 'cut' && `In: ${shot.transitionIn.name}`, starts[label] && `Starts from shot ${starts[label].before.n}'s last frame: ${name}.start.png`, ends[label] && `Ends on shot ${ends[label].next.n}'s first frame: ${name}.end.png`, [shot.size, shot.angle, shot.move].filter(Boolean).join(', '), shot.action, shot.super && `Super: ${shot.super}`, shot.realUI && 'Real UI'])} | ${cell([...(shot.lines ? shot.lines.map(line => `${line.name}: ${line.vo}`) : [shot.vo ? `VO: ${shot.vo}` : 'No VO']), shot.meter, shot.sfx && `SFX / music: ${shot.sfx}`])} |`)
}
await browser.close()

const subtitles = board.subtitles.on && board.subtitles.chunks.length ? board.subtitles : null
if (subtitles) writeFileSync(join(finalDir, 'subtitles.json'), `${JSON.stringify({ box: subtitleBox(result.size), font: result.brief.displayFont, said: result.brief.brand[0]?.hex ?? null, chunks: subtitles.chunks }, null, 2)}\n`)
const look = result.brief.look ? `Look, in every start-frame prompt: ${result.brief.look}\n\n` : ''
writeFileSync(join(finalDir, 'shots.md'), `# ${basename(videoDir)}: shots\n\nFrom ${basename(roundDir)}, board ${variant}. ${board.labels.length} shots, ${seconds(board.total)}${result.board.target ? ` of ${seconds(result.board.target)}` : ''}.\n\n${look}${voiceOver()}For each shot: send <shot>.start.png and its start-frame prompt to an image model, approve the still, then send the still and its motion prompt to the video model${Object.values(ends).some(Boolean) ? ', with <shot>.end.png as the end image where a shot has one: its clip must end on that frame' : ''}.${Object.values(starts).some(Boolean) ? ' Where a shot starts from the last frame of the graphics before it, send its <shot>.start.png to the video model as it is, with no image model.' : ''} Set what the \`>\` lines say in each tool's own settings; they are not prompt text. Supers and captions are set in the edit, never generated.${subtitles ? ' Burn in subtitles.json\'s subtitles: each phrase in its box, white over footage and dark on a white pill over motion graphics, the word being said in its colour.' : ''}\n\n${sections.join('\n')}`)
const words = board.labels.reduce((sum, label) => sum + result.shots[label].words, 0)
writeFileSync(join(finalDir, 'script.md'), `# ${basename(videoDir)}: A/V script\n\n${board.labels.length} shots, ${seconds(board.total)}, ${words} words of VO at ${result.board.pace} words a second.\n\n| # | Time | Video | Audio |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`)
console.log(relative(process.cwd(), join(finalDir, 'shots.md')))
console.log(relative(process.cwd(), join(finalDir, 'script.md')))
if (subtitles) console.log(relative(process.cwd(), join(finalDir, 'subtitles.json')))

// What shots.md says of the voice-over: the take to lay down with what is wrong in it, or that there is none yet.
function voiceOver() {
  const faults = voiceFaults(board, result.shots)
  for (const line of faults) console.error(line)
  return (faults.length ? `Do not post this voice-over: ${faults.join(' ')}\n\n` : '') + voiceOverWords()
}

function voiceOverWords() {
  if (!board.labels.some(label => result.shots[label].vo)) return ''
  if (mixed) return `Voice-over: voice-over.mp3, every voice of the film where it goes, from 0:00. ${spoken.filter(shot => shot.speech?.by === 'clip').map(shot => `Shot ${shot.n}`).join(', ')} ${spoken.filter(shot => shot.speech?.by === 'clip').length === 1 ? 'is' : 'are'} said in the clip itself, and that voice is in this file, evened with the others: lay it down from the start of the film and mute every clip, so no line is heard twice.${board.labels.some(label => result.shots[label].vo && !result.shots[label].voice) ? ' Some lines have no voice yet: make them before the final edit.' : ''}\n\n`
  if (!take) {
    console.error('No voice-over yet: make one in the studio\'s Make view, then export again.')
    return 'Voice-over: no take yet. Make one in the studio\'s Make view, then export again.\n\n'
  }
  if (take.scene) return `Voice-over: voice-over.mp3, the whole scene, each speaker in their own voice, the lines in the script's order with their pauses and all as loud as each other (${board.speakers.map(speaker => `${speaker.name}: ${speaker.voice}`).join(', ')}). Lay it down whole as the voice track. Each shot's <shot>.voice.mp3 is its part of it, and <shot>.<speaker>-<n>.mp3 one line alone, for a clip of that person speaking on camera.${take.stale ? ' A voice is not made with the words as they are now: make the voices before the final edit.' : ''}\n\n`
  if (take.stale) console.error(`The words changed since ${take.name} of the voice-over: make a new take before the final edit.`)
  return `Voice-over: voice-over.mp3, every narrator line in one take (${take.name}, ${take.voice}${take.seconds ? `, ${seconds(take.seconds)}` : ''}). Lay it down whole as the voice track: one read keeps one tone, pace and level from line to line. Each shot's <shot>.voice.mp3 is its line cut from the same take, to place a line by hand.${take.stale ? ' The words changed since this take: make a new take before the final edit.' : ''}\n\n`
}

// An image a start-frame prompt names after the start frame: a person's look, the picture of the shot
// it continues from, or an image from a studio note.
function referenceFile(reference) {
  if (reference.kind === 'cast') return reference.file ? `look-${reference.id}.png (${reference.name}'s look)` : `${reference.name}'s look, not approved yet`
  if (reference.kind === 'note') return `${basename(reference.file)} (from a studio note)`
  return `shot ${reference.n}'s approved picture`
}

function cell(parts) {
  return parts.filter(Boolean).map(part => String(part).replace(/\|/g, '\\|')).join('<br>')
}

// A shot's words, each line with who says it on a board that names its speakers: "Mara: You are late."
function spokenBy(shot) {
  return shot.lines ? shot.lines.map(line => `${line.name}: ${line.vo}`).join(' ') : shot.vo
}

// Where a take of real footage is, what it was cut from, and for a stock clip who made it and its licence.
function footageLine(clip) {
  const { id, from, sound, photo, name } = clip.own
  const cut = photo ? `a photo (${name}), moved in slowly` : `seconds ${from}–${Math.round((from + clip.seconds) * 100) / 100} of ${clip.stock ? 'the clip' : name}`
  const whole = readOwn(videoDir, id)
  const credit = clip.stock ? ` From ${clip.stock.source}, by ${clip.stock.author}: ${clip.stock.page}. Licence: ${clip.stock.licence}, ${clip.stock.licencePage}.` : ''
  return `${clip.src}, ${clip.stock ? 'free stock footage' : 'filmed by the user'}: ${cut}, ${sound ? 'with its own sound' : 'silent'}.${whole ? ` The whole file: own/${whole.file}.` : ''}${credit}`
}

// end: the frame the shot's clip must end on, from matchEnd, or null; start: the frame it must start
// from, from matchStart, or null.
function shotSection(shot, name, end, start) {
  // The take the shot plays, and the model shots.md names: that take's, else the one picked for the
  // video's clips.
  const chosen = shot.clips.find(clip => clip.file === shot.clipChosen && !clip.stale) ?? null
  const model = findVideoModel(chosen?.model) ?? (shot.onCamera ? findSpeakingModel(result.board.picks.speaking) : findVideoModel(result.board.picks.clip))
  const lines = [`## ${shot.n}. ${shot.beat || shot.id} · ${timecode(shot.in)}–${timecode(shot.out)} · ${seconds(shot.duration)}`, '']
  lines.push(`- ${[shot.size, shot.angle, shot.move].filter(Boolean).join(' · ')}`)
  lines.push(`- Action: ${shot.action}`)
  if (shot.vo) lines.push(`- VO: ${spokenBy(shot)} (${shot.meter})${shot.spoken !== shot.vo ? `, read as: ${shot.spoken}` : ''}${shot.voice ? `, cut ${name}.voice.mp3` : ''}`)
  if (shot.onCamera) lines.push(`- ${shot.onCamera.name === 'Narrator' ? 'The person in the picture' : shot.onCamera.name} says it on camera: ${shot.speech.by === 'clip' ? 'the clip has its own voice, which is in voice-over.mp3 already, so mute the clip' : 'the clip is made to the voice-over, so mute it and lay it from the shot\'s first frame'}`)
  if (shot.super) lines.push(`- Super, set in the edit: ${shot.super}`)
  if (shot.sfx) lines.push(`- SFX / music: ${shot.sfx}`)
  if (shot.n > 1) lines.push(`- In: ${shot.transitionIn.name}${shot.transitionIn.color ? `, through ${shot.transitionIn.color}` : ''}${shot.transitionIn.direction && shot.transitionIn.direction !== 'left' ? `, ${shot.transitionIn.direction}` : ''}`)
  if (shot.composition) lines.push(`- ${shot.kind === 'motion' ? 'Motion graphics' : 'Graphics over the footage'}: ${shot.composition.file}, ${seconds(shot.composition.duration)}, rendered with the whole film`)
  if (shot.realUI) lines.push(`- Real UI: ${shot.realUI}`)
  if (shot.continues) lines.push('- Continues the shot before: its start frame is that clip\'s last frame')
  if (shot.kind === 'motion') {
    lines.push('', `Board: ${name}.board.png · Still: ${name}.start.png, the composition at ${seconds(shot.poster)}`, '', 'No model makes this shot: it is its composition, played in the film as it is.', '')
    return lines.join('\n')
  }
  if (chosen?.own) {
    lines.push('', `Board: ${name}.board.png`, '', '### Real footage, no model', '', footageLine(chosen), '')
    return lines.join('\n')
  }
  lines.push('', `Board: ${name}.board.png · Start frame: ${name}.start.png${end ? ` · End frame: ${name}.end.png` : ''}`, '')
  if (start) lines.push(`The clip must start from ${name}.start.png, shot ${start.before.n}'s last frame, so the match cuts from shot ${start.before.n} on the same picture.${end ? '' : ' Trim the clip from its end, keeping its first frame.'}`, '')
  if (end) lines.push(`The clip must end on ${name}.end.png, shot ${end.next.n}'s first frame, so the match cuts to shot ${end.next.n} on the same picture. Send it to the video model as the end image, and trim the clip from its start, keeping its last frame.`, '')
  if (start) lines.push('### Start frame', '', `${name}.start.png is the start image as it is: shot ${start.before.n}'s last frame, with no image model.`, '')
  else if (shot.prompts.start) lines.push('### Start frame, image model', '', `> Set in your image tool: ${result.board.size}`, `> Send these images, in this order: ${[`${name}.start.png`, ...shot.references.map(referenceFile)].map((file, index) => `${index + 1} ${file}`).join(', ')}`, '', shot.prompts.start, '')
  else lines.push('### Start frame', '', `${name}.start.png is the start image as it is: the real screenshot, with no image model.`, '')
  if (shot.prompts.end) lines.push('### End frame, image model', '', `> Set in your image tool: ${result.board.size}`, '', shot.prompts.end, '')
  if (shot.prompts.motion) {
    // One line of settings, for the model of the take the shot plays, or the one picked.
    const clip = chosen?.seconds ?? shot.clipSeconds[model.id]
    const length = !clip ? `its clips are too short for the ${seconds(shot.duration)} shot` : clip > shot.duration ? `${clip} s clip, trimmed to ${end ? 'its last ' : start ? 'its first ' : ''}${seconds(shot.duration)}` : `${clip} s clip`
    const startFrame = start ? `start frame ${name}.start.png, ` : ''
    const endFrame = end ? `end frame ${name}.end.png in ${model.end}` : shot.prompts.end ? `end frame in ${model.end}, the still made from the end-frame prompt` : 'no end frame'
    const settings = `${model.name} (${model.id}): ${startFrame}${length}, ${findSpeakingModel(model.id)?.speaks === 'sound' ? `the line as its audio, ${name}.voice.mp3` : (shot.clipSound === true || shot.onCamera) && model.audio ? `sound on (${model.audio})` : 'sound off'}, ${endFrame}`
    lines.push('### Motion, video model', '', `> Set in the video tool: ${settings}`, '', shot.prompts.motion, '')
    const made = shot.clips.filter(clip => !clip.stale)
    if (made.length) lines.push(`Clips made: ${made.map(clip => `${clip.src} (Clip ${clip.take}, ${clip.name}${clip === chosen ? ', the one the film plays' : ''})`).join(', ')}`, '')
  }
  if (shot.prompts.negative && model.negative) lines.push(`Negative prompt (${model.negative}): ${shot.prompts.negative}`, '')
  return lines.join('\n')
}
