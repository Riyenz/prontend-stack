import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { blockNetwork } from '../../blockout/scripts/render.mjs'
import { parseMove, timecode } from './board.mjs'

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
  const font = Math.round(height / 14)
  const inset = { x: Math.round(width * 0.08), y: Math.round(height * 0.2) }
  const box = { w: width - 2 * inset.x, h: height - 2 * inset.y }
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
  const hide = labels ? '' : 'text { display: none !important; }'
  await page.setContent(`<!doctype html><style>html, body { margin: 0; } svg { display: block; width: ${across}px; height: ${down}px; } ${hide}</style>${svg.replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>/gi, '')}`)
  await settleImages(page)
  const jpeg = await page.screenshot({ type: 'jpeg', quality: 72 })
  await context.close()
  return `data:image/jpeg;base64,${jpeg.toString('base64')}`
}

const MOVE_NAMES = {
  'static': 'LOCKED OFF',
  'push-in': 'PUSH IN',
  'pull-out': 'PULL OUT',
  'pan-left': 'PAN L',
  'pan-right': 'PAN R',
  'tilt-up': 'TILT UP',
  'tilt-down': 'TILT DOWN',
  'track-left': 'TRACK L',
  'track-right': 'TRACK R',
  'orbit-left': 'ORBIT L',
  'orbit-right': 'ORBIT R',
  'crane-up': 'CRANE UP',
  'crane-down': 'CRANE DOWN',
  'follow': 'FOLLOW',
  'handheld': 'HANDHELD',
  'whip-pan': 'WHIP PAN',
}

const RED = '#d6402f'

// The arrow for a camera move, drawn over the frame the way a storyboard artist draws it: a push-in
// or pull-out as the end framing, dashed, with arrows from corner to corner; a pan, track or tilt as
// one long arrow; an orbit as a curved one. Returns the marks and where the move's name goes.
function moveMarks(kind, [width, height], stroke) {
  const arrow = (x1, y1, x2, y2) => {
    const angle = Math.atan2(y2 - y1, x2 - x1)
    const head = stroke * 4
    const wing = a => `${x2 - head * Math.cos(angle + a)},${y2 - head * Math.sin(angle + a)}`
    return `<path d="M${x1},${y1} L${x2},${y2} M${wing(0.5)} L${x2},${y2} L${wing(-0.5)}"/>`
  }
  const [w, h] = [width, height]
  const inner = { x: w * 0.2, y: h * 0.2, w: w * 0.6, h: h * 0.6 }
  const corners = [[0, 0], [1, 0], [0, 1], [1, 1]]
  const frameIn = `<rect x="${inner.x}" y="${inner.y}" width="${inner.w}" height="${inner.h}" stroke-dasharray="${stroke * 3} ${stroke * 2}"/>`
  switch (kind) {
    case 'push-in':
      return { marks: frameIn + corners.map(([cx, cy]) => arrow(w * (0.04 + cx * 0.92), h * (0.06 + cy * 0.88), inner.x + cx * inner.w, inner.y + cy * inner.h)).join(''), label: [w / 2, inner.y - stroke * 3] }
    case 'pull-out':
      return { marks: frameIn + corners.map(([cx, cy]) => arrow(inner.x + cx * inner.w, inner.y + cy * inner.h, w * (0.04 + cx * 0.92), h * (0.06 + cy * 0.88))).join(''), label: [w / 2, inner.y - stroke * 3] }
    case 'pan-left': case 'track-left': case 'whip-pan':
      return { marks: arrow(w * 0.78, h * 0.5, w * 0.22, h * 0.5) + (kind === 'whip-pan' ? arrow(w * 0.7, h * 0.56, w * 0.3, h * 0.56) : ''), label: [w / 2, h * 0.5 - stroke * 4] }
    case 'pan-right': case 'track-right':
      return { marks: arrow(w * 0.22, h * 0.5, w * 0.78, h * 0.5), label: [w / 2, h * 0.5 - stroke * 4] }
    case 'tilt-up': case 'crane-up':
      return { marks: arrow(w * 0.88, h * 0.78, w * 0.88, h * 0.22), label: [w * 0.88, h * 0.16] }
    case 'tilt-down': case 'crane-down':
      return { marks: arrow(w * 0.88, h * 0.22, w * 0.88, h * 0.78), label: [w * 0.88, h * 0.16] }
    case 'orbit-left': case 'orbit-right': {
      const [from, to] = kind === 'orbit-right' ? [w * 0.25, w * 0.75] : [w * 0.75, w * 0.25]
      const sweep = kind === 'orbit-right' ? 0 : 1
      const end = arrow(to - (to - from) * 0.02, h * 0.71, to, h * 0.7)
      return { marks: `<path d="M${from},${h * 0.7} A${w * 0.25},${h * 0.12} 0 0 ${sweep} ${to},${h * 0.7}"/>${end}`, label: [w / 2, h * 0.6] }
    }
    case 'follow':
      return { marks: arrow(w * 0.3, h * 0.86, w * 0.7, h * 0.86) + arrow(w * 0.3, h * 0.92, w * 0.7, h * 0.92), label: [w / 2, h * 0.82] }
    case 'handheld': {
      const points = Array.from({ length: 13 }, (_, index) => `${w * (0.3 + index * 0.4 / 12)},${h * 0.88 + (index % 2 ? -1 : 1) * stroke * 2}`)
      return { marks: `<polyline points="${points.join(' ')}"/>`, label: [w / 2, h * 0.83] }
    }
    default:
      return { marks: '', label: [w * 0.82, h * 0.92] }
  }
}

// The marks over one shot's frame, as an SVG of the frame's size: the camera move with its name and
// speed, the slate (SH 04), the timecode with the duration, and REAL UI on a real screenshot.
export function overlaySvg(shot, number, [width, height]) {
  const stroke = Math.max(2, Math.round(height / 160))
  const font = Math.round(height / 30)
  const pad = Math.round(height / 40)
  const move = shot.move ? parseMove(shot.move) : null
  const { marks, label } = move?.kind ? moveMarks(move.kind, [width, height], stroke) : { marks: '', label: null }
  const moveName = move?.kind ? MOVE_NAMES[move.kind] + (move.speed ? `, ${move.speed.replace(/ly$/, '').toUpperCase()}` : '') : ''
  const moveText = moveName && label ? `<text x="${label[0]}" y="${label[1]}" text-anchor="middle" fill="${RED}" stroke="#fff" stroke-width="${stroke * 1.5}" paint-order="stroke" font-weight="700">${xml(moveName)}</text>` : ''
  const tag = (x, text, dark) => {
    const w = Math.round(text.length * font * 0.62 + pad)
    const box = `<rect x="${x}" y="${pad}" width="${w}" height="${Math.round(font * 1.5)}" rx="${Math.round(font / 4)}" fill="${dark ? '#1c1a17' : '#fff'}" stroke="#1c1a17" stroke-width="${dark ? 0 : stroke / 2}"/>`
    return { svg: `${box}<text x="${x + pad / 2}" y="${pad + font * 1.08}" fill="${dark ? '#fff' : '#1c1a17'}">${xml(text)}</text>`, w }
  }
  const slate = tag(pad, `SH ${String(number).padStart(2, '0')}`, true)
  const real = shot.realUI ? tag(pad * 2 + slate.w, 'REAL UI', false) : { svg: '', w: 0 }
  const clock = `${timecode(shot.in)}–${timecode(shot.out)} · ${Math.round(shot.duration * 10) / 10} s`
  const clockWidth = Math.round(clock.length * font * 0.62 + pad)
  const time = tag(width - pad - clockWidth, clock, false)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="${font}"><g fill="none" stroke="${RED}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${marks}</g>${moveText}${slate.svg}${real.svg}${time.svg}</svg>`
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
    await page.setContent(`<!doctype html><style>html, body { margin: 0; } body > svg { display: block; ${layer} } text { display: none !important; }</style>${stripped}`)
    await settleImages(page)
    await page.screenshot({ path: clean })
  }
  await context.close()
}
