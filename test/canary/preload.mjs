// The canary, loaded into every Node process of a test run by test/run.mjs through NODE_OPTIONS: a
// request to any atlascloud.ai address, a run of macOS's own security (/usr/bin/security, the
// Keychain), and anything that would play sound out loud on this Mac throw and are written to
// PRONTEND_CANARY_LOG, so a try/catch that swallows the error still fails the run. Out loud is say
// without -o and a file, an audio player, a browser started with neither --mute-audio, as Playwright
// starts it, nor --disable-audio-output, launchChromium's, which opens no output device, and a browser
// whose pages can speak: speechSynthesis talks through the Mac's own voice, past both, so a browser
// needs --disable-blink-features with ScriptedSpeechSynthesis, as launchChromium and silent-chrome.mjs
// start every one. Asked only for its --version, it starts no browser. canary/bin/security, say and the
// players catch the same by name, from a shell too.
import childProcess from 'node:child_process'
import { appendFileSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'
import { promisify } from 'node:util'

const LOG = process.env.PRONTEND_CANARY_LOG
globalThis.prontendCanary = true

function trip(what) {
  if (LOG) appendFileSync(LOG, `${JSON.stringify({ what, script: process.argv[1] ?? '', pid: process.pid })}\n`)
  throw new Error(`Canary: a test tried ${what}.`)
}

const isAtlas = host => /(?:^|\.)atlascloud\.ai\.?$/i.test(String(host ?? ''))
function hostOf(input) {
  try { return new URL(typeof input === 'string' || input instanceof URL ? input : input?.url).hostname }
  catch { return '' }
}

const realFetch = globalThis.fetch
globalThis.fetch = function canaryFetch(input, init) {
  if (isAtlas(hostOf(input))) trip(`to reach Atlas Cloud at ${hostOf(input)}`)
  return realFetch(input, init)
}

for (const module of [http, https]) {
  for (const name of ['request', 'get']) {
    const real = module[name]
    module[name] = function canaryRequest(...args) {
      const [first] = args
      const host = typeof first === 'string' || first instanceof URL ? hostOf(first) : first?.hostname ?? first?.host
      if (isAtlas(host)) trip(`to reach Atlas Cloud at ${host}`)
      return real.apply(this, args)
    }
  }
}

const realSecurity = command => /^\/usr\/bin\/security$/.test(String(command)) || /(?:^|[\s;&|])\/usr\/bin\/security\b/.test(String(command))

// Why a command would play sound out loud, or null. args is its list, or for a shell line its words.
const PLAYERS = new Set(['afplay', 'ffplay', 'play', 'mpv', 'mplayer', 'vlc', 'cvlc'])
function loud(command, args, { browser = true } = {}) {
  const name = String(command).split('/').pop()
  const list = args.map(String)
  if (name === 'say' && !list.some(arg => arg.startsWith('-o') || arg.startsWith('--output-file'))) return 'to run say out loud: give it -o and a file'
  if (PLAYERS.has(name)) return `to play sound with ${name}`
  if (['sh', 'bash', 'zsh'].includes(name) && list.includes('-c')) return loudLine(list[list.indexOf('-c') + 1])
  if (browser && /chrom|headless_shell/i.test(name) && !list.includes('--version')) {
    if (!list.some(arg => ['--mute-audio', '--disable-audio-output'].includes(arg))) return 'to start a browser with its sound on: launch it with launchChromium, muted, or with { capture: true }'
    // Chromium keeps the last of a switch given twice.
    const blinkOff = list.filter(arg => arg.startsWith('--disable-blink-features=')).at(-1)
    if (!blinkOff?.slice(25).split(',').includes('ScriptedSpeechSynthesis')) return 'to start a browser that can speak: launch it with launchChromium, or load silent-chrome.mjs into the tool that starts it'
  }
  return null
}
// A shell line: each command in it, by its first word.
function loudLine(line) {
  for (const part of String(line ?? '').split(/[;&|()\n`]|\$\(/)) {
    const words = part.trim().split(/\s+/).filter(word => word && !/^\w+=/.test(word))
    const why = words.length ? loud(words[0], words.slice(1), { browser: false }) : null
    if (why) return why
  }
  return null
}

// exec and execFile keep their promisified form, which answers { stdout, stderr }.
for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'exec', 'execSync']) {
  const real = childProcess[name]
  const check = (command, rest) => {
    if (realSecurity(command)) trip('to run /usr/bin/security, the Keychain')
    const why = name.startsWith('exec') && !name.startsWith('execFile') ? loudLine(command) : loud(command, Array.isArray(rest[0]) ? rest[0] : [])
    if (why) trip(why)
  }
  const canarySpawn = function canarySpawn(command, ...rest) {
    check(command, rest)
    return real.call(this, command, ...rest)
  }
  if (real[promisify.custom]) {
    canarySpawn[promisify.custom] = function canaryPromised(command, ...rest) {
      check(command, rest)
      return real[promisify.custom].call(this, command, ...rest)
    }
  }
  childProcess[name] = canarySpawn
}
syncBuiltinESMExports()
