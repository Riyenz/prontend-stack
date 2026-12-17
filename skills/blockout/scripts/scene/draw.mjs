import * as THREE from 'three'
import { EffectComposer } from 'three-addons/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three-addons/postprocessing/GTAOPass.js'
import { OutputPass } from 'three-addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three-addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three-addons/postprocessing/UnrealBloomPass.js'
import { nearestOnBox, placeLabels } from './labels.mjs'
import { build } from './parts.mjs'
import { framing } from './camera.mjs'
import { ARCHITECTURE, FURNITURE, PLAIN, SUBJECTS } from './spec.mjs'

const radians = THREE.MathUtils.degToRad

// GTAOPass draws its denoise noise from Math.random. A fixed seed gives a scene the same pixels in
// every render, so verify.mjs finds no change in a scene that did not change.
function seeded(make) {
  const random = Math.random
  let state = 1
  Math.random = () => (state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 2 ** 32
  try {
    return make()
  }
  finally {
    Math.random = random
  }
}

// Runs in the page. Builds a checked scene into a Three.js world: each region's object in its grey,
// placed and copied, a phone moved into the hand that holds it, a real screenshot laid on each
// device's screen named in screens ({ object id: image URL }), the camera, and white lights. Shared by
// drawScene, the one render a build makes, and live.mjs, the studio's camera that moves.
// regions: [{ id, label, object, copies: [{ offset, mirror }] }] or { flat } for a band laid on the
// image, from scene.mjs. Returns { world, camera, view, groups, reach, bulbs }: view is the camera as
// { position, lookAt, lens or fov }, with a framing camera worked out.
export async function buildWorld({ scene, regions, screens = {} }) {
  const [width, height] = scene.size
  const light = scene.light ?? {}
  const world = new THREE.Scene()
  // What shows through openings and past the edges: a light sky outdoors, a dark one in a room lit
  // without a sun.
  const sun = light.sun ?? !scene.light
  const sky = light.sky ?? (sun ? 0.85 : 0.08)
  world.background = new THREE.Color(sky, sky, sky)

  const checker = checkerOf(scene.checker)
  const held = new Set(regions.map(region => region.object?.hand).filter(Boolean))
  const groups = regions.map((region, index) => {
    const { object } = region
    if (region.flat) return null
    const material = materialFor(object, checker, index)
    const group = new THREE.Group()
    for (const copy of region.copies) {
      const mirror = new THREE.Group()
      mirror.scale.set(...copy.mirror)
      const placed = build(held.has(object.id) ? { ...object, holds: true } : object, material)
      const [x, y, z] = object.position ?? [0, 0, 0]
      placed.position.set(x + copy.offset[0], y + copy.offset[1], z + copy.offset[2])
      placed.rotation.set(...(object.rotation ?? [0, 0, 0]).map(radians))
      mirror.add(placed)
      group.add(mirror)
    }
    group.traverse((child) => {
      if (!child.isMesh) return
      child.castShadow = !child.userData.noShadow && object.shape !== 'plane'
      child.receiveShadow = true
    })
    world.add(group)
    return group
  })
  world.updateMatrixWorld(true)
  // A phone held in a hand sits where the hand holds it; its own position and rotation turn it there.
  regions.forEach((region, index) => {
    const hand = region.object?.hand
    if (!hand) return
    const holder = groups[regions.findIndex(other => other.object?.id === hand)]
    let anchor = null
    holder?.traverse((child) => {
      if (child.name === 'right-hand') anchor = child
    })
    if (!anchor) return
    const { object } = region
    const local = new THREE.Matrix4().compose(new THREE.Vector3(...(object.position ?? [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(object.rotation ?? [0, 0, 0]).map(radians))), new THREE.Vector3(1, 1, 1))
    const placed = groups[index].children[0].children[0]
    anchor.matrixWorld.clone().multiply(local).decompose(placed.position, placed.quaternion, placed.scale)
  })
  world.updateMatrixWorld(true)
  await Promise.all(Object.entries(screens).map(async ([id, src]) => {
    const image = await loadImage(src)
    regions.forEach((region, index) => {
      if (region.object?.id !== id || !groups[index]) return
      groups[index].traverse((child) => {
        if (child.userData.screen) child.material = screenMaterial(image, child.userData.screen)
      })
    })
  }))

  // The room's size bounds the reach of the sun's shadow and of the ambient occlusion.
  const solid = groups.map((group, index) => group && regions[index].object.shape !== 'plane' ? group : null).filter(Boolean)
  const bounds = new THREE.Box3()
  for (const group of solid.length ? solid : groups.filter(Boolean)) bounds.expandByObject(group)
  const radius = Math.max(0.5, bounds.getBoundingSphere(new THREE.Sphere()).radius)

  const view = scene.camera.frame ? framed(scene, regions, groups) : scene.camera
  const camera = new THREE.PerspectiveCamera(50, width / height, 0.02, 500)
  aim(camera, view)
  // They reach as far round what the camera looks at as the shot needs, a whole room in a wide shot
  // and a few metres in a close one, so a long street behind a close shot keeps its shadows sharp.
  const target = new THREE.Vector3(...view.lookAt)
  const reach = Math.min(radius, Math.max(2, camera.position.distanceTo(target) * 4))

  // White light only: a hemisphere fill, a sun, invisible point lights and the bulbs.
  world.add(new THREE.HemisphereLight(0xffffff, 0x808080, light.fill ?? (scene.light ? 0.5 : 1.2)))
  if (sun) {
    const toCamera = camera.position.clone().sub(target).setY(0).normalize()
    const side = new THREE.Vector3().crossVectors(toCamera, new THREE.Vector3(0, 1, 0))
    const from = sun.from ? new THREE.Vector3(...sun.from).normalize() : toCamera.add(side).add(new THREE.Vector3(0, 2, 0)).normalize()
    const key = new THREE.DirectionalLight(0xffffff, sun.power ?? 2.2)
    key.position.copy(target).addScaledVector(from, reach * 3)
    key.target.position.copy(target)
    key.castShadow = true
    key.shadow.mapSize.set(4096, 4096)
    Object.assign(key.shadow.camera, { left: -reach * 1.4, right: reach * 1.4, top: reach * 1.4, bottom: -reach * 1.4, near: 0.01, far: reach * 8 })
    key.shadow.camera.updateProjectionMatrix()
    key.shadow.normalBias = 0.02
    key.shadow.radius = 2
    world.add(key, key.target)
  }
  const points = (light.points ?? []).map((point) => {
    const lamp = new THREE.PointLight(0xffffff, 40 * (point.power ?? 1), 0, 2)
    lamp.position.set(...point.position)
    world.add(lamp)
    return lamp
  })
  const bulbs = []
  for (const group of groups.filter(Boolean)) group.traverse(child => bulbs.push(...(child.userData.lights ?? [])))
  for (const lamp of [...points, ...bulbs]) {
    lamp.castShadow = true
    lamp.shadow.mapSize.set(1024, 1024)
    lamp.shadow.camera.near = 0.05
    lamp.shadow.camera.far = radius * 4
    lamp.shadow.bias = -0.0008
    lamp.shadow.normalBias = 0.02
    lamp.shadow.radius = 3
  }
  return { world, camera, view, groups, reach, bulbs }
}

// Points a camera as a view { position, lookAt, lens or fov } says, on a full-frame camera.
export function aim(camera, view) {
  camera.filmGauge = 36
  if (view.lens) camera.setFocalLength(view.lens)
  else camera.fov = view.fov ?? 35
  camera.position.set(...view.position)
  camera.lookAt(...view.lookAt)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}

// A renderer as the blockout draws with it: soft shadows and filmic tone mapping at the scene's exposure.
export function makeRenderer(canvas, scene, options = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, ...options })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = scene.light?.exposure ?? 1
  return renderer
}

// The passes over a built world at a size: the render, ambient occlusion unless the light turns it
// off, a glow round bulbs, and the output.
export function makeComposer(renderer, { world, camera, reach, bulbs }, [width, height], light = {}) {
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 }))
  composer.addPass(new RenderPass(world, camera))
  if (light.ao !== false) {
    const occlusion = seeded(() => new GTAOPass(world, camera, width, height))
    occlusion.updateGtaoMaterial({ radius: Math.min(1.5, Math.max(0.06, reach * 0.12)), distanceExponent: 1, thickness: 1, scale: 1.8, samples: 16 })
    occlusion.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 })
    composer.addPass(occlusion)
  }
  if (bulbs.length) composer.addPass(new UnrealBloomPass(new THREE.Vector2(width, height), 0.35, 0.5, 2))
  composer.addPass(new OutputPass())
  return composer
}

// The camera of a scene whose camera frames an object: the object measured in the world, then
// camera.mjs's framing at the camera's size and angle.
function framed(scene, regions, groups) {
  const { frame, size, angle, turn, lens } = scene.camera
  const index = regions.findIndex(region => region.object?.id === frame)
  const group = groups[index]
  const placed = group.children[0].children[0]
  const box = new THREE.Box3().setFromObject(group)
  const turned = (vector, node) => vector.applyQuaternion(node.getWorldQuaternion(new THREE.Quaternion())).toArray()
  let subject
  if (regions[index].object.shape === 'mannequin') {
    const at = placed.getWorldPosition(new THREE.Vector3())
    subject = { person: true, box: { min: box.min.toArray(), max: box.max.toArray() }, top: box.max.y, height: regions[index].object.height ?? 1.75, axis: [at.x, at.z], front: turned(new THREE.Vector3(0, 0, 1), placed), up: turned(new THREE.Vector3(0, 1, 0), placed) }
  }
  else {
    let face = placed
    group.traverse((child) => {
      if (child.userData.screen && face === placed) face = child
    })
    subject = { person: false, box: { min: box.min.toArray(), max: box.max.toArray() }, front: turned(new THREE.Vector3(0, 0, 1), face), up: turned(new THREE.Vector3(0, 1, 0), face) }
  }
  return framing({ subject, size, angle, turn, lens, aspect: scene.size[0] / scene.size[1] })
}

function loadImage(src) {
  return new Promise((done, fail) => {
    const image = new Image()
    image.onload = () => done(image)
    image.onerror = () => fail(new Error(`a screen image did not load: ${String(src).slice(0, 60)}`))
    image.src = src
  })
}

// The plain look's greys: the floor mid grey, walls and ceilings light, a person lightest and a device
// dark, so each reads against the room; the rest a step darker than the walls, in three greys that
// take turns down the object list, so neighbours differ.
function plainShade(shape, index) {
  const shades = { plane: 0.72, wall: index % 2 ? 0.84 : 0.9, ceiling: 0.92, mannequin: 0.96, phone: 0.28, laptop: 0.4, bulb: 0.95 }
  return shades[shape] ?? [0.62, 0.7, 0.54][index % 3]
}

// A real screenshot on a screen face, unlit and untouched by tone mapping, so it reads as it is:
// scaled to fill the face, cut at the sides or the bottom, and kept from its top.
function screenMaterial(image, [width, height]) {
  const texture = new THREE.Texture(image)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  const imageRatio = image.naturalWidth / image.naturalHeight
  const faceRatio = width / height
  if (imageRatio > faceRatio) {
    texture.repeat.set(faceRatio / imageRatio, 1)
    texture.offset.set((1 - texture.repeat.x) / 2, 0)
  }
  else {
    texture.repeat.set(1, imageRatio / faceRatio)
    texture.offset.set(0, 1 - texture.repeat.y)
  }
  texture.needsUpdate = true
  return new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
}

// Runs in the page. Draws a checked scene from its camera: every surface in a world-space checker of
// two greys, lit by white lights with soft shadows, ambient occlusion and tone mapping, each device
// named in screens showing its screenshot. Then draws it once more with each region in a flat colour
// that is its number, and reads which region owns each block of pixels; a flat band owns its box. label:
// the labels' { size, family, halo }, as the SVG draws them: font size, font family and halo width in
// pixels. clear: { boxes: [[left, top, right, bottom]], lines: [[[x, y], ...]] } in pixels, marks
// drawn over the image that the labels keep off. keepOff: region ids that labels keep off, their own
// included, as they do the person. cover: [[left, top, right, bottom]] in pixels, where something
// lies over this drawing, such as a later panel of a split screen: no region owns those pixels and
// no label goes there.
export async function drawScene({ scene, regions, block, label, screens = {}, clear = null, keepOff = [], cover = [] }) {
  const started = performance.now()
  const [width, height] = scene.size
  const canvas = document.createElement('canvas')
  document.body.append(canvas)
  const renderer = makeRenderer(canvas, scene, { preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(width, height)
  const built = await buildWorld({ scene, regions, screens })
  const { world, camera, groups } = built
  makeComposer(renderer, built, [width, height], scene.light ?? {}).render()
  const image = canvas.toDataURL('image/png')
  const drawn = performance.now()

  // The ID pass: region n draws as n in red and green (red the low byte), unlit and unblended.
  const target = new THREE.WebGLRenderTarget(width, height)
  world.background = null
  renderer.toneMapping = THREE.NoToneMapping
  renderer.setClearColor(0x000000, 1)
  groups.forEach((group, index) => {
    if (!group) return
    const number = index + 1
    const flat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB((number % 256) / 255, Math.floor(number / 256) / 255, 0, THREE.LinearSRGBColorSpace) })
    group.traverse((child) => {
      if (child.isMesh) child.material = flat
    })
  })
  renderer.setRenderTarget(target)
  renderer.render(world, camera)
  const pixels = new Uint8Array(width * height * 4)
  renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels)
  // A band laid flat on the image is in front of everything under it; the last band listed is on top.
  const bands = regions.map((region, index) => region.flat ? { number: index + 1, box: region.flat } : null).filter(Boolean).reverse()
  const owner = (x, y) => {
    if (cover.some(([left, top, right, bottom]) => x >= left && x < right && y >= top && y < bottom)) return 0
    const band = bands.find(({ box: [left, top, w, h] }) => x >= left && x < left + w && y >= top && y < top + h)
    if (band) return band.number
    const at = ((height - 1 - y) * width + x) * 4
    return pixels[at] + pixels[at + 1] * 256
  }
  // A real screen is in colour; the rest of a blockout is grey. The render's smoothed edges reach a
  // pixel or two past the screen's own pixels in the ID pass, so those count as the screen too.
  const screened = new Set(regions.map((region, index) => screens[region.object?.id] ? index + 1 : 0).filter(Boolean))
  const near = [[0, 0], [-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, 2], [-2, 2], [2, -2]]
  const onScreen = (x, y) => near.some(([dx, dy]) => x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height && screened.has(owner(x + dx, y + dy)))
  const coloured = screened.size ? countColoured(canvas, onScreen) : countColoured(canvas, () => false)

  // Each region's blocks as rectangles: runs along a row, merged down while the next row has the same run.
  const rects = regions.map(() => [])
  let open = new Map()
  for (let y = 0; y < height; y += block) {
    const tall = Math.min(block, height - y)
    const row = Math.min(height - 1, y + Math.floor(tall / 2))
    const next = new Map()
    let current = 0
    let start = 0
    for (let x = 0; x <= width; x += block) {
      const id = x < width ? owner(Math.min(width - 1, x + block / 2), row) : 0
      if (id === current) continue
      if (current && current <= regions.length) {
        const key = `${current},${start},${Math.min(x, width)}`
        const above = open.get(key)
        if (above) above[3] += tall
        const rect = above ?? [start, y, Math.min(x, width) - start, tall]
        if (!above) rects[current - 1].push(rect)
        next.set(key, rect)
      }
      current = id
      start = x
    }
    open = next
  }

  // Each label sits on its own region, or in the nearest free space with a leader to a dot on it
  // (labels.mjs), off the marks in clear. Each label is measured as the SVG will draw it, with its
  // halo and room round it.
  const columns = Math.ceil(width / block)
  const grid = new Uint16Array(columns * Math.ceil(height / block))
  rects.forEach((list, index) => {
    for (const [x, y, w, h] of list) {
      for (let row = y / block; row < (y + h) / block; row++) grid.fill(index + 1, row * columns + x / block, row * columns + Math.ceil((x + w) / block))
    }
  })
  const sizes = measureLabels(regions.map(region => region.label), label)
  const halo = label.halo / 2
  const placed = placeLabels({
    columns,
    rows: grid.length / columns,
    block,
    width,
    height,
    owner: grid,
    clear: cover.length ? { boxes: [...(clear?.boxes ?? []), ...cover], lines: clear?.lines ?? [] } : clear,
    labels: sizes.map(({ width: w, height: h }, index) => ({ size: [w + 2 * halo + label.size * 0.8, h + 2 * halo + label.size * 0.3], subject: SUBJECTS.has(regions[index].object?.shape) || keepOff.includes(regions[index].id) })),
  })
  const found = rects.map((list, index) => {
    const out = {
      d: list.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}z`).join(''),
      back: ARCHITECTURE.has(regions[index].object?.shape),
      distance: groups[index] ? camera.position.distanceTo(new THREE.Box3().setFromObject(groups[index]).getCenter(new THREE.Vector3())) : -1,
    }
    if (!placed[index]) return out
    const { box, dot } = placed[index]
    const { x, y, width: w, height: h } = sizes[index]
    const middle = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]
    out.anchor = [Math.round(middle[0] - x - w / 2), Math.round(middle[1] - y - h / 2)]
    const textBox = [out.anchor[0] + x - halo, out.anchor[1] + y - halo, out.anchor[0] + x + w + halo, out.anchor[1] + y + h + halo]
    out.box = textBox.map(Math.round)
    if (dot) out.leader = [nearestOnBox(textBox, dot), dot].map(point => point.map(value => Math.round(value * 10) / 10))
    return out
  })
  // A camera inside an object sees its inside or nothing of it.
  const inside = regions.filter((region, index) => groups[index] && !ARCHITECTURE.has(region.object.shape) && new THREE.Box3().setFromObject(groups[index]).containsPoint(camera.position)).map(region => region.id)
  const hidden = hiddenShares(renderer, world, camera, groups, regions, [width, height])
  renderer.dispose()
  return {
    image,
    coloured,
    camera: built.view,
    inside,
    hidden,
    turned: screensTurned(camera, groups, regions),
    ms: { render: Math.round(drawn - started), regions: Math.round(performance.now() - drawn) },
    regions: found,
  }
}

// How much of each object, room parts and furniture aside, is hidden behind others: the ID pass drawn
// small with every object, then with each object alone. [{ id, share, by }]: share from 0 to 1 of the
// object in frame that does not show, by the object in front of most of it. A part on the object,
// inside its box grown by a tenth of its size (10 cm at most), shows as the object: a door on a
// shopfront, a phone in a hand.
function hiddenShares(renderer, world, camera, groups, regions, [width, height]) {
  const [w, h] = [Math.ceil(width / 4), Math.ceil(height / 4)]
  const target = new THREE.WebGLRenderTarget(w, h)
  const pixels = new Uint8Array(w * h * 4)
  const read = () => {
    renderer.setRenderTarget(target)
    renderer.render(world, camera)
    renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels)
    return Uint16Array.from({ length: w * h }, (_, at) => pixels[at * 4] + pixels[at * 4 + 1] * 256)
  }
  const all = read()
  const boxes = groups.map(group => group && new THREE.Box3().setFromObject(group))
  const shares = []
  groups.forEach((group, index) => {
    const shape = regions[index].object?.shape
    if (!group || ARCHITECTURE.has(shape) || FURNITURE.has(shape)) return
    for (const other of groups) if (other) other.visible = other === group
    const alone = read()
    for (const other of groups) if (other) other.visible = true
    const number = index + 1
    const reach = boxes[index].clone().expandByScalar(Math.min(0.1, Math.max(...boxes[index].getSize(new THREE.Vector3()).toArray()) / 10))
    const parts = new Set(groups.map((other, at) => other && at !== index && reach.containsBox(boxes[at]) ? at + 1 : 0).filter(Boolean))
    let own = 0
    let seen = 0
    const over = new Map()
    alone.forEach((id, at) => {
      if (id !== number) return
      own++
      if (all[at] === number || parts.has(all[at])) seen++
      else if (all[at]) over.set(all[at], (over.get(all[at]) ?? 0) + 1)
    })
    if (!own) return
    const front = [...over].sort((a, b) => b[1] - a[1])[0]
    shares.push({ id: regions[index].id, share: Math.round((1 - seen / own) * 100) / 100, by: front ? regions[front[0] - 1].id : null })
  })
  target.dispose()
  renderer.setRenderTarget(null)
  return shares
}

// How far each device's screen turns from the camera, in degrees: 0 faces it, 90 is edge-on, more
// faces away. [{ id, degrees }].
function screensTurned(camera, groups, regions) {
  const turned = []
  groups.forEach((group, index) => {
    group?.traverse((child) => {
      if (!child.userData.screen) return
      const facing = new THREE.Vector3(0, 0, 1).transformDirection(child.matrixWorld)
      const towards = camera.position.clone().sub(child.getWorldPosition(new THREE.Vector3())).normalize()
      turned.push({ id: regions[index].id, degrees: Math.round(THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(facing.dot(towards), -1, 1)))) })
    })
  })
  return turned
}

// The box of each label as an SVG text centred on 0, 0 draws it: { x, y, width, height }.
function measureLabels(texts, { size, family }) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('font-family', family)
  svg.setAttribute('font-size', String(size))
  document.body.append(svg)
  const boxes = texts.map((content) => {
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    text.setAttribute('text-anchor', 'middle')
    text.setAttribute('dominant-baseline', 'middle')
    text.textContent = content
    svg.append(text)
    const { x, y, width, height } = text.getBBox()
    return { x, y, width, height }
  })
  svg.remove()
  return boxes
}

// The scene's checker: squares of "size" metres in two greys, or none. "floor" is the plain look: a
// faint checker on the floor only, for depth, and every other surface plain, each in its own grey.
function checkerOf(setting) {
  if (setting === false) return null
  if (setting === 'floor') return { size: 1, dark: 0.66, light: 0.74, floor: true }
  const size = typeof setting === 'number' ? setting : setting?.size ?? 0.5
  const [dark, light] = setting?.greys ?? [0.32, 0.5]
  return { size, dark, light }
}

// A rough grey surface. With a checker it carries squares fixed in the world, laid on whichever
// world plane the surface faces most, so the squares keep their size on every object and show the
// surface's angle. "shade" sets a plain object's grey, and scales a checkered one's two greys. In
// the plain look an object with no shade takes its shape's, so each surface stands apart.
function materialFor(object, checker, index) {
  const shade = object.shade ?? (checker?.floor ? plainShade(object.shape, index) : 0.75)
  const checkered = checker && (object.checker ?? (checker.floor ? object.shape === 'plane' : !PLAIN.has(object.shape)))
  if (!checkered) return new THREE.MeshStandardMaterial({ color: new THREE.Color(shade, shade, shade), roughness: 0.85 })
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 })
  const tone = shade / 0.75
  material.onBeforeCompile = (shader) => {
    shader.uniforms.checkerSize = { value: checker.size }
    shader.uniforms.checkerGreys = { value: new THREE.Vector2(checker.dark * tone, checker.light * tone) }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCheckerAt;\nvarying vec3 vCheckerFacing;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCheckerAt = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvCheckerFacing = mat3(modelMatrix) * objectNormal;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float checkerSize;\nuniform vec2 checkerGreys;\nvarying vec3 vCheckerAt;\nvarying vec3 vCheckerFacing;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 checkerAxis = abs(vCheckerFacing);
        vec2 checkerUv = (checkerAxis.y >= max(checkerAxis.x, checkerAxis.z) ? vCheckerAt.xz : checkerAxis.x >= checkerAxis.z ? vCheckerAt.zy : vCheckerAt.xy) / checkerSize;
        // A box-filtered checker, so far squares blend to grey instead of shimmering.
        vec2 checkerWidth = max(abs(dFdx(checkerUv)), abs(dFdy(checkerUv))) + 1e-4;
        vec2 checkerSum = 2.0 * (abs(fract((checkerUv - 0.5 * checkerWidth) * 0.5) - 0.5) - abs(fract((checkerUv + 0.5 * checkerWidth) * 0.5) - 0.5)) / checkerWidth;
        diffuseColor.rgb *= mix(checkerGreys.x, checkerGreys.y, 0.5 - 0.5 * checkerSum.x * checkerSum.y);`)
  }
  return material
}

// Pixels whose red, green and blue differ, but for those skip(x, y) passes: a grey render has none.
function countColoured(canvas, skip) {
  const copy = document.createElement('canvas')
  copy.width = canvas.width
  copy.height = canvas.height
  const draw = copy.getContext('2d')
  draw.drawImage(canvas, 0, 0)
  const { data } = draw.getImageData(0, 0, copy.width, copy.height)
  let coloured = 0
  for (let at = 0; at < data.length; at += 4) {
    if (Math.abs(data[at] - data[at + 1]) <= 2 && Math.abs(data[at + 1] - data[at + 2]) <= 2) continue
    const pixel = at / 4
    if (!skip(pixel % copy.width, Math.floor(pixel / copy.width))) coloured++
  }
  return coloured
}
