import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { analyseRound } from './analyse.mjs'
import { seconds, timecode } from './board.mjs'
import { shotPngs } from './frames.mjs'
import { findVideoModel } from './video-models.mjs'

// Exports the final board of a round into <video folder>/final/: for each shot, its start frame as a
// clean PNG at the video's size (no labels, no marks: the image the model gets) and as a board PNG
// with them, for people; shots.md with every shot's fields and its prompts ready to send, with the
// settings for each tool on a line of their own; and script.md, the A/V script with timecodes.

const [roundArg, variantArg] = process.argv.slice(2)
if (!roundArg) {
  console.error(`Usage: node ${process.argv[1]} <final round folder> [variant], e.g. .storyboard/clocktap-demo/round-4 A-tour`)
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
if (problems.length) {
  await browser.close()
  console.error(`Not exported. Fix these, then run verify.mjs:\n  ${problems.join('\n  ')}`)
  process.exit(1)
}

const finalDir = join(videoDir, 'final')
mkdirSync(finalDir, { recursive: true })
for (const file of readdirSync(finalDir)) {
  if (file.endsWith('.png')) rmSync(join(finalDir, file))
}
const workDir = join(videoDir, '.build', basename(roundDir))
mkdirSync(workDir, { recursive: true })
const sections = []
const rows = []
for (const label of board.labels) {
  const shot = result.shots[label]
  const name = `${String(shot.n).padStart(2, '0')}-${shot.id}`
  const screen = result.screens.find(item => item.label === label)
  await shotPngs(browser, { ...screen, overlay: shot.overlay }, result.size, { workDir, board: join(finalDir, `${name}.board.png`), clean: join(finalDir, `${name}.start.png`) })
  console.log(relative(process.cwd(), join(finalDir, `${name}.start.png`)))
  sections.push(shotSection(shot, name))
  rows.push(`| ${shot.n} | ${timecode(shot.in)}–${timecode(shot.out)} (${seconds(shot.duration)}) | ${cell([shot.beat, shot.kind !== 'footage' && `${shot.kind === 'motion' ? 'Motion graphics' : 'Footage + motion'}: ${shot.composition?.file ?? 'no composition yet'}`, shot.n > 1 && shot.transitionIn.type !== 'cut' && `In: ${shot.transitionIn.name}`, [shot.size, shot.angle, shot.move].filter(Boolean).join(', '), shot.action, shot.super && `Super: ${shot.super}`, shot.realUI && 'Real UI'])} | ${cell([shot.vo ? `VO: ${shot.vo}` : 'No VO', shot.meter, shot.sfx && `SFX / music: ${shot.sfx}`])} |`)
}
await browser.close()

const look = result.brief.look ? `Look, in every start-frame prompt: ${result.brief.look}\n\n` : ''
writeFileSync(join(finalDir, 'shots.md'), `# ${basename(videoDir)}: shots\n\nFrom ${basename(roundDir)}, board ${variant}. ${board.labels.length} shots, ${seconds(board.total)}${result.board.target ? ` of ${seconds(result.board.target)}` : ''}.\n\n${look}For each shot: send <shot>.start.png and its start-frame prompt to an image model, approve the still, then send the still and its motion prompt to the video model. Set what the \`>\` lines say in each tool's own settings; they are not prompt text. Supers and captions are set in the edit, never generated.\n\n${sections.join('\n')}`)
const words = board.labels.reduce((sum, label) => sum + result.shots[label].words, 0)
writeFileSync(join(finalDir, 'script.md'), `# ${basename(videoDir)}: A/V script\n\n${board.labels.length} shots, ${seconds(board.total)}, ${words} words of VO at ${result.board.pace} words a second.\n\n| # | Time | Video | Audio |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`)
console.log(relative(process.cwd(), join(finalDir, 'shots.md')))
console.log(relative(process.cwd(), join(finalDir, 'script.md')))

function cell(parts) {
  return parts.filter(Boolean).map(part => String(part).replace(/\|/g, '\\|')).join('<br>')
}

function shotSection(shot, name) {
  const model = findVideoModel(shot.model)
  const lines = [`## ${shot.n}. ${shot.beat || shot.id} · ${timecode(shot.in)}–${timecode(shot.out)} · ${seconds(shot.duration)}`, '']
  lines.push(`- ${[shot.size, shot.angle, shot.move].filter(Boolean).join(' · ')}`)
  lines.push(`- Action: ${shot.action}`)
  if (shot.vo) lines.push(`- VO: ${shot.vo} (${shot.meter})${shot.spoken !== shot.vo ? `, read as: ${shot.spoken}` : ''}${shot.voice ? `, clip ${shot.voice.src}` : ''}`)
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
  lines.push('', `Board: ${name}.board.png · Start frame: ${name}.start.png`, '')
  if (shot.prompts.start) lines.push('### Start frame, image model', '', `> Set in your image tool: ${result.board.size}`, '', shot.prompts.start, '')
  else lines.push('### Start frame', '', `${name}.start.png is the start image as it is: the real screenshot, with no image model.`, '')
  if (shot.prompts.end) lines.push('### End frame, image model', '', `> Set in your image tool: ${result.board.size}`, '', shot.prompts.end, '')
  if (shot.prompts.motion) {
    // The same motion prompt goes to the draft model and the final one, each with its own settings.
    const settings = pass => {
      const each = findVideoModel(shot.models[pass])
      const clip = shot.clipSeconds[pass]
      return `${pass} on ${each.name} (${each.id}): ${clip > shot.duration ? `${clip} s clip, trimmed to ${seconds(shot.duration)}` : `${clip} s clip`}, ${shot.clipSound === true && each.audio ? `sound on (${each.audio})` : 'sound off'}, ${shot.prompts.end ? `end frame in ${each.end}` : 'no end frame'}`
    }
    lines.push('### Motion, video model', '', `> Set in the video tool: ${settings('draft')}`, `> ${settings('final')}`, '', shot.prompts.motion, '')
    const made = shot.clips.filter(clip => !clip.stale)
    if (made.length) lines.push(`Clips made: ${made.map(clip => `${clip.src} (${clip.pass}, ${clip.name})`).join(', ')}`, '')
  }
  if (shot.prompts.negative) lines.push(`Negative prompt (${model.negative}): ${shot.prompts.negative}`, '')
  return lines.join('\n')
}
