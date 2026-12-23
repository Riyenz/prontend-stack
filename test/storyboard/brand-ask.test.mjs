// The studio asks before it keeps anything for the brand. In a temp repo with no brand file and a made-up
// plant shop, Leafy, served with mock CLIs: a round's proposals show as questions under their note or
// pick, 3 at most and never beside Always do this; Save keeps the words shown, or the voice, and reads
// Saved for every video, Undo takes it back; Not this time reads Not saved and is not asked again, for that
// note or that proposal, in this round or a later one; a value or a rule that replaces another says which,
// and Undo brings it back; what the brand file has already is not asked; a round with no proposals looks
// as it did, and nothing is written until a press. By mouse, keys and on a phone.
// storyboard.test.mjs runs it.
// Run: node test/storyboard/brand-ask.test.mjs [folder for screenshots]
import '../fake-env.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readBrand, setValue } from '../../skills/design-loop/scripts/brand-file.mjs'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { studioSandbox } from '../design-loop/serve-mocks/studio-server.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const sandbox = await studioSandbox()
const repo = join(sandbox.root, 'repo')
const video = join(repo, '.storyboard/spring')
mkdirSync(repo)
execFileSync('git', ['init', '-q'], { cwd: repo })
cpSync(join(here, 'video'), video, { recursive: true })
const file = join(repo, '.brand/brand.md')

// ---- Rounds 3 and 4, by an agent that proposes.
const RULE = 'Keep the top of the video free of text.'
const VOICE = { 'Voice name': 'Kore', Voice: 'Say this like a neighbour over the fence.' }
const note = (pin, text, more) => ({ pin, ...(Number.isInteger(pin) ? { variant: 'A-tour', screen: 'tap-in' } : {}), note: text, status: 'applied', change: 'Done', ...more })
const round = (name, from, notes) => {
  if (!existsSync(join(video, name))) cpSync(join(video, 'round-2'), join(video, name), { recursive: true })
  writeFileSync(join(video, name, 'changes.json'), JSON.stringify({ round: name, from, notes }))
  const built = spawnSync(process.execPath, [resolve(here, '../../skills/storyboard/scripts/round.mjs'), `.storyboard/spring/${name}`], { cwd: repo, env: { ...sandbox.env, PATH: `${sandbox.env.PATH}:${process.env.PATH}` }, encoding: 'utf8' })
  assert.equal(built.status, 0, built.stdout + built.stderr)
  return built.stdout + built.stderr
}
const plainBuild = round('round-2', 'round-1', [note(1, 'Lower the counter')])
assert.doesNotMatch(plainBuild, /propose|brand/, 'no brand file and no proposal: a build says nothing of either')
const NOTES = [
  note(1, 'no text up here, the subtitles already say it', { check: 'no-headline', propose: { rule: RULE } }),
  note('pick', 'Approve sound: round-2 (A Tour)', { propose: { values: VOICE } }),
  note(2, 'the plant names must be big', { propose: { rule: 'Show plant names big.' } }),
  note(3, 'move this pot left'),
  note(4, 'warmer light please', { propose: { rule: 'Use warm light.' } }),
  { ...note(5, 'faster cuts'), status: 'partly', reason: 'The clips are made', propose: { rule: 'Cut fast.' } },
]
const built = round('round-3', 'round-2', NOTES)
assert.match(built, /proposes 4 things for the brand file; the studio asks about the first 3/)
assert.match(built, /note 6: propose goes on a note applied in full/)
const wrong = round('round-4', 'round-3', [note(1, 'a', { propose: { rule: 'Same as this one here.' } }), note(2, 'b', { propose: { values: { Mood: 'calm' } } })])
assert.match(wrong, /note 1: the proposed rule seems to point at one spot/)
assert.match(wrong, /note 2: propose has no value the brand file keeps as "Mood"; write Brand colours, Display font/)
round('round-4', 'round-3', [
  note(1, 'the plant names must be big', { propose: { rule: 'Write plant names in big type.' } }),
  note(2, 'bigger names again', { propose: { rule: 'show plant names big' } }),
  note('pick', 'Approve frames: round-3 (A Tour)', { propose: { values: { 'Voice name': 'Puck' } } }),
])

// ---- Values in the file: set, replaced and taken out, with every other line as the owner wrote it.
const HAND = '# Brand\n\nMy note.\n\n<!-- Voice name: old -->\nVoice: Slow\nand soft.\nPrice: $4\n\n## Rules\n\n- Voice name: say it once.\n'
mkdirSync(join(repo, '.brand'))
writeFileSync(file, HAND)
setValue(video, 'Voice', 'Bright.')
setValue(video, 'Voice name', 'Kore')
assert.equal(readFileSync(file, 'utf8'), HAND.replace('Slow\nand soft.', 'Bright.').replace('$4\n\n', '$4\n\nVoice name: Kore\n\n'))
setValue(video, 'Voice name', null)
assert.equal(readFileSync(file, 'utf8'), HAND.replace('Slow\nand soft.', 'Bright.'))
rmSync(join(repo, '.brand'), { recursive: true })
ok('a value is kept above the rules, replaced in its place and taken out, and every other line and comment stays')

const started = sandbox.serve(['start'])
assert.equal(started.code, 0, started.err + started.out)
const labs = JSON.parse(readFileSync(join(sandbox.cache, 'labs.json'), 'utf8')).labs
const base = `http://127.0.0.1:${sandbox.port}/${sandbox.token()}/${Object.keys(labs)[0]}`
const browser = await launchChromium()
const errors = []
const DESKTOP = { viewport: { width: 1280, height: 860 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(options, name) {
  const context = await browser.newContext(options)
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${base}/${name}.html#b=board`)
  await page.waitForSelector('.always-line', { state: 'attached' })
  return page
}
const shoot = async (page, name) => {
  if (shotsDir) await page.screenshot({ path: join(shotsDir, `${name}.png`) })
}
const lines = page => page.locator('#changes-list > *').evaluateAll(rows => rows.map(row => row.querySelector('.always-line')?.innerText.replace(/\s+/g, ' ').trim() ?? null))
const at = (page, index) => page.locator(`.change-entry[data-note="${index}"] .always-line`)
const says = (page, index, text) => page.waitForFunction(([place, wanted]) => document.querySelector(`.change-entry[data-note="${place}"] .always-line`)?.innerText.includes(wanted), [index, text])
const ASK_VOICE = 'Use this voice for every video? Voice name: Kore Voice: Say this like a neighbour over the fence. Save Not this time'

// ---- An older round, and nothing kept yet.
const older = await open(DESKTOP, 'round-2')
assert.deepEqual(await lines(older), ['Always do this'], 'a round with no proposals looks as it did')
await older.context().close()

// ---- Asked, saved, undone.
const page = await open(DESKTOP, 'round-3')
assert.deepEqual(await lines(page), [`Save as a brand rule? ${RULE} Save Not this time`, ASK_VOICE, 'Save as a brand rule? Show plant names big. Save Not this time', 'Always do this', 'Always do this', null], 'a question or the quiet link, never both, and none past the third')
assert.equal(existsSync(file), false, 'to ask keeps nothing')
assert.equal(await page.locator('#brand-button').isVisible(), false)
await shoot(page, 'desktop-1-asked')
await at(page, 0).getByRole('button', { name: 'Save' }).focus()
await page.keyboard.press('Enter')
await says(page, 0, 'Saved for every video')
assert.equal((await lines(page))[0], `Saved for every video Undo ${RULE}`)
assert.deepEqual(readBrand(video).rules.map(({ text, from, check }) => [text, from, check]), [[RULE, 'storyboard/spring, round 2, pin 1', 'no-headline']], 'the words shown, not the note\'s')
assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Undo')
await at(page, 1).getByRole('button', { name: 'Save' }).click()
await says(page, 1, 'Saved for every video')
assert.deepEqual(readBrand(video).values, VOICE)
await shoot(page, 'desktop-2-saved')
await page.reload()
await says(page, 1, 'Saved for every video')
await at(page, 1).locator('button').click()
await says(page, 1, 'Use this voice for every video?')
assert.deepEqual(readBrand(video).values, {}, 'Undo takes the voice out')
await at(page, 0).locator('button').click()
await says(page, 0, 'Save as a brand rule?')
assert.deepEqual(readBrand(video).rules, [])

// ---- Refused.
await at(page, 2).getByRole('button', { name: 'Not this time' }).click()
await says(page, 2, 'Not saved')
assert.equal((await lines(page))[2], 'Not saved Undo')
await shoot(page, 'desktop-3-not-this-time')
await page.reload()
await says(page, 2, 'Not saved')
await at(page, 2).locator('button').click()
await says(page, 2, 'Save as a brand rule?')
await at(page, 2).getByRole('button', { name: 'Not this time' }).click()
await says(page, 2, 'Not saved')
assert.deepEqual(readBrand(video).rules, [])
ok('asked under a note and a pick; Save keeps what is shown, Not this time keeps nothing, and Undo asks again, after a reload too')

// ---- A later round: neither asked again; another voice says what it replaces.
await at(page, 1).getByRole('button', { name: 'Save' }).click()
await says(page, 1, 'Saved for every video')
const later = await open(DESKTOP, 'round-4')
assert.deepEqual(await lines(later), ['Always do this', 'Always do this', 'Use this voice for every video? Voice name: Puck It would replace: “Voice name: Kore” Save Not this time'], 'the same note with other words, and another note with the same rule, are not asked again')
await at(later, 2).scrollIntoViewIfNeeded()
await shoot(later, 'desktop-4-would-replace')
await at(later, 2).getByRole('button', { name: 'Save' }).click()
await says(later, 2, 'Saved for every video')
assert.deepEqual(readBrand(video).values, { ...VOICE, 'Voice name': 'Puck' })
await at(later, 2).locator('button').click()
await says(later, 2, 'It would replace')
assert.deepEqual(readBrand(video).values, VOICE, 'Undo brings the older voice back')
// Your rules lists a kept value too.
await later.locator('#brand-button').click()
await later.locator('.brand-rule').nth(1).waitFor()
assert.deepEqual((await later.locator('.brand-words').allTextContents()).sort(), ['Voice name: Kore', 'Voice: Say this like a neighbour over the fence.'])
await shoot(later, 'desktop-5-your-rules')
const named = later.locator('.brand-rule', { hasText: 'Voice name' })
await named.getByText('Edit').click()
await later.locator('.brand-form textarea').fill('Leda')
await later.keyboard.press('Enter')
await later.getByText('Voice name: Leda', { exact: true }).waitFor()
await named.getByText('Remove').click()
await later.locator('.brand-removed button').click()
await later.getByText('Voice name: Leda', { exact: true }).waitFor()
assert.equal(readBrand(video).values['Voice name'], 'Leda')
await later.context().close()
await page.context().close()
ok('neither a refused note nor a refused rule is asked again later; another value says what it replaces, and Undo brings that back; Your rules lists kept values')

// ---- On a phone, with an older rule in the way.
round('round-5', 'round-4', [note(1, 'text goes on top now', { propose: { rule: 'Put text at the top.' } }), note(2, 'say the shop well', { propose: { rule: 'Say the shop\'s name clearly.' } })])
writeFileSync(file, '# Brand\n\n## Rules\n\n- Put text at the bottom. (2026-01-02, storyboard/winter, round 2, pin 1)\n')
const phone = await open(PHONE, 'round-5')
await phone.locator('#bar-notes').tap()
await says(phone, 0, 'It would replace: “Put text at the bottom.”')
await at(phone, 1).scrollIntoViewIfNeeded()
await phone.waitForTimeout(400)
await shoot(phone, 'phone-1-asked')
for (const button of await phone.locator('.ask-answers button').all()) assert.ok((await button.boundingBox()).height >= 44, 'a target of 44 px')
assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll')
await at(phone, 0).getByRole('button', { name: 'Save' }).tap()
await says(phone, 0, 'Saved for every video')
await at(phone, 1).getByRole('button', { name: 'Not this time' }).tap()
await says(phone, 1, 'Not saved')
assert.deepEqual(readBrand(video).rules.map(item => item.text), ['Put text at the top.'])
await shoot(phone, 'phone-2-both-answers')
await at(phone, 0).locator('button').tap()
await says(phone, 0, 'It would replace')
assert.deepEqual(readBrand(video).rules.map(item => item.text), ['Put text at the bottom.'])
await phone.context().close()
ok('the same on a phone at 390 px, by tap, with a rule that replaces an older one')

// ---- What the server refuses.
const ask = async (body) => {
  const response = await fetch(`${base}/api/brand`, { method: 'POST', body: JSON.stringify({ round: 'round-5', ...body }) })
  return [response.status, (await response.json()).error]
}
const kept = readFileSync(file, 'utf8')
assert.deepEqual(await ask({ action: 'accept', index: 0, note: 'words of a page' }), [409, 'This round was built again. Reload the page.'])
assert.deepEqual(await ask({ action: 'accept', index: 1, note: 'say the shop well' }), [409, 'This was answered already. Reload the page.'])
assert.deepEqual(await ask({ action: 'save', index: 0, note: 'text goes on top now' }), [409, 'Answer the question under this note.'])
assert.equal(readFileSync(file, 'utf8'), kept)
await sandbox.serve(['stop'])
await browser.close()
assert.deepEqual(errors, [])
ok('the server keeps only what the round proposed, once')
