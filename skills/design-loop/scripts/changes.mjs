import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { FIELDS, pointsAway } from './brand-file.mjs'

// What changed in a round since the round it came from, kept in <round>/changes.json:
//
// {
//   "round": "round-3",     the round it is for; a copy that came along from another round is ignored
//   "from": "round-2",      the round it was built from
//   "notes": [...],         the agent's word on each note, written with the brief line
//   "areas": {...}          the changed boxes verify.mjs finds, by label, then device
//   "fixes": {...}          in Improve mode, the review pins each variant fixes, by variant: { "A-tidy": [1, 2, 4] }
//   "nowAreas": {...}       in Improve mode, the boxes changed from Now, as areas, found by verify.mjs
// }
//
// A note is { pin, variant, screen, device, note, status, change, reason, box }: pin is the pin's
// number, from 1, "pick" for the pick, "general" for the general note, "go back" for a Go back, "edit"
// for an edit made in a Design's studio, or null for a note from chat.
// variant is null for a note on every variant. status is one of STATUSES. box is the pin's Box line
// as [across, down, wide, high] in percent, or null. propose is what the studio asks the user to keep for
// every piece, { rule } or { values: { "Voice name": "Kore" } }. An area is { x, y, w, h } in percent of the
// frame, with why "new" or "size" when the whole screen is new or changed size.
export const STATUSES = ['applied', 'partly', 'not applied']
const FILE = 'changes.json'

// This round's changes.json as written, or null when there is none or it belongs to another round.
export function readOwn(roundDir) {
  const file = join(roundDir, FILE)
  if (!existsSync(file)) return { data: null, problems: [] }
  let data
  try {
    data = JSON.parse(readFileSync(file, 'utf8'))
  }
  catch (error) {
    return { data: null, problems: [`${FILE} is not valid JSON: ${error.message}`] }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { data: null, problems: [`${FILE} holds no object`] }
  const round = basename(roundDir)
  if (data.round && data.round !== round) return { data: null, problems: [`${FILE} is for ${data.round}, not ${round}: it came with the copy. Write this round's`] }
  return { data, problems: [] }
}

const text = value => typeof value === 'string' ? value.trim() : ''
const isBox = box => box && ['x', 'y', 'w', 'h'].every(side => Number.isFinite(box[side]))

// The studio numbers pins from 1, so 0 is no pin: an agent writes it for a line of the message that
// has none, the Pick line, or the Approve script, Approve sound or Approve frames line that takes its place in a
// storyboard, or else the general note.
const NAMED_PINS = ['pick', 'general', 'go back', 'edit']
function pinOf(entry, say) {
  const pin = entry?.pin
  if ((Number.isInteger(pin) && pin > 0) || NAMED_PINS.includes(pin)) return pin
  if (!Number.isInteger(pin)) return null
  const named = /^(pick|approve script|approve sound|approve frames):/i.test(text(entry?.note)) ? 'pick' : 'general'
  say(`pin is ${JSON.stringify(pin)}, read as "${named}"; pins start at 1. Write "pick" for the pick or an approval of the script, the sound or the frames, "general" for the general note, or null for a note from chat`)
  return named
}

// How many questions a round asks at most, so the panel stays calm.
const MAX_ASKS = 3
const RULE_WORDS = 20

// What an entry proposes for the brand file, { rule } or { values }, or null for none that can be asked.
function proposalOf(entry, status, say) {
  const propose = entry?.propose
  if (propose === undefined || propose === null) return null
  if (status !== 'applied') return void say('propose goes on a note applied in full, so it is not asked')
  const rule = text(propose.rule).replace(/\s+/g, ' ')
  if (rule) {
    if (rule.split(' ').length > RULE_WORDS) say(`the proposed rule has over ${RULE_WORDS} words; write it short: ${rule}`)
    if (pointsAway(rule)) say(`the proposed rule seems to point at one spot, so it may say nothing alone; write it plainer or take it out: ${rule}`)
    return { rule }
  }
  const values = {}
  for (const [name, value] of Object.entries(Object(propose.values))) {
    const field = FIELDS.find(item => item.name.toLowerCase() === name.toLowerCase())
    if (field && text(value)) values[field.name] = text(value).replace(/\s+/g, ' ')
    else say(`propose has no value the brand file keeps as "${name}"; write ${FIELDS.map(item => item.name).join(', ')}`)
  }
  if (Object.keys(values).length) return { values }
  return void say('propose holds nothing to ask: write { "rule": "..." } or { "values": { "Voice name": "..." } }')
}

function readNote(entry, index, problems) {
  const say = line => problems.push(`${FILE}: note ${index + 1}: ${line}`)
  const pin = pinOf(entry, say)
  const status = text(entry?.status).toLowerCase()
  if (!STATUSES.includes(status)) say(`status is "${entry?.status ?? ''}"; write ${STATUSES.map(name => `"${name}"`).join(', ')}`)
  if (!text(entry?.note)) say('no note text')
  const propose = proposalOf(entry, STATUSES.includes(status) ? status : 'applied', say)
  const box = Array.isArray(entry?.box) && entry.box.length === 4 && entry.box.every(Number.isFinite) ? entry.box : null
  return {
    pin,
    variant: text(entry?.variant) || null,
    screen: /^(default)?$/i.test(text(entry?.screen)) ? 'Default' : text(entry?.screen),
    device: text(entry?.device).toLowerCase() || null,
    note: text(entry?.note),
    status: STATUSES.includes(status) ? status : 'applied',
    change: text(entry?.change),
    reason: text(entry?.reason),
    box,
    // What « Always do this » saves with the note: how the voice says a word, { word, spoken }, or the
    // check that tests it.
    ...(text(entry?.say?.word) && text(entry.say.spoken) ? { say: { word: text(entry.say.word), spoken: text(entry.say.spoken) } } : {}),
    ...(text(entry?.check) ? { check: text(entry.check) } : {}),
    ...(propose ? { propose } : {}),
  }
}

// The round's changes as the studio takes them, { from, notes, areas }, or null when the round has
// no changes.json of its own. problems are lines for round.mjs to print.
export function readChanges(roundDir) {
  const { data, problems } = readOwn(roundDir)
  if (!data) return { changes: null, problems }
  // A file with only Improve mode's fixes and areas changed from Now, such as round 1's, has no changes
  // from a round before: improve.mjs reads those.
  if (!text(data.from) && data.notes === undefined && data.areas === undefined) return { changes: null, problems }
  const notes = Array.isArray(data.notes) ? data.notes.map((entry, index) => readNote(entry, index, problems)) : []
  if (data.notes !== undefined && !Array.isArray(data.notes)) problems.push(`${FILE}: notes is not a list`)
  const asked = notes.filter(note => note.propose)
  if (asked.length > MAX_ASKS) problems.push(`${FILE} proposes ${asked.length} things for the brand file; the studio asks about the first ${MAX_ASKS}. Keep the most useful`)
  for (const note of asked.slice(MAX_ASKS)) delete note.propose
  const areas = readAreas(data.areas)
  // A round edited in the studio before any notes, such as round 1, comes from none.
  if (!text(data.from) && parentRound(roundDir)) problems.push(`${FILE} names no "from" round`)
  return { changes: { from: text(data.from) || null, notes, areas }, problems }
}

// The round this one was built from: the one changes.json names, else the round before it by number.
// Round 1 and the concepts come from none.
export function parentRound(roundDir) {
  const named = text(readOwn(roundDir).data?.from)
  if (named) return named
  const number = Number(/^round-(\d+)$/.exec(basename(roundDir))?.[1])
  const before = number > 1 ? `round-${number - 1}` : null
  return before && existsSync(join(dirname(roundDir), before)) ? before : null
}

// Keeps what the agent wrote and puts verify.mjs's areas beside it.
export function saveAreas(roundDir, from, areas) {
  const data = readOwn(roundDir).data ?? {}
  const saved = { ...data, round: basename(roundDir), from: text(data.from) || from, areas }
  writeFileSync(join(roundDir, FILE), `${JSON.stringify(saved, null, 2)}\n`)
}

// Keeps what the agent wrote and puts the areas changed from Now beside it, in Improve mode.
export function saveNowAreas(roundDir, nowAreas) {
  const data = readOwn(roundDir).data ?? {}
  writeFileSync(join(roundDir, FILE), `${JSON.stringify({ ...data, round: basename(roundDir), nowAreas }, null, 2)}\n`)
}

// Reads areas by label, then device, keeping the boxes that are boxes.
export function readAreas(value) {
  const areas = {}
  for (const [label, devices] of Object.entries(Object(value))) {
    for (const [device, boxes] of Object.entries(Object(devices))) {
      if (Array.isArray(boxes)) (areas[label] ??= {})[device] = boxes.filter(isBox)
    }
  }
  return areas
}

const WHOLE = { x: 0, y: 0, w: 100, h: 100 }

// Each screen's changed areas against the same label and device in the parent round's shots.
// shots is [{ label, device, file }] for this round; shotName({ label, device }) names a shot file.
// A label with no shot in the parent at any device is new, so all of it is changed; a label the
// parent has but not at this device is left out, as there is nothing to compare it with. With moves,
// a band of the screen pushed up or down whole, such as a list under a new line, is not a change.
export async function findChangedAreas(browser, { shots, parentShotsDir, shotName, moves = false }) {
  const areas = {}
  if (!existsSync(parentShotsDir)) return areas
  const devices = [...new Set(shots.map(shot => shot.device))]
  const parentFiles = new Set(readdirSync(parentShotsDir))
  const inParent = label => devices.some(device => parentFiles.has(shotName({ label, device })))
  const page = await browser.newPage()
  try {
    for (const { label, device, file } of shots) {
      const before = join(parentShotsDir, shotName({ label, device }))
      let boxes = null
      if (!inParent(label)) boxes = [{ ...WHOLE, why: 'new' }]
      else if (parentFiles.has(basename(before))) {
        const found = await page.evaluate(diffImages, [dataUrl(before), dataUrl(file), moves])
        boxes = found.size ? [{ ...WHOLE, why: 'size' }] : found.boxes
      }
      if (boxes) (areas[label] ??= {})[device] = boxes
    }
  }
  finally {
    await page.close()
  }
  return areas
}

const dataUrl = file => `data:image/png;base64,${readFileSync(file).toString('base64')}`

// Runs in the browser. Marks each cell of a grid where pixels differ, joins marked cells less than
// two cells apart into one area, drops an area with fewer changed pixels than a quarter of a cell,
// and returns each area's box in percent of the image. A different size returns { size: true }.
// With moves, a cell is not marked when it is the same as before, only higher or lower by a shift that
// a large band of the screen shares: what a new line pushed down. A lone element that moved stays
// marked, and so does a spot left empty by something taken away.
async function diffImages([beforeUrl, afterUrl, moves]) {
  const load = async (url) => {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  }
  const [before, after] = await Promise.all([load(beforeUrl), load(afterUrl)])
  const [width, height] = [after.naturalWidth, after.naturalHeight]
  if (before.naturalWidth !== width || before.naturalHeight !== height) return { size: true }
  const pixels = (image) => {
    const canvas = new OffscreenCanvas(width, height)
    const draw = canvas.getContext('2d', { willReadFrequently: true })
    draw.drawImage(image, 0, 0)
    return draw.getImageData(0, 0, width, height).data
  }
  const [a, b] = [pixels(before), pixels(after)]
  const cell = Math.max(4, Math.round(Math.max(width, height) / 160))
  const [columns, rows] = [Math.ceil(width / cell), Math.ceil(height / cell)]
  const counts = new Uint32Array(columns * rows)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4
      if (Math.abs(a[at] - b[at]) + Math.abs(a[at + 1] - b[at + 1]) + Math.abs(a[at + 2] - b[at + 2]) > 24) counts[Math.floor(y / cell) * columns + Math.floor(x / cell)]++
    }
  }
  // Two changed pixels make a changed cell, so a stray anti-aliased pixel does not.
  const marked = cellIndex => counts[cellIndex] >= 2
  if (moves) forgiveMoves()
  const seen = new Uint8Array(columns * rows)
  let boxes = []
  for (let first = 0; first < counts.length; first++) {
    if (!marked(first) || seen[first]) continue
    seen[first] = 1
    const queue = [first]
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
    let changed = 0
    while (queue.length) {
      const current = queue.pop()
      changed += counts[current]
      const [column, row] = [current % columns, Math.floor(current / columns)]
      Object.assign(box, { left: Math.min(box.left, column), top: Math.min(box.top, row), right: Math.max(box.right, column), bottom: Math.max(box.bottom, row) })
      for (let down = -2; down <= 2; down++) {
        for (let across = -2; across <= 2; across++) {
          const [nextColumn, nextRow] = [column + across, row + down]
          if (nextColumn < 0 || nextRow < 0 || nextColumn >= columns || nextRow >= rows) continue
          const next = nextRow * columns + nextColumn
          if (marked(next) && !seen[next]) {
            seen[next] = 1
            queue.push(next)
          }
        }
      }
    }
    if (changed >= cell * cell / 4) boxes.push(box)
  }
  // Boxes that overlap become one.
  const overlap = (one, two) => one.left <= two.right && two.left <= one.right && one.top <= two.bottom && two.top <= one.bottom
  for (let merged = true; merged;) {
    merged = false
    for (let i = 0; i < boxes.length && !merged; i++) {
      for (let j = i + 1; j < boxes.length && !merged; j++) {
        if (!overlap(boxes[i], boxes[j])) continue
        const [one, two] = [boxes[i], boxes[j]]
        boxes[i] = { left: Math.min(one.left, two.left), top: Math.min(one.top, two.top), right: Math.max(one.right, two.right), bottom: Math.max(one.bottom, two.bottom) }
        boxes.splice(j, 1)
        merged = true
      }
    }
  }
  // The shifts a large band of the screen shares, from rows of the after image that match rows of the
  // before image that much higher or lower. A row is 16 means of its parts, so a shift of part of a
  // pixel, from the fit's scale, still matches the rows either side.
  function bandShifts() {
    const parts = 16
    const means = (data) => {
      const rowMeans = new Float32Array(height * parts)
      const ink = new Uint8Array(height)
      for (let y = 0; y < height; y++) {
        const first = y * width * 4
        for (let x = 0; x < width; x++) {
          const at = first + x * 4
          rowMeans[y * parts + Math.floor(x * parts / width)] += (data[at] + data[at + 1] + data[at + 2]) / 3
          if (!ink[y] && Math.abs(data[at] - data[first]) + Math.abs(data[at + 1] - data[first + 1]) + Math.abs(data[at + 2] - data[first + 2]) > 24) ink[y] = 1
        }
        for (let part = 0; part < parts; part++) rowMeans[y * parts + part] /= Math.ceil(width / parts)
      }
      return { rowMeans, ink }
    }
    const [was, now] = [means(a), means(b)]
    const low = new Float32Array(height * parts)
    const high = new Float32Array(height * parts)
    for (let y = 1; y < height - 1; y++) {
      for (let part = 0; part < parts; part++) {
        const [one, two, three] = [-1, 0, 1].map(step => was.rowMeans[(y + step) * parts + part])
        low[y * parts + part] = Math.min(one, two, three) - 2
        high[y * parts + part] = Math.max(one, two, three) + 2
      }
    }
    const inkRows = now.ink.reduce((sum, row) => sum + row, 0)
    const scores = []
    for (let shift = -Math.floor(height * 0.75); shift <= Math.floor(height * 0.75); shift++) {
      if (Math.abs(shift) < 2) continue
      let score = 0
      for (let y = Math.max(0, shift + 1); y < Math.min(height, height - 1 + shift); y++) {
        if (!now.ink[y]) continue
        const from = y - shift
        let same = true
        for (let part = 0; part < parts && same; part++) {
          const value = now.rowMeans[y * parts + part]
          same = value >= low[from * parts + part] && value <= high[from * parts + part]
        }
        if (same) score++
      }
      scores.push({ shift, score })
    }
    // A band is a fifth of the rows with something on them, so a lone button that moved is not one.
    const least = Math.max(24, inkRows / 5)
    const chosen = []
    for (const { shift, score } of scores.sort((one, two) => two.score - one.score)) {
      if (score < least || chosen.length === 3) break
      if (chosen.every(other => Math.abs(other - shift) > 3)) chosen.push(shift)
    }
    // The rows of a band score a little either side of its shift, so those go too.
    return chosen.flatMap(shift => [shift - 2, shift - 1, shift, shift + 1, shift + 2])
  }
  // The pixels of a cell of one image that are not in the other image shift rows lower, within the
  // values of the rows either side: none, or 2 and more.
  function misses(target, source, cellIndex, shift) {
    const [column, row] = [cellIndex % columns, Math.floor(cellIndex / columns)]
    let missed = 0
    for (let y = row * cell; y < Math.min(height, (row + 1) * cell); y++) {
      const from = y - shift
      if (from < 1 || from > height - 2) return 2
      for (let x = column * cell; x < Math.min(width, (column + 1) * cell); x++) {
        const at = (y * width + x) * 4
        const above = ((from - 1) * width + x) * 4
        for (let channel = 0; channel < 3; channel++) {
          const [one, two, three] = [source[above + channel], source[above + width * 4 + channel], source[above + width * 8 + channel]]
          if (target[at + channel] < Math.min(one, two, three) - 12 || target[at + channel] > Math.max(one, two, three) + 12) {
            if (++missed >= 2) return missed
            break
          }
        }
      }
    }
    return missed
  }
  function plain(data, cellIndex) {
    const [column, row] = [cellIndex % columns, Math.floor(cellIndex / columns)]
    const first = (row * cell * width + column * cell) * 4
    for (let y = row * cell; y < Math.min(height, (row + 1) * cell); y++) {
      for (let x = column * cell; x < Math.min(width, (column + 1) * cell); x++) {
        const at = (y * width + x) * 4
        if (Math.abs(data[at] - data[first]) + Math.abs(data[at + 1] - data[first + 1]) + Math.abs(data[at + 2] - data[first + 2]) > 24) return false
      }
    }
    return true
  }
  // A cell left plain where it held something is a thing taken away. Not when that something is in the
  // after image a band's shift lower or higher, or went where the screen changed, which is outlined
  // there, or off the screen.
  function takenAway(cellIndex, shifts) {
    if (!plain(b, cellIndex) || plain(a, cellIndex)) return false
    const [column, row] = [cellIndex % columns, Math.floor(cellIndex / columns)]
    return shifts.every((shift) => {
      const [top, bottom] = [row * cell + shift, (row + 1) * cell - 1 + shift]
      if (top < 0 || bottom >= height || misses(a, b, cellIndex, -shift) < 2) return false
      for (let at = Math.floor(top / cell); at <= Math.floor(bottom / cell); at++) {
        if (marked(at * columns + column)) return false
      }
      return true
    })
  }
  function forgiveMoves() {
    if (!counts.some(count => count >= 2)) return
    const shifts = bandShifts()
    if (!shifts.length) return
    const moved = []
    for (let cellIndex = 0; cellIndex < counts.length; cellIndex++) {
      if (marked(cellIndex) && shifts.some(shift => misses(b, a, cellIndex, shift) < 2)) moved.push(cellIndex)
    }
    const was = counts.slice()
    for (const cellIndex of moved) counts[cellIndex] = 0
    for (const cellIndex of moved.filter(one => takenAway(one, shifts))) counts[cellIndex] = was[cellIndex]
  }
  // Changes all over, such as new light in a 3D scene, read better as one area than as dozens.
  if (boxes.length > 24) boxes = [boxes.reduce((all, box) => ({ left: Math.min(all.left, box.left), top: Math.min(all.top, box.top), right: Math.max(all.right, box.right), bottom: Math.max(all.bottom, box.bottom) }))]
  const percent = (cells, total) => Math.round(Math.min(cells * cell, total) / total * 1000) / 10
  const tenths = value => Math.round(value * 10) / 10
  return {
    boxes: boxes.sort((one, two) => one.top - two.top || one.left - two.left).map(({ left, top, right, bottom }) => {
      const [x, y] = [percent(left, width), percent(top, height)]
      return { x, y, w: tenths(percent(right + 1, width) - x), h: tenths(percent(bottom + 1, height) - y) }
    }),
  }
}
