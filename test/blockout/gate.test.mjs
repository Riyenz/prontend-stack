// The gate, skills/blockout/scripts/atlas.mjs, which every call to Atlas Cloud goes through. With the
// fake on it reads no key from ATLASCLOUD_API_KEY or the Keychain, and sends nothing past this Mac.
// With it off it spends nothing on a lab in a temporary folder, and says so before it reads a key. Its
// ledger: a line per paid job, the job's last line what it cost, read as Atlas Cloud's week, Monday
// 00:00 UTC to the next; filled once from the job records in the labs, never a fake one's or a temporary
// lab's; a job record the fake wrote marked as such, at no price; a 429 for the key's weekly quota said
// as such, written nowhere and never tried again.
// blockout.test.mjs runs it after atlas-key.test.mjs; it also runs on its own.
// Run: node test/blockout/gate.test.mjs
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as gate from '../../skills/blockout/scripts/atlas.mjs'
import { FAKE_KEY, startAtlasFake } from '../atlas-fake.mjs'

const ok = text => console.log(`ok  ${text}`)
const work = mkdtempSync(join(tmpdir(), 'gate-'))

// Runs body with env over the test's own, then puts the test's back. undefined unsets a variable.
async function withEnv(env, body) {
  const kept = Object.fromEntries(Object.keys(env).map(name => [name, process.env[name]]))
  const set = values => Object.entries(values).forEach(([name, value]) => (value === undefined ? delete process.env[name] : (process.env[name] = value)))
  set(env)
  try { return await body() }
  finally { set(kept) }
}
const cache = () => mkdtempSync(join(work, 'cache-'))

// ---- With the fake on: no key from ATLASCLOUD_API_KEY, no Keychain, nothing past this Mac.
// A stand-in for security, ahead on PATH, that writes down each run: the gate runs it only when
// PRONTEND_ATLAS_FAKE_KEYCHAIN names it.
const bin = join(work, 'bin')
mkdirSync(bin)
const securityLog = join(work, 'security.log')
writeFileSync(join(bin, 'security'), `#!/bin/sh\necho "$1" >> '${securityLog}'\necho stand-in-key-1234567890\n`)
chmodSync(join(bin, 'security'), 0o755)
const securityRuns = () => (existsSync(securityLog) ? readFileSync(securityLog, 'utf8').trim().split('\n') : [])
await withEnv({ ATLASCLOUD_API_KEY: 'real-key-never-read-0000000000', PRONTEND_ATLAS_FAKE_KEY: undefined, PRONTEND_ATLAS_FAKE_KEYCHAIN: undefined, PATH: `${bin}:${process.env.PATH}` }, async () => {
  assert.deepEqual(gate.findApiKey(), { key: '', from: '' }, 'neither ATLASCLOUD_API_KEY nor the security on PATH')
  assert.equal(gate.paidCallProblem(work), 'noKey')
  await withEnv({ PRONTEND_ATLAS_FAKE_KEYCHAIN: '/usr/bin/security' }, () => assert.deepEqual(gate.findApiKey(), { key: '', from: '' }, 'never macOS\'s own security'))
  assert.deepEqual(securityRuns(), [], 'security never ran')
  await withEnv({ PRONTEND_ATLAS_FAKE_KEYCHAIN: join(bin, 'security') }, () => assert.deepEqual(gate.findApiKey(), { key: 'stand-in-key-1234567890', from: 'keychain' }, 'the stand-in a test names'))
  await withEnv({ PRONTEND_ATLAS_FAKE_KEY: FAKE_KEY }, () => assert.deepEqual(gate.findApiKey(), { key: FAKE_KEY, from: 'env' }, 'the fake\'s key'))
})
for (const [base, origin] of [[undefined, 'https://api.atlascloud.ai'], ['https://api.atlascloud.ai/', 'https://api.atlascloud.ai'], ['https://example.com', 'https://example.com']]) {
  await withEnv({ ATLASCLOUD_API_BASE: base, PRONTEND_ATLAS_FAKE_KEY: FAKE_KEY }, () => assert.throws(() => gate.atlasClient({ lab: work, kind: 'generated' }), { message: `The fake Atlas is on (PRONTEND_ATLAS=fake), so nothing goes to ${origin}. Point ATLASCLOUD_API_BASE at the fake on this Mac: node test/atlas-fake.mjs` }))
}
ok('with the fake on the gate reads neither ATLASCLOUD_API_KEY nor the Keychain, only the fake\'s key or the stand-in a test names, and refuses Atlas Cloud\'s address and any other but this Mac\'s')

// ---- A job through the gate, on the fake: its estimate in the ledger when it is sent, then what Atlas
// Cloud billed. The fake's ledger is its own, never the user's.
const fake = await startAtlasFake({ costs: { 'test/image': 0.04 } })
const cacheA = cache()
await withEnv({ ATLASCLOUD_API_BASE: fake.base, PRONTEND_ATLAS_FAKE_KEY: FAKE_KEY, ATLASCLOUD_POLL_MS: '10', PRONTEND_CACHE: cacheA }, async () => {
  const client = gate.atlasClient({ lab: work, kind: 'generated' })
  await assert.rejects(client.download('https://storage.example/output.png'), /nothing goes to https:\/\/storage\.example\./, 'what a job made comes from this Mac too')
  const made = await client.run('generateImage', { model: 'test/image', prompt: 'a grey box' }, 'The picture', 0.05)
  const lines = readFileSync(gate.ledgerFile(), 'utf8').trim().split('\n').map(line => JSON.parse(line))
  assert.deepEqual(lines.map(line => [line.id, line.kind, line.model, line.price, line.how]), [[made.id, 'generated', 'test/image', 0.05, 'estimate'], [made.id, 'generated', 'test/image', 0.04, 'billed']])
  assert.deepEqual(readdirSync(cacheA), ['atlas-spend-fake.jsonl'], 'the fake\'s ledger, not atlas-spend.jsonl')
  const { spent, billed, jobs } = gate.weekSpend()
  assert.deepEqual([spent, billed, jobs], [0.04, 0.04, 1])
  // A job that fails is written at 0.
  fake.state.mode = 'failed'
  await assert.rejects(client.run('generateImage', { model: 'test/image', prompt: 'a grey box' }, 'The picture', 0.05), /The picture failed: /)
  assert.equal(gate.weekSpend().spent, 0.04, 'a failed job costs nothing')
  // The key's weekly quota used up: refused when sent, so nothing is written, and nothing tries again.
  fake.state.mode = 'quota'
  const sent = fake.requests.length
  const resets = gate.atlasWeek().resets.toISOString()
  await assert.rejects(client.run('generateImage', { model: 'test/image', prompt: 'a grey box' }, 'The picture', 0.05), { message: `Atlas Cloud refused generateImage: 429 key weekly quota reached. The key's weekly limit is used up; it resets ${resets}.` })
  assert.deepEqual([fake.requests.length - sent, gate.weekSpend().spent], [1, 0.04], 'one request, no retry, nothing written')
  fake.state.mode = 'ok'
})
ok('a job through the gate writes its estimate when sent, then what Atlas Cloud billed, in the fake\'s own ledger; a failed job at 0; a 429 for the weekly quota says when the key resets, is written nowhere and is sent once')

// ---- The week: Atlas Cloud's, from Monday 00:00 UTC, which is Monday 8:00 AM in Manila.
const week = at => Object.values(gate.atlasWeek(new Date(at))).map(date => date.toISOString())
assert.deepEqual(week('2026-12-08T10:00:00Z'), ['2026-12-07T00:00:00.000Z', '2026-12-14T00:00:00.000Z'])
assert.deepEqual(week('2026-12-13T23:59:59Z'), ['2026-12-07T00:00:00.000Z', '2026-12-14T00:00:00.000Z'])
assert.deepEqual(week('2026-12-14T00:00:00Z'), ['2026-12-14T00:00:00.000Z', '2026-12-21T00:00:00.000Z'])
const now = new Date('2026-12-08T12:00:00Z')
await withEnv({ PRONTEND_CACHE: cache() }, () => {
  gate.writeSpend({ at: '2026-12-06T23:00:00Z', id: 'last-week', price: 3, how: 'billed' })
  gate.writeSpend({ at: '2026-12-07T01:00:00Z', id: 'a', price: 0.36, how: 'estimate' })
  gate.writeSpend({ at: '2026-12-07T01:05:00Z', id: 'a', price: 0.33, how: 'billed' })
  gate.writeSpend({ at: '2026-12-08T02:00:00Z', id: 'b', price: 0.2, how: 'estimate' })
  gate.writeSpend({ at: '2026-12-08T02:01:00Z', id: 'c', price: 0.5, how: 'estimate' })
  gate.writeSpend({ at: '2026-12-08T02:03:00Z', id: 'c', price: 0, how: 'failed' })
  assert.deepEqual(gate.weekSpend(now), { spent: 0.53, billed: 0.33, jobs: 2, start: '2026-12-07T00:00:00.000Z', resets: '2026-12-14T00:00:00.000Z' })
})
ok('the week runs from Monday 00:00 UTC to the next; a job counts at its last line, billed over its estimate and a failed one at 0; last week\'s jobs are left out')

// ---- Filled once from the job records in the labs the studio knows: this week's, at what Atlas Cloud
// billed with the picture check, else the estimate; not a file of the user's own, a record the fake
// wrote, a job the ledger has already, or any lab in a temporary folder, the fake on or off. spend-lab
// sits in the repo, outside every temporary folder.
const lab = fileURLToPath(new URL('spend-lab', import.meta.url))
assert.equal(gate.inTempFolder(lab), false, `run the tests from a checkout outside a temporary folder: ${lab}`)
const tempLab = join(work, 'lab')
mkdirSync(join(tempLab, 'generated'), { recursive: true })
writeFileSync(join(tempLab, 'generated', 'test.json'), JSON.stringify({ created: '2026-12-08T09:00:00Z', model: 'test/image', cost: 0.06, prediction: 'p-test' }))
for (const fake of ['fake', '']) {
  await withEnv({ PRONTEND_CACHE: cache(), PRONTEND_ATLAS: fake }, () => {
    gate.writeSpend({ at: '2026-12-08T09:30:00Z', id: 'p-known', price: 0.06, how: 'billed' })
    assert.equal(gate.backfillSpend([lab, tempLab], now), 2)
    assert.equal(gate.backfillSpend([lab, tempLab], now), 0, 'once a ledger')
    assert.equal(gate.weekSpend(now).spent, 0.9612)
  })
}
ok('the first time, the week is filled from the labs\' job records, once: billed with the picture check, else the estimate; not last week\'s, a file of your own, a record the fake wrote, a job already in the ledger, or a lab in a temporary folder')

// ---- A job record the fake wrote says so, at no price: its own, its check's and its word times'.
const record = { model: 'test/image', estimate: 0.05, cost: 0.04, price: 0.04, check: { cost: 0.0012, passed: true }, words: { by: 'Seed ASR', estimate: 0.01 }, prediction: 'p-1' }
assert.deepEqual(gate.jobRecord(record), { model: 'test/image', estimate: 0, cost: 0, price: 0, check: { cost: 0, passed: true }, words: { by: 'Seed ASR', estimate: 0 }, prediction: 'p-1', fake: true })
await withEnv({ PRONTEND_ATLAS: '', NODE_TEST_CONTEXT: undefined }, () => assert.equal(gate.jobRecord(record), record, 'with the fake off, as it is'))
ok('a job record written with the fake on says fake: true and costs 0, with its check and word times; with the fake off it is kept as it is')

// ---- With the fake off: a lab in a temporary folder is never paid for, before a key is read. The key
// here is the fake's and the address this Mac's, so nothing could go out even so.
await withEnv({ PRONTEND_ATLAS: '', ATLASCLOUD_API_KEY: FAKE_KEY, ATLASCLOUD_API_BASE: fake.base }, () => {
  const sent = fake.requests.length
  for (const dir of [work, tmpdir(), '/tmp/lab', '/private/tmp/lab', '/private/var/folders/xy/T/lab', join(homedir(), 'claude-501/project/scratchpad/lab')]) {
    assert.equal(gate.paidCallProblem(dir), 'tempLab', dir)
    assert.throws(() => gate.atlasClient({ lab: dir, kind: 'clips' }), { message: gate.TEMP_LAB }, dir)
  }
  assert.equal(gate.paidCallProblem(join(homedir(), 'projects/app/.storyboard/video')), '', 'a lab in a project folder may')
  assert.equal(fake.requests.length, sent, 'nothing went out')
})
ok(`with the fake off, a lab in a temporary folder is refused before a key is read: "${gate.TEMP_LAB}"`)

await fake.close()
console.log('gate checks passed')
