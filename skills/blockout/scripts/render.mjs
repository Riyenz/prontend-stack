import { pathToFileURL } from 'node:url'

// Every request that is not the file itself, data:, blob: or about: is a network request. It is
// recorded and stopped, so a blockout that would load something fails fast instead of waiting.
// allowed holds URLs, and folders as URLs ending in /, any file in which may load.
export async function blockNetwork(context, allowed) {
  const requests = []
  const allows = href => allowed.some(entry => entry.endsWith('/') ? href.startsWith(entry) : href === entry)
  await context.route(url => !/^(data|blob|about):/.test(url.href) && !allows(url.href.split('#')[0]), (route) => {
    requests.push(`${route.request().method()} ${route.request().url()}`)
    return route.abort()
  })
  return requests
}

// Opens one SVG file on its own and, when asked, saves it at exactly its size: png with its labels,
// for people, and clean without them or their leaders, for the image model. Every grey shape and
// its layering stay in both. Returns what inspectSvg found, the svg's own width and height
// attributes, and any network request it made.
export async function renderSvg(browser, screen, { png, clean } = {}) {
  const [width, height] = screen.size
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
  const fileUrl = pathToFileURL(screen.file).href
  const requests = await blockNetwork(context, [fileUrl])
  const page = await context.newPage()
  await page.goto(fileUrl)
  const attributes = await page.evaluate(() => {
    const root = document.documentElement
    return root.localName === 'svg' ? { viewBox: root.getAttribute('viewBox'), width: root.getAttribute('width'), height: root.getAttribute('height') } : null
  })
  // Draw at the viewBox size whatever width and height the file says; verify.mjs reports a mismatch.
  if (attributes) {
    await page.evaluate(([w, h]) => {
      document.documentElement.setAttribute('width', String(w))
      document.documentElement.setAttribute('height', String(h))
    }, screen.size)
  }
  const found = await page.evaluate(inspectSvg, { scene: screen.kind === 'scene' })
  if (png) await page.screenshot({ path: png })
  if (clean) {
    await page.evaluate(() => {
      const hide = document.createElementNS('http://www.w3.org/2000/svg', 'style')
      hide.textContent = 'text, .leader, .band { display: none !important; }'
      document.documentElement.append(hide)
    })
    await page.screenshot({ path: clean })
  }
  await context.close()
  return { ...found, attributes, requests }
}

// Runs inside the SVG document, drawn at 1 unit to 1 pixel. A region is a <g id> with a label: the
// text of its own <text> children. Each region gets a point where a click lands on it and on no
// region drawn after it, the point the studio pins. scene is true for the SVG of a 3D scene.
function inspectSvg({ scene }) {
  const problems = []
  const warnings = []
  const root = document.documentElement
  const parseError = document.getElementsByTagName('parsererror')[0]
  if (parseError || root.localName !== 'svg') {
    const reason = parseError ? `: ${parseError.textContent.trim().replace(/\s+/g, ' ').slice(0, 160)}` : ''
    return { problems: [`not a valid SVG file${reason}`], warnings, regions: [], emptyPoint: null }
  }
  const flat = text => text.trim().replace(/\s+/g, ' ')
  const inRegion = (element) => {
    const region = element.parentElement?.closest('g[id]')
    return region && region.id ? ` in #${region.id}` : ''
  }
  const labelOf = group => [...group.children].filter(child => child.localName === 'text').map(child => flat(child.textContent)).filter(Boolean).join(' ')

  for (const element of root.querySelectorAll('image, foreignObject, linearGradient, radialGradient, pattern, filter, mask, script')) {
    // A 3D scene's SVG is its grey render with the regions over it.
    if (scene && element.localName === 'image' && element.parentElement === root) continue
    problems.push(`<${element.localName}>${inRegion(element)}: a blockout is flat grey boxes and labels, with no images, gradients, filters or scripts`)
  }
  const counts = new Map()
  for (const element of root.querySelectorAll('[id]')) counts.set(element.id, (counts.get(element.id) ?? 0) + 1)
  for (const [id, count] of counts) {
    if (count > 1) problems.push(`id "${id}" is used ${count} times; each region needs its own`)
  }
  for (const group of root.querySelectorAll('g')) {
    if (!group.id.trim()) problems.push(`a <g>${inRegion(group)} has no id; every <g> is a region and needs one`)
  }
  for (const text of root.querySelectorAll('text')) {
    if (!text.closest('g[id]')) problems.push(`the text "${flat(text.textContent).slice(0, 60)}" is outside any region`)
  }
  const colours = new Set()
  for (const element of root.querySelectorAll('*')) {
    const style = getComputedStyle(element)
    for (const property of ['fill', 'stroke']) {
      const value = style.getPropertyValue(property)
      const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(value)
      const region = element.closest('g[id]')?.id
      if (rgb && !(rgb[1] === rgb[2] && rgb[2] === rgb[3])) colours.add(`${region ? `#${region}` : 'the canvas'} has the colour ${value}`)
    }
  }
  for (const line of colours) problems.push(`${line}; keep a blockout grey`)

  // Candidate points over a box, nearest its middle first.
  const grid = (box, steps) => {
    const points = []
    for (let row = 0; row < steps; row++) {
      for (let col = 0; col < steps; col++) points.push([box.left + (box.right - box.left) * (col + 0.5) / steps, box.top + (box.bottom - box.top) * (row + 0.5) / steps])
    }
    const middle = [(box.left + box.right) / 2, (box.top + box.bottom) / 2]
    return points.sort((a, b) => Math.hypot(a[0] - middle[0], a[1] - middle[1]) - Math.hypot(b[0] - middle[0], b[1] - middle[1]))
  }
  const regionAt = ([x, y]) => document.elementFromPoint(x, y)?.closest('g[id]') ?? null
  const regions = []
  for (const group of root.querySelectorAll('g[id]')) {
    if (!group.id.trim()) continue
    const label = labelOf(group)
    if (!label) problems.push(`region #${group.id} has no label; give it a <text> that says what goes there`)
    if (/["“”„«»]/.test(label)) warnings.push(`copy: the label of #${group.id} quotes words (${label.slice(0, 60)}). Describe the text instead, such as "headline, 6 words", and put the words in prompt.md`)
    // The region's box spans its own shapes, without a label that reaches past them or sits away
    // from them at the end of a leader, so the point pinned lands on the region itself.
    const shapes = [...group.children].filter(child => /^(rect|circle|ellipse|path|polygon|polyline)$/.test(child.localName)).map(child => child.getBoundingClientRect())
    const rect = shapes.length ? { left: Math.min(...shapes.map(box => box.left)), top: Math.min(...shapes.map(box => box.top)), right: Math.max(...shapes.map(box => box.right)), bottom: Math.max(...shapes.map(box => box.bottom)) } : group.getBoundingClientRect()
    const seen = { left: Math.max(0, rect.left), top: Math.max(0, rect.top), right: Math.min(innerWidth, rect.right), bottom: Math.min(innerHeight, rect.bottom) }
    const visible = seen.right > seen.left && seen.bottom > seen.top
    const point = visible ? grid(seen, 16).find(spot => regionAt(spot) === group) ?? null : null
    if (!visible) problems.push(`region #${group.id} lies outside the image`)
    else if (!point) problems.push(`region #${group.id} cannot be pinned: the regions drawn after it cover all of it`)
    const shape = [...group.children].find(child => /^(rect|circle|ellipse|path|polygon|polyline)$/.test(child.localName))
    if (shape && !scene) {
      const outer = shape.getBoundingClientRect()
      const spills = [...group.children].filter(child => child.localName === 'text').some((text) => {
        const inner = text.getBoundingClientRect()
        return inner.left < outer.left - 2 || inner.right > outer.right + 2 || inner.top < outer.top - 2 || inner.bottom > outer.bottom + 2
      })
      if (spills) warnings.push(`layout: the label of #${group.id} spills out of its box`)
      // A label a later region draws over cannot be read.
      const own = element => element === group || group.contains(element)
      const cover = [...group.children].filter(child => child.localName === 'text').flatMap((text) => {
        const box = text.getBoundingClientRect()
        return grid({ left: box.left + 2, top: box.top + 2, right: box.right - 2, bottom: box.bottom - 2 }, 4).map(regionAt)
      }).find(region => region && !own(region))
      if (cover) warnings.push(`layout: #${cover.id} covers the label of #${group.id}`)
    }
    const parent = group.parentElement?.closest('g[id]')?.id ?? null
    // Where its label's words are drawn, so marks drawn over the image can keep off them.
    const texts = [...group.children].filter(child => child.localName === 'text').map(text => text.getBoundingClientRect()).map(box => ({ x: box.left, y: box.top, w: box.width, h: box.height }))
    regions.push({ id: group.id, label, parent, point, box: { x: rect.left, y: rect.top, w: rect.right - rect.left, h: rect.bottom - rect.top }, texts })
  }
  const emptyPoint = grid({ left: 0, top: 0, right: innerWidth, bottom: innerHeight }, 24).find(spot => !regionAt(spot)) ?? null
  return { problems, warnings, regions, emptyPoint }
}
