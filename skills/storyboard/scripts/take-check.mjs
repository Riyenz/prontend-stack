import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { alike, alignWords, audioSeconds, bare, pausesIn } from './take.mjs'

const TAKES_DIR = 'voice-takes'

// Whether a take says every line it was asked for. A voice model sometimes leaves a line out, or stops
// before a line's last words, and a take cut into as many pieces as there are lines then gives the missing
// line its neighbour's words. voice.mjs asks here first and cuts only the lines that are there.
//
// Two things must agree before a line is said to be missing: the words heard have nothing in its place, and
// the take has no sound there for it either. Speech-to-text alone is not enough: on two real takes it left
// out a web address at the end that was read aloud. Of 176 lines in the real takes this was set on, only the one
// left out by the voice model fails both.

// A word said counts as heard when the word in its place is this alike.
const SURE = 0.4
// Letters heard in the place of missing words, as a share of theirs, that say they are only misheard; and the
// same for the seconds of sound there.
const HEARD = 0.3
const SOUNDED = 0.5
// Fewer letters than this are a slip of the ear, not words left out.
const LEAST = 6
// Speech runs at about 15 letters a second; a read slower than this is not taken as slower.
const SLOWEST = 12

const letters = words => words.reduce((sum, word) => sum + bare(word).length, 0)
const wordsOf = line => String(line).split(/\s+/).filter(word => bare(word))

// What a take leaves out of its lines: [{ index, unsaid }], unsaid null for a whole line, else the words of it
// at its end that are not there. lines are as the voice was asked to say them, words what was heard in the take, each
// { word, start, end } in its seconds. [] with no words heard, as nothing can be told then.
export function lineFaults(file, lines, words) {
  if (!words?.length) return []
  const said = lines.flatMap((line, index) => wordsOf(line).map(word => ({ word, index })))
  const heard = words.map(item => bare(item.word))
  const match = alignWords(said.map(item => bare(item.word)), heard)
  const sure = said.map(({ word }, at) => (match[at] >= 0 && alike(bare(word), heard[match[at]]) >= SURE ? match[at] : -1))
  // A heard word can hold the words after it too, as "acmeshop.app" for "Acme Shop dot app": its letters past
  // the word it matched.
  const over = at => (sure[at] >= 0 ? Math.max(0, heard[sure[at]].length - bare(said[at].word).length) : 0)
  const sound = soundIn(file, letters(heard))
  const faults = []
  for (let from = 0; from < said.length; from++) {
    if (sure[from] >= 0) continue
    let to = from
    while (to < said.length && sure[to] < 0) to++
    const [before, after] = [from ? sure[from - 1] : -1, to < said.length ? sure[to] : words.length]
    const place = words.slice(before + 1, after)
    for (const run of Map.groupBy(said.slice(from, to), item => item.index).values()) {
      const lost = letters(run.map(item => item.word))
      const there = letters(place.map(item => item.word)) + over(from - 1) + over(to)
      // Numbers are heard as digits, so their letters say nothing.
      if (lost < LEAST || there >= lost * HEARD || [...place, ...run].some(item => /\d/.test(item.word))) continue
      const known = letters(place.map(item => item.word)) + (before >= 0 ? heard[before].length : 0)
      if (sound.between(before >= 0 ? words[before].start : 0, words[after]?.start) - known / sound.rate >= lost / sound.rate * SOUNDED) continue
      const { index } = run[0]
      const own = said.filter(item => item.index === index)
      const whole = run.length === own.length
      if (!whole && run.at(-1) !== own.at(-1)) continue
      faults.push({ index, unsaid: whole ? null : run.map(item => item.word).join(' ') })
    }
    from = to
  }
  return faults
}

// The seconds of a take that are not quiet, between two times, and the letters a second it is read at.
function soundIn(file, spoken) {
  const seconds = audioSeconds(file)
  const pauses = pausesIn(file, seconds)
  const between = (from, to = seconds) => Math.max(0, to - from) - pauses.reduce((sum, pause) => sum + Math.max(0, Math.min(to, pause.end) - Math.max(from, pause.start)), 0)
  return { between, rate: Math.max(SLOWEST, spoken / Math.max(0.1, between(0))) }
}

// The lines a take leaves out, as its record keeps them, from every line asked for and the places of the lost.
export const missingLines = (asked, lost) => asked.flatMap(({ shot, k, said }, index) => (lost.has(index) ? [{ shot, ...(k === undefined ? {} : { k }), said, index, of: asked.length }] : []))

// Checks each take made before voice.mjs looked for missing lines, once, from the words it heard then, and
// keeps the answer in its record. A take cut by hand, with no words, is left alone.
export function checkTakes(videoDir) {
  const dir = join(videoDir, TAKES_DIR)
  if (!existsSync(dir)) return
  for (const name of readdirSync(dir).filter(file => file.endsWith('.json'))) {
    const file = join(dir, name)
    let record = null
    try { record = JSON.parse(readFileSync(file, 'utf8')) }
    catch {}
    if (!record || record.scene || record.missing || !Array.isArray(record.lines) || !existsSync(join(dir, String(record.file))) || record.lines.some(line => typeof line.from !== 'number') || !record.lines.some(line => line.words?.length)) continue
    const words = record.lines.flatMap(line => (line.words ?? []).map(({ word, start, end }) => ({ word, start: line.from + start, end: line.from + end })))
    const faults = lineFaults(join(dir, record.file), record.lines.map(line => line.said), words)
    const lost = new Set(faults.filter(fault => fault.unsaid === null).map(fault => fault.index))
    const lines = record.lines.map((line, index) => {
      const unsaid = faults.find(fault => fault.index === index)?.unsaid
      return unsaid ? { ...line, unsaid } : line
    })
    writeFileSync(`${file}.tmp`, `${JSON.stringify({ ...record, missing: missingLines(record.lines, lost), lines }, null, 2)}\n`)
    renameSync(`${file}.tmp`, file)
  }
}

const place = (index, of) => (of < 2 ? 'line' : index === 0 ? 'first line' : index === of - 1 ? 'last line' : `line ${index + 1}`)

// What is wrong with a take in plain words, for its card, from its record; null with nothing wrong. A take of one
// speaker of several names them.
export function faultWords({ speaker, missing = [], lines: kept, standIn, note }) {
  const name = speaker?.name ?? null
  const of = missing[0]?.of ?? kept.length
  // The kept lines hold the places the missing ones leave; a record checked later still has them all.
  const places = kept.length === of ? kept.map((_, index) => index) : Array.from({ length: of }, (_, index) => index).filter(index => !missing.some(line => line.index === index))
  const cut = kept.flatMap(({ unsaid }, at) => (unsaid ? [{ index: places[at], unsaid }] : []))
  const own = index => (name ? `${name}'s ${place(index, of)}` : place(index, of).replace(/^line \d/, text => `L${text.slice(1)}`).replace(/^[a-z]/, letter => `The ${letter}`))
  const lines = [
    ...missing.map(({ index }) => `${own(index)} is missing from this take.`),
    ...cut.map(({ index, unsaid }) => `${own(index)} is cut short: “${unsaid}” is not said.`),
  ]
  if (isStandIn({ standIn, note, lines: kept })) lines.push(`${name ? `${name}'s voice` : 'The voice-over'} is partly the free draft voice here, for timing only.`)
  return lines.length ? `${lines.join(' ')} Press ${name ? 'Again' : 'Make again'} to make it again.` : null
}

// A take with the free draft voice in it, for timing alone: its record says standIn, on the take or on a line,
// or, as agents wrote before there was a field for it, calls itself a stand-in in its note.
export const isStandIn = ({ standIn, note, lines }) => Boolean(standIn) || lines.some(line => line.standIn) || /\bstand-in\b/i.test(note ?? '')

// The same for the takes a board plays, of the board as the studio has it (takeShown, speakersShown): what a
// finished film would have wrong in its voice. Said before a film is made; empty with nothing wrong. With
// its shots too, a clip that says its line itself, and says something else. film.js's
// filmWarnings reads the board on the page the same way.
export function voiceFaults(board, shots = {}) {
  const played = board.takes.find(take => take.src === board.take)
  const takes = board.speakers && (!played || played.scene) ? board.speakers.map(speaker => speaker.takes.find(take => take.src === speaker.take)) : [played]
  const clips = board.labels.map(label => shots[label]).filter(shot => shot?.speech?.by === 'clip' && shot.speech.fault).map(shot => `Shot ${shot.n}: ${shot.speech.fault}`)
  return [...takes.map(take => take?.fault).filter(Boolean), ...clips]
}
