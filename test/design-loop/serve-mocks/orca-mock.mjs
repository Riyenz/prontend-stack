// A stand-in for the orca CLI, for the studio server's tests: never a real Orca. Its being on PATH is
// what tells the studio that Orca is on this Mac. The server never runs it: a bot is woken through its
// Orca link. Each run appends its arguments to MOCK_ORCA_LOG, for a test to check there were none.
import { appendFileSync } from 'node:fs'

appendFileSync(process.env.MOCK_ORCA_LOG, `${JSON.stringify({ args: process.argv.slice(2) })}\n`)
