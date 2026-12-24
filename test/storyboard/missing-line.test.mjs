// A take with a line missing, cut short or in the free draft voice, on the made-up drama of late-bus.mjs, with
// the fake Atlas and a tone for each voice: the take says which line in plain words and is not done, no
// neighbour's words fill the gap, takes made before the check get it too, and a film is not made with such a
// voice until the user has read the warning. storyboard.test.mjs runs it.
// Run: node test/storyboard/missing-line.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { startStudio } from '../studio.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { BEN, lateBus, MARA, NARRATOR, SHOTS, VOICES } from './late-bus.mjs'
import { tonesIn, toneTake } from './tone-take.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/storyboard/scripts')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-missing-'))
const mock = await startMediaMock({ audio: VOICES.Sulafat.audio })
const env = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none', PRONTEND_ALIGNER: 'none', PRONTEND_DRAFT_VOICE: 'none' }
const exec = promisify(execFile)
const node = (script, ...args) => exec(process.execPath, [join(scripts, script), ...args], { cwd: repo, env: { ...process.env, ...env }, maxBuffer: 1 << 24 }).then(({ stdout, stderr }) => ({ code: 0, out: stdout + stderr }), error => ({ code: error.code, out: error.stdout + error.stderr }))
const readJson = file => JSON.parse(readFileSync(file, 'utf8'))
const lab = name => join(repo, '.storyboard', name)
const built = name => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(lab(name), 'round-1.html'), 'utf8'))[1])
const build = name => node('round.mjs', `.storyboard/${name}/round-1`)
const voice = (name, ...args) => node('voice.mjs', `.storyboard/${name}`, '--round', '1', ...args)
const speaker = (name, id) => built(name).boards[0].speakers.find(each => each.id === id)
const LAST = 'Mara\'s last line is missing from this take. Press Again to make it again.'

// ---- One person's line left out: the take says so, and their voice is not done.
lateBus(lab('drama'), { frames: true })
mock.state.voices = { ...VOICES, Kore: toneTake(['You are late again.'], MARA, 0.3) }
await build('drama')
const made = await voice('drama')
assert.equal(made.code, 0, made.out)
assert.match(made.out, /Mara's last line is missing from this take\. Press Again to make it again\./)
const record = readJson(join(lab('drama'), 'voice-takes/mara-take-1.json'))
assert.deepEqual([record.lines.map(line => line.said), record.missing.map(line => line.said), record.checked], [['You are late again.'], ['From where?'], false])
assert.deepEqual([speaker('drama', 'mara').needs, speaker('drama', 'mara').takes[0].fault], ['fault', LAST])
assert.deepEqual(['narrator', 'ben'].map(id => [speaker('drama', id).needs, speaker('drama', id).takes[0].fault]), [[null, null], [null, null]])
const talk = built('drama').shots['A-stop--talk'].lines
assert.deepEqual(talk.map(line => Boolean(line.voice)), [true, true, false], 'the missing line has no sound of its own')
assert.deepEqual(tonesIn(join(lab('drama'), talk[0].voice.src), [NARRATOR, MARA, BEN]).map(item => item.hz), [MARA])
ok('a line the voice left out: the take says which, gives it no cut, and that person\'s voice is not done')

// ---- The film: refused with the words, before anything is rendered; the hand-off says it too.
const refused = await node('render.mjs', '.storyboard/drama', '--round', '1', '--variant', 'A-stop', '--quality', 'final')
assert.notEqual(refused.code, 0)
assert.ok(refused.out.includes(LAST) && refused.out.includes('Render anyway'), refused.out)
assert.ok(!existsSync(join(lab('drama'), 'final/film')), 'nothing was started')
const exported = await node('export.mjs', '.storyboard/drama/round-1', 'A-stop')
assert.equal(exported.code, 0, exported.out)
assert.ok(readFileSync(join(lab('drama'), 'final/shots.md'), 'utf8').includes(`Do not post this voice-over: ${LAST}`))
ok('render.mjs makes no final film with that voice, and shots.md says not to post it')

// ---- One voice for the whole video, with a line cut short and one missing.
const plain = SHOTS.map(({ speaker: _, lines, cast, ...shot }) => ({ ...shot, vo: lines ? 'You are late again.' : shot.vo }))
lateBus(lab('one'), { shots: plain })
mock.state.voices = { Sulafat: toneTake(['The last bus', 'You are late again.', 'Then it came.'], NARRATOR, 0.5) }
await build('one')
const one = await voice('one')
assert.equal(one.code, 0, one.out)
const [take] = built('one').boards[0].takes
assert.equal(take.fault, 'Line 3 is missing from this take. The first line is cut short: “was late.” is not said. Press Make again to make it again.')
assert.deepEqual(Object.keys(take.lines), ['rain', 'talk', 'end'])
mock.state.voices = { Sulafat: toneTake(plain.map(shot => shot.vo), NARRATOR, 0.5) }
assert.equal((await voice('one')).code, 0)
assert.deepEqual(built('one').boards[0].takes.map(each => each.fault === null), [true, false], 'made again, it is whole')
ok('one voice: a missing line and one cut short are both named, and a whole take has nothing to say')

// ---- A take from before the check, whose missing line was cut from its neighbour's words, and a stand-in.
lateBus(lab('old'))
mock.state.voices = VOICES
await build('old')
assert.equal((await voice('old')).code, 0)
const oldFile = join(lab('old'), 'voice-takes/mara-take-1.json')
const { missing: _, ...old } = readJson(oldFile)
const [first, last] = old.lines
const part = { ...first, k: last.k, said: last.said, line: last.line, words: first.words.slice(-1), heard: 'again.', from: first.from + first.words.at(-1).start, to: first.to }
part.words = [{ word: 'again.', start: 0, end: 0.25 }]
const said = toneTake(['You are late again.'], MARA, 0.3)
writeFileSync(join(lab('old'), 'voice-takes/mara-take-1.mp3'), said.audio)
writeFileSync(oldFile, JSON.stringify({ ...old, lines: [{ ...first, words: first.words.slice(0, 3) }, part] }))
await build('old')
assert.deepEqual([speaker('old', 'mara').needs, speaker('old', 'mara').takes[0].fault], ['fault', LAST])
assert.equal(built('old').shots['A-stop--talk'].lines[2].voice, null, 'the neighbour\'s words never play as the line')
writeFileSync(oldFile, JSON.stringify({ ...old, missing: [], note: 'A stand-in, not final: the draft voice reads the last line.' }))
await build('old')
assert.deepEqual([speaker('old', 'mara').needs, speaker('old', 'mara').takes[0].fault], ['fault', 'Mara\'s voice is partly the free draft voice here, for timing only. Press Again to make it again.'])
assert.notEqual((await node('render.mjs', '.storyboard/old', '--round', '1', '--variant', 'A-stop', '--quality', 'final')).code, 0)
ok('a take made before the check is checked once from the words it heard, and a take with the draft voice in it is not done')

// ---- The studio: the row, Again, and the warning before the film.
mock.state.voices = { ...VOICES, Kore: toneTake(['You are late again.'], MARA, 0.3) }
await startStudio(env)
const browser = await launchChromium()
const errors = []
async function open(view, options = { viewport: { width: 1280, height: 900 } }) {
  const context = await browser.newContext({ ...options, reducedMotion: 'reduce' })
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${pathToFileURL(join(lab('drama'), 'round-1.html')).href}#b=${view}`)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const shoot = async (page, name) => {
  if (!shotsDir) return
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(shotsDir, `${name}.png`) })
}
const page = await open('export')
assert.ok((await page.locator('.film-warning').innerText()).includes(LAST))
assert.equal(await page.locator('.film-render').innerText(), 'Render anyway')
const sent = []
await page.exposeFunction('keepJob', body => sent.push(body))
await page.evaluate(() => { startJob = spec => keepJob(spec.body) })
await page.evaluate(() => { readyEdits = {}; return approveAndSend() })
assert.deepEqual(sent, [], 'the first press of Approve and send makes no film')
if (await page.evaluate(() => readyPhase()) === 'draft') assert.equal(await page.evaluate(() => readyAction().label), 'Send it anyway')
await shoot(page, 'missing-film-desktop')
await page.locator('.film-render').click()
assert.deepEqual(sent.map(body => [body.quality, body.anyway]), [['final', true]])
await page.close()
const sound = await open('sound')
const row = sound.locator('.voice-person[data-speaker="mara"]')
assert.ok((await row.innerText()).includes(LAST))
assert.match(await row.innerText(), /Not finished/)
assert.equal(await sound.locator('#voice-make').count(), 0, 'Again in the row is the one button')
await shoot(sound, 'missing-sound-desktop')
mock.state.voices.Kore = VOICES.Kore
await row.getByRole('button', { name: /again/i }).click()
await sound.waitForFunction(() => document.body.dataset.ready === 'true' && BOARD.boards[0].speakers.every(each => !each.needs) && !boardBusy(), null, { timeout: 40000 })
await sound.waitForFunction(() => !filmWarnings(currentBoard()).length)
await sound.close()
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
await voice('drama', '--speaker', 'mara', '--use', 'mara-take-1.mp3')
for (const view of ['sound', 'export']) {
  const phone = await open(view, PHONE)
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll')
  await phone.locator(view === 'sound' ? '.voice-person[data-speaker="mara"]' : '.film-warning').evaluate(node => node.scrollIntoView({ block: 'center' }))
  await shoot(phone, `missing-${view === 'sound' ? 'sound' : 'film'}-phone`)
  await phone.close()
}
assert.deepEqual(errors, [])
await browser.close()
ok('the studio: the person\'s row names the line, with Again; the film warns first and needs Render anyway')
await mock.close()
