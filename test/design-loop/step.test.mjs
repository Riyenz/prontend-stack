// The step bar and the step's primary, in every kind of round. Each storyboard step (Idea, Script,
// Frames, Make, then Export once sent) at 390 x 844 and 1440 x 900, light and dark: the stepper's
// state, the sentence of what to do now, the primary's label in full and short, its confirm, the
// message it sends with its decision and Next lines, and the step bar once it went. On a phone the bar
// folds to one line under the top bar, which opens the steps; the primary is the foot bar's last button.
// Then: Send notes shows only with something new to send, and notes go with an approval, also through a
// waiting inbox.mjs; Approve this shot still locks one shot; the round list names each round's step and
// done steps link to their latest page; and design-loop and blockout pages get the bar with their own
// steps and words. studio.test.mjs runs it. Run: node test/design-loop/step.test.mjs [folder for screenshots]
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
// A storyboard with a board round, and one after it with every shot approved and locked: the Make step.
cpSync(join(here, '../storyboard/video'), join(repo, '.storyboard/video'), { recursive: true })
cpSync(join(repo, '.storyboard/video/round-2'), join(repo, '.storyboard/video/round-3'), { recursive: true })
const lockedBoard = join(repo, '.storyboard/video/round-3/A-tour.board.json')
writeFileSync(lockedBoard, readFileSync(lockedBoard, 'utf8').replace(/"id": "([^"]+)",/g, '"id": "$1", "approved": true,'))
for (const round of ['concepts', 'round-1', 'round-2', 'round-3']) build('storyboard/scripts/round.mjs', `.storyboard/video/${round}`)
// A design-loop screen: concepts and a round of 2 variants, and a round with one variant left.
mkdirSync(join(repo, '.claude/skills/design-lab'), { recursive: true })
writeFileSync(join(repo, '.claude/skills/design-lab/lab.json'), JSON.stringify({ build: `node ${JSON.stringify(join(here, 'lab/build.mjs'))} {round} {dist}` }))
for (const round of ['concepts', 'round-1']) {
  cpSync(join(here, 'round-1'), join(repo, '.design-lab/billing', round), { recursive: true })
  build('design-loop/scripts/round.mjs', `.design-lab/billing/${round}`)
}
cpSync(join(here, 'round-1'), join(repo, '.design-lab/billing/round-2'), { recursive: true, filter: source => !source.includes('B-list') })
build('design-loop/scripts/round.mjs', '.design-lab/billing/round-2')
// A blockout's concepts and a round of 2 variants, and one of a single variant.
const brief = '# Clock-in post\n\nOutput: 1080x1350, 1080x1920\n\nStyle: A bright, natural photo for a feed post.\n'
for (const round of ['concepts', 'round-1']) cpSync(join(here, '../blockout/round-1'), join(repo, '.blockout/post', round), { recursive: true })
writeFileSync(join(repo, '.blockout/post/brief.md'), brief)
for (const round of ['concepts', 'round-1']) build('blockout/scripts/round.mjs', `.blockout/post/${round}`)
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
// The steps as "state name", with * on the current one: "done Idea", "current* Script", "later Frames".
const stepper = page => page.locator('#stepper li').evaluateAll(items => items.map(item => `${item.dataset.state}${item.hasAttribute('aria-current') ? '*' : ''} ${item.textContent}`))
const sentence = page => page.locator('#step-now').textContent()
const primary = page => page.locator(isPhone(page) ? '#bar-action .label' : '#step-primary .label').textContent()
// The foot bar's buttons as shown, by their labels.
const bar = page => page.locator('#phone-bar .bar-button').evaluateAll(buttons => buttons.filter(button => button.offsetParent).map(button => button.querySelector('.label').textContent))
const sendLabel = async page => await page.locator(isPhone(page) ? '#bar-send' : '#send-button').isVisible() ? page.locator(isPhone(page) ? '#bar-send-label' : '#send-button .label').textContent() : null
const toastSays = (page, text) => page.waitForFunction(expected => document.getElementById('toast').textContent === expected, text, { timeout: 5000 })
const shot = async (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
const tap = (page, selector) => isPhone(page) ? page.locator(selector).tap() : page.click(selector)

// The one filled red button: the step's primary. Nothing else on the page has the accent as its fill.
async function onePrimary(page) {
  const filled = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('span'))
    probe.style.color = 'var(--accent)'
    const accent = getComputedStyle(probe).color
    probe.remove()
    return [...document.querySelectorAll('button')].filter(button => button.offsetParent && getComputedStyle(button).backgroundColor === accent).map(button => button.id || button.className)
  })
  assert.deepEqual(filled, [isPhone(page) ? 'bar-action' : 'step-primary'], 'the primary is the one filled red button')
}

// Every control a finger can reach is 44 px or more each way, and the page has no sideways scroll.
async function phoneFits(page, where) {
  const small = await page.evaluate(() => {
    const found = []
    for (const control of document.querySelectorAll('button, a[href], input, select, textarea, [role="button"]')) {
      if (control.closest('.pin')) continue
      const rect = control.getBoundingClientRect()
      if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) continue
      const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, rect.left + rect.width / 2)), Math.min(innerHeight - 1, Math.max(0, rect.top + rect.height / 2)))
      if (!hit || !(control === hit || control.contains(hit))) continue
      if (rect.width < 43.5 || rect.height < 43.5) found.push(`${control.id || control.className || control.tagName} ${Math.round(rect.width)}x${Math.round(rect.height)}`)
    }
    return found
  })
  assert.deepEqual(small, [], `${where}: 44 px targets`)
  assert.ok(await page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth), `${where}: no sideways scroll`)
  const whole = await page.locator('#phone-bar .bar-button .label, #step-toggle .label').evaluateAll(labels => labels.filter(label => label.offsetParent).every(label => label.scrollWidth <= label.clientWidth))
  assert.equal(whole, true, `${where}: every label in the bars is whole`)
}

// The confirm: its question, what happens next, the notes line, and its button. Then confirm it and read
// the message, from the copy sheet on a phone or the clipboard on a desktop.
async function confirmPrimary(page, expected) {
  await page.keyboard.press('f')
  await page.locator('#final-dialog').waitFor()
  const notesLine = await page.locator('#final-notes').isVisible() ? await page.locator('#final-notes').textContent() : null
  assert.deepEqual([await page.locator('#final-title').textContent(), await page.locator('#final-next').textContent(), notesLine, await page.locator('#final-confirm').textContent()], expected.confirm)
  await tap(page, '#final-confirm')
  if (isPhone(page)) {
    await page.locator('#copy-dialog').waitFor()
    const text = await page.locator('#copy-text').inputValue()
    await page.locator('#copy-close').tap()
    return text
  }
  await toastSays(page, expected.toast)
  return page.evaluate(() => navigator.clipboard.readText())
}

const STEPS = ['Idea', 'Script', 'Frames', 'Make', 'Export']
const states = (current, done = false) => STEPS.map((name, index) => `${index < current || (index === current && done) ? 'done' : index === current ? 'current' : 'later'}${index === current ? '*' : ''} ${name}`)
const MAKE_SENTENCE = /^0 of 4 shots have a final clip\. Left to make: the voice-over, 3 pictures and 4 final clips, about \$\d+\.\d\d\. Then export\.$/
const STORYBOARD = [
  {
    step: 0,
    path: '.storyboard/script/concepts.html',
    now: 'Add notes for new ideas, or use the one on screen to get its script.',
    label: 'Use idea A',
    short: 'Use A',
    confirm: ['Use idea A Pain?', 'Your agent writes its A/V script, timed, and you move on to Script.', null, 'Use and copy'],
    toast: 'Couldn\'t reach your agent. The message is copied: paste it in its chat.',
    message: 'Design notes from the storyboard studio.\n\nVideo folder: .storyboard/script\nRound: concepts (.storyboard/script/concepts.html)\nPick: concept 1 (A Pain)\n\nNext: build round-1 as the A/V script of the picked concept, applying any notes above. Use the storyboard skill: log the pick in .storyboard/script/brief.md, then build and check round-1.\n',
    sent: 'Sent · your agent writes the script of A Pain. This tab moves to it.',
  },
  {
    step: 1,
    path: '.storyboard/script/round-2.html',
    now: 'Read the script and add notes for another draft, or approve it to draw the frames.',
    label: 'Approve script',
    short: 'Approve',
    confirm: ['Approve the script?', 'Your agent draws a frame and prompts for every shot, and you move on to Frames.', null, 'Approve and copy'],
    toast: 'Couldn\'t reach your agent. The message is copied: paste it in its chat.',
    message: 'Design notes from the storyboard studio.\n\nVideo folder: .storyboard/script\nRound: round-2 (.storyboard/script/round-2.html)\nApprove script: round-2 (A Tour)\n\nNext: build round-3 with a frame and prompts per shot, applying any notes above. Use the storyboard skill: in .storyboard/script, copy round-2/ to round-3/, log the approval in brief.md, draw each shot\'s frame, then build and check round-3.\n',
    sent: 'Sent · your agent draws a frame for every shot. This tab moves to them.',
  },
  {
    step: 2,
    path: '.storyboard/video/round-2.html',
    hash: '#b=board',
    now: 'Add notes on a frame for another round, or approve the frames to make the pictures and clips.',
    label: 'Approve frames',
    short: 'Approve',
    confirm: ['Approve the frames?', 'Your agent locks all 4 shots, and you move on to Make: the voice-over, pictures and clips.', null, 'Approve and copy'],
    toast: 'Couldn\'t reach your agent. The message is copied: paste it in its chat.',
    message: 'Design notes from the storyboard studio.\n\nVideo folder: .storyboard/video\nRound: round-2 (.storyboard/video/round-2.html)\nApprove frames: round-2 (A Tour)\n\nNext: build round-3 as the Make step, with every shot locked. Use the storyboard skill: in .storyboard/video, copy round-2/ to round-3/, set "approved": true on every shot, log the approval in brief.md, then build and check round-3.\n',
    sent: 'Sent · your agent locks every shot. This tab moves to Make.',
  },
  {
    step: 3,
    path: '.storyboard/video/round-3.html',
    hash: '#b=board',
    now: MAKE_SENTENCE,
    label: 'Export',
    short: 'Export',
    confirm: ['Export the video?', 'Your agent exports each shot\'s start frame and prompts, shots.md and script.md to .storyboard/video/final. Shots 1, 2, 3 and 4 have no final clip yet: they export with their start frame and prompts. No music chosen: the film exports with the voice only.', null, 'Export and copy'],
    toast: 'Couldn\'t reach your agent. The message is copied: paste it in its chat.',
    message: /^Storyboard final from the storyboard studio\.\n\nVideo folder: \.storyboard\/video\nRound: round-3 \(\.storyboard\/video\/round-3\.html\)\nFinal export: round-3 \(A Tour\)\nVariant: A-tour\nShots:\n[\s\S]+\nNext: use the storyboard skill\. Apply any notes above as a new round first\. Then take A-tour in round-3 as final: run 5\. Final \(export each shot's clean start frame, its prompts, the shot list and the script\), and give the paths\. A shot with no final clip exports with its start frame and prompts\.\n$/,
    sent: 'Sent · your agent exports each shot\'s start frame and prompts, shots.md and script.md to .storyboard/video/final.',
    sentStep: 4,
  },
]

// ---- Each storyboard step, on a phone and a desktop, light and dark.
for (const expected of STORYBOARD) {
  for (const [device, size] of [['phone', PHONE], ['desktop', DESKTOP]]) {
    for (const theme of ['light', 'dark']) {
      const name = STEPS[expected.step]
      const where = `${name}, ${device} ${theme}`
      const page = await open(expected.path, { device: size, theme, hash: expected.hash })
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme)
      assert.deepEqual(await stepper(page), states(expected.step), `${where}: the stepper`)
      if (expected.now instanceof RegExp) assert.match(await sentence(page), expected.now, where)
      else assert.equal(await sentence(page), expected.now, where)
      assert.equal(await primary(page), device === 'phone' ? expected.short : expected.label, `${where}: the primary`)
      await onePrimary(page)
      assert.equal(await sendLabel(page), null, `${where}: with no notes there is no Send`)
      if (device === 'phone') {
        assert.equal(await page.locator('#step-toggle .label').textContent(), `Step ${expected.step + 1} of 5 · ${name}`)
        assert.deepEqual(await bar(page), ['Notes', 'Shot', expected.short], `${where}: Notes, Shot and the primary, last`)
        assert.equal(await page.locator('#step-detail').isVisible(), false, `${where}: the steps are folded`)
        const [top, line] = await Promise.all([page.locator('.topbar').boundingBox(), page.locator('#step-strip').boundingBox()])
        assert.ok(Math.abs(line.y - (top.y + top.height)) < 1 && line.height <= 46, `${where}: one line right under the top bar`)
        await phoneFits(page, where)
        await shot(page, `step-${name.toLowerCase()}-phone-${theme}.png`)
        // The line opens the steps and the sentence; a tap on the scrim folds them.
        await page.locator('#step-toggle').tap()
        assert.equal(await page.locator('#step-detail').isVisible(), true, `${where}: the line opens the steps`)
        assert.deepEqual(await page.locator('#stepper .label').evaluateAll(labels => labels.filter(label => label.offsetParent).map(label => label.textContent)), STEPS, `${where}: the sheet names every step`)
        const detail = await page.locator('#step-detail').boundingBox()
        assert.ok(detail.x >= 0 && detail.x + detail.width <= 390 && detail.y + detail.height < 844, `${where}: the sheet fits the screen`)
        await phoneFits(page, `${where}, steps open`)
        await shot(page, `step-${name.toLowerCase()}-phone-${theme}-sheet.png`)
        await page.locator('#step-scrim').tap({ position: { x: 195, y: 800 } })
        assert.equal(await page.locator('#step-detail').isVisible(), false, `${where}: a tap outside folds them`)
      }
      else {
        const [strip, top, panel] = await Promise.all([page.locator('#step-strip').boundingBox(), page.locator('.topbar').boundingBox(), page.locator('#review-panel').boundingBox()])
        assert.ok(Math.abs(strip.y - (top.y + top.height)) < 1 && strip.width === 1440 && strip.height >= 47 && strip.height <= 49, `${where}: the bar spans the window under the top bar, 48 px high: ${JSON.stringify(strip)}`)
        assert.ok(panel.y >= strip.y + strip.height - 0.5, `${where}: the left panel starts under it`)
        const button = await page.locator('#step-primary').boundingBox()
        assert.ok(button.x + button.width > 1400, `${where}: the primary sits at the right end`)
        assert.equal(await page.locator('#step-primary kbd').textContent(), 'F')
        assert.equal(await page.locator('#phone-bar').isVisible(), false)
        await shot(page, `step-${name.toLowerCase()}-desktop-${theme}.png`)
      }
      const message = await confirmPrimary(page, expected)
      if (expected.message instanceof RegExp) assert.match(message, expected.message, where)
      else assert.equal(message, expected.message, where)
      const after = expected.sentStep ?? expected.step
      assert.deepEqual(await stepper(page), states(after, true), `${where}: the step is done`)
      // While the copied message is out, the bar says so and what it waits for; once it is not, what comes.
      const waits = expected.sentStep ? '.' : `: this tab moves on when round ${expected.path.includes('concepts') ? 1 : 3} is built.`
      assert.match(await sentence(page), new RegExp(`^Copied at \\d\\d:\\d\\d\\. Paste it in your agent's chat${waits.replace(/\./g, '\\.')}$`), `${where}: the bar says the message was copied`)
      await page.evaluate(() => setOutbox(null))
      assert.equal(await sentence(page), expected.sent, `${where}: the sentence says what comes`)
      assert.equal(await primary(page), 'Sent', `${where}: the primary goes quiet`)
      assert.equal(await page.locator(isPhone(page) ? '#bar-action' : '#step-primary').getAttribute('data-sent'), 'true')
      await page.keyboard.press('f')
      assert.equal(await page.locator('#final-dialog').isVisible(), false, `${where}: F does nothing once it went`)
      if (theme === 'light' && (expected.step === 2 || device === 'desktop')) await shot(page, `step-${name.toLowerCase()}-${device}-sent.png`)
      await page.context().close()
      ok(`${where}: the stepper, the sentence, ${device === 'phone' ? expected.short : expected.label}, its confirm and message, then Sent`)
    }
  }
}

// The confirm panel itself, for a look.
if (shotsDir) {
  const page = await open('.storyboard/video/round-2.html', { hash: '#b=board' })
  await page.keyboard.press('f')
  await page.locator('#final-dialog').waitFor()
  await shot(page, 'step-frames-confirm.png')
  await page.context().close()
}

// ---- Send notes shows only with something new to send, and notes go with an approval.
for (const [device, size] of [['phone', PHONE], ['desktop', DESKTOP]]) {
  const page = await open('.storyboard/video/round-2.html', { device: size, hash: '#b=board' })
  assert.equal(await sendLabel(page), null)
  await page.evaluate(() => document.getElementById('general-button').click())
  await page.locator('#note-text').fill('Warmer light in every frame.')
  await page.keyboard.press('Enter')
  await page.locator('#note-text').waitFor({ state: 'hidden' })
  if (device === 'phone') {
    if (await page.locator('#sheet-scrim').isVisible()) await page.locator('#sheet-scrim').tap({ position: { x: 195, y: 100 } })
    assert.deepEqual(await bar(page), ['Notes', 'Shot', 'Send note', 'Approve'], 'phone: Send note comes before the primary')
    assert.equal(await page.locator('#bar-count').textContent(), '1', 'phone: Notes carries the count')
    await phoneFits(page, 'phone, with a note')
    await shot(page, 'step-frames-phone-note.png')
  }
  else {
    assert.equal(await sendLabel(page), 'Send 1 note · another round')
    const [notesPanel, send] = await Promise.all([page.locator('#notes-panel').boundingBox(), page.locator('#send-button').boundingBox()])
    assert.ok(send.y >= notesPanel.y && send.y + send.height <= notesPanel.y + notesPanel.height, 'Send notes sits in the Notes section')
    assert.notEqual(await page.locator('#send-button').evaluate(button => getComputedStyle(button).backgroundColor), await page.locator('#step-primary').evaluate(button => getComputedStyle(button).backgroundColor), 'Send notes is outlined, not filled')
    await onePrimary(page)
  }
  const message = await confirmPrimary(page, { confirm: ['Approve the frames?', 'Your agent locks all 4 shots, and you move on to Make: the voice-over, pictures and clips.', '1 new note goes with it.', 'Approve and copy'], toast: 'Couldn\'t reach your agent. The message is copied: paste it in its chat.' })
  assert.ok(message.startsWith('Design notes from the storyboard studio.\n\nVideo folder: .storyboard/video\nRound: round-2 (.storyboard/video/round-2.html)\nApprove frames: round-2 (A Tour)\n\n## General note\n\nWarmer light in every frame.\n'), message)
  assert.ok(message.endsWith('\nNext: build round-3 with the notes above, then round-4 as the Make step, with every shot locked. Use the storyboard skill: in .storyboard/video, copy round-2/ to round-3/, apply every note above there, log the approval and each note in brief.md, build and check round-3; then copy round-3/ to round-4/, set "approved": true on every shot, build and check round-4. In your reply, say what you changed for each note.\n'), message)
  assert.equal(await sendLabel(page), null, `${device}: the note went with the approval, so Send goes`)
  await page.context().close()
  ok(`${device}: Send notes shows only with a note, and the note goes with Approve frames, its Next line in two rounds`)
}

// Through a waiting inbox.mjs, with a note: the approval after the Round line, the note, then Next. The
// round list then tags the round Approved.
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
assert.equal(await live.locator('#send-status').textContent(), 'Your agent is waiting for notes.', 'the line under Send says the agent waits')
await live.keyboard.press('f')
assert.equal(await live.locator('#final-confirm').textContent(), 'Approve and send')
await live.click('#final-confirm')
await toastSays(live, 'Sent your approval of the script with 1 note to your agent.')
assert.equal(await inboxExit, 0)
const [head, rest] = inboxOut.split('Approve script: round-2 (A Tour)\n')
assert.ok(head.endsWith('Round: round-2 (.storyboard/script/round-2.html)\n') && rest, `the approval comes right after the Round line:\n${inboxOut}`)
const noteAt = rest.indexOf('Cut the second line of the narrator in shot 3.')
const nextAt = rest.indexOf('\nNext: build round-3 with a frame and prompts per shot, applying any notes above. Use the storyboard skill: in .storyboard/script, copy round-2/ to round-3/, log the approval and each note in brief.md, draw each shot\'s frame, then build and check round-3. In your reply, say what you changed for each note.\n')
assert.ok(noteAt > 0 && nextAt > noteAt, `the note sits above the Next line:\n${inboxOut}`)
assert.match(inboxOut, /\nSaved to \.storyboard\/script\/notes\/[\w-]+\.md\n$/)
await live.keyboard.press('r')
await live.locator('#round-menu').waitFor()
assert.deepEqual(await live.locator('#round-menu .round-row').evaluateAll(rows => rows.map(row => [row.querySelector('.round-row-title').firstChild.textContent, row.querySelector('.round-pick')?.textContent ?? ''])), [['Round 2 · Script', 'Approved'], ['Round 1 · Script', ''], ['Concepts · Idea', '']])
await live.context().close()
ok(`with a note, inbox.mjs prints the Approve script line after Round, the note, then Next; the round list names each round's step and tags it Approved\n\n----- inbox.mjs output -----\n${inboxOut}----- end -----\n`)

// The round after it logs the approval in changes.json; an agent that writes pin 0 for it has it read
// as the pick, as for a Pick line, and so for Approve frames.
mkdirSync(join(repo, '.storyboard/script/round-3'))
for (const line of ['Approve script: round-2 (A Tour)', 'Approve frames: round-2 (A Tour)']) {
  writeFileSync(join(repo, '.storyboard/script/round-3/changes.json'), JSON.stringify({ round: 'round-3', from: 'round-2', notes: [{ pin: 0, variant: 'A-tour', note: line, status: 'applied', change: 'Round 3 draws a frame for every shot' }] }))
  const logged = readChanges(join(repo, '.storyboard/script/round-3'))
  assert.deepEqual([logged.changes.notes[0].pin, logged.problems], ['pick', ['changes.json: note 1: pin is 0, read as "pick"; pins start at 1. Write "pick" for the pick or an approval of the script or the frames, "general" for the general note, or null for a note from chat']])
}
ok('changes.json: pin 0 on the Approve script or Approve frames line reads as the pick')

// ---- Approve this shot still locks one shot, with its hint; on a phone it sits in the Shot sheet.
const frames = await open('.storyboard/video/round-2.html', { hash: '#b=board' })
assert.deepEqual([await frames.locator('#board-approve').textContent(), await frames.locator('.board-foot-note').textContent()], ['✓Approve this shotA', 'Locks this shot while you change the others.'])
assert.equal(await frames.locator('.board-foot-note').evaluate(note => getComputedStyle(note).color), await frames.evaluate(() => {
  const probe = document.body.appendChild(document.createElement('span'))
  probe.style.color = 'var(--text-2)'
  const color = getComputedStyle(probe).color
  probe.remove()
  return color
}), 'the hint is secondary text')
assert.equal(await frames.locator('.board-pill', { hasText: 'approved' }).count(), 0, 'no count of approved shots in the transport')
await frames.keyboard.press('a')
await toastSays(frames, 'Shot 1 approved. Send notes to lock it.')
assert.deepEqual([await frames.locator('#board-approve').textContent(), await frames.locator('.board-block[data-shot="A-tour--hook"]').getAttribute('data-approved'), await sendLabel(frames)], ['✓Approved, not sentA', 'asked', 'Send 1 note · another round'], 'A approves the shot on screen, marked on the strip, and Send carries it')
await frames.keyboard.press('a')
assert.equal(await frames.locator('.board-block[data-shot="A-tour--hook"]').getAttribute('data-approved'), 'no', 'A again takes it back')
await frames.keyboard.press('?')
assert.ok((await frames.locator('#help dd').allTextContents()).includes('Approve the shot on screen: it locks that shot while you change the others'))
assert.equal(await frames.locator('#final-help').textContent(), 'Approve frames: Your agent locks all 4 shots, and you move on to Make: the voice-over, pictures and clips.', 'F is the step\'s primary on the keys card')
await frames.context().close()
const framesPhone = await open('.storyboard/video/round-2.html', { device: PHONE, hash: '#b=board' })
await framesPhone.locator('#bar-image').tap()
await framesPhone.locator('#board-approve').tap()
await toastSays(framesPhone, 'Shot 1 approved. Send notes to lock it.')
assert.deepEqual(await bar(framesPhone), ['Notes', 'Shot', 'Send note', 'Approve'], 'the shot\'s approval is a note, so Send note shows')
await framesPhone.context().close()
ok('Approve this shot locks one shot by key A or in the Shot sheet, with its hint in secondary text; the keys card names F as Approve frames')

// ---- The round list names each round's step; done steps link to their latest page.
const make = await open('.storyboard/video/round-3.html', { live: true, hash: '#b=board' })
assert.equal(await make.locator('#board-tab-make').getAttribute('aria-selected'), 'true', 'the Make step opens the shot panel on its Make tab')
await make.keyboard.press('r')
await make.locator('#round-menu').waitFor()
assert.deepEqual(await make.locator('#round-menu .round-row-title').evaluateAll(titles => titles.map(title => title.firstChild.textContent)), ['Round 3 · Make', 'Round 2 · Frames', 'Round 1 · Script', 'Concepts · Idea'])
await make.keyboard.press('Escape')
assert.deepEqual(await make.locator('#stepper button').evaluateAll(buttons => buttons.map(button => button.textContent)), ['Idea', 'Script', 'Frames'], 'the done steps are links')
await make.locator('#stepper button', { hasText: 'Frames' }).click()
await make.waitForURL(/round-2\.html/)
await make.waitForSelector('body[data-ready="true"]')
assert.deepEqual(await stepper(make), states(2))
await make.context().close()
ok('the round list reads Round 3 · Make down to Concepts · Idea; the Make step opens on the Make tab; a done step links to its latest page')

// ---- Design-loop and blockout: the same bar, with their own steps and words.
const designSteps = (current, done = false) => ['Concepts', 'Rounds', 'Final'].map((name, index) => `${index < current || (index === current && done) ? 'done' : index === current ? 'current' : 'later'}${index === current ? '*' : ''} ${name}`)
const blockoutSteps = current => ['Concepts', 'Rounds', 'Text and logo', 'Final'].map((name, index) => `${index < current ? 'done' : index === current ? 'current' : 'later'}${index === current ? '*' : ''} ${name}`)
const OTHERS = [
  ['.design-lab/billing/concepts.html', designSteps(0), 'Add notes for new concepts, or use the one on screen to get its variants.', 'Use concept A', 'Use A', ['Notes', 'Use A']],
  ['.design-lab/billing/round-1.html', designSteps(1), 'Add notes or pick a variant for another round, or mark the one on screen final to build it.', 'Mark A final', 'Final', ['Notes', 'Final']],
  ['.design-lab/billing/round-2.html', designSteps(2), 'Add notes for another round, or mark it final to build it.', 'Mark A final', 'Final', ['Notes', 'Final']],
  ['.blockout/post/concepts.html', blockoutSteps(0), 'Add notes for new concepts, or use the one on screen to get its variants.', 'Use concept A', 'Use A', ['Notes', 'Image', 'Use A']],
  ['.blockout/post/round-1.html', blockoutSteps(1), 'Pick a variant, make a picture, add notes. The headline and logo go on in the next step, as a layer.', 'Make the picture · $0.06', 'Make picture · $0.06', ['Notes', 'Image', 'Make picture · $0.06']],
  ['.blockout/one/round-1.html', blockoutSteps(1), 'Make a picture of the one you like. You can add notes first.', 'Make the picture · $0.06', 'Make picture · $0.06', ['Notes', 'Image', 'Make picture · $0.06']],
]
for (const [path, steps, now, label, short, phoneBar] of OTHERS) {
  for (const [device, size] of [['phone', PHONE], ['desktop', DESKTOP]]) {
    const page = await open(path, { device: size })
    assert.deepEqual([await stepper(page), await sentence(page), await primary(page)], [steps, now, device === 'phone' ? short : label], `${path}, ${device}`)
    if (device === 'phone') {
      assert.deepEqual(await bar(page), phoneBar)
      await phoneFits(page, `${path}, phone`)
    }
    else {
      await onePrimary(page)
      if (path.startsWith('.blockout/post/round')) await shot(page, 'step-blockout-desktop.png')
    }
    await page.context().close()
  }
}
// The concepts pages of both have no Final: the primary opens Use concept, never a final. In a design
// loop F does too; in a blockout F is Export alone, at Text and logo, so it does nothing here.
for (const path of ['.design-lab/billing/concepts.html', '.blockout/post/concepts.html']) {
  const page = await open(path)
  await page.keyboard.press('f')
  assert.equal(await page.locator('#final-dialog').isVisible(), !path.startsWith('.blockout'), `${path}: F`)
  if (path.startsWith('.blockout')) await page.click('#step-primary')
  assert.match(await page.locator('#final-title').textContent(), /^Use concept A \w+\?$/, path)
  assert.equal(await page.locator('#final-screens').isVisible(), false)
  await page.context().close()
}
// A blockout round has no Final before Text and logo: F does nothing, and Make the picture is key I.
for (const path of ['.blockout/post/round-1.html', '.blockout/one/round-1.html']) {
  const page = await open(path)
  await page.keyboard.press('f')
  assert.equal(await page.locator('#final-dialog').isVisible(), false, `${path}: no Final before the text step`)
  assert.equal(await page.locator('#step-primary kbd').textContent(), 'I', `${path}: Make the picture is key I`)
  await page.context().close()
}
// One variant left, sent: the Final step done, the sentence names the variant, and the primary is quiet.
const oneLeft = await open('.design-lab/billing/round-2.html', { device: PHONE })
const finalMessage = await confirmPrimary(oneLeft, { confirm: ['Mark A Card final?', 'Your agent builds it in the repo, following the brief.', null, 'Mark final and copy'] })
assert.ok(finalMessage.startsWith('Design final from the design-loop studio.\n'), finalMessage)
assert.deepEqual([await stepper(oneLeft), await primary(oneLeft)], [designSteps(2, true), 'Sent'])
assert.match(await sentence(oneLeft), /^Copied at \d\d:\d\d\. Paste it in your agent's chat\.$/)
await oneLeft.evaluate(() => setOutbox(null))
assert.equal(await sentence(oneLeft), 'Sent · your agent builds A Card in the repo.')
await oneLeft.context().close()
ok('design-loop and blockout: their steps in the bar, on a phone and a desktop, each with its sentence and primary; concepts use a concept, never a final; a blockout round makes the picture, with no Final or F before Text and logo; one variant left is Mark final, then Sent')

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('step checks passed')
