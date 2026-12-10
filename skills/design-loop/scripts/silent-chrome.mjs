// Loaded with --import into a tool that starts its own Chromium and takes no switches for it, such as
// HyperFrames' renderer: every Chromium the tool starts gets chromium.mjs's speechless switches, so no
// page in it can speak through the Mac's voice. film.mjs runs HyperFrames with it.
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { speechlessArgs } from './chromium.mjs'

const isChromium = command => /chrom|headless_shell/i.test(String(command).split('/').pop())

for (const name of ['spawn', 'spawnSync']) {
  const real = childProcess[name]
  childProcess[name] = function silentChrome(command, args, ...rest) {
    const speechless = isChromium(command) && Array.isArray(args) && !args.includes('--version')
    return real.call(this, command, speechless ? speechlessArgs(args) : args, ...rest)
  }
}
syncBuiltinESMExports()
