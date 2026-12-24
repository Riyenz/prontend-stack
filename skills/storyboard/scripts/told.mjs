import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { firstLineOf } from '../../design-loop/scripts/brand-file.mjs'

// How a video is told, chosen in the Idea step before anything is made, one of KINDS: a voice-over, where a
// narrator speaks over the pictures and nobody's lips move; ugc, one person who talks to the camera; or a
// drama, people who talk to each other. It is a line of its own in brief.md, apart from the free words of
// Type:, "Told as: drama". The agent writes it with what the user asked for, else what suits the message.
// talking.mjs reads who speaks on camera from it, speakers.mjs whose the unnamed lines are, and told-plan.mjs
// says what a change of it does to what is made already.
//
// What the user chose in the studio is kept beside it, as an agent may be writing brief.md from an older copy:
//
//   <video folder>/told-as.json  { at, as, by, steps, chosen }: as their kind, or null with none, by 'user', or
//                                'pick' when they used an idea with the kind that stood there; steps the states
//                                before, newest last, each { as, by, line }, for Undo, line the brief's own words
//                                then; chosen the clips picked under each kind, { <kind>: { <shot id>: file } },
//                                which told-as.mjs puts back in clips/use.json on a change back
//
// It wins over the line: each build puts the line back to it first (keepTold).

export const KINDS = ['voice-over', 'ugc', 'drama']
export const KIND_NAMES = { 'voice-over': 'voice-over', ugc: 'UGC', drama: 'drama' }
export const TOLD_FILE = 'told-as.json'
const LINE = /^([\s>*_-]*told as[*_]*\s*:[*_]*[ \t]*).*$/i

export const kindOf = text => KINDS.find(kind => kind === String(text ?? '').trim().toLowerCase()) ?? null

const briefFile = videoDir => join(videoDir, 'brief.md')
const readBriefFile = videoDir => (existsSync(briefFile(videoDir)) ? readFileSync(briefFile(videoDir), 'utf8') : '')

function write(file, text) {
  const temp = `${file}.${process.pid}.tmp`
  writeFileSync(temp, text)
  renameSync(temp, file)
}

export function readToldFile(videoDir) {
  try {
    const { at = 0, as = null, by = null, steps = [], chosen = {} } = JSON.parse(readFileSync(join(videoDir, TOLD_FILE), 'utf8'))
    return { at, as: kindOf(as), by, steps, chosen }
  }
  catch { return { at: 0, as: null, by: null, steps: [], chosen: {} } }
}

// How the video is told now: { as, by, problem }. as is null for a video that does not say, by is 'user', 'pick' or
// 'brief', and problem what is wrong with the brief's line.
export function readTold(videoDir, text = readBriefFile(videoDir)) {
  const kept = readToldFile(videoDir)
  if (kept.as) return { as: kept.as, by: kept.by, problem: null }
  const line = firstLineOf(text, 'told as')
  const as = kindOf(line)
  return { as, by: as ? 'brief' : null, problem: line && !as ? `brief.md: Told as "${line}" is not one of ${KINDS.join(', ')}` : null }
}

// Writes the line, after Type: when the brief has none, or takes it out for null.
function writeLine(videoDir, value) {
  const text = readBriefFile(videoDir)
  if (!text) return
  const lines = text.split('\n')
  const at = lines.findIndex(line => LINE.test(line))
  if (value === null) {
    if (at < 0) return
    lines.splice(at, 1)
  }
  else if (at >= 0) lines[at] = lines[at].replace(LINE, (_, head) => `${head}${/\s$/.test(head) ? '' : ' '}${value}`)
  else {
    const type = lines.findIndex(line => /^[\s>*_-]*type[*_]*\s*:/i.test(line))
    if (type >= 0) lines.splice(type + 1, 0, `Told as: ${value}`)
    else {
      const title = /^#\s/.test(lines[0]) ? 1 : 0
      lines.splice(title, 0, ...(title ? [''] : []), `Told as: ${value}`, ...(lines[title]?.trim() ? [''] : []))
    }
  }
  write(briefFile(videoDir), lines.join('\n'))
}

const save = (videoDir, state) => write(join(videoDir, TOLD_FILE), `${JSON.stringify(state, null, 2)}\n`)

// Keeps the user's choice. clips are the picks that play now, by shot id, remembered under the kind they were
// made for. Whether anything changed.
export function setTold(videoDir, as, { by = 'user', clips = {} } = {}) {
  if (!KINDS.includes(as)) throw new Error(`${as} is not one of ${KINDS.join(', ')}.`)
  const state = readToldFile(videoDir)
  const now = readTold(videoDir)
  if (now.as === as && (state.as === as && (by === 'pick' || state.by === 'user'))) return false
  const line = firstLineOf(readBriefFile(videoDir), 'told as')
  const changed = now.as !== as
  save(videoDir, {
    at: Math.max(Date.now(), state.at + 1),
    as,
    by,
    steps: changed ? [...state.steps, { as: state.as, by: state.by, line }] : state.steps,
    chosen: changed ? { ...state.chosen, [now.as ?? 'none']: clips } : state.chosen,
  })
  writeLine(videoDir, as)
  return true
}

// Undo: how it was told before the last change, the brief's own line with it. false with nothing to undo.
export function undoTold(videoDir, { clips = {} } = {}) {
  const state = readToldFile(videoDir)
  const before = state.steps.at(-1)
  if (!before) return false
  save(videoDir, { at: Math.max(Date.now(), state.at + 1), as: before.as, by: before.by, steps: state.steps.slice(0, -1), chosen: { ...state.chosen, [state.as ?? 'none']: clips } })
  writeLine(videoDir, before.as ?? before.line)
  return true
}

// Puts the user's choice back in a brief an agent wrote from an older copy. What to tell the agent, as lines.
export function keepTold(videoDir) {
  const { as, by } = readToldFile(videoDir)
  if (!as) return []
  const line = firstLineOf(readBriefFile(videoDir), 'told as')
  if (kindOf(line) !== as) {
    writeLine(videoDir, as)
    return [`told: the user chose "Told as: ${as}" in the studio, and brief.md said ${line ? `"${line}"` : 'nothing'}. It has the user's again. When they ask you for another kind, run told-as.mjs`]
  }
  return by === 'user' ? [`told: ${as}, chosen by the user in the studio. Write every shot for it`] : []
}
