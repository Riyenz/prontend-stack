import { createHash } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { firstLineOf } from '../../design-loop/scripts/brand-file.mjs'
import { paragraph, spokenLine } from './board.mjs'
import { attemptName, draftKey, faultNow, readDraft, TAKES_DIR } from './media.mjs'
import { layScene } from './scene.mjs'
import { DEFAULT_VOICE, takeText, VOICE_NAMES } from './video-models.mjs'
import { isLower, voiceSounds } from './voice-list.mjs'

// Who says each line of a board. A shot says it with "speaker" beside its vo, or holds a talk in "lines",
// each with its own speaker: a person of the cast, by id or name, anyone never seen, by a name, or the
// narrator, who has every line that names no one. A board that names no speaker has none of this and is
// read as one voice in one take, as ever.
//
// Each speaker has a voice in brief.md, kept for all their lines, "Voice name Mara: Kore" and "Voice Mara:
// <how she speaks>", beside the plain Voice name: and Voice:, which are the narrator's and the fallback.
// voice.mjs reads all of one speaker's lines in one take of theirs, voice-takes/<speaker id>-take-<n>.mp3,
// so a person sounds the same all through, and scene.mjs lays the lines of all of them as one track. With one
// speaker in the whole board there is nothing to lay: it is one take, in that speaker's voice.

export const NARRATOR = { id: 'narrator', name: 'Narrator' }

// A speaker as written, as { id, name }: the cast's own id and name, else a name of its own.
export function speakerOf(raw, cast = []) {
  const name = String(raw ?? '').replace(/\s+/g, ' ').trim()
  if (!name || /^(?:the )?narrator$/i.test(name)) return NARRATOR
  const person = cast.find(({ id, name: own }) => [id, own].some(each => each.toLowerCase() === name.toLowerCase()))
  if (person) return { id: person.id, name: person.name }
  const id = name.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return { id: id || `speaker-${createHash('sha1').update(name).digest('hex').slice(0, 6)}`, name }
}

// Who says a line of a board, as { id, name }, from its speaker as written. A video told as ugc is one person's:
// with one named in the board, the lines that name no one are theirs too, so their voice goes on over the app's screens.
export function whoSays(shots, { cast, brief }) {
  const named = brief.told === 'ugc' ? new Map(shots.flatMap(shot => shot.lines ?? []).map(line => speakerOf(line.speaker, cast)).filter(({ id }) => id !== NARRATOR.id).map(person => [person.id, person])) : null
  const one = named?.size === 1 ? [...named.values()][0] : null
  return raw => (one && !String(raw ?? '').trim() ? one : speakerOf(raw, cast))
}

// Every line of a board in play order: { shot, k, speaker, vo, spoken, pause }, k its place in its shot. null
// for a board that names no speaker.
export function boardLines(shots, { cast, brief }) {
  if (!shots.some(shot => shot.lines)) return null
  const known = new Map()
  const says = whoSays(shots, { cast, brief })
  const who = (raw) => {
    const speaker = says(raw)
    if (!known.has(speaker.id)) known.set(speaker.id, speaker)
    return known.get(speaker.id)
  }
  return shots.filter(shot => shot.vo).flatMap(shot => (shot.lines ?? [{ speaker: null, vo: shot.vo, say: shot.say, pause: null }])
    .map((line, k) => ({ shot: shot.id, k, speaker: who(line.speaker), vo: line.vo, spoken: spokenLine(line, brief), pause: line.pause })))
}

const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const calls = ({ id, name }) => `(?:${[...new Set([name, id])].map(escaped).join('|')})`

// The voice of a speaker from the brief: { voice, direction, own }, own whether the brief names one for them.
export function voiceOf(speaker, text, brief) {
  const plain = brief.voice.name ?? DEFAULT_VOICE
  if (speaker.id === NARRATOR.id) return { voice: plain, direction: brief.voice.direction, own: true }
  const name = firstLineOf(text, `voice name ${calls(speaker)}`)?.split(/[\s,.;(]/)[0] || null
  return { voice: name ?? plain, direction: paragraph(text, `voice ${calls(speaker)}`) ?? brief.voice.direction, own: Boolean(name) }
}

// Writes a speaker's voice to brief.md: on their "Voice name" line, else on a new one after the last line
// about a voice, else at the end.
export function writeVoiceName(videoDir, speaker, voice) {
  const file = join(videoDir, 'brief.md')
  const lines = (existsSync(file) ? readFileSync(file, 'utf8') : '').split('\n')
  const narrator = speaker.id === NARRATOR.id
  const line = `Voice name${narrator ? '' : ` ${speaker.name}`}: ${voice}`
  const own = new RegExp(`^([\\s>*_-]*voice name${narrator ? '' : ` ${calls(speaker)}`}[*_]*\\s*:[*_]*[ \\t]*).*$`, 'i')
  const at = lines.findIndex(each => own.test(each))
  if (at >= 0) lines[at] = lines[at].replace(own, (_, head) => `${head}${/\s$/.test(head) ? '' : ' '}${voice}`)
  else {
    const last = lines.findLastIndex(each => /^[\s>*_-]*voice name\b[^:]*:/i.test(each))
    if (last >= 0) lines.splice(last + 1, 0, line)
    else {
      while (lines.length && !lines.at(-1).trim()) lines.pop()
      lines.push('', line, '')
    }
  }
  writeFileSync(`${file}.tmp`, lines.join('\n'))
  renameSync(`${file}.tmp`, file)
}

// The pick of a speaker's take in voice-takes/use.json, beside the board's own, by this key.
export const useKey = (variant, id) => `${variant}/${id}`

// Which line of a take says each of these lines, by index, or null: the one of the same place in the script,
// else one that says the same words, as a line moved to another shot still sounds.
function saidIn(take, lines) {
  const free = new Set(take?.lines ?? [])
  const pick = (test) => {
    const found = [...free].find(test) ?? null
    if (found) free.delete(found)
    return found
  }
  const own = lines.map(line => pick(item => item.shot === line.shot && item.k === line.k && item.said === line.spoken))
  return lines.map((line, index) => own[index] ?? pick(item => item.said === line.spoken))
}

// The speakers of a board and what each needs, in the order they first speak, with every line's sound:
//
//   { lines, speakers, scene, problems, warnings }
//
// lines are boardLines', each with cut, its line in its speaker's take. A speaker is { id, name, voice,
// sounds, direction, own, lines, takes, take, needs, tone }: take the one that plays, needs 'take' with none
// yet, 'fault' when it leaves out a line or part of one, or has the free draft voice in it (take-check.mjs),
// 'words' when it does not say the words now, 'voice' when it was made in another voice, else null, and tone
// how far their draft voice is moved from the draft voice's own. scene says more than one speaks. leftOut holds the shots whose
// clip says their lines (talking.mjs): no take is asked for those, and someone with no other line is not in speakers, but
// everyone has them all, with all the lines each says, for the draft voice.
export function readSpeakers(board, { cast, brief, text, takes, use, leftOut = new Set() }) {
  const lines = boardLines(board.shots, { cast, brief })
  if (!lines?.length) return null
  const byId = new Map()
  for (const line of lines) {
    if (!byId.has(line.speaker.id)) byId.set(line.speaker.id, { ...line.speaker, lines: [], all: [] })
    byId.get(line.speaker.id).all.push(line)
    if (!leftOut.has(line.shot)) byId.get(line.speaker.id).lines.push(line)
  }
  const everyone = [...byId.values()]
  const speakers = everyone.filter(speaker => speaker.lines.length)
  const scene = everyone.length > 1
  for (const speaker of everyone) {
    const { voice, direction, own } = voiceOf(speaker, text, brief)
    const mine = takes.filter(take => take.variant === board.variant && take.speaker.id === speaker.id)
    const take = mine.find(item => item.file === use[useKey(board.variant, speaker.id)]) ?? mine[0] ?? null
    const said = saidIn(take, speaker.lines)
    speaker.lines.forEach((line, index) => { line.cut = said[index] })
    Object.assign(speaker, { voice, sounds: voiceSounds(voice), direction, own, takes: mine, take, needs: !take ? 'take' : faultNow(take, speaker.lines.map(line => line.spoken)) ? 'fault' : said.some(cut => !cut) ? 'words' : take.voice !== voice ? 'voice' : null })
  }
  giveTones(everyone)
  return { lines, speakers, everyone, scene, ...checkSpeakers(board.variant, lines, speakers, scene) }
}

// Two people in one video never share a voice, and each has one the voice model knows.
function checkSpeakers(variant, lines, speakers, scene) {
  const problems = []
  const warnings = []
  for (const speaker of speakers.filter(({ id, voice }) => id !== NARRATOR.id && !VOICE_NAMES.includes(voice))) problems.push(`brief.md: Voice name ${speaker.name} "${speaker.voice}" is not a Gemini voice: ${VOICE_NAMES.join(', ')}`)
  if (scene) {
    for (const [index, speaker] of speakers.entries()) {
      const other = speakers.slice(0, index).find(each => each.voice === speaker.voice)
      if (!other) continue
      const without = [speaker, other].find(each => !each.own) ?? speaker
      problems.push(`voice: ${other.name} and ${speaker.name} both speak in ${speaker.voice} in ${variant}. Give ${without.name} a voice of their own in brief.md, as "Voice name ${without.name}: ${VOICE_NAMES.find(name => isLower(name) !== isLower(speaker.voice) && speakers.every(each => each.voice !== name))}"`)
    }
  }
  else if (lines.some(line => line.pause !== null)) warnings.push(`voice: ${variant} has one speaker, who reads every line in one take, so a line's pause does nothing. It sets the space between the lines of two or more speakers`)
  return { problems, warnings }
}

// How far each speaker's draft voice is moved, in semitones: the narrator has the draft voice as it is,
// everyone else a voice clearly apart from it and from each other, low for a low voice and high for a high
// one. By id, so a line moved in the script changes nobody's.
const LOW_TONES = [-9, -14, -6.5, -11.5]
const HIGH_TONES = [3, -5, 5.5, -2.5]
function giveTones(speakers) {
  const count = { low: 0, high: 0 }
  for (const speaker of [...speakers].sort((a, b) => a.id.localeCompare(b.id))) {
    const [key, tones] = isLower(speaker.voice) ? ['low', LOW_TONES] : ['high', HIGH_TONES]
    speaker.tone = speaker.id === NARRATOR.id || speakers.length < 2 ? 0 : tones[count[key]++ % tones.length]
  }
}

// Only a shot whose every line is there is laid; any other keeps to its draft or its estimate.
function wholeShots(lines, clipOf, labelOf) {
  const parts = lines.map(line => ({ ...line, label: labelOf(line.shot), clip: clipOf(line) }))
  const missing = new Set(parts.filter(part => !part.clip).map(part => part.shot))
  return parts.filter(part => !missing.has(part.shot))
}

// The scene as the speakers' takes read it now, as a take of the board, or null.
export function takenScene(videoDir, variant, { lines, speakers }) {
  const take = new Map(speakers.map(speaker => [speaker.id, speaker.take]))
  const parts = wholeShots(lines, line => line.cut && { file: join(videoDir, TAKES_DIR, take.get(line.speaker.id).file), from: line.cut.at, to: line.cut.to, words: line.cut.words, lufs: take.get(line.speaker.id).lufs }, id => `${variant}--${id}`)
  return layScene(videoDir, parts, { variant, voice: speakers.map(speaker => speaker.take?.voice).filter(Boolean).join(' + ') })
}

// The same from the draft voice's reads (draft.mjs), one per speaker, and each line's draft with it.
export function draftScene(videoDir, variant, { lines, everyone }) {
  const read = new Map(everyone.flatMap((speaker) => {
    const spoken = speaker.all.map(line => line.spoken)
    const draft = readDraft(videoDir, draftKey(spoken, speaker.tone), spoken)
    return draft ? speaker.all.map((line, index) => [line, draft[index]]) : []
  }))
  const scene = layScene(videoDir, wholeShots(lines, (line) => {
    const draft = read.get(line)
    return draft && { file: join(videoDir, draft.src), from: 0, to: draft.seconds, words: draft.words }
  }, id => `${variant}--${id}`), { variant, voice: 'Draft voices', draft: true })
  return { scene, read }
}

// The characters and seconds a new take of a speaker's lines is priced by.
const chars = speaker => takeText(speaker.direction, speaker.lines.map(line => line.spoken)).length

// The speakers as the studio shows them. failed is why the last try failed, while the speaker still needs one.
export function speakersShown({ speakers }, variant, { attempts, secondsOf }) {
  return speakers.map((speaker) => {
    const last = attempts.find(attempt => attempt.speaker === speaker.id)
    return {
      id: speaker.id,
      name: speaker.name,
      narrator: speaker.id === NARRATOR.id,
      voice: speaker.voice,
      sounds: speaker.sounds,
      direction: speaker.direction,
      needs: speaker.needs,
      failed: speaker.needs && last?.error ? last.error : null,
      tone: speaker.tone,
      chars: chars(speaker),
      seconds: Math.round(speaker.lines.reduce((sum, line) => sum + (line.cut?.seconds ?? secondsOf(line)), 0) * 10) / 10,
      lines: speaker.lines.map(line => ({ label: `${variant}--${line.shot}`, k: line.k })),
      take: speaker.take?.src ?? null,
      takes: speaker.takes.map(take => ({ file: take.file, src: take.src, name: attemptName(take), voice: take.voice, seconds: take.seconds, took: take.took, note: take.note, warnings: take.warnings, fault: faultNow(take, speaker.lines.map(line => line.spoken)), stale: saidIn(take, speaker.lines).some(cut => !cut) })),
    }
  })
}
