// Whether this test holds an audio output of this Mac open: macOS's coreaudiod names, in pmset's
// assertions, each process it holds one open for, and a process this one started that holds one would
// play out loud. heard.test.mjs watches with it while its browser plays unmuted for tab capture.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

// The processes under this one that hold an audio output open, by pid; [] when none does.
export async function heldOutputs() {
  const { stdout } = await run('pmset', ['-g', 'assertions'])
  const held = []
  for (const [, owner] of stdout.matchAll(/Created for PID: (\d+)\.[^\n]*\n\s*Resources: audio-out/g)) {
    for (let pid = Number(owner); pid > 1;) {
      if (pid === process.pid) {
        held.push(Number(owner))
        break
      }
      pid = Number((await run('ps', ['-o', 'ppid=', '-p', String(pid)]).catch(() => ({ stdout: '' }))).stdout.trim())
    }
  }
  return held
}

// Checks four times a second; on the first output held, calls stop with the pids, once. Returns the
// function that ends the watch.
export function watchSpeakers(stop) {
  let stopped = false
  const timer = setInterval(async () => {
    const held = await heldOutputs()
    if (!held.length || stopped) return
    stopped = true
    clearInterval(timer)
    await stop(held)
  }, 250)
  return () => clearInterval(timer)
}
