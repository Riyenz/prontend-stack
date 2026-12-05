import * as THREE from 'three'
import { mannequin } from './mannequin.mjs'
import { SCREENS, SHAPES } from './spec.mjs'

// Builds one object of a scene, in its own frame, from boxes, extrusions and primitives that all
// share its material. Placing it (position, rotation, copies) is the caller's work. A bulb returns
// its light in userData.lights.
export function build(object, material) {
  const group = new THREE.Group()
  const size = object.size ?? SHAPES[object.shape].default
  const make = BUILD[object.shape]
  make(group, object, size, material)
  return group
}

function box(group, material, [width, height, depth], [x, y, z]) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
  mesh.position.set(x, y, z)
  group.add(mesh)
  return mesh
}

// A floor-plan outline [[x, z], ...] as a solid standing from y = from to y = to, with holes cut
// through it. Plan z maps to shape -y, because the shape is turned up from the x-y plane.
function prism(outline, holes, from, to) {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)))
  shape.holes = holes.map(hole => new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z))))
  return new THREE.ExtrudeGeometry(shape, { depth: to - from, bevelEnabled: false, curveSegments: 1 })
    .rotateX(-Math.PI / 2)
    .translate(0, from, 0)
}

// A polygon grown or shrunk about its middle, by distance metres along its average radius.
function grow(points, distance) {
  const middle = points.reduce(([x, z], [px, pz]) => [x + px / points.length, z + pz / points.length], [0, 0])
  const radius = points.reduce((sum, [x, z]) => sum + Math.hypot(x - middle[0], z - middle[1]), 0) / points.length
  const scale = Math.max(0.05, (radius + distance) / radius)
  return points.map(([x, z]) => [middle[0] + (x - middle[0]) * scale, middle[1] + (z - middle[1]) * scale])
}

export function recessOutline(recess) {
  const [atX, atZ] = recess.at ?? [0, 0]
  if (recess.points) return recess.points.map(([x, z]) => [x + atX, z + atZ])
  const sides = recess.sides ?? 8
  // A flat side faces each axis: the first corner sits half a side round from +x.
  return Array.from({ length: sides }, (_, index) => {
    const turn = (index + 0.5) / sides * Math.PI * 2
    return [atX + Math.cos(turn) * recess.radius, atZ + Math.sin(turn) * recess.radius]
  })
}

// The screen of a device: a flat face a real screenshot can be laid on, a light plain grey until then.
function screenFace(parent, [width, height], [x, y, z]) {
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ color: new THREE.Color(0.86, 0.86, 0.86), roughness: 0.4 }))
  face.position.set(x, y, z)
  face.userData.screen = [width, height]
  parent.add(face)
  return face
}

const BUILD = {
  box: (group, object, [width, height, depth], material) => box(group, material, [width, height, depth], [0, 0, 0]),
  plane: (group, object, [width, depth], material) => group.add(new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), material)),
  sphere: (group, object, [radius], material) => group.add(new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), material)),
  cylinder: (group, object, [radius, height], material) => group.add(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 48), material)),
  cone: (group, object, [radius, height], material) => group.add(new THREE.Mesh(new THREE.ConeGeometry(radius, height, 48), material)),

  // Runs from "from" to "to" on the floor plan. Each opening is cut at "at" metres along it, from
  // its sill up: a door has no sill. The wall is a grid of boxes split at every opening's edges, so
  // neighbouring boxes meet edge to edge and leave no seam.
  wall: (group, object, size, material) => {
    const [fromX, fromZ] = object.from
    const [toX, toZ] = object.to
    const length = Math.hypot(toX - fromX, toZ - fromZ)
    const thick = object.thick ?? 0.2
    const openings = (object.openings ?? []).map(opening => ({ start: opening.at - opening.width / 2, end: opening.at + opening.width / 2, bottom: opening.sill ?? 0, top: (opening.sill ?? 0) + opening.height }))
    const cuts = values => [...new Set(values.map(value => Math.round(value * 1e4) / 1e4))].sort((a, b) => a - b)
    const across = cuts([0, length, ...openings.flatMap(opening => [opening.start, opening.end])])
    const up = cuts([0, object.height, ...openings.flatMap(opening => [opening.bottom, opening.top])])
    const turn = -Math.atan2(toZ - fromZ, toX - fromX)
    for (let i = 0; i < across.length - 1; i++) {
      for (let j = 0; j < up.length - 1; j++) {
        const [x, y] = [(across[i] + across[i + 1]) / 2, (up[j] + up[j + 1]) / 2]
        if (openings.some(opening => x > opening.start && x < opening.end && y > opening.bottom && y < opening.top)) continue
        // The boxes run along +x from the wall's start; turn them onto the wall's line.
        const piece = box(group, material, [across[i + 1] - across[i], up[j + 1] - up[j], thick], [x, y, 0])
        piece.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).add(new THREE.Vector3(fromX, 0, fromZ))
        piece.rotation.y = turn
      }
    }
  },

  // Solid steps climbing towards -z, the first step at +z: one extruded side profile, so the steps
  // meet without seams.
  stairs: (group, object, [width, rise, run], material) => {
    const steps = object.steps ?? Math.max(1, Math.round(rise / 0.18))
    // The profile in (-z, y): the x of the shape becomes -z once it is turned to run along x.
    const profile = [[-run / 2, 0]]
    for (let step = 0; step < steps; step++) profile.push([-run / 2 + run * step / steps, rise * (step + 1) / steps], [-run / 2 + run * (step + 1) / steps, rise * (step + 1) / steps])
    profile.push([run / 2, 0])
    const shape = new THREE.Shape(profile.map(([u, y]) => new THREE.Vector2(u, y)))
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-width / 2, 0, 0)
    group.add(new THREE.Mesh(geometry, material))
  },

  // A slab whose underside is at the position, with an optional recess cut up into it: a polygon
  // ("sides" and "radius", or "points") rising "depth" above the slab in "steps" tiers, each tier
  // "inset" metres smaller, closed by a lid.
  ceiling: (group, object, [width, depth], material) => {
    const thick = object.thick ?? 0.3
    const outline = [[-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2], [-width / 2, depth / 2]]
    const recess = object.recess
    const hole = recess ? recessOutline(recess) : null
    group.add(new THREE.Mesh(prism(outline, hole ? [hole] : [], 0, thick), material))
    if (!recess) return
    const tiers = recess.steps ?? 1
    const tall = (recess.depth ?? 1) / tiers
    const outer = grow(hole, 0.4)
    for (let tier = 0; tier < tiers; tier++) {
      const bottom = thick + tier * tall
      group.add(new THREE.Mesh(prism(outer, [grow(hole, -tier * (recess.inset ?? 0.4))], bottom, bottom + tall), material))
    }
    group.add(new THREE.Mesh(prism(outer, [], thick + tiers * tall, thick + tiers * tall + 0.15), material))
  },

  extrude: (group, object, size, material) => group.add(new THREE.Mesh(prism(object.points, [], 0, object.height), material)),

  // A body with a toe kick under a top that overhangs it at the front (+z) and the sides.
  counter: (group, object, [width, height, depth], material) => {
    const top = Math.min(0.05, height / 4)
    const kick = Math.min(0.1, height / 5)
    box(group, material, [width, top, depth], [0, height - top / 2, 0])
    box(group, material, [width - 0.04, height - top - kick, depth - 0.04], [0, kick + (height - top - kick) / 2, -0.02])
    box(group, material, [width - 0.04, kick, depth - 0.12], [0, kick / 2, -0.06])
  },

  table: (group, object, [width, height, depth], material) => {
    const top = Math.min(0.04, height / 5)
    box(group, material, [width, top, depth], [0, height - top / 2, 0])
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) box(group, material, [0.05, height - top, 0.05], [x * (width / 2 - 0.06), (height - top) / 2, z * (depth / 2 - 0.06)])
    }
  },

  // Seat 0.45 m up, the back at -z: a person sitting on it faces +z.
  chair: (group, object, [width, height, depth], material) => {
    const seat = Math.min(0.45, height * 0.5)
    box(group, material, [width, 0.04, depth], [0, seat - 0.02, 0])
    box(group, material, [width, height - seat, 0.03], [0, seat + (height - seat) / 2, -depth / 2 + 0.015])
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) box(group, material, [0.035, seat - 0.04, 0.035], [x * (width / 2 - 0.03), (seat - 0.04) / 2, z * (depth / 2 - 0.03)])
    }
  },

  // Open at the front (+z): two sides, a back, and boards from the bottom to the top.
  shelves: (group, object, [width, height, depth], material) => {
    const boards = object.boards ?? 5
    for (const x of [-1, 1]) box(group, material, [0.025, height, depth], [x * (width / 2 - 0.0125), height / 2, 0])
    box(group, material, [width, height, 0.015], [0, height / 2, -depth / 2 + 0.0075])
    // Boards reach a little into the sides and the back, so no seam shows where they meet.
    for (let board = 0; board < boards; board++) box(group, material, [width - 0.03, 0.025, depth - 0.01], [0, 0.0125 + (height - 0.025) * board / Math.max(1, boards - 1), 0.005])
  },

  mannequin: (group, object, size, material) => group.add(mannequin(object, material)),

  // A slab on its centre with its screen on the front, +z.
  phone: (group, object, [width, height, depth], material) => {
    box(group, material, [width, height, depth], [0, 0, 0])
    screenFace(group, SCREENS.phone([width, height]), [0, 0, depth / 2 + 0.0004])
  },

  // A base on the table and a lid hinged at its back edge, open "open" degrees (90 is upright), with
  // its screen facing the person at +z.
  laptop: (group, object, [width, lid, depth], material) => {
    const base = 0.016
    box(group, material, [width, base, depth], [0, base / 2, 0])
    const hinge = new THREE.Group()
    hinge.position.set(0, base, -depth / 2 + 0.004)
    hinge.rotation.x = -THREE.MathUtils.degToRad((object.open ?? 110) - 90)
    box(hinge, material, [width, lid, 0.007], [0, lid / 2, 0.0035])
    screenFace(hinge, SCREENS.laptop([width, lid]), [0, lid / 2 + 0.002, 0.0074])
    group.add(hinge)
  },

  // A glowing bulb under a socket and a cord, and the point light it gives. Neither casts a shadow.
  bulb: (group, object) => {
    const cord = object.cord ?? 0.6
    const radius = object.radius ?? 0.06
    const glow = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 16).scale(1, 1.25, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 8, 8) }))
    const fitting = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.12, 0.12, 0.12), roughness: 0.6 })
    const socket = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.37, radius * 0.43, radius, 16), fitting)
    socket.position.y = radius * 1.5
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, cord, 6), fitting)
    wire.position.y = radius * 2 + cord / 2
    const light = new THREE.PointLight(0xffffff, 40 * (object.power ?? 1), 0, 2)
    group.add(glow, socket, wire, light)
    for (const mesh of [glow, socket, wire]) mesh.userData.noShadow = true
    group.userData.lights = [light]
  },
}
