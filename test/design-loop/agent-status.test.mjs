// The status bar at the foot of Prontend Studio and its queue, and where each sent note stands, with
// mock tailscale and orca CLIs and the agent's own inbox.mjs and status.mjs. It checks: status.mjs sets
// the agent's line, answers a note and says when there is no such note; a message's send is read from
// its Send id line; from a file, the bar says the agent isn't listening, then listening once inbox.mjs
// listens, with a beat in inbox.js; a note sent is the agent's once inbox.mjs takes it, and stays so
// when the agent starts listening again before it built or answered anything, which is how a sent note
// once showed next to "waiting for notes"; the agent's line makes it Working on it; no word for 15 min
// is gone quiet; a round being made says so with its progress, and the round built marks the notes the
// agent had as In round 2, a chip that opens it; an answered note shows its reply, and the bar says so
// until the queue is opened; a note not done shows why; an inbox.js whose beat stopped is not
// listening, from a file and from the server; a job running is queued and an ended one is done; the
// server ends the jobs a stopped server left running; served, the bar follows status.js live, with no
// reload; a note sent while no agent listens is Saved, and the bar says the agent gets it when it
// listens again; a chat in Orca that listens then gets it as it arms, and the next note at once; from a
// file the page follows status.js too, and says quietly when it no longer can. The bar is in one place
// on every storyboard view and on a blockout. With a folder, it saves the bar's states, listening,
// working, making a round, answered, saved and not listening, at 1440x900 in light and dark and at
// 390x844. studio.test.mjs runs it after images.test.mjs.
// Run: node test/design-loop/agent-status.test.mjs [folder for screenshots]
import '../fake-env.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { jobEnded, jobStarted, makingProgress, readSend, readStatus, startMaking, updateStatus } from '../../skills/design-loop/scripts/agent-status.mjs'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { studioSandbox, TAILSCALE_NAME } from './serve-mocks/studio-server.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const scripts = join(skills, 'design-loop/scripts')
const shotsDir = process.argv[2] ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)
const MINUTE = 60000

const sandbox = await studioSandbox()
// Every build and helper runs as the Orca bot Scout, as an agent's would.
const env = { ...sandbox.env, PRONTEND_AGENT: 'bot:Scout' }
const repo = join(sandbox.root, 'repo')
mkdirSync(join(repo, '.claude/skills/design-lab'), { recursive: true })
writeFileSync(join(repo, '.claude/skills/design-lab/lab.json'), JSON.stringify({ build: `node ${JSON.stringify(join(here, 'lab/build.mjs'))} {round} {dist}` }))
const lab = join(repo, '.design-lab/billing')
cpSync(join(here, 'round-1'), join(lab, 'round-1'), { recursive: true })
const run = (script, args) => execFileSync(process.execPath, [script, ...args], { cwd: repo, env, encoding: 'utf8' })
const build = round => run(join(scripts, 'round.mjs'), [`.design-lab/billing/${round}`])
const status = (...args) => {
  const result = spawnSync(process.execPath, [join(scripts, 'status.mjs'), '.design-lab/billing', ...args], { cwd: repo, env, encoding: 'utf8' })
  return { code: result.status, out: result.stdout, err: result.stderr }
}
build('round-1')

// ---- status.mjs, and a message's send

let said = status('checking the brief')
assert.deepEqual([said.code, said.out], [0, 'Status for .design-lab/billing: checking the brief\n'], said.err)
assert.equal(readStatus(lab).now.text, 'checking the brief')
said = status('--answered', 'general', 'Yes.')
assert.deepEqual([said.code, said.err], [1, 'No sent note "general" to answer. The studio has no send on record.\n'])
said = status('--not-done', 'banana', 'No.')
assert.deepEqual([said.code, said.err], [1, '"banana" is not a note: name general, pick, final, post, captions, a pin\'s number such as 3, or all.\n'])
said = status('--done')
assert.deepEqual([said.code, readStatus(lab).now], [0, null])
assert.equal(status().code, 1, 'with nothing to say, it gives its usage')
const message = 'Design notes from the design-loop studio.\n\nScreen folder: .design-lab/billing\nRound: round-2 (.design-lab/billing/round-2.html)\nSend id: a1b2c3d4e5f6\nPick: B List\n\n## General note\n\nToo many boxes.\n\n## Variant B-list\n\n- Pin 1: Bigger.\n- Pin 3, whole screen: Less.\n'
assert.deepEqual(readSend(message), { id: 'a1b2c3d4e5f6', round: 'round-2', notes: ['general', 'pin 1', 'pin 3', 'pick'] })
assert.equal(readSend(message.replace(/^Send id: .*\n/m, '')), null, 'a message from before sends had ids has none')
// Ready to post's Approve and send is its own note, post; a caption's lines, quoted, are never notes.
const ready = 'Ready to post from the blockout studio.\n\nImage folder: .blockout/bake\nRound: round-3 (.blockout/bake/round-3.html)\nSend id: f6e5d4c3b2a1\nReady to post: A-warm (A Warm)\n\n### Facebook · Instagram, .blockout/bake/final/facebook-instagram/\nCaption: .blockout/bake/final/facebook-instagram/caption.md\n> Pick: our three loaves\n> - Pin 2 on the map\n'
assert.deepEqual(readSend(ready), { id: 'f6e5d4c3b2a1', round: 'round-3', notes: ['post'] })
ok('status.mjs sets and clears the agent\'s line and says when there is no such note; a message\'s send is read from its Send id line, and Ready to post\'s is the note post')

// ---- The bar from a file, with the agent's own inbox.mjs

const browser = await launchChromium({ args: [`--host-resolver-rules=MAP ${TAILSCALE_NAME} [::1]`] })
const errors = []
const DESKTOP = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }

// A page in a new browser, or in the browser of another page, with its notes.
async function open(url, { device = DESKTOP, colorScheme = 'light', beside = null } = {}) {
  const context = beside?.context() ?? await browser.newContext({ ...device, colorScheme })
  // As in a real browser: Playwright's navigator.webdriver would stop the page reading rounds.js and status.js.
  if (!beside) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  // A refused connection is expected: a send to an inbox that just ended.
  page.on('console', message => message.type() === 'error' && !message.text().includes('ERR_CONNECTION_REFUSED') && errors.push(message.text()))
  await page.goto(url)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}

const barOf = page => page.evaluate(() => [document.getElementById('agent-bar').dataset.state, document.getElementById('agent-text').textContent, document.getElementById('agent-more').textContent])
async function barIs(page, state, text) {
  try {
    await page.waitForFunction(([wanted, pattern]) => document.getElementById('agent-bar').dataset.state === wanted && new RegExp(pattern).test(document.getElementById('agent-text').textContent), [state, text.source], { timeout: 15000 })
  }
  catch {
    assert.fail(`the bar should be ${state}, ${text}: it is ${JSON.stringify(await barOf(page))} on ${page.url()}, agent ${await page.evaluate(() => document.body.dataset.agent)}`)
  }
}
const chips = page => page.locator('#notes-list .note-chip').allTextContents()
const moving = page => page.evaluate(() => document.getElementById('agent-bar').dataset.moving)
const readInbox = () => JSON.parse(/designLabInbox\((.*)\)/s.exec(readFileSync(join(lab, 'inbox.js'), 'utf8'))[1])

function startInbox(folder = '.design-lab/billing') {
  const child = spawn(process.execPath, [join(scripts, 'inbox.mjs'), folder], { cwd: repo, env })
  let out = ''
  child.stdout.on('data', (chunk) => { out += chunk })
  return { child, exit: new Promise(done => child.on('exit', code => done({ code, out }))) }
}

// A general note: a storyboard round makes it from Add note's menu, others from Add general note.
async function sendGeneral(page, text) {
  if (await page.evaluate(() => 'board' in document.body.dataset)) {
    await page.click('#annotate-button')
    await page.locator('#note-menu .generate-menu-row', { hasText: 'Note on the whole film' }).click()
  }
  else await page.click('#general-button')
  await page.fill('#note-text', text)
  await page.keyboard.press('Enter')
  await page.click('#send-button')
}

const page = await open(pathToFileURL(join(lab, 'round-1.html')).href)
// status.mjs ran as Scout, so the page knows the agent's name before any inbox says it.
await barIs(page, 'away', /^Scout isn't listening\. Send copies your notes to paste in its chat\.$/)
assert.equal(await page.locator('#send-status').count(), 0, 'no line under Send: status lives in the bar')
let inbox = startInbox()
await barIs(page, 'listening', /^Scout is listening$/)
assert.ok(Date.now() - readInbox().beat < 15000, 'inbox.mjs writes its beat into inbox.js')
assert.equal(await moving(page), 'false', 'nothing moves while the agent waits')
ok('from a file: not listening, then listening once inbox.mjs listens, with a beat in inbox.js')

await sendGeneral(page, 'The total reads small next to the subtotal.')
const taken = await inbox.exit
assert.equal(taken.code, 0)
assert.ok(taken.out.includes('The total reads small next to the subtotal.') && !taken.out.includes('Send id:'), `the agent reads the notes, with no send id:\n${taken.out}`)
const sendId = await page.evaluate(() => notes.general.send)
assert.match(sendId, /^[0-9a-f]{12}$/, 'the page stamps the note with its send')
await barIs(page, 'has', /^Scout has your note · 1 min$/)
assert.equal(await moving(page), 'true', 'the mark moves while the agent has the note')
assert.deepEqual(await chips(page), ['Scout has it'])
const first = readStatus(lab).sends[0]
assert.deepEqual([first.id, first.round, first.via, first.notes, first.took > 0, first.built], [sendId, 'round-1', 'agent', ['general'], true, null])
// The agent starts listening again before it did anything with the note, as Scout did: the bar still
// says it has the note, never that it waits for notes.
inbox = startInbox()
await page.waitForFunction(() => document.body.dataset.agent === 'listening')
await page.waitForTimeout(500)
assert.deepEqual((await barOf(page)).slice(0, 2), ['has', 'Scout has your note · 1 min'], 'a listening inbox does not hide a note the agent has')
ok('a sent note is Scout\'s once inbox.mjs takes it, and stays so while the agent listens again: never "waiting for notes" beside it')

said = status('retiming the subtitles to the voice')
assert.equal(said.out, 'Status for .design-lab/billing: retiming the subtitles to the voice (on 1 note)\n')
await barIs(page, 'working', /^Scout has your note and is working on it: retiming the subtitles to the voice · 1 min$/)
assert.deepEqual(await chips(page), ['Working on it'])
await page.click('#agent-line')
await page.waitForSelector('#agent-queue:not([hidden])')
assert.deepEqual(await page.locator('#queue-now .queue-what').allTextContents(), ['Retiming the subtitles to the voice', 'General note: The total reads small next to the subtotal. · round 1 Working on it'], 'Now holds the agent\'s line and the note it works on')
assert.match(await page.locator('#queue-now .queue-about').first().textContent(), /^Since \d\d:\d\d · updated 1 min ago$/)
assert.deepEqual([await page.locator('#queue-waiting .queue-row').count(), await page.locator('#queue-waiting-empty').isVisible()], [0, true], 'Queued holds only what waits')
assert.equal((await page.locator('#agent-queue').textContent()).includes('listening'), false, 'nothing in the queue says the agent listens while it works on a note')
const markColours = await page.evaluate(() => {
  const probe = document.createElement('i')
  document.body.append(probe)
  const colour = (value) => {
    probe.style.color = value
    return getComputedStyle(probe).color
  }
  const [text, accent] = [colour('var(--text)'), colour('var(--accent)')]
  probe.remove()
  return [getComputedStyle(document.querySelector('.agent-mark')).backgroundColor, text, accent]
})
assert.ok(markColours[0] === markColours[1] && markColours[0] !== markColours[2], `the working mark is the neutral text colour, not the red accent: ${markColours}`)
await page.keyboard.press('Escape')
assert.equal(await page.locator('#agent-queue').isHidden(), true, 'Esc closes the queue')
ok('the agent\'s line: Working on it, in the bar and the queue, live from a file')

// No word for 15 min: gone quiet.
updateStatus(lab, (info) => {
  for (const send of info.sends) Object.assign(send, { at: send.at - 16 * MINUTE, took: send.took - 16 * MINUTE, working: send.working - 16 * MINUTE })
  Object.assign(info.now, { at: info.now.at - 16 * MINUTE, since: info.now.since - 16 * MINUTE })
})
await barIs(page, 'quiet', /^No word from Scout for 16 min$/)
assert.equal(await moving(page), 'false')
ok('no word for 16 min with a note open: gone quiet')

// A round being made, then built: the note is in it.
startMaking(lab, 'round-2', { total: 5, unit: 'shots' })
makingProgress(lab, 2, 5)
await barIs(page, 'making', /^Scout is making round 2 · 2 of 5 shots$/)
assert.equal(await moving(page), 'true')
cpSync(join(lab, 'round-1'), join(lab, 'round-2'), { recursive: true })
build('round-2')
await page.waitForURL(/round-2\.html/, { timeout: 8000 })
await page.waitForSelector('body[data-ready="true"]')
assert.deepEqual([readStatus(lab).sends[0].built, readStatus(lab).now, readStatus(lab).making], ['round-2', null, null], 'the build marks the note and clears the line')
await barIs(page, 'listening', /^Scout is listening$/)
await page.click('#agent-line')
assert.deepEqual(await page.locator('#queue-done .queue-what').allTextContents(), ['General note: The total reads small next to the subtotal. · round 1 In round 2'])
assert.equal(await page.locator('#queue-now .queue-what').first().textContent(), 'Scout is listening', 'with no note open, Now says the agent listens')
await page.click('#agent-line')
const older = await open(pathToFileURL(join(lab, 'round-1.html')).href, { beside: page })
await barIs(older, 'ready', /^Round 2 is ready$/)
assert.equal(await older.locator('#agent-action').textContent(), 'Open round 2')
assert.deepEqual(await chips(older), ['In round 2'])
await older.click('#notes-list .note-chip[data-round]')
await older.waitForURL(/round-2\.html/)
await older.close()
ok('a round being made says so with its progress; built, the note the agent had is In round 2, and the chip and Round 2 is ready open it')

// An answer, for a note that needs no new round.
await sendGeneral(page, 'Is the total in bold?')
await inbox.exit
said = status('--answered', 'general', 'Yes, the total is bold at 16 px.')
assert.equal(said.out, 'Status for .design-lab/billing: general of round-2 answered: Yes, the total is bold at 16 px.\n')
await barIs(page, 'answered', /^Scout answered your note$/)
assert.deepEqual(await chips(page), ['Answered'])
assert.equal(await page.locator('#notes-list .note-reply').textContent(), 'Scout: Yes, the total is bold at 16 px.')
assert.equal(await page.locator('#agent-action').textContent(), 'See the answer')
await page.click('#agent-action')
await page.waitForSelector('#agent-queue:not([hidden])')
assert.deepEqual(await page.locator('#queue-done .queue-about').first().textContent(), 'Scout: Yes, the total is bold at 16 px.')
await page.keyboard.press('Escape')
await barIs(page, 'away', /^Scout isn't listening\./)
ok('an answered note shows its reply under it; the bar says so until the queue is opened')

// A note the agent did not apply says why.
inbox = startInbox()
await page.waitForFunction(() => document.body.dataset.agent === 'listening')
await page.click('#notes-list .note-row')
await page.fill('#note-text', 'Make it red.')
await page.keyboard.press('Enter')
await page.click('#send-button')
await inbox.exit
said = status('--not-done', 'general', 'Red is for errors in this theme.')
assert.equal(said.code, 0, said.err)
await page.waitForFunction(() => document.querySelector('#notes-list .note-chip')?.textContent === 'Not done')
assert.equal(await page.locator('#notes-list .note-reply').textContent(), 'Why: Red is for errors in this theme.')
ok('a note not done shows why')

// A beat that stopped: an inbox.js left by a helper that no longer listens.
const listener = createServer(socket => socket.destroy())
await new Promise(done => listener.listen(0, '127.0.0.1', done))
const fakeInbox = beat => writeFileSync(join(lab, 'inbox.js'), `designLabInbox(${JSON.stringify({ port: listener.address().port, token: 'still-here', agent: 'Scout', beat })})\n`)
fakeInbox(Date.now() - 60000)
await page.waitForTimeout(2000)
assert.equal((await barOf(page))[0] === 'listening', false, 'a stale beat is not listening')
assert.equal(await page.evaluate(() => document.body.dataset.agent), 'away')
fakeInbox(Date.now())
await page.waitForFunction(() => document.body.dataset.agent === 'listening')
fakeInbox(Date.now() - 60000)
await page.waitForFunction(() => document.body.dataset.agent === 'away')
ok('an inbox.js whose beat stopped is not listening; a fresh beat is')

// Jobs: one running is queued, one ended is done.
jobStarted(lab, { id: 'job-1', kind: 'generate', round: 'round-2', label: 'A-card' })
updateStatus(lab, (info) => { info.jobs[0].text = 'Waiting for the image model… 20 s' })
await page.waitForFunction(() => document.getElementById('agent-more').textContent === ' · 1 queued')
await page.click('#agent-line')
await page.waitForFunction(() => document.querySelector('#queue-waiting .queue-row[data-state="running"]'))
assert.match(await page.locator('#queue-waiting .queue-row[data-state="running"]').textContent(), /^A Card · image Running/)
jobEnded(lab, 'job-1', { failed: false })
await page.waitForFunction(() => document.querySelector('#queue-done .queue-row[data-state="made"]'))
assert.equal(await page.locator('#agent-more').textContent(), '')
await page.keyboard.press('Escape')
ok('a running job is queued with its progress, and once it ended it is done')

// The page from a file follows status.js while it can read it, and says quietly when it no longer can.
assert.equal(await page.locator('#agent-stale').isHidden(), true)
// The page stops hearing, as when its polls fail: its last word is a minute old.
await page.evaluate(() => {
  clearTimeout(pollTimer)
  pollTimer = -1
})
await page.waitForTimeout(2000)
await page.evaluate(() => {
  statusReadAt = Date.now() - 60000
  renderAgentBar()
})
assert.equal(await page.locator('#agent-stale').isVisible(), true, 'a page that stopped hearing says so')
await page.click('#agent-line')
assert.match(await page.locator('#queue-foot').textContent(), /^Not live: this page last heard at \d\d:\d\d\. Reload it to see the latest\.$/)
await page.keyboard.press('Escape')
await page.context().close()
ok('from a file it follows status.js live, and says quietly once it can no longer')

// ---- The studio server: jobs it left, the beat, and the bar live on a phone

const video = join(repo, '.storyboard/video')
cpSync(join(here, '../storyboard/video'), video, { recursive: true, filter: source => !/\/(?:round-1|concepts)(?:\/|$)/.test(source) })
run(join(skills, 'storyboard/scripts/round.mjs'), ['.storyboard/video/round-2'])
const image = join(repo, '.blockout/post')
cpSync(join(here, '../blockout/round-1'), join(image, 'round-1'), { recursive: true })
writeFileSync(join(image, 'brief.md'), '# Clock-in post\n\nOutput: 1080x1350, 1080x1920\n\nMedium: SVG\n\nStyle: A flat vector illustration for a feed post.\n')
run(join(skills, 'blockout/scripts/round.mjs'), ['.blockout/post/round-1'])
jobStarted(video, { id: 'left', kind: 'clip', round: 'round-2', label: 'A-tour--hook' })
const started = sandbox.serve(['start'])
assert.equal(started.code, 0, started.err + started.out)
assert.deepEqual([readStatus(video).jobs[0].state, readStatus(video).jobs[0].text], ['failed', 'The studio on this Mac stopped before this finished.'], 'the server ends a job a stopped server left running')
const link = started.out.split('\n').find(line => line.includes(`http://${TAILSCALE_NAME}:`) && line.includes('/video-')).trim()
const videoStatus = (...args) => spawnSync(process.execPath, [join(scripts, 'status.mjs'), '.storyboard/video', ...args], { cwd: repo, env, encoding: 'utf8' })

const phone = await open(link, { device: PHONE })
await barIs(phone, 'away', /^Scout isn't listening now$/)
const served = (inboxJs) => writeFileSync(join(video, 'inbox.js'), `designLabInbox(${JSON.stringify(inboxJs)})\n`)
served({ port: listener.address().port, token: 'still-here', agent: 'Scout', beat: Date.now() - 60000 })
await phone.waitForTimeout(2500)
assert.equal((await barOf(phone))[0], 'away', 'served, a stale beat is not listening')
served({ port: listener.address().port, token: 'still-here', agent: 'Scout', beat: Date.now() })
await barIs(phone, 'listening', /^Scout is listening$/)
served(null)
await barIs(phone, 'away', /^Scout isn't listening/)
videoStatus('drawing the hook again')
await barIs(phone, 'working', /^Scout is working on it: drawing the hook again · 1 min$/)
videoStatus('--done')
await barIs(phone, 'away', /^Scout isn't listening/)
const box = await phone.locator('#agent-bar').boundingBox()
const foot = await phone.locator('#phone-bar').boundingBox()
assert.ok(box.height >= 44 && Math.abs(box.y + box.height - foot.y) < 1, `on a phone the bar sits on the bar at the foot, 44 px high: ${JSON.stringify([box, foot])}`)
await phone.locator('#agent-line').tap()
await phone.waitForSelector('#agent-queue:not([hidden])')
const sheet = await phone.locator('#agent-queue').boundingBox()
assert.ok(sheet.width === 390 && Math.abs(sheet.y + sheet.height - 844) < 1, `the queue opens as a sheet: ${JSON.stringify(sheet)}`)
await phone.locator('#queue-close').tap()
assert.equal(await phone.locator('#agent-queue').isHidden(), true)
ok('served on a phone, the bar follows inbox.js and status.js live with no reload; a stale beat is not listening; the queue is a sheet')

// A note sent while no agent listens is saved, and the bar says when it goes.
const desk = await open(link.replace(TAILSCALE_NAME, '127.0.0.1'))
await desk.waitForFunction(() => document.body.dataset.reach === 'queue')
assert.match(await desk.locator('#send-button').getAttribute('title'), /^Scout isn't listening now\. Send saves your notes, and Scout gets them when it listens again\.$/)
await sendGeneral(desk, 'Hold the hook a beat longer.')
await barIs(desk, 'saved', /^Your note is saved; Scout gets it when it listens again$/)
assert.deepEqual(await chips(desk), ['Saved'])
assert.equal(readStatus(video).sends.at(-1).via, 'queue')
// Scout's chat in Orca listens: it gets the saved note as it arms, and Scout has it.
const inChat = { ...env, ORCA_AGENT_SESSION_ID: 'chat-scout' }
const armed = spawnSync(process.execPath, [join(scripts, 'inbox.mjs'), '.storyboard/video'], { cwd: repo, env: inChat, encoding: 'utf8' })
assert.match(armed.stdout, /Hold the hook a beat longer\.[\s\S]*\nListening for studio notes on \.storyboard\/video in this chat\./)
await barIs(desk, 'has', /^Scout has your note · 1 min$/)
assert.deepEqual(await chips(desk), ['Scout has it'])
videoStatus('holding the hook for 1.5 s')
await barIs(desk, 'working', /^Scout has your note and is working on it: holding the hook for 1\.5 s · 1 min$/)
assert.deepEqual(await chips(desk), ['Working on it'])
videoStatus('--answered', 'general', 'Held it for 1.5 s.')
await desk.click('#agent-line')
await desk.locator('#queue-close').click()
await barIs(desk, 'listening', /^Scout is listening$/)
// While the chat listens, the next note goes to it at once.
const sendsBefore = sandbox.orcaRuns().filter(run => run.args[1] === 'send').length
await desk.click('#notes-list .note-row')
await desk.fill('#note-text', 'Cut the last beat.')
await desk.keyboard.press('Enter')
await desk.click('#send-button')
await barIs(desk, 'has', /^Scout has your note · 1 min$/)
const toChat = sandbox.orcaRuns().filter(run => run.args[1] === 'send')
assert.equal(toChat.length, sendsBefore + 1)
assert.ok(toChat.at(-1).args[2] === 'orca_session_id:chat-scout' && toChat.at(-1).args[3].includes('Cut the last beat.'), 'the note went to Scout\'s chat')
spawnSync(process.execPath, [join(scripts, 'inbox.mjs'), '.storyboard/video', '--stop'], { cwd: repo, env: inChat })
ok('a note sent while no agent listens is Saved, and the bar says Scout gets it when it listens again; Scout\'s chat gets it as it arms, then the next one at once, and the bar says Scout is listening')

// The bar is in the same place on every storyboard view, and on a blockout.
const places = []
for (const view of ['board', 'script', 'make', 'export']) {
  const shown = await open(`${pathToFileURL(join(video, 'round-2.html')).href}#b=${view}`)
  places.push(JSON.stringify(await shown.locator('#agent-bar').boundingBox()))
  assert.equal(await shown.locator('#agent-line').isVisible(), true, `the bar shows on ${view}`)
  await shown.context().close()
}
const blockout = await open(pathToFileURL(join(image, 'round-1.html')).href)
places.push(JSON.stringify(await blockout.locator('#agent-bar').boundingBox()))
await blockout.context().close()
assert.equal(new Set(places).size, 1, `the bar sits in one place: ${places.join(' ')}`)
ok('the bar is in one place on Board, Script, Make, Export and a blockout')

// ---- The bar's states, for the eye

if (shotsDir) {
  const send = 'shots0000001'
  const quietInbox = beat => served(beat ? { port: listener.address().port, token: 'still-here', agent: 'Scout', beat } : null)
  // A note answered yesterday: the agent is free again, and the note says how it ended.
  const settled = () => updateStatus(video, (info) => {
    const at = Date.now() - 25 * 60 * MINUTE
    Object.assign(info, { sends: [{ id: send, round: 'round-2', at, via: 'agent', to: 'Scout', notes: ['general'], took: at, working: at, built: null, answers: { general: { state: 'answered', text: 'Done: the subtitle starts with the voice now.', at } } }], now: null, making: null, jobs: [] })
  })
  const withNote = view => view.evaluate((id) => {
    notes.general = { text: 'The subtitle comes in late against the voice on the Board tab.', sent: true, send: id, ref: 'general' }
    saveNotes()
  }, send)
  const states = {
    listening() {
      settled()
      quietInbox(Date.now())
    },
    working() {
      quietInbox(Date.now())
      updateStatus(video, (info) => {
        const at = Date.now() - 3 * MINUTE
        info.sends = [{ id: send, round: 'round-2', at, via: 'agent', to: 'Scout', notes: ['general'], took: at, working: at, built: null, answers: {} }]
        info.now = { text: 'retiming the subtitles to the voice', at, since: at }
        info.jobs = [{ id: 'j1', kind: 'clip', round: 'round-2', label: 'A-tour--hook', text: 'Waiting for the video model: a 5 s clip', started: at, at: Date.now(), state: 'running' }]
      })
    },
    making() {
      updateStatus(video, (info) => {
        info.now = null
        info.jobs = []
        info.making = { round: 'round-3', started: Date.now() - MINUTE, at: Date.now(), done: 2, total: 5, unit: 'shots' }
      })
    },
    answered() {
      updateStatus(video, (info) => {
        info.making = null
        info.sends[0].answers = { general: { state: 'answered', text: 'The fix is in the studio now: subtitles keep time with the voice from the next build.', at: Date.now() } }
      })
    },
    saved() {
      quietInbox(null)
      updateStatus(video, (info) => {
        const at = Date.now() - 2 * MINUTE
        Object.assign(info, { sends: [{ id: send, round: 'round-2', at, via: 'queue', notes: ['general'], took: null, working: null, built: null, answers: {} }], now: null, making: null, jobs: [] })
      })
    },
    away() {
      settled()
      quietInbox(null)
    },
  }
  const pages = []
  for (const [name, device, colorScheme] of [['desktop-light', DESKTOP, 'light'], ['desktop-dark', DESKTOP, 'dark'], ['phone', PHONE, 'light']]) {
    const view = await open(device === PHONE ? link : pathToFileURL(join(video, 'round-2.html')).href, { device, colorScheme })
    await withNote(view)
    pages.push([name, view])
  }
  for (const [state, set] of Object.entries(states)) {
    set()
    for (const [name, view] of pages) {
      await view.evaluate(() => localStorage.removeItem('prontend-studio:answers-seen:' + FOLDER))
      await barIs(view, state, /./)
      await view.evaluate(() => { document.getElementById('toast').hidden = true })
      await view.screenshot({ path: join(shotsDir, `status-${state}-${name}.png`) })
      // And with the queue open: its head and Now say what the bar says.
      await view.click('#agent-line')
      await view.waitForSelector('#agent-queue:not([hidden])')
      await view.waitForTimeout(300)
      await view.screenshot({ path: join(shotsDir, `status-${state}-queue-${name}.png`) })
      await view.locator('#queue-close').click()
    }
  }
  for (const [, view] of pages) await view.context().close()
  ok(`the bar's states saved in ${shotsDir}`)
}

listener.close()
await browser.close()
sandbox.serve(['stop'])
assert.deepEqual(errors, [], `the pages logged errors:\n${errors.join('\n')}`)
ok('no page logged an error')
