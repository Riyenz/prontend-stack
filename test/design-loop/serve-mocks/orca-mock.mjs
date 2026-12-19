// A stand-in for the orca CLI, for the tests: never a real Orca message. It answers `agent show <id>`
// and `agent send <id> <text>` as orca does with --json, and appends each run to MOCK_ORCA_LOG: its
// arguments, and whether an agent's identity came with it in the environment. MOCK_ORCA_FILE, read at
// each run, says how Orca is now: { "down": true } when it does not answer, { "gone": ["<id>"] } for
// chats it does not have, { "kind": "terminal" } for agents that are not chats.
import { appendFileSync, existsSync, readFileSync } from 'node:fs'

const args = process.argv.slice(2)
if (process.env.MOCK_ORCA_LOG) appendFileSync(process.env.MOCK_ORCA_LOG, `${JSON.stringify({ args, identity: ['ORCA_AGENT_SESSION_ID', 'ORCA_TERMINAL_HANDLE'].filter(name => process.env[name]) })}\n`)
const file = process.env.MOCK_ORCA_FILE
const orca = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
if (orca.down) {
  console.error('Orca is not running.')
  process.exit(1)
}
const [group, command, id] = args
const chat = String(id).replace(/^orca_session_id:/, '')
const answer = (value, code = 0) => {
  console.log(JSON.stringify(value))
  process.exit(code)
}
if (group !== 'agent' || !['show', 'send'].includes(command)) answer({ ok: false, error: { code: 'unknown_command' } }, 1)
if ((orca.gone ?? []).includes(chat)) answer({ ok: false, error: { code: 'agent_unknown', message: `No agent orca_session_id:${chat} on this Orca.` } }, 1)
if (command === 'show') answer({ ok: true, result: { orcaSessionId: chat, kind: orca.kind || 'chat' } })
answer({ ok: true, result: { status: 'accepted', receipt: { kind: 'chat', orcaSessionId: chat, delivery: 'admitted_queued' } } })
