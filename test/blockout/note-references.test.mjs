// A studio note's reference image sent to the picture model, with Atlas Cloud's API mocked. A blockout
// image takes the images its brief's References line names: round.mjs packs them with the prompt,
// generate.mjs uploads each after the clean PNG with its own type and keeps them in the record, a name
// with no file is refused before anything goes out, and export.mjs copies them into final/ and lists
// them, in order, in prompt.md. A storyboard shot takes them from referenceImages on the board, after
// each person's look and the shot it continues from; a path outside notes-media is a board problem.
// blockout.test.mjs runs it after Generate; it also runs on its own.
// Run: node test/blockout/note-references.test.mjs
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { readBuiltRound } from '../../skills/blockout/scripts/generated.mjs'
import { MOCK_KEY, startAtlasMock } from './atlas-mock.mjs'
import { here, repo, run } from './helpers.mjs'

const ok = text => console.log(`ok  ${text}`)
const scripts = resolve(here, '../../skills')
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
// A JPEG's first bytes are all generate.mjs and the mock look at.
const JPEG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex')
const NOTE = 'notes-media/3f9a0c1d2e4b5a6c7d8e9f01.jpg'
const MISSING = 'notes-media/0123456789abcdef01234567.png'

// ---- Blockout: the brief's References line.
const imageDir = join(repo, '.blockout/refs')
cpSync(join(here, 'round-1'), join(imageDir, 'round-1'), { recursive: true })
mkdirSync(join(imageDir, 'notes-media'), { recursive: true })
writeFileSync(join(imageDir, NOTE), JPEG)
const brief = references => `# Clock-in post\n\nOutput: 1080x1350, 1080x1920\n\nStyle: A bright, natural photo of a cashier at a cafe counter. Reference 2 shows the lighting to match.\n\n${references}\n\n- round-1: Photo on top, phone on the right.\n`
writeFileSync(join(imageDir, 'brief.md'), brief(`References: ${NOTE}, and notes-media/../../../secret.png, which is not a note image.`))
assert.equal(run('round.mjs', '.blockout/refs/round-1').code, 0)
const LABEL = 'B-split--1080x1350'
let built = readBuiltRound(join(imageDir, 'round-1.html'))
assert.deepEqual(built.prompts[LABEL].references, [{ kind: 'note', file: NOTE }], 'only a notes-media/<id> image is taken from the line')
ok('round.mjs packs the brief\'s References image with each size\'s prompt, and nothing that is not a note image')

const mock = await startAtlasMock({ output: PNG })
const env = { ...process.env, ATLASCLOUD_API_KEY: MOCK_KEY, ATLASCLOUD_API_BASE: mock.base, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'blockout-test-no-such-item' }
function generate() {
  const child = spawn(process.execPath, [join(scripts, 'blockout/scripts/generate.mjs'), '.blockout/refs', '--round', '1', '--variant', 'B-split', '--screen', '1080x1350'], { cwd: repo, env })
  let out = ''
  child.stdout.on('data', (chunk) => { out += chunk })
  child.stderr.on('data', (chunk) => { out += chunk })
  return new Promise(done => child.on('close', code => done({ code, out })))
}
const made = await generate()
assert.equal(made.code, 0, made.out)
assert.match(made.out, /Uploading the clean PNG and 1 reference image to Atlas Cloud/)
assert.equal(mock.uploads.length, 2, 'the clean PNG, then the note image')
assert.ok(mock.uploads[1].equals(JPEG), 'the note image goes up as it is')
const upload = mock.requests.filter(request => request.path === "/api/v1/model/uploadMedia").at(-1)
assert.match(upload.body.toString('latin1'), /Content-Type: image\/jpeg/i, 'with its own type')
const [submit] = mock.requests.filter(request => request.path === '/api/v1/model/generateImage')
assert.deepEqual(JSON.parse(submit.body).reference_images, [`${mock.base}/media/1.png`, `${mock.base}/media/2.png`], 'the clean PNG is reference 1, the note image reference 2')
const record = JSON.parse(readFileSync(join(imageDir, `generated/round-1-${LABEL}-1.json`), 'utf8'))
assert.deepEqual(record.references, [{ kind: 'note', file: NOTE }])
ok('generate.mjs uploads the note image after the clean PNG, as a JPEG, sends it as reference 2 and keeps it in the record')

// A name with no file: refused, and nothing goes out.
writeFileSync(join(imageDir, 'brief.md'), brief(`References B-split: ${MISSING}`))
assert.equal(run('round.mjs', '.blockout/refs/round-1').code, 0)
built = readBuiltRound(join(imageDir, 'round-1.html'))
assert.deepEqual(built.prompts[LABEL].references, [{ kind: 'note', file: MISSING }], 'a variant\'s own line wins over the plain one')
assert.equal(built.prompts['A-stack--1080x1350']?.references, undefined, 'and names no image for the other variant')
const sent = mock.requests.length
const missing = await generate()
assert.equal(missing.code, 1, missing.out)
assert.match(missing.out, new RegExp(`No note image ${MISSING} in this folder`))
assert.equal(mock.requests.length, sent, 'nothing goes to Atlas Cloud')
ok(`a References image that is not there is refused before anything is sent: ${missing.out.trim().split('\n').at(-1)}`)
await mock.close()

// Export: the image copied into final/, and named in prompt.md after the clean PNG.
writeFileSync(join(imageDir, 'brief.md'), brief(`References: ${NOTE}`))
const exported = run('export.mjs', '.blockout/refs/round-1', 'B-split')
assert.equal(exported.code, 0, exported.out)
assert.ok(readFileSync(join(imageDir, 'final/3f9a0c1d2e4b5a6c7d8e9f01.jpg')).equals(JPEG), 'export copies the note image into final/')
const promptMd = readFileSync(join(imageDir, 'final/prompt.md'), 'utf8')
assert.ok(promptMd.includes(`## ${LABEL}.clean.png\n\n> Set in your image tool: 4:5, 1080 x 1350\n> Send these images, in this order: 1 ${LABEL}.clean.png, 2 3f9a0c1d2e4b5a6c7d8e9f01.jpg\n\n`), promptMd)
ok('export.mjs copies the note image into final/ and prompt.md lists it after the clean PNG')

// ---- Storyboard: referenceImages on a shot.
const story = mkdtempSync(join(tmpdir(), 'storyboard-refs-'))
const videoDir = join(story, '.storyboard/bikes')
cpSync(resolve(here, '../storyboard/cast'), videoDir, { recursive: true })
const boardFile = join(videoDir, 'round-1/A-ride.board.json')
const original = JSON.parse(readFileSync(boardFile, 'utf8'))
const withImages = images => ({ ...original, shots: original.shots.map(shot => (shot.id === 'handoff' ? { ...shot, referenceImages: images } : shot)) })
const roundStory = () => spawnSync(process.execPath, [join(scripts, 'storyboard/scripts/round.mjs'), '.storyboard/bikes/round-1'], { cwd: story, env: { ...process.env, ATLASCLOUD_API_KEY: '', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item' }, encoding: 'utf8' })
writeFileSync(boardFile, JSON.stringify(withImages([NOTE])))
const good = roundStory()
assert.equal(good.status, 0, good.stdout + good.stderr)
const packed = JSON.parse(/^const PROMPTS = (.*);$/m.exec(readFileSync(join(videoDir, 'round-1.html'), 'utf8'))[1])
assert.deepEqual(packed['A-ride--handoff'].references, [
  { kind: 'cast', id: 'mara', name: 'Mara', file: null },
  { kind: 'cast', id: 'theo', name: 'Theo', file: null },
  { kind: 'shot', label: 'A-ride--fix', n: 2 },
  { kind: 'note', file: NOTE },
], 'the note image goes last, after each look and the shot it continues from')
ok('a storyboard shot\'s referenceImages go to its picture after the cast\'s looks and the shot it continues from, so the note image is reference 5 here')
writeFileSync(boardFile, JSON.stringify(withImages(['../secret.png'])))
const bad = roundStory()
assert.match(bad.stdout + bad.stderr, /A-ride\.board\.json: shot 3 \(handoff\): referenceImages lists images from studio notes/)
assert.match(bad.stdout + bad.stderr, /problems: verify\.mjs fails until they are fixed/)
const kept = JSON.parse(/^const PROMPTS = (.*);$/m.exec(readFileSync(join(videoDir, 'round-1.html'), 'utf8'))[1])
assert.ok(!kept['A-ride--handoff'].references.some(item => item.kind === 'note'), 'and the path is not sent')
ok('a referenceImages path outside notes-media is a board problem verify fails on, and is never sent')
