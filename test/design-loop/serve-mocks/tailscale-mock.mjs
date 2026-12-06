// A stand-in for the Tailscale CLI, for the studio server's tests. The file MOCK_TAILSCALE_FILE, when
// there, else MOCK_TAILSCALE says how it answers: up (the default), stopped, or lan, which gives a LAN
// address where Tailscale's should be; the file lets a test bring Tailscale up under a running server.
// It knows the two commands serve.mjs runs, ip -4 and status --json, and logs every run to
// MOCK_TAILSCALE_LOG, so a test can see that the server only reads.
import { appendFileSync, existsSync, readFileSync } from 'node:fs'

const file = process.env.MOCK_TAILSCALE_FILE
const state = (file && existsSync(file) ? readFileSync(file, 'utf8').trim() : process.env.MOCK_TAILSCALE) || 'up'
const args = process.argv.slice(2)
if (process.env.MOCK_TAILSCALE_LOG) appendFileSync(process.env.MOCK_TAILSCALE_LOG, `${JSON.stringify(args)}\n`)
if (state === 'stopped') {
  console.error('Tailscale is stopped.')
  process.exit(1)
}
if (args.join(' ') === 'ip -4') {
  console.log(state === 'lan' ? '192.168.1.20' : '100.100.100.100')
  process.exit(0)
}
if (args.join(' ') === 'status --json') {
  console.log(JSON.stringify({ BackendState: 'Running', Self: { DNSName: 'studio-mac.tail1234.ts.net.', TailscaleIPs: ['100.100.100.100'] } }))
  process.exit(0)
}
console.error(`mock tailscale: no ${args.join(' ')}`)
process.exit(2)
