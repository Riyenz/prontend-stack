// Every test suite, with the canary armed: no test may reach Atlas Cloud or the Keychain. Each suite runs
// against the fake Atlas (fake-env.mjs, atlas-fake.mjs). Under the canary, macOS's security is a stand-in
// that fails and a request to any atlascloud.ai address throws (canary/), and both are written to one
// log: the run fails when the log has a line, even if a test swallowed the error. First it proves the
// canary trips, with a probe that tries both and reaches neither.
// Run: node test/run.mjs [design-loop|blockout|storyboard ...] [--shots <folder>]
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const SUITES = { 'design-loop': 'design-loop/studio.test.mjs', 'blockout': 'blockout/blockout.test.mjs', 'storyboard': 'storyboard/storyboard.test.mjs' }
const args = process.argv.slice(2)
const shotsAt = args.indexOf('--shots')
const shots = shotsAt === -1 ? null : resolve(args[shotsAt + 1])
const picked = args.filter((arg, index) => !arg.startsWith('--') && (shotsAt === -1 || index !== shotsAt + 1))
const names = picked.length ? picked : Object.keys(SUITES)
for (const name of names) if (!SUITES[name]) throw new Error(`No suite ${name}: ${Object.keys(SUITES).join(', ')}`)

const work = mkdtempSync(join(tmpdir(), 'prontend-run-'))
const log = join(work, 'canary.jsonl')
writeFileSync(log, '')
const canaryEnv = {
  ...process.env,
  PATH: `${join(here, 'canary/bin')}${delimiter}${process.env.PATH}`,
  NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${join(here, 'canary/preload.mjs')}`.trim(),
  PRONTEND_CANARY_LOG: log,
}
const tripped = () => readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line))

// The probe: the gate with the fake off reads the Keychain, and a request goes to Atlas Cloud's address.
// The canary must catch both before either happens. It fetches only once it knows the canary is loaded.
const gate = join(here, '../skills/blockout/scripts/atlas.mjs')
const probe = spawnSync(process.execPath, ['--input-type=module', '-e', `
  if (!globalThis.prontendCanary) { console.error('The canary is not loaded.'); process.exit(2) }
  const atlas = await import(${JSON.stringify(gate)})
  const key = atlas.readApiKey()
  let reached = false
  try { await fetch('https://api.atlascloud.ai/public/v1/balance'); reached = true }
  catch {}
  console.log(JSON.stringify({ key: key === '', reached }))
`], { env: { ...canaryEnv, PRONTEND_ATLAS: '', ATLASCLOUD_API_KEY: '', ATLASCLOUD_KEYCHAIN: 'prontend-canary-probe' }, encoding: 'utf8' })
const caught = tripped().map(line => line.what)
if (probe.status !== 0 || probe.stdout.trim() !== JSON.stringify({ key: true, reached: false }) || !caught.some(what => what.includes('security')) || !caught.some(what => what.includes('atlascloud.ai'))) {
  console.error(`The canary did not trip: ${probe.stdout}${probe.stderr}\n${caught.join('\n')}`)
  process.exit(1)
}
writeFileSync(log, '')
console.log('ok  the canary trips on a Keychain read and on the real Atlas address, before either happens')

// The suites, side by side, each with its output in a log of its own.
if (shots) mkdirSync(shots, { recursive: true })
const started = Date.now()
const results = await Promise.all(names.map(name => new Promise((done) => {
  const out = join(work, `${name}.log`)
  const child = spawn(process.execPath, [join(here, SUITES[name]), ...(shots ? [join(shots, name)] : [])], { env: canaryEnv, stdio: ['ignore', 'pipe', 'pipe'] })
  let text = ''
  child.stdout.on('data', (chunk) => { text += chunk })
  child.stderr.on('data', (chunk) => { text += chunk })
  child.on('close', (code) => {
    writeFileSync(out, text)
    console.log(`${code === 0 ? 'ok ' : 'FAIL'} ${name} in ${Math.round((Date.now() - started) / 1000)} s, ${text.split('\n').filter(line => line.startsWith('ok')).length} checks: ${out}`)
    if (code !== 0) console.log(text.trim().split('\n').slice(-25).join('\n'))
    done({ name, code })
  })
})))
const after = tripped()
if (after.length) console.log(`FAIL the canary: a test reached for Atlas Cloud or the Keychain:\n${after.map(line => `  ${line.what} (${line.script})`).join('\n')}`)
else console.log('ok  the canary: no suite reached Atlas Cloud or the Keychain')
process.exit(results.every(result => result.code === 0) && !after.length ? 0 : 1)
