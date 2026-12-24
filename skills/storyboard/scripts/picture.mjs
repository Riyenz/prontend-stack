// A shot's picture prompt, built from fixed parts the agent fills, so each thing is said once and in
// its place: Use (what the picture is, the brief's Look, and how to use each reference image), Scene,
// Set, People (who is in it, each matched to their approved look, then what they do), Composition,
// Camera, Light and Avoid. The model gets them joined, one labelled line a part. The skill's default look
// for people and places goes in once, unless brief.md says otherwise. round.mjs checks the prompt and
// prints what it finds as prompt: lines; the studio shows the parts as lines, each with its own Note.

import { framingWords } from './plain.mjs'

export const PARTS = [
  ['use', 'Use'],
  ['scene', 'Scene'],
  ['set', 'Set'],
  ['people', 'People'],
  ['composition', 'Composition'],
  ['camera', 'Camera'],
  ['light', 'Light'],
  ['avoid', 'Avoid'],
]
export const PART_KEYS = PARTS.map(([key]) => key)

// The look of people and places, from what went wrong in past reels. brief.md's "People look:" and
// "Places look:" lines replace them; its "Brand colours:" line keeps those colours out of a hook, in
// plain colour words worked out from each hex, never the brand's names for them.
export const DEFAULT_PEOPLE = 'Premium stock-photo people: well-groomed, natural skin, closed-mouth smiles.'
export const DEFAULT_PLACES = 'A lived-in, well-off place, furnished and never bare.'
export const DEFAULT_AVOID = 'teeth showing, bare walls, text, logos, lit phone screens'
export const NO_LOOK = '(No Look yet. Ask your agent to write a Look paragraph in brief.md: the medium, light, colour, lens and place, the same for every shot. Then rebuild this round.)'
export const PROMPT_MAX = 900

const LAYOUT_LINE = 'Reference 1 is the layout: keep each thing\'s place and size and the camera angle, and draw the real things.'

const flat = text => String(text ?? '').replace(/\s+/g, ' ').trim()
const sentence = text => (flat(text) ? flat(text).replace(/\.?$/, '.') : '')
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const names = (text, name) => new RegExp(`(^|[^\\p{L}])${escape(name)}($|[^\\p{L}])`, 'iu').test(text)

// A shot's start (or end) as parts: a string is its scene, as boards before parts wrote it.
export function sourceParts(start) {
  if (!start) return null
  if (typeof start === 'string') return { scene: flat(start) }
  return Object.fromEntries(PART_KEYS.map(key => [key, flat(start[key])]))
}

// The images that go with a shot's sketch, in order after it: the approved look of each person who has
// one, lookFile, the picture of the shot it continues from, then the images from studio notes the board
// names in referenceImages. [{ kind: 'cast', id, name, file }, { kind: 'shot', label, n },
// { kind: 'note', file }]. A person with no approved look yet sends none: the prompt describes them.
export function shotReferences(people, followed, noteImages = []) {
  return [
    ...people.filter(person => person.lookFile).map(person => ({ kind: 'cast', id: person.id, name: person.name, file: person.lookFile })),
    ...(followed ? [{ kind: 'shot', label: followed.label, n: followed.n }] : []),
    ...noteImages.map(file => ({ kind: 'note', file })),
  ]
}

// The parts of a shot's picture prompt, [{ key, head, text }], every part in PARTS's order, empty ones
// included. text is the shot's start or end; people the cast in the shot, in order; followed the shot it
// continues from, { label, n }, or null; band where the caption goes, in words, such as "top centre";
// hook whether the shot is the hook. speaks is the name of who says the line on camera in a video that says how it is
// told: the clip moves the lips in this picture, so it needs a clear face with the mouth closed.
export function pictureParts(shot, text, { brief, people = [], followed = null, band = null, hook = false, speaks = null }) {
  const source = sourceParts(text) ?? {}
  const references = shotReferences(people, followed)
  const numberOf = item => references.indexOf(item) + 2
  const castLines = people.map((person) => {
    const item = references.find(each => each.kind === 'cast' && each.id === person.id)
    return item ? `The ${person.noun} in reference ${numberOf(item)} is ${person.name}: keep ${person.pronoun} face, hair and outfit exactly.` : `${person.name} is ${sentence(person.look)}`
  })
  const shotReference = references.find(item => item.kind === 'shot')
  const written = [source.scene, source.people].join(' ')
  const subjects = (brief.subjects ?? []).filter(subject => names(written, subject.label) && !people.some(person => person.name.toLowerCase() === subject.label.toLowerCase())).map(subject => `${subject.label}: ${sentence(subject.description)}`)
  const hasPeople = castLines.length > 0 || Boolean(source.people) || subjects.length > 0
  const brandWords = hook ? [...new Set((brief.brand ?? []).map(colour => colourWords(colour.hex)))] : []
  const avoid = [source.avoid, DEFAULT_AVOID, brandWords.length ? `the brand's colours, ${andWords(brandWords)}` : ''].filter(Boolean).map(flat).join(', ')
  const parts = {
    use: [sentence(source.use), sentence(brief.look ?? NO_LOOK), LAYOUT_LINE, shotReference ? `Reference ${numberOf(shotReference)} is the moment before: keep the same place, light and colours.` : ''],
    scene: [sentence(source.scene)],
    set: [sentence(source.set), source.set || hasPeople ? sentence(brief.placesLook ?? DEFAULT_PLACES) : ''],
    people: [...castLines, sentence(source.people), ...subjects, speaks ? `${speaks}'s face is clear and large in the frame, ${brief.told === 'ugc' ? 'looking into the lens' : 'seen from the front or three-quarters'}, mouth closed.` : '', hasPeople ? sentence(brief.peopleLook ?? DEFAULT_PEOPLE) : ''],
    composition: [sentence(source.composition), band ? `Keep the ${band} plain and empty for the edit.` : ''],
    camera: [sentence(source.camera || framingWords(shot.size, shot.angle))],
    light: [sentence(source.light)],
    avoid: [sentence(avoid)],
  }
  return PARTS.map(([key, head]) => ({ key, head, text: parts[key].filter(Boolean).join(' ') }))
}

// A colour in plain words worked out from its hex, such as "deep green" or "dark teal": what an image
// model reads, where the brand's own name for it, such as "night", would ask for something else.
const HUES = [[15, 'red'], [40, 'orange'], [65, 'yellow'], [165, 'green'], [200, 'teal'], [250, 'blue'], [290, 'purple'], [335, 'pink'], [360, 'red']]
export function colourWords(hex) {
  const [r, g, b] = [1, 3, 5].map(at => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const light = (max + min) / 2
  const chroma = max - min
  const saturation = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * light - 1))
  if (saturation < 0.15 || chroma < 0.06) return light < 0.12 ? 'black' : light < 0.35 ? 'dark grey' : light < 0.65 ? 'grey' : light < 0.9 ? 'light grey' : 'white'
  const hue = (max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4) * 60
  const shade = light < 0.18 ? 'dark ' : light < 0.32 ? (saturation >= 0.5 ? 'deep ' : 'dark ') : light > 0.8 ? 'pale ' : light > 0.65 ? 'light ' : ''
  return shade + HUES.find(([upTo]) => hue < upTo)[1]
}

const andWords = words => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0])

// The prompt the model gets: a labelled line a part that has words.
export function joinParts(parts) {
  return parts.filter(part => part.text).map(part => `${part.head}: ${part.text}`).join('\n')
}

// ---- The prompt check: what made the past prompts go wrong, found in the words.

// Groups of words that cannot all be true of one picture. In the Camera part, and in the shot's own
// angle, a camera's height can be said loosely ("from above"); elsewhere only in camera terms, so "light
// from above" or "she looks down" is no camera.
const CAMERA_TERMS = {
  'eye level': /\beye[ -]level\b|\beye height\b/i,
  'from above': /\bhigh[ -]angle\b|\bbird'?s[ -]eye\b|\btop[ -]down\b|\boverhead (?:shot|view|angle)\b|\bcamera (?:is )?(?:looking|looks|tilted|tilts|pointing) down\b/i,
  'from below': /\blow[ -]angle\b|\bworm'?s[ -]eye\b|\bcamera (?:is )?(?:looking|looks|tilted|tilts|pointing) up\b/i,
}
const CAMERA_LOOSE = {
  'from above': /\bfrom above\b|\blooking down\b|\bfrom high\b|^\s*(?:high|overhead|top)\s*$/i,
  'from below': /\bfrom below\b|\blooking up\b|^\s*low\s*$/i,
}
const TIMES = {
  morning: /\bmorning\b|\bsunrise\b|\bdawn\b/i,
  midday: /\bnoon\b|\bmid-?day\b/i,
  evening: /\bevening\b|\bdusk\b|\bsunset\b|\btwilight\b/i,
  night: /\bnight(?:time)?\b|\bmidnight\b|\bafter dark\b|\bwindows? (?:is |are )?(?:dark|black)\b|\bdark windows?\b|\bmoon(?:lit|light)\b/i,
  daylight: /\bdaylight\b|\bdaytime\b|\bdaylit\b|\bsunlit\b|\bsunny\b|\bbright day\b/i,
}
// Which times of day cannot meet: daylight goes with any time but night.
const TIME_CLASH = [['night', 'daylight'], ['night', 'morning'], ['night', 'midday'], ['morning', 'midday'], ['morning', 'evening'], ['midday', 'evening']]
const LIGHTS = {
  'soft light': /\bsoft(?:\s+[\w-]+){0,2}\s+light\b|\bdiffused?\b|\bovercast\b|\bsoft shadows\b/i,
  'hard light': /\bhard (?:light|shadows?)\b|\bharsh (?:light|sun|sunlight|shadows?)\b|\bdirect sun(?:light)?\b|\bstrong shadows\b|\bcrisp shadows\b/i,
}
const PLACES = {
  indoors: /\bindoors?\b|\binterior\b/i,
  outdoors: /\boutdoors?\b|\bexterior\b|\bopen[ -]air\b/i,
}
// What the sketch calls things, which a model would draw: the mannequin, the grey box, a label, and
// sizes as parts of the frame ("three fifths wide", "40% of the frame").
const SKETCH_WORDS = [
  /\bmannequins?\b/gi,
  /\bgr[ae]y[ -]box(?:es)?\b|\bgr[ae]y (?:shapes?|blocks?|boxes)\b|\bblockout\b|\bwireframe\b/gi,
  /\bplaceholders?\b|\bprox(?:y|ies)\b/gi,
  /\blabel(?:s|led|ed)?\b/gi,
  /\b(?:(?:a|one|two|three|four|five|nine)\s+)?(?:half|halves|thirds?|quarters?|fifths?|sixths?|eighths?|tenths?|twentieths?)\s+(?:wide|tall|high|across|down|of the (?:frame|image|picture|width|height|shot))\b/gi,
  /\b(?:half|a third|two thirds|a quarter|three quarters|a fifth|a tenth) (?:the |of the )(?:width|height|frame|image|picture)\b/gi,
  /\b\d+(?:\.\d+)?\s*(?:%|percent)(?= |$|[,.;])/gi,
]
// What a model draws badly and the edit sets: words, a logo, an app screen.
const DRAWN = {
  text: /\b(?:text|words?|lettering|headlines?|captions?|subtitles?|typography|title card|signs? (?:that )?(?:says|reads|saying|reading))\b/i,
  logo: /\blogos?\b|\bwordmark\b|\bbrand mark\b/i,
  'app screen': /\bapp screens?\b|\bscreens? (?:shows|showing|displays|displaying)\b|\bdashboard\b|\bscreenshot\b|\buser interface\b|\bUI\b/,
}

function found(pattern, text) {
  return pattern.exec(text)?.[0] ?? null
}

// One line per clash between groups, such as "Camera height: it says eye level and from above. Keep one."
function clashes(title, groups, texts, pairs = null) {
  const said = Object.entries(groups).map(([name, pattern]) => [name, texts.map(text => found(pattern, text)).find(Boolean)]).filter(([, word]) => word)
  const lines = []
  for (const [i, [a, wordA]] of said.entries()) {
    for (const [b, wordB] of said.slice(i + 1)) {
      if (pairs && !pairs.some(pair => pair.includes(a) && pair.includes(b))) continue
      lines.push(`${title}: it says ${wordA.toLowerCase()} and ${wordB.toLowerCase()}. Keep one.`)
    }
  }
  return lines.slice(0, 1)
}

// What the prompt check finds in a shot's parts, each { kind, text }, text one line in plain words: the
// camera height, the time of day, the light, or indoors and outdoors said two ways; what the sketch
// calls things; over PROMPT_MAX characters; and asking the model to draw text, a logo or an app screen.
// Avoid is left out: naming what to keep out is what it is for. angle is the shot's own angle.
export function checkPrompt(parts, { angle = '' } = {}) {
  const said = parts.filter(part => part.key !== 'avoid' && part.text)
  const texts = said.map(part => part.text)
  const camera = said.filter(part => part.key === 'camera').map(part => part.text)
  const lines = []
  const heights = Object.fromEntries(Object.entries(CAMERA_TERMS).map(([name, pattern]) => [name, new RegExp(`${pattern.source}${CAMERA_LOOSE[name] ? `|${CAMERA_LOOSE[name].source}` : ''}`, 'i')]))
  // The loose words count only in the Camera part and the angle; the camera terms count anywhere.
  const heightWords = Object.entries(heights).map(([name, loose]) => [name, [angle, ...camera].map(text => found(loose, text)).find(Boolean) ?? texts.map(text => found(CAMERA_TERMS[name], text)).find(Boolean)]).filter(([, word]) => word)
  if (heightWords.length > 1) lines.push({ kind: 'camera', text: `Camera height: it says ${heightWords[0][1].toLowerCase().trim()} and ${heightWords[1][1].toLowerCase().trim()}. Keep one.` })
  for (const line of clashes('Time of day', TIMES, texts, TIME_CLASH)) lines.push({ kind: 'time', text: line })
  for (const line of clashes('Light', LIGHTS, texts)) lines.push({ kind: 'light', text: line })
  for (const line of clashes('Indoors or outdoors', PLACES, texts)) lines.push({ kind: 'place', text: line })
  const sketch = [...new Set(SKETCH_WORDS.flatMap(pattern => texts.flatMap(text => [...text.matchAll(pattern)].map(match => match[0].toLowerCase()))))]
  if (sketch.length) lines.push({ kind: 'sketch', text: `Words from the sketch: ${sketch.slice(0, 3).join(', ')}. Name the real thing instead.` })
  const length = joinParts(parts).length
  if (length > PROMPT_MAX) lines.push({ kind: 'long', text: `Long: ${length.toLocaleString('en-US')} characters. Cut it to about ${PROMPT_MAX}.` })
  for (const [kind, pattern] of Object.entries(DRAWN)) {
    const word = texts.map(text => found(pattern, text)).find(Boolean)
    if (word) lines.push({ kind: 'drawn', text: kind === 'app screen' ? `Asks the model to draw an app screen: ${word}. The real screen goes in the edit.` : `Asks the model to draw ${kind === 'logo' ? 'a logo' : 'text'}: ${word}. It goes on in the edit.` })
  }
  return lines
}

// The prompt for a person's look, drawn over people.mjs's sheet: the same person twice, face and outfit,
// on a plain backdrop, with no scene's look, so it fits every shot.
export function castParts(person, brief) {
  return [
    { key: 'use', head: 'Use', text: 'A look sheet for a video ad: one person shown twice on a plain light grey backdrop. Reference 1 is the layout: a head-and-shoulders portrait on the left, the same person full length on the right.' },
    { key: 'people', head: 'People', text: `${person.name}, ${sentence(person.look)} ${sentence(brief.peopleLook ?? DEFAULT_PEOPLE)}` },
    { key: 'camera', head: 'Camera', text: 'Facing the camera at eye level, relaxed, arms at the sides.' },
    { key: 'light', head: 'Light', text: 'Soft, even studio light.' },
    { key: 'avoid', head: 'Avoid', text: 'teeth showing, text, logos, props, other people.' },
  ]
}

export function castPrompt(person, brief) {
  return joinParts(castParts(person, brief))
}
