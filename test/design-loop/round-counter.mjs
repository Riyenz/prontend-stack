// The round switcher, the same in design-loop and blockout rounds. Rounds keep their folder names,
// and the count is of numbered rounds only: the latest of concepts and three rounds reads "Round 3 of
// 3", and the concepts page reads "Concepts" with no count. ← → step through every page, concepts
// included, and stop at both ends. The older-round strip, the round list and the message to the agent
// agree with the switcher.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// withConcepts holds concepts.html and round-1.html to round-3.html, built in that order; noConcepts
// holds round-1.html and round-2.html. folder is how messages name withConcepts.
export async function checkRoundCounter(browser, { withConcepts, noConcepts, folder }) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] })
  // Playwright sets navigator.webdriver, which stops the studio from reading rounds.js. Hide it.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const loaded = () => page.waitForSelector('body[data-live="true"]')
  const open = async (dir, file) => {
    await page.goto(pathToFileURL(join(dir, file)).href)
    await loaded()
  }
  const here = () => decodeURIComponent(page.url().split('/').pop().split('#')[0])
  // The switcher as it reads: ‹ and › for arrows you can press, · for a disabled one.
  const switcher = () => page.evaluate(() => {
    const count = document.getElementById('round-count')
    const arrow = (id, sign) => document.getElementById(id).disabled ? '·' : sign
    return [arrow('round-prev', '‹'), document.getElementById('round-current').textContent + (count.checkVisibility() ? ` ${count.textContent}` : ''), arrow('round-next', '›')].join(' ')
  })
  const read = async (dir, files) => {
    const seen = []
    for (const file of files) {
      await open(dir, file)
      seen.push(await switcher())
    }
    return seen
  }

  assert.deepEqual(await read(withConcepts, ['concepts.html', 'round-1.html', 'round-2.html', 'round-3.html']), ['· Concepts ›', '‹ Round 1 of 3 ›', '‹ Round 2 of 3 ›', '‹ Round 3 of 3 ·'], 'concepts reads Concepts; the latest reads Round 3 of 3')
  assert.deepEqual(await read(noConcepts, ['round-1.html', 'round-2.html']), ['· Round 1 of 2 ›', '‹ Round 2 of 2 ·'], 'with no concepts, the latest reads Round 2 of 2')

  // ← → walk every page, concepts included, and stop at both ends.
  await open(withConcepts, 'round-3.html')
  const visited = [here()]
  const press = async (key) => {
    const before = page.url()
    await page.keyboard.press(key)
    await page.waitForURL(url => url.href !== before, { timeout: 1500 }).catch(() => {})
    await loaded()
    visited.push(here())
  }
  await press('ArrowRight')
  for (let step = 0; step < 4; step++) await press('ArrowLeft')
  assert.deepEqual(visited, ['round-3.html', 'round-3.html', 'round-2.html', 'round-1.html', 'concepts.html', 'concepts.html'], '→ stays on the latest round, ← walks back to Concepts and stays there')

  // The round list, the older-round strip, Go to round 3 and the message agree with the switcher.
  const strip = async () => await page.locator('#older-strip').isVisible() ? page.locator('#older-text').textContent() : null
  await page.keyboard.press('r')
  await page.locator('#round-menu').waitFor()
  const listed = await page.locator('#round-menu .round-row').evaluateAll(rows => rows.map(row => `${row.querySelector('.round-row-title').firstChild.textContent}${row.querySelector('.round-tag') ? ' (Latest)' : ''}${row.getAttribute('aria-pressed') === 'true' ? '*' : ''}`))
  assert.deepEqual(listed, ['Round 3 (Latest)', 'Round 2', 'Round 1', 'Concepts*'], 'the list names Concepts without a number and tags the latest round')
  await page.keyboard.press('Escape')
  assert.equal(await strip(), 'This is the concepts. Round 3 is the newest. What you send from here starts the next round from the concepts.')
  await page.click('#continue-here')
  await page.waitForFunction(() => document.getElementById('toast').textContent.startsWith('Couldn\'t reach your agent.'))
  const fromConcepts = await page.evaluate(() => navigator.clipboard.readText())
  for (const part of [`Round: concepts (${folder}/concepts.html)`, 'not from round-3, the latest.', 'build round-4 from it.']) assert.ok(fromConcepts.includes(part), `the message from Concepts lacks: ${part}\n${fromConcepts}`)
  await open(withConcepts, 'round-1.html')
  assert.equal(await strip(), 'This is round 1, an older round. Round 3 is the newest. What you send from here starts the next round from round 1.')
  assert.equal(await page.locator('#step-primary .label').textContent(), 'Go to round 3')
  await page.click('#step-primary')
  await page.waitForURL(/round-3\.html/)
  await loaded()
  assert.equal(await strip(), null, 'the latest round shows no older-round strip')
  await context.close()
  assert.deepEqual(errors, [], 'no page errors')
  return { visited, listed }
}
