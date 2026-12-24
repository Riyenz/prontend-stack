import { join, relative } from 'node:path'
import { buildRound, readBuiltBoard } from './build.mjs'
import { startJob } from './job.mjs'
import { readClipUse, writeClipPicks } from './media.mjs'
import { KIND_NAMES, KINDS, readTold, readToldFile, setTold, undoTold } from './told.mjs'

// How the video is told, chosen by the user (told.mjs): voice-over, ugc or drama, kept over what brief.md says, and
// the round built again with it. It costs nothing, and makes and deletes nothing: a clip that no longer fits stays
// in the list, and plays again when it is changed back. --pick keeps the kind an idea was used with, when the user
// did not touch it. --undo goes back to the one before. --look changes nothing: it says what each other kind would do
// to the round as it stands.

const job = startJob(`Usage: node told-as.mjs <video folder> --round <n|concepts> --as ${KINDS.join('|')} [--pick] [--json]
       node told-as.mjs <video folder> --round <n|concepts> --undo | --look [--json]
  e.g. node told-as.mjs .storyboard/acme-demo --round 2 --as drama`, { as: { type: 'string' }, pick: { type: 'boolean' }, undo: { type: 'boolean' }, look: { type: 'boolean' } })
const { options, videoDir, round, say, fail } = job
const htmlFile = join(videoDir, `${round}.html`)
const built = readBuiltBoard(htmlFile)
if (!built) fail(`No built storyboard round at ${relative(process.cwd(), htmlFile)}. Build it with round.mjs first.`)
if (!options.look) {
  if (!options.undo && !KINDS.includes(options.as)) fail(`Say how the video is told with --as: ${KINDS.join(', ')}.`)
  // The clips picked now, and those that play with no pick.
  const clips = { ...Object.fromEntries(Object.values(built.shots).filter(shot => shot.clipChosen).map(shot => [shot.id, shot.clipChosen])), ...readClipUse(videoDir) }
  const changed = options.undo ? undoTold(videoDir, { clips }) : setTold(videoDir, options.as, { by: options.pick ? 'pick' : 'user', clips })
  if (options.undo && !changed) fail('There is nothing to undo here.')
  // What played when it was last told this way plays again.
  const before = changed ? readToldFile(videoDir).chosen[readTold(videoDir).as ?? 'none'] : null
  if (before && Object.keys(before).length) await writeClipPicks(videoDir, before)
  if (changed) await buildRound(join(videoDir, round), { quiet: true })
}
const told = readBuiltBoard(htmlFile).told ?? null
if (!options.json) console.log(`Told as: ${KIND_NAMES[readTold(videoDir).as] ?? 'not said'}`)
say('done', { files: [], told })
