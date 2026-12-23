import { execFileSync } from 'node:child_process'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, sep } from 'node:path'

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

// Changes labs.json: change gets its labs by id, edits them, and returns false to leave the file as it is.
// Rounds of two labs are often built at the same instant, each in its own process, so each reads and
// writes while it holds labs.lock, and none is lost. A lock older than LOCK_STALE_MS is of a run that died.
const LOCK_STALE_MS = 5000
export function changeLabs(change) {
  mkdirSync(CACHE, { recursive: true, mode: 0o700 })
  const lock = cacheFile('labs.lock')
  for (;;) {
    try {
      closeSync(openSync(lock, 'wx', 0o600))
      break
    }
    catch (error) {
      if (error.code !== 'EEXIST') throw error
      try { if (Date.now() - statSync(lock).mtimeMs > LOCK_STALE_MS) rmSync(lock, { force: true }) }
      catch {}
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10)
    }
  }
  try {
    const labs = readJson('labs.json', {}).labs ?? {}
    if (change(labs) === false) return false
    writeCacheFile('labs.json', `${JSON.stringify({ labs }, null, 2)}\n`)
    return true
  }
  finally {
    rmSync(lock, { force: true })
  }
}

// A lab's id in URLs: its folder's name, so a link says what it is, and 6 hex of its path, so two
// folders of the same name in two repos never meet.
export function labId(dir) {
  return `${basename(dir).replace(/[^\w-]/g, '-').replace(/^-+/, '') || 'lab'}-${createHash('sha256').update(dir).digest('hex').slice(0, 6)}`
}

// Called by every round build, so the server serves the lab from then on. dir is the lab, as the round
// files sit in it; repo the repo it is in, folder the lab from the repo. builder is the Orca bot that
// builds it, so the studio can name it: the one running this build, else the one before. listener, the
// chat that listens for its notes (listen.mjs), stays. A build never fails on it.
export function registerLab({ dir, repo, folder }) {
  try {
    const id = labId(dir)
    const agent = runningAgent()
    changeLabs((labs) => {
      const builder = agent ?? labs[id]?.builder ?? null
      const listener = labs[id]?.listener
      labs[id] = { dir, repo, folder, built: new Date().toISOString(), ...(builder ? { builder } : {}), ...(listener ? { listener } : {}) }
    })
    writeStudioScript(dir)
  }
  catch {}
}

// inbox.mjs, started by a bot, makes it the lab's builder too: the agent that listens is the one to name.
export function setBuilder(dir, builder) {
  try {
    changeLabs((labs) => {
      const lab = labs[labId(dir)]
      if (!lab || lab.builder?.to === builder.to) return false
      lab.builder = builder
    })
  }
  catch {}
}

// The Orca bot this process works for, { to: 'bot:Scout', name: 'Scout' }, or null for anyone else.
// PRONTEND_AGENT names it outright, as bot:Scout or Scout. Else a bot's agent, which Orca starts with
// ORCA_BOT_TOOLS_TOKEN in the bot's home, ~/.orca/bots/<dir> (PRONTEND_BOTS in tests), whose bot.json
// has its name: this process's folder, the shell's, or an ancestor's, as a shell may have cd'd away.
export function runningAgent() {
  const named = process.env.PRONTEND_AGENT?.trim()
  if (named) {
    const name = named.replace(/^bot:/, '')
    return { to: named.includes(':') ? named : `bot:${name}`, name }
  }
  if (!process.env.ORCA_BOT_TOOLS_TOKEN) return null
  const bots = process.env.PRONTEND_BOTS || join(homedir(), '.orca/bots')
  const botIn = (folder) => {
    if (!folder?.startsWith(bots + sep)) return null
    try {
      const name = JSON.parse(readFileSync(join(bots, folder.slice(bots.length + 1).split(sep)[0], 'bot.json'), 'utf8')).name
      return typeof name === 'string' && name.trim() ? { to: `bot:${name.trim()}`, name: name.trim() } : null
    }
    catch { return null }
  }
  for (const folder of [process.cwd(), process.env.PWD, process.env.OLDPWD]) {
    const bot = botIn(folder)
    if (bot) return bot
  }
  for (const folder of ancestorFolders()) {
    const bot = botIn(folder)
    if (bot) return bot
  }
  return null
}

// The working folders of this process's ancestors: one ps for the tree, one lsof for their folders.
function ancestorFolders() {
  try {
    const parents = new Map(execFileSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8', timeout: 3000 }).trim().split('\n').map(line => line.trim().split(/\s+/).map(Number)))
    const chain = []
    for (let pid = parents.get(process.pid); pid > 1 && chain.length < 16; pid = parents.get(pid)) chain.push(pid)
    if (!chain.length) return []
    let out
    try { out = execFileSync('lsof', ['-a', '-d', 'cwd', '-Fn', '-p', chain.join(',')], { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }) }
    catch (error) { out = String(error.stdout ?? '') }
    return out.split('\n').filter(line => line.startsWith('n')).map(line => line.slice(1))
  }
  catch { return [] }
}

// The key a lab's file pages send the studio server notes with, when no agent's inbox.mjs answers them:
// only a page that can read the lab's studio.js has it, and it is good for that lab alone.
export function fileKey(token, id) {
  return createHmac('sha256', token).update(`file:${id}`).digest('base64url')
}

// studio.js, next to inbox.js: where the studio server listens on this Mac, and the lab's key, or null
// while no server was ever set up. Written by each build and by serve.mjs start.
export function writeStudioScript(dir) {
  const token = readToken()
  const id = labId(dir)
  const text = `designLabStudio(${JSON.stringify(token ? { port: readConfig().port, lab: id, key: fileKey(token, id) } : null)})\n`
  const file = join(dir, 'studio.js')
  try {
    if (existsSync(file) && readFileSync(file, 'utf8') === text) return
    const temp = join(dir, '.studio.js.tmp')
    writeFileSync(temp, text, { mode: 0o600 })
    renameSync(temp, file)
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

// config.json, all optional: { "port": 4807, "atlasLimit": 10 }. PRONTEND_PORT wins over it.
// atlasLimit is the Atlas key's weekly limit in US dollars, as the user set it in the studio, or null:
// not a secret, set on the Mac alone, as the key is.
export function readConfig() {
  const config = readJson('config.json', {})
  return {
    port: Number(process.env.PRONTEND_PORT || config.port) || 4807,
    atlasLimit: Number(config.atlasLimit) > 0 ? Number(config.atlasLimit) : null,
  }
}

// Sets some of config.json's settings and keeps the rest.
export function writeConfig(changes) {
  writeCacheFile('config.json', `${JSON.stringify({ ...readJson('config.json', {}), ...changes }, null, 2)}\n`)
}
