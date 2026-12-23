import { execFile } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { safeZones, ZONE_WORDS } from './checks.mjs'
import { insideFolders } from './motion.mjs'
import { bare } from './take.mjs'

// The words in a finished film: the headlines and subtitles where the film's own page draws them, the
// words a composition shows and when, and the text already in the footage, read from the frames the
// film was cut from with macOS's own text recognition. A composition also draws whole app screens,
// whose small print is a picture of an app and not a headline, so only the words its shot names as its
// super, or the voice says in it, are held to the rules.

const run = promisify(execFile)
const OCR = fileURLToPath(new URL('film-ocr.js', import.meta.url))
const TOUCH = 8
// On a frame 1080 wide: type under 32 px is under 12 on a phone's screen.
const SMALLEST = 32
// Words in a composition are read while they stand at least this high.
const HEADLINE = 44
const EVERY = 0.05
// In five finished films a word came at most 0.4 s after the voice said it and 0.9 s before; in a round
// sent back for not matching, 1.5 to 2.2 s after.
const LATE = 0.8
const EARLY = 1.5
// How often the footage under a subtitle is read, and how long text must stay under it. In the same films
// a phone filling the frame puts its small print under a subtitle for 0.4 s, which nobody would mend.
const READ_EVERY = 0.2
const CLASH = 0.6

const px = (value, size) => value * size[0] / 1080
const across = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
const down = (a, b) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
const tokens = text => (String(text ?? '').toLowerCase().match(/[\p{L}\p{N}₱$€£][\p{L}\p{N}.,'’-]*/gu) ?? []).map(word => bare(word).replace(/^p(?=\d)/, '')).filter(Boolean)
const seconds = value => `${Math.round(value * 10) / 10} s`

// { found: [{ id, label, at, text }], read }, read whether this Mac could read the footage's text.
// shots: [{ label, n, in, out, file, super, composition: { path, id, from }, words }], file the shot's
// cut in dir and words the voice's words in it, [{ text, start }] in seconds of the film.
export async function checkText({ dir, size, shots, chunks, folders, browser, workDir }, signal) {
  const drawn = await drawnWords(browser, dir, size, shots, chunks)
  const [shown, clash] = await Promise.all([
    Promise.all(shots.filter(shot => shot.composition).map(shot => compositionWords(browser, shot, size, folders))),
    subtitlesOnText({ dir, size, shots, chunks: drawn.chunks, workDir }, signal),
  ])
  const found = [...clash.found]
  for (const { shot, box, font, spills } of drawn.supers) found.push(...placeProblems(shot, shot.super, box, size, shot.in), ...(spills || font < px(SMALLEST + 4, size) ? [{ id: 'film-text-small', label: shot.label, at: shot.in, text: `The headline “${shot.super}” is too small to read on a phone.` }] : []))
  for (const chunk of drawn.chunks) found.push(...placeProblems(chunk.shot, chunk.text, chunk.box, size, chunk.start, 'subtitle'))
  for (const { shot, blocks } of shown) found.push(...compositionProblems(shot, blocks, size, drawn.chunks))
  return { found, read: clash.read }
}

function placeProblems(shot, text, box, size, at, what = 'headline') {
  const off = box.x < -1 || box.y < -1 || box.x + box.w > size[0] + 1 || box.y + box.h > size[1] + 1
  if (off) return [{ id: 'film-text-zone', label: shot.label, at, text: `The ${what} “${text}” runs off the screen.` }]
  const hit = safeZones(size).zones.filter(zone => across(box, zone) > px(TOUCH, size) && down(box, zone) > px(TOUCH, size)).map(zone => ZONE_WORDS[zone.id])
  return hit.length ? [{ id: 'film-text-zone', label: shot.label, at, text: `The ${what} “${text}” sits under ${[...new Set(hit)].join(' and ')}.` }] : []
}

// The supers and subtitles as the film's page lays them out, with its fonts, without its clips.
async function drawnWords(browser, dir, size, shots, chunks) {
  const supers = shots.filter(shot => shot.super)
  if (!supers.length && !chunks.length) return { supers: [], chunks: [] }
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] } })
  try {
    await context.route(url => !/^(data|blob|about):/.test(url.href) && !(url.protocol === 'file:' && insideFolders(fileURLToPath(url), [dir]) && !/\.(?:mp4|wav|png|jpe?g|webp)$/i.test(url.pathname)), route => route.abort())
    const page = await context.newPage()
    await page.goto(pathToFileURL(join(dir, 'index.html')).href, { waitUntil: 'load' })
    const read = await page.evaluate(async ({ supers, chunks }) => {
      const film = window.__timelines.film
      const boxOf = (node) => {
        const range = document.createRange()
        range.selectNodeContents(node)
        const { x, y, width, height } = range.getBoundingClientRect()
        return { x, y, w: width, h: height }
      }
      for (const at of [...supers, ...chunks]) film.seek(at)
      await Promise.all([...document.fonts].map(font => font.load().catch(() => {})))
      await document.fonts.ready
      return {
        supers: supers.map((at) => {
          film.seek(at)
          const layer = document.querySelector('.board-super')
          return { box: boxOf(layer), font: Number.parseFloat(getComputedStyle(layer).fontSize), spills: layer.scrollHeight > layer.clientHeight + 2 || layer.scrollWidth > layer.clientWidth + 2 }
        }),
        chunks: chunks.map((at) => {
          film.seek(at)
          return boxOf(document.querySelector('.board-subs-line'))
        }),
      }
    }, { supers: supers.map(shot => (shot.in + shot.out) / 2), chunks: chunks.map(chunk => (chunk.start + chunk.end) / 2) })
    return {
      supers: supers.map((shot, index) => ({ shot, ...read.supers[index] })),
      chunks: chunks.map((chunk, index) => ({ ...chunk, text: chunk.words.map(word => word.text).join(' '), box: read.chunks[index], shot: shots.findLast(shot => shot.in <= chunk.words[0].start + 0.05) ?? shots[0] })),
    }
  }
  finally {
    await context.close()
  }
}

// The words a composition shows while its shot plays, by the block they are laid out in: [{ text, at,
// box, small }], at when they are all there, in seconds of the film, box where they stand the longest.
async function compositionWords(browser, shot, size, folders) {
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] } })
  try {
    await context.route(url => !/^(data|blob|about):/.test(url.href) && !(url.protocol === 'file:' && insideFolders(fileURLToPath(url), folders)), route => route.abort())
    const page = await context.newPage()
    await page.goto(pathToFileURL(shot.composition.path).href, { waitUntil: 'load', timeout: 20000 })
    const blocks = await page.evaluate(async ({ id, from, length, every, tall }) => {
      await document.fonts.ready
      const timeline = window.__timelines?.[id]
      if (!timeline) return []
      const found = new Map()
      const order = new Map()
      for (let step = 0; step * every < length; step++) {
        const t = step * every
        for (const clip of document.querySelectorAll('.clip[data-start]')) {
          const start = Number(clip.getAttribute('data-start')) || 0
          const long = Number(clip.getAttribute('data-duration'))
          clip.style.visibility = from + t >= start && (!(long > 0) || from + t < start + long) ? '' : 'hidden'
        }
        timeline.seek(from + t, false)
        const now = new Map()
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        for (let node; (node = walker.nextNode());) {
          const own = node.parentElement
          if (/^(?:script|style)$/i.test(own.tagName)) continue
          let block = own
          while (block.parentElement && getComputedStyle(block).display.startsWith('inline')) block = block.parentElement
          const line = now.get(block)
          if (!node.data.trim()) {
            if (line) line.text += ' '
            continue
          }
          const range = document.createRange()
          range.selectNodeContents(node)
          const rect = range.getBoundingClientRect()
          if (rect.height < tall || !rect.width || rect.right < 0 || rect.left > innerWidth || rect.bottom < 0 || rect.top > innerHeight) continue
          if (getComputedStyle(own).visibility === 'hidden') continue
          let shown = 1
          for (let up = own; up; up = up.parentElement) shown *= Number(getComputedStyle(up).opacity)
          if (shown < 0.5) continue
          if (!line) now.set(block, { text: node.data, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, tall: rect.height })
          else {
            if (rect.top > line.bottom - rect.height / 2) line.text += ' '
            Object.assign(line, { text: line.text + node.data, left: Math.min(line.left, rect.left), top: Math.min(line.top, rect.top), right: Math.max(line.right, rect.right), bottom: Math.max(line.bottom, rect.bottom) })
          }
        }
        for (const [block, line] of now) {
          if (!order.has(block)) order.set(block, order.size)
          const text = line.text.replace(/\s+/g, ' ').trim()
          const key = `${order.get(block)} ${text}`
          // The line box holds room over and under the letters.
          const room = line.tall * 0.18
          const place = [line.left, line.top + room, line.right - line.left, line.bottom - line.top - 2 * room].map(Math.round)
          const seen = found.get(key) ?? { block: order.get(block), text, at: t, until: t, tall: line.tall, places: {} }
          seen.until = t
          const where = place.map(value => Math.round(value / 4)).join()
          seen.places[where] ??= { box: { x: place[0], y: place[1], w: place[2], h: place[3] }, count: 0, tall: line.tall }
          seen.places[where].count++
          found.set(key, seen)
        }
      }
      return [...found.values()].map(({ places, ...item }) => {
        const stood = Object.values(places).sort((a, b) => b.count - a.count)[0]
        return { ...item, box: stood.box, tall: stood.tall, stood: stood.count * every }
      })
    }, { id: shot.composition.id, from: shot.composition.from, length: shot.out - shot.in, every: EVERY, tall: px(HEADLINE, size) * 0.6 })
    return { shot, blocks: blocks.map(block => ({ ...block, at: shot.in + block.at, until: shot.in + block.until, appears: block.at > 0.3 })) }
  }
  finally {
    await context.close()
  }
}

function compositionProblems(shot, blocks, size, chunks) {
  const found = []
  const late = []
  const named = new Set(tokens(shot.super))
  const said = shot.words.map(word => ({ key: tokens(word.text).join(''), start: word.start, text: word.text }))
  const done = new Set()
  for (const block of blocks) {
    const own = tokens(block.text)
    if (!own.length || done.has(block.block)) continue
    const inSuper = own.filter(word => named.has(word)).length / own.length > 0.6
    const spoken = own.map(word => said.filter(item => item.key === word)).filter(list => list.length)
    const inVoice = block.tall >= px(HEADLINE, size) && spoken.length / own.length >= 0.5
    if (!inSuper && !inVoice) continue
    // Its place, once it stands there long enough to read.
    if (block.stood >= 0.5) {
      const problems = placeProblems(shot, block.text, block.box, size, block.at, 'text')
      if (inSuper && block.tall / 1.25 < px(SMALLEST, size)) problems.push({ id: 'film-text-small', label: shot.label, at: block.at, text: `The words “${block.text}” are too small to read on a phone.` })
      const under = chunks.find(chunk => chunk.start < block.until && chunk.end > block.at && across(chunk.box, block.box) > px(TOUCH, size) && down(chunk.box, block.box) > px(TOUCH, size))
      if (under) problems.push({ id: 'film-text-over', label: shot.label, at: Math.max(block.at, under.start), text: `The subtitle “${under.text}” covers the words “${block.text}”.` })
      if (problems.length) done.add(block.block)
      found.push(...problems)
    }
    if (!inVoice || !block.appears) continue
    // Against the word of it said nearest to when it shows.
    const [heard] = spoken[0].map(item => ({ item, off: block.at - item.start })).sort((a, b) => Math.abs(a.off) - Math.abs(b.off))
    if (heard.off <= LATE && heard.off >= -EARLY) continue
    done.add(block.block)
    late.push({ text: block.text, off: heard.off, at: Math.min(block.at, heard.item.start) })
  }
  // One finding a shot, by its first words: they slip together, as when the voice moved.
  if (late.length) {
    const [first, ...others] = late
    const rest = others.length ? ` ${others.length} more ${others.length === 1 ? 'line' : 'lines'} of this shot ${others.length === 1 ? 'is' : 'are'} out of step too.` : ''
    found.push({ id: 'film-words-late', label: shot.label, at: first.at, text: `“${first.text}” shows ${seconds(Math.abs(first.off))} ${first.off > 0 ? 'after' : 'before'} the voice says it.${rest}` })
  }
  return found
}

// Subtitles set straight on the picture, with no pill, over text the footage has of its own, as an app
// on a phone's screen: read from the shot's cut, which has no subtitles on it, five times a second.
async function subtitlesOnText({ dir, size, shots, chunks, workDir }, signal) {
  const bare = chunks.filter(chunk => chunk.over === 'footage')
  const wanted = []
  for (const chunk of bare) {
    for (let at = Math.ceil(chunk.start / READ_EVERY) * READ_EVERY; at < chunk.end; at += READ_EVERY) {
      const shot = shots.find(item => at >= item.in && at < item.out)
      if (shot?.file.endsWith('.mp4')) wanted.push({ chunk, shot, at, frame: Math.floor((at - shot.in) / READ_EVERY + 1e-6) + 1 })
    }
  }
  if (!wanted.length) return { found: [], read: true }
  mkdirSync(workDir, { recursive: true })
  const nameOf = (shot, frame) => join(workDir, `${shot.n}-${String(frame).padStart(4, '0')}.jpg`)
  await Promise.all([...new Set(wanted.map(item => item.shot))].map(shot => run('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(dir, shot.file), '-an', '-vf', `fps=${1 / READ_EVERY}:round=down,scale=${Math.round(size[0] / 2 / 2) * 2}:-2`, '-q:v', '3', join(workDir, `${shot.n}-%04d.jpg`)], { signal })))
  const files = [...new Set(wanted.map(item => nameOf(item.shot, item.frame)))]
  const texts = await readTexts(files, signal)
  if (!texts) return { found: [], read: false }
  const hits = []
  for (const item of wanted) {
    const under = (texts.get(nameOf(item.shot, item.frame)) ?? []).map(line => ({ ...line, x: line.x * size[0], y: line.y * size[1], w: line.w * size[0], h: line.h * size[1] })).find(line => line.sure >= 0.5 && /[\p{L}\p{N}]{3}/u.test(line.text) && line.h >= px(20, size) && across(line, item.chunk.box) > px(40, size) && down(line, item.chunk.box) > line.h / 2)
    if (under) hits.push({ ...item, under: under.text })
  }
  // One finding a shot, however many phrases pass over text in it.
  const found = []
  for (let from = 0; from < hits.length;) {
    let to = from
    while (hits[to + 1] && hits[to + 1].shot === hits[to].shot && hits[to + 1].at - hits[to].at < READ_EVERY * 1.6) to++
    const long = hits[to].at - hits[from].at + READ_EVERY
    if (long >= CLASH - 0.01 && !found.some(item => item.label === hits[from].shot.label)) found.push({ id: 'film-text-over', label: hits[from].shot.label, at: hits[from].at, picture: true, text: `The subtitle “${hits[from].chunk.text}” runs over other words in the picture for ${seconds(long)}.` })
    from = to + 1
  }
  return { found, read: true }
}

// The text in each picture, by its file, read a few at a time; null when this Mac cannot.
const READERS = 4
async function readTexts(files, signal) {
  const share = Math.ceil(files.length / READERS)
  const parts = Array.from({ length: Math.ceil(files.length / share) }, (_, index) => files.slice(index * share, (index + 1) * share))
  try {
    const out = await Promise.all(parts.map(async (part) => {
      const { stdout } = await run('osascript', ['-l', 'JavaScript', OCR, ...part], { signal, maxBuffer: 1 << 26 })
      return stdout.trim().split('\n').map((line, index) => [part[index], JSON.parse(line)])
    }))
    return new Map(out.flat())
  }
  catch (error) {
    if (signal?.aborted) throw error
    return null
  }
}
