// What the studio server's tests share: a temp cache for ~/.cache/prontend, mock tailscale and orca
// CLIs on a bin folder, the listen hook that stands in for a Tailscale address, and serve.mjs run
// with them. Nothing here touches the real cache, Tailscale, Orca or Keychain.
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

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

// A sandbox: env for serve.mjs and the round scripts, and readers for what the mocks logged. orca:
// The bin folder comes first on PATH, with mocks of tailscale, orca and security, then node's folder and
// the system's. ORCA_CLI_COMMAND names the orca mock; a test takes it away with ORCA_CLI_COMMAND ''
// and a PATH without bin.
export async function studioSandbox({ root = realpathSync(mkdtempSync(join(tmpdir(), 'studio-serve-'))) } = {}) {
  const noOrcaPath = `${resolve(process.execPath, '..')}:/usr/bin:/bin:/usr/sbin:/sbin`
  const bin = join(root, 'bin')
  const logs = join(root, 'logs')
  mkdirSync(bin, { recursive: true })
  mkdirSync(logs, { recursive: true })
  wrap(bin, 'tailscale', 'tailscale-mock.mjs')
  wrap(bin, 'orca', 'orca-mock.mjs')
  wrap(bin, 'security', '../../blockout/security-mock.mjs')
  mkdirSync(join(root, 'nobin'), { recursive: true })
  wrap(join(root, 'nobin'), 'security', '../../blockout/security-mock.mjs')
  mkdirSync(join(root, 'security'), { recursive: true })
  const port = await freePort()
  const env = {
    ...process.env,
    PATH: `${bin}:${resolve(process.execPath, '..')}:/usr/bin:/bin:/usr/sbin:/sbin`,
    PRONTEND_CACHE: join(root, 'cache'),
    PRONTEND_PORT: String(port),
    PRONTEND_TAILSCALE: join(bin, 'tailscale'),
    ORCA_CLI_COMMAND: join(bin, 'orca'),
    MOCK_ORCA_LOG: join(logs, 'orca.jsonl'),
    MOCK_TAILSCALE_LOG: join(logs, 'tailscale.jsonl'),
    MOCK_LISTEN_LOG: join(logs, 'listen.log'),
    // The Keychain is the security mock's, and no key comes from the environment.
    MOCK_SECURITY_DIR: join(root, 'security'),
    ATLASCLOUD_API_KEY: '',
    ATLASCLOUD_KEYCHAIN: 'prontend-test-serve',
    NODE_OPTIONS: `--import=${join(here, 'listen-mock.mjs')}`,
  }
  // A test that fails leaves no server behind.
  process.on('exit', function stopServer() {
    try { process.kill(Number(readFileSync(join(env.PRONTEND_CACHE, 'serve.pid'), 'utf8'))) }
    catch {}
  })
  const lines = name => (existsSync(join(logs, name)) ? readFileSync(join(logs, name), 'utf8').trim().split('\n').filter(Boolean) : [])
  return {
    root,
    env,
    port,
    cache: env.PRONTEND_CACHE,
    // The env that leaves orca out: no ORCA_CLI_COMMAND, no orca on PATH. security stays mocked.
    noOrca: () => ({ ORCA_CLI_COMMAND: '', PATH: `${join(root, 'nobin')}:${noOrcaPath}` }),
    // Runs serve.mjs with a command, with more env on top, in cwd: { code, out, err }.
    serve(args, extra = {}, { cwd = root } = {}) {
      const result = spawnSync(process.execPath, [SERVE, ...args], { cwd, env: { ...env, ...extra }, encoding: 'utf8', timeout: 20000 })
      return { code: result.status, out: result.stdout, err: result.stderr }
    },
    orcaRuns: () => lines('orca.jsonl').map(line => JSON.parse(line)),
    tailscaleRuns: () => lines('tailscale.jsonl').map(line => JSON.parse(line)),
    listened: () => lines('listen.log'),
    securityRuns: () => lines('../security/runs.jsonl').map(line => JSON.parse(line)),
    token: () => readFileSync(join(env.PRONTEND_CACHE, 'token'), 'utf8').trim(),
    pid: () => Number(readFileSync(join(env.PRONTEND_CACHE, 'serve.pid'), 'utf8')),
    configure: config => writeFileSync(join(env.PRONTEND_CACHE, 'config.json'), JSON.stringify(config)),
  }
}
