import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRound, readBuiltBoard } from './build.mjs'
import { wantDrafts } from './draft.mjs'
import { changeWords, toldWords, undoWords, wordsAt, wordsOf, WordsRefusal, wordsShown } from './words.mjs'

// The studio server's side of the words the user changes: it saves them (words.mjs), and the round is then
// built again with them in the background, quietly, and gets its free draft voice. The build is a process
// of its own, `node words-build.mjs <video folder> --round <round>`, so it outlives a restart of the
// server and never holds it up. The page asks how it stands until it is done.

const SELF = fileURLToPath(import.meta.url)
// A build that did not get there, as when the agent is halfway through writing a board, is tried again.
const AGAIN_MS = 4000
const building = new Map()

function wantBuild(videoDir, round) {
  const key = join(videoDir, round)
  const last = building.get(key)
  if (last && (last.runs || Date.now() - last.at < AGAIN_MS)) return
  const child = spawn(process.execPath, [SELF, videoDir, '--round', round], { cwd: videoDir, detached: true, stdio: 'ignore' })
  const now = { runs: true, at: Date.now() }
  building.set(key, now)
  for (const over of ['exit', 'error']) child.on(over, () => Object.assign(now, { runs: false, at: Date.now() }))
  child.unref()
}

// What a round page asks: { round } with nothing else to hear how its words stand; with what, the change
// changeWords takes; with undo, the edit to undo; with told, up to when the agent was sent the edits. The
// answer is { status, answer }, answer { round, at, building, making, edits, board }: at the round's
// newest edit, building until the round is built with it, making while its draft voice is read, and board,
// after both, what the build made of the words, for the page that is open; or { error } in words for the
// user.
export async function wordsAnswer(videoDir, ask) {
  try {
    let round = ask.round
    if (ask.what !== undefined) round = await whenWritten(() => changeWords(videoDir, ask))
    else if (ask.undo !== undefined) round = await whenWritten(() => undoWords(videoDir, String(ask.undo)))
    else if (ask.told !== undefined) toldWords(videoDir, Number(ask.told) || 0)
    const at = wordsAt(videoDir, round)
    const htmlFile = join(videoDir, `${round}.html`)
    const built = existsSync(htmlFile) ? readBuiltBoard(htmlFile) : null
    if (!built) return { status: 404, answer: { error: 'This round is not built.' } }
    const building = (built.words?.at ?? 0) < at
    if (building) wantBuild(videoDir, round)
    const making = !building && wantDrafts(videoDir, round, { built })
    return { status: 200, answer: { round, at, building, making, edits: wordsShown(videoDir, round), ...(building || making ? {} : { board: wordsOf(built) }) } }
  }
  catch (error) {
    if (!(error instanceof WordsRefusal)) throw error
    return { status: error.status, answer: { error: error.message } }
  }
}

// An agent writes a board file in a moment: one caught half written is read again before it is refused.
async function whenWritten(change) {
  for (let tries = 0; ; tries++) {
    try { return change() }
    catch (error) {
      if (error.status !== 503 || tries === 10) throw error
    }
    await new Promise(done => setTimeout(done, 150))
  }
}

if (process.argv[1] && resolve(process.argv[1]) === SELF) {
  const [folder, flag, round] = process.argv.slice(2)
  if (!folder || flag !== '--round' || !round) {
    console.error('Usage: node words-build.mjs <video folder> --round <round>\nThe studio runs this by itself after the user changes words.')
    process.exit(1)
  }
  await buildRound(join(resolve(folder), round), { quiet: true })
  wantDrafts(resolve(folder), round, { again: true })
}
