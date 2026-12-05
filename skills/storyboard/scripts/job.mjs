import { resolve } from 'node:path'
import { parseArgs } from 'node:util'

// What clip.mjs and voice.mjs share: their options, how they report, and how they stop. With --json,
// each step is one line of JSON for inbox.mjs to pass to the studio: { type: 'status', text },
// { type: 'result', result }, { type: 'error', text }, then { type: 'done', files }.
export function startJob(usage, options) {
  let parsed
  try {
    parsed = parseArgs({ allowPositionals: true, options: { ...options, round: { type: 'string' }, json: { type: 'boolean' } } })
  }
  catch (error) {
    console.error(`${error.message}\n${usage}`)
    process.exit(1)
  }
  const { values, positionals } = parsed
  let secret = ''
  const scrub = text => (secret ? String(text).replaceAll(secret, '***') : String(text))
  const say = (type, payload) => {
    if (values.json) console.log(JSON.stringify({ type, ...payload }))
    else if (type === 'status') console.error(payload.text)
  }
  const fail = (text) => {
    if (values.json) say('error', { text: scrub(text) })
    else console.error(scrub(text))
    process.exit(1)
  }
  if (!positionals[0] || !values.round) fail(usage)
  // Cancel in the studio, or Ctrl+C: stop waiting and keep what was already saved.
  const cancel = new AbortController()
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => cancel.abort())
  return {
    options: values,
    videoDir: resolve(process.cwd(), positionals[0]),
    round: /^\d+$/.test(values.round) ? `round-${values.round}` : values.round,
    say,
    fail,
    cancel,
    hideKey: (key) => { secret = key },
  }
}
