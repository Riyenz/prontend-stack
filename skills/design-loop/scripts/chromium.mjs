import { execSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// The repo's Playwright, else one installed once into this folder.
const TOOL_DIR = join(homedir(), '.cache/design-loop/playwright')

async function findChromium(fromDir) {
  const require = createRequire(join(fromDir, 'package.json'))
  for (const name of ['playwright', '@playwright/test', 'playwright-core']) {
    try {
      const module = await import(pathToFileURL(require.resolve(name)).href)
      const chromium = module.chromium ?? module.default?.chromium
      if (chromium) return chromium
    }
    catch {}
  }
  return null
}

async function loadChromium() {
  const found = await findChromium(process.cwd()) ?? await findChromium(TOOL_DIR)
  if (found) return found
  console.error(`Playwright is not in this repo. Installing it once into ${TOOL_DIR} (about 150 MB with Chromium)`)
  mkdirSync(TOOL_DIR, { recursive: true })
  execSync('npm init -y && npm i playwright && npx playwright install chromium', { cwd: TOOL_DIR, stdio: ['ignore', 2, 2] })
  const installed = await findChromium(TOOL_DIR)
  if (installed) return installed
  console.error(`Install failed. Run in ${TOOL_DIR}: npm i playwright && npx playwright install chromium`)
  process.exit(1)
}

// No browser started here can speak. On a Mac, speechSynthesis.speak() talks through the system's own
// voice service, which no Chromium switch for audio reaches: --mute-audio and --disable-audio-output
// leave it out loud. --disable-blink-features=ScriptedSpeechSynthesis takes the API out of every page,
// and --disable-speech-synthesis-api is kept beside it for builds that still read it; Chromium 159
// ignores it. Any --disable-blink-features in args joins the one switch, as Chromium keeps only the
// last of a switch given twice. silent-chrome.mjs gives the same switches to a Chromium another tool
// starts, such as HyperFrames'.
const BLINK_OFF = '--disable-blink-features='
export function speechlessArgs(args = []) {
  const features = new Set(['ScriptedSpeechSynthesis'])
  const rest = []
  for (const arg of args.map(String)) {
    if (arg.startsWith(BLINK_OFF)) for (const feature of arg.slice(BLINK_OFF.length).split(',')) features.add(feature)
    else rest.push(arg)
  }
  features.delete('')
  return [...rest.filter(arg => arg !== '--disable-speech-synthesis-api'), '--disable-speech-synthesis-api', BLINK_OFF + [...features].join(',')]
}

// With the API gone, every page gets this stand-in before its own scripts: speak() is kept in
// speechSynthesis.said, { text, at, lang }, and a 'prontend:said' event on window, and says nothing. It
// speaks for a moment as a voice would, so speaking, cancel() and an utterance's end behave as they
// do, and a page that reads a line follows the same path as in a person's Chrome.
export const SILENT_SPEECH = `(() => {
  if (window.speechSynthesis?.said) return
  class SpeechSynthesisUtterance extends EventTarget {
    constructor(text = '') {
      super()
      Object.assign(this, { text: String(text), lang: '', voice: null, volume: 1, rate: 1, pitch: 1, onstart: null, onend: null, onerror: null, onboundary: null })
    }
  }
  const synthesis = new EventTarget()
  let line = null
  let timer = 0
  const finish = (type) => {
    clearTimeout(timer)
    const done = line
    line = null
    if (!done) return
    const event = new Event(type)
    done.dispatchEvent(event)
    done['on' + type]?.call(done, event)
  }
  Object.defineProperties(synthesis, {
    speaking: { get: () => line !== null },
    pending: { get: () => false },
    paused: { get: () => false },
  })
  Object.assign(synthesis, {
    said: [],
    speak(utterance) {
      finish('end')
      const text = String(utterance?.text ?? '')
      synthesis.said.push({ text, at: Date.now(), ...(utterance?.lang ? { lang: utterance.lang } : {}) })
      window.dispatchEvent(new CustomEvent('prontend:said', { detail: text }))
      line = utterance ?? new SpeechSynthesisUtterance(text)
      timer = setTimeout(() => finish('end'), Math.min(8000, 400 + text.length * 60 / ((utterance?.rate || 1))))
    },
    cancel() { finish('end') },
    pause() {},
    resume() {},
    getVoices() { return [] },
  })
  Object.defineProperty(window, 'speechSynthesis', { value: synthesis, configurable: true, enumerable: true })
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: SpeechSynthesisUtterance, configurable: true, writable: true })
})()`

// Every page of the browser gets SILENT_SPEECH: a context is made with it, and newPage makes its own
// context through newContext.
function speechless(browser) {
  const newContext = browser.newContext.bind(browser)
  browser.newContext = async function newSilentContext(options) {
    const context = await newContext(options)
    await context.addInitScript(SILENT_SPEECH)
    return context
  }
  return browser
}

// Every browser makes no sound on this Mac: it starts muted, as Playwright starts it, and with
// --disable-audio-output, which keeps full Chromium from opening any output device; the headless shell
// may still open one, muted. capture: true is for a page that captures its own tab's sound: its tabs
// play unmuted, so the capture hears every sample, in full Chromium, which tab capture needs and where
// no output device opens, so none of it reaches the speakers. Dropping --mute-audio any other way is
// refused. None can speak, above.
function silent({ capture = false, ...options }) {
  const dropped = options.ignoreDefaultArgs === true || (Array.isArray(options.ignoreDefaultArgs) && options.ignoreDefaultArgs.includes('--mute-audio'))
  if (dropped) throw new Error('launchChromium starts every browser muted. To capture a tab\'s own sound, launch it with { capture: true }, which keeps it off the speakers.')
  const args = speechlessArgs([...options.args ?? [], '--disable-audio-output'])
  return capture ? { ...options, channel: 'chromium', args, ignoreDefaultArgs: [...options.ignoreDefaultArgs ?? [], '--mute-audio'] } : { ...options, args }
}

// options go to Playwright's launch, such as Chromium's args, and capture, above.
export async function launchChromium(options = {}) {
  options = silent(options)
  const chromium = await loadChromium()
  try {
    return speechless(await chromium.launch(options))
  }
  catch (error) {
    if (!/Executable doesn't exist/.test(error.message)) throw error
    console.error('Installing the Chromium build this Playwright expects')
    execSync('npx playwright install chromium', { cwd: existsSync(join(TOOL_DIR, 'node_modules')) ? TOOL_DIR : process.cwd(), stdio: ['ignore', 2, 2] })
    return speechless(await chromium.launch(options))
  }
}

// A Chromium already on this Mac, from the repo's Playwright or the one installed once into TOOL_DIR,
// launched; null when there is none or it does not start. For the studio server, which never installs
// one in the middle of a request.
export async function launchInstalledChromium(fromDir = process.cwd()) {
  const chromium = await findChromium(fromDir) ?? await findChromium(TOOL_DIR)
  if (!chromium) return null
  try {
    return speechless(await chromium.launch(silent({})))
  }
  catch {
    return null
  }
}
