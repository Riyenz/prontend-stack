// Improve mode: a design loop on a screen that exists, with `Mode: improve` in brief.md. Builds a
// made-up library app's Loans and Holds screens in a temp repo, then checks: a brief without the line
// runs the loop as before, with no Now and no Compare; Now is built and pictured once into now/render
// and stays frozen when its code changes, until --again; the Review page's steps read Review, Rounds,
// Final, its pins show and can be dropped, the user adds their own with annotate, Make variants sends
// the kept pins and Rethink it asks for concepts; a round has Now first, which can't be marked final,
// and each variant's « Fixes … » line; Compare with now (N) splits the variant against Now with a line
// that drags and the areas changed from Now outlined, and says a new screen has nothing to compare, its
// labels above the frame; on a phone a press and hold shows Now, with no sideways scroll; Final's
// hand-off lists each change from Now with the pin it fixes and a Now and final picture per screen; and
// a line put above a list is outlined, not the rows it pushed down. studio.test.mjs runs it.
// Run: node test/design-loop/improve.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/design-loop/scripts')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)

const repo = mkdtempSync(join(tmpdir(), 'studio-improve-test-'))
mkdirSync(join(repo, '.claude/skills/design-lab'), { recursive: true })
writeFileSync(join(repo, '.claude/skills/design-lab/lab.json'), JSON.stringify({ build: `node ${JSON.stringify(join(here, 'lab/build.mjs'))} {round} {dist}` }))
const run = (script, ...args) => execFileSync(process.execPath, [join(scripts, script), ...args], { cwd: repo, encoding: 'utf8' })
const fails = (script, ...args) => {
  try {
    run(script, ...args)
  }
  catch (error) {
    return `${error.stdout}${error.stderr}`
  }
  assert.fail(`${script} ${args.join(' ')} should fail`)
}
const fixture = join(here, 'improve')
const lab = join(repo, '.design-lab/loans')
mkdirSync(lab, { recursive: true })
writeFileSync(join(lab, 'brief.md'), '# Loans\n\nMode: improve\n')
cpSync(join(fixture, 'now'), join(lab, 'now'), { recursive: true })

const browser = await launchChromium()
const errors = []
async function open(file, { viewport = { width: 1600, height: 1000 }, folder = lab, studio = true } = {}) {
  const context = await browser.newContext({ viewport, permissions: ['clipboard-read', 'clipboard-write'] })
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(`${file}: ${error.message}`))
  page.on('console', message => message.type() === 'error' && !message.text().includes('ERR_CONNECTION_REFUSED') && errors.push(`${file}: ${message.text()}`))
  await page.goto(pathToFileURL(join(folder, file)).href)
  if (studio) await page.waitForSelector('body[data-ready="true"]')
  return page
}
const shot = async (page, name) => {
  if (shotsDir) await page.screenshot({ path: join(shotsDir, name) })
}
const clipboard = page => page.evaluate(() => navigator.clipboard.readText())
const toastSays = (page, text) => page.waitForFunction(expected => document.getElementById('toast').textContent.includes(expected), text, { timeout: 5000 })
const steps = page => page.locator('#stepper .label').allTextContents()
const body = (page, key) => page.evaluate(name => document.body.dataset[name], key)
// Whether a label sits wholly above the frame, past the phone's bezel, so it covers nothing on the screen.
const aboveFrame = async (page, selector, bezel = 0) => {
  const [label, frame] = await Promise.all([page.locator(selector).boundingBox(), page.locator('.device').boundingBox()])
  return label.y + label.height <= frame.y - bezel
}

// A brief without the line: round.mjs refuses now/, and a round has no Now, no Compare and no fixes line.
const plain = join(repo, '.design-lab/plain')
mkdirSync(plain, { recursive: true })
writeFileSync(join(plain, 'brief.md'), '# Plain\n')
cpSync(join(fixture, 'now'), join(plain, 'now'), { recursive: true })
cpSync(join(fixture, 'round-1'), join(plain, 'round-1'), { recursive: true })
assert.match(fails('round.mjs', '.design-lab/plain/now'), /Mode: improve/)
run('round.mjs', '.design-lab/plain/round-1')
const before = await open('round-1.html', { folder: plain })
assert.deepEqual(await steps(before), ['Concepts', 'Rounds', 'Final'])
assert.deepEqual([await before.locator('[data-now]').count(), await before.locator('#compare-button').isVisible(), await before.locator('#fixes-line').isVisible(), await body(before, 'improve')], [0, false, false, undefined])
await before.keyboard.press('n')
assert.equal(await body(before, 'compare'), undefined, 'N does nothing')
await before.context().close()
ok('a brief without "Mode: improve" runs the loop as before: round.mjs refuses now/, and a round has no Now, Compare or fixes line')

// Now: built and pictured once into now/render, then frozen while its code changes.
const nowBuilt = run('round.mjs', '.design-lab/loans/now')
const nowChecked = run('verify.mjs', '.design-lab/loans/now.html')
assert.match(nowChecked, /problems: 0/, nowChecked)
const render = join(lab, 'now/render')
const pictures = readdirSync(render).filter(file => file.endsWith('.png')).sort()
assert.deepEqual(pictures, ['desktop-Now--1-loans.png', 'desktop-Now--2-holds.png', 'phone-Now--1-loans.png', 'phone-Now--2-holds.png', 'tablet-Now--1-loans.png', 'tablet-Now--2-holds.png'])
const hashes = () => Object.fromEntries(['screen.html', ...pictures].map(file => [file, createHash('sha256').update(readFileSync(join(render, file))).digest('hex')]))
const first = hashes()
const loansFile = join(lab, 'now/Now--1-loans.html')
writeFileSync(loansFile, readFileSync(loansFile, 'utf8').replace('<h1>', '<p class="later">A later change</p><h1>'))
const rebuilt = run('round.mjs', '.design-lab/loans/now')
assert.match(rebuilt, /Now frozen since/, rebuilt)
assert.match(run('verify.mjs', '.design-lab/loans/now.html'), /problems: 0/)
assert.deepEqual(hashes(), first, 'the screen and its pictures stay as first made')
assert.ok(!readFileSync(join(lab, 'now.html'), 'utf8').includes('A later change'), 'the Review page shows Now as first built')
ok(`Now is built and pictured once into now/render, and a code change after that leaves it as it was\n    ${nowBuilt.trim().split('\n')[0]}\n    ${rebuilt.trim().split('\n').find(line => line.includes('frozen'))}`)

// The Review page: Review, Rounds, Final, the agent's pins on Now, Drop, the user's own pin, then Make
// variants with the kept pins, and Rethink it for concepts.
cpSync(join(fixture, 'review.json'), join(lab, 'review.json'))
run('round.mjs', '.design-lab/loans/now')
const review = await open('now.html')
assert.deepEqual(await steps(review), ['Review', 'Rounds', 'Final'])
assert.equal(await review.locator('#step-primary .label').textContent(), 'Make variants')
assert.ok(await review.locator('#step-rethink').isVisible(), 'Rethink it sits beside Make variants')
const rethinkLook = await review.locator('#step-rethink').evaluate(button => [button.classList.contains('primary'), getComputedStyle(button).backgroundColor])
const primaryFill = await review.locator('#step-primary').evaluate(button => getComputedStyle(button).backgroundColor)
assert.ok(!rethinkLook[0] && rethinkLook[1] !== primaryFill, `Rethink it is quiet, not red: ${rethinkLook}`)
assert.equal(await review.locator('#review-list .review-row').count(), 5)
assert.equal(await review.locator('#review-count').textContent(), '5 of 5 kept')
const badges = () => review.locator('#review-pins .review-pin').allTextContents()
assert.deepEqual((await badges()).sort(), ['2', '3', '4', '5'], 'the pins of Loans at desktop are on the screen')
await review.keyboard.press('p')
assert.deepEqual((await badges()).sort(), ['1', '5'], 'and those at phone on the phone')
await review.keyboard.press('d')
await review.locator('#review-list .review-row[data-pin="4"] .review-drop').click()
await toastSays(review, 'Dropped pin 4.')
assert.deepEqual([await review.locator('.review-row[data-pin="4"]').getAttribute('data-dropped'), await review.locator('#review-count').textContent()], ['true', '4 of 5 kept'])
assert.deepEqual((await badges()).sort(), ['2', '3', '5'], 'a dropped pin leaves the screen')
// The user's own pin, on the Holds tab, numbered after the agent's.
await review.keyboard.press('c')
const holds = review.frameLocator('#screen').locator('.lib-tabs span').nth(1)
const tab = await holds.evaluate(element => element.getBoundingClientRect().toJSON())
const frameBox = await review.evaluate(() => {
  const frame = document.getElementById('screen')
  const rect = frame.getBoundingClientRect()
  return { x: rect.x, y: rect.y, scale: rect.width / frame.offsetWidth }
})
await review.mouse.click(frameBox.x + (tab.x + tab.width / 2) * frameBox.scale, frameBox.y + (tab.y + tab.height / 2) * frameBox.scale)
await review.locator('#note-text').fill('The Holds tab doesn\'t say a hold is ready to pick up.')
await review.keyboard.press('Enter')
await review.locator('#note-text').waitFor({ state: 'hidden' })
await review.keyboard.press('Escape')
assert.deepEqual(await review.locator('#pins .pin').allTextContents(), ['6'], 'the user\'s pin is numbered after the agent\'s')
await shot(review, 'improve-review.png')
await review.keyboard.press('f')
await review.locator('#final-dialog').waitFor()
assert.deepEqual([await review.locator('#final-title').textContent(), await review.locator('#final-list-title').textContent()], ['Make variants?', 'Pins to fix'])
assert.deepEqual((await review.locator('#final-screens li').allTextContents()).map(item => item.split(' · ')[0]), ['1', '2', '3', '5', '6'])
await review.click('#final-confirm')
await toastSays(review, 'copied')
const variantsMessage = await clipboard(review)
for (const part of [
  'Make variants: fix pins 1, 2, 3, 5 and 6',
  '## Review pins to fix',
  '- Pin 2, Loans · Desktop: Overdue loans are marked only by a small red dot',
  'Dropped by the user: pin 4 (Edit profile, Pay fines and Sign out look the same',
  'The Holds tab doesn\'t say a hold is ready to pick up.',
  'Next: build round-1 as 3 variants, A, B and C, that each fix pins 1, 2, 3, 5 and 6 in a different way.',
  'in review.json, mark pin 4 "dropped": true and add the user\'s pin 6 with "by": "you"',
  'write the pins each variant fixes in round-1/changes.json as "fixes"',
]) assert.ok(variantsMessage.includes(part), `Make variants' message lacks: ${part}\n${variantsMessage}`)
assert.ok(await review.locator('#step-rethink').isHidden(), 'once sent, Rethink it goes')
ok(`the Review page: Review, Rounds, Final; the pins on Now at each device; Drop; the user's own pin 6; Make variants (F) sends the kept pins\n\n----- Make variants -----\n${variantsMessage}----- end -----\n`)

const rethinkPage = await open('now.html')
await rethinkPage.click('#step-rethink')
await rethinkPage.locator('#final-dialog').waitFor()
assert.deepEqual([await rethinkPage.locator('#final-title').textContent(), await rethinkPage.locator('#final-list-title').textContent()], ['Rethink it?', 'Pins the concepts fix'])
await rethinkPage.click('#final-confirm')
await toastSays(rethinkPage, 'copied')
const rethinkMessage = await clipboard(rethinkPage)
for (const part of ['Rethink: make 3 concepts, each fixing pins 1, 2, 3, 4 and 5', 'Next: build the concepts: 3 concepts that differ in structure or flow']) assert.ok(rethinkMessage.includes(part), `Rethink it's message lacks: ${part}\n${rethinkMessage}`)
await rethinkPage.context().close()
ok('Rethink it, quiet beside Make variants, asks for 3 concepts that fix the kept pins')

// The agent records the user's choices and builds round 1 with the pins each variant fixes.
const pins = JSON.parse(readFileSync(join(fixture, 'review.json'), 'utf8')).pins
pins.find(pin => pin.pin === 4).dropped = true
pins.push({ pin: 6, screen: '1-loans', device: 'desktop', box: [18.3, 14.7, 14, 4.6], note: 'The Holds tab doesn\'t say a hold is ready to pick up.', by: 'you' })
writeFileSync(join(lab, 'review.json'), `${JSON.stringify({ pins }, null, 2)}\n`)
cpSync(join(fixture, 'round-1'), join(lab, 'round-1'), { recursive: true })
run('round.mjs', '.design-lab/loans/round-1')
const roundChecked = run('verify.mjs', '.design-lab/loans/round-1.html')
const fromNow = roundChecked.split('\n').find(line => line.startsWith('changes from now:')) ?? ''
assert.match(roundChecked, /problems: 0/, roundChecked)
assert.match(fromNow, /A-clear--1-loans \(desktop \d+/, roundChecked)
assert.match(fromNow, /B-summary--3-history \(new screen\)/, roundChecked)
await review.context().close()

// A round: Now first, which can't be marked final, and each variant's « Fixes … » line.
const round = await open('round-1.html')
assert.deepEqual(await steps(round), ['Review', 'Rounds', 'Final'])
const tabs = await round.locator('#variants button').evaluateAll(buttons => buttons.map(button => [button.dataset.now ?? '', button.textContent.trim()]))
assert.deepEqual(tabs[0], ['true', 'Now0'], `Now is the first tab, key 0: ${JSON.stringify(tabs)}`)
assert.equal(await round.locator('#fixes-line').textContent(), 'Fixes 1, 2, 3, 5, 6')
await round.keyboard.press('3')
assert.equal(await round.locator('#fixes-line').textContent(), 'Fixes 1, 2, 3, 6 · 5 not fixed')
assert.match(await round.locator('#fixes-line').getAttribute('title'), /Not fixed\n5: The fine owed is in small print/)
await shot(round, 'improve-round.png')
await round.keyboard.press('0')
assert.deepEqual([await body(round, 'now'), await body(round, 'variant'), await round.locator('#now-image').isVisible(), await round.locator('#fixes-line').isVisible()], ['shown', 'Now--1-loans', true, false])
assert.deepEqual([await round.locator('#step-primary .label').textContent(), await round.locator('#step-primary').getAttribute('aria-disabled')], ['Mark final', 'true'])
await round.keyboard.press('f')
await toastSays(round, 'can\'t be marked final')
assert.ok(await round.locator('#final-dialog').isHidden(), 'F on Now opens no confirm')
ok('a round: Now is the first tab (key 0) and can\'t be marked final; each variant says which pins it fixes, and which it does not')

// Compare with now: N splits the variant against Now, the line drags, the changes are outlined.
await round.keyboard.press('3')
await round.keyboard.press('n')
assert.deepEqual([await body(round, 'compare'), await round.locator('#compare-now').isVisible(), await round.locator('#compare-divider').isVisible(), await round.locator('#compare-left').textContent()], ['on', true, true, 'Now'])
assert.ok(await round.locator('#compare-boxes .compare-box').count() > 0, 'the areas changed from Now are outlined')
assert.ok(await aboveFrame(round, '#compare-left') && await aboveFrame(round, '#compare-right'), 'Now and the variant\'s name sit just above the frame, on nothing')
const line = await round.locator('#compare-divider').boundingBox()
const device = await round.locator('.device').boundingBox()
await round.mouse.move(line.x + line.width / 2, line.y + line.height / 2)
await round.mouse.down()
await round.mouse.move(device.x + device.width * 0.3, line.y + line.height / 2, { steps: 4 })
await round.mouse.up()
assert.equal(await round.locator('#compare-divider').getAttribute('aria-valuenow'), '30', 'the line follows the drag')
assert.match(await round.locator('#compare-now').evaluate(layer => layer.style.clipPath), /inset\(0(px)? 70%/)
await round.mouse.move(line.x + line.width / 2, line.y + line.height / 2)
await round.locator('#compare-divider').focus()
await round.keyboard.press('ArrowRight')
assert.equal(await round.locator('#compare-divider').getAttribute('aria-valuenow'), '35', 'and the arrow keys')
await round.keyboard.press('ArrowRight')
await round.keyboard.press('ArrowRight')
await round.keyboard.press('ArrowRight')
await shot(round, 'improve-compare.png')
await round.keyboard.press('2')
await round.keyboard.press('ArrowDown')
await round.keyboard.press('ArrowDown')
assert.deepEqual([await body(round, 'variant'), await round.locator('#compare-note').textContent(), await round.locator('#compare-note').isVisible(), await round.locator('#compare-now').isVisible()], ['B-summary--3-history', 'New screen, nothing to compare', true, false])
assert.ok(await aboveFrame(round, '#compare-note'), 'and so does the note')
await round.keyboard.press('n')
assert.deepEqual([await body(round, 'compare'), await round.locator('#compare-note').isVisible(), await round.locator('#compare-divider').isVisible()], ['off', false, false])
ok('Compare with now (N): Now on the left of a line that drags, the areas changed from Now outlined, and « New screen, nothing to compare » for a screen Now lacks')

// Final names the hand-off.
await round.keyboard.press('3')
await round.keyboard.press('f')
await round.locator('#final-dialog').waitFor()
await round.click('#final-confirm')
await toastSays(round, 'copied')
const finalMessage = await clipboard(round)
assert.ok(finalMessage.includes('run handoff.mjs on the final round and C-light'), finalMessage)
await round.context().close()

// On a phone: no line; a press and hold shows Now, and the page never scrolls sideways.
const phone = await open('round-1.html', { viewport: { width: 390, height: 844 } })
await phone.click('#compare-button')
assert.deepEqual([await body(phone, 'compare'), await phone.locator('#compare-divider').isVisible(), await phone.locator('#compare-now').isVisible(), await phone.locator('#compare-note').textContent()], ['on', false, false, 'Press and hold to see now'])
const hold = await phone.locator('#compare-hold').boundingBox()
await phone.mouse.move(hold.x + hold.width / 2, hold.y + hold.height / 2)
await phone.mouse.down()
await phone.locator('#compare-now').waitFor()
assert.ok(await aboveFrame(phone, '#compare-left', 10), 'held, Now\'s label sits above the phone, on nothing')
assert.equal(await phone.locator('#compare-boxes .compare-box').count(), 0, 'and the variant\'s outlines are not on Now')
await shot(phone, 'improve-phone-hold.png')
await phone.mouse.up()
await phone.locator('#compare-now').waitFor({ state: 'hidden' })
assert.ok(await aboveFrame(phone, '#compare-note', 10) && await phone.locator('#compare-boxes .compare-box').count() > 0, 'let go, the note is above the phone and the outlines are back')
await shot(phone, 'improve-phone-compare.png')
assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= 390 && document.body.scrollWidth <= 390), 'no sideways scroll at 390 px')
await phone.context().close()
ok('on a phone, Compare with now has no line: a press and hold shows Now and letting go shows the variant; its label and note sit above the phone; no sideways scroll at 390 px')

// The hand-off: each change from Now with the pin it fixes, and a Now and final picture per screen.
const handedOff = run('handoff.mjs', '.design-lab/loans/round-1', 'C-light')
const handoff = join(lab, 'handoff')
const md = readFileSync(join(handoff, 'handoff.md'), 'utf8')
for (const part of [
  '# Hand-off: loans, C-light in round-1',
  '- Pin 4, dropped: Edit profile',
  '- Pin 5, not fixed: The fine owed',
  '- Pin 6, fixed, the user\'s: The Holds tab',
  '## Loans',
  'Not fixed on this screen: pin 5',
  '| ![Now, desktop](1-loans-desktop-now.png) | ![Final, desktop](1-loans-desktop-final.png) |',
  '1. Fixes pin 2: Overdue loans are marked only by a small red dot',
  'Fixes pin 6: The Holds tab doesn\'t say a hold is ready to pick up. Changed: ',
  '## Holds',
]) assert.ok(md.includes(part), `handoff.md lacks: ${part}\n${md}`)
for (const screen of ['1-loans', '2-holds']) {
  for (const deviceName of ['desktop', 'phone']) for (const side of ['now', 'final']) assert.ok(existsSync(join(handoff, `${screen}-${deviceName}-${side}.png`)), `${screen} ${deviceName} ${side}`)
}
run('handoff.mjs', '.design-lab/loans/round-1', 'B-summary')
const withNew = readFileSync(join(handoff, 'handoff.md'), 'utf8')
assert.ok(withNew.includes('## History\n\nA new screen: Now has none like it, so there is nothing to compare.'), withNew)
assert.ok(existsSync(join(handoff, '3-history-desktop-final.png')) && !existsSync(join(handoff, '3-history-desktop-now.png')), 'a new screen has a final picture and no Now')
run('handoff.mjs', '.design-lab/loans/round-1', 'C-light')
const page = await open('handoff/handoff.html', { viewport: { width: 1440, height: 1000 }, studio: false })
const loaded = await page.evaluate(() => [...document.images].map(image => image.complete && image.naturalWidth > 0))
assert.ok(loaded.length === 12 && loaded.every(Boolean), `every picture is in the page itself: ${loaded}`)
assert.ok(!readFileSync(join(handoff, 'handoff.html'), 'utf8').match(/src="(?!data:)/), 'no picture from outside the page')
assert.ok(await page.locator('.area[data-kind="change"]').count() >= 3, 'the changes are outlined on the final')
await shot(page, 'improve-handoff.png')
await page.context().close()
ok(`Final's hand-off lists each change from Now with the pin it fixes, and a Now and final picture per screen and device\n    ${handedOff.trim().split('\n').join('\n    ')}`)

// A variant that only puts a line above the list: the line is outlined, and the rows it pushed down,
// the same as before, are not.
mkdirSync(join(lab, 'round-2'), { recursive: true })
writeFileSync(join(lab, 'round-2/D-line--1-loans.html'), readFileSync(join(fixture, 'now/Now--1-loans.html'), 'utf8').replace('</nav>', '</nav><p class="lib-line">2 overdue, 8 due soon</p>'))
run('round.mjs', '.design-lab/loans/round-2')
const lineChecked = run('verify.mjs', '.design-lab/loans/round-2.html')
const lineAreas = JSON.parse(readFileSync(join(lab, 'round-2/changes.json'), 'utf8')).nowAreas['D-line--1-loans']
const lined = await open('round-2.html')
for (const deviceName of ['desktop', 'phone']) {
  await lined.keyboard.press(deviceName[0])
  const box = await lined.frameLocator('#screen').locator('.lib-line').evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return { top: rect.top / innerHeight * 100, bottom: rect.bottom / innerHeight * 100 }
  })
  const areas = lineAreas[deviceName]
  assert.ok(areas.length >= 1, `${deviceName}: the new line is outlined\n${lineChecked}`)
  assert.ok(areas.every(area => area.y <= box.bottom + 1.5 && area.y + area.h >= box.top - 1.5 && area.y + area.h <= box.bottom + 1.5), `${deviceName}: only the new line, ${box.top.toFixed(1)}% to ${box.bottom.toFixed(1)}% down, is outlined, not the rows under it: ${JSON.stringify(areas)}`)
}
await lined.context().close()
ok(`a variant that only puts a line above the list outlines the line, not the rows it pushed down: ${lineChecked.split('\n').find(line => line.startsWith('changes from now'))}`)

// --again builds Now from the code as it is.
const again = run('round.mjs', '.design-lab/loans/now', '--again')
assert.ok(!again.includes('frozen'), again)
assert.ok(readFileSync(join(render, 'screen.html'), 'utf8').includes('A later change'), '--again takes the code as it is')
run('verify.mjs', '.design-lab/loans/now.html')
assert.notEqual(hashes()['desktop-Now--1-loans.png'], first['desktop-Now--1-loans.png'], 'and pictures it again')
ok('round.mjs now --again builds and pictures Now again from the code as it is')

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
