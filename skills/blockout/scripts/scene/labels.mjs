// Where each label of a 3D scene goes. The work runs on the grid of blocks the regions are read
// from, in a fixed order with fixed tie-breaks, so the same scene always gives the same layout.
//
// A label sits on its region where it fits best. A label that would cover another label, the person
// or a small region moves along its region; one that cannot stay on its region moves to the nearest
// free space and gets a leader to a dot on the region. Boxes never overlap and never cross the
// image's edge.
//
// owner: the region number (from 1) of each block, row by row, 0 for none. labels: per region,
// { size: [width, height] in pixels, with room round the text, subject: true for the person }.
// clear: marks over the image the labels keep off, { boxes: [[left, top, right, bottom]], lines:
// [[[x, y], ...]] } in pixels. Returns per region { box: [left, top, right, bottom], dot: [x, y] or
// null }, or null for a region with no blocks.

// What a block holds once labels are placed: part of a label, or of a leader or its dot.
const [LABEL, LEADER] = [1, 2]

export function placeLabels({ columns, rows, block, width, height, owner, labels, clear = null }) {
  const cells = columns * rows
  const masks = labels.map(() => new Uint8Array(cells))
  const area = labels.map(() => 0)
  for (let cell = 0; cell < cells; cell++) {
    const region = owner[cell] - 1
    if (region < 0 || region >= labels.length) continue
    masks[region][cell] = 1
    area[region]++
  }
  const tables = masks.map(mask => summed(mask, columns, rows))
  const spans = labels.map(({ size: [w, h] }) => [Math.ceil(w / block), Math.ceil(h / block)])
  // Other labels keep off the person and off a small region, one that holds less than three of its
  // own label: a bulb or a far figure. The person's own label keeps off it too.
  const shy = labels.map(({ size: [w, h], subject }, region) => area[region] > 0 && (subject || area[region] * block * block < 3 * w * h))
  const keepOff = new Uint8Array(cells)
  for (let cell = 0; cell < cells; cell++) keepOff[cell] = owner[cell] > 0 && shy[owner[cell] - 1] ? 1 : 0
  const keepOffTable = summed(keepOff, columns, rows)
  // What is placed so far, per block: LABEL, LEADER (a leader or its dot) or 0. Marks drawn over the
  // image come first: a box such as a slate counts as a label, a line such as a camera arrow as a
  // leader, with a block of room round it.
  const taken = new Uint8Array(cells)
  const mark = (x, y, kind) => {
    const [col, row] = [Math.floor(x / block), Math.floor(y / block)]
    for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r++) {
      for (let c = Math.max(0, col - 1); c <= Math.min(columns - 1, col + 1); c++) taken[r * columns + c] ||= kind
    }
  }
  for (const [left, top, right, bottom] of clear?.boxes ?? []) {
    for (let y = Math.max(0, top); y <= Math.min(height - 1, bottom); y += block / 2) {
      for (let x = Math.max(0, left); x <= Math.min(width - 1, right); x += block / 2) mark(x, y, LABEL)
    }
  }
  for (const line of clear?.lines ?? []) {
    for (let at = 1; at < line.length; at++) {
      for (const [x, y] of segment(line[at - 1], line[at], block)) {
        if (x >= 0 && y >= 0 && x < width && y < height) mark(x, y, LEADER)
      }
    }
  }
  let takenTable = summed(taken.map(kind => kind ? 1 : 0), columns, rows)

  // The positions of a region's box: its top-left block, keeping the box inside the image.
  const positionsOf = (region) => {
    const [w, h] = spans[region]
    return { w, h, across: Math.max(0, Math.floor(width / block) - w) + 1, down: Math.max(0, Math.floor(height / block) - h) + 1 }
  }
  const boxAt = (region, x, y) => [x * block, y * block, (x + spans[region][0]) * block, (y + spans[region][1]) * block]
  const middleOf = box => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]
  const cellAt = ([x, y]) => Math.min(rows - 1, Math.floor(y / block)) * columns + Math.min(columns - 1, Math.floor(x / block))
  const centreCell = (region, x, y) => (y + (spans[region][1] >> 1)) * columns + x + (spans[region][0] >> 1)
  const coverOf = (region, x, y) => sum(tables[region], columns, x, y, ...spans[region]) / (spans[region][0] * spans[region][1])
  const coversShy = (region, x, y) => sum(keepOffTable, columns, x, y, ...spans[region]) - (shy[region] && !labels[region].subject ? sum(tables[region], columns, x, y, ...spans[region]) : 0) > 0
  const isFree = (region, x, y) => sum(takenTable, columns, x, y, ...spans[region]) === 0
  // On its region: the box's middle is on it and at least half the box covers it.
  const onRegion = (region, x, y) => masks[region][centreCell(region, x, y)] === 1 && coverOf(region, x, y) >= 0.5

  // Where a region's label would sit with nothing else in the way: the middle of the stretch where
  // the whole box fits on the region, else the deepest point of the region.
  const ideals = labels.map((label, region) => {
    if (!area[region]) return null
    const { across, down } = positionsOf(region)
    const fits = new Uint8Array(across * down)
    let options = 0
    for (let y = 0; y < down; y++) {
      for (let x = 0; x < across; x++) {
        if (!onRegion(region, x, y) || coversShy(region, x, y)) continue
        options++
        if (coverOf(region, x, y) === 1) fits[y * across + x] = 1
      }
    }
    const fit = deepest(fits, across, down)
    const point = fit >= 0 ? middleOf(boxAt(region, fit % across, Math.floor(fit / across))) : cellMiddle(deepest(masks[region], columns, rows), columns, block)
    return { point, options }
  })

  const place = (region, x, y, dot) => {
    const box = boxAt(region, x, y)
    for (let row = y; row < y + spans[region][1]; row++) taken.fill(LABEL, row * columns + x, row * columns + x + spans[region][0])
    if (dot) {
      for (const point of segment(nearestOnBox(box, dot), dot, block)) taken[cellAt(point)] ||= LEADER
      const [col, row] = [Math.floor(dot[0] / block), Math.floor(dot[1] / block)]
      for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r++) {
        for (let cell = r * columns + Math.max(0, col - 1); cell < r * columns + Math.min(columns, col + 2); cell++) taken[cell] ||= LEADER
      }
    }
    takenTable = summed(taken.map(kind => kind ? 1 : 0), columns, rows)
    return { box, dot }
  }

  // On its region, nearest the ideal point, and fully on it rather than half off it. shy: keep off
  // the person and small regions.
  const onOwn = (region, { shy }) => {
    const { across, down } = positionsOf(region)
    const [ix, iy] = ideals[region].point
    let best = null
    for (let y = 0; y < down; y++) {
      for (let x = 0; x < across; x++) {
        if (!onRegion(region, x, y) || !isFree(region, x, y) || (shy && coversShy(region, x, y))) continue
        const [mx, my] = middleOf(boxAt(region, x, y))
        const score = Math.hypot(mx - ix, my - iy) + (1 - coverOf(region, x, y)) * 2 * spans[region][0] * block
        if (!best || score < best.score) best = { x, y, score }
      }
    }
    return best && place(region, best.x, best.y, null)
  }

  // Off its region, in the free space nearest its region, with a leader from the box to a dot on
  // the nearest part of the region that no label covers, kept a little in from the region's edge.
  // shy: keep off the person and small regions. own: cover none of its own region. cross: what the
  // leader may not cross: LABEL, LEADER, both, or 0 for neither.
  const offOwn = (region, { shy, own, cross }) => {
    const { w, h, across, down } = positionsOf(region)
    const { far, from } = nearestOf(coreOf(region), columns, rows)
    const reaches = windowMin(far, columns, rows, w, h)
    const candidates = []
    for (let y = 0; y < down; y++) {
      for (let x = 0; x < across; x++) {
        const reach = reaches[y * columns + x]
        if (reach < 2 || masks[region][centreCell(region, x, y)] || !isFree(region, x, y)) continue
        if ((shy && coversShy(region, x, y)) || (own && coverOf(region, x, y) > 0)) continue
        candidates.push({ x, y, reach })
      }
    }
    candidates.sort((a, b) => a.reach - b.reach || a.y - b.y || a.x - b.x)
    // The nearest places only: past them the leader grows long, and the next way does better.
    for (const { x, y } of candidates.slice(0, 1000)) {
      const box = boxAt(region, x, y)
      const dot = dotFor(box, far, from)
      if (segment(nearestOnBox(box, dot), dot, block).every(point => !(taken[cellAt(point)] & cross))) return place(region, x, y, dot)
    }
    return null
  }
  // The cells a dot may sit on: those at least 3 blocks in from the region's edge, or its deepest
  // when it is thinner, that no label or leader covers yet.
  const coreOf = (region) => {
    const depth = depthOf(masks[region], columns, rows)
    const deepestDepth = depth.reduce((most, value) => Math.max(most, value), 0)
    const core = masks[region].map((on, cell) => on && depth[cell] >= Math.min(3, deepestDepth) ? 1 : 0)
    const open = core.map((on, cell) => on && !taken[cell] ? 1 : 0)
    return open.includes(1) ? open : core
  }
  // The core cell nearest a box, through the box's own cell nearest the core.
  const dotFor = ([left, top, right, bottom], far, from) => {
    let best = -1
    for (let row = top / block; row < bottom / block; row++) {
      for (let cell = row * columns + left / block; cell < row * columns + right / block; cell++) {
        if (best < 0 || far[cell] < far[best]) best = cell
      }
    }
    return cellMiddle(from[best], columns, block)
  }

  // Nowhere free: the position that covers least of the labels and leaders placed so far.
  const leastCovered = (region) => {
    const { across, down } = positionsOf(region)
    const [ix, iy] = ideals[region].point
    let best = null
    for (let y = 0; y < down; y++) {
      for (let x = 0; x < across; x++) {
        const [mx, my] = middleOf(boxAt(region, x, y))
        const score = sum(takenTable, columns, x, y, ...spans[region]) * 1e6 + Math.hypot(mx - ix, my - iy)
        if (!best || score < best.score) best = { x, y, score }
      }
    }
    if (masks[region][centreCell(region, best.x, best.y)]) return place(region, best.x, best.y, null)
    const { far, from } = nearestOf(coreOf(region), columns, rows)
    return place(region, best.x, best.y, dotFor(boxAt(region, best.x, best.y), far, from))
  }

  // Labels that can stay on their regions go first, those with the fewest places first; the rest
  // then take the free space left, the smallest region first, each by the first of these that finds
  // a place.
  const seen = labels.map((label, region) => region).filter(region => area[region])
  const placed = labels.map(() => null)
  const moved = []
  for (const region of [...seen].sort((a, b) => ideals[a].options - ideals[b].options || area[a] - area[b] || a - b)) {
    placed[region] = ideals[region].options ? onOwn(region, { shy: true }) : null
    if (!placed[region]) moved.push(region)
  }
  // Each way gives up one more thing than the one before it. A leader passes under labels, so one
  // that crosses them costs less than a label on the person.
  const ways = [
    region => offOwn(region, { shy: true, own: true, cross: LABEL | LEADER }),
    region => offOwn(region, { shy: true, own: true, cross: LABEL }),
    region => offOwn(region, { shy: true, own: false, cross: LABEL }),
    region => offOwn(region, { shy: true, own: false, cross: 0 }),
    region => onOwn(region, { shy: false }),
    region => offOwn(region, { shy: false, own: false, cross: LABEL }),
    region => offOwn(region, { shy: false, own: false, cross: 0 }),
    leastCovered,
  ]
  for (const region of moved.sort((a, b) => area[a] - area[b] || a - b)) {
    for (const way of ways) {
      placed[region] = way(region)
      if (placed[region]) break
    }
  }
  return placed
}

// The point of a box nearest a point outside it.
export function nearestOnBox([left, top, right, bottom], [x, y]) {
  return [Math.min(right, Math.max(left, x)), Math.min(bottom, Math.max(top, y))]
}

// Points along a line, half a block apart.
function segment(from, to, block) {
  const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (block / 2)))
  return Array.from({ length: steps + 1 }, (_, step) => [from[0] + (to[0] - from[0]) * step / steps, from[1] + (to[1] - from[1]) * step / steps])
}

const cellMiddle = (cell, columns, block) => [(cell % columns + 0.5) * block, (Math.floor(cell / columns) + 0.5) * block]

// A summed-area table of a grid of 0 and 1, so the count in any box takes four reads.
function summed(mask, columns, rows) {
  const table = new Int32Array((columns + 1) * (rows + 1))
  for (let y = 0; y < rows; y++) {
    let line = 0
    for (let x = 0; x < columns; x++) {
      line += mask[y * columns + x]
      table[(y + 1) * (columns + 1) + x + 1] = table[y * (columns + 1) + x + 1] + line
    }
  }
  return table
}

function sum(table, columns, x, y, w, h) {
  const stride = columns + 1
  return table[(y + h) * stride + x + w] - table[y * stride + x + w] - table[(y + h) * stride + x] + table[y * stride + x]
}

// The least value in each w by h box of a grid, by the box's top-left cell, in one sweep along the
// rows and one down the columns, each keeping a queue of the values that can still be least.
function windowMin(values, columns, rows, w, h) {
  const queue = new Int32Array(Math.max(columns, rows))
  const sweep = (read, write, lines, length, span) => {
    for (let line = 0; line < lines; line++) {
      let [head, tail] = [0, 0]
      for (let at = 0; at < length; at++) {
        while (tail > head && read(line, queue[tail - 1]) >= read(line, at)) tail--
        queue[tail++] = at
        if (queue[head] <= at - span) head++
        if (at >= span - 1) write(line, at - span + 1, read(line, queue[head]))
      }
    }
  }
  const across = new Float64Array(values.length).fill(Infinity)
  sweep((y, x) => values[y * columns + x], (y, x, value) => { across[y * columns + x] = value }, rows, columns, w)
  const least = new Float64Array(values.length).fill(Infinity)
  sweep((x, y) => across[y * columns + x], (x, y, value) => { least[y * columns + x] = value }, columns, rows, h)
  return least
}

// How far each cell of a mask is from the nearest cell outside it or the grid's edge, in cells: 1
// on its edge, 0 outside it.
function depthOf(mask, columns, rows) {
  const depth = Float64Array.from(mask, on => on ? Infinity : 0)
  const read = (x, y) => x < 0 || y < 0 || x >= columns || y >= rows ? 0 : depth[y * columns + x]
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const cell = y * columns + x
      if (mask[cell]) depth[cell] = Math.min(depth[cell], read(x - 1, y) + 1, read(x, y - 1) + 1, read(x - 1, y - 1) + Math.SQRT2, read(x + 1, y - 1) + Math.SQRT2)
    }
  }
  for (let y = rows - 1; y >= 0; y--) {
    for (let x = columns - 1; x >= 0; x--) {
      const cell = y * columns + x
      if (mask[cell]) depth[cell] = Math.min(depth[cell], read(x + 1, y) + 1, read(x, y + 1) + 1, read(x + 1, y + 1) + Math.SQRT2, read(x - 1, y + 1) + Math.SQRT2)
    }
  }
  return depth
}

// For each cell, the nearest cell of a mask (from) and how far it is in cells (far), passed on
// from neighbour to neighbour in two sweeps.
function nearestOf(mask, columns, rows) {
  const far = new Float64Array(mask.length).fill(Infinity)
  const from = new Int32Array(mask.length).fill(-1)
  for (let cell = 0; cell < mask.length; cell++) {
    if (!mask[cell]) continue
    far[cell] = 0
    from[cell] = cell
  }
  const offer = (cell, x, y, nx, ny) => {
    if (nx < 0 || ny < 0 || nx >= columns || ny >= rows) return
    const source = from[ny * columns + nx]
    if (source < 0) return
    const distance = Math.hypot(source % columns - x, Math.floor(source / columns) - y)
    if (distance < far[cell]) {
      far[cell] = distance
      from[cell] = source
    }
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const cell = y * columns + x
      for (const [dx, dy] of [[-1, 0], [-1, -1], [0, -1], [1, -1]]) offer(cell, x, y, x + dx, y + dy)
    }
    for (let x = columns - 1; x >= 0; x--) offer(y * columns + x, x, y, x + 1, y)
  }
  for (let y = rows - 1; y >= 0; y--) {
    for (let x = columns - 1; x >= 0; x--) {
      const cell = y * columns + x
      for (const [dx, dy] of [[1, 0], [1, 1], [0, 1], [-1, 1]]) offer(cell, x, y, x + dx, y + dy)
    }
    for (let x = 0; x < columns; x++) offer(y * columns + x, x, y, x - 1, y)
  }
  return { far, from }
}

// The cell of a mask farthest from its edge and from the grid's edge, nearest the mask's middle on a
// tie, then the first in reading order; -1 for an empty mask.
function deepest(mask, columns, rows) {
  const depth = depthOf(mask, columns, rows)
  let [sx, sy, count] = [0, 0, 0]
  for (let cell = 0; cell < mask.length; cell++) {
    if (!mask[cell]) continue
    sx += cell % columns
    sy += Math.floor(cell / columns)
    count++
  }
  if (!count) return -1
  const [mx, my] = [sx / count, sy / count]
  let best = -1
  let bestFar = Infinity
  for (let cell = 0; cell < mask.length; cell++) {
    if (!mask[cell] || (best >= 0 && depth[cell] < depth[best])) continue
    const far = (cell % columns - mx) ** 2 + (Math.floor(cell / columns) - my) ** 2
    if (best < 0 || depth[cell] > depth[best] || far < bestFar) {
      best = cell
      bestFar = far
    }
  }
  return best
}
