// labs.json, the studio's list of labs, when many processes change it at the same instant, as two rounds
// built side by side do: every lab stays in it, with its listener, and a lock left by a run that died
// holds nothing up for long.
// Run: node test/design-loop/labs.test.mjs
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cacheFile, labId, readJson, registerLab } from '../../skills/design-loop/scripts/labs.mjs'
import { writeListener } from '../../skills/design-loop/scripts/listen.mjs'

const LABS = new URL('../../skills/design-loop/scripts/labs.mjs', import.meta.url).href
const root = mkdtempSync(join(tmpdir(), 'labs-'))
const listed = () => readJson('labs.json', {}).labs

const first = join(root, 'first')
registerLab({ dir: first, repo: root, folder: 'first' })
writeListener(first, { chat: 'chat-1', name: 'Scout', at: 'now' })

// Each waits for the same moment, then registers 5 labs.
const at = Date.now() + 1500
const names = Array.from({ length: 10 }, (_, run) => Array.from({ length: 5 }, (_, lab) => `lab-${run}-${lab}`))
await Promise.all(names.map(own => new Promise((done, fail) => {
  const child = spawn(process.execPath, ['--input-type=module', '-e', `import { registerLab } from ${JSON.stringify(LABS)}
while (Date.now() < ${at});
for (const name of ${JSON.stringify(own)}) registerLab({ dir: ${JSON.stringify(root)} + '/' + name, repo: ${JSON.stringify(root)}, folder: name })`], { stdio: 'inherit' })
  child.on('close', code => (code ? fail(new Error(`stopped with ${code}`)) : done()))
})))
const lost = names.flat().filter(name => !listed()[labId(join(root, name))])
assert.deepEqual(lost, [], 'every lab built at the same instant is in the list')
assert.equal(listed()[labId(first)].listener.chat, 'chat-1', 'a lab listed before keeps its listener')
assert.equal(existsSync(cacheFile('labs.lock')), false, 'no lock stays')
console.log('ok  50 labs registered by 10 processes at the same instant are all in labs.json, beside the one before')

writeFileSync(cacheFile('labs.lock'), '')
utimesSync(cacheFile('labs.lock'), new Date(0), new Date(0))
registerLab({ dir: join(root, 'after'), repo: root, folder: 'after' })
assert.ok(listed()[labId(join(root, 'after'))], 'a lock of a run that died gives way')
console.log('ok  a lock left by a run that died gives way')
