import { shotAngle, shotSize } from '../../blockout/scripts/scene/camera.mjs'

// The studio says each shot's film terms in plain words, for people who do not work in video: the
// framing, the camera move, what comes after the shot, and what changed. The A/V script, verify and
// the docs keep the film terms, for agents and for people who work in video.

const SIZE_WORDS = {
  EWS: 'The whole place, from far away',
  WS: 'The whole scene',
  MWS: 'From the knees up',
  MS: 'From the waist up',
  MCU: 'From the chest up',
  CU: 'Up close',
  ECU: 'Very close',
}

// "From the waist up, at eye level" from the shot's size and angle.
export function framingWords(size, angle) {
  const sized = SIZE_WORDS[shotSize(size)] ?? (size ? size : 'Framing not set')
  if (!angle) return sized
  const degrees = shotAngle(angle)
  const seen = degrees === 'eye' ? (/eye/i.test(angle) ? 'at eye level' : angle)
    : degrees >= 70 ? 'from straight above'
      : degrees >= 0 ? 'looking down from above'
        : 'looking up from below'
  return `${sized}, ${seen}`
}

const MOVE_WORDS = {
  'static': 'stays still',
  'push-in': 'moves closer',
  'pull-out': 'moves back',
  'pan-left': 'turns left',
  'pan-right': 'turns right',
  'tilt-up': 'tilts up',
  'tilt-down': 'tilts down',
  'track-left': 'slides left',
  'track-right': 'slides right',
  'orbit-left': 'circles around to the left',
  'orbit-right': 'circles around to the right',
  'crane-up': 'rises',
  'crane-down': 'comes down',
  'follow': 'follows along',
  'handheld': 'is held in the hand, with a little shake',
  'whip-pan': 'whips fast to one side',
}

// "The camera slowly moves closer" from the move's kind and speed word.
export function moveWords(kind, speed) {
  if (!kind) return 'The camera move is not set'
  const pace = /slow|gentl/i.test(speed ?? '') ? 'slowly ' : /fast|quick|rapid/i.test(speed ?? '') ? 'quickly ' : ''
  return `The camera ${kind === 'static' ? '' : pace}${MOVE_WORDS[kind]}`
}

// What follows the shot, from the next shot's transitionIn: "Straight cut to shot 3".
const THEN_WORDS = {
  cut: to => `Straight cut to ${to}`,
  fade: to => `Fades into ${to}`,
  dip: to => `Dips through a colour into ${to}`,
  push: (to, direction) => `Slides ${direction} into ${to}`,
  zoom: to => `Zooms through into ${to}`,
  match: to => `Cuts on the same picture to ${to}`,
}

export function thenWords(into, next) {
  if (!next) return 'The video ends'
  return THEN_WORDS[into?.type ?? 'cut'](`shot ${next}`, into?.direction ?? 'left')
}

// A line of what changed since the round before, as board.mjs's shotChanges says it, in plain words.
const CHANGE_WORDS = [
  [/^VO added/, 'narrator line added'],
  [/^VO taken out/, 'narrator line taken out'],
  [/^VO (\d+) → (\d+) words/, 'narrator line $1 → $2 words'],
  [/^shot size/, 'framing'],
  [/^angle/, 'camera height'],
  [/^super/, 'text on screen'],
  [/^SFX\/music/, 'sound'],
  [/^transition (.+) → (.+)$/, 'the way in, $1 → $2'],
  [/^kind/, 'kind of shot'],
  [/^still moment/, 'still'],
  [/^start prompt/, 'picture prompt'],
  [/^end prompt/, 'end picture prompt'],
  [/^motion prompt/, 'how it moves'],
  [/^sound cues/, 'sound for the clip'],
  [/^real UI/, 'real screen'],
  [/^start image/, 'what the clip starts from'],
  [/^frame redrawn/, 'sketch redrawn'],
  [/^beat/, 'name'],
]

function changeWords(line) {
  const found = CHANGE_WORDS.find(([pattern]) => pattern.test(line))
  return found ? line.replace(found[0], found[1]) : line
}

// The plain words the studio shows for a shot, and the film terms it shows small under them. size is
// the shot size's short name, MS or CU, for the studio's framing picture. next is the next shot's
// number, and into its transitionIn.
export function plainShot(shot, next, into) {
  return {
    size: shotSize(shot.size),
    framing: framingWords(shot.size, shot.angle),
    move: moveWords(shot.moveKind, shot.moveSpeed),
    film: [shot.size, shot.angle, shot.move].filter(Boolean).join(' · '),
    then: thenWords(into, next),
    changes: shot.changes.map(changeWords),
  }
}
