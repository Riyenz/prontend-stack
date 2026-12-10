import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { crc32 } from 'node:zlib'
import { blockNetwork } from './render.mjs'

// A Design is an HTML page at the image's exact size: the real words, the background, the brand's
// colours, fonts, logo and app screens, which is the final image as it is. Its fonts and images are files
// of the repo, named by paths relative to the page; nothing loads from the network and it runs no script.
// Every part the user may talk about has data-region="<name>", and the page's background is the CSS
// variable --bg on :root, so the studio can change it.

// The tags a run of words may hold. A region whose content is only text and these is words the studio
// can edit in place: anything else in it, such as an image, keeps it a note for the agent.
export const WORD_TAGS = ['br', 'span', 'em', 'strong', 'b', 'i', 'u', 'sup', 'sub', 'small', 'mark']
const TYPES = { '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.svg': 'image/svg+xml' }
const NOT_ALLOWED = 'script, iframe, object, embed, audio, video, link[rel~="stylesheet" i][href^="http" i]'

// The page's size: its scrolling width and height in a small window, so a page sized in px says its own
// size and one sized by the window, in vw, vh or %, says a size that is plainly not the image's.
// { size, problems }, problems what kept it from opening.
export async function measurePage(browser, file) {
  const context = await browser.newContext({ viewport: { width: 200, height: 200 }, deviceScaleFactor: 1 })
  await blockNetwork(context, ['file:///'])
  const page = await context.newPage()
  try {
    await page.goto(pathToFileURL(file).href)
    const size = await page.evaluate(async () => {
      await document.fonts.ready
      return [document.documentElement.scrollWidth, document.documentElement.scrollHeight]
    })
    return { size, problems: [] }
  }
  catch (error) {
    return { size: null, problems: [`the page did not open: ${String(error?.message || error).split('\n')[0]}`] }
  }
  finally {
    await context.close()
  }
}

// Opens a Design's page at its exact size once its fonts and images are in, as the studio and the export
// show it, and when asked saves it as png. Returns what inspectPage found, the files it could not load,
// and any network request it made.
export async function renderPage(browser, screen, { png } = {}) {
  const [width, height] = screen.size
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
  const requests = await blockNetwork(context, ['file:///'])
  const page = await context.newPage()
  const missing = []
  page.on('requestfailed', (request) => {
    const url = request.url()
    if (url.startsWith('file:')) missing.push(relative(dirname(screen.file), new URL(url).pathname) || url)
  })
  await page.goto(pathToFileURL(screen.file).href)
  await page.evaluate(settlePage)
  const found = await page.evaluate(inspectPage, { width, height, wordTags: WORD_TAGS, notAllowed: NOT_ALLOWED })
  if (png) await page.screenshot({ path: png })
  await context.close()
  const problems = [...new Set(missing)].map(path => `missing file: ${decodeURIComponent(path)} does not load; give its path from the page, as ../../brand/logo.svg`)
  return { ...found, problems: [...problems, ...found.problems], requests }
}

// Runs in the page: waits for its fonts, every font it declares but does not use yet, and its images.
async function settlePage() {
  await document.fonts.ready
  await Promise.all([...document.fonts].filter(face => face.status === 'unloaded').map(face => face.load().catch(() => null)))
  await Promise.all([...document.images].map(image => image.decode().catch(() => null)))
  await document.fonts.ready
}

// Runs in the page at its exact size. A region is an element with data-region; its label is its words.
// Each region gets a point where a click lands on it and on no region inside it, the point the studio
// pins, and words, whether the studio may edit its words in place.
function inspectPage({ width, height, wordTags, notAllowed }) {
  const problems = []
  const warnings = []
  const flat = text => String(text ?? '').trim().replace(/\s+/g, ' ')
  const root = document.documentElement
  const [scrollWidth, scrollHeight] = [root.scrollWidth, root.scrollHeight]
  if (scrollWidth !== width || scrollHeight !== height) problems.push(`the page is ${scrollWidth}x${scrollHeight} at ${width}x${height}: something runs past its edge. Give html and body margin: 0, width: ${width}px, height: ${height}px and overflow: hidden`)
  for (const element of document.querySelectorAll(notAllowed)) problems.push(`<${element.localName}>: a Design is a still page; it runs no script and plays nothing`)
  for (const face of document.fonts) {
    if (face.status === 'error') problems.push(`font: "${face.family.replace(/^["']|["']$/g, '')}" did not load; check the url in its @font-face`)
  }
  for (const image of document.images) {
    if (!image.complete || !image.naturalWidth) problems.push(`image: ${image.getAttribute('src')?.slice(0, 120) ?? 'an <img> with no src'} did not load`)
  }
  if (!getComputedStyle(root).getPropertyValue('--bg').trim()) problems.push('the page sets no --bg; put the background colour on :root as --bg, such as :root { --bg: #F4EFE6; }, and use it, as body { background: var(--bg); }')

  const counts = new Map()
  for (const element of document.querySelectorAll('[data-region]')) counts.set(element.dataset.region, (counts.get(element.dataset.region) ?? 0) + 1)
  for (const [name, count] of counts) {
    if (!name.trim()) problems.push('an element has an empty data-region; name every region')
    else if (count > 1) problems.push(`data-region "${name}" is used ${count} times; each region needs its own name`)
  }
  const grid = (box, steps) => {
    const points = []
    for (let row = 0; row < steps; row++) {
      for (let col = 0; col < steps; col++) points.push([box.left + (box.right - box.left) * (col + 0.5) / steps, box.top + (box.bottom - box.top) * (row + 0.5) / steps])
    }
    const middle = [(box.left + box.right) / 2, (box.top + box.bottom) / 2]
    return points.sort((a, b) => Math.hypot(a[0] - middle[0], a[1] - middle[1]) - Math.hypot(b[0] - middle[0], b[1] - middle[1]))
  }
  const regionAt = ([x, y]) => document.elementFromPoint(x, y)?.closest('[data-region]') ?? null
  const regions = []
  for (const element of document.querySelectorAll('[data-region]')) {
    const name = element.dataset.region.trim()
    if (!name) continue
    const rect = element.getBoundingClientRect()
    const seen = { left: Math.max(0, rect.left), top: Math.max(0, rect.top), right: Math.min(innerWidth, rect.right), bottom: Math.min(innerHeight, rect.bottom) }
    const visible = seen.right > seen.left && seen.bottom > seen.top
    const point = visible ? grid(seen, 16).find(spot => regionAt(spot) === element) ?? null : null
    if (!visible) problems.push(`region ${name} lies outside the image`)
    else if (!point) problems.push(`region ${name} cannot be pinned: the regions over it cover all of it`)
    const text = flat(element.innerText)
    const words = Boolean(text) && [...element.querySelectorAll('*')].every(child => wordTags.includes(child.localName))
    const style = getComputedStyle(element)
    // Half a letter of slack: tall letters and descenders reach past a tight line height by design.
    const slack = parseFloat(style.fontSize) / 2
    if (words && style.overflow === 'visible' && element.clientHeight && (element.scrollWidth > element.clientWidth + slack || element.scrollHeight > element.clientHeight + slack)) warnings.push(`layout: the words of ${name} run past its box`)
    const parent = element.parentElement?.closest('[data-region]')?.dataset.region ?? null
    regions.push({ id: name, label: text.slice(0, 120), parent, point, words, box: { x: rect.left, y: rect.top, w: rect.width, h: rect.height } })
  }
  const emptyPoint = grid({ left: 0, top: 0, right: innerWidth, bottom: innerHeight }, 24).find(spot => !regionAt(spot)) ?? null
  return { problems, warnings, regions, emptyPoint, size: [scrollWidth, scrollHeight] }
}

// The page as the studio's frame shows it, with nothing to load: its styles in order, with every url()
// of a file a data: URL, its body with every src the same, and the attributes of its html and body tags.
// Each file is read once for the round: assets maps its path to its number, and the parts say
// __ASSET_<n>__ in its place, which the frame fills in from the round's list. { parts, problems }.
export function inlinePage(file, html, assets) {
  const problems = []
  const asset = (from, reference) => {
    const ref = reference.trim().replace(/^["']|["']$/g, '')
    if (!ref || ref.startsWith('data:') || ref.startsWith('#')) return null
    if (/^(https?:)?\/\//i.test(ref)) {
      problems.push(`network: ${ref.slice(0, 120)}; keep the file in the repo and give its path from the page`)
      return null
    }
    if (/^(\/|file:)/i.test(ref)) {
      problems.push(`${ref.slice(0, 120)} is a path from the disk's root; give its path from the page, as ../../brand/logo.svg`)
      return null
    }
    const path = resolve(dirname(from), decodeURI(ref.split(/[?#]/)[0]))
    if (!existsSync(path)) return null
    if (!assets.has(path)) assets.set(path, assets.size)
    return `__ASSET_${assets.get(path)}__`
  }
  const urls = (from, css) => css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (whole, quote, ref) => {
    const placed = asset(from, ref)
    return placed ? `url("${placed}")` : whole
  })
  const styles = []
  for (const [tag, inner] of [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>|<link\b[^>]*>/gi)]) {
    if (inner !== undefined) {
      styles.push(urls(file, inner))
      continue
    }
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]
    if (!/\brel\s*=\s*["']?stylesheet/i.test(tag) || !href) continue
    const sheet = /^(https?:)?\/\//i.test(href) ? null : resolve(dirname(file), href)
    if (sheet && existsSync(sheet)) styles.push(urls(sheet, readFileSync(sheet, 'utf8')))
    else if (!sheet) problems.push(`network: ${href.slice(0, 120)}; keep the stylesheet in the repo`)
  }
  const attributes = tag => /<\w+\b([^>]*)>/.exec(tag ?? '')?.[1].trim() ?? ''
  const htmlTag = /<html\b[^>]*>/i.exec(html)?.[0]
  const bodyTag = /<body\b[^>]*>/i.exec(html)
  const after = bodyTag ? html.slice(bodyTag.index + bodyTag[0].length) : html.replace(/^[\s\S]*<\/head>/i, '')
  const body = after.replace(/<\/body>[\s\S]*$/i, '').replace(/<\/html>[\s\S]*$/i, '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/(<(?:img|source|image|use)\b[^>]*?\s(?:src|href|xlink:href)\s*=\s*)(["'])([^"']*)\2/gi, (whole, start, quote, ref) => {
      const placed = asset(file, ref)
      return placed ? `${start}${quote}${placed}${quote}` : whole
    })
    .replace(/(\sstyle\s*=\s*)(["'])([^"']*)\2/gi, (whole, start, quote, css) => `${start}${quote}${urls(file, css)}${quote}`)
  return { parts: { style: styles.join('\n'), body: body.trim(), htmlAttrs: attributes(htmlTag), bodyAttrs: attributes(bodyTag?.[0]) }, problems }
}

// The data: URL of each asset, by number, for the screen page.
export function assetUrls(assets) {
  return [...assets.keys()].map(path => `data:${TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream'};base64,${readFileSync(path).toString('base64')}`)
}

// The start tag of the element whose data-region is region, and where its content ends: { start, open,
// close }, open the index after the start tag and close the index of its end tag. null when there is
// none, or no end tag to find.
function regionSpan(html, region) {
  const escaped = region.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const start = new RegExp(`<([a-zA-Z][\\w-]*)\\b[^>]*\\sdata-region\\s*=\\s*(["'])${escaped}\\2[^>]*>`).exec(html)
  if (!start) return null
  const name = start[1].toLowerCase()
  const tags = new RegExp(`<(/?)${name}\\b[^>]*?(/?)>`, 'gi')
  tags.lastIndex = start.index + start[0].length
  let depth = 1
  for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
    if (tag[2]) continue
    depth += tag[1] ? -1 : 1
    if (!depth) return { start: start.index, open: start.index + start[0].length, close: tag.index }
  }
  return null
}

// Words typed in the studio as the HTML of the region they replace: text, line breaks and the inline
// tags of WORD_TAGS with only their class; any other tag goes and its text stays. A new line is a <br>.
export function cleanWords(words) {
  return String(words)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(\/?)([a-zA-Z][\w-]*)\b([^>]*)>/g, (whole, closing, tag, rest) => {
      const name = tag.toLowerCase()
      if (!WORD_TAGS.includes(name)) return ''
      if (name === 'br') return closing ? '' : '<br>'
      if (closing) return `</${name}>`
      const kept = /\bclass\s*=\s*(["'])([\w -]*)\1/i.exec(rest)?.[2].trim()
      return kept ? `<${name} class="${kept}">` : `<${name}>`
    })
    .replace(/<(?![a-z/!])/gi, '&lt;')
    .replace(/\r?\n/g, '<br>')
    .trim()
}

// The page with the words of one region replaced; throws when the page has no such region.
export function setWords(html, region, words) {
  const span = regionSpan(html, region)
  if (!span) throw new Error(`The page has no region ${region} with an end tag to put words in.`)
  const tags = [...html.slice(span.open, span.close).matchAll(/<\/?([a-zA-Z][\w-]*)/g)].map(([, tag]) => tag.toLowerCase())
  if (tags.some(tag => !WORD_TAGS.includes(tag))) throw new Error(`Region ${region} holds more than words, so it changes by a note, not here.`)
  return html.slice(0, span.open) + cleanWords(words) + html.slice(span.close)
}

// The words of one region of the page, as its HTML.
export function wordsOf(html, region) {
  const span = regionSpan(html, region)
  return span ? html.slice(span.open, span.close) : null
}

// The page with --bg on :root set to colour, #RRGGBB; throws when the page sets no --bg there.
export function setBackground(html, colour) {
  if (!/^#[0-9a-f]{6}$/i.test(colour)) throw new Error(`${colour} is not a colour as #RRGGBB.`)
  let found = false
  const changed = html.replace(/(:root\s*\{[^}]*?--bg\s*:\s*)([^;}]+)/i, (whole, start) => {
    found = true
    return `${start}${colour.toUpperCase()}`
  })
  if (!found) throw new Error('The page sets no --bg on :root, so its background cannot change here.')
  return changed
}

// The background a page sets, --bg on :root, or null.
export function backgroundOf(html) {
  return /:root\s*\{[^}]*?--bg\s*:\s*([^;}]+)/i.exec(html)?.[1].trim() ?? null
}

// A Design's export: each screen drawn at its exact size into finalDir as <label>.png, the PNGs there
// from before taken out first, and with several screens a zip of them as zipName. { files, zip,
// problems }: the PNGs' names, the zip's or null, and what kept a screen from drawing.
export async function exportPages(browser, screens, finalDir, { zipName }) {
  mkdirSync(finalDir, { recursive: true })
  for (const file of readdirSync(finalDir)) {
    if (file.endsWith('.png') || file.endsWith('.zip')) rmSync(join(finalDir, file))
  }
  const problems = []
  const files = []
  for (const screen of screens) {
    for (const line of screen.problems) problems.push(`${screen.label}: ${line}`)
    if (!screen.size) continue
    const png = join(finalDir, `${screen.label}.png`)
    const found = await renderPage(browser, screen, { png })
    for (const line of [...found.problems, ...found.requests.map(request => `network: ${request}`)]) problems.push(`${screen.label}: ${line}`)
    files.push(`${screen.label}.png`)
  }
  if (problems.length) {
    for (const file of files) rmSync(join(finalDir, file), { force: true })
    return { files: [], zip: null, problems }
  }
  if (files.length < 2) return { files, zip: null, problems }
  writeFileSync(join(finalDir, zipName), zipFiles(files.map(name => ({ name, bytes: readFileSync(join(finalDir, name)) }))))
  return { files, zip: zipName, problems }
}

// A .zip of files [{ name, bytes }], stored as they are: PNGs gain nothing from compression.
export function zipFiles(files) {
  const locals = []
  const centrals = []
  let offset = 0
  // 1 January 2026, 12:00, in DOS time, so the same files make the same zip.
  const [time, date] = [12 << 11, ((2026 - 1980) << 9) | (1 << 5) | 1]
  for (const { name, bytes } of files) {
    const nameBytes = Buffer.from(name, 'utf8')
    const crc = crc32(bytes)
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034B50, 0)
    head.writeUInt16LE(20, 4)
    head.writeUInt16LE(0x0800, 6)
    head.writeUInt16LE(0, 8)
    head.writeUInt16LE(time, 10)
    head.writeUInt16LE(date, 12)
    head.writeUInt32LE(crc, 14)
    head.writeUInt32LE(bytes.length, 18)
    head.writeUInt32LE(bytes.length, 22)
    head.writeUInt16LE(nameBytes.length, 26)
    head.writeUInt16LE(0, 28)
    locals.push(head, nameBytes, bytes)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014B50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(0, 10)
    central.writeUInt16LE(time, 12)
    central.writeUInt16LE(date, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(bytes.length, 20)
    central.writeUInt32LE(bytes.length, 24)
    central.writeUInt16LE(nameBytes.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, nameBytes)
    offset += head.length + nameBytes.length + bytes.length
  }
  const directory = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054B50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}
