// Loaded into serve.mjs through NODE_OPTIONS in the studio server's tests. This Mac has no Tailscale
// address to listen on, so a listen on the mock's 100.100.100.100 goes to ::1 instead; every host
// serve.mjs asks to listen on is written to MOCK_LISTEN_LOG, for the test to check.
import { appendFileSync } from 'node:fs'
import net from 'node:net'

if (process.argv[1]?.endsWith('serve.mjs') && process.env.MOCK_LISTEN_LOG) {
  const listen = net.Server.prototype.listen
  net.Server.prototype.listen = function mockListen(...args) {
    if (typeof args[1] === 'string') {
      appendFileSync(process.env.MOCK_LISTEN_LOG, `${args[1]}\n`)
      if (args[1] === '100.100.100.100') args[1] = '::1'
    }
    return listen.apply(this, args)
  }
}
