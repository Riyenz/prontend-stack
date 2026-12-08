import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { CACHE } from '../../design-loop/scripts/labs.mjs'

// The film's music bed carved under the voice, as HyperFrames' own voiceover carve does it: cuts in the
// bands the voice speaks in, each following the voice's level in its band, and a gain that holds the
// bed under the voice while it speaks and opens in its pauses. The analysis is @hyperframes/core's, of
// the version that renders the film, fetched once into the cache; HyperFrames plays what it writes
// while it renders.

const run = promisify(execFile)
const RATE = 48000
const loaded = new Map()

// The carve of the bed under the voice, two sound files as long as the film, at strength 0 to 1: the
// attributes for the bed's <audio>, { 'data-fx-carve', 'data-fx-chain', 'data-automation' }, each a
// string; null when that HyperFrames version has no carve, or npm cannot fetch it.
export async function carveBed(voiceFile, bedFile, { version, strength, signal }) {
  const core = await carveCore(version)
  if (!core) return null
  const [voice, bed] = await Promise.all([samples(voiceFile, signal), samples(bedFile, signal)])
  const profile = core.carve.carveProfile(strength)
  const bands = core.carve.analyseCarveBands(voice, RATE, profile)
  const duck = core.carve.analyseCarveDuck(voice, bed, RATE, profile, 0)
  const nodes = core.carve.carveBandsToChain(bands).nodes.map((node, index) => ({ ...node, id: `n${index + 1}`, fromCarve: true }))
  const lanes = core.carve.analyseCarveDynamics(voice, RATE, bands).map((dynamic, index) => lane(nodes[index].id, dynamic.points))
  if (duck.length > 1) {
    const id = `n${nodes.length + 1}`
    nodes.push({ type: 'gain', enabled: true, id, fromCarve: true, params: { ...core.fx.defaultAudioFxParams('gain'), gain: 0 } })
    lanes.push(lane(id, duck))
  }
  return {
    'data-fx-carve': JSON.stringify({ enabled: true, sources: ['voice'], strength }),
    'data-fx-chain': core.fx.serializeAudioFxChain({ version: 1, nodes }),
    'data-automation': JSON.stringify({ version: 1, lanes: lanes.filter(item => item.points.length > 1) }),
  }
}

// One node's gain over the film, in dB: from no cut at 0:00, as a lane holds its first point back to
// the start of the clip.
function lane(id, points) {
  const timed = points.filter(point => point.t >= 0).map(point => ({ t: Number(point.t.toFixed(3)), v: point.v }))
  if ((timed[0]?.t ?? 0) > 0) timed.unshift({ t: 0, v: 0 })
  return { target: `fx.${id}.gain`, points: timed }
}

// A sound file as mono samples at RATE.
async function samples(file, signal) {
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { encoding: 'buffer', maxBuffer: 1 << 30, signal })
  return new Float32Array(stdout.buffer, stdout.byteOffset, stdout.length / 4)
}

// The carve and the effect chain of @hyperframes/core at version, { carve, fx }, from its package in
// the cache, fetched once with npm pack; null when that version has no carve or npm cannot fetch it.
async function carveCore(version) {
  if (!loaded.has(version)) loaded.set(version, fetchCore(version).catch(() => null))
  return loaded.get(version)
}

async function fetchCore(version) {
  const dir = join(CACHE, 'hyperframes-core', version)
  if (!existsSync(join(dir, 'package.json'))) {
    const work = `${dir}.${process.pid}`
    rmSync(work, { recursive: true, force: true })
    mkdirSync(work, { recursive: true })
    await run('npm', ['pack', `@hyperframes/core@${version}`, '--pack-destination', work, '--silent'], { timeout: 60000 })
    const tarball = readdirSync(work).find(name => name.endsWith('.tgz'))
    await run('tar', ['-xzf', join(work, tarball), '-C', work, '--strip-components', '1'])
    rmSync(join(work, tarball))
    try { renameSync(work, dir) }
    catch { rmSync(work, { recursive: true, force: true }) }
  }
  const exported = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).exports ?? {}
  const entry = (name) => {
    const target = exported[name]?.import ?? exported[name]
    return typeof target === 'string' ? pathToFileURL(join(dir, target)).href : null
  }
  const [carve, fx] = [entry('./audio-carve'), entry('./audio-fx')]
  return carve && fx ? { carve: await import(carve), fx: await import(fx) } : null
}
