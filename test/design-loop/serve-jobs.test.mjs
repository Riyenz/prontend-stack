// The studio server never cuts off a job by the way. On a copy of the skills whose film renderer is a
// fake that runs until the test ends it, with mock CLIs: while it renders, stop and a restart onto new
// code or another checkout change nothing, exit 1 and name the piece and the job, and a start with
// nothing to do still just says it runs; --wait goes on once no job runs, the one after the first
// included; --anyway stops the job, whose page is told. The same for a server from before it could say
// what it runs. studio.test.mjs runs it.
// Run: node test/design-loop/serve-jobs.test.mjs
import '../fake-env.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { studioSandbox } from './serve-mocks/studio-server.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const sandbox = await studioSandbox()
const skills = join(sandbox.root, 'copy/skills')
for (const name of ['design-loop/scripts', 'blockout/scripts']) cpSync(resolve(here, '../../skills', name), join(skills, name), { recursive: true })
const SERVE = join(skills, 'design-loop/scripts/serve.mjs')
// The fake renderer: it says it started, and ends once the file named after the quality is there.
const done = quality => join(sandbox.root, `done-${quality}`)
mkdirSync(join(skills, 'storyboard/scripts'), { recursive: true })
writeFileSync(join(skills, 'storyboard/scripts/render.mjs'), `import { existsSync } from 'node:fs'
const quality = process.argv[process.argv.indexOf('--quality') + 1]
console.log(JSON.stringify({ type: 'status', text: 'Drawing frame 1' }))
setInterval(() => {
  if (!existsSync(${JSON.stringify(join(sandbox.root, 'done-'))} + quality)) return
  console.log(JSON.stringify({ type: 'result', result: { file: 'film-' + quality + '.mp4' } }))
  process.exit(0)
}, 50)
`)

const repo = join(sandbox.root, 'garden')
const lab = join(repo, '.storyboard/spring')
mkdirSync(lab, { recursive: true })
writeFileSync(join(lab, 'round-1.html'), '<html></html>')
writeFileSync(join(lab, 'rounds.js'), 'designLabRounds({"latest":"round-1.html","rounds":[]})\n')
mkdirSync(sandbox.cache, { recursive: true })
const { labId } = await import(join(skills, 'design-loop/scripts/labs.mjs'))
const id = labId(lab)
writeFileSync(join(sandbox.cache, 'labs.json'), JSON.stringify({ labs: { [id]: { dir: lab, repo, folder: '.storyboard/spring', built: new Date().toISOString() } } }))

const serve = (...args) => sandbox.serve(args, sandbox.env, { script: SERVE })
// A command that runs on beside the test: { said(), ended }, ended its exit code.
function later(...args) {
  const child = spawn(process.execPath, [SERVE, ...args], { env: sandbox.env })
  let out = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { out += chunk })
  return { said: () => out, ended: new Promise(end => child.on('close', end)) }
}
const until = async (test, what) => {
  for (const started = Date.now(); !(await test());) {
    assert.ok(Date.now() - started < 15000, `waited too long: ${what}`)
    await new Promise(next => setTimeout(next, 50))
  }
}
const base = () => `http://127.0.0.1:${sandbox.port}/${sandbox.token()}`
const jobs = async () => (await (await fetch(`${base()}/health`)).json()).jobs
// A press of Render the film: its page's answer, all of it, once it ends.
async function render(quality) {
  rmSync(done(quality), { force: true })
  const response = await fetch(`${base()}/${id}/api/render`, { method: 'POST', body: JSON.stringify({ round: 'round-1', variant: 'A-pots', quality, pictures: {} }) })
  assert.equal(response.status, 200)
  return response.text()
}
const finish = quality => writeFileSync(done(quality), '')
const alive = (pid) => {
  try { return process.kill(pid, 0) }
  catch { return false }
}
const newCode = () => appendFileSync(join(skills, 'design-loop/scripts/labs.mjs'), '// changed\n')

const first = serve('start')
assert.equal(first.code, 0, first.err)
const pid = sandbox.pid()

// ---- Refused.
let answer = render('draft')
await until(async () => (await jobs()).length === 1, 'the render')
assert.equal(serve('start').code, 0, 'a start with nothing to do touches nothing, so it is not refused')
newCode()
for (const [command, words] of [['start', 'Not restarted'], ['stop', 'Not stopped']]) {
  const refused = serve(command)
  assert.equal(refused.code, 1)
  assert.match(refused.err, new RegExp(`^${words}: the studio server is running a job, which a (?:stop|restart) would cut off\\.\\n  \\.storyboard/spring in ${repo}: rendering the film \\(round-1, A-pots\\), for \\d+ s so far\\n`))
  assert.ok(refused.err.includes(`${command} --wait\n`) && refused.err.includes(`only when the user says so: node ${SERVE} ${command} --anyway`))
}
assert.deepEqual([sandbox.pid(), alive(pid), existsSync(sandbox.plist), (await jobs()).length], [pid, true, true, 1], 'the server, its launchd job and the render go on')
for (const args of [['start', '--force'], ['stop', '--wait', '--anyway'], ['status', '--wait']]) assert.match(serve(...args).err, /^Usage:/, args.join(' '))
console.log('ok  while a film renders, stop and a restart change nothing, exit 1 and name the piece, the job and how to wait; a start with nothing to do still answers')

// ---- Waits: past the first job, for one that starts as it ends.
const waiting = later('start', '--wait')
await until(() => waiting.said().includes('Waiting for a job to end:'), 'the wait')
const second = render('final')
await until(() => waiting.said().includes('Waiting for 2 jobs to end:'), 'both jobs named')
finish('draft')
assert.match(await answer, /"type":"result"/, 'the first film was made whole')
await new Promise(next => setTimeout(next, 1500))
assert.equal(sandbox.pid(), pid, 'it still waits for the second')
finish('final')
assert.match(await second, /"type":"result"/, 'and the second')
assert.equal(await waiting.ended, 0, waiting.said())
assert.match(waiting.said(), /No job runs now\.\nRestarted the studio server on the new code/)
assert.ok(!alive(pid) && sandbox.pid() !== pid && alive(sandbox.pid()))
console.log('ok  start --wait lets every job end whole, one that started meanwhile too, then restarts on the new code')

// ---- A server from before it could say what it runs: the lab's status.js says it.
answer = render('draft')
await until(async () => (await jobs()).length === 1, 'the third render')
const old = readFileSync(SERVE, 'utf8')
await sandbox.serve(['stop', '--anyway'], sandbox.env, { script: SERVE })
assert.match(await answer, /"stopped":true/)
const before = old.replace(/\{ pid: process\.pid, jobs: .+ \}\)$/m, '{ pid: process.pid })')
assert.notEqual(before, old, 'the server without its jobs')
writeFileSync(SERVE, before)
assert.equal(serve('start').code, 0)
writeFileSync(SERVE, old)
answer = render('draft')
await until(() => /"state":"running"/.test(readFileSync(join(lab, 'status.js'), 'utf8')), 'the render in status.js')
const oldPid = sandbox.pid()
const refused = serve('start')
assert.deepEqual([refused.code, sandbox.pid()], [1, oldPid])
assert.match(refused.err, /\.storyboard\/spring in .*: rendering the film \(round-1, A-pots\)/)
console.log('ok  the same with a server started before this one\'s code')

// ---- Forced, and with nothing running.
const forced = serve('start', '--anyway')
assert.equal(forced.code, 0, forced.err)
assert.match(await answer, /"stopped":true/, 'the page is told, so it offers Try again')
assert.ok(!alive(oldPid) && alive(sandbox.pid()))
assert.deepEqual(await jobs(), [])
newCode()
assert.equal(serve('start').code, 0, 'no job, no question')
const stopped = serve('stop')
assert.deepEqual([stopped.code, stopped.out.trim(), existsSync(sandbox.plist)], [0, 'Stopped the studio server.', false])
assert.equal(serve('stop', '--wait').code, 0, 'nor with no server')
console.log('ok  --anyway cuts the job off and its page is told; with no job, stop and start just go on')
