import { join } from 'node:path'
import { brandFile, BrandRefusal, editRule, pieceOf, readBrand, removeRule, restoreRule, saveRule } from './brand-file.mjs'
import { readChanges } from './changes.mjs'

// What the studio server answers a round's page about the owner's rules, for « Always do this » beside a
// note and « Your rules ». The page sends { action, round, ... }, and only a press sends one:
//   list                          the rules, and which of the round's notes are saved
//   save { index, note }          saves a note of the round's changes.json, by its place and its words
//   undo { id }                   takes a saved note's rule out again, and brings back the rules it replaced
//   edit { id, words, spoken }    changes a rule
//   remove { id }                 takes one out; removed is what restore puts back
//   restore { rule }
// Each answers { rules, saved }: rules newest first, and saved a rule's id by the place of its note.

const ACTIONS = {
  list: () => ({}),
  save(lab, { round, index, note }) {
    const entry = notesOf(lab, round)[index]
    if (!entry || entry.note !== note) throw new BrandRefusal('This round was built again. Reload the page.')
    if (entry.status !== 'applied') throw new BrandRefusal('Only a note that was applied can be saved.')
    saveRule(lab.dir, { words: entry.note, from: sourceOf(lab, round, entry), say: entry.say, check: entry.check })
    return {}
  },
  undo(lab, { id }) {
    removeRule(lab.dir, String(id), { undo: true })
    return {}
  },
  edit(lab, { id, words, spoken }) {
    editRule(lab.dir, String(id), { words, spoken })
    return {}
  },
  remove: (lab, { id }) => ({ removed: removeRule(lab.dir, String(id)) }),
  restore(lab, { rule }) {
    restoreRule(lab.dir, String(rule))
    return {}
  },
}

const roundOf = (lab, round) => readChanges(join(lab.dir, round)).changes
const notesOf = (lab, round) => roundOf(lab, round)?.notes ?? []

// "storyboard/spring, round 4, pin 2": the piece, the round the note was on, and the note.
function sourceOf(lab, round, entry) {
  const place = Number.isInteger(entry.pin) ? `pin ${entry.pin}` : entry.pin === 'general' ? 'general note' : 'from chat'
  return `${pieceOf(lab.dir)}, ${(roundOf(lab, round).from ?? round).replace('-', ' ')}, ${place}`
}

const plain = text => text.toLowerCase().replace(/\s+/g, ' ').replace(/[.!…]+$/, '').trim()

// The rule a note is saved as: the one that came from its pin, whatever its words are now, or for a note
// with no number, or from another piece, one with the same words.
function savedAs(lab, round, entry, rules) {
  const from = sourceOf(lab, round, entry)
  return rules.find(rule => (Number.isInteger(entry.pin) && rule.from === from) || plain(rule.text) === plain(entry.note))?.id
}

// The answer to a request: { status, answer }.
export function brandAnswer(lab, ask) {
  if (!Object.hasOwn(ACTIONS, ask?.action ?? '')) return { status: 400, answer: { error: 'bad request' } }
  try {
    const more = ACTIONS[ask.action](lab, ask)
    const { rules } = readBrand(lab.dir)
    const saved = {}
    notesOf(lab, ask.round).forEach((entry, index) => {
      const id = savedAs(lab, ask.round, entry, rules)
      if (id) saved[index] = id
    })
    return { status: 200, answer: { file: brandFile(lab.dir), rules: rules.map(shown), saved, ...more } }
  }
  catch (error) {
    if (!(error instanceof BrandRefusal)) throw error
    return { status: 409, answer: { error: error.message } }
  }
}

// A rule as the page shows it: the rules it replaced by their words alone, and checked when code tests it.
const shown = ({ id, text, date, from, say, check, replaced }) => ({ id, text, date, from, say, checked: Boolean(check && check !== 'none'), replaced: replaced.map(line => line.replace(/\s*\(\d{4}-\d{2}-\d{2}.*$/, '').replace(/\s*\[(?:check|say):[^\]]*\]$/, '')) })
