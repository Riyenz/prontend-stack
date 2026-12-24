// The step bar and the step's primary, in every kind of round. Each storyboard step with a decision
// (Idea, Script, Board) at 390 x 844 and 1440 x 900, light and dark: the stepper's state, the sentence
// of what to do now, the primary's label in full and short, its confirm, the message it sends with its
// decision and Next lines, and the step bar once it went. On a phone the bar folds to one line under the
// top bar, which opens the steps; the primary is the foot bar's last button. In a board round the steps
// are the views: each opens its own, the one on screen selected, F and X open Ready to post, and the Make
// step has no red button, only « Next: Make → » on Board; Save these files in Ready to post sends the
// export, copied with no agent and through a waiting inbox.mjs; Add note's menu makes each of the
// three kinds of note, on a desktop and a phone. Then: Send notes shows only with
// something new to send, and notes go with an approval, also through a waiting inbox.mjs; Approve this
// shot still locks one shot; the round list names each round's step and the Idea step links to its
// page; and design-loop and blockout pages get the bar with their own steps and words, F their primary.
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
// A storyboard whose script is approved: the Sound & voice step, with nothing made.
cpSync(join(repo, '.storyboard/script/brief.md'), join(repo, '.storyboard/sound/brief.md'))
cpSync(join(repo, '.storyboard/script/round-1'), join(repo, '.storyboard/sound/round-1'), { recursive: true })
const soundBoard = join(repo, '.storyboard/sound/round-1/A-tour.board.json')
writeFileSync(soundBoard, JSON.stringify({ script: 'approved', ...JSON.parse(readFileSync(soundBoard, 'utf8')) }))
build('storyboard/scripts/round.mjs', '.storyboard/sound/round-1')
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
// The steps as "state name", with * on the current one: "done Idea", "current* Script", "later Board".
const stepper = page => page.locator('#stepper li').evaluateAll(items => items.map(item => `${item.dataset.state}${item.hasAttribute('aria-current') ? '*' : ''} ${item.textContent}`))
const sentence = page => page.locator('#step-now').textContent()
const primary = page => page.locator(isPhone(page) ? '#bar-action .label' : '#step-primary .label').textContent()
// The foot bar's buttons as shown, by their labels.
const bar = page => page.locator('#phone-bar .bar-button').evaluateAll(buttons => buttons.filter(button => button.offsetParent).map(button => button.querySelector('.label').textContent))
const sendLabel = async page => await page.locator(isPhone(page) ? '#bar-send' : '#send-button').isVisible() ? page.locator(isPhone(page) ? '#bar-send-label' : '#send-button .label').textContent() : null
const toastSays = (page, text) => page.waitForFunction(expected => document.getElementById('toast').textContent === expected, text, { timeout: 5000 })
const shot = async (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
const tap = (page, selector) => isPhone(page) ? page.locator(selector).tap() : page.click(selector)

// The buttons filled red, the accent: the step's primary alone, or none.
const redButtons = page => page.evaluate(() => {
  const probe = document.body.appendChild(document.createElement('span'))
  probe.style.color = 'var(--accent)'
  const accent = getComputedStyle(probe).color
  probe.remove()
  return [...document.querySelectorAll('button')].filter(button => button.offsetParent && getComputedStyle(button).backgroundColor === accent).map(button => button.id || button.className)
})
async function onePrimary(page) {
  assert.deepEqual(await redButtons(page), [isPhone(page) ? 'bar-action' : 'step-primary'], 'the primary is the one filled red button')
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
// the message, from the copy sheet on a phone or the clipboard on a desktop. Approve frames has no key,
// as F opens Ready to post in a board round: it is clicked.
async function confirmPrimary(page, expected) {
  if (expected.click) await tap(page, isPhone(page) ? '#bar-action' : '#step-primary')
  else await page.keyboard.press('f')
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

const STEPS = ['Idea', 'Script', 'Sound & voice', 'Board', 'Make', 'Ready to post']
// A storyboard phone's top bar tabs: the steps that have a view, in their order, each "state name" with
// * on the current one, Ready to post's tab named Post. A concept round's board is its Idea step.
const tabs = page => page.locator('.board-views button').evaluateAll(buttons => buttons.map(button => `${button.dataset.state}${button.hasAttribute('aria-current') ? '*' : ''} ${button.innerText.trim()}`))
const tabStates = (current) => (current === 0 ? ['Idea', 'Script'] : ['Script', 'Sound & voice', 'Board', 'Make', 'Ready to post']).map(name => states(current)[STEPS.indexOf(name)].replace(/Ready to post$/, 'Post').replace(/Sound & voice$/, 'Sound'))
const moreRows = page => page.locator('#more-menu .more-row').evaluateAll(rows => rows.filter(row => row.checkVisibility()).map(row => [...row.querySelectorAll('.label, .detail')].filter(part => part.checkVisibility()).map(part => part.textContent).join(' ')))
// The Board and Make rounds here went on without sound, so its step is not done.
const states = (current, done = false) => STEPS.map((name, index) => `${(index < current && name !== 'Sound & voice') || (index === current && done) ? 'done' : index === current ? 'current' : 'later'}${index === current ? '*' : ''} ${name}`)
const MAKE_SENTENCE = /^Left to make: the voice-over, 2 pictures and 4 clips, about \$\d+\.\d\d\. 0 of 4 shots have a clip\.$/
const STORYBOARD = [
  {
    step: 0,
    path: '.storyboard/script/concepts.html',
    now: 'Add notes for new ideas, or use the one on screen to get its script.',
    label: 'Use idea A',
    short: 'Use A',
    confirm: ['Use idea A Pain?', 'Your agent writes its A/V script, timed, and you move on to Script. It is told as a voice-over.', null, 'Use and copy'],
    toast: 'Couldn\'t reach your agent. The message is copied: paste it in its chat.',
    message: 'Design notes from the storyboard studio.\n\nVideo folder: .storyboard/script\nRound: concepts (.storyboard/script/concepts.html)\nPick: concept 1 (A Pain)\nTold as: voice-over\n\nNext: build round-1 as the A/V script of the picked concept, applying any notes above. Use the storyboard skill: log the pick in .storyboard/script/brief.md, then build and check round-1.\n',
    sent: 'Sent · your agent writes the script of A Pain. This tab moves to it.',
  },
  {
    step: 1,
    path: '.storyboard/script/round-2.html',
    now: 'Read the script and add notes for another draft, or approve it to make its voice-over and music.',
    label: 'Approve script',
    short: 'Approve',
    confirm: ['Approve the script?', 'You move on to Sound & voice, to make the voice-over and the music before any frame is drawn.', null, 'Approve and copy'],
    toast: 'Couldn\'t reach your agent. The message is copied: paste it in its chat.',
    message: 'Design notes from the storyboard studio.\n\nVideo folder: .storyboard/script\nRound: round-2 (.storyboard/script/round-2.html)\nApprove script: round-2 (A Tour)\n\nNext: build round-3 as the Sound & voice step, applying any notes above. Use the storyboard skill: in .storyboard/script, copy round-2/ to round-3/, set "script": "approved" beside "shots" in its board file, log the approval in brief.md, write the captions in .storyboard/script/captions.json, as Ready to post says, then build and check round-3. Draw no frames yet: the user makes the voice-over and the music there first.\n',
    sent: 'Sent · your agent opens Sound & voice. This tab moves to it.',
  },
  {
    step: 2,
    path: '.storyboard/sound/round-1.html',
    now: 'Make the voice-over and the music, and listen. Then approve them to get the board, timed to the voice.',
    label: 'Skip voice-over',
    quiet: true,
    short: 'Skip',
    confirm: ['Go on without the voice-over?', 'Your agent draws the frames, and you move on to Board. You can still make the voice-over later, in Sound & voice.', null, 'Go on and copy'],
    toast: 'Couldn\'t reach your agent. The message is copied: paste it in its chat.',
    message: 'Design notes from the storyboard studio.\n\nVideo folder: .storyboard/sound\nRound: round-1 (.storyboard/sound/round-1.html)\nApprove sound: round-1 (A Tour)\n\nNext: build round-2 with a frame and prompts per shot, timed to the voice-over, applying any notes above. Use the storyboard skill: in .storyboard/sound, copy round-1/ to round-2/, log the approval in brief.md, draw each shot\'s frame for the length it plays at, then build and check round-2. The voice-over is not made: go on without it, on the estimated timing.\n',
    sent: 'Sent · your agent draws a frame for every shot, timed to the sound. This tab moves to them.',
  },
  {
    step: 3,
    path: '.storyboard/video/round-2.html',
    hash: '#b=board',
    now: 'Add notes on a frame for another round, or approve the frames to make the pictures and clips.',
    label: 'Approve frames',
    short: 'Approve',
    click: true,
    confirm: ['Approve the frames?', 'Your agent locks all 4 shots, and you move on to Make: the pictures and clips.', null, 'Approve and copy'],
    toast: 'Couldn\'t reach your agent. The message is copied: paste it in its chat.',
    message: 'Design notes from the storyboard studio.\n\nVideo folder: .storyboard/video\nRound: round-2 (.storyboard/video/round-2.html)\nApprove frames: round-2 (A Tour)\n\nNext: build round-3 as the Make step, with every shot locked. Use the storyboard skill: in .storyboard/video, copy round-2/ to round-3/, set "approved": true on every shot, log the approval in brief.md, then build and check round-3.\n',
    sent: 'Sent · your agent locks every shot. This tab moves to Make.',
  },
]
const EXPORT_MESSAGE = /^Storyboard final from the storyboard studio\.\n\nVideo folder: \.storyboard\/video\nRound: round-3 \(\.storyboard\/video\/round-3\.html\)\nFinal export: round-3 \(A Tour\)\nVariant: A-tour\nShots:\n[\s\S]+\nNext: use the storyboard skill\. Apply any notes above as a new round first\. Then take A-tour in round-3 as final: run 5\. Final \(export each shot's clean start frame, its prompts, the shot list and the script\), and give the paths\. A shot with no clip exports with its start frame and prompts\.\n$/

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
      if (expected.quiet) assert.deepEqual(await redButtons(page), [], `${where}: Skip is quiet, as Make is what to press`)
      else await onePrimary(page)
      assert.equal(await sendLabel(page), null, `${where}: with no notes there is no Send`)
      if (device === 'phone') {
        // The top bar's tabs are the steps, each with its mark, and the step bar is one quiet line of the
        // sentence under it, with no "Step n of 6" and no list of steps.
        assert.deepEqual(await tabs(page), tabStates(expected.step), `${where}: the tabs carry the steps' marks`)
        assert.deepEqual([await page.locator('#step-toggle').isVisible(), await page.locator('#stepper').isVisible(), await page.locator('#theme-button').isVisible()], [false, false, false], `${where}: no Step ${expected.step + 1} of 6 line, no list of steps, light or dark in ⋯`)
        assert.deepEqual(await bar(page), ['Notes', 'Shot', expected.short], `${where}: Notes, Shot and the primary, last`)
        const [top, line, now] = await Promise.all(['.topbar', '#step-strip', '#step-now'].map(selector => page.locator(selector).boundingBox()))
        assert.ok(Math.abs(line.y - (top.y + top.height)) < 1 && line.height <= 46 && now.height < 24, `${where}: one quiet line right under the top bar: ${JSON.stringify([line, now])}`)
        await phoneFits(page, where)
        await shot(page, `step-${name.toLowerCase()}-phone-${theme}.png`)
        // A tap on the line shows the sentence whole, and another cuts it to the line again.
        const whole = () => page.locator('#step-now').evaluate(node => node.scrollWidth <= node.clientWidth && getComputedStyle(node).whiteSpace === 'normal')
        await page.locator('#step-now').tap()
        assert.equal(await whole(), true, `${where}: a tap shows the sentence whole`)
        await page.locator('#step-now').tap()
        assert.equal(await whole(), false, `${where}: another cuts it to the line`)
        // ⋯ ends with light or dark.
        await page.locator('#more-button').tap()
        assert.equal((await moreRows(page)).at(-1), theme === 'light' ? 'Dark mode' : 'Light mode', `${where}: light or dark in ⋯`)
        await page.keyboard.press('Escape')
      }
      else {
        const [strip, top, panel] = await Promise.all([page.locator('#step-strip').boundingBox(), page.locator('.topbar').boundingBox(), page.locator('#review-panel').boundingBox()])
        assert.ok(Math.abs(strip.y - (top.y + top.height)) < 1 && strip.width === 1440 && strip.height >= 47 && strip.height <= 49, `${where}: the bar spans the window under the top bar, 48 px high: ${JSON.stringify(strip)}`)
        assert.ok(panel.y >= strip.y + strip.height - 0.5, `${where}: the left panel starts under it`)
        const button = await page.locator('#step-primary').boundingBox()
        assert.ok(button.x + button.width > 1400, `${where}: the primary sits at the right end`)
        if (expected.click) assert.equal(await page.locator('#step-primary kbd').isVisible(), false, `${where}: Approve frames has no key`)
        else assert.equal(await page.locator('#step-primary kbd').textContent(), 'F')
        assert.equal(await page.locator('#phone-bar').isVisible(), false)
        await shot(page, `step-${name.toLowerCase()}-desktop-${theme}.png`)
      }
      const message = await confirmPrimary(page, expected)
      if (expected.message instanceof RegExp) assert.match(message, expected.message, where)
      else assert.equal(message, expected.message, where)
      assert.deepEqual(await stepper(page), states(expected.step, true), `${where}: the step is done`)
      // While the copied message is out, the status bar says so and what it waits for; the step bar says what comes.
      const waits = `: this tab moves on when round ${expected.path.includes('concepts') ? 1 : expected.path.includes('sound') ? 2 : 3} is built.`
      assert.match(await page.locator('#agent-text').textContent(), new RegExp(`^Copied at \\d\\d:\\d\\d\\. Paste it in your agent's chat${waits.replace(/\./g, '\\.')}$`), `${where}: the status bar says the message was copied`)
      await page.evaluate(() => setOutbox(null))
      assert.equal(await sentence(page), expected.sent, `${where}: the sentence says what comes`)
      assert.equal(await primary(page), 'Sent', `${where}: the primary goes quiet`)
      assert.equal(await page.locator(isPhone(page) ? '#bar-action' : '#step-primary').getAttribute('data-sent'), 'true')
      await page.keyboard.press('f')
      assert.equal(await page.locator('#final-dialog').isVisible(), false, `${where}: F does nothing once it went`)
      if (expected.click) assert.equal(await page.evaluate(() => document.body.dataset.boardView), 'export', `${where}: F opens Ready to post in a board round`)
      if (theme === 'light' && (expected.step === 2 || device === 'desktop')) await shot(page, `step-${name.toLowerCase()}-${device}-sent.png`)
      await page.context().close()
      ok(`${where}: the stepper, the sentence, ${device === 'phone' ? expected.short : expected.label}, its confirm and message, then Sent`)
    }
  }
}

// The confirm panel itself, for a look.
if (shotsDir) {
  const page = await open('.storyboard/video/round-2.html', { hash: '#b=board' })
  await page.click('#step-primary')
  await page.locator('#final-dialog').waitFor()
  await shot(page, 'step-board-confirm.png')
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
    await shot(page, 'step-board-phone-note.png')
  }
  else {
    assert.equal(await sendLabel(page), 'Send 1 note · another round')
    const [notesPanel, send] = await Promise.all([page.locator('#notes-panel').boundingBox(), page.locator('#send-button').boundingBox()])
    assert.ok(send.y >= notesPanel.y && send.y + send.height <= notesPanel.y + notesPanel.height, 'Send notes sits in the Notes section')
    assert.notEqual(await page.locator('#send-button').evaluate(button => getComputedStyle(button).backgroundColor), await page.locator('#step-primary').evaluate(button => getComputedStyle(button).backgroundColor), 'Send notes is outlined, not filled')
    await onePrimary(page)
  }
  const message = await confirmPrimary(page, { click: true, confirm: ['Approve the frames?', 'Your agent locks all 4 shots, and you move on to Make: the pictures and clips.', '1 new note goes with it.', 'Approve and copy'], toast: 'Couldn\'t reach your agent. The message is copied: paste it in its chat.' })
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
const inbox = spawn(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), '.storyboard/script'], { cwd: repo })
let inboxOut = ''
inbox.stdout.on('data', (chunk) => { inboxOut += chunk })
const inboxExit = new Promise(done => inbox.on('exit', done))
await live.waitForFunction(() => document.body.dataset.agent === 'listening', null, { timeout: 5000 })
await live.click('#annotate-button')
await live.locator('#note-menu .generate-menu-row', { hasText: 'Note on the whole film' }).click()
await live.locator('#note-text').fill('Cut the second line of the narrator in shot 3.')
await live.keyboard.press('Enter')
assert.equal(await live.locator('#send-button').getAttribute('title'), 'Sends to your agent, who is listening.', 'Send says the agent waits')
assert.equal(await live.locator('#agent-text').textContent(), 'Your agent is listening', 'and so does the status bar')
await live.keyboard.press('f')
assert.equal(await live.locator('#final-confirm').textContent(), 'Approve and send')
await live.click('#final-confirm')
await toastSays(live, 'Sent your approval of the script with 1 note to your agent.')
assert.equal(await inboxExit, 0)
const [head, rest] = inboxOut.split('Approve script: round-2 (A Tour)\n')
assert.ok(head.endsWith('Round: round-2 (.storyboard/script/round-2.html)\n') && rest, `the approval comes right after the Round line:\n${inboxOut}`)
const noteAt = rest.indexOf('Cut the second line of the narrator in shot 3.')
const nextAt = rest.indexOf('\nNext: build round-3 as the Sound & voice step, applying any notes above.')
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
  assert.deepEqual([logged.changes.notes[0].pin, logged.problems], ['pick', ['changes.json: note 1: pin is 0, read as "pick"; pins start at 1. Write "pick" for the pick or an approval of the script, the sound or the frames, "general" for the general note, or null for a note from chat']])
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
assert.equal(await frames.locator('#final-help').textContent(), 'Ready to post: the posts with their captions, and the film, rendered on this Mac', 'F opens Ready to post, on the keys card')
await frames.context().close()
const framesPhone = await open('.storyboard/video/round-2.html', { device: PHONE, hash: '#b=board' })
await framesPhone.locator('#bar-image').tap()
await framesPhone.locator('#board-approve').tap()
await toastSays(framesPhone, 'Shot 1 approved. Send notes to lock it.')
assert.deepEqual(await bar(framesPhone), ['Notes', 'Shot', 'Send note', 'Approve'], 'the shot\'s approval is a note, so Send note shows')
await framesPhone.context().close()
ok('Approve this shot locks one shot by key A or in the Shot sheet, with its hint in secondary text; the keys card names F as Ready to post')

// ---- In a board round the steps are the views. The Make step has no red button: « Next: Make → » on
// Board alone, which opens Make. Each step opens its view, the one on screen selected; the marks follow
// the work, not the view. M, X, F and V open theirs, and F no confirm.
const VIEW_OF = { Script: 'script', 'Sound & voice': 'sound', Board: 'board', Make: 'make', 'Ready to post': 'export' }
const shownView = page => page.evaluate(() => document.body.dataset.boardView)
const selected = page => page.locator('#stepper button[aria-pressed="true"]').evaluateAll(buttons => buttons.map(button => button.textContent))
for (const theme of ['light', 'dark']) {
  const page = await open('.storyboard/video/round-3.html', { theme, hash: '#b=board' })
  assert.equal(await page.locator('.board-views').isVisible(), false, 'the step bar stands in for the view tabs on a desktop')
  assert.deepEqual([await stepper(page), await selected(page)], [states(4), ['Board']])
  assert.match(await sentence(page), MAKE_SENTENCE)
  assert.deepEqual([await primary(page), await page.locator('#step-primary').getAttribute('data-kind'), await page.locator('#step-primary kbd').isVisible()], ['Next: Make', 'next', false])
  assert.deepEqual(await redButtons(page), [], 'the Make step has no red button')
  await shot(page, `step-make-desktop-${theme}.png`)
  await page.click('#step-primary')
  assert.deepEqual([await shownView(page), await selected(page), await page.locator('#step-primary').isVisible(), await stepper(page)], ['make', ['Make'], false, states(4)], 'Next opens Make, and goes while shots are left to make; the marks stay')
  for (const name of ['Script', 'Sound & voice', 'Ready to post', 'Board', 'Make']) {
    await page.locator('#stepper button', { hasText: name }).click()
    assert.deepEqual([await shownView(page), await selected(page)], [VIEW_OF[name], [name]], `the ${name} step opens its view`)
  }
  for (const [key, view] of [['x', 'export'], ['j', 'sound'], ['m', 'make'], ['f', 'export'], ['v', 'script']]) {
    await page.keyboard.press(key)
    assert.equal(await shownView(page), view, `key ${key.toUpperCase()}`)
  }
  assert.equal(await page.locator('#final-dialog').isVisible(), false, 'F opens no confirm')
  await page.context().close()
}
// The phone: the tabs are the one navigation, with the desktop's marks; the line under them has the
// sentence; Next is the foot bar's last button; ⋯ has Idea, a done step with no tab, and light or dark.
const makePhone = await open('.storyboard/video/round-3.html', { device: PHONE, hash: '#b=board', live: true })
const MAKE_TABS = ['done Script', 'later Sound', 'done Board', 'current* Make', 'later Post']
assert.deepEqual([await tabs(makePhone), await makePhone.locator('#step-toggle').isVisible()], [MAKE_TABS, false], 'phone: the tabs carry the marks, and no Step 5 of 6 line')
assert.match(await makePhone.locator('#step-now').innerText(), MAKE_SENTENCE)
assert.deepEqual([await bar(makePhone), await redButtons(makePhone)], [['Notes', 'Shot', 'Next: Make'], []], 'phone: Next is the foot bar\'s last button, not red')
await phoneFits(makePhone, 'Make, phone')
await shot(makePhone, 'step-make-phone-light.png')
await makePhone.locator('#more-button').tap()
assert.deepEqual([(await moreRows(makePhone))[0], (await moreRows(makePhone)).at(-1)], ['Idea Concepts', 'Dark mode'], 'phone: ⋯ has Idea first, done, and light or dark last')
await shot(makePhone, 'step-make-phone-more-light.png')
await makePhone.locator('#more-theme').tap()
assert.deepEqual([await makePhone.evaluate(() => document.documentElement.dataset.theme), (await moreRows(makePhone)).at(-1)], ['dark', 'Light mode'], 'phone: Dark mode in ⋯ turns the studio dark, and the menu stays open')
await makePhone.locator('#more-theme').tap()
await makePhone.keyboard.press('Escape')
await makePhone.locator('#bar-action').tap()
assert.deepEqual([await shownView(makePhone), await tabs(makePhone)], ['make', MAKE_TABS], 'phone: Next opens Make; the marks stay')
await makePhone.locator('.board-views button[data-view="export"]').tap()
assert.deepEqual([await shownView(makePhone), await tabs(makePhone)], ['export', MAKE_TABS], 'phone: the Post tab opens Ready to post, the dot stays on Make, where the work is')
await makePhone.locator('#more-button').tap()
await Promise.all([makePhone.waitForURL(/concepts\.html/), makePhone.locator('#more-menu .more-step').tap()])
await makePhone.context().close()
ok('a board round: each step opens its view, selected, by click and by M, X, F and V; the Make step\'s Next: Make → on Board, not red, opens Make and goes there; on the phone the tabs carry the marks, one quiet line holds the sentence, Next is the foot bar\'s, and ⋯ has Idea and light or dark')

// Save these files, folded under the film in Ready to post: the export the old Final sent, with no
// confirm, copied when no agent listens, then through a waiting inbox.mjs.
const exporting = await open('.storyboard/video/round-3.html', { hash: '#b=export' })
assert.equal(await exporting.locator('.film-handoff-save').isVisible(), false, 'folded at first')
await exporting.click('#film-handoff-head')
assert.deepEqual([await exporting.locator('#film-handoff-head').getAttribute('aria-expanded'), await exporting.locator('#film-handoff-body p').textContent()], ['true', 'Each shot\'s start picture and prompts, shots.md and script.md, into .storyboard/video/final, to make or cut the video somewhere else.'])
await shot(exporting, 'step-export-handoff-desktop.png')
await exporting.click('.film-handoff-save')
await toastSays(exporting, 'Couldn\'t reach your agent. The message is copied: paste it in its chat.')
assert.equal(await exporting.locator('#final-dialog').isVisible(), false, 'no confirm')
assert.match(await exporting.evaluate(() => navigator.clipboard.readText()), EXPORT_MESSAGE)
assert.deepEqual(await stepper(exporting), states(4), 'the steps stay as they are')
await exporting.context().close()
const handing = await open('.storyboard/video/round-3.html', { live: true, hash: '#b=export' })
const handoffInbox = spawn(process.execPath, [join(skills, 'design-loop/scripts/inbox.mjs'), '.storyboard/video'], { cwd: repo })
let handoffOut = ''
handoffInbox.stdout.on('data', (chunk) => { handoffOut += chunk })
const handoffExit = new Promise(done => handoffInbox.on('exit', done))
await handing.waitForFunction(() => document.body.dataset.agent === 'listening', null, { timeout: 5000 })
await handing.click('#film-handoff-head')
await handing.click('.film-handoff-save')
await toastSays(handing, 'Sent the files of A Tour for another editor to your agent.')
assert.equal(await handoffExit, 0)
assert.match(handoffOut, /\nFinal export: round-3 \(A Tour\)\n[\s\S]+run 5\. Final /)
await handing.context().close()
ok('Save these files sends the export with no confirm: copied when no agent listens, and through a waiting inbox.mjs')

// ---- Add note, in the notes rail: one button and its menu of the three kinds. A spot arms annotate,
// as key C does, and a click on the frame pins a note there; this shot, a note on the shot on screen;
// the whole film, the general note. No links under the list, and no help line until annotate is on.
const noting = await open('.storyboard/video/round-2.html', { hash: '#b=board' })
assert.deepEqual([await noting.locator('#annotate-button .label').textContent(), await noting.locator('#screen-button').isVisible(), await noting.locator('#general-button').isVisible(), await noting.locator('#notes-hint').isVisible()], ['Add note', false, false, false])
const noteKind = kind => noting.locator('#note-menu .generate-menu-row').nth(kind)
async function addNote(kind, text, place) {
  await noting.click('#annotate-button')
  await noteKind(kind).click()
  if (place) await place()
  await noting.fill('#note-text', text)
  await noting.keyboard.press('Enter')
  await noting.locator('#note-text').waitFor({ state: 'hidden' })
}
await noting.click('#annotate-button')
assert.deepEqual(await noting.locator('#note-menu .generate-menu-row').evaluateAll(rows => rows.map(row => row.innerText.replace(/\s+/g, ' ').trim())), ['Click the frame to mark a spot C', 'Note on this shot', 'Note on the whole film'])
await shot(noting, 'add-note-menu-desktop.png')
await noting.keyboard.press('Escape')
assert.equal(await noting.locator('#note-menu').isVisible(), false, 'Esc closes the menu')
await addNote(0, 'Warmer light on the door.', async () => {
  assert.deepEqual([await noting.evaluate(() => document.body.dataset.annotate), await noting.locator('#note-menu').isVisible(), await noting.locator('#notes-hint').isVisible()], ['true', false, true], 'a spot: annotate on, the menu shut, its hint shown')
  const stage = await noting.locator('#stage').boundingBox()
  await noting.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2)
})
await noting.keyboard.press('c')
assert.equal(await noting.evaluate(() => document.body.dataset.annotate), 'false')
await addNote(1, 'Hold the shot a beat longer.')
await addNote(2, 'The whole film feels rushed.')
assert.deepEqual(await noting.evaluate(() => ({ pins: notes.pins.map(pin => [pin.label, pin.text]), shot: Boolean(notes.pins[1]?.whole), general: notes.general?.text })), { pins: [['A-tour--hook', 'Warmer light on the door.'], ['A-tour--hook', 'Hold the shot a beat longer.']], shot: true, general: 'The whole film feels rushed.' })
await noting.context().close()
const notingPhone = await open('.storyboard/video/round-2.html', { device: PHONE, hash: '#b=board' })
await notingPhone.locator('#bar-notes').tap()
await notingPhone.locator('#annotate-button').tap()
assert.deepEqual(await notingPhone.locator('#note-menu .generate-menu-row').evaluateAll(rows => rows.map(row => [row.innerText.replace(/\s+/g, ' ').trim(), row.getBoundingClientRect().height >= 44])), [['Tap the frame to mark a spot', true], ['Note on this shot', true], ['Note on the whole film', true]])
await shot(notingPhone, 'add-note-menu-phone.png')
await notingPhone.locator('#note-menu .generate-menu-row').nth(2).tap()
await notingPhone.locator('#note-text').waitFor()
await notingPhone.context().close()
ok('Add note: one button, its menu of a spot on the frame, this shot and the whole film, each making its note; Esc shuts it; on a phone, Tap and 44 px rows')

// ---- The round list names each round's step; the Idea step links to its page.
const make = await open('.storyboard/video/round-3.html', { live: true, hash: '#b=board' })
assert.equal(await make.locator('#board-tab-make').getAttribute('aria-selected'), 'true', 'the Make step opens the shot panel on its Make tab')
await make.keyboard.press('r')
await make.locator('#round-menu').waitFor()
assert.deepEqual(await make.locator('#round-menu .round-row-title').evaluateAll(titles => titles.map(title => title.firstChild.textContent)), ['Round 3 · Make', 'Round 2 · Board', 'Round 1 · Script', 'Concepts · Idea'])
await make.keyboard.press('Escape')
assert.deepEqual(await make.locator('#stepper button').evaluateAll(buttons => buttons.map(button => button.textContent)), STEPS, 'every step is a button: Idea a link, the rest views')
await make.locator('#stepper button', { hasText: 'Idea' }).click()
await make.waitForURL(/concepts\.html/)
await make.waitForSelector('body[data-ready="true"]')
assert.deepEqual(await stepper(make), states(0))
await make.context().close()
ok('the round list reads Round 3 · Make down to Concepts · Idea; the Make step opens on the Make tab; the Idea step links to the concepts')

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
      // Their header and Final are as they were: the step bar's steps are no views, and F is the
      // design loop's primary.
      assert.equal(await page.locator('#stepper button[data-view]').count(), 0, `${path}: no views in the step bar`)
      if (path.startsWith('.design-lab')) assert.equal(await page.locator('#step-primary kbd').textContent(), 'F', `${path}: F is the primary`)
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
assert.match(await oneLeft.locator('#agent-text').textContent(), /^Copied at \d\d:\d\d\. Paste it in your agent's chat\.$/)
await oneLeft.evaluate(() => setOutbox(null))
assert.equal(await sentence(oneLeft), 'Sent · your agent builds A Card in the repo.')
await oneLeft.context().close()
ok('design-loop and blockout: their steps in the bar, on a phone and a desktop, each with its sentence and primary; concepts use a concept, never a final; a blockout round makes the picture, with no Final or F before Text and logo; one variant left is Mark final, then Sent')

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('step checks passed')
