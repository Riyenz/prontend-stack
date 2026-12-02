import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// Three.js is installed once into this folder and inlined into the page that draws a scene, so the
// render loads nothing over the network.
const THREE_DIR = join(homedir(), '.cache/blockout/three')
const THREE_VERSION = '0.170.0'
// How many numbers each shape's size takes: box [width, height, depth], plane [width, depth] lying
// flat, sphere [radius], cylinder and cone [radius, height]. Metres.
const SHAPES = { box: 3, plane: 2, sphere: 1, cylinder: 2, cone: 2 }
const OBJECT_FIELDS = new Set(['id', 'label', 'shape', 'size', 'position', 'rotation', 'shade'])
const BLOCK = 4

const numbers = (value, length) => Array.isArray(value) && value.length === length && value.every(Number.isFinite)

// What is wrong with a scene file, as lines. A scene holds only grey primitives, so a colour, a
// texture or a model file is an unknown field.
export function checkScene(scene) {
  const problems = []
  if (!numbers(scene?.size, 2) || !scene.size.every(side => Number.isInteger(side) && side > 0)) problems.push('"size" must be [width, height] in whole pixels')
  const camera = scene?.camera
  if (!numbers(camera?.position, 3) || !numbers(camera?.lookAt, 3)) problems.push('"camera" needs "position" and "lookAt", each [x, y, z]')
  if (camera?.fov !== undefined && !(Number.isFinite(camera.fov) && camera.fov > 5 && camera.fov < 150)) problems.push('"camera.fov" is the vertical field of view in degrees, from 5 to 150')
  if (!Array.isArray(scene?.objects) || !scene.objects.length) {
    problems.push('"objects" must list the grey primitives in the scene')
    return problems
  }
  const ids = new Set()
  for (const [index, object] of scene.objects.entries()) {
    const name = typeof object?.id === 'string' && object.id ? `#${object.id}` : `object ${index + 1}`
    if (!/^[A-Za-z][\w-]*$/.test(object?.id ?? '')) problems.push(`${name}: "id" is a short name such as "laptop", starting with a letter`)
    else if (ids.has(object.id)) problems.push(`${name}: the id is used twice`)
    ids.add(object?.id)
    if (typeof object?.label !== 'string' || !object.label.trim()) problems.push(`${name}: no "label"; say what goes there`)
    if (!(object?.shape in SHAPES)) problems.push(`${name}: "shape" is one of ${Object.keys(SHAPES).join(', ')}`)
    else if (!numbers(object.size, SHAPES[object.shape]) || !object.size.every(side => side > 0)) problems.push(`${name}: a ${object.shape} takes "size" as ${SHAPES[object.shape]} positive numbers`)
    for (const field of ['position', 'rotation']) {
      if (object?.[field] !== undefined && !numbers(object[field], 3)) problems.push(`${name}: "${field}" is [x, y, z]`)
    }
    if (object?.shade !== undefined && !(object.shade >= 0 && object.shade <= 1)) problems.push(`${name}: "shade" is a grey from 0 (dark) to 1 (light)`)
    for (const field of Object.keys(object ?? {})) {
      if (!OBJECT_FIELDS.has(field)) problems.push(`${name}: "${field}" is not a scene field; a blockout is grey primitives only`)
    }
  }
  return problems
}

function threeSource() {
  const file = join(THREE_DIR, 'node_modules/three/build/three.cjs')
  if (!existsSync(file)) {
    console.error(`Installing Three.js ${THREE_VERSION} once into ${THREE_DIR}`)
    mkdirSync(THREE_DIR, { recursive: true })
    execSync(`npm init -y && npm i three@${THREE_VERSION}`, { cwd: THREE_DIR, stdio: ['ignore', 2, 2] })
  }
  return readFileSync(file, 'utf8')
}

// Draws a checked scene from its camera and returns it as a blockout SVG: the render as one image,
// then one region per object, whose shape is the part of the object the camera sees. Shapes never
// overlap, so a pin always lands on the object in front.
export async function sceneToSvg(browser, scene) {
  const [width, height] = scene.size
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const three = threeSource().replace(/<\/script/gi, '<\\/script')
  await page.setContent(`<!doctype html><html><body style="margin:0"><script>(function () { const module = { exports: {} }; const exports = module.exports;\n${three}\nwindow.THREE = module.exports; })()</script></body></html>`)
  const fontSize = Math.max(16, Math.round(width / 56))
  const drawn = await page.evaluate(drawScene, { scene, block: BLOCK, font: `${fontSize}px system-ui, sans-serif` })
  await context.close()
  if (drawn.error) return { problems: [`Three.js could not draw the scene: ${drawn.error}`] }
  const problems = scene.objects.filter((object, index) => !drawn.regions[index].d).map(object => `#${object.id}: the camera does not see it; move it or the camera`)
  const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
  // Back to front, as an SVG layers: planes (floors, walls) first, then the farthest object first.
  const order = scene.objects.map((object, index) => ({ object, ...drawn.regions[index] }))
    .filter(region => region.d)
    .sort((a, b) => (b.object.shape === 'plane') - (a.object.shape === 'plane') || b.distance - a.distance)
  const groups = order.map(({ object, d, anchor }) => {
    return `  <g id="${object.id}">
    <path d="${d}" fill="#808080" fill-opacity="0"/>
    <text x="${anchor[0]}" y="${anchor[1]}" text-anchor="middle" dominant-baseline="middle" stroke="#ffffff" stroke-width="${Math.round(fontSize / 4)}" stroke-linejoin="round" paint-order="stroke">${escape(object.label)}</text>
  </g>`
  })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="system-ui, sans-serif" font-size="${fontSize}" fill="#333333">
  <image class="render" href="${drawn.image}" width="${width}" height="${height}"/>
${groups.join('\n')}
</svg>
`
  return { svg, problems }
}

// Runs in the page. Draws the scene in grey with soft light and shadows, then once more with each
// object in a flat colour that is its number, and reads which object owns each block of pixels.
function drawScene({ scene, block, font }) {
  try {
    const THREE = window.THREE
    const [width, height] = scene.size
    const canvas = document.createElement('canvas')
    document.body.append(canvas)
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(1)
    renderer.setSize(width, height)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    const world = new THREE.Scene()
    world.background = new THREE.Color(0.92, 0.92, 0.92)
    const camera = new THREE.PerspectiveCamera(scene.camera.fov ?? 35, width / height, 0.01, 1000)
    camera.position.set(...scene.camera.position)
    camera.lookAt(...scene.camera.lookAt)
    camera.updateMatrixWorld()

    const geometryOf = {
      box: ([w, h, d]) => new THREE.BoxGeometry(w, h, d),
      plane: ([w, d]) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
      sphere: ([r]) => new THREE.SphereGeometry(r, 48, 24),
      cylinder: ([r, h]) => new THREE.CylinderGeometry(r, r, h, 48),
      cone: ([r, h]) => new THREE.ConeGeometry(r, h, 48),
    }
    const meshes = scene.objects.map((object) => {
      const geometry = geometryOf[object.shape](object.size)
      const shade = object.shade ?? 0.75
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: new THREE.Color(shade, shade, shade), roughness: 0.9 }))
      mesh.position.set(...(object.position ?? [0, 0, 0]))
      mesh.rotation.set(...(object.rotation ?? [0, 0, 0]).map(THREE.MathUtils.degToRad))
      mesh.castShadow = object.shape !== 'plane'
      mesh.receiveShadow = true
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 25), new THREE.LineBasicMaterial({ color: 0x555555 }))
      mesh.add(edges)
      world.add(mesh)
      return { mesh, edges, plane: object.shape === 'plane' }
    })

    // Light from above, behind the camera's shoulder, with a shadow camera round the objects.
    const bounds = new THREE.Box3()
    for (const { mesh, plane } of meshes) {
      if (!plane) bounds.expandByObject(mesh)
    }
    if (bounds.isEmpty()) for (const { mesh } of meshes) bounds.expandByObject(mesh)
    const centre = bounds.getCenter(new THREE.Vector3())
    const radius = Math.max(0.5, bounds.getBoundingSphere(new THREE.Sphere()).radius)
    const toCamera = camera.position.clone().sub(centre).setY(0).normalize()
    const side = new THREE.Vector3().crossVectors(toCamera, new THREE.Vector3(0, 1, 0))
    const sun = new THREE.DirectionalLight(0xffffff, 2.2)
    sun.position.copy(centre).addScaledVector(toCamera, radius * 1.5).addScaledVector(side, radius * 1.5).add(new THREE.Vector3(0, radius * 3, 0))
    sun.target.position.copy(centre)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -radius * 2, right: radius * 2, top: radius * 2, bottom: -radius * 2, near: 0.01, far: radius * 12 })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.normalBias = 0.02
    world.add(sun, sun.target, new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 1.2))
    renderer.render(world, camera)
    const image = canvas.toDataURL('image/png')

    // The ID pass: object number n draws as red n / 255, unlit and without antialiasing.
    const target = new THREE.WebGLRenderTarget(width, height)
    world.background = null
    renderer.setClearColor(0x000000, 1)
    meshes.forEach(({ mesh, edges }, index) => {
      mesh.material = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB((index + 1) / 255, 0, 0, THREE.LinearSRGBColorSpace) })
      edges.visible = false
    })
    renderer.setRenderTarget(target)
    renderer.render(world, camera)
    const pixels = new Uint8Array(width * height * 4)
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels)

    // Each object's blocks as rectangles: runs along a row, merged down while the next row has the same run.
    const rects = meshes.map(() => [])
    let open = new Map()
    for (let y = 0; y < height; y += block) {
      const tall = Math.min(block, height - y)
      const row = Math.min(height - 1, y + Math.floor(tall / 2))
      const next = new Map()
      let owner = 0
      let start = 0
      for (let x = 0; x <= width; x += block) {
        const id = x < width ? pixels[((height - 1 - row) * width + Math.min(width - 1, x + block / 2)) * 4] : 0
        if (id === owner) continue
        if (owner && owner <= meshes.length) {
          const key = `${owner},${start},${Math.min(x, width)}`
          const above = open.get(key)
          if (above) above[3] += tall
          const rect = above ?? [start, y, Math.min(x, width) - start, tall]
          if (!above) rects[owner - 1].push(rect)
          next.set(key, rect)
        }
        owner = id
        start = x
      }
      open = next
    }
    // Each label sits on its own object, as near its middle as it can without covering a label placed
    // before it. The nearest objects place their labels first.
    const measure = document.createElement('canvas').getContext('2d')
    measure.font = font
    const lineHeight = Number.parseFloat(font) * 1.3
    const placed = []
    const overlaps = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
    const regions = rects.map((list, index) => ({ list, index, distance: camera.position.distanceTo(new THREE.Box3().setFromObject(meshes[index].mesh).getCenter(new THREE.Vector3())) }))
    for (const region of [...regions].sort((a, b) => a.distance - b.distance)) {
      const { list } = region
      region.d = list.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}z`).join('')
      if (!list.length) continue
      const area = list.reduce((sum, [, , w, h]) => sum + w * h, 0)
      const middle = list.reduce(([sx, sy], [x, y, w, h]) => [sx + (x + w / 2) * w * h / area, sy + (y + h / 2) * w * h / area], [0, 0])
      const half = measure.measureText(scene.objects[region.index].label).width / 2 + 4
      const boxAt = ([x, y]) => [x - half, y - lineHeight / 2, x + half, y + lineHeight / 2]
      const spots = [middle, ...list.map(([x, y, w, h]) => [x + w / 2, y + h / 2])]
        .filter(([x, y]) => list.some(([rx, ry, w, h]) => x >= rx && x <= rx + w && y >= ry && y <= ry + h))
        .sort((a, b) => Math.hypot(a[0] - middle[0], a[1] - middle[1]) - Math.hypot(b[0] - middle[0], b[1] - middle[1]))
      const free = spots.find(spot => !placed.some(other => overlaps(boxAt(spot), other))) ?? spots[0] ?? middle
      placed.push(boxAt(free))
      region.anchor = free.map(Math.round)
    }
    return { image, regions: regions.map(({ d, anchor, distance }) => ({ d, anchor, distance })) }
  }
  catch (error) {
    return { error: String(error?.message ?? error) }
  }
}
