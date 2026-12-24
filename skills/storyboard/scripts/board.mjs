import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { readOutputSizes } from '../../blockout/scripts/screens.mjs'
import { briefText, firstLineOf, sayFor, valueOf } from '../../design-loop/scripts/brand-file.mjs'
import { MEDIA_PATH } from '../../design-loop/scripts/notes-media.mjs'
import { toolSettingIn } from '../../blockout/scripts/prompt.mjs'
import { readSpeakerTakes, readTakes, readUse, takesFor } from './media.mjs'
import { PART_KEYS, sourceParts } from './picture.mjs'
import { PAUSE_MOST } from './scene.mjs'
import { readTold } from './told.mjs'
import { clipSeconds, DEFAULT_VOICE, HOOK_MOST, isHook, MUSIC_PARTS, VOICE_NAMES } from './video-models.mjs'

// A storyboard round holds one <variant>.board.json per board: its shots in play order. Each shot is
// one panel, and one generated clip later. A shot's frame is <variant>--<id>.svg or .scene.json next
// to it, drawn as a blockout; a shot with no frame shows as a card with its action, as in a script
// round or a concept. This file reads boards and the brief, does the timing math, writes each shot's
// prompts, and says what breaks the rules. round.mjs, verify.mjs and export.mjs all read it, so the
// studio, the checks and the exported files agree.

// Voiceover pace: 2.5 words a second, 150 a minute. A line that does not fit gets cut, never read faster.
export const PACE = 2.5
export const BOARD_SUFFIX = '.board.json'
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

// Fields a shot may have. Text fields are plain sentences; the rest say what they hold.
// say is the VO as the voice reads it, when that differs from the written line: numbers and names
// spelled out as spoken. The script, captions and the timing keep vo. super is the headline, the
// designed text on screen, and accent the words of it set in the brand colour; caption is the short
// phrase under the voice, one at most 3 words, or none. part is the shot's place in the video, a key
// of PARTS; headlines the three options offered for super; allow keeps a check of checks.mjs open on
// purpose, by its id, with the reason. start and end are the picture prompt's parts, { scene, set,
// people, ... } (picture.mjs), or a sentence, as older boards wrote them. stock is what to search free
// stock video for, 2 to 5 plain words with no name.
// speaker is who says the vo, the narrator when left out, and pause the seconds of quiet before it; a shot
// with a talk in it has lines in their place, { speaker, vo, say, pause } each (speakers.mjs). onCamera says
// that person speaks the line in the picture, true, or who of them does (talking.mjs).
const TEXT_FIELDS = ['beat', 'size', 'angle', 'move', 'action', 'vo', 'say', 'super', 'accent', 'caption', 'sfx', 'motion', 'audio', 'negative', 'stock']
const PICTURE_FIELDS = ['start', 'end']
const OTHER_FIELDS = ['id', 'kind', 'part', 'headlines', 'allow', 'duration', 'transitionIn', 'poster', 'realUI', 'still', 'clipSound', 'approved', 'continues', 'cast', 'follows', 'composition', 'subtitles', 'referenceImages', 'speaker', 'pause', 'lines', 'onCamera']
const LINE_FIELDS = ['speaker', 'vo', 'say', 'pause']

// The parts of a video, as the beat table names them: a reel opens on a hook, cuts to the logo, shows
// the product and ends on a card.
export const PARTS = { hook: 'Hook', logo: 'Logo beat', product: 'Product', end: 'End card', other: 'Other' }

// The kinds of shot. footage is made by the video model from a start picture. motion is motion
// graphics: a HyperFrames composition the agent writes with the repo's motion kit, in
// motion/<shot id>.html in the video folder; it costs nothing to make, plays live in the studio and
// is rendered with the whole film at export. footage+motion is footage with a composition over it,
// such as captions, a phone sliding in or the logo over its last second: both parts are kept.
export const KINDS = ['footage', 'motion', 'footage+motion']

// A motion shot may play a part of a composition elsewhere in the project, as a motion kit's one
// film-long composition: composition { file, id, from, to }, file from the project root (the folder
// that holds .storyboard), id the timeline it registers, from and to the seconds of it the shot plays.
// Several shots can play parts of one composition. Without it, a shot plays motion/<shot id>.html whole.
export function parseComposition(raw, say) {
  if (raw === undefined) return null
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    say('composition is { "file": "videos/reel/index.html", "id": "main", "from": 3.2, "to": 4.6 }')
    return null
  }
  const file = String(raw.file ?? '')
  const from = Number(raw.from ?? 0)
  const to = Number(raw.to)
  if (!/\.html$/.test(file) || file.startsWith('/') || file.split('/').some(part => part === '..' || part === '')) say(`composition.file "${file}" is the composition's HTML from the project root, such as "videos/reel/index.html"`)
  else if (typeof raw.id !== 'string' || !raw.id) say('composition.id is the id of the timeline the composition registers, such as "main"')
  else if (!(from >= 0) || !(to > from)) say('composition.from and composition.to are the seconds of the composition the shot plays, from before to')
  else return { file, id: raw.id, from, to }
  return null
}

export const hasFootage = shot => shot.kind !== 'motion'

export const hasMotion = shot => shot.kind !== 'footage'

// How loud the music bed plays, by the level picked for it. A bed is first evened to MUSIC_LUFS by the
// gain measured when it landed, so each level sounds the same with every take; gain is then the
// level's dB on it. The film carves the bed under the voice at MUSIC_CARVE, HyperFrames' voiceover
// carve: cuts in the voice's bands and a gain that holds the bed under the voice while the narrator
// speaks and lets it back up over seconds. dip is how far that takes the bed down, as the animatic
// plays it: down over MUSIC_RAMP, back up by MUSIC_RELEASE, the carve's own time, so a pause shorter
// than MUSIC_HOLD stays down; a film that cannot load the carve dips so too. Measured on two labs'
// real voice and music, the carve at 0.4 takes the bed 9 dB down at Quiet and Normal and 10 dB at
// Loud, and Normal then sits about 16 dB under the voice while the narrator speaks, where it is still
// heard. At 0.7 it sat 22 dB under, and under a narrator who never pauses for long it went unheard
// for the whole film. Quiet sits 3 dB under Normal, and Loud 5 dB over it. The bed fades in over
// MUSIC_FADE.in and out over MUSIC_FADE.out, a quarter of a short film at most.
export const MUSIC_LEVELS = { quiet: { gain: -11, dip: 9 }, normal: { gain: -8, dip: 9 }, loud: { gain: -3, dip: 10 } }
export const MUSIC_LUFS = -14
export const MUSIC_CARVE = 0.4
export const MUSIC_RAMP = 0.25
export const MUSIC_RELEASE = 2.4
export const MUSIC_HOLD = 0.5
export const MUSIC_FADE = { in: 0.3, out: 1.3 }

// The join into a shot, kept on the later shot as transitionIn: { type, seconds }, with color for a
// dip and direction for a push. A transition plays over the first seconds of the shot it leads into,
// while the shot before keeps playing under it, so the shots keep their times. out and in are how the
// shot before and the shot after move over the transition, from its start to its end: opacity 0 to
// 1, x and y in percent of the frame, scale, each over span, a part of the transition (all of it when
// left out). top is the shot drawn over the other. A dip shows its colour under both. The studio plays
// them from this table, and the export writes them as GSAP tweens with ease. A match is a cut on the
// same picture: a filmed clip ends on the next motion shot's first frame, or a filmed shot starts from
// the motion shot before's last frame.
export const TRANSITIONS = {
  cut: { name: 'Cut', seconds: 0 },
  fade: { name: 'Fade', seconds: 0.4, top: 'in', in: { opacity: [0, 1] } },
  dip: { name: 'Dip', seconds: 0.6, colour: true, top: 'in', out: { opacity: [1, 0], span: [0, 0.5] }, in: { opacity: [0, 1], span: [0.5, 1] } },
  push: { name: 'Push', seconds: 0.5, top: 'in', out: { x: [0, -100] }, in: { x: [100, 0] } },
  zoom: { name: 'Zoom', seconds: 0.5, colour: true, top: 'out', out: { scale: [1, 2.4], opacity: [1, 0] }, in: { scale: [0.8, 1], opacity: [0, 1] } },
  match: { name: 'Match', seconds: 0 },
}
export const TRANSITION_EASE = 'power2.inOut'

// The frame a filmed shot's clip must end on: when the next shot is motion graphics that matches into
// it, that composition's first frame, which the build draws in motion/frames/. clip.mjs sends it as the
// model's end image and export.mjs copies it as <shot>.end.png, both by this rule. board is a built
// board, { boards, shots }. Returns { next, file, drawn }, file null while the composition is not drawn;
// null for every other shot, whose clip ends wherever the model takes it, or on its own end prompt's frame.
export function matchEnd(board, label, videoDir) {
  const shot = board.shots[label]
  const labels = board.boards.find(item => item.labels.includes(label))?.labels ?? []
  const next = board.shots[labels[labels.indexOf(label) + 1]]
  if (!shot || !next || shot.kind === 'motion' || next.kind !== 'motion' || next.transitionIn?.type !== 'match') return null
  const file = next.composition?.frames?.first ?? null
  return { next, file, drawn: Boolean(file) && existsSync(join(videoDir, file)) }
}

// The frame a filmed shot's clip must start from when it matches out of the motion graphics before it:
// that composition's last frame. clip.mjs sends it as the model's start image and export.mjs copies it
// as <shot>.start.png, both by this rule, as matchEnd above. Returns { before, file, drawn }, file null
// while the composition is not drawn; null for every other shot.
export function matchStart(board, label, videoDir) {
  const shot = board.shots[label]
  const labels = board.boards.find(item => item.labels.includes(label))?.labels ?? []
  const before = board.shots[labels[labels.indexOf(label) - 1]]
  if (!shot || !before || shot.kind === 'motion' || before.kind !== 'motion' || shot.transitionIn?.type !== 'match') return null
  const file = before.composition?.frames?.last ?? null
  return { before, file, drawn: Boolean(file) && existsSync(join(videoDir, file)) }
}

// A push moves the picture this way: left, the default, brings the next shot in from the right.
export const PUSH_DIRECTIONS = ['left', 'right', 'up', 'down']
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
export const CUT = { type: 'cut', seconds: 0, color: null, direction: null }

// The transition into a shot as written, checked: { type, seconds, color, direction }, a cut when it
// has none. say takes each problem.
export function parseTransition(raw, say) {
  if (raw === undefined) return CUT
  const types = Object.keys(TRANSITIONS).join(', ')
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    say(`transitionIn is an object, such as { "type": "fade", "seconds": 0.4 }; type is one of ${types}`)
    return CUT
  }
  for (const key of Object.keys(raw)) {
    if (!['type', 'seconds', 'color', 'direction'].includes(key)) say(`transitionIn has "${key}", which it does not take: type, seconds, color (a dip) and direction (a push)`)
  }
  const kind = TRANSITIONS[raw.type]
  if (!kind) {
    say(`transitionIn's type "${raw.type}" is not one of ${types}`)
    return CUT
  }
  let seconds = raw.seconds === undefined ? kind.seconds : Number(raw.seconds)
  if (!kind.seconds && raw.seconds !== undefined && seconds !== 0) {
    say(`a ${raw.type} takes no time: leave out seconds`)
    seconds = 0
  }
  if (kind.seconds && !(seconds >= 0.1 && seconds <= 2)) {
    say(`transitionIn's seconds is ${raw.seconds}: a ${raw.type} runs 0.1 to 2 seconds`)
    seconds = kind.seconds
  }
  if (raw.color !== undefined && (raw.type !== 'dip' || !HEX.test(String(raw.color)))) say(raw.type === 'dip' ? `color "${raw.color}" is not a colour like "#eef9f7"` : 'color is for a dip only')
  if (raw.direction !== undefined && (raw.type !== 'push' || !PUSH_DIRECTIONS.includes(raw.direction))) say(raw.type === 'push' ? `direction is one of ${PUSH_DIRECTIONS.join(', ')}` : 'direction is for a push only')
  return {
    type: raw.type,
    seconds: Math.round(seconds * 100) / 100,
    color: raw.type === 'dip' && HEX.test(String(raw.color)) ? String(raw.color).toLowerCase() : null,
    direction: raw.type === 'push' ? (PUSH_DIRECTIONS.includes(raw.direction) ? raw.direction : 'left') : null,
  }
}

// "Fade 0.4 s", "Match", "Cut": a transition as the strip and the notes name it.
export function transitionName(transition) {
  const kind = TRANSITIONS[transition.type]
  return kind.seconds ? `${kind.name} ${transition.seconds} s` : kind.name
}

// Camera moves, by kind, with the words that name them. One move per shot. The studio draws the kind
// as an arrow on the frame and plays it in the animatic.
export const MOVES = {
  'static': ['static', 'locked-off', 'locked off', 'fixed camera', 'holds still', 'stays still', 'holds steady'],
  'push-in': ['push-in', 'push in', 'pushes in', 'dolly in', 'dolly-in', 'dollies in', 'zoom in', 'zooms in', 'crash zoom', 'creep in', 'creeps in'],
  'pull-out': ['pull-out', 'pull out', 'pulls out', 'pull back', 'pulls back', 'dolly out', 'dolly-out', 'dollies out', 'zoom out', 'zooms out'],
  'pan-left': ['pan left', 'pans left', 'pan-left'],
  'pan-right': ['pan right', 'pans right', 'pan-right'],
  'tilt-up': ['tilt up', 'tilts up', 'tilt-up'],
  'tilt-down': ['tilt down', 'tilts down', 'tilt-down'],
  'track-left': ['track left', 'tracks left', 'truck left', 'trucks left', 'slide left', 'slides left'],
  'track-right': ['track right', 'tracks right', 'truck right', 'trucks right', 'slide right', 'slides right'],
  'orbit-left': ['orbit left', 'orbits left', 'arc left', 'arcs left'],
  'orbit-right': ['orbit right', 'orbits right', 'arc right', 'arcs right'],
  'crane-up': ['crane up', 'cranes up', 'rise', 'rises', 'pedestal up', 'boom up', 'ascend', 'ascends'],
  'crane-down': ['crane down', 'cranes down', 'descend', 'descends', 'pedestal down', 'boom down'],
  'follow': ['follow', 'follows', 'tracking shot', 'tracks with', 'tracks alongside'],
  'handheld': ['handheld', 'hand-held'],
  'whip-pan': ['whip pan', 'whip-pan', 'whips'],
}
const SPEEDS = ['slow', 'slowly', 'gentle', 'gently', 'steady', 'steadily', 'smooth', 'smoothly', 'fast', 'quick', 'quickly', 'rapid', 'rapidly']

const flat = text => String(text ?? '').replace(/\s+/g, ' ').trim()
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const mentions = (text, phrase) => new RegExp(`(^|[^a-z])${escape(phrase)}($|[^a-z])`, 'i').test(text)

// The camera's part of a motion prompt: its first sentence up to "as" or "while", where the
// subject's action starts. Moves are counted there only, so "steam rises" is not a crane.
export function cameraClause(motion) {
  const sentence = flat(motion).split(/(?<=[.!?])\s/)[0]
  return sentence.split(/\s(?:as|while|and then)\s/i)[0]
}

// The kinds of camera move a text names, in the order of MOVES.
export function movesIn(text) {
  const lower = flat(text).toLowerCase()
  return Object.keys(MOVES).filter(kind => MOVES[kind].some(word => mentions(lower, word)))
}

// The move field, such as "push-in, slow": its kind, its speed word, and the text as written.
export function parseMove(text) {
  const kinds = movesIn(text)
  const speed = SPEEDS.find(word => mentions(flat(text).toLowerCase(), word)) ?? null
  return { text: flat(text), kind: kinds.length === 1 ? kinds[0] : null, kinds, speed }
}

export function countWords(text) {
  return flat(text).split(' ').filter(word => /[\p{L}\p{N}]/u.test(word)).length
}

// "00:12.5" from 12.5 seconds; whole seconds drop the tenths.
export function timecode(seconds) {
  const tenths = Math.round(seconds * 10)
  const minutes = Math.floor(tenths / 600)
  const rest = (tenths - minutes * 600) / 10
  const whole = Math.floor(rest)
  const fraction = tenths % 10 ? `.${tenths % 10}` : ''
  return `${String(minutes).padStart(2, '0')}:${String(whole).padStart(2, '0')}${fraction}`
}

export const seconds = value => `${Math.round(value * 10) / 10} s`

// What brief.md says that a board needs: the frame size from the Output line, the target Length in
// seconds, how it is Told, the Motion kit and HyperFrames version, whether
// subtitles show (unless "Subtitles: off"), the Display font, the Look paragraph, each Subject's
// fixed description, and
// for the VO the Voice paragraph (how the voice speaks), the Voice name and each "Say <word>: <spoken>"
// line, a word the voice reads as written after the colon. What brief.md does not state comes from the
// repo's brand file (brand-file.mjs).
export function readBrief(videoDir) {
  const text = briefText(videoDir)
  const field = name => firstLineOf(text, name)
  const lengthText = field('length')
  const length = lengthText ? Number(/(\d+(?:\.\d+)?)/.exec(lengthText)?.[1]) || null : null
  const subjects = []
  for (const [, label, description] of text.matchAll(/^[\s>*_-]*subject\s+([\w][\w-]*)[*_]*\s*:[*_]*\s*(.+)$/gim)) subjects.push({ label, description: flat(description) })
  const words = sayFor(videoDir, linesHeard(videoDir))
  const told = readTold(videoDir, text)
  return {
    exists: Boolean(text),
    output: readOutputSizes(videoDir)[0] ?? null,
    length,
    voice: { direction: paragraph(text, 'voice'), name: field('voice name')?.split(/\s/)[0] ?? null, language: spokenLanguage(field('language') ?? field('voice-?over')) },
    say: words.say,
    brandSay: words,
    type: field('type'),
    // How the video is told, voice-over, ugc or drama, or null for one that does not say (told.mjs).
    told: told.as,
    toldBy: told.by,
    toldProblem: told.problem,
    price: field('price'),
    brand: brandColours(field('brand colou?rs?')),
    // Motion graphics are built with the repo's own kit, such as .claude/skills/app-demo-3d, at the
    // HyperFrames version it renders with.
    motionKit: field('motion kit')?.replace(/`/g, '').replace(/\/+$/, '') ?? null,
    // Folders a composition may load from besides its own and the kit's, from the project root.
    motionAssets: (field('motion assets')?.replace(/`/g, '') ?? '').split(',').map(item => item.trim().replace(/\/+$/, '')).filter(Boolean),
    hyperframes: field('hyperframes')?.replace(/`/g, '').split(/\s/)[0] ?? null,
    // Subtitles that follow the voice, burnt into the film, unless "Subtitles: off".
    subtitles: !/^off\b/i.test(field('subtitles') ?? ''),
    // The music bed the film is mixed with when no take is picked, from the video folder.
    music: field('music')?.replace(/`/g, '').trim() || null,
    // The heaviest type on screen, the subtitles' and the supers': "Display font: Sora,
    // motion/assets/fonts/Sora.woff2", its family, if named, and its file, as { family, src }.
    displayFont: displayFont(field('display font')),
    look: paragraph(text, 'look'),
    peopleLook: field('people look'),
    placesLook: field('places look'),
    subjects,
  }
}

// The lines of the takes the video's boards play, as the voice read them, every speaker's take with them.
function linesHeard(videoDir) {
  const takes = readTakes(videoDir)
  const use = readUse(videoDir)
  const played = [...new Set(takes.map(take => take.variant))].map(variant => takesFor(takes, use, variant).chosen)
  const speakers = readSpeakerTakes(videoDir)
  const spoken = [...Map.groupBy(speakers, take => `${take.variant}/${take.speaker.id}`)].map(([key, own]) => own.find(take => take.file === use[key]) ?? own[0])
  return [...played, ...spoken].flatMap(take => take.lines.map(line => line.said ?? ''))
}

// The language of the narrator, from "Voiceover: yes, Taglish, warm" or a "Language:" line of its own, as the
// browser's voice takes it: 'fil-PH' for Filipino and Taglish, 'en' for English; null when it names none.
const FILIPINO = /\b(?:taglish|tagalog|filipino)\b/i
function spokenLanguage(line) {
  if (!line) return null
  if (FILIPINO.test(line)) return 'fil-PH'
  const names = new Intl.DisplayNames(['en'], { type: 'language' })
  const words = new Set(line.toLowerCase().match(/\p{L}+/gu) ?? [])
  const tag = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-[A-Z]{2})?$/.exec(line.trim())?.[0]
  return tag ?? LANGUAGES.find(code => words.has(names.of(code).toLowerCase())) ?? null
}
const LANGUAGES = ['en', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'pl', 'sv', 'da', 'nb', 'fi', 'el', 'tr', 'ru', 'uk', 'ar', 'he', 'hi', 'id', 'ms', 'th', 'vi', 'zh', 'ja', 'ko']

// "Display font: Sora, motion/assets/fonts/Sora.woff2": the family and its file, { family, src }, else null.
function displayFont(line) {
  const found = /^(?:([^,]+?)\s*,\s*)?(\S+\.(?:woff2?|ttf|otf))\s*$/i.exec(String(line ?? '').replace(/`/g, '').trim())
  return found ? { family: found[1]?.trim() ?? null, src: found[2] } : null
}

// "Brand colours: emerald #10b981, mint #d1fae5": each colour with its name, { name, hex }. The checks
// look for them where the brand must not show yet, such as the hook.
function brandColours(line) {
  if (!line) return []
  return line.split(/[,;]/).map((part) => {
    const hex = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(part)?.[0]
    if (!hex) return null
    const full = hex.length === 4 ? `#${[...hex.slice(1)].map(digit => digit + digit).join('')}` : hex
    const name = part.replace(hex, '').replace(/[()`*_]/g, '').trim().toLowerCase()
    return { name: name || null, hex: full.toLowerCase() }
  }).filter(Boolean)
}

// A paragraph that opens with "Key:", without its markdown.
export const paragraph = (text, key) => flat((valueOf(text, key) ?? '').replace(/\*\*|__|`/g, '')) || null

// Every board in a round folder, in file order: { variant, file, shots, problems }.
export function readBoards(roundDir) {
  return readdirSync(roundDir)
    .filter(file => file.endsWith(BOARD_SUFFIX) && !file.startsWith('.'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map(file => readBoard(join(roundDir, file)))
}

export function readBoard(file) {
  const variant = basename(file, BOARD_SUFFIX)
  let data
  try {
    data = JSON.parse(readFileSync(file, 'utf8'))
  }
  catch (error) {
    return { variant, file, shots: [], music: null, like: null, scriptApproved: false, problems: [`not valid JSON: ${error.message}`] }
  }
  return parseBoard(variant, file, data)
}

// A board from what its file holds.
export function parseBoard(variant, file, data) {
  const problems = []
  const list = Array.isArray(data) ? data : data?.shots
  if (!Array.isArray(list) || !list.length) return { variant, file, shots: [], music: null, like: null, scriptApproved: false, problems: ['no shots: write { "shots": [ ... ] }'] }
  const seen = new Set()
  const shots = list.map((raw, index) => {
    const where = `shot ${index + 1}${raw?.id ? ` (${raw.id})` : ''}`
    const say = line => problems.push(`${where}: ${line}`)
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      say('is not an object')
      return null
    }
    for (const key of Object.keys(raw)) {
      if (key === 'transition') say('has "transition", which moved to the next shot as "transitionIn": { "type": "fade", "seconds": 0.4 }. Write the cut into the shot it leads into')
      else if (key === 'model') say('has "model": the clip model is picked for the whole video in the studio, in the Make step\'s Clip column. Take it out')
      else if (!TEXT_FIELDS.includes(key) && !PICTURE_FIELDS.includes(key) && !OTHER_FIELDS.includes(key)) say(`has the field "${key}", which a shot does not have. Fields: ${[...OTHER_FIELDS, ...TEXT_FIELDS, ...PICTURE_FIELDS].join(', ')}`)
    }
    if (raw.kind !== undefined && !KINDS.includes(raw.kind)) say(`kind "${raw.kind}" is not one of ${KINDS.join(', ')}`)
    const kind = KINDS.includes(raw.kind) ? raw.kind : 'footage'
    const transitionIn = parseTransition(raw.transitionIn, line => say(line))
    if (index === 0 && transitionIn.type !== 'cut') say('the first shot has no shot before it to join: take out transitionIn')
    if (raw.poster !== undefined && (kind === 'footage' || !(Number(raw.poster) >= 0) || Number(raw.poster) > Number(raw.duration))) say(kind === 'footage' ? 'poster is the moment of a motion shot\'s still; a filmed shot has none' : 'poster is the seconds into the shot of the moment its still shows, from 0 to its duration')
    if (!ID.test(String(raw.id ?? ''))) say('needs an id in lower case with dashes, such as "tap-in"')
    else if (seen.has(raw.id)) say(`the id "${raw.id}" is used twice`)
    seen.add(raw.id)
    if (!(Number(raw.duration) > 0)) say('needs a duration in seconds, such as 4 or 2.5')
    for (const key of TEXT_FIELDS) {
      if (raw[key] !== undefined && typeof raw[key] !== 'string') say(`${key} must be text`)
    }
    for (const key of PICTURE_FIELDS) {
      const value = raw[key]
      if (value === undefined || typeof value === 'string') continue
      if (!value || typeof value !== 'object' || Array.isArray(value)) say(`${key} is the picture prompt's parts, { "scene": ..., "set": ..., "people": ... }`)
      else {
        for (const part of Object.keys(value).filter(part => !PART_KEYS.includes(part))) say(`${key} has the part "${part}". Parts: ${PART_KEYS.join(', ')}`)
        for (const part of PART_KEYS.filter(part => value[part] !== undefined && typeof value[part] !== 'string')) say(`${key}.${part} must be text`)
      }
    }
    if (raw.cast !== undefined && !(Array.isArray(raw.cast) && raw.cast.every(id => typeof id === 'string'))) say('cast lists who is in the shot by their id in cast.json, such as ["mara", "ben"]')
    if (raw.follows !== undefined && typeof raw.follows !== 'string') say('follows is the id of the shot this one continues from, such as "hook"')
    if (raw.referenceImages !== undefined && !(Array.isArray(raw.referenceImages) && raw.referenceImages.every(file => MEDIA_PATH.test(file)))) say('referenceImages lists images from studio notes that go to the picture model after the sketch, such as ["notes-media/3f9a0c1d2e4b5a6c7d8e9f01.png"]')
    if (raw.still !== undefined && !['frame', 'generate'].includes(raw.still)) say('still is "frame" (the clean frame is the start image) or "generate" (an image model draws it)')
    if (raw.subtitles !== undefined && raw.subtitles !== false) say('subtitles is false, to show none on this shot; leave it out to show them')
    if (raw.clipSound !== undefined && typeof raw.clipSound !== 'boolean') say('clipSound is true (the clip is made with its sound, such as someone speaking on camera) or false')
    if (raw.onCamera !== undefined && typeof raw.onCamera !== 'boolean' && !flat(raw.onCamera)) say('onCamera is true (whoever has the line says it in the picture), who of its speakers does, such as "mara", or false')
    if (raw.realUI !== undefined && typeof raw.realUI !== 'string') say('realUI is the path of the real screenshot from the video folder, such as "screens/payroll.png"')
    if (raw.part !== undefined && !Object.hasOwn(PARTS, raw.part)) say(`part is one of ${Object.keys(PARTS).join(', ')}`)
    if (raw.headlines !== undefined && !(Array.isArray(raw.headlines) && raw.headlines.every(line => typeof line === 'string' && line.trim()))) say('headlines is a list of the headline options offered, such as ["One tap", "In with one tap", "Tap. You\'re in."]')
    if (raw.allow !== undefined && !(raw.allow && typeof raw.allow === 'object' && !Array.isArray(raw.allow) && Object.values(raw.allow).every(reason => typeof reason === 'string' && reason.trim()))) say('allow names a check by its id with why it stays, such as { "caption-repeats": "the end card says the address twice on purpose" }')
    if (raw.composition !== undefined && kind === 'footage') say('composition is the motion graphics a motion shot plays; a filmed shot has none')
    const composition = kind === 'footage' ? null : parseComposition(raw.composition, say)
    const lines = parseLines(raw, say)
    return {
      id: String(raw.id ?? `shot-${index + 1}`),
      kind,
      ...Object.fromEntries(TEXT_FIELDS.map(key => [key, flat(raw[key])])),
      // Only on a shot that names a speaker or a pause, so any other is what it always was. vo is then the
      // whole talk, for all that reads a shot's words.
      ...(lines ? { lines, vo: lines.map(line => line.vo).join(' ') } : {}),
      ...Object.fromEntries(PICTURE_FIELDS.map(key => [key, pictureField(raw[key])])),
      duration: Number(raw.duration) || 0,
      part: Object.hasOwn(PARTS, raw.part ?? '') ? raw.part : null,
      headlines: Array.isArray(raw.headlines) ? raw.headlines.filter(line => typeof line === 'string').map(flat).filter(Boolean) : [],
      allow: raw.allow && typeof raw.allow === 'object' && !Array.isArray(raw.allow) ? Object.fromEntries(Object.entries(raw.allow).filter(([, reason]) => typeof reason === 'string').map(([id, reason]) => [id, flat(reason)])) : {},
      transitionIn: index === 0 ? CUT : transitionIn,
      // A motion shot's still shows its composition at poster, else halfway through.
      poster: kind === 'footage' ? null : Number(raw.poster) >= 0 && Number(raw.poster) <= Number(raw.duration) ? Number(raw.poster) : (Number(raw.duration) || 0) / 2,
      realUI: typeof raw.realUI === 'string' ? raw.realUI : null,
      // A real screen is its own start image, never redrawn by a picture model, which bends it.
      still: kind === 'motion' ? null : raw.realUI ? 'frame' : raw.still ?? 'generate',
      cast: Array.isArray(raw.cast) ? raw.cast.filter(id => typeof id === 'string') : [],
      follows: typeof raw.follows === 'string' ? raw.follows : null,
      referenceImages: Array.isArray(raw.referenceImages) ? raw.referenceImages.filter(file => MEDIA_PATH.test(file)) : [],
      clipSound: raw.clipSound === true,
      // Only on a shot that says so, so any other is what it always was.
      ...(typeof raw.onCamera === 'boolean' || flat(raw.onCamera) ? { onCamera: typeof raw.onCamera === 'boolean' ? raw.onCamera : flat(raw.onCamera) } : {}),
      approved: raw.approved === true,
      continues: raw.continues === true,
      subtitles: raw.subtitles !== false,
      composition,
    }
  }).filter(Boolean)
  // "script": "approved", written once the user approves the script: the round is at Sound & voice until a
  // frame is drawn, and its shots take their lengths from the voice-over once that is made.
  const script = Array.isArray(data) ? undefined : data.script
  if (script !== undefined && script !== 'approved') problems.push('script is "approved", once the user approved the script; leave it out before that')
  return { variant, file, shots, music: readMusicLine(Array.isArray(data) ? undefined : data.music, problems), like: readLike(Array.isArray(data) ? undefined : data.like, problems), scriptApproved: script === 'approved', problems }
}

// Who says what in a shot, in order: [{ speaker, vo, say, pause }], speaker as written or null for the
// narrator, pause null for the usual space. null for a shot that names no speaker and no pause.
function parseLines(raw, say) {
  const own = ['speaker', 'pause'].some(key => raw[key] !== undefined)
  if (raw.lines === undefined && !own) return null
  if (raw.lines !== undefined && LINE_FIELDS.some(key => raw[key] !== undefined)) say('has "lines", so its words go in them: move vo, say, speaker and pause into a line')
  if (raw.lines !== undefined && !(Array.isArray(raw.lines) && raw.lines.length && raw.lines.every(line => line && typeof line === 'object' && !Array.isArray(line)))) {
    say('lines is who says what, in order: [{ "speaker": "mara", "vo": "You are late." }, { "speaker": "ben", "vo": "Again.", "pause": 0.8 }]')
    return null
  }
  const lines = (raw.lines ?? [raw]).flatMap((line, index) => {
    const at = raw.lines ? `line ${index + 1}` : 'its line'
    if (raw.lines) for (const key of Object.keys(line).filter(key => !LINE_FIELDS.includes(key))) say(`${at} has "${key}", which a line does not have. Fields: ${LINE_FIELDS.join(', ')}`)
    for (const key of ['speaker', 'vo', 'say'].filter(key => line[key] !== undefined && typeof line[key] !== 'string')) say(`${at}: ${key} must be text`)
    if (line.pause !== undefined && !(typeof line.pause === 'number' && line.pause >= 0 && line.pause <= PAUSE_MOST)) say(`${at}: pause is the seconds of quiet before it, from 0 to ${PAUSE_MOST}`)
    if (!flat(line.vo)) {
      say(`${at} has no vo, the words said`)
      return []
    }
    return [{ speaker: flat(line.speaker) || null, vo: flat(line.vo), say: flat(line.say), pause: typeof line.pause === 'number' ? Math.min(PAUSE_MOST, Math.max(0, line.pause)) : null }]
  })
  return lines.length ? lines : null
}

// An idea made in the shape of a video the user likes (reels.mjs), "like": { "reel": "reel-1", "kept":
// ["Opens on a question"] }: the video, and what the idea kept of it. null for any other board.
function readLike(raw, problems) {
  if (raw === undefined || raw === null) return null
  if (!/^reel-\d+$/.test(String(raw.reel)) || !Array.isArray(raw.kept) || !raw.kept.length || !raw.kept.every(line => typeof line === 'string' && line.trim())) {
    problems.push('like is the video the idea is shaped on: { "reel": "reel-1", "kept": ["Opens on a question"] }, with what it kept in short lines')
    return null
  }
  return { reel: raw.reel, kept: raw.kept.map(flat) }
}

// The board's music line, "music": { "mood", "tempo", "instruments", "lifts", "avoid" }, each words:
// what the music bed is made from. null when the board has none yet.
function readMusicLine(raw, problems) {
  if (raw === undefined || raw === null) return null
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    problems.push(`music is the music line: { ${Object.keys(MUSIC_PARTS).map(key => `"${key}"`).join(', ')} }, each in words`)
    return null
  }
  for (const key of Object.keys(raw)) {
    if (!Object.hasOwn(MUSIC_PARTS, key)) problems.push(`music has "${key}", which the music line does not have. Its parts: ${Object.keys(MUSIC_PARTS).join(', ')}`)
    else if (typeof raw[key] !== 'string') problems.push(`music's ${key} must be words`)
  }
  const line = Object.fromEntries(Object.keys(MUSIC_PARTS).map(key => [key, typeof raw[key] === 'string' ? flat(raw[key]) : '']))
  if (!line.mood && !line.instruments) problems.push('music needs at least its mood or its instruments')
  return line
}

// A start or end as the board keeps it: a sentence, the parts with words, or '' for none.
function pictureField(value) {
  if (typeof value === 'string') return flat(value)
  const parts = value && typeof value === 'object' && !Array.isArray(value) ? sourceParts(value) : null
  return parts && Object.values(parts).some(Boolean) ? Object.fromEntries(Object.entries(parts).filter(([, text]) => text)) : ''
}

// A start or end as one text, for the checks that read a prompt's words.
export function pictureText(value, { avoid = true } = {}) {
  if (!value) return ''
  if (typeof value === 'string') return value
  return Object.entries(value).filter(([key]) => avoid || key !== 'avoid').map(([, text]) => text).join(' ')
}

// Each shot's place on the timeline and how its voiceover fits: in and out in seconds, words, the
// seconds the words take at PACE, and over, the seconds they run past the shot (0 when they fit).
// measured holds, by shot id, the length in seconds of a VO clip made from the line as it is now: it
// replaces the estimate at PACE.
// lengths holds, by shot id, the length a shot plays at in place of the one written in the board, from
// voiceTimes; written keeps the board's own.
export function timeShots(shots, measured = {}, lengths = {}) {
  let at = 0
  return shots.map((raw) => {
    const shot = { ...raw, written: raw.duration, duration: lengths[raw.id] ?? raw.duration }
    const words = countWords(shot.vo)
    const heard = shot.vo && Number.isFinite(measured[shot.id]) ? measured[shot.id] : null
    const voSeconds = heard ?? Math.round(words / PACE * 10) / 10
    const timed = { ...shot, in: at, out: at + shot.duration, words, voSeconds, measured: heard !== null, over: Math.max(0, Math.round((voSeconds - shot.duration) * 10) / 10) }
    at += shot.duration
    return timed
  })
}

// The length each shot plays at once the voice-over is made, for a board whose script is approved: a shot
// with a line lasts as long as its line in the take, from where the line starts to where the next one
// starts, so its pause goes with it; the last line's shot keeps its written length when that is longer;
// a shot with no line, or whose words changed since the take, keeps its written length. shots are the
// board's, take media.mjs's and spokenOf a shot's line as the voice reads it. { lengths, byLine }: by
// shot id, and whether each line plays at its own shot in place of the take playing whole, as it must
// when a shot with no line sits between two lines.
export function voiceTimes(shots, take, spokenOf) {
  const speaking = shots.map((shot, index) => ({ index, id: shot.id, written: shot.duration, line: shot.vo ? take?.lines.find(item => item.shot === shot.id && item.said === spokenOf(shot)) : null })).filter(item => shots[item.index].vo)
  const lengths = {}
  const starts = speaking.map(({ line }) => (typeof line?.at === 'number' ? line.at : null))
  // Rounded where each line starts, not line by line, so the roundings never add up to a drift.
  const tenth = value => Math.round(value * 10) / 10
  speaking.forEach(({ index, id, written, line }, at) => {
    if (!line || !Number.isFinite(line.seconds)) return
    const next = speaking[at + 1]
    const last = !next
    const flows = next?.index === index + 1 && starts[at] !== null && starts[at + 1] > starts[at]
    const length = flows ? tenth(starts[at + 1]) - tenth(starts[at]) : last ? Math.max(written, line.seconds) : line.seconds
    lengths[id] = Math.max(0.5, tenth(length))
  })
  const byLine = speaking.some(({ index }, at) => at > 0 && index !== speaking[at - 1].index + 1)
  return { lengths, byLine }
}

// "16 words · 6.4 s · shot is 5 s · 1.4 s over": the line the studio and verify.mjs show under a VO.
export function voMeter(shot) {
  if (!shot.words) return ''
  const fit = shot.over > 0 ? ` · ${seconds(shot.over)} over` : ' · fits'
  return `${shot.words} ${shot.words === 1 ? 'word' : 'words'} · ${shot.measured ? 'read in ' : ''}${seconds(shot.voSeconds)} · shot is ${seconds(shot.duration)}${fit}`
}

// The VO as the voice reads it: the shot's say, else its vo with each word the brief's Say lines name
// replaced by how it is said.
export function spokenLine(shot, brief) {
  if (shot.lines) return shot.lines.map(line => spokenLine(line, brief)).join(' ')
  if (shot.say) return shot.say
  if (!shot.vo) return ''
  return brief.say.reduce((line, { word, spoken }) => line.replace(new RegExp(`(?<![\\w-])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'g'), spoken), shot.vo)
}

// The subjects a text names, by their labels from the brief, so each prompt carries their fixed features.
export function subjectsIn(text, subjects) {
  return subjects.filter(subject => mentions(text, subject.label))
}

const LOCKED_SCREEN = 'The screen stays locked, with minimal subject motion.'

// The prompt for the video model, sent with the approved start frame: the shot's motion, the locked
// screen for a real UI shot, and its sound cues for a shot that makes its clip with sound (clipSound).
// Other clips are silent: their cues are for the edit. It is the same on every model, so a take stays
// of the prompt as it is when another model is picked.
export function motionPrompt(shot) {
  if (!shot.motion || !hasFootage(shot)) return null
  const parts = [shot.motion.replace(/\.?$/, '.')]
  if (shot.realUI && !/screen stays locked/i.test(shot.motion)) parts.push(LOCKED_SCREEN)
  if (shot.clipSound === true && shot.audio) parts.push(shot.audio.replace(/\.?$/, '.'))
  return parts.join(' ')
}

const NEGATIVE = /\b(no|not|don't|do not|never|avoid|without|nothing)\b/i
const DURATION = /\b\d+(?:\.\d+)?\s*(?:s|sec|secs|seconds?)\b|\b\d+-second\b/i

// What breaks the rules in one timed shot, as { problems, warnings }. stage is "concepts" or "round";
// drawn says the shot has a frame of its own; regions are its frame's regions, by id.
// model is the video model picked for the video's clips. startsOnGraphics says the shot matches out of
// motion graphics, so its clip starts from their last frame, not a still. joinSeconds is the length of
// the join into the next shot. A model that says the line (talking.mjs) is spoken of in warnings alone, as it was
// not the agent who picked it.
export function checkShot(shot, { stage, drawn, regions = [], brief, model = null, startsOnGraphics = false, joinSeconds = 0 }) {
  const models = [model].filter(Boolean)
  const problems = []
  const warnings = []
  const regionIds = new Set(regions.map(region => region.id))
  if (stage === 'concepts') return { problems, warnings }
  if (!shot.action) problems.push('no action: say in one line what happens in the shot')
  if (shot.over > 0) warnings.push(`timing: the VO runs past the shot: ${voMeter(shot)}. Cut words, or make the shot longer`)
  if (shot.move) {
    const move = parseMove(shot.move)
    if (move.kinds.length > 1) problems.push(`move "${shot.move}" names ${move.kinds.length} camera moves (${move.kinds.join(', ')}); a shot has one`)
    else if (!move.kind) problems.push(`move "${shot.move}" names no camera move; use one of: ${Object.keys(MOVES).join(', ')}`)
  }
  if (shot.super && countWords(shot.super) > 8) warnings.push(`copy: the super has ${countWords(shot.super)} words; keep it to 8 or fewer`)
  if (shot.super && countWords(shot.super) / shot.duration > 3) warnings.push(`copy: the super has ${countWords(shot.super)} words for a ${seconds(shot.duration)} shot; give it 1 s for every 3 words`)
  const headlines = shot.headlines ?? []
  if (headlines.length && headlines.length !== 3) warnings.push(`copy: headlines has ${headlines.length} ${headlines.length === 1 ? 'option' : 'options'}; offer 3`)
  if (headlines.length && shot.super && !headlines.includes(shot.super)) warnings.push('copy: the super is none of the headlines offered; put it in headlines, or pick one of them')
  if (shot.accent && !shot.super) warnings.push('copy: accent is set, but the shot has no super for it to mark')
  else if (shot.accent && !shot.super.toLowerCase().includes(shot.accent.toLowerCase())) warnings.push(`copy: accent "${shot.accent}" is not in the super "${shot.super}"; it names words of the super`)
  if (shot.kind === 'motion') {
    // Motion graphics are built, not generated: a video model's fields do nothing on them.
    const unused = ['start', 'end', 'motion', 'negative', 'audio', 'realUI', 'model', 'clipSound', 'continues', 'onCamera'].filter(key => shot[key])
    if (unused.length) warnings.push(`prompt: ${unused.join(', ')} ${unused.length === 1 ? 'is' : 'are'} for a filmed shot, made by a video model. A motion shot is its composition, motion/${shot.id}.html: take ${unused.length === 1 ? 'it' : 'them'} out`)
    return { problems, warnings }
  }
  if (!drawn) return { problems, warnings }

  // A drawn shot is ready to generate: it carries every prompt, and they keep to the rules.
  if (!shot.move) problems.push('no move: name the one camera move, such as "push-in, slow" or "static"')
  if (shot.still === 'generate' && !shot.start && !startsOnGraphics) problems.push('no start prompt: write what the start frame shows, for the image model')
  if (!shot.motion) problems.push('no motion prompt: write "The camera [one move, speed] as [subject] [one action]."')
  if (shot.realUI && !regionIds.has('screen')) problems.push(`realUI is set, but the frame has no #screen region for ${shot.realUI} to fill`)
  if (shot.super && !regionIds.has('super')) problems.push('the shot has a super, but its frame has no #super region: draw the clear band where the text goes')
  if (shot.caption && !regionIds.has('caption')) warnings.push('layout: the shot has a caption, but its frame has no #caption region: draw where the caption sits, so the checks can see it')
  if (shot.still === 'frame' && !shot.realUI) warnings.push('prompt: still is "frame", so the grey frame itself would be the start image. That suits only a real screenshot; use "generate"')
  if (shot.realUI && shot.start) warnings.push('prompt: the shot starts from a real app screen, which a picture model would redraw and bend, so it is never sent to one and its start prompt is not used. Drop start, and make the shot motion graphics: the real screen moves in the edit')
  if (isHook(shot) && shot.duration > HOOK_MOST) warnings.push(`timing: the hook runs ${seconds(shot.duration)}, over ${HOOK_MOST} s. Split it into shorter shots`)
  for (const each of models) {
    const clip = clipSeconds(each, shot.duration, joinSeconds)
    if (clip === null) problems.push(`the shot is ${seconds(shot.duration)}${joinSeconds ? ` and ${seconds(joinSeconds)} of the join after it` : ''}, too long for ${each.name}'s longest clip of ${Math.max(...each.durations)} s; split it, or pick another model`)
    if (shot.end && !each.end && each.speaks) warnings.push(`prompt: ${each.name} takes no end frame, so end is not sent for a shot where someone speaks on camera`)
    else if (shot.end && !each.end) problems.push(`${each.name} takes no end frame; drop end, or pick a model that takes one`)
    if (shot.negative && !each.negative) warnings.push(`prompt: ${each.name} has no negative prompt, so negative is not sent. Say what you want instead`)
    if (shot.clipSound === true && !each.audio && !each.speaks) warnings.push(`prompt: ${each.name} makes no sound, so clipSound does nothing on it`)
  }
  const prompts = { start: shot.realUI ? '' : pictureText(shot.start, { avoid: false }), end: pictureText(shot.end, { avoid: false }), motion: shot.motion, audio: shot.audio }
  for (const [name, text] of Object.entries(prompts)) {
    if (!text) continue
    const setting = toolSettingIn(text) ?? DURATION.exec(text)?.[0]
    if (setting) problems.push(`the ${name} prompt says "${setting}": the video tool sets size, ratio, resolution and length itself, so take it out`)
    if (shot.super && text.toLowerCase().includes(shot.super.toLowerCase())) problems.push(`the ${name} prompt holds the super "${shot.super}": supers are set in the edit, never generated`)
    if (name !== 'audio' && /["“”«»]/.test(text)) warnings.push(`prompt: the ${name} prompt quotes words, which a model would try to draw. Describe them instead`)
    if (name !== 'audio' && NEGATIVE.test(text)) warnings.push(`prompt: the ${name} prompt says "${NEGATIVE.exec(text)[0]}". Say what to show instead${model?.negative ? ', or put it in negative' : ''}`)
  }
  if (shot.motion) {
    if (!/^the camera\b/i.test(shot.motion)) warnings.push('prompt: the motion prompt should open "The camera [one move, speed] as ..."')
    const moves = movesIn(cameraClause(shot.motion))
    if (moves.length > 1) problems.push(`the motion prompt names ${moves.length} camera moves (${moves.join(', ')}); a shot has one`)
    const kind = parseMove(shot.move).kind
    if (kind && moves.length === 1 && moves[0] !== kind) warnings.push(`prompt: move says ${kind}, but the motion prompt reads as ${moves[0]}`)
    if (countWords(shot.motion) > 60) warnings.push(`prompt: the motion prompt has ${countWords(shot.motion)} words. It says only what moves; the start image shows the rest`)
  }
  const motion = motionPrompt(shot)
  for (const each of models) {
    if (each.promptMax && motion && motion.length > each.promptMax) problems.push(`the motion prompt has ${motion.length} characters; ${each.name} takes ${each.promptMax}`)
  }
  for (const subject of brief.subjects) {
    if (shot.motion && mentions(shot.motion, subject.label) && shot.start && !mentions(pictureText(shot.start), subject.label) && shot.still === 'generate') warnings.push(`prompt: the motion prompt names ${subject.label}, but the start prompt does not, so the start frame may not show them`)
  }
  return { problems, warnings }
}

// The brief's Voice name, when it is not one of Gemini's voices.
export function checkVoiceName(brief) {
  return brief.voice.name && !VOICE_NAMES.includes(brief.voice.name) ? [`brief.md: Voice name "${brief.voice.name}" is not a Gemini voice: ${VOICE_NAMES.join(', ')} (default ${DEFAULT_VOICE})`] : []
}

// What changed in a shot since the round before: one short line per field, frame included.
export function shotChanges(before, after, frameChanged) {
  if (!before) return ['new shot']
  const lines = []
  const length = shot => shot.written ?? shot.duration
  if (length(before) !== length(after)) lines.push(`duration ${seconds(length(before))} → ${seconds(length(after))}`)
  if (before.vo !== after.vo) lines.push(before.vo && after.vo ? `narrator line ${countWords(before.vo)} → ${countWords(after.vo)} words` : after.vo ? 'narrator line added' : 'narrator line taken out')
  const names = { kind: 'kind', part: 'part', caption: 'caption', accent: 'headline accent', beat: 'beat', size: 'shot size', angle: 'angle', move: 'camera move', action: 'action', super: 'super', sfx: 'SFX/music', start: 'start prompt', end: 'end prompt', motion: 'motion prompt', audio: 'sound cues', clipSound: 'clip sound', onCamera: 'who speaks on camera', negative: 'negative prompt', model: 'model', realUI: 'real UI', still: 'start image', poster: 'still moment', cast: 'cast', follows: 'continues from', referenceImages: 'reference images' }
  const value = item => (Array.isArray(item) && !item.length ? null : JSON.stringify(item ?? null))
  const each = (shot, key) => JSON.stringify((shot.lines ?? []).map(line => line[key] ?? null))
  if (before.vo && after.vo && each(before, 'speaker') !== each(after, 'speaker')) lines.push('who speaks changed')
  if (before.vo && after.vo && each(before, 'pause') !== each(after, 'pause')) lines.push('pauses changed')
  for (const [key, name] of Object.entries(names)) {
    if (value(before[key]) !== value(after[key]) && (before[key] || after[key])) lines.push(`${name} changed`)
  }
  if (JSON.stringify(before.headlines ?? []) !== JSON.stringify(after.headlines ?? [])) lines.push('headline options changed')
  const join = shot => JSON.stringify(shot.transitionIn ?? CUT)
  if (join(before) !== join(after)) lines.push(`transition ${transitionName(before.transitionIn ?? CUT)} → ${transitionName(after.transitionIn ?? CUT)}`)
  if (frameChanged) lines.push(after.kind === 'motion' ? 'motion graphics changed' : 'frame redrawn')
  if (!before.approved && after.approved) lines.push('approved, now locked')
  if ((before.subtitles ?? true) !== (after.subtitles ?? true)) lines.push(after.subtitles === false ? 'subtitles turned off' : 'subtitles turned on')
  if (before.approved && !after.approved) lines.push('unlocked')
  return lines
}

// The fields of a shot as the lock compares them: what its board says, but approved. The timing that
// timeShots adds is left out: neither a VO clip's measured length nor the length the shot takes from the
// voice-over is a change to the shot.
export function lockedFields(shot) {
  const { approved: _approved, in: _in, out: _out, words: _words, voSeconds: _voSeconds, measured: _measured, over: _over, written, ...rest } = shot
  return JSON.stringify({ ...rest, duration: written ?? shot.duration })
}
