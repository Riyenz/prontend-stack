import { randomBytes } from 'node:crypto'
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sniffImage } from './notes-media.mjs'

// A video from the user's phone or Mac into a lab, in pieces: a clip straight from an iPhone is often
// hundreds of MB, and a piece lost when the phone sleeps or changes network is sent again alone. The
// pieces join in <lab>/uploads/<id>.part, and the whole one becomes <id>.mov, .mp4, .webm or .mkv, by its
// first bytes, never by its name. It is on no served path: whoever asked for it moves it where it
// belongs with takeUpload. upload.js is the page's side.
//
//   startUpload(labDir, { name, size, photos })  → { id, have: 0, piece }; photos true takes a photo too,
//                                           a .jpg, .png, .webp or .heic
//   addPiece(labDir, id, at, bytes)         → { have }, and { have, done: true } once it is whole;
//                                             at is where the piece goes, and one that is not next is
//                                             left out: have says which is
//   takeUpload(labDir, id)                  → { path, name } of a whole one, or null
export const UPLOADS_DIR = 'uploads'
export const PIECE_BYTES = 4 * 1024 * 1024
export const MAX_VIDEO_BYTES = 2 * 1024 * 1024 * 1024
const ID = /^[0-9a-f]{24}$/
// A part no one finished, or a whole one no one took, goes after this long.
const KEEP_MS = 24 * 60 * 60 * 1000

// status for the answer, words for the person.
export class UploadRefusal extends Error {
  constructor(status, words) {
    super(words)
    this.status = status
  }
}

// A video's kind from its first bytes: mov, mp4, webm, mkv, or null for anything else, photos included.
export function sniffVideo(bytes) {
  const ascii = (from, to) => bytes.subarray(from, to).toString('latin1')
  if (bytes.length >= 4 && bytes.readUInt32BE(0) === 0x1A45DFA3) return ascii(0, 64).includes('webm') ? 'webm' : 'mkv'
  if (bytes.length < 12) return null
  if (ascii(4, 8) === 'ftyp') return ascii(8, 12) === 'qt  ' ? 'mov' : /^(?:hei|hev|mif|msf|avi[fs]|M4A)/.test(ascii(8, 12)) ? null : 'mp4'
  // A QuickTime file from before file types opens on its first atom.
  return ['moov', 'mdat', 'wide', 'free', 'skip'].includes(ascii(4, 8)) ? 'mov' : null
}

// The kind of file an upload is, among those it takes, or null.
function kindOf(record, bytes) {
  const photo = record.photos ? sniffImage(bytes) : null
  return photo && photo !== 'gif' ? photo : sniffVideo(bytes)
}

const folder = labDir => join(labDir, UPLOADS_DIR)
const partOf = (labDir, id) => join(folder(labDir), `${id}.part`)
const recordOf = (labDir, id) => join(folder(labDir), `${id}.json`)

function readRecord(labDir, id) {
  if (!ID.test(String(id))) return null
  try { return JSON.parse(readFileSync(recordOf(labDir, id), 'utf8')) }
  catch { return null }
}

function clearOld(labDir) {
  for (const name of readdirSync(folder(labDir))) {
    const file = join(folder(labDir), name)
    if (Date.now() - statSync(file).mtimeMs > KEEP_MS) rmSync(file, { force: true })
  }
}

export function startUpload(labDir, { name, size, photos } = {}) {
  if (typeof name !== 'string' || !Number.isInteger(size) || size <= 0) throw new UploadRefusal(400, 'That file is empty.')
  if (size > MAX_VIDEO_BYTES) throw new UploadRefusal(413, 'That video is over 2 GB. Trim it on your phone first.')
  mkdirSync(folder(labDir), { recursive: true })
  clearOld(labDir)
  const id = randomBytes(12).toString('hex')
  writeFileSync(recordOf(labDir, id), JSON.stringify({ name: name.replace(/[\p{Cc}/\\]/gu, ' ').trim().slice(0, 120) || 'video', size, ...(photos === true ? { photos } : {}) }), { mode: 0o600 })
  writeFileSync(partOf(labDir, id), '', { mode: 0o600 })
  return { id, have: 0, piece: PIECE_BYTES }
}

export function addPiece(labDir, id, at, bytes) {
  const record = readRecord(labDir, id)
  if (record?.ext) return { have: record.size, done: true }
  const part = partOf(labDir, id)
  if (!record || !existsSync(part)) throw new UploadRefusal(404, 'That upload is gone. Choose the video again.')
  const have = statSync(part).size
  if (!bytes || bytes.length > PIECE_BYTES || have + bytes.length > record.size) throw new UploadRefusal(413, 'That piece is too big.')
  if (at !== have || !bytes.length) return { have }
  if (have === 0 && !kindOf(record, bytes)) {
    dropUpload(labDir, id)
    throw new UploadRefusal(415, record.photos ? 'That is not a video or a photo this Mac can read.' : 'That is not a video. Choose a .mov, .mp4 or .webm file.')
  }
  try { appendFileSync(part, bytes) }
  catch (error) {
    if (error.code !== 'ENOSPC') throw error
    dropUpload(labDir, id)
    throw new UploadRefusal(507, 'The Mac has no room left for that video.')
  }
  const now = have + bytes.length
  if (now < record.size) return { have: now }
  const ext = kindOf(record, readHead(part))
  renameSync(part, join(folder(labDir), `${id}.${ext}`))
  writeFileSync(recordOf(labDir, id), JSON.stringify({ ...record, ext }), { mode: 0o600 })
  return { have: now, done: true }
}

function readHead(file) {
  const fd = openSync(file, 'r')
  try {
    const head = Buffer.alloc(64)
    return head.subarray(0, readSync(fd, head, 0, 64, 0))
  }
  finally { closeSync(fd) }
}

export function takeUpload(labDir, id) {
  const record = readRecord(labDir, id)
  if (!record?.ext) return null
  const path = join(folder(labDir), `${id}.${record.ext}`)
  return existsSync(path) ? { path, name: record.name } : null
}

export function dropUpload(labDir, id) {
  if (!ID.test(String(id))) return
  for (const name of existsSync(folder(labDir)) ? readdirSync(folder(labDir)) : []) if (name.startsWith(`${id}.`)) rmSync(join(folder(labDir), name), { force: true })
}
