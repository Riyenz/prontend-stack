import { existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { parentRound } from '../../design-loop/scripts/changes.mjs'
import { BOARD_SUFFIX, readBrief, spokenLine } from './board.mjs'

// The words the user changes in the studio: a line, how it is said, a shot's headline. Each goes into the
// round's board file at once, and is kept here too, so nothing an agent writes meanwhile loses it:
//
//   <video folder>/words.json       { at, edits }, written by the studio server alone. An edit is one place
//                                   in one round, { id, at, round, variant, shot, k, what, was, now, steps,
//                                   told }: was the words before the user's first change there, now the ones
//                                   they left, steps those between, newest last, for Undo, and told the
//                                   words the agent was last sent
//   <video folder>/words-kept.json  { <round>: at }, written by the builds alone: the agent built that round
//                                   knowing the edits up to at
//
// An agent may be writing a board from a copy made before an edit. So each build first puts the user's
// words back where the board has older ones (keepWords), and an agent's build prints them. From then on
// the agent knows them, and what it writes there is its own.
//
// what is 'line', the words with how they are said, or 'headline'. k is the line's place in a shot that
// holds a talk, 0 for any other.

const WORDS_FILE = 'words.json'
const KEPT_FILE = 'words-kept.json'
const MOST_CHARACTERS = 1000
export const flat = text => String(text ?? '').replace(/\s+/g, ' ').trim()

// An edit the studio cannot make, in words for the user.
export class WordsRefusal extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function readJson(file, otherwise) {
  try { return JSON.parse(readFileSync(file, 'utf8')) }
  catch { return otherwise }
}

function writeJson(file, value) {
  const temp = `${file}.${process.pid}.tmp`
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`)
  renameSync(temp, file)
}

const readWords = videoDir => readJson(join(videoDir, WORDS_FILE), { at: 0, edits: [] })
const readKept = videoDir => readJson(join(videoDir, KEPT_FILE), {})

const roundNumber = round => Number(/^round-(\d+)$/.exec(round)?.[1] ?? 0)

// The time of the newest edit made in a round, 0 with none: a round file built with an earlier one is
// behind the user's words.
export const wordsAt = (videoDir, round) => Math.max(0, ...readWords(videoDir).edits.filter(edit => edit.round === round).map(edit => edit.at))

// ---- The words of one place in a board file.

const stateOf = (place, what) => what === 'line'
  ? { vo: flat(place.vo), say: flat(place.say) }
  : { super: flat(place.super), accent: flat(place.accent), headlines: Array.isArray(place.headlines) ? place.headlines : null }

const same = (what, a, b) => what === 'line' ? a.vo === b.vo && a.say === b.say : a.super === b.super

function setState(place, state) {
  for (const [key, value] of Object.entries(state)) {
    if (value === null || value === '') delete place[key]
    else place[key] = value
  }
}

const shotsOf = data => (Array.isArray(data) ? data : data?.shots) ?? []

function placeIn(data, { shot: id, k, what }) {
  const shot = shotsOf(data).find(item => item?.id === id)
  if (!shot || what === 'headline') return shot ?? null
  return Array.isArray(shot.lines) ? shot.lines[k] ?? null : k === 0 ? shot : null
}

const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// How a line written in a way of its own for the voice is said once its words change: every spelling that
// is still in it stays, "$3.99" as "three ninety-nine", and the rest is read as written. '' when nothing
// is left to spell.
export function carrySay(before, said, after, brief) {
  if (!said) return ''
  const [from, to] = [before.split(' '), said.split(' ')]
  const common = Array.from({ length: from.length + 1 }, () => new Array(to.length + 1).fill(0))
  for (let a = from.length - 1; a >= 0; a--) {
    for (let b = to.length - 1; b >= 0; b--) common[a][b] = from[a] === to[b] ? common[a + 1][b + 1] + 1 : Math.max(common[a + 1][b], common[a][b + 1])
  }
  const bare = words => words.join(' ').replace(/[.,!?;:…]+$/, '')
  const spellings = []
  let open = { from: [], to: [] }
  const close = () => {
    if (bare(open.from) && bare(open.to)) spellings.push(open)
    open = { from: [], to: [] }
  }
  for (let a = 0, b = 0; a < from.length || b < to.length;) {
    if (a < from.length && b < to.length && from[a] === to[b]) {
      close()
      a++
      b++
    }
    else if (b >= to.length || (a < from.length && common[a + 1][b] >= common[a][b + 1])) open.from.push(from[a++])
    else open.to.push(to[b++])
  }
  close()
  const carried = spellings.reduce((line, spelling) => line.replace(new RegExp(`(?<![\\w-])${escaped(bare(spelling.from))}(?![\\w-])`, 'g'), () => bare(spelling.to)), after)
  const spoken = spokenLine({ vo: carried }, brief)
  return spoken === spokenLine({ vo: after }, brief) ? '' : spoken
}

// ---- What the user changes.

const boardFile = (videoDir, round, variant) => join(videoDir, round, `${variant}${BOARD_SUFFIX}`)

const newestBuilt = videoDir => Math.max(0, ...readdirSync(videoDir).filter(file => file.endsWith('.html')).map(file => roundNumber(basename(file, '.html'))))

function openBoard(videoDir, round, variant) {
  const dir = join(videoDir, round)
  if (!roundNumber(round) || !existsSync(dir) || !readdirSync(dir).includes(`${variant}${BOARD_SUFFIX}`)) throw new WordsRefusal(404, 'This round has no such board.')
  const data = readJson(boardFile(videoDir, round, variant), null)
  if (!data) throw new WordsRefusal(503, 'Your agent is writing this script right now. Try again in a moment.')
  return data
}

function openPlace(data, edit) {
  const place = placeIn(data, edit)
  if (!place) throw new WordsRefusal(409, 'This line is no longer in the script.')
  if (shotsOf(data).find(shot => shot.id === edit.shot).approved === true) throw new WordsRefusal(423, 'This shot is locked. Unlock it to change its words.')
  return place
}

// Changes one place: ask is { round, variant, shot, k, what, text, before }, what 'line', 'said', how the
// line is said, or 'headline', and before the words the page shows there. A round the agent finished while
// the user was typing takes them, when it still has the words they were changing. The round they went in.
export function changeWords(videoDir, ask) {
  const text = flat(ask.text)
  if (text.length > MOST_CHARACTERS) throw new WordsRefusal(400, 'That is too long for one line.')
  if (!text && ask.what !== 'said') throw new WordsRefusal(400, 'It needs some words. To take it out, leave a note.')
  const edit = { round: ask.round, variant: ask.variant, shot: ask.shot, k: ask.k, what: ask.what === 'said' ? 'line' : ask.what }
  const newest = newestBuilt(videoDir)
  const later = newest > roundNumber(edit.round)
  if (later) edit.round = `round-${newest}`
  const data = openBoard(videoDir, edit.round, edit.variant)
  const place = openPlace(data, edit)
  const was = stateOf(place, edit.what)
  if (later && flat(ask.before) !== (edit.what === 'line' ? was.vo : was.super)) throw new WordsRefusal(409, `Round ${newest} is ready, and it says something else here. Change it there.`)
  const now = newState(videoDir, ask.what, was, text)
  if (!same(edit.what, was, now)) save(videoDir, data, place, edit, now, was)
  return edit.round
}

function newState(videoDir, what, was, text) {
  if (what === 'headline') return { super: text, accent: text.toLowerCase().includes(was.accent.toLowerCase()) ? was.accent : '', headlines: !was.headlines || was.headlines.includes(text) ? was.headlines : was.headlines.map(line => flat(line) === was.super ? text : line) }
  const brief = readBrief(videoDir)
  if (what === 'said') return { vo: was.vo, say: !text || text === spokenLine({ vo: was.vo }, brief) ? '' : text }
  return { vo: text, say: carrySay(was.vo, was.say, text, brief) }
}

function save(videoDir, data, place, edit, now, was) {
  const words = readWords(videoDir)
  const at = Math.max(Date.now(), words.at + 1)
  const isHere = item => ['round', 'variant', 'shot', 'k', 'what'].every(key => item[key] === edit[key])
  const open = words.edits.find(isHere)
  if (open) Object.assign(open, { at, now, steps: was ? [...open.steps, was] : open.steps })
  else words.edits.push({ id: at.toString(36), at, ...edit, was, now, steps: [was] })
  writeJson(join(videoDir, WORDS_FILE), { at, edits: words.edits })
  setState(place, now)
  writeJson(boardFile(videoDir, edit.round, edit.variant), data)
}

// Undo: the words before the last change of that edit.
export function undoWords(videoDir, id) {
  const words = readWords(videoDir)
  const edit = words.edits.find(item => item.id === id)
  if (!edit?.steps.length) throw new WordsRefusal(409, 'There is nothing to undo here.')
  const data = openBoard(videoDir, edit.round, edit.variant)
  const place = openPlace(data, edit)
  const now = edit.steps.pop()
  writeJson(join(videoDir, WORDS_FILE), words)
  save(videoDir, data, place, edit, now, null)
  return edit.round
}

// The agent was sent the edits up to at.
export function toldWords(videoDir, at) {
  const words = readWords(videoDir)
  for (const edit of words.edits.filter(item => item.at <= at)) edit.told = edit.now
  writeJson(join(videoDir, WORDS_FILE), words)
}

// The edits as the page of a round shows them: the round's own, and any the agent was not told of yet.
// before is what Undo puts back, null with nothing left to undo.
export function wordsShown(videoDir, round) {
  const { edits } = readWords(videoDir)
  if (!edits.length) return []
  const kept = readKept(videoDir)
  const brief = readBrief(videoDir)
  const shown = (what, state) => what === 'line' ? { vo: state.vo, spoken: spokenLine(state, brief) } : state
  return edits.flatMap((edit) => {
    const { id, at, variant, shot, k, what, was, now, steps, told } = edit
    const knows = Object.entries(kept).some(([built, upTo]) => roundNumber(built) > roundNumber(edit.round) && upTo >= at)
    const unsent = !knows && !same(what, now, told ?? was)
    if (edit.round !== round && !unsent) return []
    return [{ id, at, round: edit.round, label: `${variant}--${shot}`, k, what, was: shown(what, was), told: told ? shown(what, told) : null, now: shown(what, now), before: steps.length && !same(what, was, now) ? shown(what, steps.at(-1)) : null, unsent }]
  })
}

// ---- The words at a build.

// The rounds a round comes from, itself first.
function lineOfRounds(roundDir) {
  const rounds = [basename(roundDir)]
  for (;;) {
    const from = parentRound(join(dirname(roundDir), rounds.at(-1)))
    if (!from || rounds.includes(from)) return rounds
    rounds.push(from)
  }
}

const quoted = (what, state) => `"${what === 'line' ? state.vo : state.super}"${what === 'line' && state.say ? `, said as "${state.say}"` : ''}`

// Puts the user's words into a round's boards where the agent, who cannot know them yet, wrote or copied
// others. Words the agent wrote in a round it began after the edit stay, and a line says so. Returns
// { at, latest, lines }: at the round's own newest edit, latest the newest of all, lines what to tell the
// agent.
export function keepWords(roundDir) {
  const videoDir = dirname(roundDir)
  const round = basename(roundDir)
  const { at: latest, edits } = readWords(videoDir)
  if (!edits.length || !roundNumber(round)) return { at: 0, latest, lines: [] }
  const from = lineOfRounds(roundDir)
  const kept = readKept(videoDir)
  const open = edits.filter((edit) => {
    const since = from.slice(0, from.includes(edit.round) ? Math.max(1, from.indexOf(edit.round)) : 0)
    return since.length && !since.some(name => kept[name] >= edit.at)
  }).sort((a, b) => a.at - b.at)
  const boards = readdirSync(roundDir).filter(file => file.endsWith(BOARD_SUFFIX)).map(file => ({ variant: basename(file, BOARD_SUFFIX), file: join(roundDir, file), data: readJson(join(roundDir, file), null), changed: false })).filter(board => board.data)
  const began = statSync(roundDir).birthtimeMs
  const lines = []
  for (const group of Map.groupBy(open, edit => [edit.variant, edit.shot, edit.k, edit.what].join(' ')).values()) {
    const { variant, shot, what, now, was, at } = group.at(-1)
    const known = group.flatMap(edit => [edit.was, ...edit.steps, edit.now])
    const own = boards.filter(board => board.variant === variant)
    for (const board of own.length ? own : boards) {
      const place = placeIn(board.data, group.at(-1))
      if (!place) continue
      const state = stateOf(place, what)
      const older = known.some(each => same(what, each, state))
      if (!older && (!own.length || began > at)) {
        if (own.length) lines.push(`words: the user changed shot ${shot}'s ${what} to ${quoted(what, now)} in the studio, and ${round} says ${quoted(what, state)}. Keep yours only if the user asked for it after`)
        continue
      }
      if (!same(what, state, now)) {
        setState(place, now)
        board.changed = true
      }
      if (!same(what, was, now)) lines.push(`words: the user changed shot ${shot}'s ${what} in the studio, ${quoted(what, was)} → ${quoted(what, now)}. ${basename(board.file)} has it: keep it word for word, and change what else shows the old words`)
    }
  }
  for (const board of boards.filter(item => item.changed)) writeJson(board.file, board.data)
  return { at: Math.max(0, ...edits.filter(edit => edit.round === round).map(edit => edit.at)), latest, lines }
}

// The agent built the round and was told: what it writes there from now on is meant.
export function wordsKept(roundDir, at) {
  if (at) writeJson(join(dirname(roundDir), KEPT_FILE), { ...readKept(dirname(roundDir)), [basename(roundDir)]: at })
}

export const latestWords = videoDir => readWords(videoDir).at

// What a build makes of the words, for a page already open to take: { at, shots, boards }, the parts of
// each shot and board that follow the words or the length they take.
const SHOT_PARTS = ['vo', 'say', 'spoken', 'lines', 'super', 'accent', 'headlines', 'words', 'voSeconds', 'measured', 'over', 'meter', 'in', 'out', 'duration', 'written', 'clipSeconds', 'voice', 'voiceStale', 'draft', 'phrases', 'subtitleState', 'plain', 'changes', 'clips', 'clipChosen', 'speech']
const BOARD_PARTS = ['voice', 'speakers', 'total', 'takes', 'take', 'byLine', 'followsVoice', 'checks', 'subtitles', 'draftSubtitles', 'film']
const partsOf = (whole, names) => Object.fromEntries(names.map(name => [name, whole[name] ?? null]))

export const wordsOf = built => ({
  at: built.words?.at ?? 0,
  shots: Object.fromEntries(Object.entries(built.shots).map(([label, shot]) => [label, partsOf(shot, SHOT_PARTS)])),
  boards: Object.fromEntries(built.boards.map(board => [board.variant, partsOf(board, BOARD_PARTS)])),
})
