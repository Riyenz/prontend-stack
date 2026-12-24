import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { place, shape } from '../../blockout/scripts/prompt.mjs'
import { renderSvg } from '../../blockout/scripts/render.mjs'
import { regionsOf } from '../../blockout/scripts/scene.mjs'
import { moveEnd, reach, SHOT_SIZES, shotSize } from '../../blockout/scripts/scene/camera.mjs'
import { GENERATED_DIR } from '../../blockout/scripts/generated.mjs'
import { parentRound } from '../../design-loop/scripts/changes.mjs'
import { brandLines, briefText, readBrand, rulesFor } from '../../design-loop/scripts/brand-file.mjs'
import { readRound } from '../../blockout/scripts/screens.mjs'
import { checkShot, checkVoiceName, countWords, hasFootage, hasMotion, lockedFields, motionPrompt, MUSIC_FADE, MUSIC_HOLD, MUSIC_LEVELS, MUSIC_RAMP, MUSIC_RELEASE, PACE, parseBoard, parseMove, pictureText, readBoards, readBrief, seconds, shotChanges, spokenLine, timeShots, TRANSITION_EASE, transitionName, TRANSITIONS, voiceTimes, voMeter } from './board.mjs'
import { checkBoard, CHECKS, colourShares, safeZonesShown } from './checks.mjs'
import { keptNow } from './film-findings.mjs'
import { filmStamp, fontUrl, musicBed, planFilm, readFilms } from './film.mjs'
import { cardSvg, overlaySvg, screenshotUrl, shotMarks, thumbnail, withScreenshot } from './frames.mjs'
import { attemptsOf, chosenClip, clipsFor, cutFor, draftKey, pictureKey, readDraft, readClips, readClipUse, readMusic, readSpeakerTakes, readTakes, readUse, spentOn, takeShown, takesFor, takeStale } from './media.mjs'
import { builtCompositions, compositionOf, motionFolders, onSketch, renderComposition, stillSvg } from './motion.mjs'
import { approvedFile, castShown, readCast, readLooks } from './people.mjs'
import { readPicks } from './picks.mjs'
import { checkPrompt, joinParts, pictureParts, shotReferences } from './picture.mjs'
import { plainShot } from './plain.mjs'
import { copyProblems, readLearned, reelInUse, reelShots, reelShown } from './reels.mjs'
import { draftScene, NARRATOR, readSpeakers, speakersShown, takenScene } from './speakers.mjs'
import { cardsOf, handCutWords, linePhrases, refitTakes, subtitleBoxShown, subtitleState, subtitleTrack } from './subtitles.mjs'
import { hearTake, localSpeech } from './take.mjs'
import { checkTakes } from './take-check.mjs'
import { kindOf, KINDS, readToldFile } from './told.mjs'
import { toldChecks, toldNeeds, toldPlans } from './told-plan.mjs'
import { clipVoice, lineSound, onCamera, readCamera, speaksItself, speechLength, speechStale, TALKING } from './talking.mjs'
import { voiceChoices, voiceSounds } from './voice-list.mjs'
import { clipSeconds, DEFAULT_DIRECTION, DEFAULT_SPEAKING_MODEL, DEFAULT_VIDEO_MODEL, DEFAULT_VOICE, findSpeakingModel, findVideoModel, findVoiceModel, isHook, MUSIC_PARTS, musicModelChoices, SPEAKING_MODELS, SPEECH_MODEL, takeText, VIDEO_MODELS, videoModelChoices, videoMusicModel, VOICE_MODEL, VOICE_MODELS } from './video-models.mjs'

// Reads one storyboard round the way round.mjs packs it and verify.mjs and export.mjs check it: the
// brief, every board with its shots timed, each shot's frame as drawn (a blockout SVG or 3D scene,
// the real screenshot put in, or a card when it has none), its regions, prompts and timeline
// picture, what changed since the round before, and every problem and warning. browser is a
// launched Chromium; it draws the frames.

// The pause after a line that its shot may keep, when its length is not known yet.
const PAUSE_ROOM = 0.7
const sizeText = size => size.join('x')

export async function analyseRound(roundDir, browser) {
  const videoDir = dirname(roundDir)
  const round = basename(roundDir)
  const stage = round.startsWith('concepts') ? 'concepts' : 'round'
  const brief = readBrief(videoDir)
  const problems = []
  const warnings = []
  if (!brief.exists) problems.push('brief.md: there is none. Write the brief first')
  else if (!brief.output) problems.push('brief.md: no "Output: 1920x1080" line, so no frame size')
  if (brief.exists && !brief.length) warnings.push('timing: brief.md has no "Length: 30 s" line, so the runtime has no target')
  if (stage === 'round' && brief.exists && !brief.look) warnings.push('prompt: brief.md has no Look paragraph, so every start-frame prompt opens with a placeholder')
  if (brief.look) {
    const setting = /\b\d{2,5} ?[x×] ?\d{2,5}\b|\baspect ratio\b|\bresolution\b|\b\d{3,4}p\b|\b(?:16:9|9:16|1:1|4:5)\b/i.exec(brief.look)?.[0]
    if (setting) problems.push(`brief.md: the Look paragraph says "${setting}". The tools set size and ratio themselves, so take it out`)
  }
  for (const subject of brief.subjects) {
    if (subject.description.split(',').length < 2) warnings.push(`prompt: Subject ${subject.label} has one feature. Give 2 or 3 fixed ones, such as hair, clothes and one object, so every shot draws the same ${subject.label}`)
  }
  const size = brief.output ?? [1920, 1080]

  const boards = readBoards(roundDir)
  // The video the user likes, if any, for the Idea step; a page with no ideas yet stands on its parts.
  const reel = stage === 'concepts' ? reelInUse(videoDir) : null
  const { learned, problems: unread } = reel?.state === 'studied' ? readLearned(reel) : { learned: null, problems: [] }
  problems.push(...unread)
  const reelOnly = Boolean(learned) && !boards.length
  if (reelOnly) boards.push(parseBoard('Video', join(reel.dir, 'learned.json'), { shots: reelShots(learned) }))
  problems.push(...copyProblems(videoDir, boards, [
    ...(brief.music ? [{ name: 'brief.md: the Music: file', file: join(videoDir, brief.music) }] : []),
    ...boards.flatMap(board => board.shots.flatMap(shot => [...(shot.realUI ? [shot.realUI] : []), ...shot.referenceImages].map(file => ({ name: `${board.variant}--${shot.id}: ${file}`, file: join(videoDir, file) })))),
  ]))
  if (!boards.length) problems.push(`no <variant>.board.json in ${round}: write the shots there${reel?.state === 'studied' && !learned ? `, or to start from the video the user likes, reels/${reel.id}/learned.json` : ''}`)
  // The cast, and each person's looks made so far: a shot sends the approved look of everyone in it.
  const cast = readCast(roundDir)
  problems.push(...cast.problems)
  const castById = new Map(cast.people.map(person => [person.id, person]))
  const looks = readLooks(videoDir)
  for (const board of boards) {
    for (const line of board.problems) problems.push(`${basename(board.file)}: ${line}`)
  }
  problems.push(...checkVoiceName(brief))
  if (brief.toldProblem) problems.push(brief.toldProblem)
  // The model each step is made with, picked in the studio: the clips are checked against the clip
  // model's lengths and fields.
  const picks = readPicks(videoDir)
  const clipModel = findVideoModel(picks.clip ?? DEFAULT_VIDEO_MODEL)
  const voiceModel = findVoiceModel(picks.voice ?? VOICE_MODEL.id)
  // The model of the shots where someone speaks on camera, picked apart from the others'.
  const speakingModel = findSpeakingModel(picks.speaking ?? DEFAULT_SPEAKING_MODEL)
  const camera = readCamera(videoDir)
  const toldFile = readToldFile(videoDir)

  // The clips made so far, by shot id, and each board's takes of its voice-over with the one it plays.
  // A line the take says as the voice reads it now gives the shot's VO its measured length, its cut's,
  // in place of the estimate.
  const clips = readClips(videoDir)
  const clipUse = readClipUse(videoDir)
  // A take cut by hand gets its words from the whole take, heard on this Mac for free when the brief
  // asks for subtitles, else only if they were heard before. Words heard before they were timed from
  // the take's sound are timed first, once, and a line of such a take cut through a word is cut again.
  warnings.push(...refitTakes(videoDir))
  checkTakes(videoDir)
  const hear = brief.subtitles ? hearTake : () => null
  const takes = readTakes(videoDir).map(take => handCutWords(videoDir, take, hear))
  const speakerTakes = readSpeakerTakes(videoDir)
  const use = readUse(videoDir)
  // Every try at each shot's picture and clip, and at each board's voice-over, failed ones too.
  const attempts = attemptsOf(videoDir)
  const voiceLines = shots => shots.filter(shot => shot.vo).map(shot => ({ id: shot.id, spoken: spokenLine(shot, brief) }))
  const heard = (shots, take) => Object.fromEntries(shots.map(shot => [shot.id, cutFor(take, shot.id, spokenLine(shot, brief))?.seconds]).filter(([, value]) => Number.isFinite(value)))
  // The display font, as a data: URL, so the studio draws with it wherever it is opened.
  const font = brief.displayFont && fontUrl(videoDir, brief.displayFont.src)
  if (brief.displayFont && !font) warnings.push(`brief: the Display font's file, ${brief.displayFont.src}, is not a font file in the video's folder or the project, so the subtitles and supers use a system font`)
  if (stage === 'round' && !brief.voice.direction && boards.some(board => board.shots.some(shot => shot.vo))) warnings.push(`voice: brief.md has no Voice paragraph, so the voice-over uses "${DEFAULT_DIRECTION}" Say who speaks, how and at what pace`)
  const timedBoards = boards.map((board) => {
    // Who speaks on camera in each shot, and of those, the clips that are their shot's own voice, by shot id. The words of a
    // shot whose clip says them, or will, are left out of the voice-over.
    const onScreen = onCamera(board.shots, { brief, cast: cast.people, picked: camera })
    if (stage === 'round') problems.push(...onScreen.problems.map(line => `${board.variant}--${line}`))
    const joinAfter = new Map(board.shots.map((shot, index) => [shot.id, board.shots[index + 1]?.transitionIn.seconds ?? 0]))
    const ownVoices = new Map()
    const leftOut = new Set()
    const goes = new Map()
    for (const shot of stage === 'round' ? board.shots : []) {
      const { who } = onScreen.byShot.get(shot.id)
      const said = spokenLine(shot, brief)
      const suits = record => !speechStale(record, { who, said, told: brief.told })
      const file = chosenClip(shot.id, motionPrompt(shot), clips, clipUse, suits)
      const record = clips.get(shot.id)?.find(each => each.file === file) ?? null
      const speaks = speaksItself(record, who)
      const voice = speaks ? clipVoice(videoDir, record, said) : null
      if (voice) ownVoices.set(shot.id, { voice, length: speechLength(record, voice, joinAfter.get(shot.id)) })
      if (who && ((voice && record.own) || (speakingModel.speaks === 'itself' && (!record || voice)))) leftOut.add(shot.id)
      // Once the voices are laid, a clip that followed another voice is out too, and never gives way to one that speaks itself.
      goes.set(shot.id, each => suits(each) && speaksItself(each, who) === speaks)
    }
    const asked = shots => voiceLines(shots).filter(line => !leftOut.has(line.id))
    const without = take => (leftOut.size ? { ...take, lines: take.lines.filter(line => !leftOut.has(line.shot)) } : take)
    const spoken = readSpeakers(board, { cast: cast.people, brief, text: briefText(videoDir), takes: speakerTakes, use, leftOut })
    if (stage === 'round' && spoken) {
      problems.push(...spoken.problems)
      warnings.push(...spoken.warnings)
    }
    // With more than one speaker the board plays the scene laid from their takes; a take of the whole board
    // that says its words, made before it had speakers, plays until every speaker has one.
    let voice = takesFor(takes.map(without), use, board.variant)
    if (spoken?.scene) {
      const scene = takenScene(videoDir, board.variant, spoken)
      const whole = voice.chosen && !takeStale(voice.chosen, asked(board.shots)) ? voice.chosen : null
      if (scene && (!whole || !takeStale(scene, asked(board.shots)))) voice = { takes: [scene], chosen: scene }
    }
    // Once the script is approved the shots follow the voice-over; before, or with no take, they keep the
    // lengths written in the board.
    const spokenOf = shot => spokenLine(shot, brief)
    // A clip's own voice plays at its shot, so every line does: laid whole, the take would run on over it.
    const others = board.shots.map(shot => (ownVoices.has(shot.id) || leftOut.has(shot.id) ? { ...shot, vo: '' } : shot))
    const times = board.scriptApproved && voice.chosen ? voiceTimes(others, voice.chosen, spokenOf) : { lengths: {}, byLine: false }
    if (ownVoices.size || leftOut.size) times.byLine = true
    if (board.scriptApproved) for (const [id, own] of ownVoices) times.lengths[id] = own.length
    const heardIn = { ...heard(others.filter(shot => shot.vo), voice.chosen), ...Object.fromEntries([...ownVoices].map(([id, own]) => [id, own.voice.speech])) }
    // The free draft (draft.mjs) stands in for each line no take says yet, its length and its shot's.
    const lines = voiceLines(board.shots)
    const laid = spoken?.scene && lines.some(line => !(line.id in heardIn)) ? draftScene(videoDir, board.variant, spoken) : null
    const said = !spoken?.scene && lines.length ? readDraft(videoDir, draftKey(lines.map(line => line.spoken)), lines.map(line => line.spoken)) : null
    const read = laid ? laid.scene : said ? { lines: said.map((line, index) => ({ ...line, shot: lines[index].id })) } : null
    const drafts = new Map((read?.lines ?? []).filter(line => !(line.shot in heardIn)).map(line => [line.shot, line]))
    const draftLengths = board.scriptApproved && drafts.size ? voiceTimes(board.shots, read, spokenOf).lengths : {}
    const timed = timeShots(board.shots, { ...Object.fromEntries([...drafts].map(([id, line]) => [id, line.seconds])), ...heardIn }, { ...draftLengths, ...times.lengths })
    return { board, voice, spoken, onScreen, ownVoices, leftOut, goes, asked, lineDrafts: laid?.read ?? new Map(), drafts, byLine: times.byLine, timed: timed.map(shot => (drafts.has(shot.id) ? { ...shot, measured: false } : shot)) }
  })

  // The drawn frames, by label <variant>--<shot id>, as blockout reads them. A 3D frame is drawn for
  // its shot: from the shot's size and angle, with its real screenshot on the device's screen, and
  // with its labels kept off the marks and the screen.
  const byLabel = new Map(timedBoards.flatMap(({ board, timed }) => timed.map((shot, index) => [`${board.variant}--${shot.id}`, { shot, number: index + 1 }])))
  const prepare = (label, scene) => byLabel.has(label) ? sceneForShot(scene, byLabel.get(label), { size, videoDir }) : {}
  const frames = new Map((await readRound(roundDir, { prepare })).map(screen => [screen.label, screen]))
  for (const label of frames.keys()) {
    if (!byLabel.has(label)) problems.push(`${basename(frames.get(label).source)} belongs to no shot: name a frame <variant>--<shot id>, as a shot in <variant>.board.json`)
  }

  // Each motion shot's composition, rendered: its still, its first and last frames, and its checks.
  // A script round has none yet; from the first board round, every motion shot needs one.
  const compositions = new Map()
  const folders = motionFolders(videoDir, brief, boards.flatMap(board => board.shots))
  const compositionFile = shot => compositionOf(shot, videoDir).file
  if (stage === 'round') {
    for (const { board, timed } of timedBoards) {
      for (const shot of timed.filter(hasMotion)) compositions.set(`${board.variant}--${shot.id}`, await renderComposition(browser, { videoDir, shot: { ...shot, poster: shot.poster * shot.duration / (shot.written || 1) }, size, folders }))
    }
  }
  const recipe = readBrand(videoDir).values['Music recipe']
  for (const board of stage === 'round' ? boards.filter(item => !item.music) : []) warnings.push(`music: ${board.variant} has no music line, so Sound & voice has nothing to make the music from. Write "music": { "mood", "tempo", "instruments", "lifts", "avoid" } in ${board.variant}.board.json${recipe ? `, from the brand file's Music recipe: ${recipe}` : ''}`)
  if (stage === 'round' && !brief.motionKit && timedBoards.some(({ timed }) => timed.some(hasMotion))) warnings.push('motion: brief.md has no "Motion kit:" line, so motion shots have no kit to follow. Name the folder of the repo\'s motion kit, such as .claude/skills/app-demo-3d')
  const hasFrame = (variant, shot) => shot.kind === 'motion' ? Boolean(compositions.get(`${variant}--${shot.id}`)?.found) : frames.has(`${variant}--${shot.id}`)
  const backdropOf = (variant, shot) => shot?.kind === 'motion' ? compositions.get(`${variant}--${shot.id}`)?.composition?.backdrop ?? null : null
  // The colour a dip or a zoom shows under two shots unless it names one: the backdrop of the motion
  // shot it goes into, else of the one it leaves, else black.
  const joinColour = (variant, before, shot) => backdropOf(variant, shot) ?? backdropOf(variant, before) ?? '#000000'

  // The joins of a board: a transition fits in the shot it leads into, and a match joins footage and
  // motion graphics on the same picture, so the video models must take the frame it ends on.
  function checkJoins(variant, timed, whoSpeaks, { say, warn }) {
    for (const [index, shot] of timed.entries()) {
      const before = timed[index - 1]
      const into = shot.transitionIn
      if (!before || into.type === 'cut') continue
      const label = `${variant}--${shot.id}`
      if (into.seconds > shot.duration) say(`${label}: the ${transitionName(into)} into it runs longer than the shot's ${seconds(shot.duration)}`)
      if (into.type !== 'match') continue
      if (before.kind === 'motion' && shot.kind === 'motion') warn(`layout: the match into ${label} joins two motion shots, so it is a cut: draw ${compositionFile(shot)}'s first frame as ${compositionFile(before)}'s last  (${label})`)
      else if (hasFootage(before) && shot.kind === 'motion') {
        // The filmed clip before ends on this shot's first frame: the clip model takes an end image.
        if (whoSpeaks(before) && !speakingModel.end) warn(`layout: the match into shot ${index + 1} joins on the same picture, but ${speakingModel.name}, which makes ${variant}--${before.id}'s clip, takes no end picture, so the two will not line up. A cut or a fade suits someone who speaks  (${label})`)
        else if (!clipModel.end) say(`${variant}--${before.id}: its clip must end on shot ${index + 1}'s first frame for the match, but ${clipModel.name} takes no end image. Pick a clip model that does, such as Kling 3.0 or Seedance 2.0`)
        if (before.end) say(`${variant}--${before.id}: has an end prompt, but the match into shot ${index + 1} ends its clip on that shot's first frame. Take out end`)
      }
      else if (before.kind === 'motion') {
        if (shot.continues) warn(`prompt: ${label} continues the shot before and matches into it: the match already starts it from ${compositionFile(before)}'s last frame. Take out continues  (${label})`)
        if (shot.start) warn(`prompt: ${label} matches out of shot ${index}'s motion graphics, so its clip starts from ${compositionFile(before)}'s last frame and its start prompt is not used. Take out start  (${label})`)
      }
    }
  }

  const previous = previousRound(roundDir)
  const before = previous ? readBoards(previous) : []
  const builtBefore = previous ? builtCompositions(`${previous}.html`) : null
  const shotsOut = {}
  const screens = []
  const boardsOut = []
  const pictures = {}
  for (const { board, voice, spoken, onScreen, ownVoices, leftOut, goes, asked, lineDrafts, drafts, byLine, timed } of timedBoards) {
    const lines = asked(board.shots)
    const stale = voice.chosen ? takeStale(voice.chosen, lines) : false
    // The shot's sound: its line in the take that plays, or its clip's own voice.
    const voiceIn = shot => ownVoices.get(shot.id)?.voice ?? (leftOut.has(shot.id) ? null : cutFor(voice.chosen, shot.id, spokenLine(shot, brief)))
    // Where the take that plays whole starts in the film, as film.mjs lays it; null when each line starts with its shot.
    const first = timed.find(shot => shot.vo)
    const starts = !byLine && !stale && first && timed.filter(shot => shot.vo).every(shot => typeof voiceIn(shot)?.at === 'number') ? first.in - voiceIn(first).at : null
    const drawnCount = timed.filter(shot => hasFrame(board.variant, shot)).length
    if (stage === 'round' && drawnCount && drawnCount < timed.length) {
      for (const shot of timed.filter(shot => !hasFrame(board.variant, shot))) problems.push(`${board.variant}: shot ${shot.id} has no ${shot.kind === 'motion' ? 'composition' : 'frame'}, while other shots have one. ${shot.kind === 'motion' ? `Write ${compositionFile(shot)} with the motion kit` : `Draw ${board.variant}--${shot.id}.scene.json, a 3D scene${shot.realUI ? `, or ${board.variant}--${shot.id}.svg when the real screen fills the frame` : ''}`}`)
    }
    for (const shot of timed.filter(shot => shot.kind === 'footage+motion' && frames.has(`${board.variant}--${shot.id}`) && !compositions.get(`${board.variant}--${shot.id}`)?.found)) problems.push(`${board.variant}--${shot.id}: is filmed with graphics on top, but ${compositionFile(shot)} is not there. Write its motion layer with the motion kit`)
    if (stage === 'round') {
      const told = toldChecks(board, { brief, onScreen: onScreen.byShot, drawn: drawnCount > 0 })
      problems.push(...told.problems)
      warnings.push(...told.warnings)
    }
    if (stage === 'round') checkJoins(board.variant, timed, shot => onScreen.byShot.get(shot.id).who, { say: line => problems.push(line), warn: line => warnings.push(line) })
    const old = before.find(item => item.variant === board.variant) ?? (before.length === 1 ? before[0] : null)
    const oldTimed = old ? new Map(timeShots(old.shots).map(shot => [shot.id, shot])) : null
    const total = timed.reduce((sum, shot) => sum + shot.duration, 0)
    if (stage === 'round' && brief.length && Math.abs(total - brief.length) > 0.5) warnings.push(`timing: ${board.variant} runs ${seconds(total)} against a target of ${seconds(brief.length)}`)
    for (const [index, shot] of timed.entries()) {
      const label = `${board.variant}--${shot.id}`
      const say = line => problems.push(`${label}: ${line}`)
      const motion = compositions.get(label)
      for (const line of motion?.problems ?? []) say(line)
      for (const line of motion?.warnings ?? []) warnings.push(`${line}  (${label})`)
      // A motion shot's frame is its composition's still; a sketch file beside it is not used.
      if (shot.kind === 'motion' && frames.has(label)) warnings.push(`layout: ${basename(frames.get(label).source)} is not used: a motion shot's frame is its composition, ${compositionFile(shot)}  (${label})`)
      const frame = shot.kind === 'motion' ? null : frames.get(label)
      const drawn = shot.kind === 'motion' ? Boolean(motion?.found) : Boolean(frame)
      const { who, people: speakable, seen, set } = onScreen.byShot.get(shot.id)
      const model = who ? speakingModel : clipModel
      const joinSeconds = timed[index + 1]?.transitionIn.seconds ?? 0
      let svg = shot.kind === 'motion' && motion?.still ? stillSvg(motion.still, size) : cardSvg(shot, size)
      let regions = []
      let band = null
      if (frame) {
        for (const line of frame.problems) say(line)
        for (const line of frame.warnings) warnings.push(`scene: ${line}  (${label})`)
        if (frame.size && sizeText(frame.size) !== sizeText(size)) say(`the frame is ${sizeText(frame.size)}, but brief.md states Output ${sizeText(size)}. Every frame of a video has its size`)
        if (frame.file && frame.size) {
          const found = await renderSvg(browser, frame)
          for (const line of found.problems) say(line)
          for (const line of found.warnings) warnings.push(`${line}  (${label})`)
          for (const request of found.requests) say(`network: ${request}`)
          regions = found.regions
          svg = frame.svg
          const superRegion = regions.find(region => region.id === 'super')
          if (superRegion) band = bandWords(superRegion.box, frame.size)
        }
      }
      const scene = frame?.kind === 'scene' && frame.file ? frame.scene : null
      // A filmed shot is a photo of people or a place, so its frame is a 3D scene; only a real screen
      // on its own, with the super over it, stays a flat SVG. A split screen is one scene of panels.
      const flatOnly = ['screen', 'super']
      if (shot.kind !== 'motion' && frame?.kind === 'svg' && frame.file && !(shot.realUI && regions.length && regions.every(region => flatOnly.includes(region.id)))) {
        const named = regions.filter(region => !flatOnly.includes(region.id)).map(region => `#${region.id}`).slice(0, 4)
        say(`is filmed, but its frame is a flat SVG${named.length ? ` with ${named.join(', ')}` : ''}: people and places are a 3D scene. Draw ${label}.scene.json in place of ${label}.svg; a split screen is one scene with "panels", each with its own camera and set`)
      }
      if (shot.realUI) {
        const url = screenshotUrl(videoDir, shot.realUI)
        if (!url) say(`realUI names ${shot.realUI}, which is not a PNG, JPEG or WebP file in the video folder`)
        else if (scene) pictures[shot.realUI] = url
        else if (frame?.file && regions.some(region => region.id === 'screen')) svg = await withScreenshot(browser, svg, size, url) ?? svg
      }
      // A filmed shot that matches out of motion graphics starts from their last frame: it needs no start prompt.
      const startsOnGraphics = timed[index - 1]?.kind === 'motion' && shot.kind !== 'motion' && shot.transitionIn.type === 'match'
      const checked = checkShot(shot, { stage, drawn, regions, brief, model, startsOnGraphics, joinSeconds })
      for (const line of checked.problems) say(line)
      for (const line of checked.warnings) warnings.push(`${line}  (${label})`)
      const oldShot = oldTimed?.get(shot.id)
      // A motion shot's frame is its composition: it changed when the round before was built with other HTML.
      const compositionChanged = Boolean(oldShot && hasMotion(shot) && builtBefore && label in builtBefore && (builtBefore[label] ?? null) !== (motion?.composition?.html ?? null))
      const frameChanged = oldShot ? (shot.kind !== 'motion' && frameText(previous, label) !== frameText(roundDir, label)) || compositionChanged : false
      if (shot.approved && oldShot && (lockedFields(oldShot) !== lockedFields(shot) || frameChanged)) {
        say(`is approved and locked, but changed since ${basename(previous)}: ${shotChanges(oldShot, shot, frameChanged).join(', ')}. Copy it from ${basename(previous)} as it was`)
      }
      const move = shot.move ? parseMove(shot.move) : { kind: null, speed: null }
      // Who is in the shot, and the shot it continues from: their pictures go with its sketch.
      for (const id of shot.cast.filter(id => !castById.has(id))) say(`cast names "${id}", who is not in ${round}/cast.json`)
      const people = shot.cast.map(id => castById.get(id)).filter(Boolean).map(person => ({ ...person, lookFile: approvedFile(looks, person.id) }))
      const followedAt = shot.follows ? timed.findIndex(item => item.id === shot.follows) : -1
      if (shot.follows && !(followedAt >= 0 && followedAt < index)) say(`follows "${shot.follows}", which is not a shot before it in ${board.variant}`)
      const followed = followedAt >= 0 && followedAt < index ? { label: `${board.variant}--${timed[followedAt].id}`, n: followedAt + 1 } : null
      for (const person of cast.people.filter(person => !shot.cast.includes(person.id) && new RegExp(`\\b${person.name}\\b`, 'i').test(`${shot.action} ${pictureText(shot.start)}`))) {
        warnings.push(`prompt: the shot names ${person.name}, but its cast does not list "${person.id}", so ${person.name}'s look is not sent with it  (${label})`)
      }
      const hook = isHook(shot)
      const drawPicture = stage !== 'concepts' && shot.still === 'generate' && !shot.realUI
      const partsOf = text => (text ? pictureParts(shot, text, { brief, people, followed, band, hook, speaks: brief.told && who ? (who.id === NARRATOR.id ? 'The person' : who.name) : null }) : null)
      const startParts = drawPicture ? partsOf(shot.start) : null
      const endParts = stage !== 'concepts' && hasFootage(shot) && model?.end ? partsOf(shot.end) : null
      const promptCheck = startParts && drawn ? checkPrompt(startParts, { angle: shot.angle }) : []
      for (const line of promptCheck) warnings.push(`prompt: the picture prompt: ${line.text}  (${label})`)
      for (const line of endParts && drawn ? checkPrompt(endParts, { angle: shot.angle }) : []) warnings.push(`prompt: the end picture prompt: ${line.text}  (${label})`)
      const references = shotReferences(people, followed, shot.referenceImages)
      const prompts = stage === 'concepts'
        ? {}
        : {
            start: startParts ? joinParts(startParts) : null,
            end: endParts ? joinParts(endParts) : null,
            motion: motionPrompt(shot),
            negative: model?.negative ? shot.negative || null : null,
          }
      const changes = oldTimed ? shotChanges(oldShot, shot, frameChanged) : []
      // Each take with the key of the picture it started from, as build.mjs keys the round's pictures.
      // Who says the line in the picture, what their clip is made to follow, and whether a clip's own voice is the shot's.
      const sayable = spoken && shot.vo ? spoken.lines.filter(line => line.shot === shot.id).map(line => ({ speaker: line.speaker.id, voice: spoken.scene && line.cut ? { src: line.cut.src } : null })) : null
      const laidLine = voice.chosen?.lines.find(line => line.shot === shot.id)
      // While a clip's own voice plays, the voice-over's line can still make another clip, as long as the line.
      const itself = ownVoices.has(shot.id)
      const cut = itself ? (leftOut.has(shot.id) ? null : cutFor(voice.chosen, shot.id, spokenLine(shot, brief))) : voiceIn(shot)
      const mixed = new Set(sayable?.map(line => line.speaker)).size > 1 && !voice.chosen?.scene
      const sound = who && cut && !mixed ? lineSound(shot, who, { voice: cut, lines: spoken?.scene && voice.chosen?.scene ? sayable : null, parts: laidLine?.parts, starts: itself ? null : starts, end: itself ? Infinity : shot.duration + joinSeconds }) : null
      const speech = who ? { by: itself ? 'clip' : 'voice', leftOut: leftOut.has(shot.id), sound: sound?.file ? sound : null, needs: sound?.needs ?? null, fault: ownVoices.get(shot.id)?.voice.fault ?? null } : null
      const odd = record => speechStale(record, { who, said: spokenLine(shot, brief), told: brief.told, ...(itself || !sound?.file ? {} : { sound }), seconds: shot.duration })
      const shotClips = stage === 'concepts' ? [] : clipsFor(shot.id, prompts.motion, clips, odd).map(clip => (clip.still ? { ...clip, stillKey: pictureKey(videoDir, clip.still) } : clip))
      const avoid = scene ? [] : regions.flatMap(region => region.texts ?? []).map(box => [box.x, box.y, box.x + box.w, box.y + box.h])
      const view = frame?.camera ?? scene?.panels?.[0].camera
      const lens = view?.lens ?? lensOf(view, size)
      const marks = shotMarks(shot.kind === 'motion' ? { ...shot, move: '' } : shot, index + 1, size, { lens, avoid })
      // A label is for people, who need a name; the start prompt carries the description.
      for (const region of regions.filter(item => (item.label.match(/[\p{L}\p{N}']+/gu) ?? []).length > 3 || item.label.length > 24)) {
        warnings.push(`layout: the label of #${region.id}, "${region.label}", is long. Name it in one to three words, such as "Glass door" or "Phone · real screen"  (${label})`)
      }
      // The super sits still on the video while the camera moves under it, so it keeps off the real
      // screen all through the move. A screen that fills the frame leaves no clear part, so the super
      // goes over it.
      const superRegion = regions.find(region => region.id === 'super')
      const screenRegion = regions.find(region => region.id === 'screen')
      const fills = screenRegion && screenRegion.box.w * screenRegion.box.h >= 0.9 * size[0] * size[1]
      if (superRegion && screenRegion && !fills && overlap(superRegion.box, overMove(screenRegion.box, move, lens, size))) {
        say(`#super covers the real screen${move.kind && move.kind !== 'static' ? ' at some point in the camera move' : ''}. Move the band to a clear part of the frame${move.kind && move.kind !== 'static' ? ', away from where the screen is by the end of the move' : ''}`)
      }
      shotsOut[label] = {
        ...shot,
        // The headline and caption as drawn, for the checks: [{ id, box }] in pixels.
        texts: regions.filter(region => region.id === 'super' || region.id === 'caption').map(region => ({ id: region.id, box: region.box })),
        label,
        variant: board.variant,
        n: index + 1,
        drawn,
        meter: voMeter(shot),
        moveKind: move.kind,
        moveSpeed: move.speed,
        plain: plainShot({ ...shot, moveKind: move.kind, moveSpeed: move.speed, changes }, index < timed.length - 1 ? index + 2 : null, timed[index + 1]?.transitionIn),
        transitionIn: { ...shot.transitionIn, name: transitionName(shot.transitionIn), color: shot.transitionIn.color ?? (TRANSITIONS[shot.transitionIn.type].colour ? joinColour(board.variant, timed[index - 1], shot) : null) },
        joinColour: index ? joinColour(board.variant, timed[index - 1], shot) : null,
        composition: motion?.composition ?? null,
        overlayStill: shot.kind === 'footage+motion' ? motion?.still ?? null : null,
        hook,
        // The clip's length on each model, by id, the shortest it takes that covers the shot, or null
        // when its clips are too short: what a Make on the model picked asks for and costs.
        clipSeconds: Object.fromEntries([...VIDEO_MODELS, ...(who ? SPEAKING_MODELS : [])].map(each => [each.id, clipSeconds(each, itself && cut && each.speaks === 'sound' ? cut.seconds + PAUSE_ROOM : shot.duration, joinSeconds)])),
        // Who speaks on camera, { id, name } or null, and everyone who could; speech says what their clip follows (talking.mjs).
        onCamera: who,
        speakable,
        // The people in the picture who have a line here that nobody says on camera, for the word before their clip is made.
        unsaid: who || (set === 'user' && camera[shot.id] === false) || (brief.told === 'voice-over' && brief.toldBy === 'user') ? [] : seen,
        speech,
        prompts,
        parts: startParts,
        promptCheck,
        cast: people.map(person => person.id),
        follows: followed?.label ?? null,
        references,
        realScreen: Boolean(shot.realUI),
        band,
        spoken: spokenLine(shot, brief),
        // Who says each line, on a board that names a speaker, with the line's own sound and its draft.
        ...(spoken && shot.vo ? { lines: spoken.lines.filter(line => line.shot === shot.id).map(({ k, speaker, vo, spoken: said, pause, cut }) => ({ k, speaker: speaker.id, name: speaker.name, vo, spoken: said, pause, voice: spoken.scene && cut ? { src: cut.src, seconds: cut.seconds } : null, draft: soundOf(lineDrafts, shot.id, k) })) } : {}),
        // The shot's line in the take the board plays, while it says the words; and whether the words
        // changed since that take.
        voice: voiceIn(shot),
        voiceStale: Boolean(shot.vo) && !ownVoices.has(shot.id) && !leftOut.has(shot.id) && stale,
        // The free draft of a line no take says, { src, seconds, words }: for the studio to play, never for
        // the film or the export.
        draft: draftOf(drafts.get(shot.id)),
        clips: shotClips,
        // The file of the take the shot plays, in the studio, the film and the export.
        clipChosen: stage === 'concepts' ? null : chosenClip(shot.id, prompts.motion, clips, clipUse, record => goes.get(shot.id)(record) && !odd(record)),
        attempts: stage === 'concepts' ? null : { picture: attempts.pictures.get(shot.id) ?? [], clip: attempts.clips.get(shot.id) ?? [] },
        oldPicture: oldPicture(shotClips, label, roundDir, videoDir),
        changes,
        regions,
        superBox: percentBox(regions.find(region => region.id === 'super')?.box, size),
        thumb: await thumbnail(browser, shot.kind === 'footage+motion' && motion?.still ? onSketch(svg, motion.still, size) : svg, size, { labels: !drawn }),
        // A filmed shot with graphics on top, as Blockout's strip shows it: the sketch alone.
        sketchThumb: shot.kind === 'footage+motion' && motion?.still ? await thumbnail(browser, svg, size, { labels: !drawn }) : null,
        overlay: overlaySvg(marks, size, shot.realUI ? regions.find(region => region.id === 'screen')?.box : null),
        // The set a 3D frame was drawn from, for the studio to play the camera move live.
        // A split screen has no one camera to move, so it plays as its frame, as a flat one does.
        set: scene && !scene.panels ? { scene, regions: regionsOf(scene), screens: shot.realUI && pictures[shot.realUI] ? { screen: shot.realUI } : {} } : null,
      }
      screens.push({ label, svg })
    }
    const removed = oldTimed ? [...oldTimed.keys()].filter(id => !timed.some(shot => shot.id === id)) : []
    // Whether each shot shows subtitles; the logo beat and the end card say their words themselves. And
    // its line in phrases, as the subtitles split it, for the words under the voice track.
    const cards = cardsOf(timed)
    for (const shot of timed) {
      const shown = shotsOut[`${board.variant}--${shot.id}`]
      shown.subtitleState = subtitleState(shown, { card: cards.has(shot) })
      shown.phrases = linePhrases(shown).map(words => ({ text: words.map(word => word.text).join(' '), start: words[0].start, end: words[words.length - 1].end }))
    }
    const checks = stage === 'concepts' ? [] : await boardChecks(timed.map(shot => shotsOut[`${board.variant}--${shot.id}`]), { brief, size, total, browser, videoDir, problems, warnings })
    // The subtitle track, in the shape export burns in: { on, chunks }.
    const subtitles = stage === 'concepts' ? { on: false, chunks: [] } : subtitleTrack(timed.map(shot => shotsOut[`${board.variant}--${shot.id}`]), { on: brief.subtitles, total, byLine })
    // The same with the draft's lines, each at its shot, for the studio alone.
    const draftSubtitles = stage !== 'concepts' && drafts.size ? subtitleTrack(timed.map((shot) => {
      const shown = shotsOut[`${board.variant}--${shot.id}`]
      return { ...shown, voice: shown.voice ?? shown.draft }
    }), { on: brief.subtitles, total, byLine: true }) : null
    const secondsOf = line => countWords(line.vo) / PACE
    boardsOut.push({ ...(spoken?.scene ? { speakers: speakersShown(spoken, board.variant, { attempts: attempts.takes.get(board.variant) ?? [], secondsOf }) } : spoken ? { voice: soloVoice(spoken.everyone[0]) } : {}), ...(leftOut.size && spoken?.scene ? { drafts: spoken.everyone.map(({ tone, all }) => ({ tone, lines: all.map(line => ({ label: `${board.variant}--${line.shot}`, k: line.k })) })) } : {}), variant: board.variant, total, labels: timed.map(shot => `${board.variant}--${shot.id}`), removed, takes: voice.takes.map(take => takeShown(take, lines)), take: voice.chosen?.src ?? null, attempts: attempts.takes.get(board.variant) ?? [], checks, subtitles, draftSubtitles, music: board.music, like: board.like, byLine, followsVoice: board.scriptApproved })
  }
  // How the video is told, for the studio: guess what an older brief's Type: comes to, before what Undo puts back, and
  // plans what a change to each other kind does to what is made (told-plan.mjs).
  const told = {
    as: brief.told,
    by: brief.toldBy,
    guess: brief.told ?? (TALKING.test(brief.type ?? '') ? 'ugc' : 'voice-over'),
    before: toldFile.steps.length ? { as: toldFile.steps.at(-1).as ?? kindOf(toldFile.steps.at(-1).line) } : null,
    needs: stage === 'concepts' ? null : toldNeeds(timedBoards, { brief, cast: cast.people, picked: camera }),
    plans: stage === 'concepts' ? null : toldPlans(timedBoards.map(({ board, timed }) => ({ board, shots: timed.map(shot => shotsOut[`${board.variant}--${shot.id}`]) })), { brief, cast: cast.people, picked: camera, clips, use: clipUse, chosen: toldFile.chosen, clipModel, speakingModel, voiceModel, text: briefText(videoDir) }),
  }
  if (stage === 'concepts' && !reelOnly && brief.exists && !brief.told && !brief.toldProblem) warnings.push(`told: brief.md has no "Told as:" line. Write "Told as: ${KINDS.join('", "Told as: ')}", what the user asked for or else what fits, before the ideas`)
  const drawnAny = Object.values(shotsOut).some(shot => shot.drawn)
  // The Export step's film of each board: its renders, and what it would show in place of what is
  // missing, with the start picture each shot has now; the studio adds the shots with no clip, which
  // it counts live. A render is stale when the board now plans a film with another stamp, with the
  // start pictures it was rendered with; one from before stamps, when it is from another round.
  const films = readFilms(videoDir)
  const music = readMusic(videoDir)
  const briefBed = musicBed({ takes: [], use: null }, brief, videoDir)
  for (const out of stage === 'concepts' ? [] : boardsOut) {
    const planned = { board: { boards: boardsOut, music }, shots: shotsOut, brief, size }
    const plan = planFilm(planned, out.variant, { videoDir, round })
    const renders = films[out.variant] ?? {}
    for (const render of Object.values(renders)) {
      const now = Object.keys(render.pictures ?? {}).length ? planFilm(planned, out.variant, { videoDir, round, pictures: render.pictures }) : plan
      render.check = keptNow(render.check, shotsOut)
      render.stale = render.stamp ? filmStamp(now, videoDir) !== render.stamp : render.round !== round
    }
    out.film = { renders, missing: plan.missing, music: plan.music.line }
  }
  return {
    brief,
    stage,
    size,
    folders,
    problems,
    warnings,
    // What the brand file gives this video, and the user's rules no check here tests, for round.mjs to print.
    brandNotes: brandLines(videoDir, { say: brief.brandSay, tested: rule => stage === 'round' && rule.check in CHECKS && (rule.check !== 'no-headline' || brief.subtitles) }),
    screens,
    shots: shotsOut,
    board: {
      stage: stage === 'concepts' ? 'concepts' : drawnAny ? 'board' : boards.length && boards.every(board => board.scriptApproved) ? 'sound' : 'script',
      // The video the user likes, as the Idea step shows it, and whether the page has no ideas yet.
      reel: stage === 'concepts' ? reelShown(videoDir) : null,
      reelOnly,
      told,
      target: reelOnly ? null : brief.length,
      pace: PACE,
      look: Boolean(brief.look),
      size: shape(size),
      // The frame in pixels, [width, height], for the words drawn on it at its own size.
      frame: size,
      // The model each step makes with: the one picked in the studio, else its default. build.mjs sets
      // the picture's, as Make the picture's models are blockout's.
      picks: { voice: voiceModel.id, picture: picks.picture ?? null, clip: clipModel.id, speaking: speakingModel.id, music: picks.music ?? videoMusicModel(music) },
      models: videoModelChoices(),
      speakingModels: videoModelChoices(SPEAKING_MODELS),
      transitions: TRANSITIONS,
      ease: TRANSITION_EASE,
      motionKit: brief.motionKit,
      hyperframes: brief.hyperframes,
      cast: castShown(cast.people, looks, id => Object.values(shotsOut).filter(shot => shot.cast.includes(id)).map(shot => shot.label), videoDir),
      // The film's music bed: its takes, the one that plays, how loud and from where, the brief's Music:
      // file that plays while no take is chosen and the gain that evens it, every try made, how the
      // animatic plays a bed, and what the music card offers, each model priced for each
      // board's length.
      music: { ...music, brief: briefBed.file, briefGain: briefBed.gain ?? 0, attempts: attempts.music.get('film') ?? [], levels: MUSIC_LEVELS, ramp: MUSIC_RAMP, release: MUSIC_RELEASE, hold: MUSIC_HOLD, fade: MUSIC_FADE, parts: MUSIC_PARTS, model: picks.music ?? videoMusicModel(music), models: musicModelChoices(Object.fromEntries(boardsOut.map(item => [item.variant, item.total]))) },
      voice: { speech: localSpeech() ? null : { model: SPEECH_MODEL.id, perMinute: SPEECH_MODEL.perMinute }, model: voiceModel.id, models: VOICE_MODELS.map(({ id, name, pricePerThousand, typical }) => ({ id, name, pricePerThousand, typical })), name: brief.voice.name ?? DEFAULT_VOICE, direction: brief.voice.direction ?? DEFAULT_DIRECTION, language: brief.voice.language, pricePerThousand: voiceModel.pricePerThousand, typical: voiceModel.typical, lead: takeText(brief.voice.direction, []).length, ...(boardsOut.some(item => item.speakers) ? { choices: voiceChoices() } : {}) },
      from: previous ? basename(previous) : null,
      spent: spentOn(videoDir),
      boards: boardsOut,
      pictures,
      // Where the apps' buttons and text cover the frame, in percent, for the studio's overlay; and the
      // brand colours, the first of which marks a headline's accent words.
      safe: safeZonesShown(size),
      // Where subtitles sit, in percent of the frame.
      subtitleBox: subtitleBoxShown(size),
      brand: brief.brand,
      // The brief's display font for the subtitles and supers, { family, src }, src a data: URL.
      displayFont: font ? { family: brief.displayFont.family, src: font } : null,
      shots: Object.fromEntries(Object.entries(shotsOut).map(([label, { regions: _regions, texts: _texts, ...shot }]) => [label, shot])),
    },
  }
}

// The voice of a board whose every line one named speaker says: one take, in their voice.
const soloVoice = speaker => ({ name: speaker.voice, sounds: voiceSounds(speaker.voice), direction: speaker.direction ?? DEFAULT_DIRECTION, lead: takeText(speaker.direction, []).length })

function soundOf(lineDrafts, shot, k) {
  const draft = [...lineDrafts].find(([line]) => line.shot === shot && line.k === k)?.[1]
  return draft ? { src: draft.src, seconds: draft.seconds } : null
}

const draftOf = line => (line ? { src: line.src, seconds: line.seconds, words: line.words } : null)

// A board's checks, with the share of each brand colour in its hook's newest picture, else its frame.
// Each open check is a "check:" warning too, so verify.mjs prints it; an allow that names no check is
// a problem.
async function boardChecks(shots, { brief, size, total, browser, videoDir, problems, warnings }) {
  const hooks = new Set((shots.some(shot => shot.part) ? shots.filter(shot => shot.part === 'hook') : shots.slice(0, 1)).map(shot => shot.label))
  const looked = []
  for (const shot of shots) {
    looked.push({ ...shot, colours: hooks.has(shot.label) && brief.brand.length ? await colourShares(browser, newestPicture(videoDir, shot.label) ?? shot.thumb, brief.brand) : null })
  }
  const { checks, problems: wrong } = checkBoard({ shots: looked, brief, size, total, rules: rulesFor(videoDir).rules })
  problems.push(...wrong)
  for (const check of checks.filter(item => !item.kept)) warnings.push(`check: shot ${check.n}: ${check.text}  (${check.label})`)
  return checks
}

// The newest picture made for a shot, in any round, as a data: URL; null with none.
function newestPicture(videoDir, label) {
  const dir = join(videoDir, GENERATED_DIR)
  if (!existsSync(dir)) return null
  let newest = null
  for (const file of readdirSync(dir).filter(name => name.endsWith('.json'))) {
    let record
    try { record = JSON.parse(readFileSync(join(dir, file), 'utf8')) }
    catch { continue }
    if (record?.label !== label || !record.file?.endsWith('.png') || !existsSync(join(dir, record.file))) continue
    if (!newest || String(record.created).localeCompare(String(newest.created)) > 0) newest = record
  }
  return newest ? `data:image/png;base64,${readFileSync(join(dir, newest.file)).toString('base64')}` : null
}

// How a 3D frame is drawn for its shot. A camera that frames an object takes the shot's size and
// angle; one placed by hand keeps its place, with a warning. A real UI shot needs #screen to be a
// phone or laptop, and its screenshot goes on that screen. The labels keep off the marks over the
// frame and off the screen.
function sceneForShot(scene, { shot, number }, { size, videoDir }) {
  const problems = []
  const warnings = []
  // Each camera of a split screen frames its panel's subject at the shot's size and angle.
  const shotCamera = (camera, name = '') => {
    if (camera.frame === undefined) {
      warnings.push(`${name}the camera is placed by hand, so the shot's size and angle do not move it. Frame the subject with "camera": { "frame": "<id>" }`)
      return camera
    }
    return { ...camera, ...(shot.size && { size: shot.size }), ...(shot.angle && { angle: shot.angle }) }
  }
  if (shot.size && !shotSize(shot.size) && [scene, ...(scene.panels ?? [])].some(view => view.camera?.frame !== undefined)) warnings.push(`the shot size "${shot.size}" is not one the camera knows (${Object.keys(SHOT_SIZES).join(', ')}), so it frames a medium shot`)
  const framed = scene.panels
    ? { panels: scene.panels.map((panel, index) => ({ ...panel, camera: shotCamera(panel.camera, `panel ${index + 1}: `) })) }
    : { camera: shotCamera(scene.camera) }
  const screens = {}
  if (shot.realUI) {
    const device = (scene.panels ? scene.panels.flatMap(panel => panel.objects) : scene.objects).find(object => object.id === 'screen')
    const url = screenshotUrl(videoDir, shot.realUI)
    if (!['phone', 'laptop'].includes(device?.shape)) problems.push('a real UI shot needs a phone or laptop with the id "screen", so the screenshot goes on its screen')
    else if (url) screens.screen = url
  }
  const { clear } = shotMarks(shot, number, size, { lens: lensOf(framed.camera ?? framed.panels[0].camera, size) })
  // A storyboard frame has the plain look unless it says otherwise: grey surfaces apart, a faint floor.
  return { scene: { ...scene, ...framed, checker: scene.checker ?? 'floor' }, screens, clear, keepOff: ['screen'], problems, warnings }
}

// The still the shot's newest clip started from, when an earlier round made it: { src, round,
// sameSketch }, sameSketch when the frame has not changed since. The Picture step shows it, so it
// never says a picture is used without showing it.
function oldPicture(shotClips, label, roundDir, videoDir) {
  const clip = shotClips.find(item => item.still && item.round && item.round !== basename(roundDir) && existsSync(join(videoDir, GENERATED_DIR, item.still)))
  if (!clip) return null
  return { src: `${GENERATED_DIR}/${clip.still}`, round: clip.round, sameSketch: frameText(join(videoDir, clip.round), label) === frameText(roundDir, label) }
}

// Where a box on the start frame goes over a shot's move, as one box round where it starts, where it
// ends and every place between: a move scales or shifts the image evenly, so each corner moves in a
// straight line. { x, y, w, h } in pixels.
function overMove({ x, y, w, h }, { kind, speed }, lens, [width, height]) {
  const end = kind ? moveEnd(kind, speed, lens, width / height) : null
  if (!end) return { x, y, w, h }
  const [left, top, right, bottom] = end
  const [x1, y1] = [(x / width - left) / (right - left) * width, (y / height - top) / (bottom - top) * height]
  const [x2, y2] = [((x + w) / width - left) / (right - left) * width, ((y + h) / height - top) / (bottom - top) * height]
  const box = [Math.min(x, x1), Math.min(y, y1), Math.max(x + w, x2), Math.max(y + h, y2)]
  return { x: box[0], y: box[1], w: box[2] - box[0], h: box[3] - box[1] }
}

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

// A camera's lens in mm: its own, its shot size's, or from its field of view.
function lensOf(camera, [width, height]) {
  if (!camera) return 35
  if (camera.lens) return camera.lens
  if (camera.frame !== undefined) return SHOT_SIZES[shotSize(camera.size) ?? 'MS'].lens
  if (camera.fov) return reach(1, width / height)[1] / Math.tan(camera.fov * Math.PI / 360)
  return 35
}

// The round this one was copied from: round-<n-1>, when it holds boards. Concepts come before round-1
// but are not its source: a round's shots come from the script, not from 4 beats.
function previousRound(roundDir) {
  const from = parentRound(roundDir)
  const before = from ? join(dirname(roundDir), from) : null
  return before && existsSync(before) ? before : null
}

// Where the caption band sits, in words for a prompt: "top centre", or "band across the top".
function bandWords(box, size) {
  const where = place(box, size)
  if (!where.startsWith('full width')) return where
  return `band across the ${/middle/.test(where) ? 'middle' : /top/.test(where) ? 'top' : 'bottom'}`
}

// A box in pixels as percent of the frame, as the studio places the super during the animatic.
function percentBox(box, [width, height]) {
  if (!box) return null
  const percent = (value, whole) => Math.round(value / whole * 1000) / 10
  return { x: percent(box.x, width), y: percent(box.y, height), w: percent(box.w, width), h: percent(box.h, height) }
}

function frameText(roundDir, label) {
  for (const ending of ['.svg', '.scene.json']) {
    const file = join(roundDir, `${label}${ending}`)
    if (existsSync(file)) return readFileSync(file, 'utf8')
  }
  return null
}
