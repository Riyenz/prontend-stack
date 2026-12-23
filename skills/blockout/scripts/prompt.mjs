import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { panelScene } from './scene.mjs'
import { endsValue } from '../../design-loop/scripts/brand-file.mjs'

// The prompt that goes to an image model, such as Gemini Image or GPT Image, with the clean PNG of
// one screen. Three plain paragraphs: what the image is and how it looks, from the Style paragraph of
// brief.md; where each region sits, back to front, and for a 3D scene the camera and the lights; and
// the rules for using the PNG. round.mjs packs one per screen into the studio, and export.mjs writes
// the same text to final/prompt.md, so the two always agree. The prompt leaves out what the image
// tool sets itself, the size and the ratio: those go on a line of their own, from shape.

export const NO_STYLE = '(No style yet. Ask your agent to write a Style paragraph in brief.md: what the image is, its mood, light, medium and brand. Then rebuild this round.)'

// screen is a screen of readRound, regions what inspectSvg found in its SVG, back to front.
export function promptFor(imageDir, variant, screen, regions) {
  const scene = screen.kind === 'scene' ? screen.scene : null
  return [readStyle(imageDir, variant) ?? NO_STYLE, layout(screen.size, regions, scene), rules(scene)].join('\n\n')
}

// The look of a variant, from brief.md: the paragraph that starts "Style B-counter:" for that
// variant, or else the one that starts "Style:". A paragraph runs to a blank line, a heading, a
// list item or a line with a name of its own. null when the brief has neither.
export function readStyle(imageDir, variant) {
  const brief = join(imageDir, 'brief.md')
  if (!existsSync(brief)) return null
  const lines = readFileSync(brief, 'utf8').split('\n')
  const styles = {}
  lines.forEach((line, index) => {
    const match = /^[\s>*_-]*style(?:\s+([\w-]+))?[*_]*\s*:[*_]*\s*(.*)$/i.exec(line)
    if (!match) return
    const end = lines.findIndex((next, at) => at > index && endsValue(next))
    const text = [match[2], ...lines.slice(index + 1, end < 0 ? undefined : end)].join(' ')
    styles[match[1] ?? ''] = text.replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim()
  })
  return styles[variant] || styles[''] || null
}

// The images from studio notes that go to the image model after the clean PNG, from brief.md: the
// line that starts "References B-counter:" for that variant, or else "References:", each image named as
// notes-media/<id>.<ext>. [] when the brief names none.
export function readReferences(imageDir, variant) {
  const brief = join(imageDir, 'brief.md')
  if (!existsSync(brief)) return []
  const found = {}
  for (const line of readFileSync(brief, 'utf8').split('\n')) {
    const match = /^[\s>*_-]*references(?:\s+([\w-]+))?[*_]*\s*:[*_]*\s*(.*)$/i.exec(line)
    if (match) found[match[1] ?? ''] = match[2].match(/notes-media\/[0-9a-f]{24}\.(?:png|jpg|webp|gif)\b/g) ?? []
  }
  return found[variant] ?? found[''] ?? []
}

// "4:5, 1080 x 1350": the shape as a ratio of small numbers when it has one, then the size.
export function shape([width, height]) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a)
  const divisor = gcd(width, height)
  const ratio = width / divisor <= 32 ? `${width / divisor}:${height / divisor}` : `${(width / height).toFixed(2)}:1`
  return `${ratio}, ${width} x ${height}`
}

// The first thing in text, such as a Style paragraph, that the image tool sets itself: a size in
// pixels, a ratio such as 16:9, a resolution. null when there is none.
export function toolSettingIn(text) {
  return /\b\d{2,5} ?[x×] ?\d{2,5}\b|\b\d{3,5} ?(?:px|pixels)\b|\baspect ratio\b|\bresolution\b|\b\d{3,4}p\b|\b[248]k\b|\b(?:[1-5]:[1-5]|16:9|9:16|16:10|10:16|21:9|9:21)\b/i.exec(text)?.[0] ?? null
}

// Where a box sits, in words: by thirds of the image, from the box's middle.
export function place(box, [width, height]) {
  if (box.w >= width * 0.95 && box.h >= height * 0.95) return 'the whole image'
  const third = (middle, total) => Math.min(2, Math.floor(middle / total * 3))
  const across = ['left', 'centre', 'right'][third(box.x + box.w / 2, width)]
  const down = ['top', 'middle', 'bottom'][third(box.y + box.h / 2, height)]
  if (box.w >= width * 0.95) return `full width, ${down === 'middle' ? 'across the middle' : `at the ${down}`}`
  if (down === 'middle') return across === 'centre' ? 'centre' : `middle ${across}`
  return across === 'centre' ? `${down} centre` : `${down} ${across}`
}

const FRACTIONS = [[1, 'full'], [0.9, 'nine tenths'], [0.75, 'three quarters'], [2 / 3, 'two thirds'], [0.6, 'three fifths'], [0.5, 'half'], [0.4, 'two fifths'], [1 / 3, 'a third'], [0.25, 'a quarter'], [0.2, 'a fifth'], [1 / 6, 'a sixth'], [1 / 8, 'an eighth'], [0.1, 'a tenth'], [0.05, 'a twentieth']]

// The nearest plain fraction of the width or height: "a third wide", "half the height".
function fraction(value, side) {
  const nearest = FRACTIONS.reduce((best, entry) => Math.abs(Math.log(entry[0] / value)) < Math.abs(Math.log(best[0] / value)) ? entry : best)[1]
  const whole = side === 'wide' ? 'width' : 'height'
  return nearest === 'full' ? `full ${whole}` : nearest === 'half' ? `half the ${whole}` : `${nearest} ${side}`
}

// "headline (top centre, nine tenths wide, a fifth tall)": one region, its size in parts of the image.
function regionLine(region, size) {
  const where = place(region.box, size)
  const across = region.box.w / size[0]
  const down = region.box.h / size[1]
  const inside = region.parent ? `inside the ${region.parent.replace(/-/g, ' ')}, ` : ''
  let extent = ''
  if (across < 0.035 && down < 0.035) extent = ', tiny'
  else if (where.startsWith('full width')) extent = `, ${fraction(down, 'tall')}`
  else if (where !== 'the whole image') extent = `, ${fraction(across, 'wide')}, ${fraction(down, 'tall')}`
  return `${region.label} (${inside}${where}${extent})`
}

// Where each region sits, back to front, with sizes as parts of the image; for a 3D scene, the camera
// and the lights first. The storyboard's start-frame prompts use it too.
export function layout(size, regions, scene) {
  const items = regions.map(region => regionLine(region, size))
  return `${scene ? `${views(scene)} ` : ''}From back to front, with sizes as parts of the image: ${items.join('; ') || 'nothing'}.`
}

// The camera and the lights of a scene, or of each panel of a split screen, named by where its box
// sits: "A split screen of two panels, each its own shot. The top panel: ...". A panel the full
// height is named across only, "the left panel"; one the full width, down only.
function views(scene) {
  if (!scene.panels) return `${camera(scene)} ${lights(scene)}`
  const panels = scene.panels.map((panel) => {
    const inner = panelScene(scene, panel)
    const [x, y, w, h] = panel.box
    const where = place({ x, y, w, h }, scene.size)
    const name = where === 'the whole image' ? 'full-frame' : where.replace(/^full width, (?:at the |across the )/, '').replace(h >= scene.size[1] * 0.95 ? /^middle / : /^$/, '')
    return `The ${name} panel: ${camera(inner)} ${lights(inner)}`
  })
  return `A split screen of ${COUNTS[scene.panels.length] ?? scene.panels.length} panels, each its own shot. ${panels.join(' ')}`
}

// How the image model uses the clean PNG.
export function rules(scene) {
  const lines = [
    'Use the attached image only as the layout and camera reference: keep each object\'s position and size and the camera angle, and take nothing else from it.',
    'Its grey shapes are placeholders: draw the real thing each stands for, in full colour and detail.',
    'Draw no text, labels or numbers from the reference.',
  ]
  if (scene && scene.checker !== false) lines.push('The checker is a scale grid, not a material: draw no checker tiles.')
  const objects = scene?.panels ? scene.panels.flatMap(panel => panel.objects) : scene?.objects ?? []
  if (objects.some(object => object.shape === 'mannequin')) lines.push('The mannequin stands in for a real person in the same pose.')
  return lines.join(' ')
}

const minus = (a, b) => a.map((value, index) => value - b[index])
const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0)
const unit = a => a.map(value => value / Math.hypot(...a))
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

// The camera's axes, and how far off centre a point one metre ahead can sit and stay in the frame,
// up and across. The lens is on a full-frame camera whose 36 mm side is the image's longer side, as
// draw.mjs sets it; a camera with fov has the lens that gives that view.
function view(scene) {
  const { position, lookAt, lens, fov } = scene.camera
  const [width, height] = scene.size
  const forward = unit(minus(lookAt, position))
  const right = unit(cross(forward, [0, 1, 0]))
  const up = cross(right, forward)
  const film = 18 / Math.max(width / height, 1)
  const tall = lens ? film / lens : Math.tan(fov / 2 * Math.PI / 180)
  return { position, lookAt, forward, right, up, tall, wide: tall * width / height, lens: lens ?? film / tall }
}

function camera(scene) {
  const { position, lookAt, lens } = view(scene)
  const mm = Math.round(lens)
  const kind = mm <= 20 ? 'ultra-wide' : mm <= 35 ? 'wide' : mm <= 60 ? 'normal' : mm <= 100 ? 'short telephoto' : 'telephoto'
  const [dx, dy, dz] = minus(lookAt, position)
  const tilt = Math.atan2(dy, Math.hypot(dx, dz)) * 180 / Math.PI
  const steep = Math.abs(tilt)
  const aim = steep < 3 ? 'level' : `${steep < 15 ? 'slightly ' : steep > 40 ? 'steeply ' : ''}${tilt < 0 ? 'down' : 'up'}`
  // "an 8, an 11, an 18, an 85 mm"; "a 28, a 180 mm".
  const article = mm === 11 || mm === 18 || String(mm).startsWith('8') ? 'an' : 'a'
  return `The camera has ${article} ${mm} mm ${kind} lens, ${position[1].toFixed(1)} m above the floor, looking ${aim}.`
}

const COUNTS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']

// Where each light is, seen from the camera: in the frame, off an edge of it, or behind the camera.
// Lamps and bulbs in the same place are counted together: "two above the frame".
function lights(scene) {
  const camera = view(scene)
  const light = scene.light ?? {}
  const counts = new Map()
  for (const position of [...(light.points ?? []).map(point => point.position), ...scene.objects.filter(object => object.shape === 'bulb').map(bulb => bulb.position ?? [0, 0, 0])]) {
    const where = lampPlace(camera, position)
    counts.set(where, (counts.get(where) ?? 0) + 1)
  }
  const found = [...counts].map(([where, count]) => `${COUNTS[count] ?? count} ${where}`)
  if (light.sun ?? !scene.light) found.push(`the sun ${sunPlace(camera, light.sun?.from)}`)
  return found.length ? `Lights: ${found.join(', ')}.` : 'No lights, only soft light from everywhere.'
}

function lampPlace(camera, point) {
  const offset = minus(point, camera.position)
  const ahead = dot(offset, camera.forward)
  const across = dot(offset, camera.right)
  const rise = dot(offset, camera.up)
  if (ahead <= 0) return `${rise > 0.5 ? 'high ' : ''}behind the camera${across < -1 ? ' on the left' : across > 1 ? ' on the right' : ''}`
  const x = across / ahead / camera.wide
  const y = rise / ahead / camera.tall
  if (Math.abs(x) <= 1 && Math.abs(y) <= 1) {
    const third = value => (value < -1 / 3 ? 0 : value > 1 / 3 ? 2 : 1)
    return `in the frame at the ${[['bottom left', 'bottom centre', 'bottom right'], ['middle left', 'centre', 'middle right'], ['top left', 'top centre', 'top right']][third(y)][third(x)]}`
  }
  const side = x < -1 ? 'left' : x > 1 ? 'right' : ''
  if (Math.abs(y) <= 1) return `off the ${side} edge of the frame`
  return `${y > 0 ? 'above' : 'below'} the frame${side ? ` to the ${side}` : ''}`
}

// The sun's direction, from where it shines. Without one, draw.mjs puts it high, behind the camera
// and to its left; the point the camera looks at stands in for the middle of the room.
function sunPlace(camera, from) {
  const back = unit([camera.position[0] - camera.lookAt[0], 0, camera.position[2] - camera.lookAt[2]])
  const side = cross(back, [0, 1, 0])
  const direction = unit(from ?? [back[0] + side[0], 2, back[2] + side[2]])
  const ahead = dot(direction, camera.forward)
  const across = dot(direction, camera.right)
  const depth = ahead < -0.3 ? 'behind the camera' : ahead > 0.3 ? 'in front of the camera' : ''
  const flank = across < -0.3 ? 'left' : across > 0.3 ? 'right' : ''
  if (!depth && !flank) return 'overhead'
  const where = depth && flank ? `${depth} on the ${flank}` : depth || `on the ${flank}`
  return `${dot(direction, camera.up) > 0.5 ? 'high' : 'low'} ${where}`
}
