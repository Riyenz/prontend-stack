import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchInstalledChromium } from './chromium.mjs'

// The pictures a note carries: reference images the user pastes, drops or adds, and for a note on
// motion graphics, a still of the frame with the note's box drawn on it. Both are kept in the lab, in
// notes-media/, under random names, and the studio server serves them back as images alone. The
// message to the agent names each by its path on this Mac.
export const MEDIA_DIR = 'notes-media'
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
// What an image may be, by its first bytes, and how it is served.
export const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' }
// A served name: random hex and one of those extensions.
export const MEDIA_FILE = /^[0-9a-f]{24}\.(png|jpg|webp|gif)$/
// A note's image as a board or brief names it, from the lab folder: notes-media/<id>.<ext>.
export const MEDIA_PATH = /^notes-media\/[0-9a-f]{24}\.(png|jpg|webp|gif)$/
// HEIC and HEIF, as an iPhone saves photos: an ISO media file whose brand is one of these.
const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'])
const SIPS = process.env.PRONTEND_SIPS || '/usr/bin/sips'

// An image's kind from its first bytes, never from its name: png, jpg, webp, gif, heic, or null for
// anything else, SVG and text included.
export function sniffImage(bytes) {
  const ascii = (from, to) => bytes.subarray(from, to).toString('latin1')
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'png'
  if (bytes.length >= 3 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return 'jpg'
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(ascii(0, 6))) return 'gif'
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
  if (bytes.length >= 12 && ascii(4, 8) === 'ftyp' && HEIF_BRANDS.has(ascii(8, 12))) return 'heic'
  return null
}

// A refused upload: status for the answer, words for the person.
export class MediaRefusal extends Error {
  constructor(status, words) {
    super(words)
    this.status = status
  }
}

const randomName = ext => `${randomBytes(12).toString('hex')}.${ext}`

// A request's body as bytes, or null once it passes limit: the rest is not read.
export function readBytes(request, limit) {
  return new Promise((done) => {
    const chunks = []
    let size = 0
    request.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        done(null)
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => done(Buffer.concat(chunks)))
    request.on('error', () => done(null))
  })
}

function sipsToJpeg(from, to) {
  return new Promise(done => execFile(SIPS, ['-s', 'format', 'jpeg', from, '--out', to], { timeout: 30000 }, error => done(!error)))
}

// Saves an uploaded image in the lab's notes-media/: { file, path, type }, file from the lab folder
// and path on this Mac. A HEIC photo is turned into a JPEG first. Throws a MediaRefusal for anything
// but PNG, JPEG, WebP, GIF or HEIC, or over MAX_IMAGE_BYTES.
export async function saveNoteImage(labDir, bytes) {
  if (!bytes) throw new MediaRefusal(413, 'That image is over 10 MB.')
  if (bytes.length > MAX_IMAGE_BYTES) throw new MediaRefusal(413, 'That image is over 10 MB.')
  const kind = sniffImage(bytes)
  if (!kind) throw new MediaRefusal(415, 'Only PNG, JPEG, WebP and GIF images can go in a note.')
  const dir = join(labDir, MEDIA_DIR)
  mkdirSync(dir, { recursive: true })
  let data = bytes
  let ext = kind
  if (kind === 'heic') {
    const temp = mkdtempSync(join(tmpdir(), 'prontend-heic-'))
    try {
      writeFileSync(join(temp, 'in.heic'), bytes)
      const converted = await sipsToJpeg(join(temp, 'in.heic'), join(temp, 'out.jpg'))
      data = converted && existsSync(join(temp, 'out.jpg')) ? readFileSync(join(temp, 'out.jpg')) : null
    }
    finally {
      rmSync(temp, { recursive: true, force: true })
    }
    if (!data || sniffImage(data) !== 'jpg') throw new MediaRefusal(415, 'This Mac could not turn that HEIC photo into a JPEG.')
    if (data.length > MAX_IMAGE_BYTES) throw new MediaRefusal(413, 'That image is over 10 MB as a JPEG.')
    ext = 'jpg'
  }
  const file = randomName(ext)
  const path = join(dir, file)
  writeFileSync(`${path}.tmp`, data, { mode: 0o600 })
  renameSync(`${path}.tmp`, path)
  return { file: `${MEDIA_DIR}/${file}`, path, type: IMAGE_TYPES[ext] }
}

// ---- A still of a composition at a moment, with a note's box drawn on it.

// The page's seek, as the studio and the build do it: each .clip shown only in its window, then the
// timeline at t.
const SEEK = `window.__timelines = window.__timelines || {};
window.__seekComposition = function seekComposition(id, t) {
  for (const clip of document.querySelectorAll('.clip[data-start]')) {
    const start = Number(clip.getAttribute('data-start')) || 0
    const length = Number(clip.getAttribute('data-duration'))
    clip.style.visibility = t >= start && (!(length > 0) || t < start + length) ? '' : 'hidden'
  }
  window.__timelines[id].seek(t, false)
}`

// The shot's composition, as the round's own data names it: { path, id, width, height }, or null.
// The round file is the lab's own, written by round.mjs, so the path is never one the page sent.
export function roundComposition(labDir, round, label) {
  let board = null
  try { board = JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(labDir, `${round}.html`), 'utf8'))[1]) }
  catch {}
  const composition = board?.shots?.[label]?.composition
  if (!composition?.file || !composition.id) return null
  const path = resolve(labDir, composition.src ?? composition.file)
  if (!path.endsWith('.html') || !existsSync(path)) return null
  return { path, id: composition.id, width: composition.width, height: composition.height }
}

// One still at a time: each opens and closes its own Chromium.
let stillQueue = Promise.resolve()

// Draws the shot's composition at t seconds into it, with the note's box, in frame pixels, as a red
// outline, or a ring at a spot when the box has no size; saves it in notes-media/: { file, path, type }.
// It loads only files on this Mac, never the network. Throws a MediaRefusal when it cannot.
export function renderMotionStill({ labDir, repo, round, label, t, box }) {
  const run = stillQueue.then(() => drawStill({ labDir, repo, round, label, t, box }))
  stillQueue = run.catch(() => {})
  return run
}

async function drawStill({ labDir, repo, round, label, t, box }) {
  const composition = roundComposition(labDir, round, label)
  if (!composition) throw new MediaRefusal(404, 'This shot has no composition to draw.')
  const { width, height } = composition
  const browser = await launchInstalledChromium(repo)
  if (!browser) throw new MediaRefusal(503, 'No Chromium on this Mac to draw the still with.')
  try {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
    await context.route(url => !['file:', 'data:', 'blob:', 'about:'].includes(url.protocol), route => route.abort())
    await context.addInitScript(SEEK)
    const page = await context.newPage()
    await page.goto(pathToFileURL(composition.path).href, { waitUntil: 'load', timeout: 20000 })
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(([id, at, mark]) => {
      window.__seekComposition(id, at)
      const ring = document.createElement('div')
      const spot = !(mark.w > 0 && mark.h > 0)
      const size = spot ? 72 : 0
      Object.assign(ring.style, {
        position: 'fixed',
        zIndex: '2147483647',
        left: `${spot ? mark.x - size / 2 : mark.x}px`,
        top: `${spot ? mark.y - size / 2 : mark.y}px`,
        width: `${spot ? size : mark.w}px`,
        height: `${spot ? size : mark.h}px`,
        boxSizing: 'border-box',
        border: '8px solid #ff2d20',
        borderRadius: spot ? '50%' : '6px',
        boxShadow: '0 0 0 4px #ffffff',
        pointerEvents: 'none',
      })
      document.body.append(ring)
    }, [composition.id, Math.max(0, Number(t) || 0), box])
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
    const bytes = await page.screenshot({ type: 'png' })
    await context.close()
    return await saveNoteImage(labDir, bytes)
  }
  catch (error) {
    if (error instanceof MediaRefusal) throw error
    throw new MediaRefusal(500, `The still could not be drawn: ${String(error.message).split('\n')[0]}`)
  }
  finally {
    await browser.close().catch(() => {})
  }
}
