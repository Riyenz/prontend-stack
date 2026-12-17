// 3D scenes: drawn grey with Three.js at their exact size, with a world-space checker, soft shadows,
// ambient occlusion and bulbs; walls with openings, the other building parts and the mannequin's
// poses; a pin names an object; a scene that asks for colour does not build; the camera from a shot's
// size and angle and its moves; labels that keep off a storyboard's marks.
// Run on its own: node test/blockout/scene.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { sceneToSvg } from '../../skills/blockout/scripts/scene.mjs'
import { cameraAt, framing, moveEnd, reach, shotAngle, shotSize } from '../../skills/blockout/scripts/scene/camera.mjs'
import { checkClean, checkPrompt, checkSameImage, download, DRAWN_TOLERANCE, here, pngSize, project, promptsOf, readRender, regionBoxes, renderLikeExport, repo, run, shotsDir } from './helpers.mjs'

const errors = []
const browser = await launchChromium()
const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage()
page.on('pageerror', error => errors.push(error.message))

// Writes the scenes of one round, builds it and returns what round.mjs printed.
function build(name, scenes, { code = 0 } = {}) {
  const roundDir = join(repo, '.blockout', name, 'round-1')
  mkdirSync(roundDir, { recursive: true })
  writeFileSync(join(repo, '.blockout', name, 'brief.md'), 'Output: 1600x900\nMedium: 3D\n')
  for (const [file, scene] of Object.entries(scenes)) writeFileSync(join(roundDir, file), JSON.stringify(scene, null, 2))
  const result = run('round.mjs', `.blockout/${name}/round-1`)
  assert.equal(result.code, code, result.out)
  return result.out
}
const built = (name, label) => join(repo, '.blockout', name, '.build/round-1', `${label}.svg`)
const size = [1600, 900]

// The desk: drawn grey at its exact size, a pin on an object names it, and it exports.
const deskDir = join(repo, '.blockout/desk')
cpSync(join(here, 'scene'), join(deskDir, 'round-1'), { recursive: true })
writeFileSync(join(deskDir, 'brief.md'), 'Output: 1600x900\nMedium: 3D\n')
const deskBuilt = run('round.mjs', '.blockout/desk/round-1')
assert.equal(deskBuilt.code, 0, deskBuilt.out)
assert.match(deskBuilt.out, /A-desk\.scene\.json: rendered in \d+\.\d s/)
const deskVerified = run('verify.mjs', '.blockout/desk/round-1')
assert.equal(deskVerified.code, 0, deskVerified.out)
assert.match(deskVerified.out, /screens: 1 {2}regions: 5 {2}problems: 0/)
for (const output of [deskBuilt.out, deskVerified.out]) assert.doesNotMatch(output, /medium:/, 'a scene round under "Medium: 3D" gives no medium warning')
const deskShot = join(deskDir, 'round-1-shots/A-desk.png')
assert.deepEqual(pngSize(deskShot), [1600, 900])
const desk = await readRender(page, built('desk', 'A-desk'), [])
assert.equal(desk.coloured, 0, 'the desk render is grey')
await page.goto(pathToFileURL(join(deskDir, 'round-1.html')).href)
await page.waitForSelector('body[data-ready="true"]')
await page.keyboard.press('c')
const laptop = await page.evaluate(() => {
  const frame = document.getElementById('screen')
  const box = frame.contentDocument.querySelector('#laptop path').getBoundingClientRect()
  const outer = frame.getBoundingClientRect()
  const scale = outer.width / frame.offsetWidth
  return [outer.x + (box.x + box.width / 2) * scale, outer.y + (box.y + box.height * 0.75) * scale]
})
await page.mouse.click(...laptop)
await page.locator('#note-text').waitFor()
assert.equal(await page.locator('#note-target').textContent(), '#laptop, labelled "laptop, open, screen to camera"')
if (shotsDir) await page.screenshot({ path: join(shotsDir, 'studio-scene.png') })
// Download from the studio while the note on #laptop is open: the PNGs export.mjs makes of the SVG
// the studio shows, and the note stays open on #laptop.
const deskClean = await download(page, () => page.click('#download-clean'))
// With labels is under Download's ▾.
const deskLabelled = await download(page, async () => {
  await page.click('#download-more')
  await page.click('#download-labels')
})
assert.deepEqual([basename(deskClean), basename(deskLabelled)], ['desk_round-1_A-desk.png', 'desk_round-1_A-desk_labels.png'])
assert.deepEqual(pngSize(deskClean), [1600, 900])
// verify.mjs drew the scene again after round.mjs, so the SVG to compare with is the studio's own.
const shownSvg = join(repo, 'shown', 'A-desk.svg')
mkdirSync(join(repo, 'shown'), { recursive: true })
writeFileSync(shownSvg, await page.evaluate(() => new XMLSerializer().serializeToString(document.getElementById('screen').contentDocument.querySelector('body > svg'))))
const deskRender = await renderLikeExport(shownSvg, [1600, 900])
const deskSame = [await checkSameImage(deskLabelled, deskRender.png), await checkSameImage(deskClean, deskRender.clean)]
await checkClean(shownSvg, deskLabelled, deskClean, { tolerance: DRAWN_TOLERANCE })
assert.equal(await page.locator('#note-text').isVisible(), true, 'the note stays open')
assert.equal(await page.locator('#note-target').textContent(), '#laptop, labelled "laptop, open, screen to camera"', 'and on #laptop')
const deskExported = run('export.mjs', '.blockout/desk/round-1')
assert.equal(deskExported.code, 0, deskExported.out)
assert.deepEqual(pngSize(join(deskDir, 'final/A-desk.png')), [1600, 900])
await checkClean(built('desk', 'A-desk'), join(deskDir, 'final/A-desk.png'), join(deskDir, 'final/A-desk.clean.png'))
const deskLayout = readFileSync(join(deskDir, 'final/layout.md'), 'utf8')
assert.ok(deskLayout.indexOf('- floor,') < deskLayout.indexOf('- desk,') && deskLayout.indexOf('- desk,') < deskLayout.indexOf('- mug,'), `scene regions run back to front:\n${deskLayout}`)
console.log(`ok  3D desk: grey, a pin on #laptop, exported with a clean PNG, and downloaded from the studio as both, as export.mjs draws them but for ${deskSame.map(({ count, most }) => `${count} pixels within ${most} grey levels`).join(' and ')}`)
// The desk's prompt: the camera and the light, every object, the 3D rules, and the text export.mjs
// writes to prompt.md.
const deskPrompt = await checkPrompt(page, { layout: deskLayout, label: 'A-desk', scene: true, size: '16:9, 1600 x 900' })
assert.match(deskPrompt, /^The camera has a 28 mm wide lens, 1\.5 m above the floor, looking down\. Lights: the sun high behind the camera on the left\. From back to front, with sizes as parts of the image: /m)
assert.ok(readFileSync(join(deskDir, 'final/prompt.md'), 'utf8').includes(`## A-desk.clean.png\n\n> Set in your image tool: 16:9, 1600 x 900\n\n${deskPrompt}\n`), 'prompt.md has the size line, then the studio\'s prompt')
console.log(`ok  3D desk prompt: camera, light, every object and the 3D rules, no size, as export.mjs writes it\n\n----- prompt -----\n${deskPrompt}\n----- end -----\n`)

// A ratio change on a 3D variant: the same scene with only its size at 9:16, as a screen of its own.
// The camera keeps its place, aim and lens, so the frame narrows round the same centre: each thing
// sits as many pixels from the middle as at 16:9. verify takes the size from the scene, not the
// Output line.
const lensCamera = { position: [1.4, 1.5, 1.6], lookAt: [0, 0.8, 0], lens: 35 }
const deskScene = JSON.parse(readFileSync(join(here, 'scene/A-desk.scene.json'), 'utf8'))
build('tall', { 'A-desk.scene.json': { ...deskScene, camera: lensCamera }, 'A-desk--9x16.scene.json': { from: 'A-desk.scene.json', size: [900, 1600] } })
const tallVerified = run('verify.mjs', '.blockout/tall/round-1')
assert.equal(tallVerified.code, 0, tallVerified.out)
assert.match(tallVerified.out, /screens: 2 {2}regions: \d+ {2}problems: 0/)
assert.match(readFileSync(built('tall', 'A-desk--9x16'), 'utf8'), /viewBox="0 0 900 1600"/)
assert.deepEqual(pngSize(join(repo, '.blockout/tall/round-1-shots/A-desk--9x16.png')), [900, 1600])
const fromMiddle = (box, [width, height]) => [(box[0] + box[2]) / 2 - width / 2, (box[1] + box[3]) / 2 - height / 2]
const [wideLaptop, tallLaptop] = [['A-desk', [1600, 900]], ['A-desk--9x16', [900, 1600]]].map(([label, frame]) => fromMiddle(regionBoxes(built('tall', label)).laptop, frame))
assert.ok(wideLaptop.every((value, axis) => Math.abs(value - tallLaptop[axis]) <= 2), `the laptop sits as far from the middle at 9:16 (${tallLaptop}) as at 16:9 (${wideLaptop})`)
const laptopAt = project(lensCamera, [0, 0.89, -0.1], [900, 1600])
const tallBox = regionBoxes(built('tall', 'A-desk--9x16')).laptop
assert.ok(laptopAt[0] > tallBox[0] && laptopAt[0] < tallBox[2] && laptopAt[1] > tallBox[1] && laptopAt[1] < tallBox[3], `the 35 mm camera puts the laptop at ${laptopAt.map(Math.round)}, inside its box ${tallBox}`)
console.log(`ok  3D at 9:16: 900 x 1600 from the same camera, the laptop ${tallLaptop.map(Math.round)} px from the middle as at 16:9; verify takes the size from the scene`)

// Faults: colour anywhere, an unknown shape, field, pose or joint, and an opening off its wall.
const scene = JSON.parse(readFileSync(join(here, 'scene/A-desk.scene.json'), 'utf8'))
const add = object => ({ ...scene, objects: [...scene.objects, object] })
const faults = {
  'colour': [add({ id: 'plant', label: 'plant', shape: 'sphere', size: [0.2], color: '#00ff00' }), '#plant: "color" is not a field of a sphere'],
  'texture': [add({ id: 'rug', label: 'rug', shape: 'plane', size: [2, 1], texture: 'rug.jpg' }), '#rug: "texture" is not a field of a plane'],
  'light-colour': [{ ...scene, light: { points: [{ position: [0, 2, 0], color: '#ffaa00' }] } }, '"color" is not a light field, and lights are white'],
  'sun-colour': [{ ...scene, light: { sun: { from: [1, 2, 1], color: 'orange' } } }, '"light.sun.color" is not a sun field; lights are white'],
  'checker-colour': [{ ...scene, checker: { size: 0.5, greys: ['#ff0000', '#00ff00'] } }, '"checker" is the square size in metres'],
  'background': [{ ...scene, background: '#87ceeb' }, '"background" is not a scene field'],
  'shape': [add({ id: 'sofa', label: 'sofa', shape: 'sofa' }), '"shape" is one of box, plane, sphere, cylinder, cone, wall, stairs, ceiling, extrude, counter, table, chair, shelves, mannequin, phone, laptop, bulb'],
  'pose': [add({ id: 'dancer', label: 'dancer', shape: 'mannequin', pose: 'dancing' }), '"pose" is one of standing, arms-out, walking, sitting, leaning, phone'],
  'joint': [add({ id: 'dancer', label: 'dancer', shape: 'mannequin', joints: { tail: 20 } }), '"joints" is angles in degrees by joint: waist, neck'],
  'opening': [add({ id: 'wall', label: 'wall', shape: 'wall', from: [-1, -1], to: [1, -1], height: 2.5, openings: [{ at: 1.8, width: 0.9, height: 2 }] }), '#wall: opening 1 runs past the end of the wall, which is 2.00 m long'],
  'preset': [{ ...scene, camera: 'aerial' }, '"camera" names "aerial", but "cameras" has no presets'],
}
for (const [name, [content, expected]] of Object.entries(faults)) {
  const out = build(`fault-${name}`, { 'A-desk.scene.json': content }, { code: 1 })
  assert.ok(out.includes(expected), `scene fault "${name}": expected "${expected}" in:\n${out}`)
}
// An object out of shot is no fault: a shot of a shared room leaves some of it out. It has no region.
const unseen = build('unseen', { 'A-desk.scene.json': add({ id: 'poster', label: 'poster', shape: 'box', size: [0.5, 0.7, 0.01], position: [0, 1, 6] }) })
assert.match(unseen, /#poster: the camera does not see it, so it has no region in this shot/)
assert.equal(regionBoxes(built('unseen', 'A-desk')).poster, undefined)
console.log(`ok  3D faults refused: ${Object.keys(faults).join(', ')}; an object out of shot warns`)

// The checker is fixed to the world: on a wall whose middle is off the grid by a quarter square, the
// greys still change at whole half metres of x, and stay the same within each square. With
// "checker": false the wall is one grey.
const wallCamera = { position: [0, 1, 6], lookAt: [0, 1, 0], lens: 50 }
const checkerScene = {
  size,
  checker: 0.5,
  light: { fill: 1.5, ao: false },
  camera: wallCamera,
  objects: [{ id: 'wall', label: 'wall', shape: 'box', size: [4, 2, 0.1], position: [0.25, 1, 0] }],
}
// The "floor" look, a storyboard's: the wall plain, the floor a faint checker of metre squares.
const floored = { ...checkerScene, checker: 'floor', objects: [...checkerScene.objects, { id: 'floor', label: 'floor', shape: 'plane', size: [10, 10] }] }
build('checker', { 'A-checker.scene.json': checkerScene, 'B-plain.scene.json': { from: 'A-checker.scene.json', checker: false }, 'C-floor.scene.json': floored })
const checkerPrompts = promptsOf(join(repo, '.blockout/checker/round-1.html'))
assert.match(checkerPrompts['A-checker'], /The checker is a scale grid, not a material: draw no checker tiles\./)
assert.doesNotMatch(checkerPrompts['B-plain'], /checker/i, 'a scene without a checker has no checker rule')
const edges = [-1.5, -1, -0.5, 0, 0.5, 1, 1.5]
const along = x => project(wallCamera, [x, 1.25, 0.05], size)
const samples = edges.flatMap(edge => [edge - 0.12, edge + 0.12, edge + 0.38]).map(along)
for (const [label, checkered] of [['A-checker', true], ['B-plain', false], ['C-floor', false]]) {
  const { greys, coloured } = await readRender(page, built('checker', label), samples)
  assert.equal(coloured, 0, `${label}: the render is grey`)
  edges.forEach((edge, index) => {
    const [before, after, further] = greys.slice(index * 3, index * 3 + 3)
    if (checkered) {
      assert.ok(Math.abs(before - after) > 20, `${label}: the checker changes at x = ${edge} m (${before} to ${after})`)
      assert.ok(Math.abs(after - further) < 8, `${label}: one square from x = ${edge} m holds one grey (${after}, ${further})`)
    }
    else assert.ok(Math.abs(before - after) < 8, `${label}: a wall without a checker is one grey (${before}, ${after} at x = ${edge} m)`)
  })
}
const floorGreys = (await readRender(page, built('checker', 'C-floor'), [-0.5, 0.5].map(x => project(wallCamera, [x, 0, 0.5], size)))).greys
assert.ok(Math.abs(floorGreys[0] - floorGreys[1]) > 3, `C-floor: the floor keeps a faint checker (${floorGreys.join(', ')})`)

// Soft shadows: under a slab lit from straight above, the floor is dark; beside it, lit.
const shadowCamera = { position: [0, 3.5, 5], lookAt: [0, 0, 0], lens: 35 }
build('shadow', {
  'A-shadow.scene.json': {
    size,
    checker: false,
    light: { sun: { from: [0, 1, 0], power: 3 }, fill: 0.4, ao: false },
    camera: shadowCamera,
    objects: [
      { id: 'floor', label: 'floor', shape: 'plane', size: [10, 10] },
      { id: 'slab', label: 'slab', shape: 'box', size: [1, 0.1, 1], position: [0, 1.5, 0] },
    ],
  },
})
const [shaded, lit] = (await readRender(page, built('shadow', 'A-shadow'), [[0, 0, 0], [2, 0, 0]].map(point => project(shadowCamera, point, size)))).greys
assert.ok(shaded < lit * 0.6, `the slab casts a shadow: ${shaded} under it, ${lit} beside it`)
console.log(`ok  3D look: a world-space checker in two greys, plain where switched off, on the floor only in the "floor" look; a shadow at ${Math.round(shaded / lit * 100)}% of the light beside it`)

// Walls with openings: a box behind the wall is seen through the door and one through the window,
// and the solid wall hides both. A preset camera looks through the door; ambient occlusion darkens
// the floor along the foot of the wall; "each" makes every copy of the posts its own region.
const front = { at: [0, 6], eye: 1.5, lookAt: [0, 1.3, 0], lens: 30 }
const room = {
  size,
  light: { sun: { from: [1, 2, 3] }, fill: 0.6 },
  cameras: { front, door: { position: [-1.5, 1.2, 1.6], lookAt: [-1.5, 0.8, -2], lens: 24 } },
  camera: 'front',
  objects: [
    { id: 'floor', label: 'floor', shape: 'plane', size: [12, 12] },
    { id: 'wall', label: 'wall, a door and a window', shape: 'wall', from: [-3, 0], to: [3, 0], height: 3, openings: [{ at: 1.5, width: 1, height: 2.1 }, { at: 4.5, width: 1.2, height: 1, sill: 1.1 }] },
    { id: 'through-door', label: 'box through the door', shape: 'box', size: [0.6, 1.2, 0.3], position: [-1.5, 0.6, -2] },
    { id: 'through-window', label: 'box through the window', shape: 'box', size: [0.6, 0.5, 0.3], position: [1.5, 1.6, -2] },
    { id: 'post', label: 'post', shape: 'box', size: [0.15, 0.8, 0.15], position: [1.6, 0.4, 1.5], mirror: 'x', repeat: { count: 2, step: [0, 0, 1] }, each: true },
  ],
}
const solid = { ...room, objects: room.objects.map(object => object.id === 'wall' ? { ...object, openings: [] } : object) }
const roomOut = build('room', {
  'A-room.scene.json': room,
  'B-door.scene.json': { from: 'A-room.scene.json', camera: 'door' },
  'C-flat.scene.json': { from: 'A-room.scene.json', light: { sun: { from: [1, 2, 3] }, fill: 0.6, ao: false } },
  'D-solid.scene.json': solid,
})
const roomBoxes = regionBoxes(built('room', 'A-room'))
for (const id of ['through-door', 'through-window', 'post-1', 'post-2', 'post-3', 'post-4']) assert.ok(roomBoxes[id], `A-room has a region #${id}: ${Object.keys(roomBoxes)}`)
const [doorLeft, doorRight] = [-2, -1].map(x => project({ position: [0, 1.5, 6], lookAt: front.lookAt, lens: 30 }, [x, 0, 0.1], size)[0])
assert.ok(roomBoxes['through-door'][0] >= doorLeft - 4 && roomBoxes['through-door'][2] <= doorRight + 4, 'the box behind the door shows only in the doorway')
for (const id of ['through-door', 'through-window']) assert.match(roomOut, new RegExp(`D-solid\\.scene\\.json: #${id}: it is in frame but hidden behind #wall`))
const doorBoxes = regionBoxes(built('room', 'B-door'))
const width = box => box[2] - box[0]
assert.ok(width(doorBoxes['through-door']) > width(roomBoxes['through-door']) * 1.8, 'the "door" camera preset frames the box through the door')
const foot = [[2.25, 0.1, 0.1], [2.25, 1.1, 0.1]].map(point => project({ position: [0, 1.5, 6], lookAt: front.lookAt, lens: 30 }, point, size))
const [occluded, open] = (await readRender(page, built('room', 'A-room'), foot)).greys
const [flatFoot, flatOpen] = (await readRender(page, built('room', 'C-flat'), foot)).greys
assert.ok(occluded < flatFoot - 6 && Math.abs(open - flatOpen) < 4, `ambient occlusion darkens the foot of the wall only: ${occluded} with it, ${flatFoot} without; higher up ${open}, ${flatOpen}`)
const roomVerified = run('verify.mjs', '.blockout/room/round-1')
assert.equal(roomVerified.code, 0, roomVerified.out)
console.log('ok  3D walls: a door and a window cut through, a solid wall hides what is behind; a camera preset through the door; ambient occlusion at the foot of the wall; one region per post; verify pins every region')

// The other building parts each build and show, and a bulb lights a pool on the floor under it in a
// room lit by little else.
const partsCamera = { position: [0, 1.7, 7.5], lookAt: [0, 1.1, 0], lens: 24 }
build('parts', {
  'A-parts.scene.json': {
    size,
    checker: 0.5,
    light: { fill: 0.05 },
    camera: partsCamera,
    objects: [
      { id: 'floor', label: 'floor', shape: 'plane', size: [14, 14] },
      { id: 'ceiling', label: 'ceiling, octagonal recess', shape: 'ceiling', size: [14, 14], position: [0, 3.4, 0], recess: { sides: 8, radius: 1.6, depth: 0.8, steps: 2 } },
      { id: 'stairs', label: 'stairs', shape: 'stairs', size: [1.2, 1.6, 2.4], position: [-4, 0, -2], rotation: [0, 90, 0] },
      { id: 'platform', label: 'L-shaped platform', shape: 'extrude', points: [[0, 0], [2, 0], [2, 0.8], [0.8, 0.8], [0.8, 2], [0, 2]], height: 0.3, position: [2, 0, -3] },
      { id: 'table', label: 'table', shape: 'table', position: [-1.6, 0, 1] },
      { id: 'chair', label: 'chair', shape: 'chair', position: [-1.6, 0, 1.75], rotation: [0, 180, 0] },
      { id: 'shelves', label: 'shelves', shape: 'shelves', position: [0, 0, -4] },
      { id: 'counter', label: 'counter', shape: 'counter', size: [1.6, 1, 0.6], position: [2.5, 0, 1] },
      { id: 'bulb', label: 'bulb', shape: 'bulb', position: [0, 2.4, 0], cord: 0.8, power: 1 },
    ],
  },
})
const partBoxes = regionBoxes(built('parts', 'A-parts'))
for (const id of ['ceiling', 'stairs', 'platform', 'table', 'chair', 'shelves', 'counter', 'bulb']) assert.ok(partBoxes[id], `the parts scene shows #${id}`)
// Two floor squares of the same grey, one under the bulb and one 3 m along the floor from it.
const [pool, corner] = (await readRender(page, built('parts', 'A-parts'), [[0.25, 0, 0.75], [0.25, 0, 3.75]].map(point => project(partsCamera, point, size)))).greys
assert.ok(pool > corner + 60, `the bulb lights a pool under it: ${pool} under the bulb, ${corner} 3 m away`)
console.log(`ok  3D parts: ceiling recess, stairs, extrusion, table, chair, shelves, counter and bulb; the floor under the bulb at grey ${Math.round(pool)}, 3 m away at ${Math.round(corner)}`)

// The mannequin: 1.75 m standing, wider with its arms out, lower sitting, reaching forward leaning, a
// long stride walking, an arm raised by a joint angle, and a phone in hand. Each is a region a pin names.
const figureCamera = { at: [0, 20], eye: 0.9, lookAt: [0, 0.9, 0], lens: 50 }
const figures = {
  'one-arm': [-6, 0, { joints: { 'right-shoulder': [0, 90] } }],
  'standing': [-4.4, 0],
  'arms-out': [-2.6, 0],
  'sitting': [-0.8, 0],
  'walking': [0.8, 90],
  'profile': [2.2, 90, { pose: 'standing' }],
  'leaning': [3.6, 90],
  'phone': [5.2, 0],
}
build('figures', {
  'A-figures.scene.json': {
    size,
    light: { sun: { from: [1, 2, 3] }, fill: 0.6 },
    camera: figureCamera,
    objects: [
      { id: 'floor', label: 'floor', shape: 'plane', size: [16, 8] },
      ...Object.entries(figures).map(([id, [x, turn, extra]]) => ({ id, label: `${id} figure`, shape: 'mannequin', pose: id === 'one-arm' ? 'standing' : id, position: [x, 0, 0], rotation: [0, turn, 0], ...extra })),
    ],
  },
})
const figureBoxes = regionBoxes(built('figures', 'A-figures'))
const tall = box => box[3] - box[1]
const camera = { position: [0, 0.9, 20], lookAt: figureCamera.lookAt, lens: 50 }
const expected = project(camera, [-4.4, 0, 0], size)[1] - project(camera, [-4.4, 1.75, 0], size)[1]
const standing = figureBoxes.standing
assert.ok(Math.abs(tall(standing) - expected) < expected * 0.05, `standing is 1.75 m: ${tall(standing)} px for ${Math.round(expected)} px`)
assert.ok(width(figureBoxes['arms-out']) > width(standing) * 2.5, 'arms out is wider than standing')
assert.ok(tall(figureBoxes.sitting) < tall(standing) * 0.8, 'sitting is lower than standing')
assert.ok(width(figureBoxes.leaning) > width(figureBoxes.profile) * 1.8, 'leaning reaches forward')
assert.ok(width(figureBoxes.walking) > width(figureBoxes.profile) * 1.8, 'walking takes a stride')
assert.ok(width(figureBoxes['one-arm']) > width(standing) + 0.45 * expected / 1.75, 'a joint angle raises one arm')
assert.ok(figureBoxes.phone, 'the phone pose builds')
const figuresVerified = run('verify.mjs', '.blockout/figures/round-1')
assert.match(promptsOf(join(repo, '.blockout/figures/round-1.html'))['A-figures'], /The mannequin stands in for a real person in the same pose\.$/)
assert.equal(figuresVerified.code, 0, figuresVerified.out)
// The narrow profile figure's label sits beside it; the studio's box hugs the figure, not the label.
await page.goto(pathToFileURL(join(repo, '.blockout/figures/round-1.html')).href)
await page.waitForSelector('body[data-ready="true"]')
await page.keyboard.press('c')
const profileAt = await page.evaluate(() => {
  const frame = document.getElementById('screen')
  const box = frame.contentDocument.querySelector('#profile path').getBoundingClientRect()
  const outer = frame.getBoundingClientRect()
  const scale = outer.width / frame.offsetWidth
  return [outer.x + (box.x + box.width / 2) * scale, outer.y + (box.y + box.height * 0.35) * scale]
})
await page.mouse.move(...profileAt)
await page.waitForSelector('#hover-box:not([hidden])')
const hoverBox = await page.evaluate(() => ['left', 'top', 'width', 'height'].map(side => Number.parseFloat(document.getElementById('hover-box').style[side])))
const profile = figureBoxes.profile
const percent = [profile[0] / 16, profile[1] / 9, width(profile) / 16, tall(profile) / 9]
assert.ok(hoverBox.every((value, index) => Math.abs(value - percent[index]) < 0.3), `the box round #profile is ${hoverBox}%, the figure is ${percent.map(Math.round)}%`)
if (shotsDir) await page.screenshot({ path: join(shotsDir, 'studio-figure.png') })
console.log(`ok  3D mannequin: standing ${Math.round(tall(standing) / expected * 175)} cm, and the poses ${Object.keys(figures).join(', ')} are each a region verify pins, boxed without their labels`)

// Labels: each sits on its object, or off it with a leader to a dot on it, and none overlaps another,
// crosses the image's edge, loses words or covers the person. The greybox hall's two shots and a
// crowded shelf, measured in the SVG the studio shows; verify.mjs draws each scene again and gets the
// same layout.
const jar = { id: 'jar', label: 'jar of dried beans, glass, lid on', shape: 'cylinder', size: [0.05, 0.14], position: [-1.1, 1.09, -0.4], repeat: { count: 12, step: [0.2, 0, 0] }, each: true }
const scenes = {
  ...Object.fromEntries(['hall.json', 'A-wide.scene.json', 'B-counter.scene.json'].map(file => [file, JSON.parse(readFileSync(join(here, 'hall', file), 'utf8'))])),
  'C-shelf.scene.json': {
    size,
    camera: { position: [0, 1.4, 3.2], lookAt: [0, 1, 0], lens: 35 },
    objects: [
      { id: 'floor', label: 'floor, worn concrete', shape: 'plane', size: [8, 8] },
      { id: 'wall', label: 'back wall, plain plaster', shape: 'wall', from: [-4, -0.6], to: [4, -0.6], height: 3 },
      { id: 'shelf', label: 'shelf, one long board', shape: 'box', size: [2.6, 0.04, 0.3], position: [0, 1, -0.4] },
      jar,
      { ...jar, id: 'tin', label: 'tin of tomatoes, label facing out', shape: 'box', size: [0.08, 0.1, 0.08], position: [-1, 0.55, -0.4], repeat: { count: 11, step: [0.2, 0, 0] } },
      { id: 'person', label: 'person reaching for a jar, 1.75 m', shape: 'mannequin', position: [1.6, 0, -0.1], rotation: [0, -60, 0] },
      { id: 'bulb', label: 'bare bulb', shape: 'bulb', position: [-0.6, 2, 0.2], cord: 0.6 },
    ],
  },
}
build('labels', scenes)
// Each shot's labels by object id; A-wide takes its objects from hall.json.
const labelsOf = shot => Object.fromEntries((scenes[`${shot}.scene.json`].objects ?? scenes['hall.json'].objects).map(object => [object.id, object.label]))
// Every region of a built SVG: its label as drawn with its halo, its blocks, and its leader if any.
async function labelsIn(svgFile) {
  await page.goto(pathToFileURL(svgFile).href)
  return page.evaluate(() => [...document.querySelectorAll('g[id]')].map((group) => {
    const text = group.querySelector(':scope > text')
    const halo = Number(text.getAttribute('stroke-width')) / 2
    const { x, y, width, height } = text.getBBox()
    const leader = document.querySelector(`path.leader[data-region="${group.id}"]`)
    const dot = document.querySelector(`circle.leader[data-region="${group.id}"]`)
    return {
      id: group.id,
      text: text.textContent,
      box: [x - halo, y - halo, x + width + halo, y + height + halo],
      rects: [...group.querySelector(':scope > path').getAttribute('d').matchAll(/M(\d+) (\d+)h(\d+)v(\d+)/g)].map(match => match.slice(1).map(Number)),
      leader: leader && { from: leader.getAttribute('d').match(/^M([\d.]+) ([\d.]+)/).slice(1).map(Number), dot: ['cx', 'cy'].map(name => Number(dot.getAttribute(name))) },
      parts: document.querySelectorAll(`.leader[data-region="${group.id}"]`).length,
    }
  }))
}
const overlaps = (a, b) => Math.min(a[2], b[2]) > Math.max(a[0], b[0]) && Math.min(a[3], b[3]) > Math.max(a[1], b[1])
const covers = (rects, box) => rects.some(([x, y, w, h]) => overlaps([x, y, x + w, y + h], box))
const around = ([x, y], reach) => [x - reach, y - reach, x + reach, y + reach]
function checkLabels(name, labels, [imageWidth, imageHeight]) {
  const labelOf = labelsOf(name)
  const subject = labels.find(label => label.id === 'person')
  for (const label of labels) {
    const where = `${name}: the label of #${label.id}`
    assert.equal(label.text, labelOf[label.id] ?? labelOf[label.id.replace(/-\d+$/, '')], `${where} is whole`)
    const [left, top, right, bottom] = label.box
    assert.ok(left >= 0 && top >= 0 && right <= imageWidth && bottom <= imageHeight, `${where} crosses the image's edge: ${label.box.map(Math.round)}`)
    const middle = [(left + right) / 2, (top + bottom) / 2]
    if (label.leader) {
      assert.equal(label.parts, 3, `${where} has a line, its halo and a dot`)
      assert.ok(covers(label.rects, around(label.leader.dot, 0.5)), `${where} has its dot on #${label.id}`)
      assert.ok(!covers(label.rects, around(middle, 2)), `${where} has a leader but sits on #${label.id}`)
      const [x, y] = label.leader.from
      const edge = Math.min(Math.abs(x - left), Math.abs(x - right), Math.abs(y - top), Math.abs(y - bottom))
      assert.ok(edge <= 1.5 && x >= left - 1.5 && x <= right + 1.5 && y >= top - 1.5 && y <= bottom + 1.5, `${where}: its leader starts at the label, ${label.leader.from} for ${label.box.map(Math.round)}`)
    }
    else {
      assert.equal(label.parts, 0, `${where} has part of a leader`)
      assert.ok(covers(label.rects, around(middle, 4)), `${where} has no leader but sits off #${label.id}`)
    }
    if (subject) assert.ok(!covers(subject.rects, label.box), `${where} covers the person`)
  }
  for (const [index, label] of labels.entries()) {
    for (const other of labels.slice(index + 1)) assert.ok(!overlaps(label.box, other.box), `${name}: the labels of #${label.id} and #${other.id} overlap`)
  }
  return labels.filter(label => label.leader).map(label => label.id)
}
const shots = { 'A-wide': [1600, 900], 'B-counter': [1280, 1600], 'C-shelf': size }
const firstRun = Object.fromEntries(Object.keys(shots).map(label => [label, readFileSync(built('labels', label), 'utf8')]))
const moved = {}
for (const [label, frame] of Object.entries(shots)) moved[label] = checkLabels(label, await labelsIn(built('labels', label)), frame)
assert.ok(moved['B-counter'].includes('person') && moved['B-counter'].includes('book'), `B-counter: the person's and the book's labels move off the person, with leaders: ${moved['B-counter']}`)
assert.ok(moved['C-shelf'].length >= 12, `C-shelf: the jars and tins are too small for their labels, so most get leaders: ${moved['C-shelf']}`)
const labelsVerified = run('verify.mjs', '.blockout/labels/round-1')
assert.equal(labelsVerified.code, 0, labelsVerified.out)
const layoutOf = svg => svg.replace(/href="data:[^"]*"/, '')
for (const label of Object.keys(shots)) assert.equal(layoutOf(readFileSync(built('labels', label), 'utf8')), layoutOf(firstRun[label]), `${label}: a second render lays the labels out the same`)
if (shotsDir) for (const label of Object.keys(shots)) cpSync(join(repo, '.blockout/labels/round-1-shots', `${label}.png`), join(shotsDir, `labels-${label}.png`))
console.log(`ok  3D labels: none overlaps, crosses the edge, loses words or covers the person, in the hall's two shots and a crowded shelf, the same on a second render; leaders only for labels off their objects (${Object.entries(moved).map(([label, ids]) => `${label}: ${ids.length}`).join(', ')})`)

// The camera from a shot's size and angle, and its moves: plain math the build, the render page and
// the studio share.
assert.deepEqual(['extreme close-up', 'medium close-up', 'Wide', 'MS', 'close up', 'banana'].map(shotSize), ['ECU', 'MCU', 'WS', 'MS', 'CU', null])
assert.deepEqual(['eye level', 'high', 'slightly low', 'overhead', 'worm\'s eye'].map(shotAngle), ['eye', 30, -8, 78, -50])
const standingPerson = { person: true, box: { min: [-0.3, 0, -0.2], max: [0.3, 1.75, 0.2] }, top: 1.75, height: 1.75, axis: [0, 0], front: [0, 0, 1] }
const across = 16 / 9
const ms = framing({ subject: standingPerson, size: 'MS', angle: 'eye level', aspect: across })
const [, down] = reach(35, across)
const distanceOf = view => Math.hypot(...view.position.map((value, index) => value - view.lookAt[index]))
assert.equal(ms.lens, 35)
assert.ok(Math.abs(ms.lookAt[1] - (1.75 - 0.215 * 1.75)) < 1e-3 && ms.position[2] > 0, `MS at eye level looks at the chest from in front: ${JSON.stringify(ms)}`)
assert.ok(Math.abs(distanceOf(ms) * down * 2 - 0.55 * 1.75) < 1e-3, 'MS shows 0.55 of the standing height')
assert.ok(framing({ subject: standingPerson, size: 'MS', angle: 'eye level', turn: 90, aspect: across }).position[0] > 1, 'turn 90 goes round to the person\'s left')
const high = framing({ subject: standingPerson, size: 'CU', angle: 'high', aspect: across })
assert.ok(Math.abs(Math.asin((high.position[1] - high.lookAt[1]) / distanceOf(high)) * 180 / Math.PI - 30) < 0.1, 'a high angle is 30 degrees above')
assert.deepEqual(cameraAt(ms, 'push-in', 'slow', 0), ms, 'a move starts at the framing')
assert.ok(Math.abs(distanceOf(cameraAt(ms, 'push-in', 'slow', 1)) / distanceOf(ms) - (1 - 0.4 * 0.6)) < 1e-6, 'a slow push-in ends 0.24 closer')
const panned = cameraAt(ms, 'pan-right', '', 1)
assert.deepEqual(panned.position, ms.position, 'a pan turns the camera where it stands')
assert.ok(panned.lookAt[0] > ms.lookAt[0], 'a pan right looks to the camera\'s right, +x for a camera facing -z')
assert.deepEqual(moveEnd('push-in', 'slow', 35, across).map(value => Math.round(value * 100) / 100), [0.12, 0.12, 0.88, 0.88])
assert.equal(moveEnd('static', '', 35, across), null)
console.log('ok  3D camera: shot sizes and angles in words, the framing at a size and angle, turned round the subject, and the moves from it')

// A frame camera puts itself from the size and angle; labels keep off the marks a storyboard draws.
const framed = { size, camera: { frame: 'person', size: 'MS', angle: 'eye level' }, objects: [
  { id: 'floor', label: 'floor, worn concrete', shape: 'plane', size: [8, 8] },
  { id: 'wall', label: 'back wall, plain plaster', shape: 'wall', from: [-4, -1.5], to: [4, -1.5], height: 3 },
  { id: 'person', label: 'person, arms at her sides', shape: 'mannequin', position: [0, 0, 0] },
] }
const unmarked = await sceneToSvg(browser, framed)
assert.deepEqual(unmarked.problems, [])
assert.ok(Math.abs(unmarked.camera.lookAt[1] - (1.75 - 0.215 * 1.75)) < 0.05 && unmarked.camera.lens === 35, `the frame camera is MS at eye level: ${JSON.stringify(unmarked.camera)}`)
const marked = unmarked.labels.person
const clear = { boxes: [[marked[0] - 40, marked[1] - 40, marked[2] + 40, marked[3] + 40]], lines: [[[0, size[1] * 0.86], [size[0], size[1] * 0.86]]] }
const kept = await sceneToSvg(browser, framed, { clear })
for (const [id, box] of Object.entries(kept.labels)) {
  assert.ok(!overlaps(box, clear.boxes[0]), `#${id}'s label keeps off the marked box: ${box.map(Math.round)}`)
  assert.ok(!(box[1] < size[1] * 0.86 && box[3] > size[1] * 0.86), `#${id}'s label keeps off the marked line: ${box.map(Math.round)}`)
}
console.log('ok  3D frame camera: placed from the shot\'s size and angle; labels keep off the storyboard\'s marks')

// What the camera cannot show well warns: a thing wholly or mostly behind another, a phone edge-on, a
// real screen facing away. A door on a shopfront and a table behind the person at it are how a
// place looks, so they do not.
const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const hiding = { size, checker: 'floor', camera: { position: [0, 1.2, 4], lookAt: [0, 1, 0], lens: 35 }, objects: [
  { id: 'floor', label: 'Floor', shape: 'plane', size: [12, 12] },
  { id: 'person', label: 'Person', shape: 'box', size: [0.5, 1.7, 0.3], position: [0, 0.85, 0] },
  { id: 'mug', label: 'Mug', shape: 'cylinder', size: [0.05, 0.1], position: [0, 0.85, -1] },
  { id: 'cup', label: 'Cup', shape: 'cylinder', size: [0.12, 0.2], position: [0.3, 0.85, -1] },
  { id: 'table', label: 'Table', shape: 'table', size: [0.7, 0.75, 0.5], position: [0, 0, -0.6] },
  { id: 'shopfront', label: 'Shopfront', shape: 'box', size: [1.2, 2.2, 0.2], position: [-1.4, 1.1, -2.5] },
  { id: 'door', label: 'Door', shape: 'box', size: [1, 2, 0.06], position: [-1.4, 1, -2.37] },
  { id: 'phone', label: 'Phone', shape: 'phone', position: [1.2, 1.2, 0], rotation: [0, 90, 0] },
  { id: 'shown', label: 'Real screen', shape: 'phone', position: [-0.8, 1.2, 1], rotation: [0, 180, 0] },
] }
const { warnings: hidden } = await sceneToSvg(browser, hiding, { screens: { shown: pixel } })
assert.ok(hidden.includes('#mug: it is in frame but hidden behind #person; move one of them, or turn the camera with "turn"'), hidden.join('\n'))
assert.ok(hidden.some(line => /^#cup: \d+% of it is hidden behind #person/.test(line)), hidden.join('\n'))
assert.ok(hidden.some(line => /^#phone: it is turned \d+° from the camera, so it shows as a sliver/.test(line)), hidden.join('\n'))
assert.ok(hidden.includes('#shown: its real screen faces away from the camera; turn it towards the camera'), hidden.join('\n'))
for (const id of ['person', 'table', 'shopfront', 'door']) assert.ok(!hidden.some(line => line.startsWith(`#${id}:`)), `#${id} does not warn: ${hidden.join('\n')}`)
console.log('ok  3D hidden: a mug behind the person and a cup mostly behind, a phone edge-on, a real screen facing away warn; a door on its shopfront and a table behind the person do not')

// A split screen: two panels side by side, each its own camera and set, one framed from a shot size
// and one from a set file, with a white gap between them and a band across both. Picture in
// picture: a later panel lies over an earlier one, whose regions and labels keep out from under it.
const shop = (owner, counter) => [
  { id: `${owner}-floor`, label: 'floor', shape: 'plane', size: [8, 8] },
  { id: `${owner}-wall`, label: 'back wall', shape: 'wall', from: [-4, -1.5], to: [4, -1.5], height: 3 },
  { id: counter, label: 'counter', shape: 'counter', size: [1.6, 1, 0.6], position: [0, 0, -0.8] },
  { id: owner, label: 'owner with a phone', shape: 'mannequin', pose: 'phone', position: [0, 0, 0] },
]
const left = [0, 0, 795, 900]
const right = [805, 0, 795, 900]
const split = {
  size,
  light: { sun: { from: [1, 2, 3] }, fill: 0.6 },
  panels: [
    { box: left, camera: { frame: 'owner-a', size: 'MS', angle: 'eye level' }, objects: shop('owner-a', 'counter-a') },
    { box: right, from: 'b-shop.json' },
  ],
  flat: [{ id: 'super', label: 'super: Same morning', box: [560, 760, 480, 100] }],
}
const inset = [1080, 60, 460, 300]
build('panels', {
  'b-shop.json': { camera: { position: [0.6, 1.5, 3.2], lookAt: [0, 1.1, 0], lens: 35 }, objects: shop('owner-b', 'counter-b') },
  'A-split.scene.json': split,
  'B-inset.scene.json': {
    size,
    panels: [
      { box: [0, 0, 1600, 900], camera: { position: [0, 1.6, 5], lookAt: [0, 1, 0], lens: 35 }, objects: shop('owner-a', 'counter-a') },
      { box: inset, camera: { frame: 'phone', size: 'CU' }, objects: [{ id: 'desk', label: 'desk', shape: 'box', size: [1.2, 0.04, 0.6], position: [0, 0.73, 0] }, { id: 'phone', label: 'phone on the desk', shape: 'phone', position: [0, 0.76, 0], rotation: [-80, 0, 0] }] },
    ],
  },
})
const panelsVerified = run('verify.mjs', '.blockout/panels/round-1')
assert.equal(panelsVerified.code, 0, panelsVerified.out)
assert.match(panelsVerified.out, /screens: 2 {2}regions: \d+ {2}problems: 0/)
const splitBoxes = regionBoxes(built('panels', 'A-split'))
const within = (box, [x, y, w, h]) => box[0] >= x && box[1] >= y && box[2] <= x + w && box[3] <= y + h
for (const id of ['owner-a', 'counter-a', 'owner-a-wall']) assert.ok(within(splitBoxes[id], left), `#${id} stays in the left panel: ${splitBoxes[id]}`)
for (const id of ['owner-b', 'counter-b', 'owner-b-wall']) assert.ok(within(splitBoxes[id], right), `#${id}, from b-shop.json, stays in the right panel: ${splitBoxes[id]}`)
assert.ok(tall(splitBoxes['owner-a']) > 700, `MS frames owner A from the waist up in a tall panel: ${tall(splitBoxes['owner-a'])} px of 900`)
assert.deepEqual(splitBoxes.super, [560, 760, 1040, 860], 'the band lies across both panels')
const frameGreys = async (svgFile, points) => (await readRender(page, svgFile, points, { frame: true })).greys
const [gap, inLeft] = await frameGreys(built('panels', 'A-split'), [[800, 200], [400, 200]])
assert.ok(gap > 252 && inLeft < 245, `the gap between the panels is white (${gap}), the panel is not (${inLeft})`)
assert.match(promptsOf(join(repo, '.blockout/panels/round-1.html'))['A-split'], /A split screen of two panels, each its own shot\. The left panel: The camera has a \d+ mm .*\. The right panel: The camera has a 35 mm wide lens, 1\.5 m above the floor/)
const insetRegions = await labelsIn(built('panels', 'B-inset'))
const [ix, iy, iw, ih] = inset
const cell = 4 // the size of a region's blocks, as scene.mjs draws them
const under = [ix + cell, iy + cell, ix + iw - cell, iy + ih - cell]
for (const region of insetRegions.filter(found => found.id.startsWith('owner-a') || found.id === 'counter-a')) {
  assert.ok(!covers(region.rects, under), `#${region.id} of the full-frame panel owns no pixels under the inset`)
  assert.ok(!overlaps(region.box, [ix, iy, ix + iw, iy + ih]), `#${region.id}'s label keeps out from under the inset: ${region.box.map(Math.round)}`)
}
assert.ok(within(regionBoxes(built('panels', 'B-inset')).phone, inset), 'the phone is drawn in the inset')
console.log('ok  3D panels: a split screen draws each panel from its own camera into its box, one framed from MS and one from a set file, a white gap between, a band across both, and a prompt per panel; an inset panel keeps the regions and labels under it out')

// Panel faults: a camera beside "panels", a box off the frame, one id in two panels.
const panelFaults = {
  'camera-beside': [{ ...split, camera: split.panels[0].camera }, '"camera" goes in each panel when the scene has "panels"'],
  'box-off': [{ ...split, panels: [split.panels[0], { ...split.panels[0], box: [805, 0, 900, 900], objects: shop('owner-b', 'counter-b') }] }, 'panel 2: "box" is [x, y, width, height] in whole pixels, inside the frame'],
  'same-id': [{ ...split, panels: [split.panels[0], { ...split.panels[0], box: right }] }, 'panel 2: #owner-a: the id is used in panel 1 too; each id names one region of the frame'],
}
for (const [name, [content, expected]] of Object.entries(panelFaults)) {
  const out = build(`panel-${name}`, { 'b-shop.json': {}, 'A-split.scene.json': content }, { code: 1 })
  assert.ok(out.includes(expected), `panel fault "${name}": expected "${expected}" in:\n${out}`)
}
console.log(`ok  3D panel faults: ${Object.keys(panelFaults).join(', ')} each fail the build and name the fix`)

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
