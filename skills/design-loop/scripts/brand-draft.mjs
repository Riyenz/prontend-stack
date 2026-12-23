import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { brandRoot, FIELDS, parseBrand, pieceOf, sayPairs } from './brand-file.mjs'

// A first brand file from a repo's past pieces, as a draft: the values its briefs share, the words they
// spell for the voice, and the notes the owner gave more than once, in their own words. It guesses at
// nothing: a value the pieces disagree on takes the one most of them have, and the others are named in a
// comment beside it for the owner to choose from.

const LABS = ['.storyboard', '.blockout', '.design-lab']
// Notes that say what to do with one spot of one frame, or that the studio wrote, are no rules.
const STUDIO_WORDS = /^(?:Transition into shot|Approve this shot|Edited here|Ratio:|Use headline|Use the headline)/i
const COMMON = new Set('the a an is are be was it its this that these those of in on at to for with and or we you i they our your have has can could should would will need needs make please want just also so there here all some more less too very when what then than like as not no dont don\'t do does did from into but if'.split(' '))

// What makes no rule alone: a note that points at a spot or at another note, « same as this one », « no
// voice here »; one that asks or looks at something once; and one longer than a rule is.
const POINTS = /\bsame (?:\w+ )?(?:this|that|here|above|before|one)\b|\b(?:pin|shot|round) \d|\bother one\b|\babove\b|\bhere\b|\b(?:that|these|those) (?:one|ones|screen|shot|scene|part|line)\b|\bthis\b(?! (?:text|word|headline|title|caption|subtitle|logo|price|music|song|voice|colou?r|font)s?\b)/i
const ASKS_ONCE = /\?|\b(?:can|could) you\b|\bwhy (?:is|are|does|do)\b|\blook at\b|^check\b|\bthe (?:whole )?script\b|\bremove\b.*\bin the (?:vo|voice-?over)\b/i
// A rule tells what to do or not to do, which « doesn't make sense for the readers » does not.
const TELLS = /\b(?:no|not|never|always|only|don't|dont|without|remove|avoid|should|must|needs?|keep|use|make(?! sense)|add|put|show|say|start|end|all|every)\b/i
const MAX_WORDS = 25
// A note with this many words in a row from a script is about that line.
const QUOTE_WORDS = 4

const flat = text => text.replace(/\s+/g, ' ').trim()

// The pieces of the repo's main checkout, oldest first by their brief: { dir, piece, brief }.
export function pastPieces(root) {
  return LABS.flatMap((lab) => {
    const folder = join(root, lab)
    if (!existsSync(folder)) return []
    return readdirSync(folder).map(name => join(folder, name)).filter(dir => existsSync(join(dir, 'brief.md')))
  }).map(dir => ({ dir, piece: pieceOf(dir), brief: readFileSync(join(dir, 'brief.md'), 'utf8'), at: statSync(join(dir, 'brief.md')).mtimeMs })).sort((a, b) => a.at - b.at)
}

// The owner's notes of one piece, from the messages the studio sent, in notes/<time>.md: [{ text, date,
// from }]. Each is a pin's words or the general note, without the lines the studio adds under it.
export function notesOf({ dir, piece }) {
  const folder = join(dir, 'notes')
  if (!existsSync(folder)) return []
  return readdirSync(folder).filter(file => /^\d{4}-\d{2}-\d{2}T.*\.md$/.test(file)).sort().flatMap((file) => {
    const lines = readFileSync(join(folder, file), 'utf8').split('\n')
    const round = /^Round:\s*([\w-]+)/m.exec(lines.join('\n'))?.[1]
    const notes = []
    let open = null
    let general = false
    for (const line of lines) {
      if (/^## General note/i.test(line)) {
        general = true
        open = { pin: null, words: [] }
        notes.push(open)
        continue
      }
      if (/^(?:#|Next:|Reference images?\b)/.test(line)) {
        general = false
        open = null
        continue
      }
      const pin = /^- Pin (\d+)[^:]*:\s*(.*)$/.exec(line)
      if (pin) {
        open = { pin: pin[1], words: [pin[2].replace(/^Shot \d+ · \S+ at [\d.]+ s · .*?\(at x \d+, y \d+\):\s*/, '')] }
        notes.push(open)
      }
      // What the studio adds under a pin is indented and named, "Region: #super", "Field: "vo"".
      else if (open && !general && (!line.startsWith('  ') || /^\s+[A-Z][\w ]{2,24}(?: \d+)?:\s/.test(line))) open = null
      else open?.words.push(line)
    }
    const date = file.slice(0, 10)
    return notes.map(({ pin, words }) => ({ text: flat(words.join(' ')), date, piece, from: [piece, round?.replace('-', ' '), pin && `pin ${pin}`].filter(Boolean).join(', ') })).filter(note => note.text && !STUDIO_WORDS.test(note.text))
  })
}

const plainWords = text => String(text).toLowerCase().replace(/’/g, '\'').match(/[\p{L}\p{N}']+/gu) ?? []

// The lines of a piece's scripts, every round's: what is said and what shows, each as " its words ".
function scriptLines(dir) {
  const rounds = readdirSync(dir, { withFileTypes: true }).filter(item => item.isDirectory() && /^(?:concepts|round-\d+)$/.test(item.name))
  const lines = new Set()
  for (const { name } of rounds) {
    for (const file of readdirSync(join(dir, name)).filter(item => item.endsWith('.board.json'))) {
      let shots = []
      try { shots = JSON.parse(readFileSync(join(dir, name, file), 'utf8')).shots }
      catch {}
      for (const shot of Array.isArray(shots) ? shots : []) for (const text of [shot?.vo, shot?.super, shot?.caption]) if (typeof text === 'string') lines.add(` ${plainWords(text).join(' ')} `)
    }
  }
  return [...lines]
}

const quotes = (text, script) => {
  const words = plainWords(text)
  return words.some((_, at) => at + QUOTE_WORDS <= words.length && script.some(line => line.includes(` ${words.slice(at, at + QUOTE_WORDS).join(' ')} `)))
}

// Whether a note reads as a rule with nothing beside it. spoken is what the voice's words already say, and
// script the lines of every piece's scripts.
function standsAlone(note, { spoken, script }) {
  const words = plainWords(note.text).join(' ')
  return TELLS.test(note.text) && !POINTS.test(note.text) && !ASKS_ONCE.test(note.text) && words.split(' ').length <= MAX_WORDS && !quotes(note.text, script) && !spoken.some(said => ` ${words} `.includes(` ${said} `))
}

const keyWords = text => new Set((text.toLowerCase().replace(/’/g, '\'').match(/[\p{L}\p{N}']+/gu) ?? []).map(word => word.replace(/(?<=.{3})s$/, '')).filter(word => word.length > 1 && !COMMON.has(word)))

function alike(one, two) {
  const shared = [...one].filter(word => two.has(word)).length
  return shared >= 2 && shared / Math.min(one.size, two.size) >= 0.6
}

// The notes given more than once, as rules: of each group the newest that stands alone, and no rule when
// none does. Most repeated first.
export function repeatedNotes(notes, { spoken = [], script = [] } = {}) {
  const groups = []
  for (const note of notes) {
    const words = keyWords(note.text)
    if (words.size < 2) continue
    const group = groups.find(item => item.some(other => alike(other.words, words)))
    if (group) group.push({ ...note, words })
    else groups.push([{ ...note, words }])
  }
  return groups.filter(group => new Set(group.map(note => note.from)).size > 1)
    .map(group => ({ newest: group.filter(note => standsAlone(note, { spoken, script })).reduce((last, note) => (last && note.date < last.date ? last : note), null), times: group.length, pieces: new Set(group.map(note => note.piece)).size }))
    .filter(group => group.newest)
    .sort((a, b) => b.pieces - a.pieces || b.times - a.times)
}

// The draft's text, and what it was made from: { text, pieces, notes }.
export function draftBrand(labDir) {
  const pieces = pastPieces(brandRoot(labDir))
  const notes = pieces.flatMap(notesOf)
  const read = pieces.map(piece => ({ ...piece, values: parseBrand(piece.brief).values, say: sayPairs(piece.brief) }))
  const lines = []
  const said = new Map()
  for (const { piece, say } of read) {
    for (const { word, spoken } of say) said.set(word.toLowerCase(), [...(said.get(word.toLowerCase()) ?? []), { word, value: spoken, piece }])
  }
  // The value most pieces have, the newest of them on a tie, then the others.
  const choose = (found) => {
    const counts = new Map()
    found.forEach(({ value, piece }, at) => {
      const seen = counts.get(value) ?? { pieces: [] }
      counts.set(value, { value, pieces: [...seen.pieces, piece], at })
    })
    return [...counts.values()].sort((a, b) => b.pieces.length - a.pieces.length || b.at - a.at)
  }
  const others = list => list.map(({ value, pieces: from }) => `  ${value.replace(/--+>?/g, '-')}  (${from.join(', ')})`)
  if (said.size) {
    lines.push('Say as:')
    const unsure = []
    for (const found of said.values()) {
      const [best, ...rest] = choose(found)
      lines.push(`- ${found.at(-1).word}: ${best.value}`)
      if (rest.length) unsure.push(`${found.at(-1).word} was also said:`, ...others(rest))
    }
    lines.push('', ...(unsure.length ? ['<!--', ...unsure, '-->', ''] : []))
  }
  for (const { name } of FIELDS) {
    const found = read.filter(piece => piece.values[name]).map(piece => ({ value: piece.values[name], piece: piece.piece }))
    if (!found.length) continue
    const [best, ...rest] = choose(found)
    lines.push(`${name}: ${best.value}`, '')
    if (rest.length) lines.push('<!--', `${name}, in other pieces:`, ...others(rest), '-->', '')
  }
  const rules = repeatedNotes(notes, { spoken: read.flatMap(({ say }) => say.map(pair => plainWords(pair.spoken).join(' '))), script: pieces.flatMap(piece => scriptLines(piece.dir)) })
  // The oldest day first: a new rule goes at the end.
  const listed = [...rules].sort((a, b) => a.newest.date.localeCompare(b.newest.date)).map(({ newest }) => `- ${newest.text} (${newest.date}, ${newest.from.replace(/[()]/g, '')})`)
  const text = `# Brand, a draft

<!-- draft
Made from ${pieces.length} past ${pieces.length === 1 ? 'piece' : 'pieces'} and ${notes.length} ${notes.length === 1 ? 'note' : 'notes'}. Nothing reads it yet. Look it over: change a value, take out a rule
that was only for one piece, write one plainer. Then tell your agent it is right.
-->

What is the same in every video, image and screen of this project. Edit it as you like: a piece's own
brief wins over it, and where two rules disagree the newer one wins.

${lines.join('\n')}${lines.length ? '\n' : ''}## Rules

${listed.join('\n')}${listed.length ? '\n' : ''}`
  return { text, pieces: pieces.length, notes: notes.length, rules }
}
