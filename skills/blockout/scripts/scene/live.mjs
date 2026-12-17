import * as THREE from 'three'
import { cameraAt } from './camera.mjs'
import { aim, buildWorld, makeComposer, makeRenderer } from './draw.mjs'

// A scene drawn live on a canvas, from a camera that moves: the storyboard studio plays a shot's
// camera move with it, and turns round the set while the user drags. It builds each scene with
// buildWorld and draws it with the same passes as the build's render, so the first frame of a move
// is the frame the build drew. One renderer serves every scene; each is built once, on first use.
// The passes hold full-size buffers, so only the scene on screen keeps them.
export function liveView(canvas) {
  const renderer = makeRenderer(canvas, {}, { antialias: false })
  // Nothing moves but the camera, so each scene's shadows are drawn once.
  renderer.shadowMap.autoUpdate = false
  const sets = new Map()
  let size = [0, 0]
  let passes = null
  let shown = ''

  // Fits the drawing to the canvas's size on screen, at up to twice its pixels.
  function fit() {
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    const next = [Math.max(2, Math.round(canvas.clientWidth * ratio)), Math.max(2, Math.round(canvas.clientHeight * ratio))]
    if (next[0] === size[0] && next[1] === size[1]) return
    size = next
    renderer.setPixelRatio(1)
    renderer.setSize(size[0], size[1], false)
  }

  // Builds key's scene once: { scene, regions, screens } as drawScene takes them.
  function prepare(key, input) {
    if (!sets.has(key)) sets.set(key, buildWorld(input).then(built => ({ ...built, light: input.scene.light ?? {}, shadows: false })))
    return sets.get(key)
  }

  // The passes for key's scene at the canvas's size; the ones before are let go.
  function passesFor(key, built) {
    if (passes?.key === key && passes.at === size.join()) return passes.composer
    if (passes) {
      for (const pass of passes.composer.passes) pass.dispose?.()
      passes.composer.dispose()
    }
    passes = { key, at: size.join(), composer: makeComposer(renderer, built, size, built.light) }
    return passes.composer
  }

  // Draws key's scene at t, from 0 to 1, through its move (kind and speed, as camera.mjs reads them),
  // turned by look { yaw, pitch } in degrees round the point the camera looks at.
  // A view the canvas already shows is not drawn again, so a still camera, as in a static shot,
  // draws its set once while the shot plays.
  async function draw(key, input, { kind, speed, t, look = null }) {
    const built = await prepare(key, input)
    fit()
    const view = cameraAt(built.view, kind, speed, t)
    if (look && (look.yaw || look.pitch)) Object.assign(view, turned(view, look))
    const drawing = JSON.stringify([key, size, view])
    if (drawing === shown) return
    shown = drawing
    const composer = passesFor(key, built)
    built.camera.aspect = size[0] / size[1]
    aim(built.camera, view)
    renderer.toneMappingExposure = built.light.exposure ?? 1
    if (!built.shadows) {
      renderer.shadowMap.needsUpdate = true
      built.shadows = true
    }
    composer.render()
  }

  return { prepare, draw }
}

// A view turned round the point it looks at: yaw about the vertical, pitch up and down, in degrees.
function turned({ position, lookAt, lens }, { yaw = 0, pitch = 0 }) {
  const target = new THREE.Vector3(...lookAt)
  const offset = new THREE.Vector3(...position).sub(target)
  const spherical = new THREE.Spherical().setFromVector3(offset)
  spherical.theta += THREE.MathUtils.degToRad(yaw)
  spherical.phi = THREE.MathUtils.clamp(spherical.phi - THREE.MathUtils.degToRad(pitch), 0.05, Math.PI - 0.05)
  return { position: target.clone().add(new THREE.Vector3().setFromSpherical(spherical)).toArray(), lookAt, lens }
}
