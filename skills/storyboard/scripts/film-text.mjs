import { execFile } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { safeZones, ZONE_WORDS } from './checks.mjs'
import { insideFolders } from './motion.mjs'
import { filmWords } from './film-voice.mjs'
import { timeWritten } from './subtitles.mjs'
import { alike, bare } from './take.mjs'

// The words in a finished film: the headlines and subtitles where the film's own page draws them, the
// words a composition shows and when, and the text already in the footage, read from the frames the
// film was cut from with macOS's own text recognition. A composition also draws whole app screens,
// whose small print is a picture of an app and not a headline, so only the words its shot names as its
// super, or the voice says in it, are held to the rules.
//
// A composition's page is not the film: a layer can cover words the page still counts as showing, and
// a take's word times are not yet where the film says them. So what it finds there is only a lead, and
// becomes a finding once the finished film's own picture, and for a word out of step its own sound, say
// the same. One they cannot settle is listed as not checked.

const run = promisify(execFile)
const OCR = fileURLToPath(new URL('film-ocr.js', import.meta.url))
const TOUCH = 8
// On a frame 1080 wide: type under 32 px is under 12 on a phone's screen.
const SMALLEST = 32
// Words in a composition are read while they stand at least this high.
const HEADLINE = 44
const EVERY = 0.05
// In nine finished films a phrase came at most 0.6 s after the voice said it, by the film's own sound; in
// a round sent back for not matching, 0.9 to 2.3 s after.
const LATE = 0.8
const EARLY = 1.5
// How often the footage under a subtitle is read, and how long text must stay under it. In the same films
// a phone filling the frame puts its small print under a subtitle for 0.4 s, which nobody would mend.
const READ_EVERY = 0.2
const CLASH = 0.6
// Words that come up within this of each other came up together, as a phrase.
const TOGETHER = 0.12
// How alike a word and one read in the picture must be, and how many of a text's words must be read.
const READ_ALIKE = 0.7
const READ_SHARE = 0.5

const px = (value, size) => value * size[0] / 1080
const across = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
const down = (a, b) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
const tokens = text => (String(text ?? '').toLowerCase().match(/[\p{L}\p{N}₱$€£][\p{L}\p{N}.,'’-]*/gu) ?? []).map(word => bare(word).replace(/^p(?=\d)/, '')).filter(Boolean)
const keyOf = text => tokens(text).join('')
const seconds = value => `${Math.round(value * 10) / 10} s`

// { found: [{ id, label, at, text }], read, unsure }, read whether this Mac could read the picture's
// text, unsure a line for each lead that could not be settled. shots: [{ label, n, in, out, file, super,
// composition: { path, id, from }, words }], file the shot's cut in dir and words the voice's words in it,
// [{ text, start }] in seconds of the film; film the finished file and lines the narrator's lines in it, as
// film-voice.mjs takes them.
export async function checkText({ film, lines, dir, size, shots, chunks, folders, browser, workDir }, signal) {
  const drawn = await drawnWords(browser, dir, size, shots, chunks)
  const [shown, clash] = await Promise.all([
    Promise.all(shots.filter(shot => shot.composition).map(shot => compositionWords(browser, shot, size, folders))),
    subtitlesOnText({ dir, size, shots, chunks: drawn.chunks, workDir }, signal),
  ])
  const found = [...clash.found]
  for (const { shot, box, font, spills } of drawn.supers) found.push(...placeProblems(shot, shot.super, box, size, shot.in), ...(spills || font < px(SMALLEST + 4, size) ? [{ id: 'film-text-small', label: shot.label, at: shot.in, text: `The headline “${shot.super}” is too small to read on a phone.` }] : []))
  for (const chunk of drawn.chunks) found.push(...placeProblems(chunk.shot, chunk.text, chunk.box, size, chunk.start, 'subtitle'))
  const leads = shown.flatMap(item => compositionLeads(item, size, drawn.chunks))
  const settled = await settle(leads, { film, lines, dir, size, workDir }, signal)
  return { found: [...found, ...settled.found], read: clash.read && settled.read, unsure: settled.unsure }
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

// The words a composition shows while its shot plays, in seconds of the film: { shot, texts, words }.
// texts is each set of words a block shows, [{ block, text, at, until, stood, box, tall, placed }], box
// where it stands the longest and placed a moment it stands there; words each word of each block with the
// moment it first shows whole, [{ block, text, at, tall }]. A word is taken from the block's own text, so
// one that comes or goes letter by letter is that word or nothing, never the letters left of it.
async function compositionWords(browser, shot, size, folders) {
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] } })
  try {
    await context.route(url => !/^(data|blob|about):/.test(url.href) && !(url.protocol === 'file:' && insideFolders(fileURLToPath(url), folders)), route => route.abort())
    const page = await context.newPage()
    await page.goto(pathToFileURL(shot.composition.path).href, { waitUntil: 'load', timeout: 20000 })
    const { texts, words } = await page.evaluate(async ({ id, from, length, every, tall }) => {
      await document.fonts.ready
      const timeline = window.__timelines?.[id]
      if (!timeline) return { texts: [], words: [] }
      const texts = new Map()
      const words = new Map()
      const order = new Map()
      const inFrame = box => box.right > 0 && box.left < innerWidth && box.bottom > 0 && box.top < innerHeight
      const join = (box, rect) => (box ? { left: Math.min(box.left, rect.left), top: Math.min(box.top, rect.top), right: Math.max(box.right, rect.right), bottom: Math.max(box.bottom, rect.bottom) } : { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom })
      const visible = (node) => {
        if (getComputedStyle(node).visibility === 'hidden') return false
        let shown = 1
        for (let up = node; up; up = up.parentElement) shown *= Number(getComputedStyle(up).opacity)
        return shown >= 0.5
      }
      // A block's words, each { text, pieces }, its pieces the stretches of text nodes it is made of.
      const wordsOf = (nodes) => {
        const out = []
        let open = null
        let bottom = null
        for (const node of nodes) {
          const range = document.createRange()
          range.selectNodeContents(node)
          const rect = range.getBoundingClientRect()
          // A new line with no space before it, as after a <br>, starts a word.
          if (bottom !== null && rect.height && rect.top > bottom - rect.height * 0.2) open = null
          if (rect.height) bottom = rect.bottom
          for (const part of node.data.matchAll(/\s+|\S+/g)) {
            if (/^\s/.test(part[0])) open = null
            else {
              if (!open) out.push(open = { text: '', pieces: [] })
              open.text += part[0]
              open.pieces.push({ node, from: part.index, to: part.index + part[0].length })
            }
          }
        }
        return out
      }
      for (let step = 0; step * every < length; step++) {
        const t = step * every
        for (const clip of document.querySelectorAll('.clip[data-start]')) {
          const start = Number(clip.getAttribute('data-start')) || 0
          const long = Number(clip.getAttribute('data-duration'))
          clip.style.visibility = from + t >= start && (!(long > 0) || from + t < start + long) ? '' : 'hidden'
        }
        timeline.seek(from + t, false)
        const blocks = new Map()
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        for (let node; (node = walker.nextNode());) {
          if (/^(?:script|style)$/i.test(node.parentElement.tagName)) continue
          let block = node.parentElement
          while (block.parentElement && getComputedStyle(block).display.startsWith('inline')) block = block.parentElement
          if (!blocks.has(block)) blocks.set(block, [])
          blocks.get(block).push(node)
        }
        for (const [block, nodes] of blocks) {
          const sees = new Map(nodes.map(node => [node, node.data.trim() ? visible(node.parentElement) : false]))
          if (![...sees.values()].some(Boolean)) continue
          const shown = []
          wordsOf(nodes).forEach((word, index) => {
            if (!word.pieces.every(piece => sees.get(piece.node))) return
            let box = null
            let high = 0
            for (const { node, from, to } of word.pieces) {
              const range = document.createRange()
              range.setStart(node, from)
              range.setEnd(node, to)
              const rect = range.getBoundingClientRect()
              high = Math.max(high, rect.height)
              if (rect.width) box = join(box, rect)
            }
            if (!box || high < tall || !inFrame(box)) return
            shown.push({ text: word.text, index, box, tall: high })
          })
          if (!shown.length) continue
          if (!order.has(block)) order.set(block, order.size)
          const own = order.get(block)
          for (const word of shown) {
            const middle = { left: (word.box.left + word.box.right) / 2, top: (word.box.top + word.box.bottom) / 2 }
            const key = `${own} ${word.index} ${word.text}`
            if (!words.has(key) && middle.left > 0 && middle.left < innerWidth && middle.top > 0 && middle.top < innerHeight) words.set(key, { block: own, text: word.text, at: t, tall: word.tall })
          }
          const text = shown.map(word => word.text).join(' ')
          const box = shown.reduce((all, word) => join(all, word.box), null)
          const high = Math.max(...shown.map(word => word.tall))
          // The line box holds room over and under the letters.
          const room = high * 0.18
          const place = [box.left, box.top + room, box.right - box.left, box.bottom - box.top - 2 * room].map(Math.round)
          const seen = texts.get(`${own} ${text}`) ?? { block: own, text, at: t, until: t, places: {} }
          seen.until = t
          const spot = seen.places[place.map(value => Math.round(value / 4)).join()] ??= { box: { x: place[0], y: place[1], w: place[2], h: place[3] }, tall: high, times: [] }
          spot.times.push(t)
          texts.set(`${own} ${text}`, seen)
        }
      }
      return {
        words: [...words.values()],
        texts: [...texts.values()].map(({ places, ...item }) => {
          const { box, tall, times } = Object.values(places).sort((a, b) => b.times.length - a.times.length)[0]
          return { ...item, box, tall, stood: times.length * every, placed: times[Math.floor(times.length / 2)] }
        }),
      }
    }, { id: shot.composition.id, from: shot.composition.from, length: shot.out - shot.in, every: EVERY, tall: px(HEADLINE, size) * 0.6 })
    const inFilm = time => shot.in + time
    return {
      shot,
      texts: texts.map(item => ({ ...item, at: inFilm(item.at), until: inFilm(item.until), placed: inFilm(item.placed) })),
      words: words.map(item => ({ ...item, at: inFilm(item.at), appears: item.at > 0.3 })),
    }
  }
  finally {
    await context.close()
  }
}

// What a composition's page says may be wrong, each with how to settle it: see: { text, at, box, up,
// upBox }, the words to read in the picture at that moment and place, and where they are sure to be up;
// or late, the phrases out of step.
function compositionLeads({ shot, texts, words }, size, chunks) {
  const leads = []
  const named = new Set(tokens(shot.super))
  const said = shot.words.map(word => ({ key: keyOf(word.text), start: word.start }))
  const spoken = text => said.some(item => item.key === keyOf(text))
  const isSaid = (list, tall) => tall >= px(HEADLINE, size) && list.length > 0 && list.filter(spoken).length / list.length >= 0.5
  const done = new Set()
  for (const block of texts) {
    const own = block.text.split(' ').filter(keyOf)
    if (!own.length || done.has(block.block)) continue
    const inSuper = tokens(block.text).filter(word => named.has(word)).length / own.length > 0.6
    if (!inSuper && !isSaid(own, block.tall)) continue
    // Its place, once it stands there long enough to read.
    if (block.stood < 0.5) continue
    // Its words are sure to be up where the block first showed them, maybe with more beside them.
    const first = texts.find(other => other.block === block.block && ` ${other.text} `.includes(` ${block.text} `))
    const see = { text: block.text, at: block.placed, box: block.box, up: first === block ? block.at + 0.3 : first.placed, upBox: first.box }
    const problems = placeProblems(shot, block.text, block.box, size, block.at, 'text')
    if (inSuper && block.tall / 1.25 < px(SMALLEST, size)) problems.push({ id: 'film-text-small', label: shot.label, at: block.at, text: `The words “${block.text}” are too small to read on a phone.` })
    const under = chunks.find(chunk => chunk.start < block.until && chunk.end > block.at && across(chunk.box, block.box) > px(TOUCH, size) && down(chunk.box, block.box) > px(TOUCH, size))
    // Read in the shot's cut, which has no subtitle over it yet.
    if (under) problems.push({ id: 'film-text-over', label: shot.label, at: Math.max(block.at, under.start), text: `The subtitle “${under.text}” covers the words “${block.text}”.`, cut: shot })
    if (problems.length) done.add(block.block)
    leads.push(...problems.map(({ cut, ...item }) => ({ item, see: { ...see, cut } })))
  }
  const late = lateWords(words, said, isSaid)
  if (late.length) leads.push({ item: { id: 'film-words-late', label: shot.label }, late: late.map(group => ({ ...group, box: texts.find(block => block.block === group.block)?.box })) })
  return leads
}

// The phrases that come up out of step with the voice, each { block, text, at, words }, by the first word
// said of those that come up together: a line that builds word by word is judged word by word, and one
// that shows whole by when the voice starts on it. A phrase another block showed in step is not late.
function lateWords(words, said, isSaid) {
  const groups = []
  for (const block of new Set(words.map(word => word.block))) {
    const own = words.filter(word => word.block === block && keyOf(word.text))
    if (!isSaid(own.map(word => word.text), Math.max(...own.map(word => word.tall), 0))) continue
    own.sort((a, b) => a.at - b.at).forEach((word, index) => {
      if (index && word.at - own[index - 1].at <= TOGETHER) groups.at(-1).push(word)
      else groups.push([word])
    })
  }
  const judged = groups.map((group) => {
    const heard = group.map(word => ({ key: keyOf(word.text), at: word.at, off: offFrom(word, said) })).filter(word => word.off !== null)
    return heard.length ? { block: group[0].block, text: group.map(word => word.text).join(' '), at: group[0].at, appears: group[0].appears, words: heard } : null
  }).filter(Boolean)
  const inStep = new Set(judged.filter(group => !outOfStep(group.words[0].off)).flatMap(group => group.words.map(word => word.key)))
  return judged.filter(group => group.appears && outOfStep(group.words[0].off) && !group.words.every(word => inStep.has(word.key)))
}

const outOfStep = off => off > LATE || off < -EARLY
// How long after the voice says a word it shows, by the nearest time it is said; null when it is not.
function offFrom(word, said) {
  const offs = said.filter(item => item.key === (word.key ?? keyOf(word.text))).map(item => word.at - item.start).sort((a, b) => Math.abs(a) - Math.abs(b))
  return offs.length ? offs[0] : null
}

// Holds the leads against the finished film: { found, unsure, read }.
async function settle(leads, { film, lines, dir, size, workDir }, signal) {
  if (!leads.length) return { found: [], unsure: [], read: true }
  const wanted = []
  const look = (at, cut) => {
    const from = cut ? { file: join(dir, cut.file), at: at - cut.in } : { file: film, at }
    const known = wanted.find(item => item.file === from.file && Math.abs(item.at - from.at) < 0.01)
    if (known) return known
    wanted.push(from)
    return from
  }
  for (const lead of leads) {
    if (lead.see) Object.assign(lead, { there: look(lead.see.at, lead.see.cut), up: look(lead.see.up, lead.see.cut) })
    for (const group of lead.late ?? []) Object.assign(group, { before: look(Math.max(0, group.at - 0.4)), after: [look(group.at + 0.25), look(group.at + 0.5)] })
  }
  const [read, heard] = await Promise.all([
    readFrames(wanted, workDir, signal),
    leads.some(lead => lead.late) ? filmWords({ film, lines }, signal) : null,
  ])
  const shows = (picture, text, box) => {
    const own = text.split(' ').map(keyOf).filter(Boolean)
    const inBox = (picture.lines ?? []).filter(line => across({ x: line.x * size[0], w: line.w * size[0] }, box) > 0 && down({ y: line.y * size[1], h: line.h * size[1] }, box) > 0).flatMap(line => line.text.split(/\s+/)).map(keyOf).filter(Boolean)
    return own.filter(word => inBox.some(other => alike(word, other) >= READ_ALIKE)).length / own.length >= READ_SHARE
  }
  const found = []
  const unsure = []
  for (const { item, see, there, up, late } of leads) {
    if (see) {
      if (read && shows(there, see.text, see.box)) found.push(item)
      // Read when it is sure to be up and not here: something covers it here, and nothing is wrong.
      else if (!read || !shows(up, see.text, see.upBox)) unsure.push(`Where “${see.text}” sits in the picture: it could not be read there`)
      continue
    }
    const sure = []
    for (const group of late) {
      const off = offInFilm(group, lines, heard)
      if (off !== null && !outOfStep(off)) continue
      if (read && shows(group.before, group.text, group.box)) continue
      if (off === null || (read && !group.after.some(picture => shows(picture, group.text, group.box)))) unsure.push(`“${group.text}” against the voice: ${off === null ? 'its words could not be placed on the film\'s own sound' : 'it could not be read in the picture'}`)
      else sure.push({ ...group, off })
    }
    if (!sure.length) continue
    // One finding a shot, by its first phrase: they slip together, as when the voice moved.
    const [first, ...others] = sure
    const rest = others.length ? ` ${others.length} more ${others.length === 1 ? 'phrase' : 'phrases'} of this shot ${others.length === 1 ? 'is' : 'are'} out of step too.` : ''
    found.push({ ...item, at: Math.min(first.at, first.at - first.off), text: `“${first.text}” shows ${seconds(Math.abs(first.off))} ${first.off > 0 ? 'after' : 'before'} the voice says it.${rest}` })
  }
  return { found, unsure, read: Boolean(read) }
}

// How far off a phrase is by the film's own sound, by the first of its words placed there surely; null
// when none is.
function offInFilm(group, lines, heard) {
  if (!heard) return null
  const said = lines.flatMap((line, index) => {
    const placed = heard[index] ?? []
    return (timeWritten(line.vo, placed) ?? []).filter(word => placed.some(item => item.sure !== false && Math.abs(item.start - word.start) < 0.005)).map(word => ({ key: keyOf(word.text), start: word.start }))
  })
  for (const word of group.words) {
    const off = offFrom(word, said)
    if (off !== null) return off
  }
  return null
}

// Reads the text in one frame of each { file, at }, as lines on it; null when this Mac cannot.
async function readFrames(pictures, workDir, signal) {
  mkdirSync(workDir, { recursive: true })
  await Promise.all(pictures.map((picture, index) => {
    picture.still = join(workDir, `see-${String(index).padStart(3, '0')}.jpg`)
    return run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, picture.at)), '-i', picture.file, '-frames:v', '1', '-q:v', '3', picture.still], { signal })
  }))
  const texts = await readTexts(pictures.filter(picture => existsSync(picture.still)).map(picture => picture.still), signal)
  if (!texts) return null
  for (const picture of pictures) picture.lines = texts.get(picture.still) ?? []
  return texts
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
