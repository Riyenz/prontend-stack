// Each step opens on its own look. In a round of two variants with a picture made for B: Rounds opens on
// the blockout for A, which has no picture, and on Result for B; a press of B sticks across variants,
// sizes and a reload until the step changes. Use this picture, then the round built again with a text
// layer, opens on With text by itself, with the Image panel leading with the text layer: each layer's
// words with a Note, its font, colour and logo, and the check in plain words, and the picture's prompt,
// Generate and Results folded under The picture. T and B stick within Text and logo; Export moves to
// Final, on With text. A note on a layer's words is on the text layer, and the hint under Annotate says
// so. After a send to Scout, a new round that lands at Text and logo opens on With text, and one that
// lands at Rounds on the blockout, whatever the last round showed. The phone: the same views, the text
// layer first in the Image sheet, 44 px targets, light and dark. blockout.test.mjs runs it; it also runs
// on its own. Run: node test/blockout/views.test.mjs [folder for screenshots]
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { here, repo, run, shotsDir } from './helpers.mjs'

const ok = text => console.log(`ok  ${text}`)
const B = 'B-split--1080x1350'
const BRIEF = '# New Year post\n\nOutput: 1080x1350, 1080x1920\nMedium: SVG\n\nText: headline "Bawas oras sa DTR", set later.\nLogo: the dark lockup, placed later.\n\nStyle: A flat vector illustration of a cafe table in the morning.\n'
const dir = join(repo, '.blockout', 'views')
const folder = '.blockout/views'

const browser = await launchChromium()
const errors = []

// A flat PNG at the image's size: a picture as Generate keeps it, or the picture with its words.
async function paint(color, words = '') {
  const painter = await browser.newPage({ viewport: { width: 432, height: 540 } })
  await painter.setContent(`<body style="margin:0;background:${color};font:700 40px sans-serif;color:white;padding:40px">${words}</body>`)
  const png = await painter.screenshot({ type: 'png' })
  await painter.close()
  return png
}
const picture = await paint('#6d8a74')
const composed = await paint('#6d8a74', 'Bawas oras sa DTR')

// A picture made for B in a round, with its record.
function addPicture(round) {
  const file = `${round}-${B}-1.png`
  mkdirSync(join(dir, 'generated'), { recursive: true })
  writeFileSync(join(dir, 'generated', file), picture)
  writeFileSync(join(dir, 'generated', file.replace('.png', '.json')), JSON.stringify({ file, round, label: B, model: 'google/nano-banana-2.1/edit', name: 'Nano Banana 2.1', prompt: 'A bright photo of a cafe table.', size: [1080, 1350], parameters: { aspect_ratio: '4:5', resolution: '1k' }, pixels: [432, 540], prediction: 'prediction-1', created: '2026-12-07T08:10:00.000Z', seconds: 4 }))
  return file
}

// B's text layer over that picture, as compose.mjs leaves it: the text file, the composed PNG and what
// the check found.
function addText(round, result) {
  writeFileSync(join(dir, round, `${B}.text.json`), JSON.stringify({ result, layers: [
    { id: 'headline', region: '#headline', text: 'Bawas oras sa DTR,\ndagdag oras sa negosyo.', font: 'Sora', weight: 700, size: 66, color: '#FFFFFF', lines: 2 },
    { id: 'logo', region: '#headline', logo: 'brand/mark-dark.svg', height: 56 },
  ] }, null, 2))
  mkdirSync(join(dir, `${round}-shots`), { recursive: true })
  writeFileSync(join(dir, `${round}-shots`, `${B}.text.png`), composed)
  writeFileSync(join(dir, `${round}-shots`, `${B}.text.check.json`), JSON.stringify({ result, checks: [
    { id: 'headline', fits: true, lines: 2, takes: 2, contrast: 7.2, needs: 3, calm: true, logo: null },
    { id: 'logo', fits: true, lines: null, takes: null, contrast: null, needs: 4.5, calm: true, logo: 'kept' },
  ], problems: [], warnings: [] }))
}
const build = (round) => {
  const built = run('round.mjs', `${folder}/${round}`)
  assert.equal(built.code, 0, built.out)
}

cpSync(join(here, 'round-1'), join(dir, 'round-1'), { recursive: true })
writeFileSync(join(dir, 'brief.md'), BRIEF)
addPicture('round-1')
build('round-1')

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESKTOP = { viewport: { width: 1440, height: 900 } }
// live: the page reads rounds.js and inbox.js, as a real tab does; Playwright's webdriver flag stops it.
async function open(path, { device = DESKTOP, theme = 'light', live = false, hash = '' } = {}) {
  const context = await browser.newContext({ ...device, colorScheme: theme, permissions: ['clipboard-read', 'clipboard-write'] })
  if (live) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/ERR_CONNECTION_REFUSED|ERR_FAILED|ERR_EMPTY_RESPONSE/.test(message.text()) && errors.push(message.text()))
  await page.goto(pathToFileURL(join(repo, folder, path)).href + hash)
  await page.waitForSelector('body[data-ready="true"]')
  return page
}
const shot = async (page, name) => shotsDir && page.screenshot({ path: join(shotsDir, name) })

// What the canvas shows, as the switch and the canvas say it: 'blockout', 'result' or 'text'. The switch
// and the canvas must agree.
async function view(page) {
  const seen = await page.evaluate(() => ({
    result: document.body.dataset.result,
    text: document.body.dataset.text,
    pressed: ['show-blockout', 'show-result', 'show-text'].filter(id => document.getElementById(id).getAttribute('aria-pressed') === 'true'),
    image: document.getElementById('result-image').hidden ? null : document.getElementById('result-image').dataset.file,
  }))
  const shown = seen.text === 'shown' ? 'text' : seen.result === 'shown' ? 'result' : 'blockout'
  assert.deepEqual(seen.pressed, [`show-${shown}`], `the switch says what the canvas shows: ${JSON.stringify(seen)}`)
  if (shown === 'text') assert.ok(seen.image.endsWith(`-shots/${B}.text.png`), `With text is the composed image: ${seen.image}`)
  return shown
}
const press = async (page, key) => {
  await page.keyboard.press(key)
  await page.waitForTimeout(50)
}
const step = page => page.locator('#stepper li[aria-current] .label').textContent()

// ---- Rounds: Blockout until the variant has a picture, then Result. A press of B sticks in the step.
{
  const page = await open('round-1.html')
  assert.equal(await step(page), 'Rounds')
  assert.equal(await view(page), 'blockout', 'A has no picture: Rounds opens on the blockout')
  await press(page, '2')
  assert.equal(await view(page), 'result', 'B has a picture: Rounds shows it')
  await shot(page, 'views-rounds-result.png')
  const fresh = await open('round-1.html', { hash: '#v=2' })
  assert.equal(await view(fresh), 'result', 'a page opened on B opens on its picture')
  await fresh.context().close()
  await press(page, 'b')
  assert.equal(await view(page), 'blockout')
  for (const [key, where] of [['1', 'A'], ['2', 'B again'], ['ArrowDown', 'B at 1080 x 1920'], ['ArrowUp', 'B at 1080 x 1350']]) {
    await press(page, key)
    assert.equal(await view(page), 'blockout', `B sticks on ${where}`)
  }
  assert.match(page.url(), /&k=picture&w=blockout(?:&|$)/, 'the address keeps the user\'s view and the step it was chosen in')
  await page.reload()
  await page.waitForSelector('body[data-ready="true"]')
  assert.equal(await view(page), 'blockout', 'B sticks through a reload')
  await press(page, 'b')
  assert.equal(await view(page), 'result')
  await press(page, '1')
  assert.equal(await view(page), 'blockout', 'A has no picture to show')
  await press(page, '2')
  assert.equal(await view(page), 'result', 'Result sticks on B')
  await page.context().close()
  ok('Rounds opens on the blockout for a variant with no picture and on Result for one with a picture; B sticks across variants, sizes and a reload')
}

// ---- Use this picture, then the round built again with its text layer: Text and logo on With text.
const TEXT_HINT = 'Press C, then click the words or the logo. Notes on With text are about the text layer, not the picture.'
{
  const page = await open('round-1.html', { live: true, hash: '#v=2' })
  await press(page, 'b')
  assert.equal(await view(page), 'blockout')
  await page.click('#step-primary')
  await page.locator('#final-dialog').waitFor()
  assert.equal(await view(page), 'result', 'the confirm shows the picture it uses')
  await page.click('#final-confirm')
  await page.waitForFunction(() => /round 1 is built again/.test(document.getElementById('agent-text').textContent))
  addText('round-1', `round-1-${B}-1.png`)
  build('round-1')
  await page.waitForFunction(() => document.body.dataset.ready === 'true' && document.body.dataset.step === 'text', null, { timeout: 8000 })
  assert.equal(await step(page), 'Text and logo')
  assert.equal(await view(page), 'text', 'built again at Text and logo, the round opens on With text by itself')
  await page.context().close()
  ok('Use this picture, then the round built again with its text layer: the tab opens on With text by itself')
}

// The Image panel leads with the text layer; the picture folds under it.
async function checkTextPanel(page) {
  const order = await page.evaluate(() => [...document.getElementById('image-scroll').children].filter(child => child.checkVisibility()).map(child => child.id))
  assert.deepEqual(order.slice(0, 2), ['text-layer', 'picture-fold'], 'the text layer comes first, then the picture\'s fold')
  assert.equal(await page.locator('#text-layer-title').textContent(), 'Text and logo')
  assert.equal(await page.locator('#text-layer-over').textContent(), 'Over result 1')
  const layers = await page.locator('.text-layer-item').evaluateAll(items => items.map(item => ({
    name: item.querySelector('.prompt-title').textContent,
    note: item.querySelector('.prompt-note-button')?.textContent ?? null,
    words: item.querySelector('.prompt-text')?.textContent ?? null,
    facts: [...item.querySelectorAll('.text-layer-fact')].map(fact => fact.textContent),
    check: item.querySelector('.text-layer-check')?.textContent ?? null,
    ok: item.querySelector('.text-layer-check')?.dataset.ok,
  })))
  assert.deepEqual(layers, [
    { name: 'Headline', note: 'Note', words: 'Bawas oras sa DTR,\ndagdag oras sa negosyo.', facts: ['Sora Bold · 66 px · #FFFFFF'], check: 'Fits on 2 lines · contrast 7.2:1', ok: 'true' },
    { name: 'Logo', note: 'Note', words: null, facts: ['Logo mark-dark.svg · 56 px high'], check: 'Logo keeps its shape', ok: 'true' },
  ])
  assert.equal(await page.locator('#picture-fold').getAttribute('aria-expanded'), 'false')
  for (const part of ['#prompt-panel', '#generate', '#results-panel']) assert.equal(await page.locator(part).isVisible(), false, `${part} folds under The picture`)
}

// ---- Text and logo: With text, the text layer first, T and B stick in the step, Export moves to Final.
{
  const page = await open('round-1.html', { hash: '#v=2' })
  assert.equal(await view(page), 'text')
  await checkTextPanel(page)
  assert.equal(await page.locator('#notes-hint').textContent(), TEXT_HINT, 'the hint under Annotate says notes here are on the text layer')
  await shot(page, 'views-text-desktop-light.png')
  await page.click('#picture-fold')
  for (const part of ['#prompt-panel', '#generate', '#results-panel']) assert.equal(await page.locator(part).isVisible(), true, `The picture opens on ${part}`)
  await page.click('#picture-fold')
  // A note on the headline's words, quoting some of them.
  await page.locator('.text-layer-item').first().locator('.prompt-text').evaluate((box) => {
    const range = document.createRange()
    range.setStart(box.firstChild, 0)
    range.setEnd(box.firstChild, 'Bawas oras'.length)
    getSelection().removeAllRanges()
    getSelection().addRange(range)
  })
  await page.locator('.text-layer-item').first().locator('.prompt-note-button').click()
  assert.equal(await page.locator('.prompt-note textarea').getAttribute('placeholder'), 'What should change in these words?')
  await page.locator('.prompt-note textarea').fill('Say oras once.')
  await page.keyboard.press('Enter')
  assert.equal(await page.locator('#notes-list .note-place').first().textContent(), 'B Split · 1080x1350 · Text layer · Headline')
  assert.equal(await page.locator('.text-layer-item .prompt-text mark').textContent(), 'Bawas oras', 'the quote is marked in the words')
  // B, then another size and back, and a reload: still the blockout. T brings the words back, and sticks.
  await press(page, 'b')
  for (const key of ['ArrowDown', 'ArrowUp']) {
    await press(page, key)
    assert.equal(await view(page), 'blockout', `B sticks at Text and logo after ${key}`)
  }
  await page.reload()
  await page.waitForSelector('body[data-ready="true"]')
  assert.equal(await view(page), 'blockout', 'B sticks through a reload')
  assert.notEqual(await page.locator('#notes-hint').textContent(), TEXT_HINT, 'off With text the hint is the usual one')
  await press(page, 't')
  assert.equal(await view(page), 'text')
  await press(page, 'ArrowDown')
  assert.equal(await view(page), 'blockout', 'the size with no text layer or picture shows its blockout')
  await press(page, 'ArrowUp')
  assert.equal(await view(page), 'text', 'T sticks at Text and logo')
  // The message names the layer, the quote and the text file.
  await page.keyboard.press('ControlOrMeta+Enter')
  await page.waitForFunction(() => /copied/i.test(document.getElementById('toast').textContent))
  const message = await page.evaluate(() => navigator.clipboard.readText())
  assert.ok(message.includes(`## Notes on the words\n\n- Pin 1, B Split, 1080x1350 · headline, on “Bawas oras”: Say oras once.\n  Text layer: ${folder}/round-1/${B}.text.json, layer headline.\n`), message)
  assert.ok(!message.includes('## Prompt notes'), 'a note on the words is not a prompt note')
  assert.ok(message.includes('Pins on the text layer are about the headline, captions and logo set over the generated image.'), message)
  // Export moves to Final, on With text, whatever the canvas showed.
  await press(page, 'b')
  await page.keyboard.press('f')
  await page.locator('#final-dialog').waitFor()
  await page.click('#final-confirm')
  await page.waitForFunction(() => document.body.dataset.step === 'sent')
  assert.equal(await view(page), 'text', 'Final shows the picture with its words')
  await page.context().close()
  ok(`Text and logo opens on With text, with the text layer first in the Image panel and the picture folded; T and B stick in the step; Export moves to Final on With text; a note on the words names the layer\n\n----- message -----\n${message}----- end -----\n`)
}

// ---- After a send to Scout, a new round lands: at Text and logo on With text, at Rounds on the blockout.
const inboxOf = (env = {}) => {
  const child = spawn(process.execPath, [join(here, '../../skills/design-loop/scripts/inbox.mjs'), folder], { cwd: repo, env: { ...process.env, ...env } })
  return { child, exit: new Promise(done => child.on('exit', done)) }
}
{
  const helper = inboxOf({ PRONTEND_AGENT: 'bot:Scout' })
  const page = await open('round-1.html', { live: true, hash: '#v=2' })
  await page.waitForFunction(() => document.body.dataset.agent === 'listening', null, { timeout: 8000 })
  await press(page, 'b')
  assert.equal(await view(page), 'blockout')
  await page.click('#general-button')
  await page.locator('#note-text').fill('Be more creative with the words.')
  await page.keyboard.press('Enter')
  await page.keyboard.press('ControlOrMeta+Enter')
  await helper.exit
  await page.waitForFunction(() => document.getElementById('agent-bar').dataset.state === 'has' && /^Scout has your notes · \d+ min$/.test(document.getElementById('agent-text').textContent))
  await shot(page, 'views-sent-building.png')
  cpSync(join(dir, 'round-1'), join(dir, 'round-2'), { recursive: true, filter: source => !source.includes('A-stack') })
  rmSync(join(dir, 'round-2', `${B}.text.json`))
  addPicture('round-2')
  addText('round-2', `round-2-${B}-1.png`)
  build('round-2')
  await page.waitForURL(/round-2\.html/, { timeout: 8000 })
  await page.waitForSelector('body[data-ready="true"]')
  assert.equal(await step(page), 'Text and logo')
  assert.equal(await view(page), 'text', 'round 2 lands at Text and logo on With text, though round 1 showed the blockout')
  assert.doesNotMatch(page.url(), /[#&](?:k|w|r)=/, 'the last round\'s view stays behind')
  // Round 3 lands at Rounds: the blockout, though round 2 showed the words.
  cpSync(join(here, 'round-1'), join(dir, 'round-3'), { recursive: true, filter: source => !source.includes('A-stack') })
  build('round-3')
  await page.waitForURL(/round-3\.html/, { timeout: 8000 })
  await page.waitForSelector('body[data-ready="true"]')
  assert.equal(await step(page), 'Rounds')
  assert.equal(await view(page), 'blockout', 'round 3 lands at Rounds with no picture, on the blockout')
  await page.context().close()
  ok('after a send to Scout, round 2 lands at Text and logo on With text and round 3 at Rounds on the blockout, whatever the round before showed')
}

// ---- The phone: the same views, the text layer first in the Image sheet, 44 px targets, light and dark.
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
for (const theme of ['light', 'dark']) {
  const page = await open('round-2.html', { device: PHONE, theme })
  assert.equal(await view(page), 'text', 'the phone opens Text and logo on With text')
  await shot(page, `views-text-phone-${theme}.png`)
  await page.tap('#bar-image')
  await page.waitForFunction(() => document.body.dataset.sheet === 'image')
  await page.waitForTimeout(300)
  await checkTextPanel(page)
  await phoneFits(page, `the Image sheet, ${theme}`)
  await shot(page, `views-text-phone-${theme}-sheet.png`)
  await page.tap('#picture-fold')
  assert.equal(await page.locator('#prompt-panel').isVisible(), true)
  await page.context().close()
  const rounds = await open('round-1.html', { device: PHONE, theme, hash: '#v=1' })
  assert.equal(await view(rounds), 'blockout', 'the phone opens Rounds on the blockout for A')
  await rounds.context().close()
}
ok('the phone: Text and logo opens on With text with the text layer first in the Image sheet, its targets 44 px, light and dark; Rounds on the blockout')

await browser.close()
assert.deepEqual(errors, [], 'no page errors')
console.log('views checks passed')
