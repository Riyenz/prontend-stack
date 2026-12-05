import * as THREE from 'three'
import { EffectComposer } from 'three-addons/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three-addons/postprocessing/GTAOPass.js'
import { OutputPass } from 'three-addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three-addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three-addons/postprocessing/UnrealBloomPass.js'
import { nearestOnBox, placeLabels } from './labels.mjs'
import { build } from './parts.mjs'
import { ARCHITECTURE, PLAIN, SUBJECTS } from './spec.mjs'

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
// regions: [{ id, label, object, copies: [{ offset, mirror }] }], from scene.mjs. label: the labels'
// { size, family, halo }, as the SVG draws them: font size, font family and halo width in pixels.
export function drawScene({ scene, regions, block, label }) {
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

  // Each label sits on its own region, or in the nearest free space with a leader to a dot on it
  // (labels.mjs). Each label is measured as the SVG will draw it, with its halo and room round it.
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
    labels: sizes.map(({ width: w, height: h }, index) => ({ size: [w + 2 * halo + label.size * 0.8, h + 2 * halo + label.size * 0.3], subject: SUBJECTS.has(regions[index].object.shape) })),
  })
  const found = rects.map((list, index) => {
    const out = {
      d: list.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}z`).join(''),
      back: ARCHITECTURE.has(regions[index].object.shape),
      distance: camera.position.distanceTo(new THREE.Box3().setFromObject(groups[index]).getCenter(new THREE.Vector3())),
    }
    if (!placed[index]) return out
    const { box, dot } = placed[index]
    const { x, y, width: w, height: h } = sizes[index]
    const middle = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]
    out.anchor = [Math.round(middle[0] - x - w / 2), Math.round(middle[1] - y - h / 2)]
    const textBox = [out.anchor[0] + x - halo, out.anchor[1] + y - halo, out.anchor[0] + x + w + halo, out.anchor[1] + y + h + halo]
    if (dot) out.leader = [nearestOnBox(textBox, dot), dot].map(point => point.map(value => Math.round(value * 10) / 10))
    return out
  })
  renderer.dispose()
  return {
    image,
    coloured,
    ms: { render: Math.round(drawn - started), regions: Math.round(performance.now() - drawn) },
    regions: found,
  }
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
