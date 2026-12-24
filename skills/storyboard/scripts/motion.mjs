import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readBoards, readBrief } from './board.mjs'

// Motion graphics in a storyboard. A shot of kind motion or footage+motion is a HyperFrames
// composition: motion/<shot id>.html in the video folder, written with the repo's motion kit (the
// brief's "Motion kit:" line), or a part of a composition elsewhere in the project, as a kit's one
// film-long composition, named by the shot's composition { file, id, from, to }. A composition is HTML
// whose root has data-composition-id, data-width and data-height (the Output size) and data-duration,
// with one paused GSAP timeline registered as window.__timelines[<id>]; a .clip element shows from its
// data-start for its data-duration. It loads its kit, fonts and screens by relative paths from where it
// is: from its own folder, the Motion kit folder, or a folder on the brief's "Motion assets:" line, and
// from nowhere else. Its <audio> elements other than the voice-over and music are its sound effects,
// played in the animatic.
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

// The project's root: the folder that holds .storyboard, which a composition's file and the brief's
// Motion kit and Motion assets folders are named from.
export function projectRoot(videoDir) {
  const parent = dirname(videoDir)
  return basename(parent) === '.storyboard' ? dirname(parent) : parent
}

// Where a shot's composition is: { file, path, dir, project, src, id, from, to, range }. file as the
// board names it, motion/<shot id>.html for a shot's own; path and dir on disk; project, its path from
// the project root, which the studio server serves it under, so what it loads by a path out of its
// folder, as the kit, is found; src, its path from the round file; id, the timeline it must register; from and to, the part of it the shot plays,
// to null for all of it.
export function compositionOf(shot, videoDir) {
  if (shot.composition) {
    const path = join(projectRoot(videoDir), shot.composition.file)
    return { file: shot.composition.file, path, dir: dirname(path), project: shot.composition.file, src: relative(videoDir, path).split(sep).join('/'), id: shot.composition.id, from: shot.composition.from, to: shot.composition.to, range: true }
  }
  const file = compositionFile(shot.id)
  const path = join(videoDir, file)
  return { file, path, dir: join(videoDir, MOTION_DIR), project: relative(projectRoot(videoDir), path).split(sep).join('/'), src: file, id: shot.id, from: 0, to: null, range: false }
}

// The folders compositions may load from, on disk: motion/, each composition's own folder, the Motion
// kit and the Motion assets of the brief. The studio server serves nothing else of the project.
export function motionFolders(videoDir, brief, shots) {
  const root = projectRoot(videoDir)
  const named = [brief.motionKit, ...(brief.motionAssets ?? [])].filter(Boolean).map(folder => join(root, folder))
  const own = shots.filter(shot => shot.composition).map(shot => dirname(join(root, shot.composition.file)))
  return [...new Set([join(videoDir, MOTION_DIR), ...own, ...named])]
}

// The folders the studio server serves a video's motion graphics from, as real paths: those of its
// brief and of every shot of every round.
export function servedFolders(videoDir) {
  const rounds = readdirSync(videoDir).filter(name => /^round-\d+$/.test(name) && statSync(join(videoDir, name)).isDirectory())
  const shots = rounds.flatMap(round => readBoards(join(videoDir, round)).flatMap(board => board.shots))
  return motionFolders(videoDir, readBrief(videoDir), shots).filter(existsSync).map(folder => realpathSync(folder))
}

// Whether a file is inside one of the folders, with no part of its path there starting with a dot.
export function insideFolders(path, folders) {
  return folders.some((folder) => {
    const rel = relative(folder, path)
    return Boolean(rel) && !rel.startsWith('..') && !isAbsolute(rel) && !rel.split(sep).some(part => part.startsWith('.'))
  })
}

// Each file in a composition's folder but motion/'s rendered frames, renders and packages, as "path size
// mtime" lines: a change to the kit or a screen renders the compositions again.
const UNSTAMPED = new Set([FRAMES_DIR, 'renders', 'node_modules'])
export function folderStamp(dir) {
  const lines = []
  const walk = (folder) => {
    for (const name of readdirSync(folder).sort()) {
      const path = join(folder, name)
      if (name.startsWith('.') || (UNSTAMPED.has(name) && folder === dir)) continue
      const stat = statSync(path)
      if (stat.isDirectory()) walk(path)
      else lines.push(`${relative(dir, path).split(sep).join('/')} ${stat.size} ${Math.round(stat.mtimeMs)}`)
    }
  }
  if (existsSync(dir)) walk(dir)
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
// still }. composition is what the studio and the export need: { file, src, project, id, from, to,
// range, duration (the part the shot plays), length (the whole composition), html, width, height,
// backdrop, transparent, effects, frames: { first, key, last } }, the frames as paths from the
// video folder; effects its sound effects, { src, start, duration, volume, mediaStart }, src from its
// folder. still is a data URL of the poster moment: a JPEG for a motion shot, a PNG with the footage
// showing through for footage+motion. folders are those it may load from, from motionFolders.
export async function renderComposition(browser, { videoDir, shot, size, folders }) {
  const where = compositionOf(shot, videoDir)
  const { file, path } = where
  const problems = []
  const warnings = []
  if (!existsSync(path)) return { found: false, problems, warnings, composition: null, still: null }
  const motionDir = join(videoDir, MOTION_DIR)
  const html = readFileSync(path, 'utf8')
  const overlay = shot.kind === 'footage+motion'
  const hash = createHash('sha1').update([html, folderStamp(where.dir), ...(where.range ? [folderStamp(motionDir)] : []), shot.poster, shot.duration, size.join('x'), shot.kind, where.from, where.to, folders.join('|')].join('\n')).digest('hex').slice(0, 12)
  const framesDir = join(motionDir, FRAMES_DIR)
  const name = part => `${MOTION_DIR}/${FRAMES_DIR}/${shot.id}-${hash}-${part}`
  const frames = { first: name('first.png'), key: name('key.png'), last: name('last.png') }
  const stillFile = name(overlay ? 'key.png' : 'key.jpg')
  const record = join(videoDir, name('render.json'))
  const marked = marksStandIn(html, shot.id)
  const placed = { file, src: where.src, project: where.project, html, frames }
  if (existsSync(record) && [...Object.values(frames), stillFile].every(each => existsSync(join(videoDir, each)))) {
    const kept = JSON.parse(readFileSync(record, 'utf8'))
    if (overlay && kept.composition.covers === undefined) {
      kept.composition.covers = await coversFootage(browser, html, Object.values(frames).map(each => join(videoDir, each)))
      writeFileSync(record, `${JSON.stringify(kept, null, 2)}\n`)
    }
    return { found: true, problems: kept.problems, warnings: [...kept.warnings, ...hiddenWarning(file, marked, kept.composition)], composition: { ...placed, ...kept.composition, hides: hiddenBy(marked, kept.composition) }, still: dataUrl(join(videoDir, stillFile)) }
  }

  mkdirSync(framesDir, { recursive: true })
  const [width, height] = size
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
  const outside = []
  await context.route(url => !/^(data|blob|about):/.test(url.href) && !(url.protocol === 'file:' && insideFolders(fileURLToPath(url), folders)), (route) => {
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
    read = await page.evaluate((wanted) => {
      const root = document.querySelector('[data-composition-id]')
      if (!root) return { root: false }
      const id = wanted ?? root.getAttribute('data-composition-id')
      const timeline = window.__timelines[id]
      const colour = (element) => {
        const style = getComputedStyle(element)
        const rgba = style.backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]
        return { rgba, image: style.backgroundImage !== 'none' }
      }
      const layers = [root, document.body, document.documentElement].map(colour)
      const opaque = layers.find(layer => layer.rgba.length < 4 || layer.rgba[3] > 0)
      const number = (element, key, otherwise) => Number.isFinite(Number(element.getAttribute(key))) && element.getAttribute(key) !== null ? Number(element.getAttribute(key)) : otherwise
      return {
        root: true,
        id,
        rootId: root.getAttribute('data-composition-id'),
        width: Number(root.getAttribute('data-width')),
        height: Number(root.getAttribute('data-height')),
        duration: Number(root.getAttribute('data-duration')),
        timeline: Boolean(timeline && typeof timeline.seek === 'function'),
        timelineSeconds: timeline && typeof timeline.duration === 'function' ? timeline.duration() : null,
        paused: timeline && typeof timeline.paused === 'function' ? timeline.paused() : null,
        transparent: layers.every(layer => layer.rgba.length === 4 && layer.rgba[3] === 0 && !layer.image),
        backdrop: opaque ? opaque.rgba.slice(0, 3) : null,
        // Its sound effects: every <audio> but the voice-over's and the music.
        effects: [...document.querySelectorAll('audio[src]')]
          .filter(audio => !['voiceover', 'music'].includes(audio.getAttribute('data-audio-group')) && audio.id !== 'music')
          .map(audio => ({ src: audio.getAttribute('src'), start: number(audio, 'data-start', 0), duration: number(audio, 'data-duration', null), volume: number(audio, 'data-volume', 1), mediaStart: number(audio, 'data-playback-start', number(audio, 'data-media-start', 0)) })),
      }
    }, where.range ? where.id : null)
  }
  catch (error) {
    errors.push(error.message)
  }
  const say = line => problems.push(`${file}: ${line}`)
  for (const error of errors) say(`page error: ${error}`)
  for (const url of [...new Set(outside)]) say(`loads ${url}, outside its own folder, the Motion kit and the brief's Motion assets. Keep what it loads there, or name its folder on brief.md's "Motion assets:" line`)
  let composition = null
  let still = null
  if (read && !read.root) say('has no element with data-composition-id: put data-composition-id, data-width, data-height and data-duration on its root')
  else if (read && !read.timeline) say(`registers no timeline: end its script with window.__timelines["${read.id}"] = tl, a paused GSAP timeline`)
  else if (read) {
    if (!where.range && read.rootId !== shot.id) say(`data-composition-id is "${read.rootId}": make it the shot's id, "${shot.id}", so each shot's timeline has its own name in the film`)
    if (read.width !== width || read.height !== height) say(`is ${read.width} x ${read.height}, but brief.md states Output ${width}x${height}: set data-width and data-height to it`)
    if (read.paused === false) warnings.push(`timing: ${file}'s timeline plays by itself: make it gsap.timeline({ paused: true }), so the film seeks it`)
    const length = read.duration > 0 ? read.duration : read.timelineSeconds ?? shot.duration
    if (!(read.duration > 0)) say(`has no data-duration on its root: set it to ${where.range ? 'the composition\'s length' : 'the shot\'s length'} in seconds`)
    const from = where.from
    const to = where.range ? where.to : length
    const part = to - from
    if (where.range && to > length + 1 / MOTION_FPS) say(`runs ${length} s, but shot ${shot.id} plays it from ${from} s to ${to} s: keep composition.to within it`)
    else if (Math.abs(part - shot.duration) > 1 / MOTION_FPS) warnings.push(where.range ? `timing: shot ${shot.id} plays ${Math.round(part * 100) / 100} s of ${file}, from ${from} s to ${to} s, but the shot is ${shot.duration} s. Make to - from the shot's length` : `timing: ${file} runs ${read.duration} s, but the shot is ${shot.duration} s. Make data-duration and its timeline the shot's length`)
    if (overlay && !read.transparent) say('goes over the footage, so its page must be see-through: no background on html, body or the root')
    const last = from + Math.max(0, Math.min(shot.duration, part) - 1 / MOTION_FPS)
    const shoot = async (t, to, type = 'png') => {
      await page.evaluate(([id, at]) => window.__seekComposition(id, at), [read.id, t])
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
      await page.screenshot({ path: join(videoDir, to), type, ...(type === 'jpeg' ? { quality: 82 } : { omitBackground: overlay }) })
    }
    try {
      await shoot(from, frames.first)
      await shoot(last, frames.last)
      await shoot(Math.min(from + shot.poster, last), frames.key)
      if (!overlay) await shoot(Math.min(from + shot.poster, last), stillFile, 'jpeg')
      composition = {
        id: read.id,
        from,
        to,
        range: where.range,
        duration: part,
        length,
        width: read.width,
        height: read.height,
        transparent: read.transparent,
        backdrop: read.backdrop ? `#${read.backdrop.map(value => Math.round(value).toString(16).padStart(2, '0')).join('')}` : '#ffffff',
        effects: read.effects,
        ...(overlay ? { covers: await coversFootage(browser, html, Object.values(frames).map(each => join(videoDir, each))) } : {}),
      }
      still = dataUrl(join(videoDir, stillFile))
    }
    catch (error) {
      say(`could not be drawn: ${error.message}`)
    }
  }
  await context.close()
  if (composition) writeFileSync(record, `${JSON.stringify({ composition, problems, warnings }, null, 2)}\n`)
  return { found: true, problems, warnings: [...warnings, ...hiddenWarning(file, marked, composition)], composition: composition && { ...placed, ...composition, hides: hiddenBy(marked, composition) }, still }
}

// ---- What a composition shows in place of its shot's clip.

// Whether a composition marks a stand-in for a shot's clip: an element with data-stand-in, or, in a
// composition that several shots play, data-stand-in="<shot id>".
export function marksStandIn(html, id) {
  return [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<[a-z][^>]*?\sdata-stand-in(?:\s*=\s*["']?([^"'\s>]*))?/gi)].some(([, named]) => !named || named === id)
}

// Whether graphics over footage hide all of it: at the first, poster and last frames no part lets it
// through, and they play no video of their own, as a cut-out of the clip would be.
async function coversFootage(browser, html, files) {
  if (/<video\b/i.test(html)) return false
  const page = await browser.newPage()
  try {
    return await page.evaluate(async (urls) => {
      for (const url of urls) {
        const image = new Image()
        image.src = url
        await image.decode()
        const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 })
        const context = canvas.getContext('2d')
        context.drawImage(image, 0, 0, 64, 64)
        if (context.getImageData(0, 0, 64, 64).data.some((value, index) => index % 4 === 3 && value < 250)) return false
      }
      return true
    }, files.map(dataUrl))
  }
  finally {
    await page.close()
  }
}

// 'stand-in' or 'covered' when the clip would not be seen, else null.
function hiddenBy(marked, composition) {
  return marked ? 'stand-in' : composition?.covers ? 'covered' : null
}

function hiddenWarning(file, marked, composition) {
  const by = hiddenBy(marked, composition)
  if (!by) return []
  return [by === 'stand-in'
    ? `stand-in: ${file} still shows a stand-in marked data-stand-in, so the film shows it and not the shot's clip. Once the clip is made, put the clip in its place and take the mark off`
    : `stand-in: ${file} covers the whole frame, so the film never shows the shot's clip under it. Let the footage through, or mark the stand-in with data-stand-in until the clip is in`]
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

// The file URLs of everything in the folders compositions load from, for a page that may load only them.
export function motionUrls(folders) {
  const urls = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name.startsWith('.') || name === 'node_modules') continue
      const path = join(dir, name)
      if (statSync(path).isDirectory()) walk(path)
      else urls.push(pathToFileURL(path).href)
    }
  }
  for (const folder of folders.filter(existsSync)) walk(folder)
  return [...new Set(urls)]
}
