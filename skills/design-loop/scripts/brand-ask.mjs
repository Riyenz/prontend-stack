import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BrandRefusal, conflictsOf, FIELDS, readBrand, saveRule, setValue } from './brand-file.mjs'

// What the studio asks the owner under a note or a pick of a round: « Save as a brand rule? » or « Use this
// voice for every video? ». The agent proposes it in changes.json, as the entry's propose; nothing is kept
// until the owner presses Save. The answers stay with the piece, in brand-asked.json, a list of
//   { round, note, key, answer: 'no' }                 Not this time: not asked again in this piece
//   { round, note, key, answer: 'saved', before }      a value kept, and what it replaced, for Undo
// note is the entry's words and key what was proposed, so neither the same note nor the same proposal
// under another note is asked again. A kept rule needs no answer here: the brand file names its round.
const ASKED_FILE = 'brand-asked.json'

const plain = text => String(text).toLowerCase().replace(/\s+/g, ' ').replace(/[.!…]+$/, '').trim()
const keyOf = ({ rule, values }) => (rule ? plain(rule) : Object.keys(values).sort().map(name => `${name}: ${plain(values[name])}`).join('\n'))

function readAnswers(labDir) {
  const file = join(labDir, ASKED_FILE)
  if (!existsSync(file)) return []
  try {
    const answers = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(answers) ? answers : []
  }
  catch { return [] }
}

function writeAnswers(labDir, answers) {
  const file = join(labDir, ASKED_FILE)
  writeFileSync(`${file}.tmp`, `${JSON.stringify(answers, null, 2)}\n`)
  renameSync(`${file}.tmp`, file)
}

// The question of an entry as the studio shows it, { state, question, lines, replaces }: state 'open',
// 'refused' in the round it was refused in, or 'saved' for a value kept here. null when there is nothing
// to ask: no proposal, one refused in an earlier round, or one the brand file has already.
export function askOf(labDir, round, entry, brand = readBrand(labDir)) {
  if (!entry.propose || entry.status !== 'applied') return null
  const { rule, values } = entry.propose
  const [note, key] = [plain(entry.note), keyOf(entry.propose)]
  const answers = readAnswers(labDir)
  const mine = answers.find(item => item.round === round && item.note === note && item.key === key)
  const changed = rule ? [] : Object.keys(values).filter(name => brand.values[name] !== values[name])
  if (rule ? brand.rules.some(item => plain(item.text) === key) : !changed.length) {
    return mine?.answer === 'saved' ? { state: 'saved', lines: Object.entries(values).map(([name, value]) => `${name}: ${value}`), replaces: [] } : null
  }
  if (mine?.answer === 'no') return { state: 'refused', lines: [], replaces: [] }
  if (answers.some(item => item.answer === 'no' && (item.note === note || item.key === key))) return null
  if (rule) return { state: 'open', question: 'Save as a brand rule?', lines: [rule], replaces: conflictsOf(brand, { text: rule, say: entry.say ?? null }).map(item => item.text) }
  return {
    state: 'open',
    question: FIELDS.find(field => field.name === changed[0]).ask,
    lines: changed.map(name => `${name}: ${values[name]}`),
    replaces: changed.filter(name => brand.values[name]).map(name => `${name}: ${brand.values[name]}`),
  }
}

const others = (labDir, round, entry) => readAnswers(labDir).filter(item => !(item.round === round && item.note === plain(entry.note) && item.key === keyOf(entry.propose)))
const answerOf = (round, entry, more) => ({ round, note: plain(entry.note), key: keyOf(entry.propose), ...more })

// Save: keeps what was asked, only while it is asked. from says where a rule came from.
export function acceptAsk(labDir, round, entry, from) {
  if (askOf(labDir, round, entry)?.state !== 'open') throw new BrandRefusal('This was answered already. Reload the page.')
  const { rule, values } = entry.propose
  if (rule) return void saveRule(labDir, { words: rule, from, say: entry.say, check: entry.check })
  const before = {}
  for (const [name, value] of Object.entries(values)) {
    const old = readBrand(labDir).values[name] ?? null
    if (old === value) continue
    before[name] = old
    setValue(labDir, name, value)
  }
  writeAnswers(labDir, [...others(labDir, round, entry), answerOf(round, entry, { answer: 'saved', before })])
}

// Not this time.
export function refuseAsk(labDir, round, entry) {
  if (askOf(labDir, round, entry)?.state !== 'open') throw new BrandRefusal('This was answered already. Reload the page.')
  writeAnswers(labDir, [...others(labDir, round, entry), answerOf(round, entry, { answer: 'no' })])
}

// Undo of either answer: it is asked again, and a kept value goes back to what it was.
export function undoAsk(labDir, round, entry) {
  const mine = entry.propose && readAnswers(labDir).find(item => item.round === round && item.note === plain(entry.note) && item.key === keyOf(entry.propose))
  if (!mine) throw new BrandRefusal('There is nothing to undo here. Reload the page.')
  for (const [name, old] of Object.entries(mine.before ?? {})) setValue(labDir, name, old)
  writeAnswers(labDir, others(labDir, round, entry))
}
