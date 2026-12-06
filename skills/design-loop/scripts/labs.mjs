import { createHash, randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'

// The studio server's files, in ~/.cache/prontend (PRONTEND_CACHE in tests): labs.json, every lab an
// agent has built a round for; token, the secret every served URL starts with; config.json, the
// user's settings; and while serve.mjs runs, its pid, its address and its log.
export const CACHE = process.env.PRONTEND_CACHE || join(homedir(), '.cache/prontend')
export const cacheFile = name => join(CACHE, name)

// Only this user may read the folder: it holds the token.
export function writeCacheFile(name, text) {
  mkdirSync(CACHE, { recursive: true, mode: 0o700 })
  const temp = cacheFile(`.${name}.${process.pid}.tmp`)
  writeFileSync(temp, text, { mode: 0o600 })
  renameSync(temp, cacheFile(name))
  chmodSync(cacheFile(name), 0o600)
}

export function readJson(name, fallback) {
  try { return JSON.parse(readFileSync(cacheFile(name), 'utf8')) }
  catch { return fallback }
}

// A lab's id in URLs: its folder's name, so a link says what it is, and 6 hex of its path, so two
// folders of the same name in two repos never meet.
export function labId(dir) {
  return `${basename(dir).replace(/[^\w-]/g, '-').replace(/^-+/, '') || 'lab'}-${createHash('sha256').update(dir).digest('hex').slice(0, 6)}`
}

// Called by every round build, so the server serves the lab from then on. dir is the lab, as the round
// files sit in it; repo the repo it is in, folder the lab from the repo. A build never fails on it.
export function registerLab({ dir, repo, folder }) {
  try {
    const labs = readJson('labs.json', {}).labs ?? {}
    labs[labId(dir)] = { dir, repo, folder, built: new Date().toISOString() }
    writeCacheFile('labs.json', `${JSON.stringify({ labs }, null, 2)}\n`)
  }
  catch {}
}

// The labs that still have a round, newest build first, each { id, dir, repo, folder, built, latest }.
export function readLabs() {
  return Object.entries(readJson('labs.json', {}).labs ?? {})
    .map(([id, lab]) => ({ id, ...lab, latest: latestRound(lab.dir) }))
    .filter(lab => lab.latest)
    .sort((a, b) => String(b.built).localeCompare(String(a.built)))
}

// The newest round file of a lab, as its rounds.js names it, or null.
export function latestRound(dir) {
  try { return JSON.parse(/^designLabRounds\((.*)\)\s*$/s.exec(readFileSync(join(dir, 'rounds.js'), 'utf8'))[1]).latest }
  catch { return null }
}

// The token: 32 random bytes, made once and kept, so a link on the phone keeps working. Delete the file
// and restart the server for a new one.
export function readToken({ create = false } = {}) {
  const file = cacheFile('token')
  if (existsSync(file)) {
    const token = readFileSync(file, 'utf8').trim()
    if (/^[\w-]{43}$/.test(token)) return token
  }
  if (!create) return null
  const token = randomBytes(32).toString('base64url')
  writeCacheFile('token', `${token}\n`)
  return token
}

// config.json, all optional: { "port": 4807, "orcaTo": "bot:Pxel" }. PRONTEND_PORT and PRONTEND_ORCA_TO
// win over it.
export function readConfig() {
  const config = readJson('config.json', {})
  return {
    port: Number(process.env.PRONTEND_PORT || config.port) || 4807,
    orcaTo: String(process.env.PRONTEND_ORCA_TO || config.orcaTo || 'bot:Pxel'),
  }
}
