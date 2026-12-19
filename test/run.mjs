// Every test suite, with the canary armed: no test may reach Atlas Cloud, the Keychain or a real Orca
// chat, or play sound out loud on this Mac, or speak through its voice. Each suite runs against the fake Atlas
// (fake-env.mjs, atlas-fake.mjs). Under the canary, macOS's security and the orca CLI are stand-ins
// that fail, a request to any atlascloud.ai address throws, and so do say without a file, an audio player, a
// browser started with its sound on and one whose pages could speak (canary/), all written to one log:
// the run fails when the log has a line, even if a test swallowed the error. First it proves the
// canary trips, with probes that try each and reach none, and speech.test.mjs proves every kind of
// browser the repo starts says nothing.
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
  ORCA_CLI_COMMAND: join(here, 'canary/bin/orca'),
}
const tripped = () => readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line))

// The probe: the gate with the fake off reads the Keychain, a request goes to Atlas Cloud's address, and
// a note goes to an Orca chat. The canary must catch each before it happens. It fetches only once it
// knows the canary is loaded.
const gate = join(here, '../skills/blockout/scripts/atlas.mjs')
const probe = spawnSync(process.execPath, ['--input-type=module', '-e', `
  if (!globalThis.prontendCanary) { console.error('The canary is not loaded.'); process.exit(2) }
  const atlas = await import(${JSON.stringify(gate)})
  const key = atlas.readApiKey()
  let reached = false
  try { await fetch('https://api.atlascloud.ai/public/v1/balance'); reached = true }
  catch {}
  const { sendToChat } = await import(${JSON.stringify(join(here, '../skills/design-loop/scripts/listen.mjs'))})
  const sent = await sendToChat('canary-probe', 'A canary probe.')
  console.log(JSON.stringify({ key: key === '', reached, sent }))
`], { env: { ...canaryEnv, PRONTEND_ATLAS: '', ATLASCLOUD_API_KEY: '', ATLASCLOUD_KEYCHAIN: 'prontend-canary-probe' }, encoding: 'utf8' })
const caught = tripped().map(line => line.what)
if (probe.status !== 0 || probe.stdout.trim() !== JSON.stringify({ key: true, reached: false, sent: 'failed' }) || !caught.some(what => what.includes('security')) || !caught.some(what => what.includes('atlascloud.ai')) || !caught.some(what => what.includes('a real Orca chat'))) {
  console.error(`The canary did not trip: ${probe.stdout}${probe.stderr}\n${caught.join('\n')}`)
  process.exit(1)
}

// The sound probe: say out loud and a player, from Node and from a shell, a browser with its sound on,
// and a muted one whose pages could speak through the Mac's voice. The canary must stop each before it
// starts. None could sound if it did not: say has no words, and the player's file and the browsers
// are not there.
const soundProbe = spawnSync(process.execPath, ['--input-type=module', '-e', `
  if (!globalThis.prontendCanary) { console.error('The canary is not loaded.'); process.exit(2) }
  const { execFileSync, spawnSync } = await import('node:child_process')
  for (const [command, args] of [['say', ['']], ['afplay', ['/no/such/sound.wav']], ['/no/such/Chromium.app/Contents/MacOS/Chromium', ['--headless=new']], ['/no/such/Chromium.app/Contents/MacOS/Chromium', ['--headless=new', '--mute-audio', '--disable-blink-features=ScriptedSpeechSynthesis', '--disable-blink-features=AutomationControlled']]]) {
    try { execFileSync(command, args, { stdio: 'ignore' }) } catch {}
  }
  spawnSync('sh', { input: 'say ""\\nffplay /no/such/sound.wav\\n', stdio: ['pipe', 'ignore', 'ignore'] })
`], { env: canaryEnv, encoding: 'utf8' })
const stopped = tripped().map(line => line.what)
const wanted = ['to run say out loud: give it -o and a file', 'to play sound with afplay', 'to start a browser with its sound on', 'to start a browser that can speak', 'to run say out loud, from canary/bin', 'to play sound with ffplay, from canary/bin']
if (soundProbe.status !== 0 || !wanted.every(what => stopped.some(line => line.startsWith(what)))) {
  console.error(`The canary did not stop every sound: ${soundProbe.stdout}${soundProbe.stderr}\n${stopped.join('\n')}`)
  process.exit(1)
}
writeFileSync(log, '')
console.log('ok  the canary trips on a Keychain read, the real Atlas address, a send to an Orca chat, say out loud, a player, a browser with its sound on and one that can speak, before any happens')

// Every kind of browser the repo starts, proved silent before any suite starts one: speech.test.mjs.
const speech = spawnSync(process.execPath, [join(here, 'speech.test.mjs')], { env: canaryEnv, encoding: 'utf8' })
const speechTripped = tripped()
if (speech.status !== 0 || speechTripped.length) {
  console.error(`FAIL no browser may speak: ${speech.stdout}${speech.stderr}\n${speechTripped.map(line => line.what).join('\n')}`)
  process.exit(1)
}
process.stdout.write(speech.stdout)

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
if (after.length) console.log(`FAIL the canary: a test reached for Atlas Cloud, the Keychain or Orca:\n${after.map(line => `  ${line.what} (${line.script})`).join('\n')}`)
else console.log('ok  the canary: no suite reached Atlas Cloud, the Keychain or a real Orca chat')
process.exit(results.every(result => result.code === 0) && !after.length ? 0 : 1)
