// A stand-in for the orca CLI, for the studio server's tests: never a real Orca message. Each run
// appends to MOCK_ORCA_LOG its arguments, the text of its --body-file, the file's mode, and whether an
// agent's identity came with it in the environment.
import { appendFileSync, readFileSync, statSync } from 'node:fs'

const args = process.argv.slice(2)
const file = args[args.indexOf('--body-file') + 1]
appendFileSync(process.env.MOCK_ORCA_LOG, `${JSON.stringify({ args, body: readFileSync(file, 'utf8'), mode: (statSync(file).mode & 0o777).toString(8), identity: ['ORCA_AGENT_SESSION_ID', 'ORCA_TERMINAL_HANDLE'].filter(name => process.env[name]) })}\n`)
console.log('Sent handoff')
