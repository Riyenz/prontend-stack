import { spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readBytes } from './notes-media.mjs'
import { addPiece, dropUpload, PIECE_BYTES, startUpload, takeUpload, UploadRefusal } from './upload.mjs'

// The studio server's side of « Start from a video you like », in a storyboard's Idea step.
//
//   POST upload                { name, size } starts an upload
//   POST upload/<id>.<offset>  the piece of it that goes there, as bytes (upload.mjs)
//   POST reel                  { link } or { upload } studies it with the storyboard skill's reel.mjs,
//                              { stop: true } ends the study, { look: true } asks alone.
//                              The answer is the newest reel as the studio shows it, or null
//
// The study belongs to the server, not to the page that asked: a phone that goes to sleep changes
// nothing. When it is done, the agent gets a message to write down what makes the video work.
const REEL_SCRIPT = fileURLToPath(new URL('../../storyboard/scripts/reel.mjs', import.meta.url))
const REELS = new URL('../../storyboard/scripts/reels.mjs', import.meta.url)
const studies = new Map()

// The reel's reader as it is on disk now, as jobs.mjs is read.
const reelsNow = () => import(`${REELS.href}?v=${statSync(fileURLToPath(REELS)).mtimeMs}`)

export async function uploadRoute(request, reply, lab, piece) {
  const json = (status, value) => reply(status, JSON.stringify(value), 'application/json')
  const bytes = await readBytes(request, PIECE_BYTES)
  try {
    if (!piece) {
      let ask = null
      try { ask = JSON.parse(bytes.toString('utf8')) }
      catch {}
      return json(200, startUpload(lab.dir, ask ?? {}))
    }
    const [, id, at] = /^([0-9a-f]{24})\.(\d{1,12})$/.exec(piece) ?? []
    return id ? json(200, addPiece(lab.dir, id, Number(at), bytes)) : reply(404, 'not found')
  }
  catch (error) {
    if (!(error instanceof UploadRefusal)) throw error
    return json(error.status, { error: error.message })
  }
}

// notify(text) queues a message for the lab's agent.
export async function reelRoute(request, reply, lab, notify) {
  const json = (status, value) => reply(status, JSON.stringify(value), 'application/json')
  if (!existsSync(REEL_SCRIPT)) return reply(404, 'not found')
  let ask = null
  try { ask = JSON.parse((await readBytes(request, 8192)).toString('utf8')) }
  catch {}
  if (!ask || typeof ask !== 'object') return reply(400, 'bad request')
  const { reelShown } = await reelsNow()
  const study = studies.get(lab.id)
  if (ask.stop) {
    study?.child.kill('SIGTERM')
    await study?.ended
  }
  else if (!ask.look) {
    if (study) return json(409, { error: 'A video is being studied already. Stop it first.' })
    let args
    if (typeof ask.link === 'string' && ask.link.trim() && ask.link.length <= 2000) args = [`--link=${ask.link.trim()}`]
    else if (typeof ask.upload === 'string') {
      const upload = takeUpload(lab.dir, ask.upload)
      if (!upload) return json(404, { error: 'That upload is gone. Choose the video again.' })
      args = [`--file=${upload.path}`, `--name=${upload.name}`]
    }
    else return json(400, { error: 'Paste the link of a video.' })
    const refused = await startStudy(lab, args, notify, () => ask.upload && dropUpload(lab.dir, ask.upload))
    if (refused) return json(400, { error: refused })
  }
  return json(200, { reel: reelShown(lab.dir) })
}

// Starts reel.mjs, and answers once it has its record on disk: null, or why it would not start.
function startStudy(lab, args, notify, after) {
  const child = spawn(process.execPath, [REEL_SCRIPT, lab.dir, ...args], { cwd: lab.repo, stdio: ['ignore', 'pipe', 'pipe'] })
  let errors = ''
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk) => { errors = (errors + chunk).slice(-1000) })
  return new Promise((started) => {
    const ended = new Promise((done) => {
      child.on('close', async (code) => {
        studies.delete(lab.id)
        after()
        started(code ? errors.trim().split('\n').at(-1) || 'The study did not start.' : null)
        done()
        if (code) return
        const { newestReel } = await reelsNow()
        await notify(studiedMessage(lab, newestReel(lab.dir)))
      })
    })
    studies.set(lab.id, { child, ended, job: { folder: lab.folder, repo: lab.repo, kind: 'reel', started: Date.now() } })
    child.stdout.once('data', () => started(null))
    child.stdout.resume()
  })
}

function studiedMessage(lab, reel) {
  const folder = `${lab.folder}/reels/${reel.id}`
  return [
    'A video to start from, from the storyboard studio.',
    '',
    `Video folder: ${lab.folder}`,
    `Round: concepts (${lab.folder}/concepts.html)`,
    `Video the user likes: ${folder}`,
    '',
    `Next: use the storyboard skill, Start from a video the user likes. ${basename(folder)} is measured: look at opening.jpg and sheet.jpg in it, read reel.json, and write learned.json there. Then build and check concepts again, and stop: make no new ideas yet. The user first picks in the studio what to keep.`,
    '',
  ].join('\n')
}

// The studies running now, as serve.mjs says its jobs before a stop or a restart.
export const studiesRunning = () => [...studies.values()].map(study => study.job)

// The server stops: so do its studies, and their records say so.
export const stopStudies = () => Promise.race([Promise.all([...studies.values()].map(({ child, ended }) => { child.kill('SIGTERM'); return ended })), new Promise(done => setTimeout(done, 1000))])
