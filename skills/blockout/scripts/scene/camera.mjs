// Where a camera stands to frame a subject at a shot size and angle, and how it moves over a shot.
// Plain math on [x, y, z] arrays, with no Three.js, so the build in Node, the render page and the
// studio all reach the same camera. y is up; a person faces +z.

// How far the image reaches either side of its middle, one metre out: [across, down], as Three.js
// sets a lens on a 36 mm film across the long side of the image.
export function reach(lens, aspect) {
  const down = 18 / Math.max(aspect, 1) / lens
  return [down * aspect, down]
}

// Shot sizes. person: the frame's height, and its middle below the top of the head, in standing
// heights. thing: how much of the frame's short side the thing fills, by its diagonal. lens: the
// lens in mm when the camera names none.
export const SHOT_SIZES = {
  EWS: { person: [4.2, 0.5], thing: 0.1, lens: 24 },
  WS: { person: [1.35, 0.47], thing: 0.2, lens: 28 },
  MWS: { person: [0.8, 0.34], thing: 0.3, lens: 35 },
  MS: { person: [0.55, 0.215], thing: 0.42, lens: 35 },
  MCU: { person: [0.38, 0.14], thing: 0.56, lens: 50 },
  CU: { person: [0.26, 0.1], thing: 0.72, lens: 50 },
  ECU: { person: [0.13, 0.065], thing: 0.92, lens: 85 },
}

// The words for each size, longest first, so "extreme close-up" is not read as "close-up".
const SIZE_WORDS = [
  ['EWS', ['extreme wide', 'extreme long', 'ews', 'els', 'xws']],
  ['ECU', ['extreme close', 'ecu', 'xcu']],
  ['MCU', ['medium close', 'mcu']],
  ['MWS', ['medium wide', 'medium long', 'medium full', 'mws', 'mls', 'cowboy']],
  ['CU', ['close-up', 'close up', 'closeup', 'cu']],
  ['MS', ['medium', 'mid shot', 'ms', 'waist']],
  ['WS', ['wide', 'long shot', 'full shot', 'establishing', 'ws', 'ls', 'fs']],
]

const has = (text, word) => new RegExp(`(^|[^a-z])${word.replace(/[-\s]/g, '[-\\s]?')}($|[^a-z])`, 'i').test(text)

// "MS", "medium close-up" or "ECU": the size it names, or null.
export function shotSize(text) {
  const words = String(text ?? '')
  return SIZE_WORDS.find(([, names]) => names.some(name => has(words, name)))?.[0] ?? null
}

// The angle as the camera's height over its subject: 'eye' for eye level, else degrees above the
// horizontal from the subject to the camera, below it when negative.
export function shotAngle(text) {
  const words = String(text ?? '').toLowerCase()
  if (/overhead|top[- ]?down|bird|straight (above|down)/.test(words)) return 78
  if (/worm/.test(words)) return -50
  if (/high/.test(words)) return /slight/.test(words) ? 15 : 30
  if (/low/.test(words)) return /slight/.test(words) ? -8 : -18
  return 'eye'
}

const add = (a, b) => a.map((value, index) => value + b[index])
const sub = (a, b) => a.map((value, index) => value - b[index])
const scale = (a, factor) => a.map(value => value * factor)
const length = a => Math.hypot(...a)
const normal = a => scale(a, 1 / (length(a) || 1))
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const radians = degrees => degrees * Math.PI / 180
// Turns a vector about the vertical axis: a positive angle carries +z towards +x.
const turnY = ([x, y, z], angle) => [x * Math.cos(angle) + z * Math.sin(angle), y, -x * Math.sin(angle) + z * Math.cos(angle)]
// Turns a vector about any axis through the origin (Rodrigues).
function turnAbout(vector, axis, angle) {
  const k = normal(axis)
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  const dot = k[0] * vector[0] + k[1] * vector[1] + k[2] * vector[2]
  return add(add(scale(vector, c), scale(cross(k, vector), s)), scale(k, dot * (1 - c)))
}

// The camera for a shot of a subject. subject: { person, box: { min, max }, top, height, axis: [x, z],
// front, up } in world space, as the render page measures it: a person's standing height, the top of
// its head and the line its body stands on; a thing's front (the way its screen or face looks) and
// up. size and angle are the shot's words. turn: degrees round the subject from its front, towards
// its left. aspect: the image's width over its height. Returns { position, lookAt, lens }.
export function framing({ subject, size, angle, turn = 0, lens, aspect }) {
  const sized = SHOT_SIZES[shotSize(size) ?? 'MS']
  lens ??= sized.lens
  const [wide, down] = reach(lens, aspect)
  const elevation = shotAngle(angle)
  const centre = scale(add(subject.box.min, subject.box.max), 0.5)
  let lookAt
  let distance
  let towards
  if (subject.person) {
    const [extent, below] = sized.person
    lookAt = [subject.axis[0], subject.top - below * subject.height, subject.axis[1]]
    distance = extent * subject.height / 2 / down
    towards = [subject.front[0], 0, subject.front[2]]
  }
  else {
    lookAt = centre
    const diagonal = length(sub(subject.box.max, subject.box.min))
    distance = diagonal / sized.thing / 2 / Math.min(wide, down)
    // A thing is seen from where its front looks; one lying flat, from its bottom edge, the way a
    // phone on a table is read.
    const front = [subject.front[0], 0, subject.front[2]]
    towards = length(front) > 0.35 ? front : scale([subject.up[0], 0, subject.up[2]], -1)
  }
  if (length(towards) < 1e-6) towards = [0, 0, 1]
  const side = turnY(normal(towards), radians(turn))
  let position
  if (elevation === 'eye') {
    // Eye level: the camera at the eyes of a person, at the middle of a thing, aimed at the frame's middle.
    const height = subject.person ? subject.top - 0.065 * subject.height : lookAt[1]
    const rise = height - lookAt[1]
    const flat = Math.sqrt(Math.max(distance ** 2 - rise ** 2, (distance * 0.3) ** 2))
    position = [lookAt[0] + side[0] * flat, height, lookAt[2] + side[2] * flat]
  }
  else {
    const up = radians(elevation)
    position = add(lookAt, add(scale(side, distance * Math.cos(up)), [0, distance * Math.sin(up), 0]))
  }
  return { position: position.map(round), lookAt: lookAt.map(round), lens }
}

const round = value => Math.round(value * 1e4) / 1e4

// How far each camera move goes over a shot at a normal pace: a share of the distance to the subject
// for a move of the camera, degrees for a turn. slow is 0.6 of it and fast 1.6.
const MOVE_AMOUNTS = {
  'static': 0,
  'push-in': 0.4,
  'pull-out': 0.4,
  'pan-left': 14,
  'pan-right': 14,
  'tilt-up': 10,
  'tilt-down': 10,
  'track-left': 0.3,
  'track-right': 0.3,
  'orbit-left': 30,
  'orbit-right': 30,
  'crane-up': 0.35,
  'crane-down': 0.35,
  'follow': 0.25,
  'handheld': 1,
  'whip-pan': 70,
}

// The pace of a move's speed word: slow, normal or fast.
function movePace(speed) {
  if (/slow|gentl/i.test(speed ?? '')) return 0.6
  if (/fast|quick|rapid/i.test(speed ?? '')) return 1.6
  return 1
}

const smooth = t => t * t * (3 - 2 * t)
const sharp = t => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2

// The camera at progress t, from 0 to 1, through a shot whose move is kind at speed. At 0 it is the
// shot's framing, the camera the image model's start frame is drawn from.
export function cameraAt(camera, kind, speed, t) {
  return { ...camera, ...moved(camera, kind, (MOVE_AMOUNTS[kind] ?? 0) * movePace(speed), Math.min(1, Math.max(0, t))) }
}

// The position and lookAt of a camera moved by amount, at progress t.
function moved({ position, lookAt }, kind, amount, t) {
  const eased = kind === 'whip-pan' ? sharp(t) : smooth(t)
  const offset = sub(position, lookAt)
  const reach = length(offset)
  const forward = normal(sub(lookAt, position))
  const right = normal(cross(forward, [0, 1, 0]))
  const look = direction => ({ position, lookAt: add(position, scale(direction, reach)) })
  const shift = by => ({ position: add(position, by), lookAt: add(lookAt, by) })
  switch (kind) {
    case 'push-in': return { position: add(lookAt, scale(offset, 1 - amount * eased)), lookAt }
    case 'pull-out': return { position: add(lookAt, scale(offset, 1 + amount * eased)), lookAt }
    case 'pan-left': case 'whip-pan': return look(turnY(forward, radians(amount * eased)))
    case 'pan-right': return look(turnY(forward, -radians(amount * eased)))
    case 'tilt-up': return look(turnAbout(forward, right, radians(amount * eased)))
    case 'tilt-down': return look(turnAbout(forward, right, -radians(amount * eased)))
    case 'track-left': return shift(scale(right, -amount * reach * eased))
    case 'track-right': return shift(scale(right, amount * reach * eased))
    case 'orbit-left': return { position: add(lookAt, turnY(offset, -radians(amount * eased))), lookAt }
    case 'orbit-right': return { position: add(lookAt, turnY(offset, radians(amount * eased))), lookAt }
    case 'crane-up': return { position: add(position, [0, amount * reach * eased, 0]), lookAt }
    case 'crane-down': return { position: add(position, [0, -amount * reach * eased, 0]), lookAt }
    case 'follow': return shift(scale(normal([forward[0], 0, forward[2]]), amount * reach * eased))
    case 'handheld': {
      const sway = (rate, phase) => Math.sin(t * rate + phase) * 0.006 * reach * amount
      return { position: add(position, add(scale(right, sway(17.3, 0)), [0, sway(23.1, 1), 0])), lookAt: add(lookAt, scale(right, sway(11.7, 2))) }
    }
    default: return { position, lookAt }
  }
}

// Where the move ends, as a rectangle on the start image in shares of its width and height, for the
// marks a storyboard draws: [left, top, right, bottom]. null for a move that is not a reframing.
export function moveEnd(kind, speed, lens, aspect) {
  const amount = (MOVE_AMOUNTS[kind] ?? 0) * movePace(speed)
  const [across, half] = reach(lens, aspect)
  const box = (dx, dy, size = 1) => [0.5 + dx - size / 2, 0.5 + dy - size / 2, 0.5 + dx + size / 2, 0.5 + dy + size / 2]
  switch (kind) {
    case 'push-in': return box(0, 0, 1 - amount)
    case 'pull-out': return box(0, 0, 1 / (1 + amount))
    case 'pan-left': return box(-Math.tan(radians(amount)) / across / 2, 0)
    case 'pan-right': return box(Math.tan(radians(amount)) / across / 2, 0)
    case 'tilt-up': return box(0, -Math.tan(radians(amount)) / half / 2)
    case 'tilt-down': return box(0, Math.tan(radians(amount)) / half / 2)
    case 'track-left': return box(-amount / across / 2, 0)
    case 'track-right': return box(amount / across / 2, 0)
    case 'crane-up': return box(0, -amount / half / 2)
    case 'crane-down': return box(0, amount / half / 2)
    default: return null
  }
}
