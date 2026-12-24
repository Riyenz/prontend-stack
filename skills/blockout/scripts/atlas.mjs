import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { homedir, tmpdir, userInfo } from 'node:os'
import { join, resolve, sep } from 'node:path'

// Atlas Cloud (atlascloud.ai), the one gate every call to it goes through: Generate's pictures and
// their check, and the storyboard's clips, voice, word times, music and cast, from the studio server
// and from the command line alike. It decides where a call goes and with which key; it refuses a paid
// call for a lab in a temporary folder; and it writes each paid job to this Mac's spend ledger. Then
// it uploads a file, submits a job, polls it until it is done and downloads what it made.
//
// The API key comes from ATLASCLOUD_API_KEY, else the macOS Keychain item named atlascloud, which the
// studio's Connect Atlas Cloud card saves through the studio server. It goes in the Authorization
// header to Atlas Cloud and nowhere else: not in a file, a log, an error or a process's arguments.
//
// The fake Atlas: with PRONTEND_ATLAS=fake, which every test sets for itself and each process it
// starts, or under node --test, the gate never reads ATLASCLOUD_API_KEY or the Keychain, and sends
// nothing anywhere but this Mac, where test/atlas-fake.mjs answers as Atlas Cloud does for free. Its
// key is PRONTEND_ATLAS_FAKE_KEY, else what the stand-in for security that PRONTEND_ATLAS_FAKE_KEYCHAIN
// names holds.

export const REAL_ATLAS = 'https://api.atlascloud.ai'
export const fakeAtlas = () => process.env.PRONTEND_ATLAS === 'fake' || Boolean(process.env.NODE_TEST_CONTEXT)
export const atlasBase = () => (process.env.ATLASCLOUD_API_BASE || REAL_ATLAS).replace(/\/+$/, '')
export const KEYCHAIN_ITEM = process.env.ATLASCLOUD_KEYCHAIN || 'atlascloud'
const pollMs = () => Number(process.env.ATLASCLOUD_POLL_MS) || 2000
// Atlas Cloud keeps the files it hosts for a day: callers download them at once.
const MEDIA_HOURS = '24'
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

// Every request the gate makes, to the API or for what a job made. With the fake on, only to this Mac.
function guarded(url) {
  if (!fakeAtlas() || LOCAL_HOSTS.has(new URL(url).hostname)) return url
  throw new Error(`The fake Atlas is on (PRONTEND_ATLAS=fake), so nothing goes to ${new URL(url).origin}. Point ATLASCLOUD_API_BASE at the fake on this Mac: node test/atlas-fake.mjs`)
}

// ATLASCLOUD_API_KEY, else the Keychain item, by service name or by label. Never printed.
export function readApiKey() {
  return findApiKey().key
}

// The key and where it came from: 'env', 'keychain', or '' with no key.
export function findApiKey() {
  const fromEnv = (fakeAtlas() ? process.env.PRONTEND_ATLAS_FAKE_KEY : process.env.ATLASCLOUD_API_KEY)?.trim()
  if (fromEnv) return { key: fromEnv, from: 'env' }
  const fromKeychain = readKeychain()
  return { key: fromKeychain, from: fromKeychain ? 'keychain' : '' }
}

// macOS's security, or with the fake on only the stand-in a test names: never the real Keychain.
function securityTool() {
  if (!fakeAtlas()) return 'security'
  const stand = process.env.PRONTEND_ATLAS_FAKE_KEYCHAIN
  return stand && existsSync(stand) && realOr(stand) !== '/usr/bin/security' ? stand : null
}

export function readKeychain(item = KEYCHAIN_ITEM) {
  const tool = securityTool()
  if (process.platform !== 'darwin' || !tool) return ''
  for (const flag of ['-s', '-l']) {
    try {
      const found = execFileSync(tool, ['find-generic-password', flag, item, '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
      if (found) return found
    }
    catch {}
  }
  return ''
}

export const NO_KEY = `No Atlas Cloud API key. Connect Atlas Cloud in the studio's Image panel: paste the key there and the studio saves it in the Keychain. Or put it in the ATLASCLOUD_API_KEY environment variable, or in the macOS Keychain as the item ${KEYCHAIN_ITEM}:
  security add-generic-password -s ${KEYCHAIN_ITEM} -a "$USER" -w
(-w with no value asks for the key, so it stays out of your shell history.) Create a key at https://www.atlascloud.ai/console/api-keys`

// ---- Temporary labs. A lab in a temporary folder is a test's or an agent's copy, never the user's own,
// which lives in a project folder: a paid call for it is refused before any key is read.

const TEMP_ROOTS = () => [tmpdir(), '/tmp', '/private/tmp', '/var/folders', '/private/var/folders']

function realOr(path) {
  try { return realpathSync(path) }
  catch { return resolve(path) }
}

export function inTempFolder(dir) {
  const paths = [resolve(dir), realOr(resolve(dir))]
  const roots = TEMP_ROOTS().flatMap(root => [resolve(root), realOr(root)]).map(root => (root.endsWith(sep) ? root.slice(0, -1) : root))
  return paths.some(path => /\/claude-\d+\/(?:.*\/)?scratchpad(?:\/|$)/.test(path) || roots.some(root => path === root || path.startsWith(root + sep)))
}

export const TEMP_LAB = 'This lab is in a temporary folder, so the studio won\'t spend Atlas money on it. Make it in a lab inside a project folder.'

// Why a paid call for lab can't go out, before anything is sent: 'tempLab', 'noKey', or '' when it can.
export function paidCallProblem(lab) {
  if (!fakeAtlas() && inTempFolder(lab)) return 'tempLab'
  return readApiKey() ? '' : 'noKey'
}

// A job's record as the scripts keep it in the lab. With the fake on it says fake: true and costs
// nothing: its cost, estimate and price, and those of its picture check and word times, are 0, so nothing
// that adds up the labs' records counts a test's job as money. The fake's ledger keeps what each would
// have cost.
const MONEY = new Set(['cost', 'estimate', 'price'])
const free = value => (value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, MONEY.has(key) && typeof item === 'number' ? 0 : free(item)])) : value)

export function jobRecord(record) {
  return fakeAtlas() ? { ...free(record), fake: true } : record
}

// ---- The spend ledger: one JSON line per paid job, in this Mac's studio cache, outside every repo and
// lab, so a job made from the command line counts as one from the studio does. { at, id, lab, kind,
// model, price, how }: how is 'estimate' when the job is sent, then 'billed' when Atlas Cloud reports
// what it cost, or 'failed', at 0, when it made nothing. A job's last line is what it cost. The fake
// keeps its own ledger, so a test never adds to the user's week.

export const spendCache = () => process.env.PRONTEND_CACHE || join(homedir(), '.cache/prontend')
export const ledgerFile = () => join(spendCache(), fakeAtlas() ? 'atlas-spend-fake.jsonl' : 'atlas-spend.jsonl')

export function writeSpend(entry) {
  try {
    mkdirSync(spendCache(), { recursive: true, mode: 0o700 })
    appendFileSync(ledgerFile(), `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`, { mode: 0o600 })
  }
  catch {}
}

function readSpend() {
  let text = ''
  try { text = readFileSync(ledgerFile(), 'utf8') }
  catch { return [] }
  return text.split('\n').filter(Boolean).map((line) => {
    try { return JSON.parse(line) }
    catch { return null }
  }).filter(Boolean)
}

// The week Atlas Cloud counts a key's weekly limit in: from Monday 00:00 UTC to the next.
export function atlasWeek(now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7)))
  return { start, resets: new Date(start.getTime() + 7 * 24 * 3600 * 1000) }
}

// What this week's paid jobs cost so far, in US dollars: { spent, billed, jobs, start, resets }, billed
// the part Atlas Cloud reported.
export function weekSpend(now = new Date()) {
  const { start, resets } = atlasWeek(now)
  const jobs = new Map()
  for (const line of readSpend()) if (line.id && Number.isFinite(Number(line.price))) jobs.set(line.id, line)
  let spent = 0
  let billed = 0
  let count = 0
  for (const job of jobs.values()) {
    const at = Date.parse(job.at)
    if (!(at >= start.getTime() && at < resets.getTime())) continue
    spent += Number(job.price)
    if (job.how === 'billed') billed += Number(job.price)
    if (Number(job.price) > 0) count++
  }
  const round = value => Math.round(value * 10000) / 10000
  return { spent: round(spent), billed: round(billed), jobs: count, start: start.toISOString(), resets: resets.toISOString() }
}

// The first time, the week so far from the records the scripts kept in the labs the studio knows: each
// picture, clip, voice, take, look and take of the music made since Monday, with its picture check, at
// what Atlas Cloud billed, else its estimate. A record the fake wrote is left out, and so is every lab
// in a temporary folder: theirs are tests' and cost nothing. Runs once a ledger: a 'backfill' line marks
// it done.
const MEDIA_DIRS = ['generated', 'clips', 'voice', 'voice-takes', 'cast', 'music']

export function backfillSpend(labDirs, now = new Date()) {
  const lines = readSpend()
  if (lines.some(line => line.backfill)) return 0
  const known = new Set(lines.map(line => line.id))
  const { start } = atlasWeek(now)
  let added = 0
  for (const lab of labDirs.filter(dir => !inTempFolder(dir))) {
    for (const folder of MEDIA_DIRS) {
      let names = []
      try { names = readdirSync(join(lab, folder)).filter(name => name.endsWith('.json')) }
      catch { continue }
      for (const name of names) {
        let record = null
        try { record = JSON.parse(readFileSync(join(lab, folder, name), 'utf8')) }
        catch { continue }
        const at = Date.parse(record?.created)
        if (!record?.model || record.model === 'own' || record.fake || !(at >= start.getTime() && at <= now.getTime())) continue
        const reported = record.cost !== undefined && record.cost !== null && Number.isFinite(Number(record.cost))
        const price = (Number(reported ? record.cost : record.estimate ?? record.price) || 0) + (Number(record.check?.cost) || 0)
        const id = record.prediction ? `${record.prediction}` : `file:${join(lab, folder, name)}`
        if (!price || known.has(id)) continue
        known.add(id)
        writeSpend({ at: new Date(at).toISOString(), id, lab, kind: folder, model: record.model, price: Math.round(price * 1e6) / 1e6, how: reported ? 'billed' : 'estimate', from: 'backfill' })
        added++
      }
    }
  }
  writeSpend({ backfill: true, labs: labDirs.length, added })
  return added
}

// A pasted key is one run of visible characters. Anything else is not a key, and never reaches Atlas
// Cloud or the Keychain.
export function isKeyShaped(key) {
  return typeof key === 'string' && /^[\x21-\x7e]{8,512}$/.test(key)
}

// What the studio may show of a key: its last 4 characters.
export function keyEnding(key) {
  return String(key).slice(-4)
}

// Text from Atlas Cloud or from security, without the key or anything shaped like one: apikey- and
// what follows, or a run of 24 or more letters, digits, - and _ with both letters and digits in it.
export function scrubKeys(text, key = '') {
  let clean = String(text)
  if (key) clean = clean.replaceAll(key, '…')
  return clean.replace(/apikey-\S*/gi, 'apikey-…').replace(/[\w-]{24,}/g, run => (/\d/.test(run) && /[a-z]/i.test(run) ? '…' : run))
}

// The account's balance, read-only, to check a key: { balance: { amount, currency } } when Atlas Cloud
// takes the key, { refused: true } when it does not. Throws, with the key scrubbed, when Atlas Cloud
// cannot say.
export async function checkApiKey(key, { signal = AbortSignal.timeout(20000) } = {}) {
  const url = guarded(`${atlasBase()}/public/v1/balance`)
  let response
  try {
    response = await fetch(url, { headers: { Authorization: `Bearer ${key}` }, signal })
  }
  catch (error) {
    throw new Error(`Could not reach Atlas Cloud at ${atlasBase()}: ${scrubKeys(error.cause?.message || error.message, key)}`)
  }
  const text = await response.text()
  if (response.status === 401 || response.status === 403) return { refused: true }
  let json = null
  try { json = JSON.parse(text) }
  catch {}
  if (!response.ok) throw new Error(`Atlas Cloud could not check the key: ${response.status} ${scrubKeys(json?.error?.message || json?.msg || text.slice(0, 200) || response.statusText, key)}`)
  const amount = Number(json?.available?.value)
  return { balance: Number.isFinite(amount) ? { amount, currency: String(json.available.currency || 'usd') } : null }
}

// Saves the key in the Keychain item, over the one there (-U). security -i reads the command from
// stdin, and -X takes the key as hex, so it is never in a process's arguments, where ps shows it,
// and no character of it can break the command. Read back, so generate.mjs finds the same key.
export async function saveApiKey(key, item = KEYCHAIN_ITEM) {
  if (!isKeyShaped(key)) throw new Error('That is not an API key.')
  const account = /^[\w.-]+$/.test(userInfo().username) ? userInfo().username : item
  await security(['-i'], `add-generic-password -U -s ${item} -a ${account} -l ${item} -X ${Buffer.from(key, 'utf8').toString('hex')}\n`, key)
  if (readKeychain(item) !== key) throw new Error(`The Keychain has another item named ${item} that comes first. Remove it in Keychain Access, then save the key again.`)
}

// Deletes every Keychain item by that service name or label.
export async function removeApiKey(item = KEYCHAIN_ITEM) {
  for (const flag of ['-s', '-l']) {
    for (let left = 10; left && readKeychainBy(flag, item); left--) await security(['delete-generic-password', flag, item])
  }
}

function readKeychainBy(flag, item) {
  const tool = securityTool()
  if (!tool) return false
  try {
    execFileSync(tool, ['find-generic-password', flag, item], { stdio: 'ignore' })
    return true
  }
  catch {
    return false
  }
}

function security(args, input = '', key = '') {
  const tool = securityTool()
  if (!tool) return Promise.reject(new Error('The fake Atlas is on (PRONTEND_ATLAS=fake), so the studio keeps no key in the Keychain.'))
  return new Promise((done, failed) => {
    const child = spawn(tool, args, { stdio: ['pipe', 'pipe', 'pipe'] })
    let said = ''
    child.stdout.on('data', (chunk) => { said = (said + chunk).slice(-500) })
    child.stderr.on('data', (chunk) => { said = (said + chunk).slice(-500) })
    child.on('error', error => failed(new Error(`Could not run security: ${error.message}`)))
    child.on('close', code => (code ? failed(new Error(`The Keychain refused: ${scrubKeys(said.trim().split('\n').pop() || `security stopped with code ${code}`, key)}`)) : done()))
    child.stdin.end(input)
  })
}

// Opens Atlas Cloud for the paid jobs of one script run in lab, the lab's folder, each of kind, such as
// 'clip'. Throws, in plain words, when none can go out: a lab in a temporary folder, the real address
// with the fake on, or no key. signal stops every request and wait; onStatus(text) hears each new job
// status. key is there for the script to keep out of what it prints.
export function atlasClient({ lab, kind, signal, onStatus = () => {}, waitMinutes = 6 }) {
  const problem = paidCallProblem(lab)
  if (problem === 'tempLab') throw new Error(TEMP_LAB)
  const base = atlasBase()
  guarded(base)
  if (problem === 'noKey') throw new Error(NO_KEY)
  const key = readApiKey()

  async function api(path, init) {
    let response
    try {
      response = await fetch(guarded(`${base}${path}`), { ...init, headers: { Authorization: `Bearer ${key}`, ...init?.headers }, signal })
    }
    catch (error) {
      if (signal?.aborted) throw new Error('Cancelled.')
      throw new Error(`Could not reach Atlas Cloud at ${base}: ${error.cause?.message || error.message}`)
    }
    const text = await response.text()
    let json = null
    try { json = JSON.parse(text) }
    catch {}
    const code = Number(json?.code ?? response.status)
    if (!response.ok || (json?.code !== undefined && code !== 200)) {
      const reason = scrubKeys(json?.msg || json?.message || json?.error?.message || text.slice(0, 200) || response.statusText, key)
      const status = response.status === 200 ? code : response.status
      throw new Error(`Atlas Cloud refused ${path.split('/').pop()}: ${status} ${reason}${hint(status, reason)}`)
    }
    if (!json) throw new Error(`Atlas Cloud sent no JSON for ${path}: ${text.slice(0, 200)}`)
    return json
  }

  // A file goes up once and every job that needs it uses its URL.
  async function upload(bytes, name, type) {
    const form = new FormData()
    form.append('file', new Blob([bytes], { type }), name)
    const json = await api('/api/v1/model/uploadMedia', { method: 'POST', body: form })
    const url = json.data?.download_url || json.data?.url || json.url
    if (typeof url !== 'string' || !url) throw new Error(`Atlas Cloud's upload sent no URL: ${JSON.stringify(json).slice(0, 200)}`)
    return url
  }

  // endpoint is generateImage, generateVideo or generateAudio; estimate what the job costs in US
  // dollars, for the ledger until Atlas Cloud reports what it billed. Returns the finished prediction.
  async function run(endpoint, body, name, estimate) {
    const submitted = await api(`/api/v1/model/${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-AtlasCloud-Object-Expiration-Hours': MEDIA_HOURS }, body: JSON.stringify(body) })
    const id = submitted.data?.id
    if (!id) throw new Error(`Atlas Cloud sent no prediction id: ${JSON.stringify(submitted).slice(0, 200)}`)
    const spend = { id: String(id), lab: resolve(lab), kind, model: String(body.model ?? '') }
    writeSpend({ ...spend, price: Number(estimate) || 0, how: 'estimate' })
    let done
    try {
      done = await waitFor(id, name)
    }
    catch (error) {
      if (/ failed: /.test(error.message)) writeSpend({ ...spend, price: 0, how: 'failed' })
      throw error
    }
    const billed = reportedCost(done)
    if (billed !== undefined) writeSpend({ ...spend, price: billed, how: 'billed' })
    return { id, ...done }
  }

  // A call that answers at once, such as the picture check, written to the ledger at its price.
  function spent(model, price, how = 'estimate') {
    writeSpend({ id: `${kind}-${randomUUID()}`, lab: resolve(lab), kind, model, price: Number(price) || 0, how })
  }

  async function waitFor(id, name) {
    const deadline = Date.now() + waitMinutes * 60 * 1000
    let last = ''
    while (Date.now() < deadline) {
      const { data } = await api(`/api/v1/model/prediction/${encodeURIComponent(id)}`)
      const status = String(data?.status ?? 'unknown')
      if (status === 'completed' || status === 'succeeded') return data
      if (status === 'failed' || status === 'timeout') {
        const error = typeof data.error === 'string' ? data.error : data.error?.message
        throw new Error(`${name} failed: ${error || status}${data.error_code ? ` (code ${data.error_code})` : ''}`)
      }
      if (status !== last) onStatus(`${name}: ${status}`)
      last = status
      await new Promise((done) => {
        const timer = setTimeout(done, pollMs())
        signal?.addEventListener('abort', () => {
          clearTimeout(timer)
          done()
        }, { once: true })
      })
      if (signal?.aborted) throw new Error('Cancelled.')
    }
    throw new Error(`${name} did not finish in ${waitMinutes} minutes.`)
  }

  // What a job made, as it came back. Its URL is Atlas Cloud's storage, not the API: no key goes with it.
  async function download(output, what = 'the file') {
    if (output.startsWith('data:')) return Buffer.from(output.slice(output.indexOf(',') + 1), 'base64')
    const response = await fetch(guarded(output), { signal })
    if (!response.ok) throw new Error(`Could not download ${what} from Atlas Cloud: ${response.status}`)
    return Buffer.from(await response.arrayBuffer())
  }

  return { key, api, upload, run, spent, waitFor, download }
}

// The URLs a finished prediction lists, in order.
export function outputsOf(prediction) {
  return (Array.isArray(prediction.outputs) ? prediction.outputs : [prediction.outputs ?? prediction.output]).filter(item => typeof item === 'string' && item)
}

// The cost a prediction reports, when it reports one.
export function reportedCost(prediction) {
  return ['cost', 'price', 'amount'].map(key => prediction[key]).filter(value => value !== null && value !== '').map(Number).find(Number.isFinite)
}

// A 429 that names the key's weekly quota is the key's weekly limit used up, which no retry helps;
// any other 429 is Atlas Cloud's rate limit.
export const QUOTA = /weekly quota|quota reached/i

function hint(status, reason = '') {
  if (status === 429 && QUOTA.test(reason)) return `. The key's weekly limit is used up; it resets ${atlasWeek().resets.toISOString()}.`
  return {
    401: '. Check the API key.',
    402: '. Top up at https://www.atlascloud.ai/console/billing',
    404: '. The model may not be open to this account.',
    429: '. Too many requests; try again in a minute.',
  }[status] ?? ''
}
