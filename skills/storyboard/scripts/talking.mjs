import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { alignerMissing, placeWords, saidWords, timeHeard } from './align.mjs'
import { hasFootage, motionPrompt } from './board.mjs'
import { CLIPS_DIR } from './media.mjs'
import { OWN_DIR } from './own.mjs'
import { NARRATOR, speakerOf, whoSays } from './speakers.mjs'
import { audioSeconds, heardMatch, hearTake, pausesIn } from './take.mjs'
import { findSpeakingModel } from './video-models.mjs'

// Someone in the picture who says the line, in place of a voice over the picture.
//
// Who does is « Speaks on camera » in the studio (on-camera.mjs keeps it in <video folder>/on-camera.json, by
// shot id), else the shot's onCamera in its board, else how the video is told (told.mjs): in a voice-over no one does;
// in a ugc one whoever has a line in the picture says it; in a drama the one person in the picture who has a line, by
// name, does, and a line of someone else, or the narrator, plays over it. A brief from before that line has only its
// Type:, where UGC or talking counts as ugc.
//
// Their clip is made on a model of SPEAKING_MODELS, picked for all such shots of the video. By default it
// follows the voice-over: the model gets the shot's start picture and the line as the voice-over has it,
// with quiet round it so the clip's first frame is the shot's first frame. That clip plays silent and the voice-over
// plays over the film as over any other, so there is one sound. A clip that speaks the line itself, or real
// footage of someone saying it, is the sound of its shot instead: its line is left out of the voice-over, its
// own voice is taken out of it, evened, and played where a cut of the voice-over would, and its shot is as
// long as the speech in it.
//
// A clip's record says which: speech { by: 'sound', who, said, lines } or { by: 'clip', who, said }. One without it
// is a clip as any other, and plays as it always did. said is the shot's words then.

export const CAMERA_FILE = 'on-camera.json'
export const TALKING = /\bugc\b|\btalking\b/i
// The quiet a shot keeps after its speech, in seconds.
export const AIR = 0.35
// A lip is seen to be off from about here, in seconds. The shots' lengths are rounded to 0.1 s, so a line may move that much
// in its shot when another shot changes, and its clip still goes with it.
const OFF = 0.11
// A shot may hold its clip's last frame for this long.
const HELD = 0.3
// What is kept of the sound round a line's words, when someone else speaks beside it.
const EDGE = 0.12
// People stop this long between two sentences at most; longer, they are done.
const DONE = 1.2

const round3 = value => Math.round(value * 1000) / 1000
// A shot's length goes by tenths of a second.
const tenth = value => Math.floor(value * 10 + 1e-6) / 10

export function readCamera(videoDir) {
  try { return JSON.parse(readFileSync(join(videoDir, CAMERA_FILE), 'utf8')) ?? {} }
  catch { return {} }
}

// Keeps who speaks in some shots, { <shot id>: who }.
export function writeCamera(videoDir, picks) {
  const file = join(videoDir, CAMERA_FILE)
  writeFileSync(`${file}.tmp`, `${JSON.stringify({ ...readCamera(videoDir), ...picks }, null, 2)}\n`)
  renameSync(`${file}.tmp`, file)
}

// Who speaks on camera in each shot of a board: { byShot, problems }, byShot by shot id { who, people, seen, set }, people
// everyone who could, { id, name }, who the one who does, or null, seen the named people in the picture who have a
// line, and set whether the shot has a setting of its own, 'user' or 'board', else null.
export function onCamera(shots, { brief, cast, picked }) {
  const problems = []
  const told = brief.told ?? (TALKING.test(brief.type ?? '') ? 'ugc' : null)
  const says = whoSays(shots, { cast, brief })
  const named = shots.some(shot => shot.lines)
  const casted = shots.some(shot => shot.cast?.length)
  const byShot = new Map()
  for (const shot of shots) {
    if (!shot.vo || !hasFootage(shot)) {
      if (shot.onCamera) problems.push(`${shot.id}: onCamera needs a filmed shot with a line. Take it out, or give the shot a vo`)
      byShot.set(shot.id, { who: null, people: [], seen: [], set: null })
      continue
    }
    // With one person in the picture and no name on the line, it is them.
    const alone = shot.cast.length === 1 ? cast.find(person => person.id === shot.cast[0])?.name : null
    const people = [...new Map((shot.lines ?? [{}]).map(line => says(line.speaker)).map(person => [person.id, person.id === NARRATOR.id && alone ? { ...person, name: alone } : person])).values()]
    const heard = people.filter(person => person.id !== NARRATOR.id)
    const seen = heard.filter(person => shot.cast.includes(person.id))
    const one = () => {
      if (people.length === 1) return people[0]
      return heard.length === 1 ? heard[0] : seen.length === 1 ? seen[0] : null
    }
    const choose = want => (want === true ? one() : typeof want === 'string' ? people.find(person => person.id === speakerOf(want, cast).id) ?? null : null)
    let who = null
    let set = null
    if (Object.hasOwn(picked, shot.id) && (picked[shot.id] === false || choose(picked[shot.id]))) {
      set = 'user'
      who = choose(picked[shot.id])
    }
    else if (shot.onCamera !== undefined) {
      set = 'board'
      who = choose(shot.onCamera)
      if (shot.onCamera && !who) problems.push(shot.onCamera === true ? `${shot.id}: onCamera is true, but ${people.map(person => person.name).join(' and ')} speak in it. Say who is in the picture, such as "onCamera": "${people[0].id}"` : `${shot.id}: onCamera is "${shot.onCamera}", who says no line in it`)
    }
    else if (told === 'ugc' && shot.still !== 'frame' && (!casted || shot.cast.length)) {
      // A narrator beside named people is nobody in the picture.
      const person = one()
      who = person && !(named && person.id === NARRATOR.id) ? person : null
    }
    else if (told === 'drama' && shot.still !== 'frame') who = seen.length === 1 ? seen[0] : null
    byShot.set(shot.id, { who, people, seen: shot.still === 'frame' ? [] : seen, set })
  }
  return { byShot, problems }
}

// Whether a clip's own voice is the sound of its shot: one that spoke the line itself, or real footage, with its
// sound on, of someone who speaks on camera.
export const speaksItself = (record, who) => Boolean(who && record && (record.speech?.by === 'clip' || (record.own?.sound && record.own.hasSound)))

// Whether a clip was made with someone in it saying a line: with the voice-over's sound, or told the line in its prompt.
export const madeSpeaking = record => Boolean(record.speech || findSpeakingModel(record.model)?.speaks === 'sound' || (record.sound && /["“«]/.test(record.prompt ?? '')))

// Why a clip no longer goes with its shot as to who says what, in words, or null. now is
// { who, said, sound }: who speaks on camera, the shot's words, and lineSound's plan, or undefined before the
// voices are laid, when only the words are compared. In a video that says how it is told, a clip nobody speaks in is
// out where someone does, and the other way round, but for real footage, whose sound is the user's to turn on; an older
// video plays it on, and says so beside it.
export function speechStale(record, { who, said, sound, seconds, told }) {
  const { speech } = record
  if (!speech) return !told || record.own || Boolean(who) === madeSpeaking(record) ? null : who ? 'nobody speaks in it' : 'made speaking'
  if (!who) return 'made speaking'
  if (speech.who !== who.id) return 'someone else speaks'
  if (speech.said !== said) return 'older words'
  if (speech.by === 'clip' || sound === undefined) return null
  const same = sound?.lines.length === speech.lines.length && sound.lines.every((line, index) => line.src === speech.lines[index].src && Math.abs(line.at - speech.lines[index].at) <= OFF)
  if (!same) return 'older voice'
  return record.seconds + HELD < seconds ? 'shorter than the shot' : null
}

// The sound a clip is made to follow: { file, at, keep, lines }, or { needs }, why there is none yet. file is the shot's
// cut of the voice-over, at where it starts in the shot as the film plays it, keep the spans of the cut that the one on camera says,
// or null for all of it, and lines each of their lines, { src, at }, src its own cut. shot is timed, with
// voice its cut; starts is where the voice-over's whole take begins in the film, or null when each cut starts with
// its shot; lines are the shot's, with voice; parts where each lies in the cut (scene.mjs).
export function lineSound(shot, who, { voice, lines, parts, starts, end }) {
  const at = starts === null ? 0 : round3(starts + voice.at - shot.in)
  const own = lines?.map((line, index) => ({ line, part: parts?.[index] })).filter(({ line }) => line.speaker === who.id)
  if (own?.some(({ line, part }) => !line.voice || !part)) return null
  const keep = own && own.length < lines.length
    ? own.map(({ part }) => {
        const index = parts.indexOf(part)
        const [before, after] = [parts[index - 1], parts[index + 1]]
        return [round3(Math.max(0, part.from - EDGE, before ? (before.to + part.from) / 2 : 0)), round3(Math.min(voice.seconds, part.to + EDGE, after ? (part.to + after.from) / 2 : Infinity))]
      })
    : null
  // A board whose shots do not follow its voice-over plays a line over another shot than its own.
  if (at < -2 * OFF || at + (keep ? keep.at(-1)[1] : voice.seconds) > end + 0.3) return { needs: 'timing' }
  return { file: voice.src, at, keep, lines: own ? own.map(({ line, part }) => ({ src: line.voice.src, at: round3(at + part.from) })) : [{ src: voice.src, at }] }
}

// What a clip that follows the voice-over still waits for, in plain words, or null. board is the shot's, built. talking.js
// says the same on the page.
export function speechWaits(board, shot) {
  const speaker = board.speakers?.find(each => each.id === shot.onCamera.id)
  const played = board.takes.find(take => take.src === board.take)
  const whose = speaker ? `${speaker.name}'s voice` : 'the voice-over'
  if (speaker?.needs === 'fault' || (!board.speakers && played?.fault)) return `Needs ${whose} made again first: part of it is missing.`
  if (speaker?.needs || !shot.voice) return `Needs ${speaker?.needs || !board.speakers ? whose : 'the voices'} first: the clip is made to it.`
  if (shot.speech.needs === 'timing') return 'Its line plays over another shot. Approve the script first, so each shot lasts as long as its line.'
  return shot.speech.sound ? null : `Needs ${whose} first: the clip is made to it.`
}

// Writes that sound, seconds long, as an MP3 to send.
export function writeLineSound(videoDir, { file, at, keep }, seconds, out) {
  const quiet = keep ? `volume=0:enable='not(${keep.map(([from, to]) => `between(t,${from},${to})`).join('+')})',` : ''
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(videoDir, file), '-af', `aresample=48000,${quiet}atrim=start=${Math.max(0, -at)},asetpts=N/SR/TB,adelay=${Math.round(Math.max(0, at) * 1000)}:all=1,apad=whole_dur=${seconds},atrim=0:${seconds}`, '-ac', '1', '-b:a', '160k', out])
}

// What a model that speaks the line itself is told: the shot's motion, then who says what, in which language.
// A shot whose audio quotes the line already says it its own way.
export function speakingPrompt(shot, language) {
  const motion = motionPrompt({ ...shot, clipSound: false })
  if (/["“«]/.test(shot.audio ?? '')) return `${motion} ${shot.audio.replace(/\.?$/, '.')}`
  const tongue = language === 'fil-PH' ? 'natural Filipino Tagalog' : language ? `natural ${new Intl.DisplayNames(['en'], { type: 'language' }).of(language)}` : 'their own natural voice'
  const { id, name: seen } = shot.onCamera
  const lines = shot.lines ?? [{ speaker: id, vo: shot.vo }]
  return [motion, ...lines.map((line) => {
    const name = line.speaker !== id ? `${line.name}, out of the picture,` : seen === NARRATOR.name ? 'The person' : seen
    return `${name} says in ${tongue}: "${line.vo.replace(/"/g, '\'')}"`
  }), 'No music and no other voice.'].join(' ')
}

// The voice of a clip that is its shot's own sound, as a cut of the voice-over is: { src, seconds, at, file, name, took, take,
// words }, with fault, in words, when it does not say the line. Taken out of the clip once, evened to the voice-over's
// loudness, its words heard on this Mac, and kept beside it as <clip>.voice.mp3 and .json. null when it has no sound.
export function clipVoice(videoDir, record, said) {
  const base = join(videoDir, CLIPS_DIR, record.file.replace(/\.mp4$/, '.voice'))
  let kept = null
  try { kept = JSON.parse(readFileSync(`${base}.json`, 'utf8')) }
  catch {}
  if (kept?.said !== said || (kept.was ?? null) !== (record.said ?? null) || !existsSync(`${base}.mp3`)) kept = takeOut(videoDir, record, said, base)
  if (!kept) return null
  const src = `${CLIPS_DIR}/${kept.file}`
  return { src, seconds: kept.seconds, at: 0, file: kept.file, name: record.own ? record.name : 'The clip', took: null, take: src, words: kept.words, speech: kept.speech, fault: kept.fault }
}

function takeOut(videoDir, record, said, base) {
  // Real footage is heard past the seconds the shot has now, as the shot takes its length from the speech.
  const own = record.own && existsSync(join(videoDir, OWN_DIR, `${record.own.id}-view.mp4`)) ? record.own : null
  const from = own ? ['-ss', String(own.from), '-i', join(videoDir, OWN_DIR, `${own.id}-view.mp4`)] : ['-i', join(videoDir, CLIPS_DIR, record.file)]
  const work = mkdtempSync(join(tmpdir(), 'clip-voice-'))
  try {
    const wav = join(work, 'voice.wav')
    try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...from, '-map', '0:a:0', '-ar', '48000', '-ac', '1', wav], { stdio: 'ignore' }) }
    catch { return null }
    const long = audioSeconds(wav)
    const heard = hearTake(wav)
    let words = heard?.words ?? []
    try {
      const placed = words.length && !alignerMissing() ? placeWords(wav, [{ words: saidWords(said) }])[0] : null
      if (placed) words = timeHeard(words, placed)
    }
    catch {}
    const stop = own ? words.findIndex((word, index) => index && word.start - words[index - 1].end > DONE) : -1
    if (stop > 0) words = words.slice(0, stop)
    const pauses = pausesIn(wav, long)
    const last = pauses.at(-1)
    const speech = words.at(-1)?.end ?? (last && last.end >= long - 0.05 ? last.start : long)
    const seconds = Math.min(long, Math.max(0.5, tenth(speech + AIR)))
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-t', String(seconds), '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-ac', '1', '-b:a', '160k', join(work, 'even.mp3')])
    writeFileSync(`${base}.${process.pid}.tmp`, readFileSync(join(work, 'even.mp3')))
    renameSync(`${base}.${process.pid}.tmp`, `${base}.mp3`)
    const told = words.map(word => word.word).join(' ')
    const fault = () => {
      // Real footage was filmed for the words as they were, unless what is heard in it is nearer to the new ones.
      if (record.own) return record.said && record.said !== said && !(words.length && heardMatch(said, told) > heardMatch(record.said, told)) ? 'The line changed since your clip was added. Check that the clip says it.' : null
      return words.length && heardMatch(said, told) < 0.5 ? `This clip does not say the line: it says “${told}”.` : null
    }
    const voice = { file: `${base.split('/').pop()}.mp3`, said, was: record.said ?? null, seconds, speech: round3(speech), by: heard?.by ?? null, words, fault: fault() }
    writeFileSync(`${base}.json`, `${JSON.stringify(voice, null, 2)}\n`)
    return voice
  }
  finally {
    rmSync(work, { recursive: true, force: true })
  }
}

// How long a shot plays with its clip's own voice: the speech and a little air, but no longer than the clip has
// for it and the join after it.
export function speechLength(record, voice, join) {
  const most = record.own ? Infinity : record.seconds - join
  return Math.max(0.5, tenth(Math.min(most, voice.speech + AIR)))
}
