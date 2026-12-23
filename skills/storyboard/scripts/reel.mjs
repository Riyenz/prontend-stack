import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { basename, extname, join, relative, resolve, sep } from 'node:path'
import { jobEnded, jobSays, jobStarted } from '../../design-loop/scripts/agent-status.mjs'
import { getLink, publicLink, ReelRefusal } from './reel-link.mjs'
import { STUDY_SECONDS, studyVideo } from './reel-study.mjs'
import { nextReelId, REELS_DIR, UPLOADS_DIR, writeReel } from './reels.mjs'

// Studies a video the user likes, for three ideas in its shape: gets it from its public link, or takes
// the user's file, into reels/reel-<n>/, and measures it there. All on this Mac, and free. The studio
// server runs it for a link pasted or a video dropped in the Idea step; an agent runs it for a link given
// in chat. How far it is shows in the studio either way.
//
//   node reel.mjs <video folder> --link <address>
//   node reel.mjs <video folder> --file <video> [--name <its name>]
const args = process.argv.slice(2)
// --link=<address> takes any address, also one that starts with a dash.
const option = name => args.find(arg => arg.startsWith(`${name}=`))?.slice(name.length + 1) ?? (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const videoArg = args[0]?.startsWith('--') ? null : args[0]
const [link, given] = [option('--link'), option('--file')]
if (!videoArg || Boolean(link) === Boolean(given)) {
  console.error(`Usage: node ${process.argv[1]} <video folder> --link <address> | --file <video> [--name <its name>]`)
  process.exit(1)
}
const videoDir = resolve(process.cwd(), videoArg)
if (!existsSync(videoDir)) {
  console.error(`No such folder: ${videoDir}. Make it, with its brief.md, first.`)
  process.exit(1)
}

let url = null
try { url = link ? publicLink(link) : null }
catch (error) { fail(error.message) }
const file = given ? resolve(process.cwd(), given) : null
if (file && !existsSync(file)) fail(`No such file: ${file}`)

const id = nextReelId(videoDir)
const dir = join(videoDir, REELS_DIR, id)
mkdirSync(dir, { recursive: true })
const reel = { state: 'working', text: '', pid: process.pid, started: new Date().toISOString(), from: url ? { kind: 'link', url: url.href, site: url.hostname.replace(/^www\./, '') } : { kind: 'file', name: option('--name') ?? basename(file) } }
const job = randomUUID()
jobStarted(videoDir, { id: job, kind: 'reel' })
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => end('stopped', 'Stopped.'))

function say(text) {
  Object.assign(reel, { text })
  writeReel(dir, reel)
  jobSays(videoDir, job, text)
  console.log(text)
}

function fail(text) {
  console.error(text)
  process.exit(1)
}

// The study did not end well: its files go, and the record says why.
function end(state, text) {
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  writeReel(dir, { state, text, started: reel.started, from: reel.from })
  jobEnded(videoDir, job, { failed: true, text })
  fail(text)
}

try {
  let source
  let whole = null
  if (url) {
    say('Getting the video')
    const got = await getLink(url, dir, STUDY_SECONDS)
    source = got.file
    whole = got.seconds
  }
  else {
    say('Opening the video')
    source = `source${extname(file).toLowerCase() || '.mp4'}`
    // An upload moves in; a file of the user's own is copied, and stays where it was.
    if (file.startsWith(join(videoDir, UPLOADS_DIR) + sep)) renameSync(file, join(dir, source))
    else copyFileSync(file, join(dir, source))
  }
  const measured = await studyVideo(dir, source, { whole, say })
  if (!measured) throw new ReelRefusal(url ? 'That link has no video in it. Save the video on your phone and drop it here.' : 'That file has no video in it. Try another one.')
  rmSync(join(dir, '.page.json'), { force: true })
  writeReel(dir, { state: 'studied', text: null, started: reel.started, from: reel.from, source, ...measured })
  jobEnded(videoDir, job, { failed: false, text: 'Studied' })
  const where = relative(process.cwd(), dir) || '.'
  const { sound } = measured
  const talk = !sound.any ? 'no sound' : sound.speech === null ? 'sound, but no speech-to-text on this Mac to hear words with' : sound.speech ? `${measured.words.length} words, ${sound.wordsPerSecond} a second${sound.underTheWords ? ', music or other sound under them' : ''}` : 'music or other sound, no one talking'
  console.log(`${where}: ${measured.studied} s${measured.seconds > measured.studied ? ` of ${measured.seconds} s, the first part alone` : ''}, ${measured.pace.cuts} cuts, a shot about ${measured.pace.shot} s, ${talk}`)
  console.log(`Look at ${where}/opening.jpg and ${where}/sheet.jpg, read ${where}/reel.json, then write ${where}/learned.json`)
}
catch (error) {
  if (!(error instanceof ReelRefusal)) console.error(error)
  end('failed', error instanceof ReelRefusal ? error.message : 'This Mac could not study that video. Try another one.')
}
