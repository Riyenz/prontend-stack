import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

// The cast: everyone who appears in more than one shot, so they look the same in each. The agent writes
// them in cast.json in the round folder, copied forward with the round:
//
//   { "cast": [ { "id": "mara", "name": "Mara", "look": "a woman in her 30s, round face, ..." } ] }
//
// Each person gets one approved look: a still of their face and their whole outfit on a plain
// background, made in the studio by cast.mjs with the same image models as the shots, 2 to 4 options at
// a time, one approved with Use this look. The looks are the video's, kept by person id, not by round:
//
//   <video folder>/cast/<id>-<n>.png and .json   an option, with how it was made and the look it shows
//   <video folder>/cast/approved.json            { "<id>": "<id>-<n>.png" }, the approved one of each
//
// A shot names who is in it, "cast": ["mara"], and every picture of it is sent with their approved look.

export const CAST_FILE = 'cast.json'
export const CAST_DIR = 'cast'
const APPROVED_FILE = 'approved.json'
// A look's picture is 6 MB or more: the studio's card shows a JPEG this many pixels across at most,
// packed into the round, and the full PNG stays in cast/ for the picture model. PRONTEND_SIPS names
// sips in tests.
const THUMB_PIXELS = 640
const SIPS = process.env.PRONTEND_SIPS || '/usr/bin/sips'
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

// The cast of a round folder: { people, problems }, each person { id, name, look, noun, pronoun }.
export function readCast(roundDir) {
  const file = join(roundDir, CAST_FILE)
  if (!existsSync(file)) return { people: [], problems: [] }
  let data
  try { data = JSON.parse(readFileSync(file, 'utf8')) }
  catch (error) { return { people: [], problems: [`${CAST_FILE}: not valid JSON: ${error.message}`] } }
  const list = Array.isArray(data) ? data : data?.cast
  if (!Array.isArray(list)) return { people: [], problems: [`${CAST_FILE}: write { "cast": [ { "id", "name", "look" } ] }`] }
  const problems = []
  const seen = new Set()
  const people = []
  for (const [index, raw] of list.entries()) {
    const say = line => problems.push(`${CAST_FILE}: person ${index + 1}${raw?.id ? ` (${raw.id})` : ''} ${line}`)
    if (!raw || typeof raw !== 'object') {
      say('is not an object')
      continue
    }
    for (const key of Object.keys(raw)) {
      if (!['id', 'name', 'look'].includes(key)) say(`has the field "${key}", which a person does not have. Fields: id, name, look`)
    }
    if (!ID.test(String(raw.id ?? ''))) say('needs an id in lower case with dashes, such as "mara"')
    else if (seen.has(raw.id)) say(`the id "${raw.id}" is used twice`)
    if (typeof raw.name !== 'string' || !raw.name.trim()) say('needs a name, such as "Mara"')
    if (typeof raw.look !== 'string' || !raw.look.trim()) say('needs a look: age, face, hair and outfit, such as "a woman in her 30s, round face, short black curls, a mustard cardigan over a white tee"')
    if (!ID.test(String(raw.id ?? '')) || seen.has(raw.id)) continue
    seen.add(raw.id)
    const look = String(raw.look ?? '').replace(/\s+/g, ' ').trim()
    people.push({ id: raw.id, name: String(raw.name ?? raw.id).trim(), look, ...personWords(look) })
  }
  return { people, problems }
}

// How a prompt calls a person from their look: "the woman", with her; "the person", with their.
export function personWords(look) {
  const noun = /\b(woman|man|girl|boy|lady|gentleman|grandmother|grandfather|teenager|child|person)\b/i.exec(look)?.[1]?.toLowerCase() ?? 'person'
  const pronoun = ['woman', 'girl', 'lady', 'grandmother'].includes(noun) ? 'her' : ['man', 'boy', 'gentleman', 'grandfather'].includes(noun) ? 'his' : 'their'
  return { noun, pronoun }
}

// Every option made for each person, newest first, and the approved one: { <id>: { options, approved } },
// each option its .json, approved a file name or null.
export function readLooks(videoDir) {
  const dir = join(videoDir, CAST_DIR)
  const looks = {}
  if (!existsSync(dir)) return looks
  for (const file of readdirSync(dir).filter(name => name.endsWith('.json') && name !== APPROVED_FILE)) {
    let record
    try { record = JSON.parse(readFileSync(join(dir, file), 'utf8')) }
    catch { continue }
    if (!record?.person || !record.file?.endsWith('.png') || !existsSync(join(dir, record.file))) continue
    looks[record.person] ??= { options: [], approved: null }
    looks[record.person].options.push(record)
  }
  for (const look of Object.values(looks)) look.options.sort((a, b) => String(b.created).localeCompare(String(a.created)) || b.file.localeCompare(a.file, undefined, { numeric: true }))
  for (const [id, file] of Object.entries(readApproved(videoDir))) {
    if (looks[id]?.options.some(option => option.file === file)) looks[id].approved = file
  }
  return looks
}

function readApproved(videoDir) {
  try { return JSON.parse(readFileSync(join(videoDir, CAST_DIR, APPROVED_FILE), 'utf8')) ?? {} }
  catch { return {} }
}

// Approves one option as the person's look, over any approved before. The others stay on disk.
export function approveLook(videoDir, id, file) {
  const dir = join(videoDir, CAST_DIR)
  if (!existsSync(join(dir, file))) throw new Error(`No look ${file} in ${CAST_DIR}/.`)
  mkdirSync(dir, { recursive: true })
  const approved = { ...readApproved(videoDir), [id]: file }
  const temp = join(dir, `.${APPROVED_FILE}.tmp`)
  writeFileSync(temp, `${JSON.stringify(approved, null, 2)}\n`)
  renameSync(temp, join(dir, APPROVED_FILE))
}

// The approved look of a person as a file in the video folder, cast/<file>, or null.
export function approvedFile(looks, id) {
  return looks[id]?.approved ? `${CAST_DIR}/${looks[id].approved}` : null
}

// The cast as the studio shows it: each person with their look and pronoun, the shots they are in by
// label, the options made, newest first, and the approved one. An option made from an older description of the
// person is stale: it shows, marked, and can still be approved.
export function castShown(people, looks, shotsOf, videoDir) {
  return people.map((person) => {
    const options = (looks[person.id]?.options ?? []).map(option => lookShown(option, person, videoDir))
    return { id: person.id, name: person.name, look: person.look, pronoun: person.pronoun, shots: shotsOf(person.id), options, approved: looks[person.id]?.approved ?? null }
  })
}

// One option as the studio has it; cast.mjs sends the same with its result. thumb is what the card
// shows, the file in src only when no thumb could be made.
export function lookShown(record, person, videoDir) {
  return { file: record.file, src: `${CAST_DIR}/${record.file}`, thumb: castThumb(videoDir, record.file), name: record.name, model: record.model, cost: record.cost ?? record.estimate ?? null, took: record.seconds ?? null, created: record.created, stale: record.look !== person.look }
}

// A small JPEG of a look as a data: URL, kept in the video folder's .build/cast-thumbs and made again
// when its PNG changes; null when sips cannot make one.
export function castThumb(videoDir, file) {
  const png = join(videoDir, CAST_DIR, file)
  const thumb = join(videoDir, '.build', 'cast-thumbs', file.replace(/\.png$/, '.jpg'))
  try {
    if (!existsSync(thumb) || statSync(thumb).mtimeMs < statSync(png).mtimeMs) {
      mkdirSync(dirname(thumb), { recursive: true })
      execFileSync(SIPS, ['-s', 'format', 'jpeg', '-s', 'formatOptions', '70', '-Z', String(THUMB_PIXELS), png, '--out', thumb], { stdio: 'ignore', timeout: 30000 })
    }
    return `data:image/jpeg;base64,${readFileSync(thumb).toString('base64')}`
  }
  catch {
    return null
  }
}

// The layout a look is drawn over: a plain backdrop with a head-and-shoulders shape on the left and a
// whole figure on the right, so every option has the same two views. 3:2, which every image model takes.
export const CAST_SIZE = [1536, 1024]

export function castSheetSvg() {
  const [width, height] = CAST_SIZE
  const shape = '#b9bcc0'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect width="${width}" height="${height}" fill="#e9eaec"/>
<g fill="${shape}">
<circle cx="400" cy="400" r="150"/>
<path d="M150 1024 C150 760 260 640 400 640 C540 640 650 760 650 1024 Z"/>
<circle cx="1120" cy="170" r="72"/>
<path d="M1030 260 H1210 C1250 260 1270 290 1270 330 L1280 600 H1220 L1210 360 H1200 L1200 920 H1130 L1125 600 H1115 L1110 920 H1040 L1040 360 H1030 L1020 600 H960 L970 330 C970 290 990 260 1030 260 Z"/>
</g>
</svg>`
}
