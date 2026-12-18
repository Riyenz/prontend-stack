// What the studio server's tests share: a temp cache for ~/.cache/prontend, mock tailscale, security,
// orca and launchctl CLIs, a temp LaunchAgents folder, the listen hook that stands in for a Tailscale
// address, a fake Orca webhook for Wake the agent, and serve.mjs run with them. Nothing here touches the
// real cache, Tailscale, Orca, Keychain or launchd.
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startWebhookFake } from './webhook-fake.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
export const SERVE = resolve(here, '../../../skills/design-loop/scripts/serve.mjs')
export const TAILSCALE_NAME = 'studio-mac.tail1234.ts.net'
export const TAILSCALE_IP = '100.100.100.100'

function wrap(dir, name, script) {
  writeFileSync(join(dir, name), `#!/bin/sh\nexec "${process.execPath}" "${join(here, script)}" "$@"\n`)
  chmodSync(join(dir, name), 0o755)
}

export async function freePort() {
  const server = createServer()
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  const { port } = server.address()
  await new Promise(done => server.close(done))
  return port
}

// A sandbox: env for serve.mjs and the round scripts, and readers for what the mocks logged. bin, with
// the tailscale, security and launchctl mocks, comes first on PATH, then the orca folder with the orca
// mock, node's folder and the system's. The server, run by the launchctl mock, gets the PATH that
// serve.mjs writes into the plist, which starts with bin and the orca folder as the folders of
// tailscale and orca. ORCA_CLI_COMMAND names the orca mock; a test takes it away with
// ORCA_CLI_COMMAND '' and a PATH without the orca folder.
export async function studioSandbox({ root = realpathSync(mkdtempSync(join(tmpdir(), 'studio-serve-'))) } = {}) {
  const system = `${resolve(process.execPath, '..')}:/usr/bin:/bin:/usr/sbin:/sbin`
  const bin = join(root, 'bin')
  const orcaBin = join(root, 'orca-bin')
  const logs = join(root, 'logs')
  for (const folder of [bin, orcaBin, logs, join(root, 'security'), join(root, 'launchd')]) mkdirSync(folder, { recursive: true })
  wrap(bin, 'tailscale', 'tailscale-mock.mjs')
  wrap(bin, 'security', '../../blockout/security-mock.mjs')
  wrap(bin, 'launchctl', 'launchctl-mock.mjs')
  wrap(orcaBin, 'orca', 'orca-mock.mjs')
  const port = await freePort()
  const { PRONTEND_AGENT: _agent, ORCA_BOT_TOOLS_TOKEN: _bot, PRONTEND_CHAT: _chat, ...inherited } = process.env
  const env = {
    ...inherited,
    PATH: `${bin}:${orcaBin}:${system}`,
    PRONTEND_CACHE: join(root, 'cache'),
    PRONTEND_PORT: String(port),
    PRONTEND_TAILSCALE: join(bin, 'tailscale'),
    PRONTEND_TAILSCALE_RETRY_MS: '100',
    PRONTEND_LAUNCHCTL: join(bin, 'launchctl'),
    PRONTEND_LAUNCH_AGENTS: join(root, 'LaunchAgents'),
    ORCA_CLI_COMMAND: join(orcaBin, 'orca'),
    MOCK_LAUNCHD_DIR: join(root, 'launchd'),
    MOCK_ORCA_LOG: join(logs, 'orca.jsonl'),
    MOCK_TAILSCALE_LOG: join(logs, 'tailscale.jsonl'),
    MOCK_TAILSCALE_FILE: join(root, 'tailscale-state'),
    MOCK_LISTEN_LOG: join(logs, 'listen.log'),
    // The Keychain is the security mock's, and no key comes from the environment.
    MOCK_SECURITY_DIR: join(root, 'security'),
    PRONTEND_ATLAS_FAKE_KEY: '',
    ATLASCLOUD_KEYCHAIN: 'prontend-test-serve',
    PRONTEND_ATLAS_FAKE_KEYCHAIN: join(bin, 'security'),
    // Each bot's Orca link is in the security mock's Keychain too.
    PRONTEND_WAKE_KEYCHAIN: join(bin, 'security'),
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${join(here, 'listen-mock.mjs')}`.trim(),
  }
  // A test that fails leaves no server behind.
  process.on('exit', function stopServer() {
    const read = (file, pick) => {
      try { return pick(readFileSync(file, 'utf8')) }
      catch { return null }
    }
    for (const pid of [read(join(env.PRONTEND_CACHE, 'serve.pid'), Number), read(join(env.MOCK_LAUNCHD_DIR, 'job.json'), text => JSON.parse(text).pid)]) {
      try { process.kill(pid) }
      catch {}
    }
  })
  const lines = name => (existsSync(join(logs, name)) ? readFileSync(join(logs, name), 'utf8').trim().split('\n').filter(Boolean) : [])
  const hooks = await startWebhookFake()
  const keychain = join(env.MOCK_SECURITY_DIR, 'items.json')
  const items = () => (existsSync(keychain) ? JSON.parse(readFileSync(keychain, 'utf8')) : [])
  const plist = join(env.PRONTEND_LAUNCH_AGENTS, 'dev.prontend.studio.plist')
  const run = (program, args, extra, cwd) => {
    const result = spawnSync(process.execPath, [program, ...args], { cwd, env: { ...env, ...extra }, encoding: 'utf8', timeout: 30000 })
    return { code: result.status, out: result.stdout, err: result.stderr }
  }
  return {
    root,
    env,
    port,
    cache: env.PRONTEND_CACHE,
    plist,
    // The env that leaves orca out: no ORCA_CLI_COMMAND, no orca on PATH. The other mocks stay.
    noOrca: () => ({ ORCA_CLI_COMMAND: '', PATH: `${bin}:${system}` }),
    // Runs serve.mjs, or the copy at script, with a command, with more env on top, in cwd:
    // { code, out, err }.
    serve: (args, extra = {}, { cwd = root, script = SERVE } = {}) => run(script, args, extra, cwd),
    // Runs the launchctl mock itself, as launchd at login would.
    launchctl: args => run(join(here, 'launchctl-mock.mjs'), args, {}, root),
    // The plist serve.mjs wrote, as JSON, and as written.
    plistJson: () => JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', plist], { encoding: 'utf8' })),
    plistText: () => readFileSync(plist, 'utf8'),
    // The job the launchctl mock loaded, { label, plist, pid }, or null; and every launchctl run.
    job: () => (existsSync(join(env.MOCK_LAUNCHD_DIR, 'job.json')) ? JSON.parse(readFileSync(join(env.MOCK_LAUNCHD_DIR, 'job.json'), 'utf8')) : null),
    launchdRuns: () => readFileSync(join(env.MOCK_LAUNCHD_DIR, 'runs.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line)),
    // Tailscale up or stopped from now on, also for a server that runs.
    tailscale: state => writeFileSync(env.MOCK_TAILSCALE_FILE, state),
    // The Atlas Cloud key in the security mock's Keychain, where the server under launchd reads it.
    saveKey(key) {
      writeFileSync(keychain, JSON.stringify([...items(), { service: env.ATLASCLOUD_KEYCHAIN, account: 'tester', label: env.ATLASCLOUD_KEYCHAIN, password: key }]))
    },
    // The fake Orca webhook: its calls, each { path, method, type, body }, and how a link answers.
    hooks,
    wakeCalls: () => hooks.calls(),
    // Links a bot, such as bot:Nova, to a new link of the fake, as Save under Wake the agent would, in
    // the security mock's Keychain, and returns the link. Do it before the server first asks about the
    // bot, as it keeps the answer for 30 s; Save and Remove from a page tell it at once.
    link(to) {
      const link = hooks.link(to.replace(/^bot:/, ''))
      writeFileSync(keychain, JSON.stringify([...items().filter(item => !(item.service === 'prontend-orca-webhook' && item.account === to)), { service: 'prontend-orca-webhook', account: to, label: 'prontend-orca-webhook', password: link }]))
      return link
    },
    // Takes the bot's link out of the security mock's Keychain, as Remove would.
    unlink(to) {
      writeFileSync(keychain, JSON.stringify(items().filter(item => !(item.service === 'prontend-orca-webhook' && item.account === to))))
    },
    keychainItems: items,
    log: () => readFileSync(join(env.PRONTEND_CACHE, 'serve.log'), 'utf8'),
    orcaRuns: () => lines('orca.jsonl').map(line => JSON.parse(line)),
    tailscaleRuns: () => lines('tailscale.jsonl').map(line => JSON.parse(line)),
    listened: () => lines('listen.log'),
    securityRuns: () => lines('../security/runs.jsonl').map(line => JSON.parse(line)),
    token: () => readFileSync(join(env.PRONTEND_CACHE, 'token'), 'utf8').trim(),
    pid: () => Number(readFileSync(join(env.PRONTEND_CACHE, 'serve.pid'), 'utf8')),
    configure: config => writeFileSync(join(env.PRONTEND_CACHE, 'config.json'), JSON.stringify(config)),
  }
}
