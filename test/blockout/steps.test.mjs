// A blockout's steps can't be skipped, and every press shows what happened. In a round of two variants
// with a picture made for B, it checks: the three primaries, Make the picture with its price (key I)
// for a variant with no picture, Use this picture for one with a picture and, with no Text or Logo line
// in the brief, Use this picture and export; no Final and no F before Text and logo; Use picture's
// confirm and message; the hint on a note about the headline on a picture; after a send, the step bar's
// line with who got it, when, and what is being built, then the tab moving to the new round with Round
// N is ready, or Open round N while a note holds it, and the line once no round came in 3 minutes; on an
// older round Go to round N, the step's own action outlined beside it, and a confirm that warns; a
// helper that misses one call still gets the notes, and one that stops answering is let go and taken
// back once it answers; at 1440 x 900 and 390 x 844, light and dark. blockout.test.mjs runs it; it
// also runs on its own. Run: node test/blockout/steps.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { here, repo, run, shotsDir } from './helpers.mjs'

const ok = text => console.log(`ok  ${text}`)
const B = 'B-split--1080x1350'
const RESULT = `round-1-${B}-1.png`
const BRIEF = '# New Year post\n\nOutput: 1080x1350, 1080x1920\nMedium: SVG\n\nText: headline "Bawas oras sa DTR", set later.\nLogo: the dark lockup, placed later.\n\nStyle: A flat vector illustration of a cafe table in the morning.\n'
const BARE = '# New Year post\n\nOutput: 1080x1350, 1080x1920\nMedium: SVG\n\nStyle: A flat vector illustration of a cafe table in the morning.\n'

const browser = await launchChromium()
const errors = []

// A picture made for B at 1080 x 1350: a flat PNG, as Generate keeps it, with its record.
const painter = await browser.newPage({ viewport: { width: 432, height: 540 } })
await painter.setContent('<body style="margin:0;background:#6d8a74"></body>')
const png = await painter.screenshot({ type: 'png' })
await painter.close()
function lab(name, brief) {
  const dir = join(repo, '.blockout', name)
  cpSync(join(here, 'round-1'), join(dir, 'round-1'), { recursive: true })
  writeFileSync(join(dir, 'brief.md'), brief)
  mkdirSync(join(dir, 'generated'), { recursive: true })
  writeFileSync(join(dir, 'generated', RESULT), png)
  writeFileSync(join(dir, 'generated', RESULT.replace('.png', '.json')), JSON.stringify({ file: RESULT, round: 'round-1', label: B, model: 'google/nano-banana-2.1/edit', name: 'Nano Banana 2.1', prompt: 'A bright photo of a cafe table.', size: [1080, 1350], parameters: { aspect_ratio: '4:5', resolution: '1k' }, pixels: [432, 540], prediction: 'prediction-1', created: '2026-12-07T08:10:00.000Z', seconds: 4 }))
  const built = run('round.mjs', `.blockout/${name}/round-1`)
  assert.equal(built.code, 0, built.out)
  return dir
}
const stepsDir = lab('steps', BRIEF)
lab('bare', BARE)

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESKTOP = { viewport: { width: 1440, height: 900 } }
// live: the page reads rounds.js and inbox.js, as a real tab does; Playwright's webdriver flag stops it.
async function open(path, { device = DESKTOP, theme = 'light', live = false, hash = '' } = {}) {
  const context = await browser.newContext({ ...device, colorScheme: theme, permissions: ['clipboard-read', 'clipboard-write'] })
  if (live) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/ERR_CONNECTION_REFUSED|ERR_FAILED|ERR_EMPTY_RESPONSE/.test(message.text()) && errors.push(message.text()))
  await page.goto(pathToFileURL(join(repo, path)).href + hash)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const isPhone = page => page.viewportSize().width < 700
const primary = page => page.locator(isPhone(page) ? '#bar-action .label' : '#step-primary .label').textContent()
const sentence = page => page.locator('#step-now').textContent()
const current = page => page.locator('#stepper li[aria-current]').textContent()
async function toastSays(page, text) {
  try {
    await page.waitForFunction(expected => document.getElementById('toast').firstChild?.textContent === expected, text, { timeout: 8000 })
  } catch {
    assert.equal(await page.evaluate(() => document.getElementById('toast').firstChild?.textContent), text, 'the toast')
  }
}
const shot = async (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })
const clock = /\d\d:\d\d/.source

// The one filled red button is the step's primary; nothing else has the accent as its fill.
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

// Every control a finger can reach is 44 px or more each way, and nothing scrolls sideways.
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
}

// ---- The three primaries, light and dark, on a desktop and a phone. No Final and no F before Text and logo.
const ROUNDS_NOW = 'Pick a variant, make a picture, add notes. The headline and logo go on in the next step, as a layer.'
const PICTURE_NOW = 'Add notes on the picture for another round, or use it. The headline and logo go on in the next step, as a layer.'
for (const [device, size] of [['desktop', DESKTOP], ['phone', PHONE]]) {
  for (const theme of ['light', 'dark']) {
    const where = `${device} ${theme}`
    const page = await open('.blockout/steps/round-1.html', { device: size, theme })
    assert.deepEqual([await current(page), await sentence(page), await primary(page)], ['Rounds', ROUNDS_NOW, device === 'phone' ? 'Make picture · $0.06' : 'Make the picture · $0.06'], `${where}: A has no picture`)
    if (device === 'desktop') assert.equal(await page.locator('#step-primary kbd').textContent(), 'I', `${where}: Make the picture is key I`)
    await page.keyboard.press('f')
    assert.equal(await page.locator('#final-dialog').isVisible(), false, `${where}: F does nothing before Text and logo`)
    await onePrimary(page)
    if (device === 'phone') await phoneFits(page, `${where}, no picture`)
    await shot(page, `steps-no-picture-${device}-${theme}.png`)
    await page.keyboard.press('2')
    assert.deepEqual([await current(page), await sentence(page), await primary(page)], ['Rounds', PICTURE_NOW, device === 'phone' ? 'Use picture' : 'Use this picture'], `${where}: B has a picture`)
    if (device === 'desktop') assert.equal(await page.locator('#step-primary kbd').isVisible(), false, `${where}: Use this picture has no key`)
    await page.keyboard.press('f')
    assert.equal(await page.locator('#final-dialog').isVisible(), false, `${where}: F still does nothing`)
    await onePrimary(page)
    if (device === 'phone') await phoneFits(page, `${where}, with a picture`)
    await shot(page, `steps-picture-${device}-${theme}.png`)
    await page.context().close()
  }
}
ok('a round with no picture on the variant on screen offers Make the picture with its price (key I), one with a picture Use this picture; F does nothing before Text and logo; desktop and phone, light and dark')

// ---- Use this picture: its confirm, and the message that has the agent set the words, in this round.
const use = await open('.blockout/steps/round-1.html', { hash: '#v=2' })
// B has a picture, so Rounds opens on it. A note on the picture about its headline hears that the words
// go on in the next step.
await use.waitForFunction(() => document.body.dataset.result === 'shown')
await use.keyboard.press('c')
const frame = await use.locator('#screen').boundingBox()
await use.mouse.click(frame.x + 540 * frame.width / 1080, frame.y + 200 * frame.width / 1080)
await use.locator('#note-text').waitFor()
assert.equal(await use.locator('#note-target').textContent(), '#headline, labelled "headline, 6 words, centred"')
assert.deepEqual([await use.locator('#note-hint').isVisible(), await use.locator('#note-hint').textContent()], [true, 'The words go on in the next step. Use this picture when the picture is right.'], 'a note on the headline of a picture: the words come next')
await shot(use, 'steps-note-hint.png')
await use.keyboard.press('Escape')
await use.keyboard.press('Escape')
await use.click('#step-primary')
await use.locator('#final-dialog').waitFor()
assert.deepEqual([await use.locator('#final-title').textContent(), await use.locator('#final-next').textContent(), await use.locator('#final-older').isVisible(), await use.locator('#final-confirm').textContent()], ['Use this picture?', 'Result 1 of B Split, by Nano Banana 2.1. Your agent sets the words and the logo on it from the brief, and you move on to Text and logo.', false, 'Use and copy'])
await use.click('#final-confirm')
await toastSays(use, 'Couldn\'t reach your agent. The message is copied: paste it in its chat.')
const picture = await use.evaluate(() => navigator.clipboard.readText())
assert.equal(picture, `Design notes from the blockout studio.\n\nImage folder: .blockout/steps\nRound: round-1 (.blockout/steps/round-1.html)\nUse picture: round-1 ${B}, generated/${RESULT}\n\nNext: use the blockout skill, 4. Text and logo, without asking again. In .blockout/steps, write round-1/${B}.text.json from the brief's Text and Logo lines, over generated/${RESULT}, compose and check it with compose.mjs .blockout/steps --round round-1 --variant B-split --screen 1080x1350 --result 1, log it in brief.md, then build round-1 again: it opens at the Text and logo step. Give the composed PNG's path in your reply.\n`)
assert.equal(await primary(use), 'Sent')
assert.match(await use.locator('#agent-text').textContent(), new RegExp(`^Copied at ${clock}\\. Paste it in your agent's chat: this tab moves on when round 1 is built again\\.$`))
await use.keyboard.press('f')
assert.equal(await use.locator('#final-dialog').isVisible(), false, 'F does nothing once it went')
await use.context().close()
ok(`Use this picture: the confirm names the result, and the message has a Use picture line and a Next line for Text and logo in the same round\n\n----- use picture, copied -----\n${picture}----- end -----\n`)

// ---- A brief with no Text and no Logo line: Use this picture goes straight to the export.
const bare = await open('.blockout/bare/round-1.html', { hash: '#v=2' })
assert.equal(await primary(bare), 'Use this picture and export')
await bare.click('#step-primary')
await bare.locator('#final-dialog').waitFor()
assert.deepEqual([await bare.locator('#final-title').textContent(), await bare.locator('#final-next').textContent(), await bare.locator('#final-confirm').textContent()], ['Use this picture and export it?', 'Result 1 of B Split, by Nano Banana 2.1. The brief has no words or logo to set on it, so your agent exports it to .blockout/bare/final.', 'Use and export and copy'])
await bare.click('#final-confirm')
await toastSays(bare, 'Couldn\'t reach your agent. The message is copied: paste it in its chat.')
const exported = await bare.evaluate(() => navigator.clipboard.readText())
assert.ok(exported.startsWith(`Blockout final from the blockout studio.\n\nImage folder: .blockout/bare\nRound: round-1 (.blockout/bare/round-1.html)\nUse picture: round-1 ${B}, generated/${RESULT}\nVariant: B-split\n`), exported)
assert.ok(exported.endsWith(`The brief has no words or logo to set on it, so .blockout/bare/generated/${RESULT} is the finished image: give its path too.\n`), exported)
assert.match(await bare.locator('#stepper').textContent(), /Final/)
await bare.context().close()
ok(`with no Text or Logo line in the brief, Use this picture and export sends the final with the picture\n\n----- use and export, copied -----\n${exported}----- end -----\n`)

// ---- After a send: who got it and when, what is being built; the tab moves when it lands.
const inboxOf = (env = {}) => {
  const child = spawn(process.execPath, [join(here, '../../skills/design-loop/scripts/inbox.mjs'), '.blockout/steps'], { cwd: repo, env: { ...process.env, ...env } })
  let out = ''
  child.stdout.on('data', (chunk) => { out += chunk })
  return { child, out: () => out, exit: new Promise(done => child.on('exit', done)) }
}
const helper = inboxOf({ PRONTEND_AGENT: 'bot:Yvann' })
const live = await open('.blockout/steps/round-1.html', { live: true })
await live.waitForFunction(() => document.body.dataset.agent === 'waiting', null, { timeout: 8000 })
assert.equal(await live.locator('#send-button').getAttribute('title'), 'Sends to Yvann, who is waiting for notes.', 'Send names the agent')
assert.equal(await live.locator('#agent-text').textContent(), 'Yvann is waiting for notes.', 'and so does the status bar')
await live.click('#general-button')
await live.locator('#note-text').fill('Warmer light on the table.')
await live.keyboard.press('Enter')
assert.equal(await live.locator('#send-button .label').textContent(), 'Send 1 note · next round from A')
// One failed call to the helper is a blip: it still answers, so the notes go to it.
await live.route(/127\.0\.0\.1:\d+\/notes/, route => route.abort(), { times: 1 })
await live.keyboard.press('ControlOrMeta+Enter')
await toastSays(live, 'Sent 1 note and your pick of A Stack to Yvann.')
assert.equal(await helper.exit, 0)
assert.ok(helper.out().includes('Pick: A Stack') && helper.out().includes('Warmer light on the table.'), helper.out())
await live.waitForFunction(() => document.getElementById('agent-bar').dataset.state === 'has', null, { timeout: 8000 })
assert.match(await live.locator('#agent-text').textContent(), /^Yvann has your notes · \d+ min$/, 'the helper took the notes: the status bar says Yvann has them')
assert.equal(await live.locator('#agent-bar').getAttribute('data-moving'), 'true', 'with its mark moving')
await shot(live, 'steps-sent-building.png')
cpSync(join(stepsDir, 'round-1'), join(stepsDir, 'round-2'), { recursive: true, filter: source => !source.includes('B-split') })
assert.equal(run('round.mjs', '.blockout/steps/round-2').code, 0)
await live.waitForURL(/round-2\.html/, { timeout: 8000 })
await live.waitForSelector('body[data-ready="true"]')
await toastSays(live, 'Round 2 is ready.')
assert.equal(await live.locator('#agent-bar').getAttribute('data-moving'), 'false', 'the mark stops once the round is in')
ok('a send to a waiting agent, after one failed call: the toast names Yvann, and the status bar says Yvann has the notes, with a moving mark; the tab moves when round 2 lands, and says Round 2 is ready')

// A note open holds the tab: the toast offers Open round 3, and the tab stays until then.
await live.click('#general-button')
await live.locator('#note-text').fill('Draft while round 3 builds')
cpSync(join(stepsDir, 'round-2'), join(stepsDir, 'round-3'), { recursive: true })
assert.equal(run('round.mjs', '.blockout/steps/round-3').code, 0)
await toastSays(live, 'Round 3 is ready.')
assert.equal(await live.locator('#toast .toast-action').textContent(), 'Open round 3')
assert.match(live.url(), /round-2\.html/, 'a note holds the tab')
await shot(live, 'steps-held-toast.png')
await live.click('#toast .toast-action')
await live.waitForURL(/round-3\.html/, { timeout: 8000 })
await live.waitForSelector('body[data-ready="true"]')
ok('while a note holds the tab, the toast says Round 3 is ready with Open round 3, which opens it')

// A send this tab made, that no record holds, with no word for over 15 minutes: the status bar says so.
await live.evaluate(() => {
  const key = Object.keys(sessionStorage).find(name => name.startsWith('prontend-studio:outbox:'))
  sessionStorage.setItem(key ?? 'prontend-studio:outbox:.blockout/steps', JSON.stringify({ doing: 'building round 4', next: 'round-4.html', from: 'round-3.html', via: 'agent', to: 'Yvann', at: Date.now() - 16 * 60 * 1000 }))
})
await live.reload()
await live.waitForSelector('body[data-ready="true"]')
assert.deepEqual([await live.locator('#agent-bar').getAttribute('data-state'), await live.locator('#agent-text').textContent()], ['quiet', 'No word from Yvann for 16 min'])
ok('after 15 minutes with no word the status bar says so')

// Round 2 built again while round 3 is open: the tab stays on round 3, with no toast.
assert.equal(run('round.mjs', '.blockout/steps/round-2').code, 0)
await live.waitForTimeout(3500)
assert.match(live.url(), /round-3\.html/, 'a rebuilt older round never pulls a newer tab back')
assert.equal(await live.locator('#toast').isVisible(), false, 'and says nothing')
assert.equal(await live.locator('#older-strip').isVisible(), false, 'round 3 is still the newest')
await live.context().close()
ok('round 2 built again while round 3 is open leaves the tab on round 3, with no toast')

// ---- An older round: Go to round 3, the step's own action outlined beside it, and a confirm that warns.
for (const [device, size] of [['desktop', DESKTOP], ['phone', PHONE]]) {
  for (const theme of ['light', 'dark']) {
    const where = `${device} ${theme}`
    const older = await open('.blockout/steps/round-1.html', { device: size, theme, live: true, hash: '#v=2' })
    await older.locator('#older-strip').waitFor()
    assert.equal(await primary(older), device === 'phone' ? 'Go to round 3' : 'Go to round 3', `${where}: the primary goes to the newest`)
    assert.equal(await older.locator('#older-text').textContent(), 'This is round 1, an older round. Round 3 is the newest. What you send from here starts the next round from round 1.')
    await older.keyboard.press('f')
    assert.equal(await older.locator('#final-dialog').isVisible(), false, `${where}: F does nothing`)
    await onePrimary(older)
    if (device === 'phone') {
      await phoneFits(older, `${where}, older round`)
      await older.locator('#step-toggle').tap()
    }
    assert.equal(await older.locator('#step-own .label').textContent(), 'Use this picture', `${where}: the step's own action stays`)
    assert.notEqual(await older.locator('#step-own').evaluate(button => getComputedStyle(button).backgroundColor), await older.locator(isPhone(older) ? '#bar-action' : '#step-primary').evaluate(button => getComputedStyle(button).backgroundColor), `${where}: it is outlined`)
    await shot(older, `steps-older-${device}-${theme}.png`)
    await (isPhone(older) ? older.locator('#step-own').tap() : older.click('#step-own'))
    await older.locator('#final-dialog').waitFor()
    assert.deepEqual([await older.locator('#final-older').textContent(), await older.locator('#final-confirm').textContent()], ['You\'re on round 1. Round 3 is newer. Send from round 1 anyway?', 'Use anyway'], `${where}: the confirm warns`)
    if (device === 'phone') {
      const covered = await older.evaluate(() => {
        const button = document.getElementById('final-confirm').getBoundingClientRect()
        return document.elementFromPoint(button.left + button.width / 2, button.top + button.height / 2)?.id
      })
      assert.equal(covered, 'final-confirm', `${where}: the confirm shows over the bar`)
    }
    await shot(older, `steps-older-confirm-${device}-${theme}.png`)
    await older.keyboard.press('Escape')
    if (device === 'desktop' && theme === 'light') {
      // Send notes from here asks too.
      await older.click('#general-button')
      await older.locator('#note-text').fill('Go back to this one.')
      await older.keyboard.press('Enter')
      await older.keyboard.press('ControlOrMeta+Enter')
      await older.locator('#final-dialog').waitFor()
      assert.deepEqual([await older.locator('#final-title').textContent(), await older.locator('#final-older').textContent(), await older.locator('#final-confirm').textContent()], ['Send 1 note · next round from B?', 'You\'re on round 1. Round 3 is newer. Send from round 1 anyway?', 'Send anyway'])
      await older.keyboard.press('Escape')
      await older.click('#step-primary')
      await older.waitForURL(/round-3\.html/, { timeout: 8000 })
    }
    await older.context().close()
  }
}
ok('an older round: Go to round 3 is the primary, F does nothing, the step\'s own action stays outlined, and its confirm and Send\'s warn that a newer round exists; desktop and phone, light and dark')

// ---- A helper that stops answering is let go after about 10 s, and taken back once it answers again.
const second = inboxOf()
const watch = await open('.blockout/steps/round-3.html', { live: true })
await watch.waitForFunction(() => document.body.dataset.agent === 'waiting', null, { timeout: 8000 })
const port = JSON.parse(/designLabInbox\((.*)\)/.exec(readFileSync(join(stepsDir, 'inbox.js'), 'utf8'))[1]).port
const cut = new RegExp(`127\\.0\\.0\\.1:${port}/`)
await watch.route(cut, route => route.abort())
await watch.click('#general-button')
await watch.locator('#note-text').fill('Lower the camera.')
await watch.keyboard.press('Enter')
await watch.keyboard.press('ControlOrMeta+Enter')
await toastSays(watch, 'Couldn\'t reach your agent. The message is copied: paste it in its chat.')
assert.equal(await watch.locator('#send-button').getAttribute('title'), 'Checking that your agent still waits…')
await watch.waitForFunction(() => document.body.dataset.agent === 'away', null, { timeout: 15000 })
assert.match(await watch.locator('#send-button').getAttribute('title'), /^Couldn't reach anyone/)
await watch.unroute(cut)
await watch.waitForFunction(() => document.body.dataset.agent === 'waiting', null, { timeout: 15000 })
assert.equal(await watch.locator('#send-button').getAttribute('title'), 'Sends to Yvann, who is waiting for notes.', 'the lab still knows its agent by name')
second.child.kill('SIGTERM')
await second.exit
await watch.context().close()
ok('a helper that stops answering: Send copies at once, the line says it checks, the helper goes after about 10 s, and comes back once it answers')

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('steps checks passed')
