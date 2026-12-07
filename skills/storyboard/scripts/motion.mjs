import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

// Motion graphics in a storyboard. A shot of kind motion or footage+motion is a HyperFrames
// composition, motion/<shot id>.html in the video folder, written with the repo's motion kit (the
// brief's "Motion kit:" line). Everything it loads lives in motion/: the kit, GSAP, fonts, screens.
// A composition is HTML whose root has data-composition-id (the shot's id), data-width and
// data-height (the Output size) and data-duration, with one paused GSAP timeline registered as
// window.__timelines[<id>]; a .clip element shows from its data-start for its data-duration.
//
// The build renders each composition here, in the Chromium it draws frames with: its still at the
// shot's poster moment for the board, and its first and last frames as PNGs, which a match with a
// filmed shot sends to the video model. They are kept in motion/frames/, named by a hash of the
// composition and the files beside it, so a build renders only what changed. The studio plays the
// composition itself, live, from the HTML packed into the round.

export const MOTION_DIR = 'motion'
const FRAMES_DIR = 'frames'
export const MOTION_FPS = 30

export const compositionFile = id => `${MOTION_DIR}/${id}.html`

// Each file in motion/ but the rendered frames, as "path size mtime" lines: a change to the kit or a
// screen renders the compositions again.
function folderStamp(motionDir) {
  const lines = []
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name)
      const rel = relative(motionDir, path)
      if (rel === FRAMES_DIR || name.startsWith('.')) continue
      const stat = statSync(path)
      if (stat.isDirectory()) walk(path)
      else lines.push(`${rel.split(sep).join('/')} ${stat.size} ${Math.round(stat.mtimeMs)}`)
    }
  }
  walk(motionDir)
  return lines.join('\n')
}

// The page's seek, the same as the studio's: each .clip shown only in its window, then the timeline
// at t with its callbacks, so a headline typed in an onUpdate shows.
function seekScript() {
  return `window.__seekComposition = function seekComposition(id, t) {
  for (const clip of document.querySelectorAll('.clip[data-start]')) {
    const start = Number(clip.getAttribute('data-start')) || 0
    const length = Number(clip.getAttribute('data-duration'))
    clip.style.visibility = t >= start && (!(length > 0) || t < start + length) ? '' : 'hidden'
  }
  window.__timelines[id].seek(t, false)
}`
}

// Renders one shot's composition, or says why it cannot: { found, problems, warnings, composition,
// still }. composition is what the studio and the export need: { file, id, html, duration, width,
// height, backdrop, transparent, frames: { first, key, last } }, the frames as paths from the video
// folder. still is a data URL of the poster moment: a JPEG for a motion shot, a PNG with the footage
// showing through for footage+motion.
export async function renderComposition(browser, { videoDir, shot, size }) {
  const file = compositionFile(shot.id)
  const path = join(videoDir, file)
  const problems = []
  const warnings = []
  if (!existsSync(path)) return { found: false, problems, warnings, composition: null, still: null }
  const motionDir = join(videoDir, MOTION_DIR)
  const html = readFileSync(path, 'utf8')
  const overlay = shot.kind === 'footage+motion'
  const hash = createHash('sha1').update([html, folderStamp(motionDir), shot.poster, shot.duration, size.join('x'), shot.kind].join('\n')).digest('hex').slice(0, 12)
  const framesDir = join(motionDir, FRAMES_DIR)
  const name = part => `${MOTION_DIR}/${FRAMES_DIR}/${shot.id}-${hash}-${part}`
  const frames = { first: name('first.png'), key: name('key.png'), last: name('last.png') }
  const stillFile = name(overlay ? 'key.png' : 'key.jpg')
  const record = join(videoDir, name('render.json'))
  if (existsSync(record) && [...Object.values(frames), stillFile].every(each => existsSync(join(videoDir, each)))) {
    const kept = JSON.parse(readFileSync(record, 'utf8'))
    return { found: true, problems: kept.problems, warnings: kept.warnings, composition: { file, html, frames, ...kept.composition }, still: dataUrl(join(videoDir, stillFile)) }
  }

  mkdirSync(framesDir, { recursive: true })
  const [width, height] = size
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
  const inside = pathToFileURL(motionDir).href + '/'
  const outside = []
  await context.route(url => !url.href.startsWith(inside) && !/^(data|blob|about):/.test(url.href), (route) => {
    outside.push(route.request().url())
    return route.abort()
  })
  await context.addInitScript(`window.__timelines = window.__timelines || {};\n${seekScript()}`)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  let read = null
  try {
    await page.goto(pathToFileURL(path).href, { waitUntil: 'load', timeout: 20000 })
    await page.evaluate(() => document.fonts.ready)
    read = await page.evaluate(() => {
      const root = document.querySelector('[data-composition-id]')
      if (!root) return { root: false }
      const id = root.getAttribute('data-composition-id')
      const timeline = window.__timelines[id]
      const colour = (element) => {
        const style = getComputedStyle(element)
        const rgba = style.backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]
        return { rgba, image: style.backgroundImage !== 'none' }
      }
      const layers = [root, document.body, document.documentElement].map(colour)
      const opaque = layers.find(layer => layer.rgba.length < 4 || layer.rgba[3] > 0)
      return {
        root: true,
        id,
        width: Number(root.getAttribute('data-width')),
        height: Number(root.getAttribute('data-height')),
        duration: Number(root.getAttribute('data-duration')),
        timeline: Boolean(timeline && typeof timeline.seek === 'function'),
        timelineSeconds: timeline && typeof timeline.duration === 'function' ? timeline.duration() : null,
        paused: timeline && typeof timeline.paused === 'function' ? timeline.paused() : null,
        transparent: layers.every(layer => layer.rgba.length === 4 && layer.rgba[3] === 0 && !layer.image),
        backdrop: opaque ? opaque.rgba.slice(0, 3) : null,
      }
    })
  }
  catch (error) {
    errors.push(error.message)
  }
  const say = line => problems.push(`${file}: ${line}`)
  for (const error of errors) say(`page error: ${error}`)
  for (const url of outside) say(`loads ${url}, outside ${MOTION_DIR}/. Keep the kit, GSAP, fonts and screens it needs in ${MOTION_DIR}/, so the studio and the export find them`)
  let composition = null
  let still = null
  if (read && !read.root) say('has no element with data-composition-id: put data-composition-id, data-width, data-height and data-duration on its root')
  else if (read && !read.timeline) say(`registers no timeline: end its script with window.__timelines["${read.id}"] = tl, a paused GSAP timeline`)
  else if (read) {
    if (read.id !== shot.id) say(`data-composition-id is "${read.id}": make it the shot's id, "${shot.id}", so each shot's timeline has its own name in the film`)
    if (read.width !== width || read.height !== height) say(`is ${read.width} x ${read.height}, but brief.md states Output ${width}x${height}: set data-width and data-height to it`)
    if (read.paused === false) warnings.push(`timing: ${file}'s timeline plays by itself: make it gsap.timeline({ paused: true }), so the film seeks it`)
    const duration = read.duration > 0 ? read.duration : read.timelineSeconds ?? shot.duration
    if (!(read.duration > 0)) say('has no data-duration on its root: set it to the shot\'s length in seconds')
    else if (Math.abs(read.duration - shot.duration) > 1 / MOTION_FPS) warnings.push(`timing: ${file} runs ${read.duration} s, but the shot is ${shot.duration} s. Make data-duration and its timeline the shot's length`)
    if (overlay && !read.transparent) say('goes over the footage, so its page must be see-through: no background on html, body or the root')
    const last = Math.max(0, shot.duration - 1 / MOTION_FPS)
    const shoot = async (t, to, type = 'png') => {
      await page.evaluate(([id, at]) => window.__seekComposition(id, at), [read.id, t])
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
      await page.screenshot({ path: join(videoDir, to), type, ...(type === 'jpeg' ? { quality: 82 } : { omitBackground: overlay }) })
    }
    try {
      await shoot(0, frames.first)
      await shoot(last, frames.last)
      await shoot(Math.min(shot.poster, last), frames.key)
      if (!overlay) await shoot(Math.min(shot.poster, last), stillFile, 'jpeg')
      composition = {
        id: read.id,
        duration,
        width: read.width,
        height: read.height,
        transparent: read.transparent,
        backdrop: read.backdrop ? `#${read.backdrop.map(value => Math.round(value).toString(16).padStart(2, '0')).join('')}` : '#ffffff',
      }
      still = dataUrl(join(videoDir, stillFile))
    }
    catch (error) {
      say(`could not be drawn: ${error.message}`)
    }
  }
  await context.close()
  if (composition) writeFileSync(record, `${JSON.stringify({ composition, problems, warnings }, null, 2)}\n`)
  return { found: true, problems, warnings, composition: composition && { file, html, frames, ...composition }, still }
}

function dataUrl(file) {
  return `data:${file.endsWith('.jpg') ? 'image/jpeg' : 'image/png'};base64,${readFileSync(file).toString('base64')}`
}

// A motion shot's frame on the board: its still, as an SVG at the video's size, so the studio, the
// thumbnail and the PNGs treat it as any frame. A footage+motion shot keeps its sketch, and its
// overlay goes over it only for people: onSketch adds it to a sketch's SVG.
export function stillSvg(still, [width, height]) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><image href="${still}" x="0" y="0" width="${width}" height="${height}"/></svg>`
}

export function onSketch(svg, still, [width, height]) {
  return svg.replace(/<\/svg>\s*$/, `<image class="motion-overlay" href="${still}" x="0" y="0" width="${width}" height="${height}"/></svg>`)
}

// The composition HTML a round was built with, by shot label, from its built round file: the lock and
// "what changed" compare a motion shot's composition with the round before.
export function builtCompositions(htmlFile) {
  if (!existsSync(htmlFile)) return null
  const line = /^const BOARD = (.*);$/m.exec(readFileSync(htmlFile, 'utf8'))
  if (!line) return null
  const board = JSON.parse(line[1])
  return Object.fromEntries(Object.entries(board?.shots ?? {}).map(([label, shot]) => [label, shot.composition?.html ?? null]))
}

// The file URLs of everything in motion/, for a page that may load only them.
export function motionUrls(videoDir) {
  const motionDir = join(videoDir, MOTION_DIR)
  if (!existsSync(motionDir)) return []
  const urls = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) walk(path)
      else urls.push(pathToFileURL(path).href)
    }
  }
  walk(motionDir)
  return urls
}
