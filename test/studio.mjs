// The studio server, serve.mjs run, for a test that presses Make, Generate or the Atlas Cloud key in a
// round opened from its file: the studio server runs every job, so such a page needs it, as on the Mac.
// It runs on the test's temp cache (temp-cache.mjs), with the mock tailscale, security and orca CLIs
// of serve-mocks ahead of the test's PATH, on a free port that config.json names, so every round built from now on, and its
// studio.js, points at it; the labs built already get a new studio.js now. env goes on top, as a mock
// Atlas Cloud. One runs at a time: starting another stops the one before.
import './temp-cache.mjs'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { join } from 'node:path'
import { readLabs, readToken, writeStudioScript } from '../skills/design-loop/scripts/labs.mjs'
import { SERVE, studioSandbox } from './design-loop/serve-mocks/studio-server.mjs'

let current = null
let child = null
process.on('exit', () => child?.kill())

export async function startStudio(env = {}) {
  await current?.stop()
  const sandbox = await studioSandbox()
  const cache = process.env.PRONTEND_CACHE
  sandbox.env.PRONTEND_CACHE = cache
  const config = join(cache, 'config.json')
  writeFileSync(config, JSON.stringify({ ...(existsSync(config) ? JSON.parse(readFileSync(config, 'utf8')) : {}), port: sandbox.port }))
  // The mocks first, then what the test has, such as ffmpeg, as the plist's PATH has the folders of the
  // CLIs the jobs run.
  const fullEnv = { ...sandbox.env, PATH: `${sandbox.env.PATH}:${process.env.PATH}`, ...env, PRONTEND_CACHE: cache }
  let output = ''
  const launch = async () => {
    child = spawn(process.execPath, [SERVE, 'run'], { env: fullEnv, stdio: ['ignore', 'pipe', 'pipe'] })
    child.stdout.on('data', (chunk) => { output += chunk })
    child.stderr.on('data', (chunk) => { output += chunk })
    // It never keeps a test from ending, and ends with it, even on a failed assert.
    for (const part of [child, child.stdout, child.stderr]) part.unref()
    const started = Date.now()
    while (!await healthy(sandbox.port, child.pid)) {
      if (child.exitCode !== null || Date.now() - started > 15000) throw new Error(`The studio server did not start:\n${output}`)
      await new Promise(done => setTimeout(done, 100))
    }
    for (const lab of readLabs()) writeStudioScript(lab.dir)
  }
  const stop = async (signal = 'SIGTERM') => {
    if (!child || child.exitCode !== null) return
    const exited = new Promise(done => child.once('exit', done))
    child.ref()
    child.kill(signal)
    await exited
  }
  await launch()
  current = {
    port: sandbox.port,
    sandbox,
    stop,
    // Stops it, as launchd does on a restart, and starts it again on the same port.
    async restart(signal) {
      await stop(signal)
      await launch()
    },
    pid: () => child.pid,
    output: () => output,
    log: () => sandbox.log(),
  }
  return current
}

export const stopStudio = () => current?.stop()

function healthy(port, pid) {
  const token = readToken()
  if (!token) return Promise.resolve(false)
  return new Promise((done) => {
    const asking = request({ host: '127.0.0.1', port, path: `/${token}/health`, timeout: 1000 }, (response) => {
      let body = ''
      response.on('data', (chunk) => { body += chunk })
      response.on('end', () => {
        try { done(JSON.parse(body).pid === pid) }
        catch { done(false) }
      })
    })
    asking.on('timeout', () => asking.destroy())
    asking.on('error', () => done(false))
    asking.end()
  })
}
