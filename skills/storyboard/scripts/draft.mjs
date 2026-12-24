import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir, totalmem } from 'node:os'
import { basename, delimiter, dirname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { cacheFile } from '../../design-loop/scripts/labs.mjs'
import { withRoundLock } from '../../design-loop/scripts/studio.mjs'
import { alignerMissing, byLine, placeWords, saidWords } from './align.mjs'
import { buildRound, readBuiltBoard } from './build.mjs'
import { DRAFT_DIR, draftKey, readDraft } from './media.mjs'
import { audioSeconds, evenTake, hearTake, planCuts, wordsInCut } from './take.mjs'

// The draft voice: a free read of a board's narrator lines on this Mac, for the studio to play until
// the voice-over is made. It is a draft, never a take: it is in no list of takes, no film and no
// hand-off, sends nothing to Atlas Cloud and costs nothing.
//
// It makes itself. round.mjs asks for it as a round is built, and the studio server as one is opened;
// both start this file on its own, so neither waits. It reads all the lines in one go, as the paid take
// does, so they sound alike, cuts the read after each line, keeps it by its words in
// draft-voice/<key>.json, and builds the round again, quietly, with it. A read is never made twice for
// the same words. One read is made at a time on this Mac, and the model leaves memory as its read ends.
//
// The model is VoxCPM2 (Apache-2.0), 3.2 GB, run by mlx-audio on Apple silicon. Its voice comes from
// draft-voice.mp3, a clip with neutral words: from a description alone it is another person for other
// words. On a board with more than one speaker each has a voice of their own, that clip moved lower or higher
// (speakers.mjs's tones), and reads their lines in one go; the lines are then laid as the paid ones are. Nothing is downloaded but by `node draft.mjs --install`; until then the studio reads the lines
// in the browser's voice.

const SELF = fileURLToPath(import.meta.url)
const CLIP = fileURLToPath(new URL('../voice/draft-voice.mp3', import.meta.url))
const SCRIPT = fileURLToPath(new URL('draft.py', import.meta.url))
const HOME = cacheFile('draft-voice')
const MODEL_DIR = join(HOME, 'model')
const PYTHON = join(HOME, 'venv/bin/python')
// Written last by the install, so a half-finished one is never run.
const READY = join(HOME, 'ready.json')
const MODEL = {
  url: 'https://huggingface.co/mlx-community/VoxCPM2-8bit/resolve/d52725898a0675703f7f9ddc5a4d1a3cdbb99032',
  bytes: 3221772935,
  files: {
    'model.safetensors': 'c07c59aca742fe8f53384a3da4d8a3b3fd98ddc77066dd4bd35b51e08c34a72f',
    'config.json': '005406ee534a26bc1821055f8c38ffa46fa6c3d3362bd04af5673a44689d92b8',
    'special_tokens_map.json': '068594063e37662c02b21acf42ebb334ef6a74fb810e68a2368f88f08351de76',
    'tokenizer.json': 'f8984687e4a92a3503d521396d454b7d68e9fdaab2a0288eb3536c7c1aa4bc20',
    'tokenizer_config.json': '466575c55f0cf49530666c2e46ed14f26237dbd227ba7f4bb3bbec93df90edfc',
  },
}
const PACKAGES = ['mlx-audio==0.6.13', 'mlx==0.33.0', 'soundfile==0.14.0']
const PACKAGES_BEFORE = '2026-12-24'
// The model takes up to 10 GB as it reads a minute of voice.
const MIN_MEMORY = 16e9
export const DRAFT_INSTALL = `node ${SELF} --install`

const SEEDS = [7, 11]
const READ_MS = 300000
// A draft being made says so in draft-voice/<round>.job, { pid, at }, for this long at most.
const JOB_MS = 15 * 60000
// Opening a round asks again for a draft that failed after this long; a build always does.
const RETRY_MS = 60 * 60000

// Why this machine makes no draft voice, or null when it can. PRONTEND_DRAFT_VOICE=none turns it off;
// in tests it names a script that stands in for the model, run as `node <script> <jobs.json>`.
export function draftMissing() {
  const named = process.env.PRONTEND_DRAFT_VOICE
  if (named) return named === 'none' ? 'it is turned off' : null
  return cannotRun() ?? (existsSync(READY) && existsSync(PYTHON) ? null : 'it is not installed')
}

function cannotRun() {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') return 'it needs a Mac with Apple silicon'
  if (totalmem() < MIN_MEMORY) return 'it needs 16 GB of memory'
  return null
}

const readJson = (file) => {
  try { return JSON.parse(readFileSync(file, 'utf8')) }
  catch { return null }
}
const writeJson = (file, value) => {
  const temp = `${file}.${process.pid}.tmp`
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`)
  renameSync(temp, file)
}

const jobFile = (videoDir, round) => join(videoDir, DRAFT_DIR, `${round}.job`)
const failedFile = (videoDir, key) => join(videoDir, DRAFT_DIR, `${key}.failed.json`)

function jobRuns(videoDir, round) {
  const job = readJson(jobFile(videoDir, round))
  if (!job || Date.now() - job.at > JOB_MS) return false
  try { process.kill(job.pid, 0) }
  catch (error) { return error.code === 'EPERM' }
  return true
}

// The reads a built round still needs, { variant, lines, tone }: a board's with a line that nothing recorded
// says yet, neither its take nor a draft, one a speaker when it has more than one.
function silentBoards(built) {
  return (built?.boards ?? []).flatMap((board) => {
    const shots = board.labels.map(label => built.shots[label]).filter(shot => shot.vo)
    if (!shots.some(shot => !shot.voice && !shot.draft)) return []
    // Every line, those a clip will say too, so a read stays the same as clips come.
    if (!(board.drafts ?? board.speakers)) return [{ variant: board.variant, lines: shots.map(shot => shot.spoken), tone: 0 }]
    return (board.drafts ?? board.speakers).map(({ tone, lines }) => ({ variant: board.variant, tone, lines: lines.map(({ label, k }) => built.shots[label].lines[k].spoken) }))
  })
}

// Starts the drafts a built round still needs, if this machine can make them and none is on its way, and
// returns at once: true while one is being made. again tries one that failed before.
export function wantDrafts(videoDir, round, { again = false, built = readBuiltBoard(join(videoDir, `${round}.html`)) } = {}) {
  if (jobRuns(videoDir, round)) return true
  const failed = ({ lines, tone }) => Date.now() - (readJson(failedFile(videoDir, draftKey(lines, tone)))?.at ?? 0) < RETRY_MS
  const silent = silentBoards(built).filter(board => again || !failed(board))
  if (!silent.length || draftMissing()) return false
  mkdirSync(join(videoDir, DRAFT_DIR), { recursive: true })
  const child = spawn(process.execPath, [SELF, videoDir, '--round', round], { cwd: videoDir, detached: true, stdio: 'ignore' })
  if (!child.pid) return false
  child.unref()
  writeJson(jobFile(videoDir, round), { pid: child.pid, at: Date.now() })
  return true
}

// Where the drafts of a round stand for the page that shows it, starting what is missing: { making,
// boards }, boards the draft of each board that has one, by variant, as the round built with it has it:
// { followsVoice, subtitles, shots }, shots by label.
export function draftsNow(videoDir, round) {
  const built = readBuiltBoard(join(videoDir, `${round}.html`))
  const making = wantDrafts(videoDir, round, { built })
  const boards = (built?.boards ?? []).flatMap((board) => {
    const shots = board.labels.map(label => [label, built.shots[label]]).filter(([, shot]) => shot.draft)
    if (!shots.length) return []
    return [[board.variant, { followsVoice: board.followsVoice, subtitles: board.draftSubtitles, shots: Object.fromEntries(shots.map(([label, { draft, voSeconds, over, meter, lines }]) => [label, { draft, voSeconds, over, meter, ...(lines ? { lines } : {}) }])) }]]
  })
  return { making, boards: Object.fromEntries(boards) }
}

// ---- Making them.

// Every draft the round needs, until none is missing or what is missing failed. The round may be built
// again with other words meanwhile, so it is read again each time.
async function makeDrafts(videoDir, round) {
  const job = jobFile(videoDir, round)
  const alive = () => writeJson(job, { pid: process.pid, at: Date.now() })
  const beat = setInterval(alive, 60000)
  alive()
  const dir = join(videoDir, DRAFT_DIR)
  const tried = new Set()
  const missing = () => silentBoards(readBuiltBoard(join(videoDir, `${round}.html`))).map(board => ({ ...board, key: draftKey(board.lines, board.tone) }))
  const fail = (key, error) => writeJson(failedFile(videoDir, key), { error: String(error?.message ?? error), at: Date.now() })
  try {
    for (;;) {
      const found = missing().filter(({ key }) => !tried.has(key))
      if (!found.length) break
      for (const { key } of found) tried.add(key)
      const unread = () => found.filter(({ key, lines }) => !readDraft(videoDir, key, lines))
      if (unread().length) {
        mkdirSync(HOME, { recursive: true })
        // The words may have changed, or the voice-over come, while it waited its turn.
        await withRoundLock(HOME, 'reading', async () => {
          const wanted = new Set(missing().map(({ key }) => key))
          await readBoards(dir, unread().filter(({ key }) => wanted.has(key)), fail)
        })
      }
      if (found.some(({ key, lines }) => readDraft(videoDir, key, lines))) await buildRound(join(videoDir, round), { quiet: true })
    }
    for (const { key } of missing()) if (!existsSync(failedFile(videoDir, key))) fail(key, 'The round could not be built with it.')
  }
  finally {
    clearInterval(beat)
    rmSync(job, { force: true })
  }
}

// One read per board or speaker, all with one load of the model; one that does not say its lines is read once more
// with another seed.
async function readBoards(dir, boards, fail) {
  const work = mkdtempSync(join(tmpdir(), 'storyboard-draft-'))
  try {
    let left = boards
    for (const [index, seed] of SEEDS.entries()) {
      if (!left.length) return
      const jobs = left.map(({ key, lines, tone }) => ({ text: draftText(lines), seed, out: join(work, `${key}-${seed}.wav`), ...(tone ? { clip: clipAt(work, tone) } : {}) }))
      try { await runModel(work, jobs) }
      catch (error) {
        for (const { key } of left) fail(key, error)
        return
      }
      left = left.filter(({ key, lines }, at) => {
        try {
          saveDraft(dir, key, lines, jobs[at].out, { last: index === SEEDS.length - 1 })
          rmSync(join(dir, `${key}.failed.json`), { force: true })
          return false
        }
        catch (error) {
          fail(key, error)
          return true
        }
      })
    }
  }
  finally {
    rmSync(work, { recursive: true, force: true })
  }
}

// The draft voice's clip moved by a number of semitones: all of the voice moves, not only its pitch, so it
// is heard as another person.
function clipAt(work, tone) {
  const file = join(work, `clip${tone}.wav`)
  const rate = 2 ** (tone / 12)
  if (!existsSync(file)) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', CLIP, '-af', `aresample=48000,asetrate=${Math.round(48000 * rate)},aresample=48000,atempo=${(1 / rate).toFixed(5)}`, '-ac', '1', file])
  return file
}

// The lines as one text, each ended as a sentence, so the voice rests between two. On one line: at a line
// break the model often puts a stray sound before the next word.
export function draftText(lines) {
  return lines.map(line => /[.!?…]["'”’)]*$/.test(line.trim()) ? line.trim() : `${line.trim().replace(/[,;:–—-]+$/, '')}.`).join(' ')
}

function runModel(work, jobs) {
  const file = join(work, 'jobs.json')
  writeFileSync(file, JSON.stringify(jobs))
  const named = process.env.PRONTEND_DRAFT_VOICE
  const [command, args] = named ? [process.execPath, [named, file]] : [PYTHON, [SCRIPT, MODEL_DIR, CLIP, file]]
  return new Promise((done, failed) => {
    execFile(command, args, { timeout: READ_MS, maxBuffer: 1 << 26 }, (error, _out, errors) => {
      if (!error) return done()
      failed(new Error(`The draft voice stopped: ${error.killed ? 'it took too long' : errors.trim().split('\n').at(-1) || error.message}`))
    })
  })
}

// Cuts a read after each line, as voice.mjs cuts a take, and keeps it under its key. Throws when the read
// does not say the lines: with last, only when it cannot be cut at all.
function saveDraft(dir, key, lines, raw, { last }) {
  const even = raw.replace(/\.wav$/, '-even.wav')
  evenTake(raw, even)
  let placed = null
  if (!alignerMissing()) [placed] = placeWords(even, [{ words: lines.flatMap(saidWords) }])
  const misread = placed && byLine(placed, lines).some(words => words.length > 2 && words.filter(word => word.sure).length < words.length / 2)
  if (!last && !alignerMissing() && (!placed || misread)) throw new Error('The draft voice did not say every line.')
  const words = placed ?? hearTake(even)?.words
  const { cuts } = planCuts(even, lines, words)
  const saved = lines.map((said, index) => {
    const { from, to } = cuts[index]
    const file = `${key}-${index + 1}.mp3`
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', even, '-af', `atrim=${from}:${to},asetpts=N/SR/TB`, '-b:a', '96k', join(dir, file)])
    return { said, file, from, to, seconds: Math.round(audioSeconds(join(dir, file)) * 1000) / 1000, words: words ? wordsInCut(words, cuts[index]) : [] }
  })
  writeJson(join(dir, `${key}.json`), { draft: true, seconds: Math.round(audioSeconds(even) * 1000) / 1000, lines: saved, created: new Date().toISOString() })
}

// ---- Setting it up once, when the user asks: `node draft.mjs --install`.

async function install(log = console.error) {
  const cannot = cannotRun()
  if (cannot) throw new Error(`The draft voice cannot run here: ${cannot}. The studio reads the lines in the browser's voice.`)
  for (const tool of ['uv', 'ffmpeg']) if (spawnSync(tool, [tool === 'uv' ? '--version' : '-version'], { stdio: 'ignore' }).error) throw new Error(`${tool} is not on this Mac. Install it with: brew install ${tool}`)
  mkdirSync(MODEL_DIR, { recursive: true })
  rmSync(READY, { force: true })
  for (const [name, sha] of Object.entries(MODEL.files)) {
    const file = join(MODEL_DIR, name)
    if (existsSync(file) && await sha256(file) === sha) continue
    log(`Downloading ${name}${name === 'model.safetensors' ? `, ${(MODEL.bytes / 1e9).toFixed(1)} GB; run this again to go on if it stops` : ''}`)
    await download(`${MODEL.url}/${name}`, file, name === 'model.safetensors' ? MODEL.bytes : null)
    if (await sha256(file) !== sha) {
      rmSync(file, { force: true })
      throw new Error(`${name} is not the file expected. Run the install again.`)
    }
  }
  log('Fetching its Python packages with uv, about 500 MB on disk')
  const uv = args => execFileSync('uv', args, { stdio: ['ignore', 2, 2] })
  if (!existsSync(PYTHON)) uv(['venv', '--quiet', '--python', '3.12', join(HOME, 'venv')])
  uv(['pip', 'install', '--quiet', '--python', PYTHON, '--exclude-newer', PACKAGES_BEFORE, ...PACKAGES])
  log('Reading a line to check it')
  const work = mkdtempSync(join(tmpdir(), 'storyboard-draft-'))
  try {
    const out = join(work, 'check.wav')
    writeFileSync(join(work, 'jobs.json'), JSON.stringify([{ text: 'The draft voice is ready.', seed: SEEDS[0], out }]))
    execFileSync(PYTHON, [SCRIPT, MODEL_DIR, CLIP, join(work, 'jobs.json')], { stdio: ['ignore', 'ignore', 'pipe'], timeout: READ_MS })
    if (!(audioSeconds(out) > 0.5)) throw new Error('The draft voice said nothing. Run the install again.')
  }
  finally {
    rmSync(work, { recursive: true, force: true })
  }
  writeJson(READY, { model: MODEL.files['model.safetensors'], packages: PACKAGES })
  log(`The draft voice is ready, in ${HOME}. Rounds get it at their next build. To remove it, delete that folder.`)
}

// Downloads a file; a big one in pieces side by side, each tried again and gone on with where it stopped,
// as one long download of this size stalls on a slow line.
const PIECES = 24
const AT_ONCE = 8
async function download(url, file, bytes) {
  const curl = args => new Promise(done => spawn('curl', ['-fsSL', '--speed-limit', '20000', '--speed-time', '20', ...args], { stdio: 'ignore' }).on('close', done).on('error', () => done(1)))
  if (!bytes) {
    if (await curl(['--retry', '3', '-o', file, url])) throw new Error(`${url} could not be downloaded.`)
    return
  }
  const dir = `${file}.parts`
  mkdirSync(dir, { recursive: true })
  const size = Math.ceil(bytes / PIECES)
  const pieces = Array.from({ length: PIECES }, (_, index) => ({ file: join(dir, String(index)), from: index * size, to: Math.min(bytes, (index + 1) * size) - 1 }))
  const queue = [...pieces]
  const have = piece => existsSync(piece.file) ? statSync(piece.file).size : 0
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let piece; (piece = queue.shift());) {
      for (let tries = 0; have(piece) < piece.to - piece.from + 1; tries++) {
        if (tries === 40) throw new Error('The download keeps stopping. Run the install again to go on with it.')
        // Into a file of its own, then added, so an answer that is not the piece asked for is never kept.
        const more = `${piece.file}.more`
        await curl(['-r', `${piece.from + have(piece)}-${piece.to}`, '-o', more, url])
        if (existsSync(more) && statSync(more).size <= piece.to - piece.from + 1 - have(piece)) await pipeline(createReadStream(more), createWriteStream(piece.file, { flags: 'a' }))
        rmSync(more, { force: true })
      }
    }
  }))
  copyFileSync(pieces[0].file, `${file}.part`)
  for (const piece of pieces.slice(1)) await pipeline(createReadStream(piece.file), createWriteStream(`${file}.part`, { flags: 'a' }))
  renameSync(`${file}.part`, file)
  rmSync(dir, { recursive: true, force: true })
}

async function sha256(file) {
  const hash = createHash('sha256')
  await pipeline(createReadStream(file), hash)
  return hash.digest('hex')
}

if (process.argv[1] && resolve(process.argv[1]) === SELF) {
  const [first, flag, round] = process.argv.slice(2)
  if (first === '--install') {
    try { await install() }
    catch (error) {
      console.error(error.message)
      process.exit(1)
    }
  }
  else if (first && flag === '--round' && round) await makeDrafts(resolve(first), round)
  else {
    console.error(`Usage: ${DRAFT_INSTALL}\nSets up the free draft voice once: its model, VoxCPM2 (Apache-2.0), 3.2 GB, and about 500 MB of Python packages, into ${HOME}.\nThe studio then runs this by itself: node ${basename(SELF)} <video folder> --round <round>`)
    process.exit(1)
  }
}
