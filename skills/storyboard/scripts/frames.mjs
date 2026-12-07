import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { blockNetwork } from '../../blockout/scripts/render.mjs'
import { moveEnd } from '../../blockout/scripts/scene/camera.mjs'
import { parseMove } from './board.mjs'
import { moveWords } from './plain.mjs'

// What a storyboard draws on and round a shot's frame, beyond the blockout itself: a card for a shot
// with no frame yet, the real screenshot in a real UI frame, a small picture for the timeline, and
// the marks a storyboard artist puts on a panel (the camera move as an arrow, the slate, the
// timecode). The marks are for people only: they sit over the frame in the studio and in the
// labelled PNG, never in the clean PNG an image model gets.

const xml = text => String(text).replace(/[<>&"]/g, char => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[char])

// Words broken into lines of at most width characters.
function wrap(text, width) {
  const lines = []
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1]
    if (last && (`${last} ${word}`).length <= width) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

// A shot with no frame yet, as in a script round or a concept: a grey card with its beat and action,
// one region a pin can name.
export function cardSvg(shot, [width, height]) {
  const inset = { x: Math.round(width * 0.08), y: Math.round(height * 0.2) }
  const box = { w: width - 2 * inset.x, h: height - 2 * inset.y }
  // Small enough for the 16 characters a line takes at least, so a tall card's text stays on it.
  const font = Math.round(Math.min(height / 14, box.w / (18 * 0.55)))
  const lines = wrap(`${shot.beat || shot.id}: ${shot.action || 'no action yet'}`, Math.max(16, Math.floor(box.w / (font * 0.55)) - 2)).slice(0, Math.floor(box.h / (font * 1.35)) - 1)
  const text = lines.map((line, index) => `<text x="${inset.x + font}" y="${inset.y + font * 1.6 + index * font * 1.35}">${xml(line)}</text>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="system-ui, sans-serif" font-size="${font}" fill="#4d4d4d"><rect width="${width}" height="${height}" fill="#ededed"/><g id="card"><rect x="${inset.x}" y="${inset.y}" width="${box.w}" height="${box.h}" rx="${Math.round(font / 2)}" fill="#d9d9d9"/>${text}</g></svg>`
}

// The real screenshot as a data URL, so the round stays one file that loads nothing.
export function screenshotUrl(videoDir, path) {
  const file = join(videoDir, path)
  if (!existsSync(file)) return null
  const type = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[extname(file).toLowerCase()]
  return type ? `data:${type};base64,${readFileSync(file).toString('base64')}` : null
}

// A real UI frame: the screenshot fills the #screen region's first shape, cropped from the top, with
// the shape's rounded corners, under the region's label. The rest of the frame stays as drawn.
export async function withScreenshot(browser, svg, [width, height], url) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
  await blockNetwork(context, [])
  const page = await context.newPage()
  await page.setContent(svg.replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>/gi, ''))
  const composed = await page.evaluate((href) => {
    const NS = 'http://www.w3.org/2000/svg'
    const root = document.querySelector('svg')
    const region = root.querySelector('g#screen')
    const shape = region && [...region.children].find(child => /^(rect|path|ellipse|circle|polygon)$/.test(child.localName))
    if (!shape) return null
    const box = shape.getBBox()
    const clipId = 'screen-clip'
    const defs = document.createElementNS(NS, 'defs')
    const clip = document.createElementNS(NS, 'clipPath')
    clip.id = clipId
    clip.append(shape.cloneNode(false))
    defs.append(clip)
    root.prepend(defs)
    const image = document.createElementNS(NS, 'image')
    for (const [name, value] of Object.entries({ x: box.x, y: box.y, width: box.width, height: box.height, href, preserveAspectRatio: 'xMidYMin slice', 'clip-path': `url(#${clipId})` })) image.setAttribute(name, String(value))
    shape.after(image)
    return new XMLSerializer().serializeToString(root)
  }, url)
  await context.close()
  return composed
}

// Waits until every <image> in the page has its pixels, so a screenshot shows the real screen.
export async function settleImages(page) {
  await page.evaluate(() => Promise.all([...document.querySelectorAll('image')].map(node => new Promise((done) => {
    const probe = new Image()
    probe.onload = probe.onerror = done
    probe.src = node.getAttribute('href')
  }))))
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
}

// A small JPEG of the frame for the timeline: clean, with no labels, unless labels is true, as for a
// card, whose words are all it has.
export async function thumbnail(browser, svg, [width, height], { labels = false, across = 320 } = {}) {
  const down = Math.round(across * height / width)
  const context = await browser.newContext({ viewport: { width: across, height: down }, deviceScaleFactor: 1 })
  await blockNetwork(context, [])
  const page = await context.newPage()
  const hide = labels ? '' : 'text, .leader, .band { display: none !important; }'
  await page.setContent(`<!doctype html><style>html, body { margin: 0; } svg { display: block; width: ${across}px; height: ${down}px; } ${hide}</style>${svg.replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>/gi, '')}`)
  await settleImages(page)
  const jpeg = await page.screenshot({ type: 'jpeg', quality: 72 })
  await context.close()
  return `data:image/jpeg;base64,${jpeg.toString('base64')}`
}

const RED = '#d6402f'
const INK = '#1c1a17'

// The marks a storyboard artist puts over a shot's frame, for people only: where the camera move
// ends and arrows towards it, a chip that says the move in plain words, the slate (Shot 4) and the
// time. They sit over the frame in the studio and in the board PNG, never in the clean PNG an image
// model gets. lens is the camera's, so the end of the move is where the camera really ends. avoid is
// the boxes [left, top, right, bottom] of words already on the frame, as a flat sketch's labels: a
// chip moves off them, down from the top or up from the bottom. Returns { chips, marks, clear }:
// chips as { kind, box, text, dark }, kind 'slate', 'time' or 'move', marks as SVG paths with dashed ones apart, and clear, the boxes and
// lines labels keep off, for a 3D frame's label placement.
export function shotMarks(shot, number, [width, height], { lens = 35, avoid = [] } = {}) {
  const font = Math.round(height / 36)
  const pad = Math.round(height / 45)
  const stroke = Math.max(2, Math.round(height / 220))
  const chipHeight = Math.round(font * 1.6)
  // Wide enough for the studio's sans-serif at 600, whose letters average under 0.6 em.
  const chip = (kind, text, x, y, dark) => {
    const w = Math.round(text.length * font * 0.6 + font)
    return { kind, box: [x, y, x + w, y + chipHeight], text, dark }
  }
  const move = shot.move ? parseMove(shot.move) : null
  // The slate: one tag with the shot and its time, as the studio's slate says it while it plays.
  const chips = [chip('slate', slateText(shot, number), pad, pad, true)]
  if (move?.kind) chips.push(chip('move', moveWords(move.kind, move.speed).replace(/^The camera/, 'Camera'), pad, height - pad - chipHeight, false))
  const meets = ([l, t, r, b], [ol, ot, or, ob]) => l < or + pad / 2 && r > ol - pad / 2 && t < ob + pad / 2 && b > ot - pad / 2
  for (const item of chips) {
    const down = item.box[1] < height / 2
    for (let tries = 0; tries < 6; tries++) {
      const hit = avoid.find(other => meets(item.box, other))
      if (!hit) break
      const shift = down ? hit[3] + pad / 2 - item.box[1] : hit[1] - pad / 2 - item.box[3]
      item.box = [item.box[0], item.box[1] + shift, item.box[2], item.box[3] + shift].map(Math.round)
    }
  }

  const lines = []
  const dashed = []
  const solid = []
  const roomOf = box => [box[0] - stroke * 3, box[1] - stroke * 3, box[2] + stroke * 3, box[3] + stroke * 3]
  const inChip = ([x, y]) => chips.some(({ box }) => { const [l, t, r, b] = roomOf(box); return x >= l && x <= r && y >= t && y <= b })
  const arrow = (from, to) => {
    const angle = Math.atan2(to[1] - from[1], to[0] - from[0])
    const head = stroke * 4
    const wing = turn => [to[0] - head * Math.cos(angle + turn), to[1] - head * Math.sin(angle + turn)]
    lines.push([from, to], [wing(0.5), to, wing(-0.5)])
    solid.push(`M${pt(from)} L${pt(to)} M${pt(wing(0.5))} L${pt(to)} L${pt(wing(-0.5))}`)
  }
  // An arrow from a point along the way from a to b, moved on past any chip, to a point further on.
  const along = (a, b, from, to) => {
    const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    let start = from
    while (start < to - 0.2 && inChip(at(start))) start += 0.05
    while (inChip(at(to)) && to > start + 0.2) to -= 0.05
    arrow(at(start), at(to))
  }
  const end = move?.kind ? moveEnd(move.kind, move.speed, lens, width / height) : null
  if (end) {
    const [l, t, r, b] = [end[0] * width, end[1] * height, end[2] * width, end[3] * height].map(Math.round)
    const [cl, ct, cr, cb] = [Math.max(l, 0), Math.max(t, 0), Math.min(r, width), Math.min(b, height)]
    const edges = [[[l, t], [r, t]], [[r, t], [r, b]], [[r, b], [l, b]], [[l, b], [l, t]]]
      .filter(([[x1, y1], [x2, y2]]) => !(x1 === x2 && (x1 <= 0 || x1 >= width)) && !(y1 === y2 && (y1 <= 0 || y1 >= height)))
      .map(([[x1, y1], [x2, y2]]) => [[clamp(x1, 0, width), clamp(y1, 0, height)], [clamp(x2, 0, width), clamp(y2, 0, height)]])
    for (const edge of edges) {
      lines.push(edge)
      dashed.push(`M${pt(edge[0])} L${pt(edge[1])}`)
    }
    const corners = [[[0, 0], [cl, ct]], [[width, 0], [cr, ct]], [[0, height], [cl, cb]], [[width, height], [cr, cb]]]
    if (move.kind === 'push-in') for (const [outer, inner] of corners) along(outer, inner, 0.35, 0.92)
    if (move.kind === 'pull-out') for (const [outer, inner] of corners) along(inner, outer, 0.08, 0.6)
  }
  const middle = [width / 2, height / 2]
  const low = height * 0.86
  switch (move?.kind) {
    case 'pan-left': case 'track-left': arrow([width * 0.6, low], [width * 0.4, low]); break
    case 'pan-right': case 'track-right': arrow([width * 0.4, low], [width * 0.6, low]); break
    case 'whip-pan': arrow([width * 0.66, low], [width * 0.34, low]); arrow([width * 0.62, low + stroke * 4], [width * 0.38, low + stroke * 4]); break
    case 'tilt-up': case 'crane-up': arrow([width * 0.95, height * 0.62], [width * 0.95, height * 0.38]); break
    case 'tilt-down': case 'crane-down': arrow([width * 0.95, height * 0.38], [width * 0.95, height * 0.62]); break
    case 'orbit-left': case 'orbit-right': {
      const [from, to] = move.kind === 'orbit-right' ? [width * 0.32, width * 0.68] : [width * 0.68, width * 0.32]
      const arc = Array.from({ length: 13 }, (_, step) => {
        const turn = Math.PI * step / 12
        return [from + (to - from) * (1 - Math.cos(turn)) / 2, low - Math.sin(turn) * height * 0.06]
      })
      lines.push(arc)
      solid.push(`M${arc.map(pt).join(' L')}`)
      arrow(arc[11], arc[12])
      break
    }
    case 'follow': arrow([width * 0.4, low], [width * 0.6, low]); arrow([width * 0.4, low + stroke * 4], [width * 0.6, low + stroke * 4]); break
    case 'handheld': {
      const zigzag = Array.from({ length: 13 }, (_, index) => [middle[0] + (index - 6) * width * 0.02, low + (index % 2 ? -1 : 1) * stroke * 2])
      lines.push(zigzag)
      solid.push(`M${zigzag.map(pt).join(' L')}`)
      break
    }
  }
  return { chips, marks: { solid, dashed, stroke }, clear: { boxes: chips.map(({ box }) => roomOf(box)), lines }, font }
}

// The marks of shotMarks as an SVG of the frame's size, each chip a <g data-chip="move"> of its kind,
// so the studio can keep the move's out of the picture, where the subtitles go. The camera's marks keep off the real screen:
// screen, the #screen region's box { x, y, w, h }, is cut out of them, so its words stay readable.
export function overlaySvg({ chips, marks, font }, [width, height], screen = null) {
  const cut = screen ? `<mask id="shot-marks-mask"><rect width="${width}" height="${height}" fill="#fff"/><rect x="${Math.round(screen.x - marks.stroke * 2)}" y="${Math.round(screen.y - marks.stroke * 2)}" width="${Math.round(screen.w + marks.stroke * 4)}" height="${Math.round(screen.h + marks.stroke * 4)}" fill="#000"/></mask>` : ''
  const paths = [...marks.solid.map(d => `<path d="${d}"/>`), ...marks.dashed.map(d => `<path d="${d}" stroke-dasharray="${marks.stroke * 3} ${marks.stroke * 2}"/>`)].join('')
  const camera = paths ? `<g fill="none" stroke="${RED}" stroke-width="${marks.stroke}" stroke-linecap="round" stroke-linejoin="round"${screen ? ' mask="url(#shot-marks-mask)"' : ''}><g stroke="#fff" stroke-width="${marks.stroke * 2.4}" opacity="0.7">${paths}</g>${paths}</g>` : ''
  // The studio shows its own slate over the frame and the move in the shot panel, so it hides both
  // here, by data-chip; a board PNG keeps them.
  const chipSvg = chips.map(({ kind, box: [l, t, r, b], text, dark }) => `<g data-chip="${kind}"${kind === 'slate' ? ' class="slate"' : ''}><rect x="${l}" y="${t}" width="${r - l}" height="${b - t}" rx="${Math.round(font / 4)}" fill="${dark ? INK : '#fff'}" fill-opacity="${dark ? 1 : 0.94}"/><text x="${l + font / 2}" y="${(t + b) / 2}" dominant-baseline="central" fill="${dark ? '#fff' : INK}">${xml(text)}</text></g>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="${font}" font-weight="600" style="font-variant-numeric: tabular-nums">${cut}${camera}${chipSvg}</svg>`
}

const pt = ([x, y]) => `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

// "Shot 3 · 0:05.2 – 0:06.6 · 1.4 s": a shot's slate at rest, in the studio and on its board PNG.
export function slateText(shot, number = shot.n) {
  return `Shot ${number} · ${clockTime(shot.in)} – ${clockTime(shot.out)} · ${Math.round(shot.duration * 10) / 10} s`
}

// "0:03" or "1:02.5": the time in the video, as the studio says it.
function clockTime(seconds) {
  const tenths = Math.round(seconds * 10)
  const minutes = Math.floor(tenths / 600)
  const rest = (tenths - minutes * 600) / 10
  return `${minutes}:${String(Math.floor(rest)).padStart(2, '0')}${tenths % 10 ? `.${tenths % 10}` : ''}`
}

// Saves one shot's frame as two PNGs at its exact size: board, the frame with its labels and the
// storyboard marks, for people; clean, with neither, for the image or video model. A real UI frame
// keeps its screenshot in both. workDir holds the SVG it draws from.
export async function shotPngs(browser, { label, svg, overlay }, [width, height], { workDir, board, clean }) {
  const svgFile = join(workDir, `${label}.frame.svg`)
  writeFileSync(svgFile, svg)
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
  await blockNetwork(context, [])
  const page = await context.newPage()
  const stripped = svg.replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>/gi, '')
  const layer = `position: absolute; inset: 0; width: ${width}px; height: ${height}px;`
  if (board) {
    await page.setContent(`<!doctype html><style>html, body { margin: 0; } body > svg { display: block; ${layer} }</style>${stripped}${overlay}`)
    await settleImages(page)
    await page.screenshot({ path: board })
  }
  if (clean) {
    await page.setContent(`<!doctype html><style>html, body { margin: 0; } body > svg { display: block; ${layer} } text, .leader, .band { display: none !important; }</style>${stripped}`)
    await settleImages(page)
    await page.screenshot({ path: clean })
  }
  await context.close()
}
