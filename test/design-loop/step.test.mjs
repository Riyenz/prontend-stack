// The step line and the round's one main action, in every kind of round. A storyboard's script round
// at 390 x 844 and 1440 x 900, light and dark: the line names the step and what to do next on one line,
// the bar's third slot reads Approve script with no greyed Pick, approving checks the tab and changes the
// line, the same tap or key A takes it back, and with no notes Send reads Send approval. Its message holds
// the Approve script and Next lines, with notes above Next, copied and through a waiting inbox.mjs;
// the round list tags the round Approved. Then the line and the action on the storyboard's concepts, a
// frames round (Approve shot, by tap) and a round with every shot locked (Final); a design-loop round
// (Pick above Send), its concepts and a round with one variant left (Final, then Final sent); a blockout
// round, and one with one variant, which has no main action, so its slot is left out.
// studio.test.mjs runs it. Run: node test/design-loop/step.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readChanges } from '../../skills/design-loop/scripts/changes.mjs'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)

const repo = mkdtempSync(join(tmpdir(), 'studio-step-test-'))
const build = (script, round) => execFileSync(process.execPath, [join(skills, script), round], { cwd: repo, encoding: 'utf8' })
// A storyboard whose round-2 is a second script round, as in a reel after notes on its first script.
cpSync(join(here, '../storyboard/video'), join(repo, '.storyboard/script'), { recursive: true, filter: source => !source.includes('round-2') })
cpSync(join(repo, '.storyboard/script/round-1'), join(repo, '.storyboard/script/round-2'), { recursive: true })
for (const round of ['concepts', 'round-1', 'round-2']) build('storyboard/scripts/round.mjs', `.storyboard/script/${round}`)
// A storyboard with a board round, and one after it with every shot approved and locked.
cpSync(join(here, '../storyboard/video'), join(repo, '.storyboard/video'), { recursive: true })
cpSync(join(repo, '.storyboard/video/round-2'), join(repo, '.storyboard/video/round-3'), { recursive: true })
const lockedBoard = join(repo, '.storyboard/video/round-3/A-tour.board.json')
writeFileSync(lockedBoard, readFileSync(lockedBoard, 'utf8').replace(/"id": "([^"]+)",/g, '"id": "$1", "approved": true,'))
for (const round of ['round-2', 'round-3']) build('storyboard/scripts/round.mjs', `.storyboard/video/${round}`)
// A design-loop screen: concepts and a round of 2 variants, and a round with one variant left.
mkdirSync(join(repo, '.claude/skills/design-lab'), { recursive: true })
writeFileSync(join(repo, '.claude/skills/design-lab/lab.json'), JSON.stringify({ build: `node ${JSON.stringify(join(here, 'lab/build.mjs'))} {round} {dist}` }))
for (const round of ['concepts', 'round-1']) {
  cpSync(join(here, 'round-1'), join(repo, '.design-lab/billing', round), { recursive: true })
  build('design-loop/scripts/round.mjs', `.design-lab/billing/${round}`)
}
cpSync(join(here, 'round-1'), join(repo, '.design-lab/billing/round-2'), { recursive: true, filter: source => !source.includes('B-list') })
build('design-loop/scripts/round.mjs', '.design-lab/billing/round-2')
// A blockout of 2 variants, and one of a single variant.
const brief = '# Clock-in post\n\nOutput: 1080x1350, 1080x1920\n\nStyle: A bright, natural photo for a feed post.\n'
cpSync(join(here, '../blockout/round-1'), join(repo, '.blockout/post/round-1'), { recursive: true })
writeFileSync(join(repo, '.blockout/post/brief.md'), brief)
build('blockout/scripts/round.mjs', '.blockout/post/round-1')
cpSync(join(here, '../blockout/round-1'), join(repo, '.blockout/one/round-1'), { recursive: true, filter: source => !source.includes('B-split') })
writeFileSync(join(repo, '.blockout/one/brief.md'), brief)
build('blockout/scripts/round.mjs', '.blockout/one/round-1')

const browser = await launchChromium()
const errors = []
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESKTOP = { viewport: { width: 1440, height: 900 } }

// live: rounds.js and inbox.js are read, as in a real tab. Playwright's navigator.webdriver stops that, so
// it is hidden.
async function open(path, { device = DESKTOP, theme = 'light', live = false, hash = '' } = {}) {
  const context = await browser.newContext({ ...device, colorScheme: theme, permissions: ['clipboard-read', 'clipboard-write'] })
  if (live) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  // A refused connection is expected once: the send to an inbox that is gone.
  page.on('console', message => message.type() === 'error' && !message.text().includes('ERR_CONNECTION_REFUSED') && errors.push(message.text()))
  await page.goto(pathToFileURL(join(repo, path)).href + hash)
  await page.waitForSelector('body[data-ready="true"]')
  if (live) await page.waitForSelector('body[data-live="true"]')
  return page
}

const isPhone = page => page.viewportSize().width < 700
const stepLine = page => page.locator(isPhone(page) ? '#step-bar' : '#step-line').textContent()
const sendLabel = page => page.locator(isPhone(page) ? '#bar-send-label' : '#send-button .label').textContent()
// The bar's buttons as shown, each "label" with [pressed] or [disabled] when it is.
const bar = page => page.locator('#phone-bar .bar-button').evaluateAll(buttons => buttons.filter(button => button.offsetParent).map(button => button.textContent.trim() + (button.getAttribute('aria-pressed') === 'true' ? ' [pressed]' : '') + (button.disabled ? ' [disabled]' : '')))
const checked = page => page.locator('#variants .pick[aria-pressed="true"]').evaluateAll(picks => picks.filter(pick => getComputedStyle(pick).display !== 'none' && getComputedStyle(pick).opacity === '1').map(pick => pick.dataset.label))
const toastSays = (page, text) => page.waitForFunction(expected => document.getElementById('toast').textContent === expected, text, { timeout: 5000 })
const shot = async (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })

// On one line: the line's text fits its box, which is one line high, and the page has no sideways scroll.
async function oneLine(page) {
  const [scroll, client, height, lineHeight] = await page.locator('#step-bar').evaluate(line => [line.scrollWidth, line.clientWidth, line.getBoundingClientRect().height, Number.parseFloat(getComputedStyle(line).lineHeight)])
  assert.ok(scroll <= client && height <= lineHeight + 1.5, `the step line is one line: ${JSON.stringify({ scroll, client, height, lineHeight })}`)
  assert.ok(await page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth), 'no sideways scroll')
}

// Every control a finger can reach is 44 px or more each way.
function smallTargets(page) {
  return page.evaluate(() => {
    const small = []
    for (const control of document.querySelectorAll('button, a[href], input, select, textarea, [role="button"]')) {
      if (control.closest('.pin')) continue
      const rect = control.getBoundingClientRect()
      if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) continue
      const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, rect.left + rect.width / 2)), Math.min(innerHeight - 1, Math.max(0, rect.top + rect.height / 2)))
      if (!hit || !(control === hit || control.contains(hit))) continue
      if (rect.width < 43.5 || rect.height < 43.5) small.push(`${control.id || control.className || control.tagName} ${Math.round(rect.width)}x${Math.round(rect.height)}`)
    }
    return small
  })
}

// Approve script: the bar's slot on a phone, key A on a desktop.
async function approve(page) {
  if (isPhone(page)) await page.locator('#bar-action').tap()
  else await page.keyboard.press('a')
}

const SCRIPT_LINE = { phone: 'Step 2 of 4 · Script — approve it to get the frames.', desktop: 'Step 2 of 4 · Script — read it, add notes, or approve it to get the frames.' }
const APPROVED_LINE = 'Script approved · Send to get the frames.'
const APPROVE_LINE = 'Approve script: round-2 (A Tour)'
const NEXT_LINE = 'Next: build round-3 with a frame and prompts per shot, applying any notes above.'

// ---- The script round, on a phone and a desktop, light and dark.
for (const [device, size] of [['phone', PHONE], ['desktop', DESKTOP]]) {
  for (const theme of ['light', 'dark']) {
    const where = `${device} ${theme}`
    const page = await open('.storyboard/script/round-2.html', { device: size, theme })
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme)
    assert.equal(await stepLine(page), SCRIPT_LINE[device], where)
    if (device === 'phone') {
      await oneLine(page)
      assert.deepEqual(await bar(page), ['Notes', 'Shot', 'Approve script', 'Send'], `${where}: Approve script in the bar's third slot, and no greyed Pick`)
      assert.equal(await page.locator('#phone-bar button:disabled').count(), 0, `${where}: nothing in the bar is disabled`)
      const [top, line] = await Promise.all([page.locator('.topbar').boundingBox(), page.locator('#step-bar').boundingBox()])
      assert.ok(Math.abs(line.y - (top.y + top.height)) < 1, `${where}: the line sits right under the top bar`)
      assert.deepEqual(await smallTargets(page), [], `${where}: 44 px targets`)
    }
    else {
      const [panel, line] = await Promise.all([page.locator('#review-panel').boundingBox(), page.locator('#step-line').boundingBox()])
      assert.ok(Math.abs(line.y - panel.y) < 1 && line.x >= panel.x && line.x + line.width <= panel.x + panel.width + 0.5, `${where}: the line sits at the top of the left panel`)
      assert.match(await page.locator('#board-approve').textContent(), /^✓Approve scriptA$/, `${where}: the shot panel's foot holds Approve script, key A`)
      assert.equal(await page.locator('#main-action').isVisible(), false, `${where}: no second button above Send`)
      assert.equal(await page.locator('#step-bar').isVisible(), false, `${where}: the phone's line is not drawn`)
    }
    assert.deepEqual([await checked(page), await sendLabel(page)], [[], device === 'phone' ? 'Send' : 'Send to agent'])
    await shot(page, `step-script-${device}-${theme}.png`)

    await approve(page)
    await toastSays(page, 'Approved the script of A Tour. Send to get the frames.')
    assert.deepEqual([await stepLine(page), await checked(page), await sendLabel(page)], [APPROVED_LINE, ['A-tour'], 'Send approval'], `${where}: approved, the tab has its check, Send reads Send approval`)
    if (device === 'phone') {
      assert.deepEqual(await bar(page), ['Notes', 'Shot', 'Approved [pressed]', 'Send approval'])
      const fits = await page.locator('#phone-bar .bar-button').evaluateAll(buttons => buttons.every(button => [...button.querySelectorAll('.label')].every(label => label.scrollWidth <= label.clientWidth)))
      assert.equal(fits, true, `${where}: every label in the bar is whole`)
      await oneLine(page)
      assert.deepEqual(await smallTargets(page), [], `${where}: 44 px targets once approved`)
    }
    else {
      assert.match(await page.locator('#board-approve').textContent(), /^✓Script approvedA$/)
      assert.equal(await page.locator('#board-approve').getAttribute('aria-pressed'), 'true')
      assert.equal(await page.locator('#pick-text').textContent(), 'Script approved: A Tour')
    }
    await shot(page, `step-script-approved-${device}-${theme}.png`)

    // One tap, or A again, takes it back.
    await approve(page)
    await toastSays(page, 'The script is no longer approved.')
    assert.deepEqual([await stepLine(page), await checked(page), await sendLabel(page)], [SCRIPT_LINE[device], [], device === 'phone' ? 'Send' : 'Send to agent'], `${where}: undone`)

    // Send with no notes: the head, the approval and the next step.
    await approve(page)
    if (device === 'phone') await page.locator('#bar-send').tap()
    else await page.keyboard.press('ControlOrMeta+Enter')
    const message = device === 'phone'
      ? await page.locator('#copy-dialog').waitFor().then(() => page.locator('#copy-text').inputValue())
      : await toastSays(page, 'No agent is waiting. Copied your approval of the script. Paste into your agent.').then(() => page.evaluate(() => navigator.clipboard.readText()))
    assert.equal(message, `Design notes from the storyboard studio.\n\nVideo folder: .storyboard/script\nRound: round-2 (.storyboard/script/round-2.html)\n${APPROVE_LINE}\n\n${NEXT_LINE} Use the storyboard skill: in .storyboard/script, copy round-2/ to round-3/, log the approval in brief.md, draw each shot's frame, then build and check round-3.\n`, where)
    if (device === 'phone') await page.locator('#copy-close').tap()
    assert.equal(await stepLine(page), 'Script approved · sent. The frames come next.', `${where}: the line says it went`)
    await page.context().close()
    ok(`${where}: the step line, Approve script in the main slot, approve and undo, Send approval, and the message`)
  }
}
console.log(`\n----- Approve script, no notes -----\n${APPROVE_LINE}\n\n${NEXT_LINE} …\n----- end -----\n`)

// The help card lists A as Approve script.
const helpPage = await open('.storyboard/script/round-2.html')
await helpPage.keyboard.press('?')
assert.ok((await helpPage.locator('#help dd').allTextContents()).includes('Approve script: the next round draws a frame and prompts for every shot. Press again to take it back'))
await helpPage.context().close()
ok('the keys card lists A as Approve script')

// With a note, through a waiting inbox.mjs: the note above the Next line, the approval after the Round
// line. The round list then tags the round Approved.
rmSync(join(repo, '.storyboard/script/notes'), { recursive: true, force: true })
const live = await open('.storyboard/script/round-2.html', { live: true, hash: '#b=script' })
// Once an agent waits, the Make tab asks it whether there is an Atlas Cloud key; the send waits for that
// answer, as inbox.mjs ends on the send.
const atlasAsked = live.waitForResponse(response => response.url().includes('/atlas/status'))
const inbox = spawn(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), '.storyboard/script'], { cwd: repo })
let inboxOut = ''
inbox.stdout.on('data', (chunk) => { inboxOut += chunk })
const inboxExit = new Promise(done => inbox.on('exit', done))
await live.waitForFunction(() => document.body.dataset.agent === 'waiting', null, { timeout: 5000 })
await atlasAsked
await live.click('#general-button')
await live.locator('#note-text').fill('Cut the second line of the narrator in shot 3.')
await live.keyboard.press('Enter')
await live.keyboard.press('a')
assert.equal(await live.locator('#send-button .label').textContent(), 'Send to agent', 'with a note Send keeps its name')
await live.keyboard.press('ControlOrMeta+Enter')
await toastSays(live, 'Sent 1 note and your approval of the script to your agent.')
assert.equal(await inboxExit, 0)
const [head, rest] = inboxOut.split(`${APPROVE_LINE}\n`)
assert.ok(head.endsWith('Round: round-2 (.storyboard/script/round-2.html)\n') && rest, `the approval comes right after the Round line:\n${inboxOut}`)
const noteAt = rest.indexOf('Cut the second line of the narrator in shot 3.')
const nextAt = rest.indexOf(`\n${NEXT_LINE} Use the storyboard skill: in .storyboard/script, copy round-2/ to round-3/, log the approval and each note in brief.md, draw each shot's frame, then build and check round-3. In your reply, say what you changed for each note.\n`)
assert.ok(noteAt > 0 && nextAt > noteAt, `the note sits above the Next line:\n${inboxOut}`)
assert.match(inboxOut, /\nSaved to \.storyboard\/script\/notes\/[\w-]+\.md\n$/)
await live.keyboard.press('r')
await live.locator('#round-menu').waitFor()
assert.deepEqual(await live.locator('#round-menu .round-row').evaluateAll(rows => rows.map(row => [row.querySelector('.round-row-title').firstChild.textContent, row.querySelector('.round-pick')?.textContent ?? ''])), [['Round 2', 'Approved'], ['Round 1', ''], ['Concepts', '']])
await live.context().close()
ok(`with a note, inbox.mjs prints the Approve script line after Round, the note, then Next; the round list tags it Approved\n\n----- inbox.mjs output -----\n${inboxOut}----- end -----\n`)

// The round after it logs the approval in changes.json; an agent that writes pin 0 for it has it read
// as the pick, as for a Pick line.
mkdirSync(join(repo, '.storyboard/script/round-3'))
writeFileSync(join(repo, '.storyboard/script/round-3/changes.json'), JSON.stringify({ round: 'round-3', from: 'round-2', notes: [{ pin: 0, variant: 'A-tour', note: APPROVE_LINE, status: 'applied', change: 'Round 3 draws a frame for every shot' }] }))
const logged = readChanges(join(repo, '.storyboard/script/round-3'))
assert.deepEqual([logged.changes.notes[0].pin, logged.problems], ['pick', ['changes.json: note 1: pin is 0, read as "pick"; pins start at 1. Write "pick" for the pick or the script\'s approval, "general" for the general note, or null for a note from chat']])
ok('changes.json: pin 0 on the Approve script line reads as the pick')

// ---- The storyboard's other steps.
const concepts = await open('.storyboard/script/concepts.html', { device: PHONE })
assert.equal(await stepLine(concepts), 'Step 1 of 4 · Concepts — pick one to write its script.')
await oneLine(concepts)
assert.deepEqual(await bar(concepts), ['Notes', 'Shot', 'Pick', 'Send'])
await concepts.locator('#bar-action').tap()
assert.deepEqual([await stepLine(concepts), await bar(concepts)], ['Picked A Pain · Send to get its script.', ['Notes', 'Shot', 'Picked [pressed]', 'Send pick']])
await shot(concepts, 'step-concepts-phone.png')
await concepts.context().close()
ok('storyboard concepts: Step 1 of 4, Pick in the bar, then Picked and Send pick')

const frames = await open('.storyboard/video/round-2.html', { device: PHONE, hash: '#b=board' })
assert.equal(await stepLine(frames), 'Step 3 of 4 · Frames — approve each shot, or add notes.')
await oneLine(frames)
assert.deepEqual(await bar(frames), ['Notes', 'Shot', 'Approve shot', 'Send'])
await frames.locator('#bar-action').tap()
await toastSays(frames, 'Shot 1 approved. Send to agent to lock it.')
assert.deepEqual([await bar(frames), await frames.locator('.board-block[data-shot="A-tour--hook"]').getAttribute('data-approved')], [['Notes', 'Shot', 'Approved [pressed]', 'Send1'], 'asked'])
await frames.locator('#bar-action').tap()
assert.deepEqual([await bar(frames), await frames.locator('.board-block[data-shot="A-tour--hook"]').getAttribute('data-approved')], [['Notes', 'Shot', 'Approve shot', 'Send'], 'no'])
await frames.context().close()
const framesDesktop = await open('.storyboard/video/round-2.html', { hash: '#b=board' })
assert.equal(await stepLine(framesDesktop), 'Step 3 of 4 · Frames — approve each shot, or add notes for another round.')
await framesDesktop.keyboard.press('a')
assert.match(await framesDesktop.locator('#board-approve').textContent(), /Approved, not sent/, 'key A approves the shot, as before')
await framesDesktop.context().close()
ok('storyboard frames: Step 3 of 4, Approve shot in the bar approves the shot on screen and takes it back; A as before')

const locked = await open('.storyboard/video/round-3.html', { device: PHONE, hash: '#b=board' })
assert.equal(await stepLine(locked), 'Step 4 of 4 · Final — export the frames and prompts.')
assert.deepEqual(await bar(locked), ['Notes', 'Shot', 'Final', 'Send'])
assert.equal(await locked.locator('#bar-action .final-icon').isVisible(), true, 'Final shows its flag')
await locked.locator('#bar-action').tap()
await locked.locator('#final-dialog').waitFor()
assert.match(await locked.locator('#final-title').textContent(), /^Mark A Tour final and ask your agent to export it$/)
await locked.context().close()
ok('storyboard, every shot locked: Step 4 of 4 · Final, and the bar\'s Final opens the Final panel')

// ---- Design-loop and blockout.
const round = await open('.design-lab/billing/round-1.html')
assert.equal(await stepLine(round), 'Step 2 of 3 · Rounds — add notes, or pick the variant to carry forward.')
const mainAction = () => round.locator('#main-action').evaluate(button => [button.hidden ? 'hidden' : button.textContent, button.getAttribute('aria-pressed')])
assert.deepEqual(await mainAction(), ['Pick A CardK', 'false'], 'Pick above Send, on a desktop')
await round.click('#main-action')
assert.deepEqual([await mainAction(), await stepLine(round), await checked(round), await sendLabel(round)], [['Picked A CardK', 'true'], 'Picked A Card · Send to build the next round from it.', ['A-card'], 'Send pick'])
const [finalBox, actionBox, lineBox, sendBox] = await Promise.all(['#final-button', '#main-action', '#pick-line', '#send-button'].map(selector => round.locator(selector).boundingBox()))
assert.ok(finalBox.y + finalBox.height <= actionBox.y && actionBox.y + actionBox.height <= lineBox.y && lineBox.y + lineBox.height <= sendBox.y, 'Final, the pick, the Picked line, then Send')
await round.keyboard.press('k')
assert.deepEqual([await mainAction(), await stepLine(round)], [['Pick A CardK', 'false'], 'Step 2 of 3 · Rounds — add notes, or pick the variant to carry forward.'], 'K takes it back')
await round.context().close()
const designConcepts = await open('.design-lab/billing/concepts.html', { device: PHONE })
assert.deepEqual([await stepLine(designConcepts), await bar(designConcepts)], ['Step 1 of 3 · Concepts — pick one to get its variants.', ['Notes', 'Pick', 'Send']])
await designConcepts.context().close()
const oneLeft = await open('.design-lab/billing/round-2.html', { device: PHONE })
assert.deepEqual([await stepLine(oneLeft), await bar(oneLeft)], ['Step 3 of 3 · Final — add notes, or mark it final.', ['Notes', 'Final', 'Send']])
await oneLeft.locator('#bar-action').tap()
await oneLeft.locator('#final-confirm').tap()
await oneLeft.locator('#copy-dialog').waitFor()
await oneLeft.locator('#copy-close').tap()
assert.deepEqual([await stepLine(oneLeft), await bar(oneLeft)], ['Final sent · your agent builds it.', ['Notes', 'Final sent [pressed]', 'Send']])
await oneLeft.context().close()
const oneLeftDesktop = await open('.design-lab/billing/round-2.html')
assert.deepEqual([await stepLine(oneLeftDesktop), await oneLeftDesktop.locator('#main-action').isVisible()], ['Step 3 of 3 · Final — add notes, or mark it final to build it.', false], 'on a desktop Final keeps its own button, and no second one shows')
await oneLeftDesktop.context().close()
ok('design-loop: Rounds with Pick above Send; Concepts; one variant left is Final, then Final sent')

const blockout = await open('.blockout/post/round-1.html', { device: PHONE })
assert.deepEqual([await stepLine(blockout), await bar(blockout)], ['Step 2 of 4 · Rounds — add notes, or pick a variant.', ['Notes', 'Image', 'Pick', 'Send']])
await oneLine(blockout)
await blockout.context().close()
const alone = await open('.blockout/one/round-1.html', { device: PHONE })
assert.deepEqual([await stepLine(alone), await bar(alone)], ['Step 2 of 4 · Rounds — generate it, or add notes.', ['Notes', 'Image', 'Send']], 'no main action: the slot is left out')
const widths = await alone.locator('#phone-bar .bar-button').evaluateAll(buttons => buttons.filter(button => button.offsetParent).map(button => button.getBoundingClientRect().width))
assert.ok(widths[0] > 100 && Math.abs(widths[0] - widths[1]) < 1, `the others widen: ${widths}`)
await alone.context().close()
const aloneDesktop = await open('.blockout/one/round-1.html')
assert.deepEqual([await stepLine(aloneDesktop), await aloneDesktop.locator('#main-action').isVisible()], ['Step 2 of 4 · Rounds — add notes, or generate it and note the result you like.', false])
await aloneDesktop.context().close()
ok('blockout: Rounds with Pick; one variant has no main action, so the bar leaves its slot out')

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('step checks passed')
