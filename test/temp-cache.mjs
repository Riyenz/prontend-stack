// Imported first by every test that builds a round: a round build registers its lab in
// ~/.cache/prontend/labs.json, for the studio server's phone links, so the tests point that cache at a
// temp folder, for themselves and the scripts they run.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.PRONTEND_CACHE ||= mkdtempSync(join(tmpdir(), 'prontend-cache-'))
