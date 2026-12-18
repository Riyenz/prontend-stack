// A stand-in for launchctl, for the studio server's tests: never the real launchd. It keeps the one job
// it loaded in MOCK_LAUNCHD_DIR/job.json and logs every run to MOCK_LAUNCHD_DIR/runs.jsonl. bootstrap,
// or load -w, reads the plist with plutil and, with RunAtLoad, starts its program as launchd would:
// detached, in /, its output appended to the plist's log paths, with the user's HOME and the plist's
// EnvironmentVariables and nothing else of the caller's but the tests' hooks (MOCK_*, NODE_OPTIONS, the
// fake Atlas and its settings, the Keychain stand-in and the time a link has to answer, the canary's
// log and the Tailscale retry time). It never starts the program again:
// KeepAlive is checked in the plist. bootout, or unload -w, stops it with SIGTERM and waits; print says
// whether it runs, and its pid, as launchctl does.
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, existsSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const dir = process.env.MOCK_LAUNCHD_DIR
const jobFile = join(dir, 'job.json')
const domain = `gui/${process.getuid()}`
const args = process.argv.slice(2)
appendFileSync(join(dir, 'runs.jsonl'), `${JSON.stringify(args)}\n`)
const job = existsSync(jobFile) ? JSON.parse(readFileSync(jobFile, 'utf8')) : null
const HOOKS = /^(MOCK_\w+|NODE_OPTIONS|ATLASCLOUD_API_BASE|ATLASCLOUD_POLL_MS|ATLASCLOUD_KEYCHAIN|PRONTEND_ATLAS|PRONTEND_ATLAS_FAKE_KEYCHAIN|PRONTEND_WAKE_KEYCHAIN|PRONTEND_WAKE_TIMEOUT_MS|PRONTEND_CANARY_LOG|PRONTEND_TAILSCALE_RETRY_MS)$/

function fail(code, message) {
  console.error(message)
  process.exit(code)
}

function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  }
  catch {
    return false
  }
}

function bootstrap(plistPath) {
  if (job) fail(5, 'Bootstrap failed: 5: Input/output error')
  const plist = JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', plistPath], { encoding: 'utf8' }))
  let pid = null
  if (plist.RunAtLoad) {
    const hooks = Object.fromEntries(Object.entries(process.env).filter(([name]) => HOOKS.test(name)))
    const [program, ...rest] = plist.ProgramArguments
    const output = [plist.StandardOutPath, plist.StandardErrorPath].map(file => openSync(file, 'a'))
    const child = spawn(program, rest, { cwd: '/', detached: true, stdio: ['ignore', ...output], env: { HOME: homedir(), ...hooks, ...plist.EnvironmentVariables } })
    child.unref()
    pid = child.pid
  }
  writeFileSync(jobFile, JSON.stringify({ label: plist.Label, plist: plistPath, pid }))
}

function bootout(target) {
  if (!job || target !== `${domain}/${job.label}`) fail(3, 'Boot-out failed: 3: No such process')
  if (job.pid && alive(job.pid)) process.kill(job.pid, 'SIGTERM')
  const pause = new Int32Array(new SharedArrayBuffer(4))
  for (let waited = 0; job.pid && alive(job.pid) && waited < 5000; waited += 50) Atomics.wait(pause, 0, 0, 50)
  rmSync(jobFile)
}

const [command, first, second] = args
if (command === 'bootstrap' && first === domain) bootstrap(second)
else if (command === 'load' && first === '-w') bootstrap(second)
else if (command === 'bootout') bootout(first)
else if (command === 'unload' && first === '-w') bootout(job?.plist === second ? `${domain}/${job.label}` : '')
else if (command === 'print') {
  if (!job || first !== `${domain}/${job.label}`) fail(113, `Bad request.\nCould not find service "${first.split('/').pop()}" in domain for user gui: ${process.getuid()}`)
  const runs = job.pid && alive(job.pid)
  console.log(`${first} = {\n\tactive count = ${runs ? 1 : 0}\n\tpath = ${job.plist}\n\ttype = LaunchAgent\n\tstate = ${runs ? 'running' : 'not running'}\n${runs ? `\tpid = ${job.pid}\n` : ''}}`)
}
else fail(64, `mock launchctl: no ${args.join(' ')}`)
