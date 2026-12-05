import * as THREE from 'three'
import { POSES } from './spec.mjs'

const radians = THREE.MathUtils.degToRad

// A posable figure of capsules and spheres, 1.75 m tall unless "height" says otherwise, facing +z
// with its feet on y = 0. Limbs hang from their joints along -y; a joint turns everything below it.
export function mannequin(object, material) {
  const pose = POSES[object.pose ?? 'standing']
  const angles = { ...pose.joints, ...object.joints }
  const angle = (name, index = 0) => {
    const value = angles[name] ?? 0
    return radians(Array.isArray(value) ? value[index] ?? 0 : index ? 0 : value)
  }
  const add = (parent, geometry, at = [0, 0, 0], scale = [1, 1, 1]) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(...at)
    mesh.scale.set(...scale)
    parent.add(mesh)
    return mesh
  }
  const ball = (parent, radius, at) => add(parent, new THREE.SphereGeometry(radius, 24, 16), at)
  const egg = (parent, radii, at) => add(parent, new THREE.SphereGeometry(1, 32, 20), at, radii)
  // A capsule from the joint down to the next joint.
  const limb = (parent, radius, length) => add(parent, new THREE.CapsuleGeometry(radius, Math.max(0.001, length - 2 * radius), 6, 16), [0, -length / 2, 0])
  const joint = (parent, at, rotation, order = 'XZY') => {
    const group = new THREE.Group()
    group.position.set(...at)
    group.rotation.set(...rotation, order)
    parent.add(group)
    return group
  }
  // Trunk joints bend forward (+x), turn left (+y) and lean left, to the figure's own left at +x.
  const trunk = name => [angle(name, 0), angle(name, 1), -angle(name, 2)]
  // Limb joints swing forward, out to their side, and twist inward; side is 1 for left, -1 for right.
  const swing = (name, side) => [-angle(name, 0), -side * angle(name, 2), side * angle(name, 1)]

  const figure = new THREE.Group()
  const hips = joint(figure, [0, 0.93, 0], [0, 0, 0])
  egg(hips, [0.155, 0.1, 0.11], [0, 0.02, 0])
  const waist = joint(hips, [0, 0.09, 0], trunk('waist'), 'YXZ')
  egg(waist, [0.13, 0.12, 0.1], [0, 0.1, 0])
  egg(waist, [0.175, 0.17, 0.115], [0, 0.29, 0])
  const neck = joint(waist, [0, 0.45, 0], trunk('neck'), 'YXZ')
  add(neck, new THREE.CapsuleGeometry(0.04, 0.04, 6, 16), [0, 0.05, 0])
  egg(neck, [0.085, 0.115, 0.1], [0, 0.165, 0.01])
  for (const [name, side] of [['left', 1], ['right', -1]]) {
    const shoulder = joint(waist, [side * 0.19, 0.39, 0], swing(`${name}-shoulder`, side))
    ball(shoulder, 0.05)
    limb(shoulder, 0.042, 0.29)
    const elbow = joint(shoulder, [0, -0.29, 0], [-angle(`${name}-elbow`), 0, 0])
    ball(elbow, 0.038)
    limb(elbow, 0.036, 0.26)
    const wrist = joint(elbow, [0, -0.26, 0], [-angle(`${name}-wrist`), 0, 0])
    ball(wrist, 0.03)
    egg(wrist, [0.028, 0.08, 0.045], [0, -0.08, 0])
    if (side === -1) {
      // Where a phone sits in the right hand: the pose's own, or a phone object that names this hand.
      const hand = joint(wrist, [0, -0.1, 0.04], [radians(-10), 0, 0])
      hand.name = 'right-hand'
      if (pose.phone && !object.holds) add(hand, new THREE.BoxGeometry(0.075, 0.15, 0.009))
    }
    const hip = joint(hips, [side * 0.09, 0, 0], swing(`${name}-hip`, side))
    ball(hip, 0.068)
    limb(hip, 0.066, 0.43)
    const knee = joint(hip, [0, -0.43, 0], [angle(`${name}-knee`), 0, 0])
    ball(knee, 0.052)
    limb(knee, 0.05, 0.42)
    const ankle = joint(knee, [0, -0.42, 0], [-angle(`${name}-ankle`), 0, 0])
    ball(ankle, 0.04)
    egg(ankle, [0.045, 0.035, 0.12], [0, -0.045, 0.05])
  }

  // Scale to the height, then stand the lowest point of the pose on the floor.
  figure.scale.setScalar((object.height ?? 1.75) / 1.75)
  figure.updateMatrixWorld(true)
  figure.position.y = -new THREE.Box3().setFromObject(figure).min.y
  return figure
}
