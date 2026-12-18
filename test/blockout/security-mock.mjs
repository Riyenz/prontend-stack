// A stand-in for macOS's security, for the Atlas Cloud key tests, so they never touch the real
// Keychain. It keeps its items in MOCK_SECURITY_DIR/items.json and logs each run, its arguments and
// what came on stdin, to MOCK_SECURITY_DIR/runs.jsonl: the command lines the helper spawned, for the
// test to search for the key. It knows what atlas.mjs and wake.mjs use: find-generic-password,
// delete-generic-password and -i with add-generic-password on stdin, the password as -w or as hex with
// -X; an account, -a, narrows find and delete to that account's item.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = process.env.MOCK_SECURITY_DIR
const itemsFile = join(dir, 'items.json')
const items = existsSync(itemsFile) ? JSON.parse(readFileSync(itemsFile, 'utf8')) : []
const args = process.argv.slice(2)
const stdin = args[0] === '-i' ? readFileSync(0, 'utf8') : ''
appendFileSync(join(dir, 'runs.jsonl'), `${JSON.stringify({ args, stdin })}\n`)

const NOT_FOUND = 'security: SecKeychainSearchCopyNext: The specified item could not be found in the keychain.'
const flags = (list) => {
  const found = {}
  for (let at = 1; at < list.length; at++) {
    if (list[at] === '-U') found.U = true
    else if (/^-[saclwX]$/.test(list[at])) found[list[at].slice(1)] = list[++at]
  }
  return found
}
const match = ({ s, l, a }) => item => (s !== undefined ? item.service === s : item.label === l) && (a === undefined || item.account === a)

function command(list) {
  const given = flags(list)
  if (list[0] === 'find-generic-password') {
    const item = items.find(match(given))
    if (!item) return [44, NOT_FOUND]
    return [0, list.includes('-w') ? item.password : `keychain: "mock"\nattributes:\n    "svce"<blob>="${item.service}"\n    "acct"<blob>="${item.account}"`]
  }
  if (list[0] === 'delete-generic-password') {
    const at = items.findIndex(match(given))
    if (at < 0) return [44, NOT_FOUND]
    items.splice(at, 1)
    return [0, 'password has been deleted.']
  }
  if (list[0] === 'add-generic-password') {
    if (!given.a || !given.s) return [2, 'add-generic-password: returned 2']
    const password = given.X !== undefined ? Buffer.from(given.X, 'hex').toString('utf8') : given.w
    const at = items.findIndex(item => item.service === given.s && item.account === given.a)
    if (at >= 0 && !given.U) return [45, 'security: SecKeychainItemCreateFromContent: The specified item already exists in the keychain.']
    const item = { service: given.s, account: given.a, label: given.l ?? given.s, password }
    if (at >= 0) items[at] = item
    else items.push(item)
    return [0, '']
  }
  return [1, `security: unknown command ${list[0]}`]
}

let code = 0
for (const list of args[0] === '-i' ? stdin.split('\n').filter(Boolean).map(line => line.trim().split(/\s+/)) : [args]) {
  const [status, said] = command(list)
  if (said) (status ? process.stderr : process.stdout).write(`${said}\n`)
  code = status
  if (status) break
}
writeFileSync(itemsFile, JSON.stringify(items))
process.exit(code)
