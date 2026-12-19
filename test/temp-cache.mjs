// Imported first by every test that builds a round: a round build registers its lab in
// ~/.cache/prontend/labs.json, for the studio server's phone links, so the tests point that cache at a
// temp folder, for themselves and the scripts they run. It turns the fake Atlas on first.
import './fake-env.mjs'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ledgerFile } from '../skills/blockout/scripts/atlas.mjs'

process.env.PRONTEND_CACHE ||= mkdtempSync(join(tmpdir(), 'prontend-cache-'))
// A build or inbox.mjs run by an Orca bot records the bot as the lab's builder, and inbox.mjs run in an
// Orca chat records the chat as the lab's listener: the tests run as neither, unless they say so.
delete process.env.PRONTEND_AGENT
delete process.env.ORCA_BOT_TOOLS_TOKEN
delete process.env.ORCA_AGENT_SESSION_ID

// The jobs in the gate's ledger, the fake's own in this cache, in the order they were sent: each { id,
// kind, model, estimate, billed or failed }. Their records, marked fake, cost 0; the ledger keeps what
// each would have cost.
export function ledgerJobs() {
  const jobs = new Map()
  const lines = existsSync(ledgerFile()) ? readFileSync(ledgerFile(), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : []
  for (const line of lines.filter(item => item.id)) jobs.set(line.id, { ...jobs.get(line.id), id: line.id, kind: line.kind, model: line.model, [line.how]: line.price })
  return [...jobs.values()]
}
export const ledgerJob = id => ledgerJobs().find(job => job.id === id)
