// The pick: in a round, the one variant to carry forward, from the Pick check on its tab or key K; on the
// concepts page, the concept used, from the step bar's primary. Builds design-loop concepts and rounds
// and a blockout round in a temp repo, then checks: picking by click and by key, moving it and clearing
// it, one pick per page; the tab's state and what a screen reader gets; the Picked line above Send notes
// and its label; the message's Pick and Next lines, with and without notes, on the concepts page and in
// a round, copied, in the copy box and through a waiting inbox.mjs; the pick after a reload and after a
// new round; the round list's Picked tag; Final as before; light and dark; a blockout round, whose Send
// takes the variant on screen instead; and a page with one variant offers no pick. studio.test.mjs runs it.
// Run: node test/design-loop/pick.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })

const repo = mkdtempSync(join(tmpdir(), 'studio-pick-test-'))
const build = (script, round) => execFileSync(process.execPath, [join(skills, script), round], { cwd: repo, encoding: 'utf8' })
mkdirSync(join(repo, '.claude/skills/design-lab'), { recursive: true })
writeFileSync(join(repo, '.claude/skills/design-lab/lab.json'), JSON.stringify({ build: `node ${JSON.stringify(join(here, 'lab/build.mjs'))} {round} {dist}` }))
const designRound = (folder, round) => {
  cpSync(join(here, 'round-1'), join(repo, '.design-lab', folder, round), { recursive: true })
  build('design-loop/scripts/round.mjs', `.design-lab/${folder}/${round}`)
}
designRound('billing', 'concepts')
designRound('billing', 'round-1')
designRound('fresh', 'concepts')
mkdirSync(join(repo, '.design-lab/single/round-1'), { recursive: true })
writeFileSync(join(repo, '.design-lab/single/round-1/A-only.html'), '<main class="page"><h1>Only one</h1></main>\n')
build('design-loop/scripts/round.mjs', '.design-lab/single/round-1')
cpSync(join(here, '../blockout/round-1'), join(repo, '.blockout/post/round-1'), { recursive: true })
writeFileSync(join(repo, '.blockout/post/brief.md'), '# Clock-in post\n\nOutput: 1080x1350, 1080x1920\n\nStyle: A bright, natural photo for a feed post.\n')
build('blockout/scripts/round.mjs', '.blockout/post/round-1')
const fileUrl = path => pathToFileURL(join(repo, path)).href

const browser = await launchChromium()
const errors = []

// live: rounds.js is read, so the round list shows and a new round moves the tab. Playwright's
// navigator.webdriver stops that, so it is hidden.
async function openStudio(path, { clipboard = true, live = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, permissions: clipboard ? ['clipboard-read', 'clipboard-write'] : [] })
  if (live) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  if (!clipboard) {
    await context.addInitScript(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'))
      document.execCommand = () => false
    })
  }
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  // A refused connection is expected once: the send to an inbox that is gone.
  page.on('console', message => message.type() === 'error' && !message.text().includes('ERR_CONNECTION_REFUSED') && errors.push(message.text()))
  await page.goto(fileUrl(path))
  await page.waitForSelector('body[data-ready="true"]')
  return page
}

// Each tab's Pick check as a screen reader gets it, its tooltip, and whether it shows.
const picks = page => page.locator('#variants .pick').evaluateAll(buttons => buttons.map(button => `${button.dataset.label}: ${button.getAttribute('aria-label')}, pressed ${button.getAttribute('aria-pressed')}, "${button.title}", ${getComputedStyle(button).opacity === '1' ? 'shown' : 'hidden'}`))
const pickLine = async page => await page.locator('#pick-line').isVisible() ? page.locator('#pick-text').textContent() : null
// Send notes' label, or null while it is hidden, with nothing new to send.
const sendLabel = async page => await page.locator('#send-button').isVisible() ? page.locator('#send-button .label').textContent() : null
const toastSays = (page, text) => page.waitForFunction(expected => document.getElementById('toast').textContent === expected, text, { timeout: 5000 })
const clipboard = page => page.evaluate(() => navigator.clipboard.readText())
const away = page => page.mouse.move(800, 700)
async function screenNote(page, text) {
  await page.click('#screen-button')
  await page.locator('#note-text').fill(text)
  await page.keyboard.press('Enter')
  await page.locator('#note-text').waitFor({ state: 'hidden' })
}
async function shot(page, name) {
  if (shotsDir) await page.screenshot({ path: join(shotsDir, name) })
}

// ---- A round: a Pick check at each tab's right end, shown on hover and focus.
const page = await openStudio('.design-lab/billing/round-1.html', { live: true })
await page.waitForSelector('body[data-live="true"]')
await away(page)
assert.deepEqual(await picks(page), [
  'A-card: Pick A Card, pressed false, "Pick A Card to carry forward, key K", hidden',
  'B-list: Pick B List, pressed false, "Pick B List to carry forward, key K", hidden',
], 'no pick yet, and the checks hide until hovered')
assert.deepEqual([await pickLine(page), await sendLabel(page)], [null, null], 'nothing to send, so no Send')
const [tabBox, checkBox] = await Promise.all(['#variants [data-label="B-list"][data-index]', '#variants .pick[data-label="B-list"]'].map(selector => page.locator(selector).boundingBox()))
assert.ok(checkBox.x > tabBox.x + tabBox.width / 2 && tabBox.x + tabBox.width - (checkBox.x + checkBox.width) <= 6 && checkBox.y >= tabBox.y && checkBox.y + checkBox.height <= tabBox.y + tabBox.height, `the check sits inside the tab, at its right end: ${JSON.stringify([tabBox, checkBox])}`)
await page.hover('#variants [data-label="B-list"][data-index]')
assert.deepEqual((await picks(page)).map(row => row.split(', ').pop()), ['hidden', 'shown'], 'hover on a tab shows its check')
console.log('ok  a Pick check at the right end of each tab, shown on hover')

// A click picks without switching the variant; the check stays filled with the pointer gone.
await page.click('#variants .pick[data-label="B-list"]')
await toastSays(page, 'Picked B List. Send it for the next round.')
await away(page)
assert.equal(await page.evaluate(() => document.body.dataset.variant), 'A-card', 'a pick does not switch the variant')
assert.deepEqual(await picks(page), [
  'A-card: Pick A Card, pressed false, "Pick A Card to carry forward, key K", hidden',
  'B-list: Picked, pressed true, "Picked", shown',
])
assert.equal(await page.getByRole('button', { name: 'Picked', exact: true, pressed: true }).count(), 1, 'a screen reader hears Picked, pressed')
assert.deepEqual([await pickLine(page), await sendLabel(page)], ['Picked: B List', 'Send pick · next round from B'], 'the line above Send names the pick, and Send says Send pick')
const [notesBox, lineBox, sendBox] = await Promise.all(['#notes-panel', '#pick-line', '#send-button'].map(selector => page.locator(selector).boundingBox()))
assert.ok(lineBox.y >= notesBox.y && lineBox.y + lineBox.height <= sendBox.y && sendBox.y + sendBox.height <= notesBox.y + notesBox.height, `the Picked line sits above Send, both in Notes: ${JSON.stringify([notesBox, lineBox, sendBox])}`)
assert.deepEqual(await page.locator('#pick-line').evaluate(line => [getComputedStyle(line).fontSize, getComputedStyle(line).fontWeight]), ['12px', '500'], 'the line is quiet: small, regular weight')
if (shotsDir) {
  await page.hover('#variants [data-label="A-card"][data-index]')
  await shot(page, 'pick-round-light.png')
  await away(page)
}

// One pick per page: K picks the variant on screen and moves it; K again clears it.
await page.keyboard.press('k')
await toastSays(page, 'Picked A Card. Send it for the next round.')
assert.deepEqual((await picks(page)).map(row => row.split(', ')[1]), ['pressed true', 'pressed false'], 'K moves the pick to the variant on screen')
assert.equal(await page.locator('#variants .pick[aria-pressed="true"]').count(), 1, 'one pick per page')
assert.equal(await pickLine(page), 'Picked: A Card')
await page.keyboard.press('k')
await toastSays(page, 'Cleared the pick.')
assert.equal(await page.locator('#variants .pick[aria-pressed="true"]').count(), 0, 'K on the picked variant clears it')
assert.deepEqual([await pickLine(page), await sendLabel(page)], [null, null])
// The same check again clears it; so does Clear.
await page.click('#variants .pick[data-label="B-list"]')
await page.click('#variants .pick[data-label="B-list"]')
assert.equal(await page.locator('#variants .pick[aria-pressed="true"]').count(), 0, 'a second click on the picked check clears it')
await page.keyboard.press('2')
await page.keyboard.press('k')
assert.equal(await pickLine(page), 'Picked: B List')
await page.click('#pick-clear')
assert.deepEqual([await page.locator('#variants .pick[aria-pressed="true"]').count(), await pickLine(page), await sendLabel(page)], [0, null, null], 'Clear clears it')
// By keyboard: Tab from a tab reaches its check, which shows while it has focus.
await page.keyboard.press('1')
await page.focus('#variants [data-label="A-card"][data-index]')
await page.keyboard.press('Tab')
assert.deepEqual(await page.evaluate(() => [document.activeElement.className, document.activeElement.dataset.label]), ['pick', 'A-card'])
assert.equal((await picks(page))[0].split(', ').pop(), 'shown', 'the check shows on focus')
await page.keyboard.press('Enter')
assert.equal(await pickLine(page), 'Picked: A Card', 'Enter on the focused check picks')
await page.keyboard.press('Enter')
assert.equal(await pickLine(page), null)
console.log('ok  pick by click and by key K, move it, clear it by the same check, K or Clear; one pick per page; Tab reaches the check')

// A reload keeps the pick, saved with the notes.
await page.click('#variants .pick[data-label="B-list"]')
await page.reload()
await page.waitForSelector('body[data-ready="true"]')
await away(page)
assert.deepEqual([(await picks(page))[1], await pickLine(page), await sendLabel(page)], ['B-list: Picked, pressed true, "Picked", shown', 'Picked: B List', 'Send pick · next round from B'], 'a reload keeps the pick')
console.log('ok  a reload keeps the pick')

// Send pick with no notes and no agent waiting: the message is the head, the pick and the next step.
await page.keyboard.press('ControlOrMeta+Enter')
await toastSays(page, 'Couldn\'t reach your agent. The message is copied: paste it in its chat.')
const pickOnly = await clipboard(page)
assert.equal(pickOnly, 'Design notes from the design-loop studio.\n\nScreen folder: .design-lab/billing\nRound: round-1 (.design-lab/billing/round-1.html)\nPick: B List\n\nNext: build the next round from B-list only, applying any notes above. Use the design-loop skill: in .design-lab/billing, copy round-1/ to round-2/, log the pick in brief.md, then build and check round-2.\n')
assert.equal(await pickLine(page), 'Picked: B List Sent')
await page.keyboard.press('r')
await page.locator('#round-menu').waitFor()
const pickTags = () => page.locator('#round-menu .round-row').evaluateAll(rows => rows.map(row => [row.querySelector('.round-row-title').firstChild.textContent, row.querySelector('.round-pick')?.textContent ?? '']))
assert.deepEqual(await pickTags(), [['Round 1', 'Picked B'], ['Concepts', '']], 'the round list tags the round with its pick')
assert.deepEqual(await page.locator('#round-menu .round-pick').evaluate(tag => [tag.title, getComputedStyle(tag).backgroundColor, getComputedStyle(tag).textTransform]), ['B List went to your agent as the pick', 'rgba(0, 0, 0, 0)', 'none'], 'the tag is quiet, like Final')
await shot(page, 'pick-round-list.png')
await page.keyboard.press('Escape')
console.log(`ok  Send pick copies the pick alone; the round list tags the round Picked B\n\n----- pick, copied -----\n${pickOnly}----- end -----\n`)

// With a note, Send counts it and the pick goes with the note, straight to a waiting inbox.mjs.
await screenNote(page, 'Take the total from this card.')
assert.equal(await sendLabel(page), 'Send 1 note · next round from B', 'with a note Send counts it, and the pick goes with it')
const inbox = spawn(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), '.design-lab/billing'], { cwd: repo })
let inboxOut = ''
inbox.stdout.on('data', (chunk) => { inboxOut += chunk })
const inboxExit = new Promise(resolve => inbox.on('exit', resolve))
await page.waitForFunction(() => document.body.dataset.agent === 'listening', null, { timeout: 5000 })
await page.keyboard.press('ControlOrMeta+Enter')
await toastSays(page, 'Sent 1 note and your pick of B List to your agent.')
assert.equal(await inboxExit, 0)
for (const part of [
  'Design notes from the design-loop studio.\n\nScreen folder: .design-lab/billing\nRound: round-1 (.design-lab/billing/round-1.html)\nPick: B List\n\n## Variant A-card\n',
  '- Pin 1, whole screen: Take the total from this card.\n',
  '\nNext: build the next round from B-list only, applying any notes above. Use the design-loop skill: in .design-lab/billing, copy round-1/ to round-2/, log the pick and each note in brief.md, then build and check round-2. In your reply, say what you changed for each note.\n',
]) assert.ok(inboxOut.includes(part), `inbox.mjs output lacks: ${part}\n${inboxOut}`)
assert.equal(readdirSync(join(repo, '.design-lab/billing/notes')).filter(name => name.endsWith('.md')).length, 1, 'inbox.mjs saves the message')
console.log(`ok  with a note Send counts it, and the pick goes with it through a waiting inbox.mjs\n\n----- inbox.mjs output -----\n${inboxOut}----- end -----\n`)

// Final is the step bar's primary, Mark B final: on the picked variant it sends the final as before, with
// no Pick line.
await page.waitForFunction(() => document.body.dataset.agent === 'away', null, { timeout: 5000 })
await page.keyboard.press('2')
assert.equal(await page.locator('#step-primary .label').textContent(), 'Mark B final')
await page.keyboard.press('f')
await page.locator('#final-dialog').waitFor()
assert.deepEqual([await page.locator('#final-title').textContent(), await page.locator('#final-next').textContent(), await page.locator('#final-confirm').textContent()], ['Mark B List final?', 'Your agent builds it in the repo, following the brief.', 'Mark final and copy'])
await page.click('#final-confirm')
await toastSays(page, 'Couldn\'t reach your agent. The message is copied: paste it in its chat.')
const finalText = await clipboard(page)
assert.ok(finalText.startsWith('Design final from the design-loop studio.\n') && !finalText.includes('Pick:'), finalText)
assert.equal(await pickLine(page), 'Picked: B List Sent', 'Final leaves the pick as it is')
console.log('ok  Final on the picked variant works as before')

// A new round starts with no pick; the round before keeps its pick and its tag.
cpSync(join(here, 'round-1'), join(repo, '.design-lab/billing/round-2'), { recursive: true })
build('design-loop/scripts/round.mjs', '.design-lab/billing/round-2')
await page.waitForURL(/round-2\.html/, { timeout: 5000 })
await page.waitForSelector('body[data-ready="true"]')
await page.waitForFunction(() => document.querySelector('#round-count')?.textContent === 'of 2')
assert.deepEqual([await page.locator('#variants .pick[aria-pressed="true"]').count(), await pickLine(page), await sendLabel(page)], [0, null, null], 'a new round starts with no pick')
await page.keyboard.press('r')
await page.locator('#round-menu').waitFor()
assert.deepEqual(await pickTags(), [['Round 2', ''], ['Round 1', 'Picked B'], ['Concepts', '']], 'the round list keeps the tag on the round the pick went from')
await page.keyboard.press('Escape')
await page.keyboard.press('ArrowLeft')
await page.waitForURL(/round-1\.html/)
await page.waitForSelector('body[data-ready="true"]')
assert.equal(await pickLine(page), 'Picked: B List In round 2', 'round 1 keeps its pick, now in round 2')
await page.context().close()
console.log('ok  a new round starts with no pick; round 1 keeps its pick and its tag')

// ---- The concepts page: no Pick check; the step bar's primary uses the concept on screen, named by its
// place, and round 1 comes next.
async function useConcept(page, number) {
  await page.keyboard.press(String(number))
  await page.click('#step-primary')
  await page.locator('#final-dialog').waitFor()
  await page.click('#final-confirm')
}
const concepts = await openStudio('.design-lab/fresh/concepts.html')
assert.deepEqual([await concepts.locator('#variants .pick').first().isVisible(), await pickLine(concepts), await sendLabel(concepts)], [false, null, null], 'no Pick check and nothing to send')
await concepts.keyboard.press('k')
assert.equal(await concepts.locator('#toast').isVisible(), false, 'K picks nothing on the concepts page')
await concepts.keyboard.press('2')
assert.equal(await concepts.locator('#step-primary .label').textContent(), 'Use concept B')
await concepts.keyboard.press('f')
await concepts.locator('#final-dialog').waitFor()
assert.deepEqual([await concepts.locator('#final-title').textContent(), await concepts.locator('#final-next').textContent(), await concepts.locator('#final-screens').isVisible(), await concepts.locator('#final-confirm').textContent()], ['Use concept B List?', 'Your agent builds 3 variants of it, and you move on to Rounds.', false, 'Use and copy'])
await concepts.click('#final-confirm')
await toastSays(concepts, 'Couldn\'t reach your agent. The message is copied: paste it in its chat.')
const conceptOnly = await clipboard(concepts)
assert.equal(conceptOnly, 'Design notes from the design-loop studio.\n\nScreen folder: .design-lab/fresh\nRound: concepts (.design-lab/fresh/concepts.html)\nPick: concept 2 (B List)\n\nNext: build round-1 as 3 variants of the picked concept, applying any notes above. Use the design-loop skill: log the pick in .design-lab/fresh/brief.md, then build and check round-1.\n')
assert.equal(await concepts.locator('#step-primary').textContent(), 'Sent', 'the primary goes quiet')
assert.match(await concepts.locator('#agent-text').textContent(), /^Copied at \d\d:\d\d\. Paste it in your agent's chat: this tab moves on when round 1 is built\.$/, 'the status bar says the message was copied, and what it waits for')
await concepts.evaluate(() => setOutbox(null))
assert.equal(await concepts.locator('#step-now').textContent(), 'Sent · your agent builds 3 variants of B List. This tab moves to them.', 'then the sentence says what comes')
await concepts.context().close()
const withNote = await openStudio('.design-lab/fresh/concepts.html')
await screenNote(withNote, 'Take the headline from this one.')
assert.equal(await sendLabel(withNote), 'Send 1 note · another round')
await useConcept(withNote, 2)
await toastSays(withNote, 'Couldn\'t reach your agent. The message is copied: paste it in its chat.')
const conceptNotes = await clipboard(withNote)
assert.ok(conceptNotes.includes('Round: concepts (.design-lab/fresh/concepts.html)\nPick: concept 2 (B List)\n\n## Variant A-card\n'), conceptNotes)
assert.ok(conceptNotes.endsWith('\nNext: build round-1 as 3 variants of the picked concept, applying any notes above. Use the design-loop skill: log the pick and each note in .design-lab/fresh/brief.md, then build and check round-1. In your reply, say what you changed for each note.\n'), conceptNotes)
assert.equal(await sendLabel(withNote), null, 'the note went with it')
await withNote.context().close()
console.log(`ok  on the concepts page the step bar's Use concept names the concept by number, with round 1 next, alone or with a note on another concept\n\n----- concept pick, copied -----\n${conceptOnly}----- end -----\n`)

// The clipboard blocked: the copy box holds the message with its pick.
const blocked = await openStudio('.design-lab/fresh/concepts.html', { clipboard: false })
await useConcept(blocked, 1)
await blocked.locator('#copy-dialog').waitFor()
const boxed = await blocked.locator('#copy-text').inputValue()
assert.ok(boxed.includes('Pick: concept 1 (A Card)\n\nNext: build round-1 as 3 variants of the picked concept'), boxed)
await blocked.context().close()
console.log('ok  with the clipboard blocked the copy box holds the pick')

// ---- A blockout round: no Pick check and K does nothing; Send takes the variant on screen and says so,
// with the blockout skill next. Light and dark.
const blockout = await openStudio('.blockout/post/round-1.html')
await blockout.keyboard.press('2')
assert.deepEqual([await blockout.locator('#variants .pick').first().isVisible(), await pickLine(blockout)], [false, null], 'no Pick check and no Picked line')
await blockout.keyboard.press('k')
assert.equal(await blockout.locator('#toast').isVisible(), false, 'K picks nothing')
assert.equal(await sendLabel(blockout), 'Next round from B', 'Send names the variant on screen')
for (const theme of ['light', 'dark']) {
  if (await blockout.evaluate(() => document.documentElement.dataset.theme) !== theme) await blockout.keyboard.press('l')
  await shot(blockout, `pick-blockout-${theme}.png`)
}
await blockout.keyboard.press('ControlOrMeta+Enter')
await toastSays(blockout, 'Couldn\'t reach your agent. The message is copied: paste it in its chat.')
assert.equal(await clipboard(blockout), 'Design notes from the blockout studio.\n\nImage folder: .blockout/post\nRound: round-1 (.blockout/post/round-1.html)\nPick: B Split\n\nNext: build the next round from B-split only, applying any notes above. Use the blockout skill: in .blockout/post, copy round-1/ to round-2/, log the pick in brief.md, then build and check round-2.\n')
await blockout.context().close()
console.log('ok  a blockout round has no Pick: Send reads Next round from B, for the variant on screen, and its message names the blockout skill')

// ---- One variant: nothing to pick between, so no check and K does nothing.
const single = await openStudio('.design-lab/single/round-1.html')
assert.deepEqual([await single.locator('#variants .pick').count(), await single.locator('#variants .pick').isVisible()], [1, false], 'the check is not shown')
await single.keyboard.press('k')
assert.deepEqual([await pickLine(single), await single.locator('#toast').isVisible()], [null, false], 'K picks nothing')
await single.context().close()
console.log('ok  a page with one variant shows no Pick check, and K does nothing')

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('pick checks passed')
