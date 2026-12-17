import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SHOT_SIZES, shotSize } from './scene/camera.mjs'
import { JOINTS, POSES, SHAPES } from './scene/spec.mjs'

// Three.js is installed once into this folder. The page that draws a scene gets it, its add-ons and
// the scene modules as data: URLs in an import map, so the render loads nothing over the network.
const THREE_DIR = join(homedir(), '.cache/blockout/three')
const THREE_VERSION = '0.170.0'
const SCENE_DIR = join(dirname(fileURLToPath(import.meta.url)), 'scene')
const BLOCK = 4

const numbers = (value, length) => Array.isArray(value) && value.length === length && value.every(Number.isFinite)
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const unknown = (value, allowed) => isObject(value) ? Object.keys(value).filter(field => !allowed.includes(field)) : []

// What each field type accepts, and how to say it.
const TYPES = {
  vector: [value => numbers(value, 3), '[x, y, z]'],
  point: [value => numbers(value, 2), '[x, z] on the floor plan'],
  length: [value => Number.isFinite(value) && value > 0, 'a length in metres, above 0'],
  positive: [value => Number.isFinite(value) && value > 0, 'a number above 0'],
  count: [value => Number.isInteger(value) && value > 0, 'a whole number above 0'],
  grey: [value => Number.isFinite(value) && value >= 0 && value <= 1, 'a grey from 0 (dark) to 1 (light)'],
  boolean: [value => typeof value === 'boolean', 'true or false'],
  outline: [value => Array.isArray(value) && value.length >= 3 && value.every(point => numbers(point, 2)), 'a list of 3 or more [x, z] points'],
  mirror: [value => ['x', 'z', 'xz'].includes(value), '"x", "z" or "xz": a mirrored copy across x = 0, z = 0 or both'],
  repeat: [value => Number.isInteger(value?.count) && value.count > 0 && numbers(value.step, 3) && !unknown(value, ['count', 'step']).length, '{ "count": 4, "step": [x, y, z] }: copies, each one step on from the last'],
  openings: [value => Array.isArray(value) && value.every(opening => ['at', 'width', 'height'].every(field => Number.isFinite(opening?.[field]) && opening[field] >= 0) && (opening.sill === undefined || opening.sill >= 0) && !unknown(opening, ['at', 'width', 'height', 'sill']).length), 'a list of { "at", "width", "height", "sill" } in metres: "at" is the middle of the opening along the wall, and a door has no sill'],
  recess: [value => isObject(value) && (TYPES.outline[0](value.points) || (Number.isFinite(value.radius) && value.radius > 0 && (value.sides === undefined || (Number.isInteger(value.sides) && value.sides >= 3)))) && ['depth', 'inset'].every(field => value[field] === undefined || value[field] > 0) && (value.steps === undefined || TYPES.count[0](value.steps)) && (value.at === undefined || numbers(value.at, 2)) && !unknown(value, ['sides', 'radius', 'points', 'depth', 'steps', 'inset', 'at']).length, '{ "sides": 8, "radius": 3 } or { "points": [[x, z], ...] }, with "depth", "steps", "inset" and "at" [x, z] if wanted'],
  id: [value => typeof value === 'string' && /^[A-Za-z][\w-]*$/.test(value), 'the id of another object'],
  angle: [value => Number.isFinite(value) && value >= 0 && value <= 180, 'an angle in degrees from 0 to 180'],
  pose: [value => Object.hasOwn(POSES, value), `one of ${Object.keys(POSES).join(', ')}`],
  joints: [value => isObject(value) && Object.entries(value).every(([name, angles]) => Object.hasOwn(JOINTS, name) && (Number.isFinite(angles) || (Array.isArray(angles) && angles.length <= JOINTS[name] && angles.every(Number.isFinite)))), `angles in degrees by joint: ${Object.keys(JOINTS).join(', ')}`],
}
const COMMON = { position: 'vector', rotation: 'vector', shade: 'grey', checker: 'boolean', repeat: 'repeat', mirror: 'mirror', each: 'boolean' }

// What a panel of a split screen takes, its own or from the scene its "from" names: one camera's
// view of a set of its own, laid into its box of the frame.
const PANEL_FIELDS = ['camera', 'cameras', 'objects', 'light', 'checker']

// Reads a .scene.json file and the file its "from" names, if any, and the file each panel's "from"
// names, and picks the camera, or each panel's. Returns { scene, problems }.
export function loadScene(file) {
  let scene
  try {
    scene = JSON.parse(readFileSync(file, 'utf8'))
  }
  catch (error) {
    return { scene: null, problems: [`not valid JSON: ${error.message}`] }
  }
  if (scene?.from !== undefined) {
    const { base, problem } = readFrom(file, scene.from)
    if (problem) return { scene, problems: [problem] }
    const { from, ...own } = scene
    scene = { ...base, ...own }
  }
  // A panel's "from" gives its set and camera; the panel's own fields go over them.
  if (Array.isArray(scene?.panels)) {
    const problems = []
    scene = {
      ...scene,
      panels: scene.panels.map((panel, index) => {
        if (!isObject(panel) || panel.from === undefined) return panel
        const { base, problem } = readFrom(file, panel.from)
        if (problem) problems.push(`panel ${index + 1}: ${problem}`)
        else if (base?.panels !== undefined) problems.push(`panel ${index + 1}: ${basename(String(panel.from))} has panels of its own; a panel's "from" names one set`)
        const { from, ...own } = panel
        return { ...Object.fromEntries(PANEL_FIELDS.filter(field => base?.[field] !== undefined).map(field => [field, base[field]])), ...own }
      }),
    }
    if (problems.length) return { scene, problems }
  }
  const problems = checkScene(scene)
  if (problems.length) return { scene, problems }
  if (scene.panels) return { scene: { ...scene, panels: scene.panels.map(panel => ({ ...panel, camera: cameraOf(panel) })) }, problems }
  return { scene: { ...scene, camera: cameraOf(scene) }, problems }
}

// The scene a "from" names, in the same folder as file and one file deep: { base } or { problem }.
function readFrom(file, from) {
  const baseFile = resolve(dirname(file), String(from))
  if (typeof from !== 'string' || dirname(baseFile) !== dirname(file) || !existsSync(baseFile)) return { problem: `"from" names a .json file in the same folder; there is no ${from}` }
  let base
  try {
    base = JSON.parse(readFileSync(baseFile, 'utf8'))
  }
  catch (error) {
    return { problem: `${basename(baseFile)}, named by "from", is not valid JSON: ${error.message}` }
  }
  if (base?.from !== undefined) return { problem: `${basename(baseFile)} has a "from" of its own; "from" goes one file deep` }
  return { base }
}

// One panel of a split screen as a scene of its own, at its box's size: its camera and set, and the
// frame's light and checker unless it has its own.
export function panelScene(scene, panel) {
  const size = numbers(panel?.box, 4) ? panel.box.slice(2) : [1, 1]
  const inner = { size, ...Object.fromEntries(PANEL_FIELDS.filter(field => panel?.[field] !== undefined).map(field => [field, panel[field]])) }
  for (const field of ['light', 'checker']) {
    if (inner[field] === undefined && scene[field] !== undefined) inner[field] = scene[field]
  }
  return inner
}

// The camera as position, lookAt and lens or fov: a preset by name, "at" [x, z] with an "eye"
// height, or a position. A camera that frames an object stays as it is: the page that draws the
// scene measures the object and places it (camera.mjs).
function cameraOf(scene) {
  const camera = typeof scene.camera === 'string' ? scene.cameras[scene.camera] : scene.camera
  if (camera.frame !== undefined) return { ...camera }
  const position = camera.position ?? [camera.at[0], camera.eye ?? 1.6, camera.at[1]]
  return { position, lookAt: camera.lookAt, lens: camera.lens ?? (camera.fov ? undefined : 28), fov: camera.fov }
}

// What is wrong with a scene, as lines. Every field is checked against the format, so a colour, a
// texture or a model file is an unknown field, and a light has no colour to give.
export function checkScene(scene) {
  if (isObject(scene) && scene.panels !== undefined) return checkPanels(scene)
  const problems = []
  for (const field of unknown(scene, ['size', 'camera', 'cameras', 'checker', 'light', 'objects', 'flat', 'from'])) problems.push(`"${field}" is not a scene field; a blockout is grey shapes in white light`)
  if (!numbers(scene?.size, 2) || !scene.size.every(side => Number.isInteger(side) && side > 0)) problems.push('"size" must be [width, height] in whole pixels')
  problems.push(...checkCameras(scene))
  const checker = scene?.checker
  if (checker !== undefined && checker !== false && checker !== 'floor' && !TYPES.length[0](checker)
    && !(isObject(checker) && (checker.size === undefined || TYPES.length[0](checker.size)) && (checker.greys === undefined || (Array.isArray(checker.greys) && checker.greys.length === 2 && checker.greys.every(TYPES.grey[0]))) && !unknown(checker, ['size', 'greys']).length)) {
    problems.push('"checker" is the square size in metres, { "size": 0.5, "greys": [0.32, 0.5] } with greys from 0 to 1, "floor" for the plain look, or false')
  }
  problems.push(...checkLight(scene?.light))
  if (!Array.isArray(scene?.objects) || !scene.objects.length) {
    problems.push('"objects" must list the shapes in the scene')
    return problems
  }
  const ids = new Set()
  const shapes = new Map(scene.objects.map(object => [object?.id, object?.shape]))
  for (const [index, object] of scene.objects.entries()) {
    const name = typeof object?.id === 'string' && object.id ? `#${object.id}` : `object ${index + 1}`
    const say = line => problems.push(`${name}: ${line}`)
    if (!/^[A-Za-z][\w-]*$/.test(object?.id ?? '')) say('"id" is a short name such as "laptop", starting with a letter')
    else if (ids.has(object.id)) say('the id is used twice')
    ids.add(object?.id)
    if (typeof object?.label !== 'string' || !object.label.trim()) say('no "label"; say what goes there')
    const spec = SHAPES[object?.shape]
    if (!spec || !Object.hasOwn(SHAPES, object.shape)) {
      say(`"shape" is one of ${Object.keys(SHAPES).join(', ')}`)
      continue
    }
    const fields = { ...COMMON, ...spec.fields }
    if (spec.size && (object.size !== undefined || !spec.default) && !(numbers(object.size, spec.size) && object.size.every(side => side > 0))) say(`a ${object.shape} takes "size" as ${spec.size} positive numbers`)
    for (const field of spec.needs ?? []) {
      if (object[field] === undefined) say(`a ${object.shape} needs "${field}"`)
    }
    for (const [field, type] of Object.entries(fields)) {
      if (object[field] !== undefined && !TYPES[type][0](object[field])) say(`"${field}" is ${TYPES[type][1]}`)
    }
    for (const field of Object.keys(object)) {
      if (!['id', 'label', 'shape'].includes(field) && !(field === 'size' && spec.size) && !Object.hasOwn(fields, field)) say(`"${field}" is not a field of a ${object.shape}; a blockout is grey shapes only`)
    }
    if (object.shape === 'wall' && !problems.some(line => line.startsWith(`${name}:`))) problems.push(...checkOpenings(object).map(line => `${name}: ${line}`))
    if (object.hand !== undefined && shapes.get(object.hand) !== 'mannequin') say(`"hand" names the mannequin that holds it; there is no mannequin "${object.hand}"`)
    if (object.hand !== undefined && (object.repeat || object.mirror)) say('a phone in a hand has no copies: take out "repeat" and "mirror"')
  }
  problems.push(...checkFlat(scene, ids))
  for (const [name, camera] of [...Object.entries(isObject(scene.cameras) ? scene.cameras : {}).map(([key, value]) => [`camera "${key}"`, value]), ['"camera"', scene.camera]]) {
    if (isObject(camera) && camera.frame !== undefined && !shapes.has(camera.frame)) problems.push(`${name} frames "${camera.frame}", which is no object's id`)
  }
  return problems
}

// A split screen, picture in picture or any frame of several views: "panels" lists each view, a box
// of the frame in pixels with a camera and a set of its own, later panels over earlier ones. Each panel
// is checked as a scene at its box's size, and an id names one region in the whole frame.
function checkPanels(scene) {
  const problems = []
  for (const field of unknown(scene, ['size', 'panels', 'flat', 'checker', 'light', 'from'])) {
    problems.push(PANEL_FIELDS.includes(field) ? `"${field}" goes in each panel when the scene has "panels"` : `"${field}" is not a scene field; a blockout is grey shapes in white light`)
  }
  const sized = numbers(scene.size, 2) && scene.size.every(side => Number.isInteger(side) && side > 0)
  if (!sized) problems.push('"size" must be [width, height] in whole pixels')
  if (!Array.isArray(scene.panels) || !scene.panels.length) {
    problems.push('"panels" lists the views of the frame: { "box": [x, y, width, height], "camera", "objects" }, a box in pixels each')
    return problems
  }
  const owners = new Map()
  for (const [index, panel] of scene.panels.entries()) {
    const name = `panel ${index + 1}`
    if (!isObject(panel)) {
      problems.push(`${name} is { "box": [x, y, width, height], "camera", "objects" }`)
      continue
    }
    for (const field of unknown(panel, ['box', 'from', ...PANEL_FIELDS])) problems.push(`${name}: "${field}" is not a field of a panel; it takes "box", "camera", "cameras", "objects", "light", "checker" and "from"`)
    const [x, y, w, h] = numbers(panel.box, 4) ? panel.box : []
    if (!numbers(panel.box, 4) || !panel.box.every(Number.isInteger) || w <= 0 || h <= 0 || x < 0 || y < 0 || (sized && (x + w > scene.size[0] || y + h > scene.size[1]))) problems.push(`${name}: "box" is [x, y, width, height] in whole pixels, inside the frame`)
    problems.push(...checkScene(panelScene(scene, panel)).filter(line => !line.startsWith('"size"')).map(line => `${name}: ${line}`))
    for (const object of Array.isArray(panel.objects) ? panel.objects : []) {
      if (typeof object?.id !== 'string') continue
      if (owners.has(object.id) && owners.get(object.id) !== index) problems.push(`${name}: #${object.id}: the id is used in panel ${owners.get(object.id) + 1} too; each id names one region of the frame`)
      else owners.set(object.id, index)
    }
  }
  problems.push(...checkFlat(scene, new Set(owners.keys())))
  return problems
}

// Bands laid flat on the image over the render, such as where a headline or a super goes:
// { "id", "label", "box": [x, y, width, height] } in pixels. Each is a region like an object.
function checkFlat(scene, ids) {
  if (scene.flat === undefined) return []
  if (!Array.isArray(scene.flat)) return ['"flat" is a list of { "id", "label", "box": [x, y, width, height] }: bands laid on the image, in pixels']
  const problems = []
  const [width, height] = numbers(scene.size, 2) ? scene.size : [Infinity, Infinity]
  for (const [index, band] of scene.flat.entries()) {
    const name = typeof band?.id === 'string' && band.id ? `#${band.id}` : `flat band ${index + 1}`
    if (!/^[A-Za-z][\w-]*$/.test(band?.id ?? '')) problems.push(`${name}: "id" is a short name such as "super", starting with a letter`)
    else if (ids.has(band.id)) problems.push(`${name}: the id is used twice`)
    ids.add(band?.id)
    if (typeof band?.label !== 'string' || !band.label.trim()) problems.push(`${name}: no "label"; say what goes there`)
    const [x, y, w, h] = numbers(band?.box, 4) ? band.box : []
    if (!numbers(band?.box, 4) || w <= 0 || h <= 0 || x < 0 || y < 0 || x + w > width || y + h > height) problems.push(`${name}: "box" is [x, y, width, height] in pixels, inside the image`)
    for (const field of unknown(band, ['id', 'label', 'box'])) problems.push(`${name}: "${field}" is not a field of a flat band`)
  }
  return problems
}

function checkCameras(scene) {
  const problems = []
  const cameras = scene?.cameras ?? {}
  if (!isObject(cameras)) return ['"cameras" names camera presets: { "wide": { ... }, "close": { ... } }']
  const check = (camera, name) => {
    if (!isObject(camera)) return [`${name} is { "at": [x, z], "eye": 1.6, "lookAt": [x, y, z], "lens": 28 }`]
    if (camera.frame !== undefined) return checkFraming(camera, name)
    const lines = unknown(camera, ['position', 'at', 'eye', 'lookAt', 'lens', 'fov']).map(field => `${name}: "${field}" is not a camera field`)
    if (!numbers(camera.lookAt, 3)) lines.push(`${name} needs "lookAt" [x, y, z]`)
    if (!(numbers(camera.position, 3) || (numbers(camera.at, 2) && camera.position === undefined))) lines.push(`${name} needs "at" [x, z] with an "eye" height, or "position" [x, y, z]`)
    if (camera.eye !== undefined && !(Number.isFinite(camera.eye) && camera.position === undefined)) lines.push(`${name}: "eye" is the height of "at" in metres`)
    if (camera.lens !== undefined && !(Number.isFinite(camera.lens) && camera.lens >= 8 && camera.lens <= 600)) lines.push(`${name}: "lens" is the focal length in mm on a full-frame camera, from 8 to 600`)
    if (camera.fov !== undefined && !(Number.isFinite(camera.fov) && camera.fov > 5 && camera.fov < 150)) lines.push(`${name}: "fov" is the vertical field of view in degrees, from 5 to 150`)
    return lines
  }
  for (const [name, camera] of Object.entries(cameras)) problems.push(...check(camera, `camera "${name}"`))
  if (typeof scene?.camera === 'string') {
    if (!Object.hasOwn(cameras, scene.camera)) problems.push(`"camera" names "${scene.camera}", but "cameras" has ${Object.keys(cameras).join(', ') || 'no presets'}`)
  }
  else problems.push(...check(scene?.camera, '"camera"'))
  return problems
}

// A camera that frames an object by its id at a shot size and angle, turned round it from its front.
function checkFraming(camera, name) {
  const lines = unknown(camera, ['frame', 'size', 'angle', 'turn', 'lens']).map(field => `${name}: "${field}" is not a field of a framing camera, { "frame", "size", "angle", "turn", "lens" }`)
  if (typeof camera.frame !== 'string') lines.push(`${name}: "frame" is the id of the object the camera frames`)
  if (camera.size !== undefined && !shotSize(camera.size)) lines.push(`${name}: "size" is a shot size: ${Object.keys(SHOT_SIZES).join(', ')}`)
  if (camera.angle !== undefined && typeof camera.angle !== 'string') lines.push(`${name}: "angle" is words such as "eye level", "high" or "low"`)
  if (camera.turn !== undefined && !Number.isFinite(camera.turn)) lines.push(`${name}: "turn" is degrees round the object from its front, towards its left`)
  if (camera.lens !== undefined && !(Number.isFinite(camera.lens) && camera.lens >= 8 && camera.lens <= 600)) lines.push(`${name}: "lens" is the focal length in mm on a full-frame camera, from 8 to 600`)
  return lines
}

function checkLight(light) {
  if (light === undefined) return []
  if (!isObject(light)) return ['"light" is { "sun", "fill", "points", "sky", "ao", "exposure" }']
  const problems = unknown(light, ['sun', 'fill', 'points', 'sky', 'ao', 'exposure']).map(field => `"light.${field}" is not a light field; lights are white`)
  const sun = light.sun
  if (sun !== undefined && typeof sun !== 'boolean') {
    if (!isObject(sun)) problems.push('"light.sun" is true, false or { "from": [x, y, z], "power": 2 }')
    else {
      problems.push(...unknown(sun, ['from', 'power']).map(field => `"light.sun.${field}" is not a sun field; lights are white`))
      if (sun.from !== undefined && !numbers(sun.from, 3)) problems.push('"light.sun.from" is the direction the sun shines from, [x, y, z]')
      if (sun.power !== undefined && !TYPES.positive[0](sun.power)) problems.push('"light.sun.power" is a number above 0')
    }
  }
  if (light.fill !== undefined && !(Number.isFinite(light.fill) && light.fill >= 0)) problems.push('"light.fill" is the strength of the soft light from everywhere, 0 or more')
  if (light.sky !== undefined && !TYPES.grey[0](light.sky)) problems.push('"light.sky" is the grey seen through openings, from 0 (dark) to 1 (light)')
  if (light.exposure !== undefined && !TYPES.positive[0](light.exposure)) problems.push('"light.exposure" is a number above 0')
  if (light.ao !== undefined && typeof light.ao !== 'boolean') problems.push('"light.ao" is true or false: ambient occlusion, the soft dark in corners')
  if (light.points !== undefined) {
    if (!Array.isArray(light.points)) problems.push('"light.points" is a list of { "position": [x, y, z], "power": 1 }')
    else {
      for (const [index, point] of light.points.entries()) {
        const fields = unknown(point, ['position', 'power'])
        if (!numbers(point?.position, 3) || (point.power !== undefined && !TYPES.positive[0](point.power)) || fields.length) problems.push(`"light.points" ${index + 1} is { "position": [x, y, z], "power": 1 }${fields.length ? `; "${fields[0]}" is not a light field, and lights are white` : ''}`)
      }
    }
  }
  return problems
}

function checkOpenings(wall) {
  const length = Math.hypot(wall.to[0] - wall.from[0], wall.to[1] - wall.from[1])
  const problems = []
  let end = 0
  for (const [index, opening] of [...(wall.openings ?? [])].entries()) {
    const name = `opening ${index + 1}`
    if (opening.at - opening.width / 2 < 0 || opening.at + opening.width / 2 > length) problems.push(`${name} runs past the end of the wall, which is ${length.toFixed(2)} m long`)
    if ((opening.sill ?? 0) + opening.height > wall.height) problems.push(`${name} is taller than the wall`)
  }
  for (const opening of [...(wall.openings ?? [])].sort((a, b) => a.at - b.at)) {
    if (opening.at - opening.width / 2 < end - 1e-6) problems.push('two openings overlap')
    end = opening.at + opening.width / 2
  }
  return problems
}

// The regions of a scene: one per object, holding every copy that "repeat" and "mirror" make, or
// one per copy, named <id>-1, <id>-2 and on, when "each" is true. A split screen's are its panels' in
// turn, each with the number of its panel from 0, then its bands.
export function regionsOf(scene) {
  const flat = (scene.flat ?? []).map(band => ({ id: band.id, label: band.label, flat: band.box }))
  if (scene.panels) return [...scene.panels.flatMap((panel, index) => regionsOf({ objects: panel.objects }).map(region => ({ ...region, panel: index }))), ...flat]
  return [...scene.objects.flatMap((object) => {
    const steps = object.repeat ? Array.from({ length: object.repeat.count }, (_, index) => object.repeat.step.map(step => step * index)) : [[0, 0, 0]]
    const axes = { x: [[1, 1, 1], [-1, 1, 1]], z: [[1, 1, 1], [1, 1, -1]], xz: [[1, 1, 1], [-1, 1, 1], [1, 1, -1], [-1, 1, -1]] }
    const mirrors = axes[object.mirror] ?? [[1, 1, 1]]
    const copies = steps.flatMap(offset => mirrors.map(mirror => ({ offset, mirror })))
    if (!object.each || copies.length === 1) return [{ id: object.id, label: object.label, object, copies }]
    return copies.map((copy, index) => ({ id: `${object.id}-${index + 1}`, label: object.label, object, copies: [copy], of: object.id }))
  }), ...flat]
}

function threeRoot() {
  const root = join(THREE_DIR, 'node_modules/three')
  if (!existsSync(join(root, 'build/three.module.js'))) {
    console.error(`Installing Three.js ${THREE_VERSION} once into ${THREE_DIR}`)
    mkdirSync(THREE_DIR, { recursive: true })
    execSync(`npm init -y && npm i three@${THREE_VERSION}`, { cwd: THREE_DIR, stdio: ['ignore', 2, 2] })
  }
  return root
}

// Every module the page imports, as data: URLs by name: three, the add-ons it needs, and this skill's
// scene modules from entries on. A module's relative imports are renamed to the names in the map.
// minified takes Three.js's minified build, half the size, for a page that carries it, as a studio round.
export function importMap(entries = ['draw.mjs'], { minified = false } = {}) {
  const root = threeRoot()
  const dataUrl = text => `data:text/javascript;base64,${Buffer.from(text).toString('base64')}`
  const imports = { three: dataUrl(readFileSync(join(root, `build/three.module${minified ? '.min' : ''}.js`), 'utf8')) }
  const nameOf = file => file.startsWith(SCENE_DIR) ? `blockout/${relative(SCENE_DIR, file)}` : `three-addons/${relative(join(root, 'examples/jsm'), file)}`
  const visit = (file) => {
    const name = nameOf(file)
    if (imports[name]) return name
    imports[name] = 'loading'
    const text = readFileSync(file, 'utf8')
      .replace(/(from\s*|import\s*)(['"])(\.{1,2}\/[^'"]+)\2/g, (all, keyword, quote, path) => `${keyword}${quote}${visit(resolve(dirname(file), path))}${quote}`)
      .replace(/(from\s*)(['"])three-addons\/([^'"]+)\2/g, (all, keyword, quote, rest) => `${keyword}${quote}${visit(join(root, 'examples/jsm', rest))}${quote}`)
    imports[name] = dataUrl(text)
    return name
  }
  for (const entry of entries) visit(join(SCENE_DIR, entry))
  return { imports }
}

// Draws a loaded scene from its camera and returns it as a blockout SVG: the render as one image,
// then one region per object, whose shape is the part of it the camera sees, and each flat band,
// dashed. Shapes never overlap, so a pin always lands on the object in front. An object the camera
// does not see has no region and gives a warning: a shot of a shared room leaves some of it out.
// A scene with panels is drawn a panel at a time, each from its own camera into its box, later
// panels over earlier ones, on a white frame that shows between them; its bands lie over them all.
// screens lays a real screenshot on devices by object id; clear and keepOff keep the labels off
// marks drawn over the image and off regions, as drawScene says. Also returns camera, the view it
// was drawn from, or for panels cameras, each panel's, and labels, each label's box by region id.
export async function sceneToSvg(browser, scene, { screens = {}, clear = null, keepOff = [] } = {}) {
  const [width, height] = scene.size
  const label = { size: Math.max(16, Math.round(width / 56)), family: 'system-ui, sans-serif' }
  label.halo = Math.round(label.size / 4)
  const corners = ([x, y, w, h]) => [x, y, x + w, y + h]
  const bands = scene.panels ? (scene.flat ?? []).map(band => corners(band.box)) : []
  // Each view: the scene it draws, where its box sits in the frame, and what lies over it there.
  const views = scene.panels
    ? scene.panels.map((panel, index) => {
        const [x, y, w, h] = panel.box
        const cover = [...scene.panels.slice(index + 1).map(other => corners(other.box)), ...bands]
          .map(([left, top, right, bottom]) => [left - x, top - y, right - x, bottom - y])
          .filter(([left, top, right, bottom]) => right > 0 && bottom > 0 && left < w && top < h)
        return { scene: panelScene(scene, panel), regions: regionsOf({ objects: panel.objects }), at: [x, y], name: `panel ${index + 1}: `, cover }
      })
    : [{ scene, regions: regionsOf(scene), at: [0, 0], name: '', cover: [] }]
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
  const requests = []
  await context.route(url => !/^(data|blob|about):/.test(url.href), (route) => {
    requests.push(route.request().url())
    return route.abort()
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setContent(`<!doctype html><html><body style="margin:0"><script type="importmap">${JSON.stringify(importMap()).replace(/</g, '\\u003c')}</script>
<script type="module">import { drawScene } from 'blockout/draw.mjs'; window.drawScene = drawScene;</script></body></html>`)
  const drawnViews = []
  try {
    await page.waitForFunction(() => window.drawScene, null, { timeout: 30000 })
    for (const view of views) {
      // The marks to keep off, in the view's own pixels.
      const [x, y] = view.at
      const local = clear && (x || y) ? { boxes: (clear.boxes ?? []).map(([left, top, right, bottom]) => [left - x, top - y, right - x, bottom - y]), lines: (clear.lines ?? []).map(line => line.map(([px, py]) => [px - x, py - y])) } : clear
      drawnViews.push(await page.evaluate(input => window.drawScene(input), { scene: view.scene, regions: view.regions, block: BLOCK, label, screens, clear: local, keepOff, cover: view.cover }))
    }
  }
  catch (error) {
    drawnViews.push({ error: errors[0] ?? error.message.split('\n')[0] })
  }
  await context.close()
  const failed = drawnViews.findIndex(drawn => drawn.error)
  if (failed >= 0) return { problems: [`${views[failed].name}Three.js could not draw the scene: ${drawnViews[failed].error}`], warnings: [] }
  const problems = requests.map(url => `network: ${url}`)
  const warnings = []
  const entries = []
  for (const [index, view] of views.entries()) {
    const drawn = drawnViews[index]
    const { regions, name } = view
    if (drawn.coloured) problems.push(`${name}the render has ${drawn.coloured} pixels in colour; a blockout is grey`)
    const seen = new Set(regions.filter((region, at) => drawn.regions[at].d).map(region => region.of ?? region.id))
    // An object out of frame, or in frame but mostly behind another; a screen seen edge-on. Copies of
    // one object, each a region, may hide each other.
    const behind = new Map(drawn.hidden.filter(entry => entry.by && regions.find(region => region.id === entry.id && !region.of)).map(entry => [entry.id, entry]))
    const listed = [...view.scene.objects, ...(scene.panels ? [] : scene.flat ?? [])]
    warnings.push(...listed.filter(object => !seen.has(object.id)).map(object => behind.has(object.id)
      ? `${name}#${object.id}: it is in frame but hidden behind #${behind.get(object.id).by}; move one of them, or turn the camera with "turn"`
      : `${name}#${object.id}: the camera does not see it, so it has no region in this shot`))
    for (const { id, share, by } of behind.values()) {
      if (seen.has(id) && share >= 0.5) warnings.push(`${name}#${id}: ${Math.round(share * 100)}% of it is hidden behind #${by}; move one of them, or turn the camera with "turn"`)
    }
    // A device seen edge-on shows as a sliver; one with a real screenshot must also face the camera.
    for (const { id, degrees } of drawn.turned) {
      if (!seen.has(id)) continue
      if (degrees >= 65 && degrees <= 115) warnings.push(`${name}#${id}: it is turned ${degrees}° from the camera, so it shows as a sliver; turn its screen towards the camera`)
      else if (degrees > 115 && screens[id]) warnings.push(`${name}#${id}: its real screen faces away from the camera; turn it towards the camera`)
    }
    for (const id of drawn.inside) warnings.push(`${name}the camera stands inside #${id}, so it sees through it; move the camera, or turn it round its subject with "turn"`)
    if (!seen.size) problems.push(`${name}the camera sees none of the objects; turn it towards them`)
    // Back to front, as an SVG layers: the room (planes, walls, ceilings) first, then the farthest
    // object first; a later panel's over an earlier one's. Each moved from its panel to the frame.
    const [x, y] = view.at
    const move = point => [point[0] + x, point[1] + y]
    entries.push(...regions.map((region, at) => ({ region, ...drawn.regions[at] }))
      .filter(entry => entry.d)
      .sort((a, b) => b.back - a.back || b.distance - a.distance)
      .map(entry => !x && !y ? entry : {
        ...entry,
        d: entry.d.replace(/M(-?[\d.]+) (-?[\d.]+)/g, (all, px, py) => `M${Number(px) + x} ${Number(py) + y}`),
        anchor: entry.anchor && move(entry.anchor),
        box: entry.box && [entry.box[0] + x, entry.box[1] + y, entry.box[2] + x, entry.box[3] + y],
        leader: entry.leader?.map(move),
      }))
  }
  // A split screen's bands lie over every panel, each its label in its middle.
  for (const band of scene.panels ? scene.flat ?? [] : []) {
    const [x, y, w, h] = band.box
    entries.push({ region: { id: band.id, label: band.label, flat: band.box }, d: `M${x} ${y}h${w}v${h}h${-w}z`, anchor: [Math.round(x + w / 2), Math.round(y + h / 2)] })
  }
  const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
  // A label moved off its region has a leader: a thin line in the labels' grey and halo to a dot on
  // the region, named by data-region. Leaders lie under every label, so a label's halo hides a leader
  // that must pass behind it. Clicks go through them, and the clean PNG hides them with the labels.
  const line = Math.max(1.5, Math.round(label.size / 6) / 2)
  const leaders = entries.filter(entry => entry.leader).map(({ region, leader: [from, to] }) => {
    const d = `M${from[0]} ${from[1]}L${to[0]} ${to[1]}`
    const own = `class="leader" data-region="${region.id}" pointer-events="none"`
    return `  <path ${own} d="${d}" fill="none" stroke="#ffffff" stroke-width="${line + label.halo}" stroke-linecap="round"/>
  <path ${own} d="${d}" fill="none" stroke="#333333" stroke-width="${line}"/>
  <circle ${own} cx="${to[0]}" cy="${to[1]}" r="${line * 2}" fill="#333333" stroke="#ffffff" stroke-width="${label.halo / 2}" paint-order="stroke"/>
`
  })
  // A flat band shows as a dashed outline for people; the clean PNG hides it with the labels.
  const band = region => region.flat ? `\n    <rect class="band" x="${region.flat[0]}" y="${region.flat[1]}" width="${region.flat[2]}" height="${region.flat[3]}" fill="#ffffff" fill-opacity="0.3" stroke="#333333" stroke-width="${line}" stroke-dasharray="${line * 5} ${line * 4}" pointer-events="none"/>` : ''
  const groups = entries.map(({ region, d, anchor }) => `  <g id="${region.id}">
    <path d="${d}" fill="#808080" fill-opacity="0"/>${band(region)}
    <text x="${anchor[0]}" y="${anchor[1]}" text-anchor="middle" dominant-baseline="middle" stroke="#ffffff" stroke-width="${label.halo}" stroke-linejoin="round" paint-order="stroke">${escape(region.label)}</text>
  </g>`)
  const images = views.map((view, index) => `  <image class="render" href="${drawnViews[index].image}"${scene.panels ? ` x="${view.at[0]}" y="${view.at[1]}"` : ''} width="${view.scene.size[0]}" height="${view.scene.size[1]}"/>`)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="${label.family}" font-size="${label.size}" fill="#333333">
${scene.panels ? `  <rect width="${width}" height="${height}" fill="#ffffff"/>\n` : ''}${images.join('\n')}
${leaders.join('')}${groups.join('\n')}
</svg>
`
  const labels = Object.fromEntries(entries.filter(entry => entry.box).map(entry => [entry.region.id, entry.box]))
  const ms = { render: drawnViews.reduce((sum, drawn) => sum + drawn.ms.render, 0), regions: drawnViews.reduce((sum, drawn) => sum + drawn.ms.regions, 0) }
  if (scene.panels) return { svg, problems, warnings, ms, camera: null, cameras: drawnViews.map(drawn => drawn.camera), labels }
  return { svg, problems, warnings, ms, camera: drawnViews[0].camera, labels }
}
