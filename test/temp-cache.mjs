// Imported first by every test that builds a round: a round build registers its lab in
// ~/.cache/prontend/labs.json, for the studio server's phone links, so the tests point that cache at a
// temp folder, for themselves and the scripts they run. It turns the fake Atlas on first.
import './fake-env.mjs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.PRONTEND_CACHE ||= mkdtempSync(join(tmpdir(), 'prontend-cache-'))
// A build or inbox.mjs run by an Orca bot records the bot as the lab's builder: the tests run as none.
delete process.env.PRONTEND_AGENT
delete process.env.ORCA_BOT_TOOLS_TOKEN
