import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'

// The brand file, .brand/brand.md in the repo's main checkout: what is the same in every video, image
// and screen, and the owner's rules. One file for the repo, whichever worktree a piece sits in. A piece's
// own brief.md wins over it, and it wins over the skills' defaults.
//
//   Say as:
//   - leafy.app: leafy dot app
//
//   Brand colours: emerald #2f9e44
//
//   ## Rules
//   - No text at the top, the subtitles say it. (2026-03-02, storyboard/spring, round 4, pin 2) [check: no-headline]
//     - replaced: Put the headline at the top. (2026-01-10, storyboard/launch, round 2, pin 1)
//
// A rule is a list item under Rules: the owner's words, then the day and the piece they came from, both
// optional in a line written by hand, then what code does with it, [check: <id>], a check of the
// storyboard's checks.mjs, or [say: <word> = <spoken>], how the voice says a word. The line under it
// holds the older rule it replaced, for Undo. The folder is made with a .gitignore that ignores it all;
// the owner deletes that to commit the file.
export const BRAND_DIR = '.brand'
export const BRAND_FILE = 'brand.md'
export const DRAFT_FILE = 'brand.draft.md'
const LAB_ROOTS = { '.storyboard': 'storyboard', '.blockout': 'blockout', '.design-lab': 'design-loop' }
const MAX_RULE = 600

// The values the brand file may hold, each with its line in a brief.md, and ask, the question the studio
// asks before it keeps one.
export const FIELDS = [
  { name: 'Brand colours', own: 'brand\\s+colou?rs?', as: ['Brand colours', 'Colours'], ask: 'Use these colours every time?' },
  { name: 'Display font', ask: 'Use this font every time?' },
  { name: 'Logo', ask: 'Use this logo every time?' },
  { name: 'People look', ask: 'Use this look for people every time?' },
  { name: 'Places look', ask: 'Use this look for places every time?' },
  { name: 'Voice', ask: 'Use this voice for every video?' },
  { name: 'Voice name', ask: 'Use this voice for every video?' },
  { name: 'Music recipe', ask: 'Use this music style for every video?' },
  { name: 'Price', ask: 'Write the price this way every time?' },
]

const HEAD = `# Brand

What is the same in every video, image and screen of this project. Edit it as you like: a piece's own
brief wins over it, and where two rules disagree the newer one wins.

## Rules
`

// The lines at the top of a draft, which go once the owner accepts it.
export const DRAFT_NOTE = /<!-- draft\n[\s\S]*?-->\n*/

const flat = text => String(text ?? '').replace(/\s+/g, ' ').trim()
const read = file => (existsSync(file) ? readFileSync(file, 'utf8') : '')
const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// ---- Where it is

// The folder a lab's repo root is, as its rounds name it: the one that holds .storyboard, .blockout or
// .design-lab.
const projectOf = labDir => (LAB_ROOTS[basename(dirname(labDir))] ? dirname(dirname(labDir)) : dirname(labDir))

// The main checkout of the repo a folder is in, from any of its worktrees; the folder itself when it is
// in no repo. A worktree's .git is a file that names its git folder, whose commondir names the main one.
export function mainCheckout(folder) {
  for (let dir = resolve(folder); ; dir = dirname(dir)) {
    const git = join(dir, '.git')
    if (existsSync(git)) {
      if (statSync(git).isDirectory()) return dir
      const own = resolve(dir, /^gitdir:\s*(.+)$/m.exec(readFileSync(git, 'utf8'))?.[1].trim() ?? '.git')
      // No commondir: a submodule, a checkout of its own.
      if (!existsSync(join(own, 'commondir'))) return dir
      const common = resolve(own, readFileSync(join(own, 'commondir'), 'utf8').trim())
      // A bare repo has no main checkout: its worktrees share the folder that holds .bare, else the repo.
      return basename(common).startsWith('.') ? dirname(common) : common
    }
    if (dir === dirname(dir)) return resolve(folder)
  }
}

export const brandRoot = labDir => mainCheckout(projectOf(resolve(labDir)))
export const brandFile = labDir => join(brandRoot(labDir), BRAND_DIR, BRAND_FILE)

// "storyboard/spring", the piece a lab is, as a rule names where it came from.
export function pieceOf(labDir) {
  const kind = LAB_ROOTS[basename(dirname(resolve(labDir)))]
  return kind ? `${kind}/${basename(labDir)}` : basename(labDir)
}

// ---- Reading

const RULES_HEAD = /^#{1,6}\s*rules\b/i
const ITEM = /^[-*+]\s+(.*)$/
const REPLACED = /^\s+[-*+]\s+replaced:\s*(.+)$/i
const DATED = /\s*\((\d{4}-\d{2}-\d{2})(?:,\s*([^()]*))?\)$/
const TAG = /\s*\[(check|say):\s*([^\]]+)\]$/i

// The parts of a rule's line, after its dash.
function readRule(line) {
  let text = flat(line)
  let check = null
  let say = null
  const tag = TAG.exec(text)
  if (tag) {
    text = text.slice(0, tag.index)
    const pair = /^(.+?)\s*=\s*(.+)$/.exec(tag[2].trim())
    if (tag[1].toLowerCase() === 'check') check = tag[2].trim()
    else if (pair) say = { word: pair[1], spoken: pair[2] }
  }
  const dated = DATED.exec(text)
  if (dated) text = text.slice(0, dated.index)
  return { text, date: dated?.[1] ?? null, from: dated?.[2]?.trim() || null, say, check: say ? null : check ?? checkFor(text) }
}

// The rules of a brand file's text, in the order they stand, each { id, text, date, from, say, check,
// replaced, start, end }: replaced the lines of the older rules it took the place of, and start and end
// the lines it takes up.
function rulesIn(text) {
  const lines = text.split('\n')
  const head = lines.findIndex(line => RULES_HEAD.test(line))
  const rules = []
  if (head < 0) return rules
  let open = null
  for (let at = head + 1; at < lines.length && !/^#{1,6}\s/.test(lines[at]); at++) {
    const item = ITEM.exec(lines[at])?.[1]
    if (item?.trim()) {
      open = { line: item, replaced: [], start: at, end: at + 1 }
      rules.push(open)
    }
    else if (!lines[at].trim()) open = null
    else if (open) {
      const older = REPLACED.exec(lines[at])?.[1]
      if (older) open.replaced.push(older.trim())
      else open.line += ` ${lines[at].trim()}`
      open.end = at + 1
    }
  }
  return rules.map(({ line, replaced, start, end }) => ({ id: createHash('sha256').update(flat(line)).digest('hex').slice(0, 12), ...readRule(line), replaced, start, end }))
}

// Newest first, by day, then by place in the file, as new rules go at the end. One written by hand with
// no day is as new as the one above it.
function newestFirst(rules) {
  let day = ''
  const placed = rules.map((rule, at) => ({ rule, at, day: (day = rule.date ?? day) }))
  return placed.sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at).map(({ rule }) => rule)
}

// A line that opens with a name of its own, "Voiceover: yes", "Subject Pot: a clay pot", "Owner's rule
// (May 2): ..." or "Say 9:15 AM: nine fifteen": up to 4 words with a capital first, then a colon and a
// space. A colon in wrapped prose, "at this pace: slow", names nothing.
const NAMED = /^[\s>*_-]*(?:[Ss]ay\s+\S.*?|\p{Lu}[^\s:]*(?: [^\s:(]+){0,3}(?: ?\([^)]*\))?)[*_]*\s*:[*_]*(?:\s|$)/u

// Whether a line ends the value above it in a brief: a blank line, a heading, a list item, or a line with
// a name of its own.
export const endsValue = line => !line.trim() || /^\s*(?:[-*+]\s|#)/.test(line) || NAMED.test(line)

// Where a value stands, { start, end, found }: found its lines, from its "Name:" line, whose own words come
// first, to the line that ends it. name is a pattern. A name with nothing after it states nothing, so a
// later line of that name counts. null with none.
function findValue(text, name) {
  const pattern = new RegExp(`^[\\s>*_-]*${name}[*_]*\\s*:[*_]*\\s*(.*)$`, 'i')
  const lines = text.split('\n')
  for (const [at, line] of lines.entries()) {
    const own = pattern.exec(line)
    if (!own) continue
    const rest = lines.slice(at + 1)
    const end = rest.findIndex(endsValue)
    const found = [own[1], ...(end < 0 ? rest : rest.slice(0, end))].map(part => part.trim()).filter(Boolean)
    if (found.length) return { start: at, end: end < 0 ? lines.length : at + 1 + end, found }
  }
  return null
}

// A value as one line of text, and its first line alone, for a value that is never longer; null with none.
export const valueOf = (text, name) => flat(findValue(text, name)?.found.join(' ')) || null
export const firstLineOf = (text, name) => findValue(text, name)?.found[0] ?? null

// The words a "Say as:" list, or "Say <word>: <spoken>" lines, give the voice: [{ word, spoken }]. The
// list runs under its line, one a row, "- leafy.app: leafy dot app" or "- $3.99 → three ninety-nine".
// Only the voice reads them; the script keeps the word. A colon with a digit right after it is part of
// the word, as in 9:15 AM.
export function sayPairs(text) {
  const lines = text.split('\n')
  const pairs = [...text.matchAll(/^[ \t>*_-]*say[ \t]+(?!as[*_]*\s*:)(.+?)[*_]*[ \t]*:[*_]*(?:[ \t]+|(?!\d))(\S.*)$/gim)].map(([, word, spoken]) => ({ word: word.trim(), spoken: spoken.trim() }))
  const start = lines.findIndex(line => /^[\s>*_-]*say as[*_]*\s*:[*_]*\s*$/i.test(line))
  if (start < 0) return pairs
  let found = false
  for (const line of lines.slice(start + 1)) {
    const item = /^\s*[-*+]\s+(.+)$/.exec(line)
    if (!item) {
      if (line.trim() || found) break
      continue
    }
    found = true
    const pair = /^`?(.+?)`?\s*(?::\s|→|=)\s*(.+)$/.exec(item[1].trim())
    if (pair) pairs.push({ word: pair[1].trim(), spoken: pair[2].trim() })
  }
  return pairs
}

const sameWord = (a, b) => a.toLowerCase() === b.toLowerCase()
const onePerWord = pairs => pairs.filter((pair, at) => pairs.findIndex(other => sameWord(other.word, pair.word)) === at)

// What a brand file's text says: { values, say, rules }, values by field name, say one pair a word, a
// rule's before the list's as it is the newer, and rules newest first. Comments are the owner's notes.
export function parseBrand(source) {
  const rules = newestFirst(rulesIn(source))
  const lines = source.replace(/<!--[\s\S]*?-->/g, '').split('\n')
  const head = lines.findIndex(line => RULES_HEAD.test(line))
  const top = (head < 0 ? lines : lines.slice(0, head)).join('\n')
  const values = {}
  for (const { name, own } of FIELDS) {
    const value = valueOf(top, own ?? name)
    if (value) values[name] = value
  }
  return { values, say: onePerWord([...rules.filter(rule => rule.say).map(rule => rule.say), ...sayPairs(top)]), rules }
}

export function readBrand(labDir) {
  const file = brandFile(labDir)
  return { file, exists: existsSync(file), ...parseBrand(read(file)) }
}

const statesOwn = (brief, { name, own, as }) => [own, ...(as ?? [name])].filter(Boolean).some(label => valueOf(brief, label))

// A piece's brief as the scripts read it: brief.md, then each value it does not state from the brand
// file, so a value nobody copied is never lost. The readers take the first line of a name, so the
// brief's own wins. '' with no brief.md.
export function briefText(labDir) {
  const own = read(join(labDir, 'brief.md'))
  if (!own) return ''
  const { values } = readBrand(labDir)
  const lines = FIELDS.filter(field => values[field.name] && !statesOwn(own, field)).flatMap(({ name, as }) => (as ?? [name]).map(label => `${label}: ${values[name]}`))
  return lines.length ? `${own}\n\n${lines.join('\n\n')}\n` : own
}

// How the voice says each word in a piece: its brief's words, then the brand file's others. A brand word
// that holds one of the brief's, as leafy.app holds leafy, goes first, or the shorter would break it up.
// heard is the lines a voice-over already says, as the voice read them: a word it reads as written was
// made before the brand file had it, and stays, as another reading would call for another paid take.
// earlier lists those.
export function sayFor(labDir, heard = []) {
  const own = sayPairs(read(join(labDir, 'brief.md')))
  const others = readBrand(labDir).say.filter(pair => !own.some(mine => sameWord(mine.word, pair.word))).sort((a, b) => b.word.length - a.word.length)
  const asWritten = ({ word, spoken }) => heard.some(line => !line.includes(spoken) && new RegExp(`(?<![\\w-])${escaped(word)}(?![\\w-])`).test(line))
  const added = others.filter(pair => !asWritten(pair))
  const holdsOwn = pair => own.some(mine => pair.word.includes(mine.word))
  return { say: [...added.filter(holdsOwn), ...own, ...added.filter(pair => !holdsOwn(pair))], added, earlier: others.filter(asWritten) }
}

// ---- The rules at a build

// The rules a piece keeps, newest first: all but those its brief leaves out with a "Skip rule: <words>"
// line, the first words of the rule being enough.
export function rulesFor(labDir) {
  const skips = [...read(join(labDir, 'brief.md')).matchAll(/^[\s>*_-]*skip rule[*_]*\s*:[*_]*\s*(.+)$/gim)].map(([, words]) => normal(words)).filter(Boolean)
  const { rules } = readBrand(labDir)
  const skipped = rule => skips.some(words => normal(rule.text).startsWith(words))
  return { rules: rules.filter(rule => !skipped(rule)), skipped: rules.filter(skipped) }
}

const quoted = rule => `“${rule.text}”`
const source = rule => [rule.date, rule.from].filter(Boolean).join(', ')

// What a build prints about the brand file: which values came from it, and the rules no check tests, for
// the agent to go through before the user sees the round. tested says whether a check of this kind of
// round tests a rule. [] with no brand file.
export function brandLines(labDir, { tested = () => false, say = null } = {}) {
  const brand = readBrand(labDir)
  if (!brand.exists) return []
  const brief = read(join(labDir, 'brief.md'))
  const names = FIELDS.filter(field => brand.values[field.name] && !statesOwn(brief, field)).map(field => field.name)
  const words = say ?? sayFor(labDir)
  if (words.added.length) names.push(`how to say ${words.added.map(pair => pair.word).join(', ')}`)
  const lines = []
  if (names.length) lines.push(`brand: from the brand file, as brief.md does not state them: ${names.join('; ')}  (${shownPath(brand.file)})`)
  for (const { word, spoken } of words.earlier) lines.push(`brand: the voice-over made here says "${word}" as written; the brand file says it "${spoken}". To use that, add "Say ${word}: ${spoken}" to brief.md, which calls for a new take`)
  const { rules, skipped } = rulesFor(labDir)
  const coded = rules.filter(rule => rule.say || tested(rule))
  const list = rules.filter(rule => !coded.includes(rule))
  if (list.length) {
    lines.push(`rules: go through ${list.length === 1 ? 'this rule' : `these ${list.length} rules`} of the user's before they see the round. Where two disagree, the one higher up is newer and wins`)
    list.forEach((rule, at) => lines.push(`  ${at + 1}. ${rule.text}${source(rule) ? `  (${source(rule)})` : ''}`))
  }
  for (const rule of coded.filter(item => !item.say)) lines.push(`rules: tested by check ${rule.check}: ${quoted(rule)}`)
  for (const rule of skipped) lines.push(`rules: left out here by brief.md's Skip rule: ${quoted(rule)}`)
  return lines
}

const shownPath = file => (relative(process.cwd(), file).startsWith('..') ? file : relative(process.cwd(), file))

// ---- What a rule means to code

const NO = 'no|not|never|without|remove|drop|hide|skip|delete|avoid|stop|don\'?t|dont'
const HEADLINE = 'text|texts|words|super|supers|headline|headlines|title|titles'
const NO_HEADLINE = new RegExp(`\\b(?:${NO})\\b(?:\\W+\\w+){0,2}?\\W+(?:${HEADLINE})\\b`)
const NEVER_WORDS = new RegExp(`\\b(?:${NO})\\b[^“"]{0,40}\\b(?:say|saying|use|write|show|word|words)\\b[^“"]{0,20}[“"]([^”"]+)[”"]`)

// The check that tests a rule in the owner's words, or null. Only what it can be sure of: a rule it does
// not know is printed for the agent, who can add [check: <id>] to its line.
export function checkFor(text) {
  const said = String(text).toLowerCase().replace(/’/g, '\'')
  if (NEVER_WORDS.test(said)) return 'never-words'
  if (NO_HEADLINE.test(said) && (/\btop\b/.test(said) || /\bsubtitles?\b/.test(said)) && !/\b(?:instead|middle|cent(?:re|er)|lower|move)\b/.test(said)) return 'no-headline'
  if (/\bprice\b/.test(said) && /\b(?:once|twice|repeat|again)\b/.test(said)) return 'price-twice'
  return null
}

// The words a rule asks never to say or show, as « Never say “cheap” » has them; null with none.
export const neverWords = text => NEVER_WORDS.exec(String(text).toLowerCase().replace(/’/g, '\''))?.[1].replace(/[.,!?]+$/, '').trim() || null

const normal = text => flat(text).toLowerCase().replace(/’/g, '\'').replace(/[.!…]+$/, '')

const STOP = new Set('a an the is are be was it its this that these those of in on at to for with and or we you i they our your my their have has had do does did can could should would must please make sure need needs always just also so there here all any every each already want use using put keep stay show shown say as fine ok okay again allowed'.split(' '))
const SAME = { text: 'headline', word: 'headline', super: 'headline', title: 'headline', color: 'colour', video: 'film', reel: 'film', beginning: 'start', centre: 'middle', center: 'middle', song: 'music', bigger: 'big', smaller: 'small', louder: 'loud', quieter: 'quiet', faster: 'fast', slower: 'slow', longer: 'long', shorter: 'short', voiceover: 'voice', vo: 'voice', narrator: 'voice' }
const OPPOSITE = [['top', 'bottom'], ['big', 'small'], ['loud', 'quiet'], ['fast', 'slow'], ['light', 'dark'], ['male', 'female'], ['man', 'woman'], ['long', 'short'], ['first', 'last'], ['left', 'right'], ['start', 'end']]
const NEGATIVE = new RegExp(`\\b(?:${NO})\\b`)
const stem = word => word.replace(/(?<=.{3})s$/, '')

// A rule as its clauses, each what it is about, its words with their plurals and synonyms folded, and
// whether it says no. A reason, from because or as we, is no part of what it asks.
function clauses(text) {
  return normal(text).replace(/\b(?:because|since|as (?:we|it|the|they|you)|so that)\b.*$/, '').split(/[.,;:!?]|\bbut\b/).map((clause) => {
    const words = (clause.match(/[\p{L}\p{N}']+/gu) ?? []).filter(word => !new RegExp(`^(?:${NO})$`).test(word) && !STOP.has(word)).map(word => SAME[stem(word)] ?? stem(word))
    return { words: new Set(words), no: NEGATIVE.test(clause) }
  }).filter(clause => clause.words.size)
}

// Whether two rules disagree, as far as words show it: two clauses about the same thing where one says
// no, or one says the opposite, such as top and bottom, or another number. Close calls are left to the
// agent, who reads the list newest first: a rule is only replaced when this is sure.
export function disagree(one, two) {
  if (one.say && two.say && sameWord(one.say.word, two.say.word)) return one.say.spoken !== two.say.spoken
  if (one.say || two.say) return false
  return clauses(one.text).some(a => clauses(two.text).some((b) => {
    const pair = OPPOSITE.find(([x, y]) => (a.words.has(x) && b.words.has(y)) || (a.words.has(y) && b.words.has(x)))
    const isNumber = word => /^\d+$/.test(word)
    const numbers = [a, b].map(clause => [...clause.words].filter(isNumber).join(' '))
    const about = [a, b].map(clause => [...clause.words].filter(word => !pair?.includes(word) && !isNumber(word)))
    const shared = about[0].filter(word => about[1].includes(word)).length
    if (!shared || shared / new Set(about.flat()).size < 0.6) return false
    const opposite = Boolean(pair) || (numbers[0] !== '' && numbers[1] !== '' && numbers[0] !== numbers[1])
    return opposite !== (a.no !== b.no)
  }))
}

// Whether a rule's words point at a spot or at another note, « same as this one », « no voice here », so
// they say nothing alone.
const POINTS = /\bsame (?:\w+ )?(?:this|that|here|above|before|one)\b|\b(?:pin|shot|round) \d|\bother one\b|\babove\b|\bhere\b|\b(?:that|these|those) (?:one|ones|screen|shot|scene|part|line)\b|\bthis\b(?! (?:text|word|headline|title|caption|subtitle|logo|price|music|song|voice|colou?r|font)s?\b)/i
export const pointsAway = text => POINTS.test(text)

// ---- Writing. Each change reads the file anew and swaps in the new text whole, keeping every line it is
// not about as the owner wrote it.

export class BrandRefusal extends Error {}

function write(file, text) {
  if (!existsSync(dirname(file))) {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(join(dirname(file), '.gitignore'), '*\n')
  }
  const temp = `${file}.${process.pid}.tmp`
  writeFileSync(temp, text)
  renameSync(temp, file)
}

// Brackets that would read as the day or a tag at the end of the line go to the owner's words as plain ones.
const plainWords = words => flat(words).slice(0, MAX_RULE).replace(TAG, '').replace(DATED, '').trim()

function lineOf({ text, date, from, check, say }) {
  const tag = say ? ` [say: ${say.word} = ${say.spoken}]` : check && check !== checkFor(text) ? ` [check: ${check}]` : ''
  return `${text}${date ? ` (${[date, from].filter(Boolean).join(', ')})` : ''}${tag}`
}

const blockOf = (line, replaced) => [`- ${line}`, ...replaced.map(older => `  - replaced: ${older}`)]

// Puts blocks of lines at the end of the Rules, made when the text has none.
function append(text, blocks) {
  const lines = (text || HEAD).replace(/\s*$/, '\n').split('\n')
  if (!lines.some(line => RULES_HEAD.test(line))) lines.splice(-1, 0, '', '## Rules', '')
  const last = rulesIn(lines.join('\n')).at(-1)
  const head = lines.findIndex(line => RULES_HEAD.test(line))
  if (last) lines.splice(last.end, 0, ...blocks.flat())
  else lines.splice(head + 1, lines[head + 1]?.trim() ? 0 : 1, '', ...blocks.flat(), ...(lines.slice(head + 1).some(line => line.trim()) ? [''] : []))
  return lines.join('\n')
}

function without(text, rules) {
  const gone = new Set(rules.flatMap(rule => Array.from({ length: rule.end - rule.start }, (_, at) => rule.start + at)))
  return text.split('\n').filter((_, at) => !gone.has(at)).join('\n')
}

function find(text, id) {
  const rule = rulesIn(text).find(item => item.id === id)
  if (!rule) throw new BrandRefusal('This rule changed in the brand file. Open the list again.')
  return rule
}

const today = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

// The rules of a brand file a new one would take the place of.
export const conflictsOf = ({ rules }, rule) => rules.filter(item => disagree(rule, item))

// Saves the owner's words as a rule: { rule, replaced }, replaced the older rules it disagrees with,
// which it takes the place of. The same words again change nothing.
export function saveRule(labDir, { words, from = pieceOf(labDir), say = null, check = null, date = today() }) {
  const file = brandFile(labDir)
  const before = read(file)
  const text = plainWords(words)
  if (!text) throw new BrandRefusal('A rule needs words.')
  const rules = rulesIn(before)
  const same = rules.find(rule => normal(rule.text) === normal(text) && (!say || (rule.say && !disagree(rule, { text, say }))))
  if (same) return { rule: same, replaced: [] }
  const added = { text, date, from: flat(from).replace(/[()]/g, ''), say: say && { word: tagWords(say.word), spoken: tagWords(say.spoken) }, check: check ?? checkFor(text) }
  const older = conflictsOf({ rules }, added)
  const line = lineOf(added)
  write(file, append(without(before, older), [blockOf(line, older.map(lineOf))]))
  return { rule: rulesIn(read(file)).at(-1), replaced: older }
}

const tagWords = words => flat(words).replace(/[[\]=]/g, '')

// Takes a rule out: its lines, for restoreRule. undo also brings back the older rules it replaced.
export function removeRule(labDir, id, { undo = false } = {}) {
  const file = brandFile(labDir)
  const before = read(file)
  const rule = find(before, id)
  const after = without(before, [rule])
  write(file, undo && rule.replaced.length ? append(after, rule.replaced.map(line => blockOf(line, []))) : after)
  return blockOf(lineOf(rule), rule.replaced).join('\n')
}

// Puts back a rule removeRule took out.
export function restoreRule(labDir, block) {
  const [rule, ...others] = rulesIn(`## Rules\n${block}`)
  if (!rule || others.length) throw new BrandRefusal('That is no rule.')
  const file = brandFile(labDir)
  write(file, append(read(file), [blockOf(lineOf(rule), rule.replaced)]))
  return rulesIn(read(file)).at(-1)
}

// Changes a rule's words, or for a word the voice says, how it says it. What code tests follows the new
// words.
export function editRule(labDir, id, { words, spoken = null }) {
  const file = brandFile(labDir)
  const before = read(file)
  const rule = find(before, id)
  const text = plainWords(words)
  if (!text) throw new BrandRefusal('A rule needs words. Remove it instead.')
  const say = rule.say && { word: rule.say.word, spoken: tagWords(spoken ?? '') || rule.say.spoken }
  const lines = before.split('\n')
  lines.splice(rule.start, rule.end - rule.start, ...blockOf(lineOf({ ...rule, text, say, check: text === rule.text ? rule.check : null }), rule.replaced))
  write(file, lines.join('\n'))
  return rulesIn(read(file)).find(item => item.start === rule.start)
}

// Keeps a value, in the place of the one there, else above the Rules; null takes it out. Comments are the
// owner's notes and are left alone.
export function setValue(labDir, name, value) {
  const field = FIELDS.find(item => item.name === name)
  const file = brandFile(labDir)
  const before = read(file) || HEAD
  const lines = before.split('\n')
  const seen = before.replace(/<!--[\s\S]*?-->/g, comment => comment.replace(/[^\n]/g, '')).split('\n')
  const head = seen.findIndex(line => RULES_HEAD.test(line))
  const top = head < 0 ? lines.length : head
  const there = findValue(seen.slice(0, top).join('\n'), field.own ?? name)
  const line = value === null ? [] : [`${name}: ${flat(value)}`]
  if (there) lines.splice(there.start, there.end - there.start + (!line.length && !lines[there.end]?.trim() ? 1 : 0), ...line)
  else if (line.length) lines.splice(top, 0, ...(top && lines[top - 1].trim() ? [''] : []), ...line, '')
  write(file, lines.join('\n'))
}

// A file named in the brand file, such as the display font, from the repo's main checkout.
export const brandAsset = (labDir, file) => (isAbsolute(file) ? file : join(brandRoot(labDir), file))

// Writes the draft of a first brand file, for the owner to look over: nothing reads it until acceptDraft.
export function writeDraft(labDir, text) {
  const file = join(dirname(brandFile(labDir)), DRAFT_FILE)
  write(file, text)
  return file
}

// Makes the draft count, once the owner said yes. With a brand file there already, it adds what that one
// does not have: a value, a word to say or a rule. The file's own stay as they are. Returns the file.
export function acceptDraft(labDir) {
  const file = brandFile(labDir)
  const draft = join(dirname(file), DRAFT_FILE)
  if (!existsSync(draft)) throw new BrandRefusal(`There is no draft at ${draft}. Make one first.`)
  const text = read(draft).replace(DRAFT_NOTE, '').replace(/^# Brand, a draft$/m, '# Brand')
  if (!existsSync(file)) write(file, text)
  else {
    const [mine, theirs] = [parseBrand(read(file)), parseBrand(text)]
    const values = Object.entries(theirs.values).filter(([name]) => !mine.values[name]).map(([name, value]) => `${name}: ${value}`)
    const say = theirs.say.filter(pair => !mine.say.some(own => sameWord(own.word, pair.word))).map(pair => `Say ${pair.word}: ${pair.spoken}`)
    const added = [...values, ...say].flatMap(line => [line, ''])
    const lines = read(file).split('\n')
    const head = lines.findIndex(line => RULES_HEAD.test(line))
    lines.splice(head < 0 ? lines.length : head, 0, ...(head < 0 ? [''] : []), ...added)
    const rules = [...theirs.rules].reverse().filter(rule => !mine.rules.some(own => normal(own.text) === normal(rule.text) || disagree(own, rule)))
    write(file, rules.length ? append(lines.join('\n'), rules.map(rule => blockOf(lineOf(rule), []))) : lines.join('\n'))
  }
  rmSync(draft)
  return file
}
