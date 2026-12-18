// The studio server, serve.mjs, which serves Prontend Studio to a phone over Tailscale. With mock
// tailscale, orca, security and launchctl CLIs and a mock Atlas Cloud, never the real ones, it checks:
// start refuses without Tailscale, and Tailscale is only read; start installs a LaunchAgent whose
// plist runs this node and serve.mjs with RunAtLoad and KeepAlive, the PATH to the CLIs and no token or
// key, and launchd runs it; a server from before launchd, or a job of another checkout, gives way; a
// server whose code changed on disk since it started is started again by launchd, and start says so; the
// server listens on the Tailscale address and 127.0.0.1 alone; a wrong or missing token gets 404 on a
// page and on the API; another origin, a file:// page and another Host are refused, and no answer
// carries a CORS header; the Atlas Cloud key is saved and removed from a page on 127.0.0.1, through
// security on stdin, and refused over Tailscale whatever the Host, the key in no answer, log, URL or
// file; Wake the agent: a bot's Orca link is saved and removed from the Mac alone, in the Keychain as
// hex on stdin, tested from anywhere, and never in an answer, a page, a log or a file; Generate runs on
// the Mac with the Keychain's key and its image is served; Send with an agent waiting goes to its
// inbox.mjs, with none to the bot's Orca link, a fake webhook, with the body Orca reads, of kind note or
// ready-to-post, the lab's folder and repo and the chat a build recorded, and back to the page, saying
// why, when the bot has no link or its link answers 500, hangs or is not there; the recipient comes from
// config.json, and with no bot and no orca the message comes back to the page; a served tab follows a new round
// over HTTP, and on 127.0.0.1 its Atlas Cloud card removes and saves the key; at login before Tailscale is up the server waits, says so once, and serves once it is up;
// and stop stops it and removes the plist. For a round opened from its file on this Mac: start writes the
// lab's studio.js with the port and a key for that lab, and the file route answers it on 127.0.0.1 alone,
// with Origin null and that key, its status, Send and Wake the agent; a lab an Orca bot built sends to that bot, never
// to config.json's; and open opens the latest round from the server, or says to open the file. studio.test.mjs runs it after pick.test.mjs.
// Run: node test/design-loop/serve.test.mjs
import '../fake-env.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { fileKey } from '../../skills/design-loop/scripts/labs.mjs'
import { MOCK_KEY, startAtlasMock } from '../blockout/atlas-mock.mjs'
import { freePort, SERVE, studioSandbox, TAILSCALE_IP, TAILSCALE_NAME } from './serve-mocks/studio-server.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const sandbox = await studioSandbox()
const { env, port } = sandbox
assert.ok(env.PRONTEND_LAUNCHCTL.startsWith(sandbox.root) && env.PRONTEND_LAUNCH_AGENTS.startsWith(sandbox.root), 'launchctl and the LaunchAgents folder are the sandbox\'s')
const DOMAIN = `gui/${process.getuid()}`
const alive = (pid) => {
  try { return process.kill(pid, 0) }
  catch { return false }
}
const sleep = ms => new Promise(done => setTimeout(done, ms))
async function waitFor(test, what, ms = 8000) {
  for (const started = Date.now(); !(await test());) {
    assert.ok(Date.now() - started < ms, what)
    await sleep(50)
  }
}
const repo = join(sandbox.root, 'repo')
const labDir = join(repo, '.blockout/post')
mkdirSync(labDir, { recursive: true })
cpSync(join(here, '../blockout/round-1'), join(labDir, 'round-1'), { recursive: true })
writeFileSync(join(labDir, 'brief.md'), '# Clock-in post\n\nOutput: 1080x1350, 1080x1920\n\nMedium: SVG\n\nStyle: A flat vector illustration for a feed post.\n')
const build = round => execFileSync(process.execPath, [join(skills, 'blockout/scripts/round.mjs'), `.blockout/post/${round}`], { cwd: repo, env, encoding: 'utf8' })
build('round-1')
const labs = JSON.parse(readFileSync(join(sandbox.cache, 'labs.json'), 'utf8')).labs
const [labId] = Object.keys(labs)
assert.deepEqual(labs[labId], { dir: labDir, repo, folder: '.blockout/post', built: labs[labId].built }, 'round.mjs registers the lab, its repo and its folder in the cache')
assert.match(labId, /^post-[0-9a-f]{6}$/)
console.log(`ok  a round build registers its lab in labs.json: ${labId}`)

// ---- start refuses without Tailscale, with one line on how to fix it, and only reads Tailscale.
const refusals = [
  [{ PRONTEND_TAILSCALE: join(sandbox.root, 'no-tailscale-here') }, 'Tailscale is not installed. Install Tailscale from https://tailscale.com/download, sign in, then run start again.'],
  [{ MOCK_TAILSCALE: 'stopped' }, 'Tailscale is not up. Open Tailscale on this Mac and sign in, then run start again.'],
  [{ MOCK_TAILSCALE: 'lan' }, 'Tailscale gave no 100.x address (192.168.1.20). Open Tailscale on this Mac and sign in, then run start again.'],
]
for (const [extra, message] of refusals) {
  const result = sandbox.serve(['start'], extra)
  assert.deepEqual([result.code, result.err, result.out], [1, `${message}\n`, ''], JSON.stringify(extra))
}
assert.equal(existsSync(join(sandbox.cache, 'serve.pid')), false, 'no pid file after a refusal')
assert.deepEqual([existsSync(sandbox.plist), sandbox.job()], [false, null], 'no plist and no launchd job after a refusal')
assert.deepEqual(sandbox.listened(), [], 'nothing listened')
const notRunning = sandbox.serve(['status'])
assert.deepEqual([notRunning.code, notRunning.out.split(':')[0]], [1, 'The studio server is not running. Start it with'])
console.log('ok  start refuses with no Tailscale, Tailscale stopped, or no 100.x address, each in one line; status says it is not running')

// ---- start: in the background, on the Tailscale address and loopback only.
const mock = await startAtlasMock({ output: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') })
// The key and the agent's identity are in start's environment: neither may reach the plist or the server.
const serverEnv = { ATLASCLOUD_API_BASE: mock.base, ATLASCLOUD_POLL_MS: '20', PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, PRONTEND_WAKE_TIMEOUT_MS: '1000', ORCA_AGENT_SESSION_ID: 'session-of-the-agent-that-started-it', ORCA_TERMINAL_HANDLE: 'term_test' }
const started = sandbox.serve(['start'], serverEnv)
assert.equal(started.code, 0, started.err + started.out)
const token = sandbox.token()

// ---- The LaunchAgent: this node and serve.mjs, kept alive, the CLIs' folders on PATH, nothing secret.
const plist = sandbox.plistJson()
assert.deepEqual({ ...plist, EnvironmentVariables: undefined }, {
  Label: 'dev.prontend.studio',
  ProgramArguments: [process.execPath, SERVE, 'run'],
  RunAtLoad: true,
  KeepAlive: true,
  StandardOutPath: join(sandbox.cache, 'serve.log'),
  StandardErrorPath: join(sandbox.cache, 'serve.log'),
  EnvironmentVariables: undefined,
}, 'the plist runs this node and serve.mjs run at load and keeps it alive, its output in serve.log')
const { PATH, ...settings } = plist.EnvironmentVariables
assert.deepEqual(settings, { ORCA_CLI_COMMAND: env.ORCA_CLI_COMMAND, PRONTEND_CACHE: env.PRONTEND_CACHE, PRONTEND_PORT: env.PRONTEND_PORT, PRONTEND_TAILSCALE: env.PRONTEND_TAILSCALE }, 'the plist carries the orca CLI and the server\'s settings, nothing else')
const folders = PATH.split(':')
for (const folder of [dirname(env.PRONTEND_TAILSCALE), dirname(env.ORCA_CLI_COMMAND), dirname(process.execPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin']) assert.ok(folders.includes(folder), `PATH has ${folder}: ${PATH}`)
assert.ok(folders.indexOf(dirname(env.PRONTEND_TAILSCALE)) < folders.indexOf('/usr/bin'), 'the CLIs found at start come before the system\'s')
for (const secret of [token, MOCK_KEY, 'ATLASCLOUD', 'session-of-the-agent-that-started-it', 'term_test']) assert.ok(!sandbox.plistText().includes(secret), `the plist holds no ${secret === token ? 'token' : secret}`)
assert.deepEqual(sandbox.launchdRuns().find(args => args[0] === 'bootstrap'), ['bootstrap', DOMAIN, sandbox.plist], 'start bootstraps the plist into the user\'s gui domain')
assert.equal(sandbox.job().pid, sandbox.pid(), 'the server is launchd\'s job')
assert.ok(started.out.includes(' launchd keeps it running, and starts it at login, until stop. Phone links:'), started.out)
console.log(`ok  start installs ${sandbox.plist.slice(sandbox.root.length + 1)}: this node and serve.mjs run, RunAtLoad and KeepAlive, PATH to the CLIs, no token or key, loaded with launchctl bootstrap ${DOMAIN}`)
assert.match(token, /^[\w-]{43}$/, 'a 32-byte token')
const link = `http://${TAILSCALE_NAME}:${port}/${token}/${labId}/round-1.html`
assert.ok(started.out.includes(`\n    ${link}\n`), `start prints the phone link, by MagicDNS name:\n${started.out}`)
assert.ok(started.out.startsWith(`The studio server is running (pid ${sandbox.pid()}) on ${TAILSCALE_IP}:${port} and 127.0.0.1:${port}`), started.out)
assert.deepEqual([statSync(join(sandbox.cache, 'token')).mode & 0o777, statSync(sandbox.cache).mode & 0o777], [0o600, 0o700], 'the token is mode 600, in a folder only this user reads')
assert.deepEqual(sandbox.listened().sort(), ['100.100.100.100', '127.0.0.1'], 'serve.mjs asked to listen on the Tailscale address and 127.0.0.1, nothing else')
// The listen hook moves the mock's 100.100.100.100 to ::1, as this Mac has no Tailscale address.
const sockets = execFileSync('lsof', ['-nP', '-a', '-p', String(sandbox.pid()), '-iTCP', '-sTCP:LISTEN'], { encoding: 'utf8' }).trim().split('\n').slice(1).map(line => line.split(/\s+/).at(-2)).sort()
assert.deepEqual(sockets, [`127.0.0.1:${port}`, `[::1]:${port}`], `the process listens on those two sockets only, no 0.0.0.0 or LAN address: ${sockets}`)
assert.ok(sandbox.tailscaleRuns().every(args => ['ip -4', 'status --json'].includes(args.join(' '))), `Tailscale is only read: ${JSON.stringify(sandbox.tailscaleRuns())}`)
const pid = sandbox.pid()
const bootstraps = () => sandbox.launchdRuns().filter(args => args[0] === 'bootstrap').length
assert.equal(sandbox.serve(['start'], serverEnv).code, 0)
assert.deepEqual([sandbox.pid(), bootstraps()], [pid, 1], 'a second start keeps the running server and its job')
const oneLab = sandbox.serve(['status', '.blockout/post'], {}, { cwd: repo })
assert.deepEqual([oneLab.code, oneLab.out], [0, `${link}\n`], 'status <lab folder> prints that lab\'s phone link alone')
const noLab = sandbox.serve(['status', '.blockout/nothing'], {}, { cwd: repo })
assert.deepEqual([noLab.code, noLab.out], [1, 'No round of .blockout/nothing is served yet: build one with round.mjs first.\n'])
console.log(`ok  start runs it in the background on ${TAILSCALE_IP} and 127.0.0.1 only, prints the phone link and is safe to run again; Tailscale is only read\n    ${link.replace(token, '<token>')}`)

// ---- studio.js: what a round opened from its file needs to reach the server when no inbox.mjs answers.
const labKey = fileKey(token, labId)
assert.equal(readFileSync(join(labDir, 'studio.js'), 'utf8'), `designLabStudio(${JSON.stringify({ port, lab: labId, key: labKey })})\n`)
assert.equal(statSync(join(labDir, 'studio.js')).mode & 0o777, 0o600, 'studio.js is for this user alone')
assert.ok(!readFileSync(join(labDir, 'studio.js'), 'utf8').includes(token), 'studio.js holds the lab\'s key, never the token')
console.log('ok  start writes each lab\'s studio.js: the port, the lab and a key for that lab alone, mode 600')

// ---- Another checkout's start rewrites the plist, and the server moves to it; this one's moves it back.
const moved = join(sandbox.root, 'moved/skills/design-loop/scripts')
mkdirSync(moved, { recursive: true })
for (const name of ['serve.mjs', 'jobs.mjs', 'agent-status.mjs', 'labs.mjs', 'notes-media.mjs', 'chromium.mjs', 'wake.mjs']) cpSync(join(skills, 'design-loop/scripts', name), join(moved, name))
const fromMoved = sandbox.serve(['start'], serverEnv, { script: join(moved, 'serve.mjs') })
assert.equal(fromMoved.code, 0, fromMoved.err + fromMoved.out)
assert.deepEqual(sandbox.plistJson().ProgramArguments, [process.execPath, join(moved, 'serve.mjs'), 'run'], 'the plist runs the other checkout\'s serve.mjs')
assert.ok(!alive(pid) && sandbox.pid() !== pid && sandbox.job().pid === sandbox.pid(), 'the old server stopped and launchd runs the new one')
assert.deepEqual(sandbox.launchdRuns().map(args => args[0]).filter(name => name !== 'print').slice(-2), ['bootout', 'bootstrap'], 'the old job was booted out before the new plist was loaded')
console.log('ok  start from another checkout rewrites the plist and restarts the job there')

// ---- New code, as a merge brings: start has launchd start the server again on it, and says so.
const RESTARTED = 'Restarted the studio server on the new code: its code changed since it started.'
const servedCode = () => JSON.parse(readFileSync(join(sandbox.cache, 'serve.json'), 'utf8')).code
const movedStart = () => sandbox.serve(['start'], serverEnv, { script: join(moved, 'serve.mjs') })
const onOldCode = sandbox.pid()
const oldCode = servedCode()
assert.match(oldCode, /^[0-9a-f]{16}$/, 'serve.json holds the hash of the code the server started with')
const unchanged = movedStart()
assert.deepEqual([unchanged.code, sandbox.pid(), unchanged.out.includes(RESTARTED)], [0, onOldCode, false], 'with the same code, start keeps the server')
writeFileSync(join(moved, 'labs.mjs'), `${readFileSync(join(moved, 'labs.mjs'), 'utf8')}// A change to a file serve.mjs imports.\n`)
const renewed = movedStart()
assert.equal(renewed.code, 0, renewed.err + renewed.out)
assert.equal(renewed.out.split('\n')[0], RESTARTED, 'start says so in one line, then the status')
assert.ok(renewed.out.split('\n')[1].startsWith(`The studio server is running (pid ${sandbox.pid()})`), renewed.out)
assert.ok(!alive(onOldCode) && sandbox.job().pid === sandbox.pid() && servedCode() !== oldCode, 'the server on the old code stopped, and launchd runs one on the new code')
assert.deepEqual(sandbox.launchdRuns().map(args => args[0]).filter(name => name !== 'print').slice(-2), ['bootout', 'bootstrap'], 'through launchd: the job was booted out and loaded again')
const settled = movedStart()
assert.deepEqual([settled.code, settled.out.includes(RESTARTED)], [0, false], 'and the next start keeps it')
assert.equal(sandbox.serve(['start'], serverEnv).code, 0)
assert.equal(sandbox.plistJson().ProgramArguments[1], SERVE)
// A server from before start compared code has no hash in serve.json: start renews it too.
const beforeHash = sandbox.pid()
const oldState = JSON.parse(readFileSync(join(sandbox.cache, 'serve.json'), 'utf8'))
delete oldState.code
writeFileSync(join(sandbox.cache, 'serve.json'), JSON.stringify(oldState))
const fromOld = sandbox.serve(['start'], serverEnv)
assert.deepEqual([fromOld.code, fromOld.out.split('\n')[0]], [0, RESTARTED], fromOld.err + fromOld.out)
assert.ok(!alive(beforeHash) && sandbox.job().pid === sandbox.pid())
console.log(`ok  start compares the code on disk with the server's: on a change to a file serve.mjs imports, or with no hash from an older server, launchd starts it again and start prints\n    ${RESTARTED}`)

// ---- A server started before launchd ran it, as start did before, gives way to launchd's.
sandbox.serve(['stop'])
// Through sh, so the server's parent is gone, as it was, and no zombie of it waits on this test.
const detached = Number(execFileSync('/bin/sh', ['-c', `"${process.execPath}" "${SERVE}" run >/dev/null 2>&1 & echo $!`], { env, encoding: 'utf8' }))
await waitFor(() => existsSync(join(sandbox.cache, 'serve.json')) && sandbox.pid() === detached && sandbox.serve(['status']).code === 0, 'the detached server never served')
assert.ok(sandbox.serve(['status']).out.includes(' launchd does not run it, so it stops when the session that started it ends'), 'status says launchd does not run it')
assert.equal(sandbox.serve(['start'], serverEnv).code, 0)
assert.ok(!alive(detached) && sandbox.job().pid === sandbox.pid(), 'start stopped it, and launchd runs the server')
console.log('ok  a server from before launchd gives way to launchd\'s at start')

// ---- Requests. host is 127.0.0.1, or ::1 for the stand-in Tailscale socket.
function ask(path, { method = 'GET', headers = {}, body, host = '127.0.0.1' } = {}) {
  return new Promise((done, fail) => {
    const sending = request({ host, port, path, method, agent: false, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (response) => {
      const chunks = []
      response.on('data', chunk => chunks.push(chunk))
      response.on('end', () => done({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString('utf8') }))
    })
    sending.on('error', fail)
    sending.end(body)
  })
}
const same = { Origin: `http://127.0.0.1:${port}` }
const post = (path, json, headers = same) => ask(path, { method: 'POST', headers: { 'Content-Type': 'text/plain', ...headers }, body: JSON.stringify(json) })
const at = path => `/${token}/${labId}/${path}`
const answers = []
const keep = async answer => answers.push(await answer) && answers.at(-1)

const page = await keep(ask(at('round-1.html')))
assert.deepEqual([page.status, page.headers['content-type'], page.headers['referrer-policy'], page.headers['cache-control']], [200, 'text/html; charset=utf-8', 'no-referrer', 'no-store'])
assert.ok(page.body.includes('<title>post · round-1 · Prontend Studio</title>'))
assert.equal((await keep(ask(at('round-1.html'), { host: '::1', headers: { Host: `${TAILSCALE_NAME}:${port}` } }))).status, 200, 'the phone link\'s host works on the Tailscale socket')
assert.equal((await keep(ask(at('round-1.html'), { host: '::1', headers: { Host: `${TAILSCALE_IP}:${port}` } }))).status, 200, 'and the Tailscale address')
assert.equal((await keep(ask(`/${token}/`))).headers.location, `/${token}/${labId}/round-1.html`, 'the token alone opens the newest lab\'s latest round')
const wrong = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')
for (const path of [`/${wrong}/${labId}/round-1.html`, `/${labId}/round-1.html`, `/${token.slice(0, 20)}/${labId}/round-1.html`, `/${wrong}/${labId}/rounds.js`, `/${wrong}/${labId}/inbox.js`, '/', `/${wrong}/`]) {
  assert.equal((await keep(ask(path))).status, 404, `a page with a wrong or missing token: ${path.replace(token, '<token>')}`)
}
for (const path of [`/${wrong}/${labId}/api/notes`, `/${labId}/api/notes`, `/${wrong}/${labId}/api/generate`, `/${wrong}/${labId}/api/atlas/key`]) {
  assert.equal((await keep(post(path, { round: 'round-1', text: 'Pin 1: injected' }))).status, 404, `the API with a wrong or missing token: ${path}`)
}
for (const path of ['brief.md', 'round-1/A-stack--1080x1350.svg', '..%2Fpost%2Fbrief.md', '%2E%2E/%2E%2E/repo', '.inbox.js.tmp', 'notes/x.md', 'generated/x.json', 'motion/.secret.js', 'motion/..%2Fbrief.md', 'motion/notes.md', 'motion']) {
  assert.equal((await keep(ask(at(path)))).status, 404, `only round pages, rounds.js, inbox.js, media and motion graphics are served: ${path}`)
}
// A storyboard's motion graphics load their kit, GSAP and fonts from motion/, at any depth.
mkdirSync(join(labDir, 'motion/kit/fonts'), { recursive: true })
writeFileSync(join(labDir, 'motion/logo.html'), '<!doctype html><div data-composition-id="logo"></div>')
writeFileSync(join(labDir, 'motion/kit/engine.css'), 'body { margin: 0; }')
writeFileSync(join(labDir, 'motion/kit/fonts/sans.woff2'), 'woff2')
writeFileSync(join(labDir, 'motion/notes.md'), 'not served')
for (const [path, type] of [['motion/logo.html', 'text/html; charset=utf-8'], ['motion/kit/engine.css', 'text/css; charset=utf-8'], ['motion/kit/fonts/sans.woff2', 'font/woff2']]) {
  const answer = await keep(ask(at(path)))
  assert.deepEqual([answer.status, answer.headers['content-type']], [200, type], path)
}
assert.equal(sandbox.wakeCalls().length, 0, 'no wrong-token request woke a bot')
console.log('ok  a wrong or missing token gets 404, on a page, rounds.js, inbox.js and the API; nothing but round pages, rounds.js, inbox.js, media and motion/ is served')

// A composition elsewhere in the project, as a kit's film-long one, is served from where it is, under
// project/, with what it loads: its own folder, the brief's Motion kit and Motion assets folders, and
// nothing else of the project, no dotfile and nothing a link leads out to.
const projectDir = join(labDir, '..')
const briefBefore = readFileSync(join(labDir, 'brief.md'), 'utf8')
writeFileSync(join(labDir, 'brief.md'), `${briefBefore}\nMotion kit: kits/demo\nMotion assets: shared/fonts\n`)
writeFileSync(join(labDir, 'round-1/A-reel.board.json'), JSON.stringify({ shots: [{ id: 'one', kind: 'motion', duration: 2, action: 'A.', composition: { file: 'videos/reel/index.html', id: 'main', from: 0, to: 2 } }] }))
for (const [path, text] of [['videos/reel/index.html', '<!doctype html><div data-composition-id="main"></div>'], ['videos/reel/kit/engine.js', '1'], ['videos/reel/.hidden.js', 'no'], ['videos/reel/kit/.cache/x.js', 'no'], ['videos/secret.js', 'no'], ['kits/demo/ui.js', '1'], ['shared/fonts/sans.woff2', 'woff2'], ['shared/notes.js', 'no']]) {
  mkdirSync(dirname(join(projectDir, path)), { recursive: true })
  writeFileSync(join(projectDir, path), text)
}
symlinkSync(join(projectDir, 'videos/secret.js'), join(projectDir, 'videos/reel/kit/linked.js'))
for (const path of ['videos/reel/index.html', 'videos/reel/kit/engine.js', 'kits/demo/ui.js', 'shared/fonts/sans.woff2']) {
  assert.equal((await keep(ask(at(`project/${path}`)))).status, 200, `served: ${path}`)
}
for (const path of ['videos/secret.js', 'videos/reel/.hidden.js', 'videos/reel/kit/.cache/x.js', 'videos/reel/kit/linked.js', 'shared/notes.js', 'post/round-1.html', 'post/brief.md', 'videos/reel/kit/../../secret.js', 'videos/reel/..%2Fsecret.js', '..%2F..%2Fetc/hosts', '.blockout/post/round-1.html', 'videos/reel']) {
  assert.equal((await keep(ask(at(`project/${path}`)))).status, 404, `refused: ${path}`)
}
rmSync(join(labDir, 'round-1/A-reel.board.json'))
writeFileSync(join(labDir, 'brief.md'), briefBefore)
console.log('ok  a composition elsewhere in the project is served from where it is, with its folder, the Motion kit and the Motion assets; anything else of the project, a dotfile, a link out and a path out are refused')

// ---- Origins: only the served pages themselves.
for (const headers of [{ Origin: 'https://evil.example' }, { Origin: 'null' }, { Origin: `http://${TAILSCALE_NAME}:${port}` }, { Host: `evil.example:${port}`, Origin: `http://evil.example:${port}` }, { Host: `evil.example:${port}` }]) {
  assert.equal((await keep(post(at('api/notes'), { round: 'round-1', text: 'Pin 1: injected' }, headers))).status, 403, `refused: ${JSON.stringify(headers)}`)
}
assert.equal((await keep(ask(at('round-1.html'), { headers: { Host: `evil.example:${port}` } }))).status, 403, 'a page asked for by another Host, as after DNS rebinding')
assert.equal(sandbox.wakeCalls().length, 0, 'no refused request woke a bot')
console.log('ok  another origin, a file:// page (Origin null) and another Host are refused')

// ---- The file route: a round opened from its file asks the server on 127.0.0.1, with Origin null and
// its lab's key. Its answers allow Origin null alone; they are not kept, as no other answer may.
const fromFile = { Origin: 'null' }
const fileAt = (action, key = labKey, lab = labId) => `/file/${lab}/${action}?key=${encodeURIComponent(key)}`
const fileStatus = await ask(fileAt('status'), { headers: fromFile })
assert.deepEqual([fileStatus.status, fileStatus.headers['access-control-allow-origin'], JSON.parse(fileStatus.body)], [200, 'null', { waiting: false, agent: null, orca: null, orcaUnset: true }], 'status for the file page: orca is here, and no bot is set')
const fileRefusals = [
  ['a wrong key', fileAt('status', labKey.slice(0, -1) + (labKey.endsWith('A') ? 'B' : 'A')), {}, 404],
  ['the token as the key', fileAt('status', token), {}, 404],
  ['no key', `/file/${labId}/status`, {}, 404],
  ['another lab', fileAt('status', labKey, 'post-000000'), {}, 404],
  ['a web page', fileAt('status'), { headers: { Origin: 'https://evil.example' } }, 403],
  ['no Origin', fileAt('status'), { headers: { Origin: undefined } }, 403],
  ['another Host', fileAt('status'), { headers: { Host: `localhost:${port}` } }, 403],
  ['the Tailscale socket', fileAt('status'), { host: '::1', headers: { Host: `${TAILSCALE_NAME}:${port}` } }, 403],
]
for (const [what, path, { headers = {}, host } = {}, status] of fileRefusals) {
  const sentHeaders = { ...fromFile, ...headers }
  if (sentHeaders.Origin === undefined) delete sentHeaders.Origin
  assert.equal((await ask(path, { headers: sentHeaders, host })).status, status, `the file route refuses ${what}`)
}
assert.equal((await ask(fileAt('notes'), { method: 'POST', headers: { ...fromFile, Host: `localhost:${port}` }, body: JSON.stringify({ round: 'round-1', text: 'injected' }) })).status, 403)
assert.equal(sandbox.wakeCalls().length, 0, 'no refused file request woke a bot')
console.log('ok  the file route answers a file page on 127.0.0.1 with its lab\'s key; a wrong or missing key or lab gets 404, another origin, no origin, another Host or the Tailscale socket 403')

// ---- The Atlas Cloud key is saved and removed from a page on the Mac, at 127.0.0.1, never over
// Tailscale: by the address the request came in on, whatever its Host and Origin say.
const overTailscale = host => ({ host: '::1', headers: { Host: `${host}:${port}`, Origin: `http://${host}:${port}`, 'Content-Type': 'text/plain' } })
for (const [what, via] of [['the phone', overTailscale(TAILSCALE_NAME)], ['the Tailscale address', overTailscale(TAILSCALE_IP)], ['a request over Tailscale that names 127.0.0.1', overTailscale('127.0.0.1')]]) {
  for (const action of ['key', 'remove', 'limit']) {
    const refused = await keep(ask(at(`api/atlas/${action}`), { method: 'POST', body: JSON.stringify({ key: MOCK_KEY, limit: 10 }), ...via }))
    assert.deepEqual([refused.status, JSON.parse(refused.body)], [403, { error: 'Save the key on your Mac.' }], `${what}: ${action}`)
  }
  assert.equal((await keep(ask(at('inbox.js'), via))).body, 'designLabInbox({"served":true,"mac":false,"waiting":false,"agent":null,"orca":null,"orcaUnset":true})\n', `${what}: inbox.js tells the page it may not save the key`)
}
// Each key answer carries this week's Atlas spend; the fresh cache has none yet and no limit set.
const keyAnswer = (body) => {
  const { week, ...rest } = JSON.parse(body)
  assert.deepEqual([week.spent, week.limit, new Date(week.resets).getUTCDay()], [0, null, 1], 'this week: nothing spent, no limit, resets on a Monday')
  return rest
}
assert.deepEqual(keyAnswer((await keep(post(at('api/atlas/status'), {}))).body), { key: 'none' }, 'status says there is no key')
assert.ok(sandbox.securityRuns().every(run => run.args[0] === 'find-generic-password'), 'over Tailscale the Keychain was only read')
assert.equal(mock.requests.length, 0, 'nothing went to Atlas Cloud')
// From the Mac: a key Atlas Cloud refuses is saved nowhere; a good one goes to security on stdin.
const BAD_KEY = 'refused-key-00000000'
assert.deepEqual(JSON.parse((await keep(post(at('api/atlas/key'), { key: BAD_KEY }))).body), { refused: true })
assert.ok(sandbox.securityRuns().every(run => run.args[0] === 'find-generic-password'), 'a refused key is saved nowhere')
const savedKey = await keep(post(at('api/atlas/key'), { key: MOCK_KEY }))
assert.deepEqual([savedKey.status, keyAnswer(savedKey.body)], [200, { key: 'saved', ending: MOCK_KEY.slice(-4), balance: { amount: 22.83, currency: 'usd' } }], 'saved from the Mac, named by its last 4 characters')
const adds = sandbox.securityRuns().filter(run => run.args[0] === '-i')
assert.equal(adds.length, 1)
assert.ok(adds[0].stdin.startsWith(`add-generic-password -U -s ${env.ATLASCLOUD_KEYCHAIN} -a `) && adds[0].stdin.endsWith(` -X ${Buffer.from(MOCK_KEY).toString('hex')}\n`), 'the key went to security -i on stdin, as hex, into the Keychain item')
assert.deepEqual(keyAnswer((await keep(post(at('api/atlas/status'), {}))).body), { key: 'saved', ending: MOCK_KEY.slice(-4), balance: { amount: 22.83, currency: 'usd' } })
const removedKey = await keep(post(at('api/atlas/remove'), {}))
assert.deepEqual([removedKey.status, keyAnswer(removedKey.body)], [200, { key: 'none' }], 'removed from the Mac')
assert.ok(sandbox.securityRuns().some(run => run.args[0] === 'delete-generic-password'), 'Remove deleted the Keychain item')
assert.equal((await keep(ask(at('inbox.js')))).body, 'designLabInbox({"served":true,"mac":true,"waiting":false,"agent":null,"orca":null,"orcaUnset":true})\n', 'on 127.0.0.1 inbox.js tells the page it may save the key')
// The key in no answer, no log, no URL and no file of the server's.
for (const secret of [MOCK_KEY, BAD_KEY]) {
  assert.ok(answers.every(answer => !answer.body.includes(secret) && !JSON.stringify(answer.headers).includes(secret)), 'no answer carries the key')
  assert.ok(!sandbox.log().includes(secret), 'serve.log does not hold the key')
  assert.ok(mock.requests.every(sent => !sent.url.includes(secret)), 'no URL holds the key')
  for (const name of readdirSync(sandbox.cache)) assert.ok(!readFileSync(join(sandbox.cache, name), 'utf8').includes(secret), `${name} does not hold the key`)
}
console.log('ok  the Atlas Cloud key is saved and removed from a page on 127.0.0.1, through security -i on stdin; over Tailscale, also naming 127.0.0.1 as Host, it is refused and the Keychain only read; the key is in no answer, log, URL or cache file')

// ---- inbox.js: what the served page knows about the agent and Orca.
assert.equal((await keep(ask(at('inbox.js')))).body, 'designLabInbox({"served":true,"mac":true,"waiting":false,"agent":null,"orca":null,"orcaUnset":true})\n')

// ---- Send with no agent waiting and no bot set: no bot is guessed, so the message comes back to the
// page, which says why; no bot is woken.
const message = 'Design notes from the blockout studio.\n\nImage folder: .blockout/post\nRound: round-1 (.blockout/post/round-1.html)\nPick: B Split\n\n## Variant B-split\n\n- Pin 1: Bigger headline.\n\nNext: use the blockout skill.\n'
const withFolder = text => text.replace('.blockout/post/round-1.html)\n', `.blockout/post/round-1.html)\nLab folder: ${labDir}\nRepo: ${repo}\n`)
assert.deepEqual(JSON.parse((await keep(post(at('api/notes'), { round: 'round-1', text: message }))).body), { via: 'none', orcaUnset: true })
assert.deepEqual(JSON.parse((await ask(fileAt('notes'), { method: 'POST', headers: fromFile, body: JSON.stringify({ round: 'round-1', text: message }) })).body), { via: 'none', orcaUnset: true }, 'and from the file')
assert.deepEqual(JSON.parse((await keep(post(at('api/wake/status'), {}))).body), { bots: [] }, 'Wake the agent has no bot to show')
assert.equal(sandbox.wakeCalls().length, 0, 'no bot is guessed')
console.log('ok  with no bot set and none that built the lab, Send hands the message back to the page with orcaUnset, from the phone and the file, and wakes no one')

// ---- A bot set in config.json with no restart, but with no Orca link yet: the page knows, Send copies
// and says why, and no call goes out.
sandbox.configure({ orcaTo: 'bot:Nova' })
assert.equal((await keep(ask(at('inbox.js')))).body, 'designLabInbox({"served":true,"mac":true,"waiting":false,"agent":null,"orca":null,"unlinked":"Nova"})\n', 'the bot set counts from the next request on, and has no link')
assert.deepEqual(JSON.parse((await keep(post(at('api/notes'), { round: 'round-1', text: message }))).body), { via: 'none', to: 'Nova', why: 'unlinked' })
assert.deepEqual(JSON.parse((await keep(post(at('api/wake/status'), {}))).body), { bots: [{ to: 'bot:Nova', name: 'Nova', linked: false, here: true }] })
assert.equal(sandbox.wakeCalls().length, 0, 'a bot with no link is not called')
console.log('ok  a bot set in config.json with no Orca link: inbox.js says unlinked, Send comes back to copy with why: unlinked, and nothing is called')

// ---- Wake the agent: the link is saved and removed from the Mac alone, never over Tailscale, and is
// refused for a bot the studio does not send to, or when it is not a link.
const novaLink = sandbox.hooks.link('nova')
const runsBefore = sandbox.securityRuns().length
for (const [what, via] of [['the phone', overTailscale(TAILSCALE_NAME)], ['a request over Tailscale that names 127.0.0.1', overTailscale('127.0.0.1')]]) {
  for (const action of ['link', 'remove']) {
    const refused = await keep(ask(at(`api/wake/${action}`), { method: 'POST', body: JSON.stringify({ bot: 'bot:Nova', link: novaLink }), ...via }))
    assert.deepEqual([refused.status, JSON.parse(refused.body)], [200, { error: 'Link it on your Mac.' }], `${what}: ${action}`)
  }
  assert.deepEqual(JSON.parse((await keep(ask(at('api/wake/status'), { method: 'POST', body: '{}', ...via }))).body), { bots: [{ to: 'bot:Nova', name: 'Nova', linked: false, here: true }] }, `${what} sees whether each bot is linked`)
}
assert.deepEqual(JSON.parse((await keep(post(at('api/wake/link'), { bot: 'bot:Other', link: novaLink }))).body), { error: 'The studio doesn\'t send to that bot.' })
for (const notLink of ['', 'nova', 'ftp://127.0.0.1/hook', 'http://127.0.0.1/a b', 'javascript:alert(1)']) {
  assert.deepEqual(JSON.parse((await keep(post(at('api/wake/link'), { bot: 'bot:Nova', link: notLink }))).body), { error: 'That isn\'t a link. Copy it from the automation\'s card in Orca.' }, `not a link: ${notLink}`)
}
assert.ok(sandbox.securityRuns().slice(runsBefore).every(run => run.args[0] === 'find-generic-password'), 'nothing was saved: the Keychain was only read')
const linked = await keep(post(at('api/wake/link'), { bot: 'bot:Nova', link: novaLink }))
assert.deepEqual(JSON.parse(linked.body), { bots: [{ to: 'bot:Nova', name: 'Nova', linked: true, here: true }] }, 'saved from the Mac: the page learns linked, nothing more')
const linkAdds = sandbox.securityRuns().filter(run => run.args[0] === '-i' && run.stdin.includes(' -s prontend-orca-webhook '))
assert.deepEqual(linkAdds.map(run => run.stdin), [`add-generic-password -U -s prontend-orca-webhook -a bot:Nova -l prontend-orca-webhook -X ${Buffer.from(novaLink).toString('hex')}\n`], 'one generic password, account bot:Nova, the link as hex on stdin')
assert.ok(sandbox.securityRuns().every(run => !run.args.join(' ').includes(novaLink) && !run.stdin.includes(novaLink)), 'the link is in no command line, and on stdin only as hex')
assert.equal((await keep(ask(at('inbox.js')))).body, 'designLabInbox({"served":true,"mac":true,"waiting":false,"agent":null,"orca":"Nova"})\n', 'Send now goes to Nova in Orca')
console.log('ok  Wake the agent saves a link from the Mac alone, as a generic password for bot:Nova, hex on stdin; over Tailscale link and remove are refused, status shows linked or not; a bot it does not send to, or no link, is refused')

// ---- Send with no agent waiting, to Nova's link: the body Orca reads, and the send in status.js.
const toOrca = await keep(post(at('api/notes'), { round: 'round-1', text: `${message.replace('Round: round-1 (.blockout/post/round-1.html)\n', 'Round: round-1 (.blockout/post/round-1.html)\nSend id: a1b2c3d4\n')}` }))
assert.deepEqual(JSON.parse(toOrca.body), { via: 'orca', to: 'Nova' })
const [woke] = sandbox.hooks.callsTo(novaLink)
assert.deepEqual(woke, { path: new URL(novaLink).pathname, method: 'POST', type: 'application/json', body: { source: 'prontend-studio', kind: 'note', bot: 'bot:Nova', piece: labDir, text: withFolder(message) } }, 'a POST of JSON: the source, a note, the bot, the piece and the message, its send id left out and its folder and repo in')
const novaSend = JSON.parse(/designLabStatus\((.*)\)/s.exec(readFileSync(join(labDir, 'status.js'), 'utf8'))[1]).sends.find(item => item.id === 'a1b2c3d4')
assert.deepEqual([novaSend.via, novaSend.to], ['orca', 'Nova'], 'status.js shows it sent to Nova in Orca')
const readyText = message.replace('Pick: B Split\n', 'Ready to post: B Split\n')
assert.deepEqual(JSON.parse((await keep(post(at('api/notes'), { round: 'round-1', text: readyText }))).body), { via: 'orca', to: 'Nova' })
assert.equal(sandbox.hooks.callsTo(novaLink).at(-1).body.kind, 'ready-to-post', 'Approve and send is of kind ready-to-post')
const tested = await keep(ask(at('api/wake/test'), { method: 'POST', body: JSON.stringify({ bot: 'bot:Nova' }), ...overTailscale(TAILSCALE_NAME) }))
assert.deepEqual(JSON.parse(tested.body), { sent: true }, 'Test works from the phone')
const testCall = sandbox.hooks.callsTo(novaLink).at(-1).body
assert.deepEqual({ ...testCall, text: undefined }, { source: 'prontend-studio', kind: 'test', bot: 'bot:Nova', piece: labDir, text: undefined })
assert.match(testCall.text, /^A test from Prontend Studio: .* wakes Nova\. There is nothing to do\.\n$/)
console.log('ok  Send with no agent waiting wakes Nova through its link: a POST of { source, kind, bot, piece, text }, kind note, ready-to-post for Ready to post, test for Test; status.js has it sent in Orca')

// ---- The link fails: a 500, no answer in time, or nothing there. Each comes back to the page to copy,
// with why in a few plain words, and none of them with the link.
const fallbacks = [[500, 'Orca answered 500'], ['hang', 'Orca didn\'t answer in 1 s']]
for (const [answer, failure] of fallbacks) {
  sandbox.hooks.answer(novaLink, answer)
  assert.deepEqual(JSON.parse((await keep(post(at('api/notes'), { round: 'round-1', text: message }))).body), { via: 'none', to: 'Nova', why: 'failed', failure }, `a link that answers ${answer}`)
}
assert.deepEqual(JSON.parse((await keep(post(at('api/wake/test'), { bot: 'bot:Nova' }))).body), { error: 'Orca didn\'t answer in 1 s.' }, 'Test says the plain failure')
sandbox.hooks.answer(novaLink, 200)
const goneLink = `http://127.0.0.1:${await freePort()}/hooks/nova/gone`
assert.deepEqual(JSON.parse((await keep(post(at('api/wake/link'), { bot: 'bot:Nova', link: goneLink }))).body).bots[0].linked, true)
assert.deepEqual(JSON.parse((await keep(post(at('api/notes'), { round: 'round-1', text: message }))).body), { via: 'none', to: 'Nova', why: 'failed', failure: 'Couldn\'t reach Orca' }, 'a link with nothing there')
assert.deepEqual(JSON.parse((await keep(post(at('api/wake/link'), { bot: 'bot:Nova', link: novaLink }))).body).bots[0].linked, true, 'Save again puts the new link over the old one')
console.log('ok  a link that answers 500, hangs past the time or has nothing there: Send comes back to copy with why: failed and the failure in plain words')

// ---- Remove: the item goes, Send copies again.
assert.deepEqual(JSON.parse((await keep(post(at('api/wake/remove'), { bot: 'bot:Nova' }))).body), { bots: [{ to: 'bot:Nova', name: 'Nova', linked: false, here: true }] })
assert.ok(sandbox.securityRuns().some(run => run.args.join(' ') === 'delete-generic-password -s prontend-orca-webhook -a bot:Nova'), 'Remove deleted bot:Nova\'s item')
assert.deepEqual(sandbox.keychainItems().filter(item => item.service === 'prontend-orca-webhook'), [], 'no link is left in the Keychain')
assert.deepEqual(JSON.parse((await keep(post(at('api/notes'), { round: 'round-1', text: message }))).body), { via: 'none', to: 'Nova', why: 'unlinked' })
const callsBefore = sandbox.wakeCalls().length
assert.deepEqual(JSON.parse((await keep(post(at('api/wake/link'), { bot: 'bot:Nova', link: novaLink }))).body).bots[0].linked, true)
console.log('ok  Remove deletes the bot\'s Keychain item and Send copies again')

// ---- Send with an agent waiting: straight to its inbox.mjs, as from the file, even with a link.
const inbox = spawn(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), '.blockout/post'], { cwd: repo, env })
let inboxOut = ''
inbox.stdout.on('data', (chunk) => { inboxOut += chunk })
const inboxExit = new Promise(done => inbox.on('exit', done))
for (let tries = 0; !/"waiting":true/.test((await ask(at('inbox.js'))).body); tries++) {
  assert.ok(tries < 50, 'inbox.js never said an agent waits')
  await new Promise(done => setTimeout(done, 100))
}
const toAgent = await keep(post(at('api/notes'), { round: 'round-1', text: message }))
assert.deepEqual(JSON.parse(toAgent.body), { via: 'agent' })
assert.equal(await inboxExit, 0)
assert.ok(inboxOut.includes(message), inboxOut)
assert.equal(sandbox.wakeCalls().length, callsBefore, 'no bot was woken while an agent waited')
assert.equal((await keep(ask(at('inbox.js')))).body, 'designLabInbox({"served":true,"mac":true,"waiting":false,"agent":null,"orca":"Nova"})\n', 'once it ended, no agent waits')
console.log('ok  Send with an agent waiting goes to its inbox.mjs, which ends with the message; no link is called')

// ---- Generate runs on the Mac with its key, and the image it made is served, in ranges too.
const generated = JSON.parse(/^const GENERATED = (.*);$/m.exec(readFileSync(join(labDir, 'round-1.html'), 'utf8'))[1])
const stream = await keep(post(at('api/generate'), { round: 'round-1', label: 'A-stack--1080x1350', model: generated.model, count: 1 }))
assert.deepEqual(stream.body.trim().split('\n').map(line => JSON.parse(line)).at(-1), { type: 'error', noKey: true, text: 'No Atlas Cloud API key yet. Connect Atlas Cloud in the panel, then try again.' }, 'with no key in the Keychain, Generate asks for one: the key in start\'s environment never reached the server')
sandbox.saveKey(MOCK_KEY)
const made = await keep(post(at('api/generate'), { round: 'round-1', label: 'A-stack--1080x1350', model: generated.model, count: 1 }))
const result = made.body.trim().split('\n').map(line => JSON.parse(line)).find(event => event.type === 'result')?.result
assert.ok(result && readdirSync(join(labDir, 'generated')).includes(result.file), made.body)
const image = await keep(ask(at(`generated/${result.file}`)))
assert.deepEqual([image.status, image.headers['content-type'], Number(image.headers['content-length'])], [200, 'image/png', statSync(join(labDir, 'generated', result.file)).size])
const part = await keep(ask(at(`generated/${result.file}`), { headers: { Range: 'bytes=0-7' } }))
assert.deepEqual([part.status, part.headers['content-range'], part.body.length], [206, `bytes 0-7/${statSync(join(labDir, 'generated', result.file)).size}`, 8])
assert.ok(mock.requests.some(sent => sent.path.startsWith('/api/')) && mock.requests.every(sent => !sent.url.includes(MOCK_KEY)), 'the request went to Atlas Cloud, with the key in no URL')
console.log(`ok  Generate runs on the Mac with the key from its Keychain, and serves generated/${result.file}, ranges included`)

// ---- The recipient comes from config.json, its link kept across a restart; with no bot and no orca
// the message comes back to the page.
sandbox.serve(['stop'])
sandbox.configure({ orcaTo: 'bot:Nova' })
assert.equal(sandbox.serve(['start'], serverEnv).code, 0)
assert.deepEqual(JSON.parse((await keep(post(at('api/notes'), { round: 'round-1', text: message }))).body), { via: 'orca', to: 'Nova' })
assert.equal(sandbox.hooks.callsTo(novaLink).at(-1).body.bot, 'bot:Nova')
sandbox.serve(['stop'])
sandbox.configure({})
const wokeBefore = sandbox.wakeCalls().length
assert.equal(sandbox.serve(['start'], { ...serverEnv, ...sandbox.noOrca() }).code, 0)
assert.equal((await keep(ask(at('inbox.js')))).body, 'designLabInbox({"served":true,"mac":true,"waiting":false,"agent":null,"orca":null})\n')
assert.deepEqual(JSON.parse((await keep(post(at('api/notes'), { round: 'round-1', text: message }))).body), { via: 'none' })
assert.equal(sandbox.wakeCalls().length, wokeBefore, 'no bot set, no bot woken')
console.log('ok  config.json\'s orcaTo names the recipient, and its link outlives a restart; with no bot and no orca CLI the server hands the message back to the page')
assert.deepEqual(answers.filter(answer => 'access-control-allow-origin' in answer.headers), [], 'no answer carries a CORS header')
console.log(`ok  none of ${answers.length} answers carried a CORS header`)

// ---- A lab an Orca bot built: its notes go to that bot, from the phone and from the file, never to
// config.json's, so one bot never gets another's lab; with the chat the build recorded.
sandbox.serve(['stop'])
sandbox.configure({ orcaTo: 'bot:Nova' })
assert.equal(sandbox.serve(['start'], serverEnv).code, 0)
execFileSync(process.execPath, [join(skills, 'blockout/scripts/round.mjs'), '.blockout/post/round-1'], { cwd: repo, env: { ...env, PRONTEND_AGENT: 'bot:Scout', PRONTEND_CHAT: 'chat_7f3a91' }, encoding: 'utf8' })
assert.deepEqual(JSON.parse(readFileSync(join(sandbox.cache, 'labs.json'), 'utf8')).labs[labId].builder, { to: 'bot:Scout', name: 'Scout' }, 'labs.json records the bot that built the lab')
const statusChat = () => JSON.parse(/designLabStatus\((.*)\)/s.exec(readFileSync(join(labDir, 'status.js'), 'utf8'))[1]).chat
assert.deepEqual({ ...statusChat(), at: undefined }, { id: 'chat_7f3a91', bot: 'bot:Scout', at: undefined }, 'the build with PRONTEND_CHAT records the chat in the piece\'s status.js, with its bot')
assert.equal((await ask(at('inbox.js'))).body, 'designLabInbox({"served":true,"mac":true,"waiting":false,"agent":"Scout","orca":null,"unlinked":"Scout"})\n')
assert.deepEqual(JSON.parse((await ask(fileAt('wake/status'), { method: 'POST', headers: fromFile, body: '{}' })).body), { bots: [{ to: 'bot:Scout', name: 'Scout', linked: false, here: true }, { to: 'bot:Nova', name: 'Nova', linked: true, here: false }] }, 'Wake the agent lists this lab\'s bot first, then config.json\'s')
const scoutLink = sandbox.hooks.link('scout')
assert.deepEqual(JSON.parse((await ask(fileAt('wake/link'), { method: 'POST', headers: fromFile, body: JSON.stringify({ bot: 'bot:Scout', link: scoutLink }) })).body).bots[0], { to: 'bot:Scout', name: 'Scout', linked: true, here: true }, 'the file page links Scout, on the Mac')
assert.deepEqual(JSON.parse((await ask(fileAt('status'), { headers: fromFile })).body), { waiting: false, agent: 'Scout', orca: 'Scout' })
const novaCalls = sandbox.hooks.callsTo(novaLink).length
const fileSend = await ask(fileAt('notes'), { method: 'POST', headers: { ...fromFile, 'Content-Type': 'text/plain' }, body: JSON.stringify({ round: 'round-1', text: message }) })
assert.deepEqual([fileSend.status, JSON.parse(fileSend.body)], [200, { via: 'orca', to: 'Scout' }])
assert.deepEqual(sandbox.hooks.callsTo(scoutLink).at(-1).body, { source: 'prontend-studio', kind: 'note', bot: 'bot:Scout', piece: labDir, chat: 'chat_7f3a91', text: withFolder(message) }, 'Send from the file woke Scout, in the chat its build recorded')
assert.deepEqual(JSON.parse((await post(at('api/notes'), { round: 'round-1', text: message })).body), { via: 'orca', to: 'Scout' })
assert.deepEqual([sandbox.hooks.callsTo(scoutLink).length, sandbox.hooks.callsTo(novaLink).length], [2, novaCalls], 'and from the phone, never Nova\'s link')
// A build by someone else keeps the bot and the chat: the lab is still Scout's, in that chat.
build('round-1')
assert.equal(JSON.parse(readFileSync(join(sandbox.cache, 'labs.json'), 'utf8')).labs[labId].builder?.to, 'bot:Scout')
assert.equal(statusChat().id, 'chat_7f3a91', 'a build with no PRONTEND_CHAT keeps the chat recorded')
// A chat of another bot is not sent: config.json's Nova gets a lab only Scout's chat built.
writeFileSync(join(labDir, 'status.js'), readFileSync(join(labDir, 'status.js'), 'utf8').replace('"bot":"bot:Scout"', '"bot":"bot:Nova"'))
await post(at('api/notes'), { round: 'round-1', text: message })
assert.equal('chat' in sandbox.hooks.callsTo(scoutLink).at(-1).body, false, 'a chat recorded for another bot is left out')
console.log('ok  a lab built by bot:Scout with PRONTEND_CHAT records both; Send from the phone or its file wakes Scout\'s link with the chat, not config.json\'s bot:Nova; a later build keeps the chat')

// ---- Wake the agent on a page of its own, <token>/wake: every bot the studio sends to, whatever round
// each lab has; it saves and removes a link on the Mac alone, and its Test is of no piece.
const own = `/${token}/wake`
const ownPage = await keep(ask(own))
assert.deepEqual([ownPage.status, ownPage.headers['content-type'], ownPage.headers['referrer-policy']], [200, 'text/html; charset=utf-8', 'no-referrer'])
assert.ok(ownPage.body.includes('<title>Wake the agent · Prontend Studio</title>') && ownPage.body.includes('const WAKE_PAGE = {"mac":true};'), 'on the Mac the page may save and remove a link')
assert.ok((await keep(ask(own, overTailscale(TAILSCALE_NAME)))).body.includes('const WAKE_PAGE = {"mac":false};'), 'over Tailscale it may not')
assert.equal((await keep(ask(`${own}/`))).headers.location, own)
assert.equal((await keep(ask(`/${wrong}/wake`))).status, 404, 'a wrong token gets nothing')
assert.equal((await keep(post(`${own}/status`, {}, { Origin: 'https://evil.example' }))).status, 403, 'nor a page from elsewhere')
assert.deepEqual(JSON.parse((await keep(post(`${own}/status`, {}))).body), { bots: [{ to: 'bot:Nova', name: 'Nova', linked: true, here: false }, { to: 'bot:Scout', name: 'Scout', linked: true, here: false }] }, 'config.json\'s bot, then each lab\'s')
assert.deepEqual(JSON.parse((await keep(ask(`${own}/link`, { method: 'POST', body: JSON.stringify({ bot: 'bot:Scout', link: scoutLink }), ...overTailscale(TAILSCALE_NAME) }))).body), { error: 'Link it on your Mac.' })
assert.deepEqual(JSON.parse((await keep(post(`${own}/test`, { bot: 'bot:Scout' }))).body), { sent: true })
assert.deepEqual(Object.keys(sandbox.hooks.callsTo(scoutLink).at(-1).body), ['source', 'kind', 'bot', 'text'], 'a test from the page names no piece and no chat')
console.log('ok  <token>/wake, a page of its own, lists every bot the studio sends to; it links on the Mac alone, refuses a page from elsewhere, and its Test names no piece')

// ---- The links are secrets: in no answer, served page, status.js, inbox.js, studio.js, log, URL or
// cache file, config.json and labs.json included.
assert.ok([novaLink, scoutLink].every(link => JSON.stringify(sandbox.keychainItems()).includes(new URL(link).pathname)), 'the search finds a link where it is: in the Keychain')
for (const link of [novaLink, scoutLink, goneLink]) {
  const secret = new URL(link).pathname
  assert.ok(answers.every(answer => !answer.body.includes(secret) && !JSON.stringify(answer.headers).includes(secret)), 'no answer carries a link')
  assert.ok(!sandbox.log().includes(secret), 'serve.log does not hold a link')
  for (const name of readdirSync(sandbox.cache).filter(file => file !== 'serve.log')) assert.ok(!readFileSync(join(sandbox.cache, name), 'utf8').includes(secret), `${name} does not hold a link`)
  for (const name of readdirSync(labDir).filter(file => /\.(?:html|js|json|md)$/.test(file))) assert.ok(!readFileSync(join(labDir, name), 'utf8').includes(secret), `the lab's ${name} does not hold a link`)
  for (const served of ['round-1.html', 'inbox.js', 'status.js', 'rounds.js']) assert.ok(!(await ask(at(served))).body.includes(secret), `the served ${served} does not hold a link`)
  assert.ok(!(await ask(own)).body.includes(secret), 'the page <token>/wake does not hold a link')
}
assert.deepEqual(sandbox.orcaRuns(), [], 'the server never ran orca: a bot is woken through its link alone')
console.log('ok  no link is in an answer, a served page, the lab\'s files, serve.log or the cache, config.json and labs.json included; orca never ran')

// ---- open: the lab's latest round on this Mac, from the server.
const opened = join(sandbox.root, 'opened.txt')
const opener = join(sandbox.root, 'open-mock.sh')
writeFileSync(opener, `#!/bin/sh\nprintf '%s\\n' "$@" >> "${opened}"\n`, { mode: 0o755 })
const openRun = sandbox.serve(['open', '.blockout/post'], { PRONTEND_OPEN: opener }, { cwd: repo })
assert.deepEqual([openRun.code, openRun.out], [0, 'Opened .blockout/post/round-1.html from the studio server on this Mac.\n'], openRun.err)
assert.equal(readFileSync(opened, 'utf8'), `http://127.0.0.1:${port}/${token}/${labId}/round-1.html\n`)
const openNone = sandbox.serve(['open', '.blockout/nothing'], { PRONTEND_OPEN: opener }, { cwd: repo })
assert.deepEqual([openNone.code, openNone.err], [1, 'No round of .blockout/nothing is served yet: open its round file.\n'])
sandbox.serve(['stop'])
sandbox.configure({})
assert.equal(sandbox.serve(['start'], serverEnv).code, 0)
console.log('ok  open opens the lab\'s latest round from the server on 127.0.0.1; for a lab not served it exits 1 and says to open the file')

// ---- Live-follow over HTTP: a tab opened from the phone link moves to a new round by itself.
const browser = await launchChromium({ args: [`--host-resolver-rules=MAP ${TAILSCALE_NAME} 127.0.0.1`] })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
const tab = await context.newPage()
const errors = []
const outside = []
tab.on('pageerror', error => errors.push(error.message))
tab.on('request', sent => !sent.url().startsWith(`http://${TAILSCALE_NAME}:${port}/${token}/`) && !sent.url().startsWith('data:') && outside.push(sent.url()))
await tab.goto(link)
await tab.waitForSelector('body[data-ready="true"]')
await tab.waitForFunction(() => document.body.dataset.live === 'true')
cpSync(join(labDir, 'round-1'), join(labDir, 'round-2'), { recursive: true })
build('round-2')
await tab.waitForURL(/\/round-2\.html/, { timeout: 8000 })
assert.equal(new URL(tab.url()).origin, `http://${TAILSCALE_NAME}:${port}`)
await tab.waitForSelector('body[data-ready="true"]')
assert.deepEqual([outside, errors], [[], []], 'every request stayed on the server, with no page error')
console.log('ok  a tab on the phone link follows a new round over HTTP')

// ---- On 127.0.0.1, where serve.mjs open shows a round on the Mac, the Atlas Cloud card removes the key
// the Generate check saved and saves it again, the key in a POST body alone.
const onMac = await context.newPage()
const requests = []
onMac.on('pageerror', error => errors.push(error.message))
onMac.on('request', sent => requests.push({ url: sent.url(), body: sent.postData() ?? '' }))
await onMac.goto(`http://127.0.0.1:${port}/${token}/${labId}/`)
await onMac.waitForSelector('body[data-ready="true"]')
await onMac.locator('#atlas-more').waitFor({ timeout: 5000 })
await onMac.click('#atlas-more')
await onMac.click('#atlas-menu-remove')
await onMac.click('#atlas-confirm-remove')
await onMac.locator('#atlas-form').waitFor({ timeout: 5000 })
assert.deepEqual([await onMac.locator('#atlas-offline').isVisible(), await onMac.locator('#toast').textContent()], [false, 'Removed the Atlas Cloud key from your Keychain.'], 'Remove worked, and the card has the key field')
await onMac.locator('#atlas-key').fill(MOCK_KEY)
await onMac.click('#atlas-save')
await onMac.locator('#atlas-more').waitFor({ timeout: 5000 })
assert.equal(await onMac.locator('#toast').textContent(), 'Atlas Cloud connected. The key is in your Mac\'s Keychain.')
assert.ok(requests.some(sent => sent.url.endsWith('/api/atlas/key') && sent.body.includes(MOCK_KEY)) && requests.every(sent => !sent.url.includes(MOCK_KEY)), 'the key went in the POST body, in no URL')
assert.deepEqual([errors, sandbox.log().includes(MOCK_KEY)], [[], false], 'no page error, and the key is not in serve.log')
console.log('ok  on 127.0.0.1 the Atlas Cloud card removes the key and saves it again, in a POST body')
await browser.close()

// ---- At login launchd starts the server before Tailscale is up: it waits, says so once, keeps running
// rather than exit and be started again, and serves once Tailscale is up.
sandbox.tailscale('stopped')
const before = sandbox.job().pid
assert.equal(sandbox.launchctl(['bootout', `${DOMAIN}/dev.prontend.studio`]).code, 0)
assert.ok(!alive(before) && sandbox.log().trim().endsWith('stopped on SIGTERM'), `the server logged its stop:\n${sandbox.log()}`)
assert.equal(sandbox.launchctl(['bootstrap', DOMAIN, sandbox.plist]).code, 0)
const waiter = sandbox.job().pid
const waitingLine = () => sandbox.log().split('\n').filter(line => line.includes('waiting for Tailscale'))
await waitFor(() => waitingLine().length, 'the server never said it waits for Tailscale')
const asked = sandbox.tailscaleRuns().length
// Every 0.1 s, though a busy Mac, with every suite running at once, starts each mock tailscale slower.
await waitFor(() => sandbox.tailscaleRuns().length > asked + 3, 'it stopped asking Tailscale', 5000)
assert.ok(alive(waiter), 'it kept running and asked Tailscale again and again')
assert.match(waitingLine().join('\n'), /^\S+ waiting for Tailscale, trying again every 0\.1 s: Tailscale is not up$/, 'it said so once, with the reason')
const waiting = sandbox.serve(['status'])
assert.deepEqual([waiting.code, waiting.out.split(': ')[0]], [1, 'The studio server is not running. launchd runs it, but it does not serve yet'], waiting.out)
sandbox.tailscale('up')
await waitFor(() => sandbox.serve(['status']).code === 0, 'it never served once Tailscale was up')
assert.equal(sandbox.pid(), waiter, 'the same process serves: it waited, it did not exit')
assert.equal((await ask(at('round-1.html'))).status, 200)
console.log('ok  at login before Tailscale is up the server waits, says so once, and serves once Tailscale is up; a stop is logged')

// ---- stop: the job is booted out and the plist removed, so it does not come back at login.
const stopped = sandbox.serve(['stop'])
assert.deepEqual([stopped.code, stopped.out], [0, 'Stopped the studio server.\n'])
assert.deepEqual([existsSync(join(sandbox.cache, 'serve.pid')), existsSync(sandbox.plist), sandbox.job(), alive(waiter)], [false, false, null, false], 'no pid file, no plist, no job, no server')
assert.ok(sandbox.launchdRuns().some(args => args.join(' ') === `bootout ${DOMAIN}/dev.prontend.studio`), 'stop booted the job out')
await assert.rejects(ask(at('round-1.html')), /ECONNREFUSED/, 'nothing listens after stop')
const after = sandbox.serve(['status'])
assert.deepEqual([after.code, after.out.split(':')[0]], [1, 'The studio server is not running. Start it with'])
assert.equal(sandbox.serve(['stop']).out, 'The studio server is not running.\n')
const openStopped = sandbox.serve(['open', '.blockout/post'], { PRONTEND_OPEN: opener }, { cwd: repo })
assert.deepEqual([openStopped.code, openStopped.err], [1, 'The studio server is not running: open the round file.\n'])
assert.equal(readFileSync(opened, 'utf8').split('\n').length, 2, 'the opener ran once only')
console.log('ok  stop boots the job out and removes the plist; status then says it is not running')
await mock.close()
console.log('serve checks passed')
