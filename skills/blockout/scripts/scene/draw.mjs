import * as THREE from 'three'
import { EffectComposer } from 'three-addons/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three-addons/postprocessing/GTAOPass.js'
import { OutputPass } from 'three-addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three-addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three-addons/postprocessing/UnrealBloomPass.js'
import { build } from './parts.mjs'
import { ARCHITECTURE, PLAIN } from './spec.mjs'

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

// Runs in the page. Draws a checked scene: every surface in a world-space checker of two greys, lit
// by white lights with soft shadows, ambient occlusion and tone mapping. Then draws it once more with
// each region in a flat colour that is its number, and reads which region owns each block of pixels.
// regions: [{ id, label, object, copies: [{ offset, mirror }] }], from scene.mjs.
export function drawScene({ scene, regions, block, font }) {
  const started = performance.now()
  const [width, height] = scene.size
  const canvas = document.createElement('canvas')
  document.body.append(canvas)
  const renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(width, height)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  const light = scene.light ?? {}
  renderer.toneMappingExposure = light.exposure ?? 1
  const world = new THREE.Scene()
  // What shows through openings and past the edges: a light sky outdoors, a dark one in a room lit
  // without a sun.
  const sun = light.sun ?? !scene.light
  const sky = light.sky ?? (sun ? 0.85 : 0.08)
  world.background = new THREE.Color(sky, sky, sky)
  const camera = new THREE.PerspectiveCamera(50, width / height, 0.02, 500)
  camera.filmGauge = 36
  if (scene.camera.lens) camera.setFocalLength(scene.camera.lens)
  else camera.fov = scene.camera.fov ?? 35
  camera.position.set(...scene.camera.position)
  camera.lookAt(...scene.camera.lookAt)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()

  const checker = checkerOf(scene.checker)
  const groups = regions.map((region) => {
    const { object } = region
    const material = materialFor(object, checker)
    const group = new THREE.Group()
    for (const copy of region.copies) {
      const mirror = new THREE.Group()
      mirror.scale.set(...copy.mirror)
      const placed = build(object, material)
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

  // The room's size sets the reach of the sun's shadow and of the ambient occlusion.
  const bounds = new THREE.Box3()
  groups.forEach((group, index) => {
    if (regions[index].object.shape !== 'plane') bounds.expandByObject(group)
  })
  if (bounds.isEmpty()) groups.forEach(group => bounds.expandByObject(group))
  const centre = bounds.getCenter(new THREE.Vector3())
  const radius = Math.max(0.5, bounds.getBoundingSphere(new THREE.Sphere()).radius)

  // White light only: a hemisphere fill, a sun, invisible point lights and the bulbs.
  world.add(new THREE.HemisphereLight(0xffffff, 0x808080, light.fill ?? (scene.light ? 0.5 : 1.2)))
  if (sun) {
    const toCamera = camera.position.clone().sub(centre).setY(0).normalize()
    const side = new THREE.Vector3().crossVectors(toCamera, new THREE.Vector3(0, 1, 0))
    const from = sun.from ? new THREE.Vector3(...sun.from).normalize() : toCamera.add(side).add(new THREE.Vector3(0, 2, 0)).normalize()
    const key = new THREE.DirectionalLight(0xffffff, sun.power ?? 2.2)
    key.position.copy(centre).addScaledVector(from, radius * 3)
    key.target.position.copy(centre)
    key.castShadow = true
    key.shadow.mapSize.set(4096, 4096)
    Object.assign(key.shadow.camera, { left: -radius * 1.4, right: radius * 1.4, top: radius * 1.4, bottom: -radius * 1.4, near: 0.01, far: radius * 8 })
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
  for (const group of groups) group.traverse(child => bulbs.push(...(child.userData.lights ?? [])))
  for (const lamp of [...points, ...bulbs]) {
    lamp.castShadow = true
    lamp.shadow.mapSize.set(1024, 1024)
    lamp.shadow.camera.near = 0.05
    lamp.shadow.camera.far = radius * 4
    lamp.shadow.bias = -0.0008
    lamp.shadow.normalBias = 0.02
    lamp.shadow.radius = 3
  }

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 }))
  composer.addPass(new RenderPass(world, camera))
  if (light.ao !== false) {
    const occlusion = seeded(() => new GTAOPass(world, camera, width, height))
    occlusion.updateGtaoMaterial({ radius: Math.min(1.5, Math.max(0.06, radius * 0.12)), distanceExponent: 1, thickness: 1, scale: 1.8, samples: 16 })
    occlusion.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 })
    composer.addPass(occlusion)
  }
  if (bulbs.length) composer.addPass(new UnrealBloomPass(new THREE.Vector2(width, height), 0.35, 0.5, 2))
  composer.addPass(new OutputPass())
  composer.render()
  const image = canvas.toDataURL('image/png')
  const coloured = countColoured(canvas)
  const drawn = performance.now()

  // The ID pass: region n draws as n in red and green (red the low byte), unlit and unblended.
  const target = new THREE.WebGLRenderTarget(width, height)
  world.background = null
  renderer.toneMapping = THREE.NoToneMapping
  renderer.setClearColor(0x000000, 1)
  groups.forEach((group, index) => {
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
  const owner = (x, y) => {
    const at = ((height - 1 - y) * width + x) * 4
    return pixels[at] + pixels[at + 1] * 256
  }

  // Each region's blocks as rectangles: runs along a row, merged down while the next row has the same run.
  const rects = groups.map(() => [])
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
      if (current && current <= groups.length) {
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

  // Each label sits on its own region, as near its middle as it can without covering a label placed
  // before it, or beside a region too small to hold it, so it does not hide a bulb or a far figure.
  // A label covers another small region only when nothing else is free. The smallest regions place
  // their labels first: they have the fewest places to put one.
  const measure = document.createElement('canvas').getContext('2d')
  measure.font = font
  const lineHeight = Number.parseFloat(font) * 1.3
  const labelOf = index => [measure.measureText(regions[index].label).width / 2 + 4, regions[index].label]
  const isSmall = (list, index) => list.reduce((sum, [, , w, h]) => sum + w * h, 0) < labelOf(index)[0] * 2 * lineHeight * 3
  const keepClear = rects.flatMap((list, index) => isSmall(list, index) ? list.map(([x, y, w, h]) => ({ index, box: [x, y, x + w, y + h] })) : [])
  const placed = []
  const overlap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))
  const found = rects.map((list, index) => ({
    list,
    index,
    area: list.reduce((sum, [, , w, h]) => sum + w * h, 0),
    back: ARCHITECTURE.has(regions[index].object.shape),
    distance: camera.position.distanceTo(new THREE.Box3().setFromObject(groups[index]).getCenter(new THREE.Vector3())),
  }))
  for (const region of [...found].sort((a, b) => a.area - b.area)) {
    const { list, area } = region
    region.d = list.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}z`).join('')
    if (!list.length) continue
    const middle = list.reduce(([sx, sy], [x, y, w, h]) => [sx + (x + w / 2) * w * h / area, sy + (y + h / 2) * w * h / area], [0, 0])
    const [half] = labelOf(region.index)
    const boxAt = ([x, y]) => [x - half, y - lineHeight / 2, x + half, y + lineHeight / 2]
    const [left, top] = [Math.min(...list.map(([x]) => x)), Math.min(...list.map(([, y]) => y))]
    const [right, bottom] = [Math.max(...list.map(([x, , w]) => x + w)), Math.max(...list.map(([, y, , h]) => y + h))]
    const inside = [middle, ...list.map(([x, y, w, h]) => [x + w / 2, y + h / 2])]
      .filter(([x, y]) => list.some(([rx, ry, w, h]) => x >= rx && x <= rx + w && y >= ry && y <= ry + h))
      .sort((a, b) => Math.hypot(a[0] - middle[0], a[1] - middle[1]) - Math.hypot(b[0] - middle[0], b[1] - middle[1]))
    const across = (left + right) / 2
    const down = (top + bottom) / 2
    const beside = [[across, bottom + lineHeight / 2 + 4], [across, top - lineHeight / 2 - 4], [right + half + 4, down], [left - half - 4, down]]
    const fits = ([x0, y0, x1, y1]) => x0 >= 0 && y0 >= 0 && x1 <= width && y1 <= height
    // A small region tries beside itself first, then covers itself rather than another small region.
    const small = isSmall(list, region.index)
    const spots = small ? [...beside, ...inside] : [...inside, ...beside]
    // The spot that covers least wins, the earliest on a tie. Covering another label is worst; a pixel
    // over another small region counts as much as a pixel of a large region's label off its region.
    const off = small ? () => 0 : box => (box[2] - box[0]) * (box[3] - box[1]) - list.reduce((sum, [x, y, w, h]) => sum + overlap(box, [x, y, x + w, y + h]), 0)
    const cost = box => placed.reduce((sum, other) => sum + 1000 * overlap(box, other), 0)
      + keepClear.reduce((sum, other) => other.index === region.index ? sum : sum + 100 * overlap(box, other.box), 0)
      + 100 * off(box)
    const free = spots.filter(spot => fits(boxAt(spot))).map(spot => ({ spot, cost: cost(boxAt(spot)) }))
      .reduce((best, next) => next.cost < best.cost ? next : best, { spot: middle, cost: Infinity }).spot
    placed.push(boxAt(free))
    region.anchor = free.map(Math.round)
  }
  renderer.dispose()
  return {
    image,
    coloured,
    ms: { render: Math.round(drawn - started), regions: Math.round(performance.now() - drawn) },
    regions: found.map(({ d, anchor, distance, back }) => ({ d, anchor, distance, back })),
  }
}

// The scene's checker: squares of "size" metres in two greys, or none.
function checkerOf(setting) {
  if (setting === false) return null
  const size = typeof setting === 'number' ? setting : setting?.size ?? 0.5
  const [dark, light] = setting?.greys ?? [0.32, 0.5]
  return { size, dark, light }
}

// A rough grey surface. With a checker it carries squares fixed in the world, laid on whichever
// world plane the surface faces most, so the squares keep their size on every object and show the
// surface's angle. "shade" sets a plain object's grey, and scales a checkered one's two greys.
function materialFor(object, checker) {
  const shade = object.shade ?? 0.75
  const checkered = checker && (object.checker ?? !PLAIN.has(object.shape))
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

// Pixels whose red, green and blue differ: a grey render has none.
function countColoured(canvas) {
  const copy = document.createElement('canvas')
  copy.width = canvas.width
  copy.height = canvas.height
  const draw = copy.getContext('2d')
  draw.drawImage(canvas, 0, 0)
  const { data } = draw.getImageData(0, 0, copy.width, copy.height)
  let coloured = 0
  for (let at = 0; at < data.length; at += 4) {
    if (Math.abs(data[at] - data[at + 1]) > 2 || Math.abs(data[at + 1] - data[at + 2]) > 2) coloured++
  }
  return coloured
}
