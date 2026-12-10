// No browser this repo starts can speak. speechSynthesis.speak() talks through the Mac's own voice
// service, which --mute-audio and --disable-audio-output do not reach, so each browser is started with
// its speech API switched off (chromium.mjs) and every page gets a stand-in that keeps what it was
// asked to say. Each kind of browser is checked in turn: launchChromium's headless shell, its full
// Chromium for a tab that captures its own sound, launchInstalledChromium's for the studio server, and
// HyperFrames' renderer, which film.mjs starts with silent-chrome.mjs. First the browser has no speech
// API of its own, checked before anything is said, so a failure here is silent too; then speak() in
// the page and in a frame in it is kept, not said; and pmset -g assertions shows no audio assertion
// from the browser or the Mac's speech services. HyperFrames' pages get no stand-in, so its page only
// reports that the API is not there, and never calls it. test/run.mjs runs this before every suite.
// Run: node test/speech.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium, launchInstalledChromium } from '../skills/design-loop/scripts/chromium.mjs'
import { hyperframes } from '../skills/storyboard/scripts/film.mjs'

const repo = resolve(fileURLToPath(new URL('..', import.meta.url)))
const ok = text => console.log(`ok  ${text}`)
const work = mkdtempSync(join(tmpdir(), 'prontend-speech-'))
const LINE = 'A line no one hears'
writeFileSync(join(work, 'page.html'), '<!doctype html><title>Speech</title><iframe srcdoc="<p>frame</p>"></iframe>')

// Each process by pid: its parent and its name.
function processes() {
  return execFileSync('ps', ['-A', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8' }).split('\n').map(line => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)).filter(Boolean).map(([, pid, ppid, comm]) => ({ pid, ppid, comm }))
}

// This test's processes and everything under them: the browsers it started and their helpers.
function ours() {
  const all = processes()
  const mine = new Set([String(process.pid)])
  for (let grew = true; grew;) {
    grew = false
    for (const item of all) {
      if (!mine.has(item.pid) && mine.has(item.ppid)) {
        mine.add(item.pid)
        grew = true
      }
    }
  }
  return mine
}

// The power assertions held for sound, or by the Mac's speech services: each "pid N(name):" line of
// pmset -g assertions with the lines under it, kept when its owner or the process it was made for
// is one of ours, or a speech service.
function speechAssertions() {
  const mine = ours()
  const voices = new Set(processes().filter(item => /sirittsd|speechsynthesisd|com\.apple\.speech/i.test(item.comm)).map(item => item.pid))
  const blocks = []
  for (const line of execFileSync('pmset', ['-g', 'assertions'], { encoding: 'utf8' }).split('\n')) {
    const head = /^\s*pid (\d+)\(([^)]*)\):/.exec(line)
    if (head) blocks.push({ pid: head[1], name: head[2], text: line })
    else if (/^\t/.test(line) && blocks.length) blocks[blocks.length - 1].text += ` ${line.trim()}`
  }
  return blocks.filter((block) => {
    const madeFor = /Created for PID: (\d+)/.exec(block.text)?.[1]
    return /sirittsd|speechsynthesisd/i.test(block.name) || [block.pid, madeFor].some(pid => pid && (mine.has(pid) || voices.has(pid)))
  }).map(block => block.text.trim())
}

async function checkBrowser(kind, browser) {
  assert.ok(browser, `${kind}: a browser started`)
  const page = await (await browser.newContext()).newPage()
  await page.goto(pathToFileURL(join(work, 'page.html')).href)
  const frame = page.frames().find(item => item !== page.mainFrame())
  for (const [where, target] of [['the page', page.mainFrame()], ['a frame in it', frame]]) {
    assert.equal(await target.evaluate(() => typeof window.SpeechSynthesis), 'undefined', `${kind}: ${where} has no speech API of its own`)
    const said = await target.evaluate((line) => {
      speechSynthesis.speak(new SpeechSynthesisUtterance(line))
      return { said: speechSynthesis.said.map(call => call.text), speaking: speechSynthesis.speaking }
    }, LINE)
    assert.deepEqual(said, { said: [LINE], speaking: true }, `${kind}: speak() in ${where} is kept, and speaks for a moment as a voice would`)
  }
  await page.waitForTimeout(1200)
  assert.deepEqual(speechAssertions(), [], `${kind}: no audio assertion from the browser or the Mac's speech services`)
  await browser.close()
}

await checkBrowser('launchChromium', await launchChromium())
await checkBrowser('launchChromium with capture', await launchChromium({ capture: true }))
await checkBrowser('launchInstalledChromium', await launchInstalledChromium(repo))
ok('launchChromium, its full Chromium for capture and launchInstalledChromium: no speech API of their own, speak() in a page and its frames kept and not said, and no audio assertion from them or the Mac\'s speech services')

// HyperFrames' renderer: a composition whose page tells a server here whether it has the speech API.
const heard = []
const server = createServer((request, response) => {
  heard.push(new URL(request.url, 'http://localhost').searchParams.get('speech'))
  response.end()
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
const project = join(work, 'film')
mkdirSync(project)
writeFileSync(join(project, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><style>html, body { margin: 0; width: 64px; height: 64px; background: #f2efe6; }</style></head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="0.2" data-width="64" data-height="64"></div>
<script>
  new Image().src = 'http://127.0.0.1:${server.address().port}/?speech=' + ('speechSynthesis' in window || typeof window.SpeechSynthesisUtterance !== 'undefined' ? 'there' : 'none')
  var time = 0
  var timeline = { seek: function (t) { time = t; return timeline }, time: function (t) { return t === undefined ? time : timeline.seek(t) }, totalTime: function (t) { return t === undefined ? time : timeline.seek(t) }, duration: function () { return 0.2 }, totalDuration: function () { return 0.2 }, progress: function () { return time / 0.2 }, pause: function () { return timeline }, play: function () { return timeline }, paused: function () { return true }, eventCallback: function () { return timeline }, getChildren: function () { return [] }, kill: function () {} }
  window.__timelines = { main: timeline }
</script>
</body></html>
`)
await hyperframes('0.8.231', ['render', project, '-o', join(work, 'film.mp4'), '-q', 'draft', '--fps', '10'], { say: () => {} })
server.close()
assert.ok(heard.length > 0, 'HyperFrames\' page reported')
assert.deepEqual([...new Set(heard)], ['none'], 'HyperFrames\' renderer has no speech API')
assert.deepEqual(speechAssertions(), [], 'HyperFrames: no audio assertion from the Mac\'s speech services')
ok(`HyperFrames' renderer, started with silent-chrome.mjs: no speech API in its ${heard.length === 1 ? 'page' : `${heard.length} pages`}`)
