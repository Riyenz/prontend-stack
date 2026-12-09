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

// Every browser makes no sound on this Mac: it starts muted, as Playwright starts it, and with
// --disable-audio-output, which keeps full Chromium from opening any output device; the headless shell
// may still open one, muted. capture: true is for a page that captures its own tab's sound: its tabs
// play unmuted, so the capture hears every sample, in full Chromium, which tab capture needs and where
// no output device opens, so none of it reaches the speakers. Dropping --mute-audio any other way is
// refused.
function silent({ capture = false, ...options }) {
  const dropped = options.ignoreDefaultArgs === true || (Array.isArray(options.ignoreDefaultArgs) && options.ignoreDefaultArgs.includes('--mute-audio'))
  if (dropped) throw new Error('launchChromium starts every browser muted. To capture a tab\'s own sound, launch it with { capture: true }, which keeps it off the speakers.')
  const args = [...options.args ?? [], '--disable-audio-output']
  return capture ? { ...options, channel: 'chromium', args, ignoreDefaultArgs: [...options.ignoreDefaultArgs ?? [], '--mute-audio'] } : { ...options, args }
}

// options go to Playwright's launch, such as Chromium's args, and capture, above.
export async function launchChromium(options = {}) {
  options = silent(options)
  const chromium = await loadChromium()
  try {
    return await chromium.launch(options)
  }
  catch (error) {
    if (!/Executable doesn't exist/.test(error.message)) throw error
    console.error('Installing the Chromium build this Playwright expects')
    execSync('npx playwright install chromium', { cwd: existsSync(join(TOOL_DIR, 'node_modules')) ? TOOL_DIR : process.cwd(), stdio: ['ignore', 2, 2] })
    return await chromium.launch(options)
  }
}

// A Chromium already on this Mac, from the repo's Playwright or the one installed once into TOOL_DIR,
// launched; null when there is none or it does not start. For the studio server, which never installs
// one in the middle of a request.
export async function launchInstalledChromium(fromDir = process.cwd()) {
  const chromium = await findChromium(fromDir) ?? await findChromium(TOOL_DIR)
  if (!chromium) return null
  try {
    return await chromium.launch(silent({}))
  }
  catch {
    return null
  }
}
