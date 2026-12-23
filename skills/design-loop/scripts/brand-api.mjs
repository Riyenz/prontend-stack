import { join } from 'node:path'
import { acceptAsk, askOf, refuseAsk, undoAsk } from './brand-ask.mjs'
import { brandFile, BrandRefusal, editRule, FIELDS, pieceOf, readBrand, removeRule, restoreRule, saveRule, setValue } from './brand-file.mjs'
import { readChanges } from './changes.mjs'

// What the studio server answers a round's page about the owner's rules, for the question under a note,
// « Always do this » beside one, and « Your rules ». The page sends { action, round, ... }, and only a press
// sends one but list. index and note name an entry of the round's changes.json, by its place and its words:
//   list                          the rules, which of the round's notes are saved, and what to ask
//   accept { index, note }        Save under a question: keeps what the agent proposed
//   refuse { index, note }        Not this time
//   save { index, note }          Always do this: keeps the note's own words
//   undo { index, note }          takes any of the three back; a rule or value it replaced returns
//   edit { id, words, spoken }    changes a rule, or a value, whose id is "value:<name>"
//   remove { id }                 takes one out; removed is what restore puts back
//   restore { rule }
// Each answers { rules, saved, asks }: rules newest first, then the values, saved a rule's id by the place
// of its note, and asks each question by the place of its note, as brand-ask.mjs has it.

const VALUE = 'value:'
const valueName = id => (String(id).startsWith(VALUE) ? FIELDS.find(field => field.name === String(id).slice(VALUE.length))?.name : null)

const ACTIONS = {
  list: () => ({}),
  accept(lab, ask) {
    const entry = entryOf(lab, ask)
    acceptAsk(lab.dir, ask.round, entry, sourceOf(lab, ask.round, entry))
  },
  refuse: (lab, ask) => refuseAsk(lab.dir, ask.round, entryOf(lab, ask)),
  save(lab, ask) {
    const entry = entryOf(lab, ask)
    if (entry.status !== 'applied') throw new BrandRefusal('Only a note that was applied can be saved.')
    if (askOf(lab.dir, ask.round, entry)) throw new BrandRefusal('Answer the question under this note.')
    saveRule(lab.dir, { words: entry.note, from: sourceOf(lab, ask.round, entry), say: entry.say, check: entry.check })
  },
  undo(lab, ask) {
    // A page built before the studio asked names the rule itself.
    if (ask.id) return void removeRule(lab.dir, String(ask.id), { undo: true })
    const entry = entryOf(lab, ask)
    const id = savedAs(lab, ask.round, entry, readBrand(lab.dir).rules)
    if (id) removeRule(lab.dir, id, { undo: true })
    else undoAsk(lab.dir, ask.round, entry)
  },
  edit(lab, { id, words, spoken }) {
    const name = valueName(id)
    if (!name) return void editRule(lab.dir, String(id), { words, spoken })
    if (!String(words ?? '').trim()) throw new BrandRefusal('A value needs words. Remove it instead.')
    setValue(lab.dir, name, String(words).slice(0, 1000))
  },
  remove(lab, { id }) {
    const name = valueName(id)
    if (!name) return { removed: removeRule(lab.dir, String(id)) }
    const value = readBrand(lab.dir).values[name]
    if (!value) throw new BrandRefusal('This value changed in the brand file. Open the list again.')
    setValue(lab.dir, name, null)
    return { removed: `${name}: ${value}` }
  },
  restore(lab, { rule }) {
    const field = FIELDS.find(({ name }) => String(rule).startsWith(`${name}: `))
    if (field) setValue(lab.dir, field.name, String(rule).slice(field.name.length + 2))
    else restoreRule(lab.dir, String(rule))
  },
}

const roundOf = (lab, round) => readChanges(join(lab.dir, round)).changes
const notesOf = (lab, round) => roundOf(lab, round)?.notes ?? []

function entryOf(lab, { round, index, note }) {
  const entry = notesOf(lab, round)[index]
  if (!entry || entry.note !== note) throw new BrandRefusal('This round was built again. Reload the page.')
  return entry
}

// "storyboard/spring, round 4, pin 2": the piece, the round the note was on, and the note.
function sourceOf(lab, round, entry) {
  const place = Number.isInteger(entry.pin) ? `pin ${entry.pin}` : { general: 'general note', pick: 'your pick' }[entry.pin] ?? 'from chat'
  return `${pieceOf(lab.dir)}, ${(roundOf(lab, round).from ?? round).replace('-', ' ')}, ${place}`
}

const plain = text => text.toLowerCase().replace(/\s+/g, ' ').replace(/[.!…]+$/, '').trim()

// The rule a note is saved as: the one that came from its pin, whatever its words are now, or for a note
// with no number, or from another piece, one with the same words, its own or the proposed ones.
function savedAs(lab, round, entry, rules) {
  const from = sourceOf(lab, round, entry)
  const words = [entry.note, entry.propose?.rule].filter(Boolean).map(plain)
  return rules.find(rule => (Number.isInteger(entry.pin) && rule.from === from) || words.includes(plain(rule.text)))?.id
}

// The answer to a request: { status, answer }.
export function brandAnswer(lab, ask) {
  if (!Object.hasOwn(ACTIONS, ask?.action ?? '')) return { status: 400, answer: { error: 'bad request' } }
  try {
    const more = ACTIONS[ask.action](lab, ask) ?? {}
    const brand = readBrand(lab.dir)
    const [saved, asks] = [{}, {}]
    notesOf(lab, ask.round).forEach((entry, index) => {
      const id = savedAs(lab, ask.round, entry, brand.rules)
      const question = id ? null : askOf(lab.dir, ask.round, entry, brand)
      if (id) saved[index] = id
      if (question) asks[index] = question
    })
    const values = Object.entries(brand.values).map(([name, text]) => ({ id: `${VALUE}${name}`, name, text, replaced: [] }))
    return { status: 200, answer: { file: brandFile(lab.dir), rules: [...brand.rules.map(shown), ...values], saved, asks, ...more } }
  }
  catch (error) {
    if (!(error instanceof BrandRefusal)) throw error
    return { status: 409, answer: { error: error.message } }
  }
}

// A rule as the page shows it: the rules it replaced by their words alone, and checked when code tests it.
const shown = ({ id, text, date, from, say, check, replaced }) => ({ id, text, date, from, say, checked: Boolean(check && check !== 'none'), replaced: replaced.map(line => line.replace(/\s*\(\d{4}-\d{2}-\d{2}.*$/, '').replace(/\s*\[(?:check|say):[^\]]*\]$/, '')) })
