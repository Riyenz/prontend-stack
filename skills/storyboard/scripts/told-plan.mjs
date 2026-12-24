import { shotSize } from '../../blockout/scripts/scene/camera.mjs'
import { hasFootage, motionPrompt, spokenLine } from './board.mjs'
import { chosenClip } from './media.mjs'
import { boardLines, NARRATOR, voiceOf } from './speakers.mjs'
import { onCamera, speechStale } from './talking.mjs'
import { KINDS } from './told.mjs'
import { clipRate, clipSeconds, takeText } from './video-models.mjs'

// What follows from how a video is told (told.mjs): what the script must have for it, for the agent, and what a
// change of it would do to what is made already, for the user to see before they save one.

const andNames = people => people.map(person => person.name).join(' and ')
const namedIn = lines => [...new Map((lines ?? []).filter(line => line.speaker.id !== NARRATOR.id).map(line => [line.speaker.id, line.speaker])).values()]

// The checks of one board: { problems, warnings }. A script still without pictures is easily changed, so what is wrong
// there is a problem; once it is drawn it is a warning. onScreen is talking.mjs's byShot.
export function toldChecks(board, { brief, onScreen, drawn }) {
  const problems = []
  const warnings = []
  if (!brief.told) return { problems, warnings }
  const wrong = drawn ? line => warnings.push(`told: ${line}`) : line => problems.push(line)
  const spoken = board.shots.filter(shot => shot.vo)
  const talkers = new Set(spoken.flatMap(shot => onScreen.get(shot.id).people).filter(person => person.id !== NARRATOR.id).map(person => person.name))
  const speakers = spoken.flatMap(shot => shot.lines ?? []).filter(line => line.speaker && !/^(?:the )?narrator$/i.test(line.speaker))
  if (brief.told === 'drama' && spoken.length && !speakers.length) wrong(`${board.variant}: brief.md says "Told as: drama", but no line says who says it. Give each line its "speaker", and each person a voice of their own in brief.md`)
  else if (brief.told === 'drama' && speakers.length && !board.shots.some(shot => shot.cast?.length)) warnings.push(`told: ${board.variant}: no shot says who is in its picture, so every line plays over it. List them in each shot's "cast", from cast.json`)
  if (brief.told === 'ugc' && talkers.size > 1) warnings.push(`told: ${board.variant}: brief.md says "Told as: ugc", one person who talks to the camera, but ${[...talkers].join(' and ')} speak. Give the lines to one, or ask the user whether it is a drama`)
  for (const shot of spoken) {
    const { who, seen, set } = onScreen.get(shot.id)
    if (brief.told !== 'voice-over' && !set && seen.length > 1) wrong(`${board.variant}--${shot.id}: ${andNames(seen)} both have a line in one shot, and only one person speaks on camera in a shot. Give the answer a shot of its own`)
    if (who && ['EWS', 'WS'].includes(shotSize(shot.size))) warnings.push(`told: ${who.name === NARRATOR.name ? 'the person' : who.name} says the line on camera, but the shot is "${shot.size}", too wide to see the mouth. Frame a medium shot or closer  (${board.variant}--${shot.id})`)
  }
  return { problems, warnings }
}

// What each other kind would do to a round as it stands, by kind:
//
//   { on, off, own, out, back, cost, voices, script }
//
// on and off are the shots, as { label, n }, where someone starts or stops saying the line on camera; own those that
// keep a setting of their own; out those whose clip no longer fits, with nothing to take its place, cost about what
// those cost to make again, in US dollars; back those that play another clip made before; voices the people whose voice is read
// again, { name, cost }; and script why the script needs the agent, in words, or null. rounds is analyse.mjs's own:
// each board with its shots as built, out.
export function toldPlans(rounds, { brief, cast, picked, clips, use, chosen, clipModel, speakingModel, voiceModel, text }) {
  return Object.fromEntries(KINDS.filter(kind => kind !== brief.told).map((kind) => {
    const then = { ...brief, told: kind, toldBy: 'user' }
    const plan = { on: [], off: [], own: [], out: [], back: [], cost: 0, voices: [], script: null }
    for (const { board, shots } of rounds) {
      const after = onCamera(board.shots, { brief: then, cast, picked }).byShot
      for (const [index, shot] of board.shots.entries()) {
        const out = shots.find(each => each.id === shot.id)
        const at = { label: out.label, n: out.n }
        const { who, set } = after.get(shot.id)
        if (who && !out.onCamera) plan.on.push(at)
        if (!who && out.onCamera) plan.off.push(at)
        if (set && shot.vo) plan.own.push(at)
        if (!hasFootage(shot)) continue
        // A clip made to the voice plays again only while the shot's line still sounds as it did then.
        const heard = new Set([out.voice?.src, ...(out.lines ?? []).map(line => line.voice?.src)])
        const goes = record => !speechStale(record, { who, said: spokenLine(shot, brief), told: kind }) && (record.speech?.by !== 'sound' || record.speech.lines.every(line => heard.has(line.src)))
        const plays = chosenClip(shot.id, motionPrompt(shot), clips, { ...use, ...chosen[kind] }, goes)
        if (plays && plays !== out.clipChosen) plan.back.push(at)
        if (plays || !out.clipChosen) continue
        plan.out.push(at)
        const model = who ? speakingModel : clipModel
        const seconds = clipSeconds(model, out.duration, shots[index + 1]?.transitionIn.seconds ?? 0)
        plan.cost += seconds ? seconds * clipRate(model, Boolean(model.speaks) || shot.clipSound === true) : 0
      }
      const [now, next] = [brief, then].map(each => boardLines(board.shots, { cast, brief: each }) ?? [])
      for (const speaker of namedIn(next)) {
        const lines = next.filter(line => line.speaker.id === speaker.id)
        if (lines.length === now.filter(line => line.speaker.id === speaker.id).length) continue
        plan.voices.push({ name: speaker.name, cost: takeText(voiceOf(speaker, text, brief).direction, lines.map(line => line.spoken)).length / 1000 * voiceModel.pricePerThousand })
      }
      plan.script ??= scriptNeeds(kind, namedIn(next), board, after)
    }
    plan.cost = Math.round(plan.cost * 100) / 100
    return [kind, plan]
  }))
}

// Why the script of a round does not suit how the video is told now, or null.
export function toldNeeds(rounds, { brief, cast, picked }) {
  if (!brief.told) return null
  return rounds.map(({ board }) => scriptNeeds(brief.told, namedIn(boardLines(board.shots, { cast, brief })), board, onCamera(board.shots, { brief, cast, picked }).byShot)).find(Boolean) ?? null
}

function scriptNeeds(kind, people, board, after) {
  if (kind === 'drama' && people.length < 2) return people.length ? `Only ${people[0].name} speaks in this script.` : 'Nobody in this script talks to someone else yet.'
  if (kind === 'drama' && board.shots.some(shot => !after.get(shot.id).set && after.get(shot.id).seen.length > 1)) return 'Some shots have two people talking, and only one can speak on camera in a shot.'
  if (kind === 'ugc' && people.length > 1) return `${andNames(people)} both speak in this script.`
  return null
}
