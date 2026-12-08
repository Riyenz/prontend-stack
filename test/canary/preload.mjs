// The canary, loaded into every Node process of a test run by test/run.mjs through NODE_OPTIONS: a
// request to any atlascloud.ai address, and a run of macOS's own security (/usr/bin/security, the
// Keychain), throw and are written to PRONTEND_CANARY_LOG, so a try/catch that swallows the error still
// fails the run. canary/bin/security catches a run of security by name.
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
// exec and execFile keep their promisified form, which answers { stdout, stderr }.
for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'exec', 'execSync']) {
  const real = childProcess[name]
  const canarySpawn = function canarySpawn(command, ...rest) {
    if (realSecurity(command)) trip('to run /usr/bin/security, the Keychain')
    return real.call(this, command, ...rest)
  }
  if (real[promisify.custom]) {
    canarySpawn[promisify.custom] = function canaryPromised(command, ...rest) {
      if (realSecurity(command)) trip('to run /usr/bin/security, the Keychain')
      return real[promisify.custom].call(this, command, ...rest)
    }
  }
  childProcess[name] = canarySpawn
}
syncBuiltinESMExports()
