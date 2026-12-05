import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { layout, place, rules, shape } from '../../blockout/scripts/prompt.mjs'
import { renderSvg } from '../../blockout/scripts/render.mjs'
import { readRound } from '../../blockout/scripts/screens.mjs'
import { checkModelIds, checkShot, endPrompt, lockedFields, motionPrompt, PACE, parseMove, passModels, readBoards, readBrief, seconds, shotChanges, spokenLine, startPrompt, timeShots, voMeter } from './board.mjs'
import { cardSvg, overlaySvg, screenshotUrl, thumbnail, withScreenshot } from './frames.mjs'
import { clipsFor, readClips, readVoice, voiceFor } from './media.mjs'
import { clipSeconds, DEFAULT_DIRECTION, DEFAULT_VOICE, PASS_MODELS, PASSES, videoModelChoices, VOICE_MODEL, voiceText } from './video-models.mjs'

// Reads one storyboard round the way round.mjs packs it and verify.mjs and export.mjs check it: the
// brief, every board with its shots timed, each shot's frame as drawn (a blockout SVG or 3D scene,
// the real screenshot put in, or a card when it has none), its regions, prompts and timeline
// picture, what changed since the round before, and every problem and warning. browser is a
// launched Chromium; it draws the frames.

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
  if (!boards.length) problems.push(`no <variant>.board.json in ${round}: write the shots there`)
  for (const board of boards) {
    for (const line of board.problems) problems.push(`${basename(board.file)}: ${line}`)
  }
  problems.push(...checkModelIds(boards.flatMap(board => board.shots), brief))

  // The drawn frames, by label <variant>--<shot id>, as blockout reads them.
  const frames = new Map((await readRound(roundDir)).map(screen => [screen.label, screen]))
  const labels = new Set(boards.flatMap(board => board.shots.map(shot => `${board.variant}--${shot.id}`)))
  for (const label of frames.keys()) {
    if (!labels.has(label)) problems.push(`${basename(frames.get(label).source)} belongs to no shot: name a frame <variant>--<shot id>, as a shot in <variant>.board.json`)
  }

  // The clips and VO made so far, by shot id. A VO clip of the words the voice reads now gives the
  // shot's VO its measured length in place of the estimate.
  const clips = readClips(videoDir)
  const voice = readVoice(videoDir)
  const heard = shots => Object.fromEntries(shots.map(shot => [shot.id, voiceFor(shot.id, spokenLine(shot, brief), voice).voice?.seconds]).filter(([, value]) => Number.isFinite(value)))
  if (stage === 'round' && !brief.voice.direction && boards.some(board => board.shots.some(shot => shot.vo))) warnings.push(`voice: brief.md has no Voice paragraph, so VO clips use "${DEFAULT_DIRECTION}" Say who speaks, how and at what pace`)

  const previous = previousRound(roundDir)
  const before = previous ? readBoards(previous) : []
  const shotsOut = {}
  const screens = []
  const boardsOut = []
  for (const board of boards) {
    const timed = timeShots(board.shots, heard(board.shots))
    const drawnCount = timed.filter(shot => frames.has(`${board.variant}--${shot.id}`)).length
    if (stage === 'round' && drawnCount && drawnCount < timed.length) {
      for (const shot of timed.filter(shot => !frames.has(`${board.variant}--${shot.id}`))) problems.push(`${board.variant}: shot ${shot.id} has no frame, while other shots have one. Draw ${board.variant}--${shot.id}.svg`)
    }
    const old = before.find(item => item.variant === board.variant) ?? (before.length === 1 ? before[0] : null)
    const oldTimed = old ? new Map(timeShots(old.shots).map(shot => [shot.id, shot])) : null
    const total = timed.reduce((sum, shot) => sum + shot.duration, 0)
    if (stage === 'round' && brief.length && Math.abs(total - brief.length) > 0.5) warnings.push(`timing: ${board.variant} runs ${seconds(total)} against a target of ${seconds(brief.length)}`)
    for (const [index, shot] of timed.entries()) {
      const label = `${board.variant}--${shot.id}`
      const say = line => problems.push(`${label}: ${line}`)
      const frame = frames.get(label)
      const drawn = Boolean(frame)
      const models = passModels(shot, brief)
      const model = models.final
      let svg = cardSvg(shot, size)
      let regions = []
      let band = null
      let layoutParagraphs = null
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
          if (superRegion) band = `the ${place(superRegion.box, frame.size)}`
          const scene = frame.kind === 'scene' ? frame.scene : null
          layoutParagraphs = { layout: layout(frame.size, regions.filter(region => region.id !== 'super'), scene), rules: rules(scene) }
        }
      }
      if (shot.realUI) {
        const url = screenshotUrl(videoDir, shot.realUI)
        if (!url) say(`realUI names ${shot.realUI}, which is not a PNG, JPEG or WebP file in the video folder`)
        else if (frame?.file && regions.some(region => region.id === 'screen')) svg = await withScreenshot(browser, svg, size, url) ?? svg
      }
      const checked = checkShot(shot, { stage, drawn, regions, brief, models: [models.draft, models.final] })
      for (const line of checked.problems) say(line)
      for (const line of checked.warnings) warnings.push(`${line}  (${label})`)
      const oldShot = oldTimed?.get(shot.id)
      const frameChanged = oldShot ? frameText(previous, label) !== frameText(roundDir, label) : false
      if (shot.approved && oldShot && (lockedFields(oldShot) !== lockedFields(shot) || frameChanged)) {
        say(`is approved and locked, but changed since ${basename(previous)}: ${shotChanges(oldShot, shot, frameChanged).join(', ')}. Copy it from ${basename(previous)} as it was`)
      }
      const prompts = stage === 'concepts'
        ? {}
        : {
            start: startPrompt(shot, brief, { layoutParagraphs, band }),
            end: model?.end ? endPrompt(shot, brief, { layoutParagraphs, band }) : null,
            motion: motionPrompt(shot, model),
            negative: model?.negative ? shot.negative || null : null,
          }
      shotsOut[label] = {
        ...shot,
        label,
        variant: board.variant,
        n: index + 1,
        drawn,
        meter: voMeter(shot),
        moveKind: shot.move ? parseMove(shot.move).kind : null,
        model: model.id,
        models: { draft: models.draft.id, final: model.id },
        clip: clipSeconds(model, shot.duration),
        clipSeconds: Object.fromEntries(PASSES.map(pass => [pass, clipSeconds(models[pass], shot.duration)])),
        prompts,
        spoken: spokenLine(shot, brief),
        ...voiceFor(shot.id, spokenLine(shot, brief), voice),
        clips: stage === 'concepts' ? [] : clipsFor(shot.id, prompts.motion, clips),
        changes: oldTimed ? shotChanges(oldShot, shot, frameChanged) : [],
        regions,
        superBox: percentBox(regions.find(region => region.id === 'super')?.box, size),
        thumb: await thumbnail(browser, svg, size, { labels: !drawn }),
        overlay: overlaySvg(shot, index + 1, size),
      }
      screens.push({ label, svg })
    }
    const removed = oldTimed ? [...oldTimed.keys()].filter(id => !timed.some(shot => shot.id === id)) : []
    boardsOut.push({ variant: board.variant, total, labels: timed.map(shot => `${board.variant}--${shot.id}`), removed })
  }
  const drawnAny = Object.values(shotsOut).some(shot => shot.drawn)
  return {
    brief,
    stage,
    size,
    problems,
    warnings,
    screens,
    shots: shotsOut,
    board: {
      stage: stage === 'concepts' ? 'concepts' : drawnAny ? 'board' : 'script',
      target: brief.length,
      pace: PACE,
      look: Boolean(brief.look),
      size: shape(size),
      passes: Object.fromEntries(PASSES.map(pass => [pass, brief[pass] ?? PASS_MODELS[pass]])),
      models: videoModelChoices(),
      voice: { model: VOICE_MODEL.id, name: brief.voice.name ?? DEFAULT_VOICE, direction: brief.voice.direction ?? DEFAULT_DIRECTION, pricePerThousand: VOICE_MODEL.pricePerThousand, lead: voiceText(brief.voice.direction, '').length },
      from: previous ? basename(previous) : null,
      boards: boardsOut,
      shots: Object.fromEntries(Object.entries(shotsOut).map(([label, { regions: _regions, ...shot }]) => [label, shot])),
    },
  }
}

// The round this one was copied from: round-<n-1>, when it holds boards. Concepts come before round-1
// but are not its source: a round's shots come from the script, not from 4 beats.
function previousRound(roundDir) {
  const number = /^round-(\d+)$/.exec(basename(roundDir))?.[1]
  if (!number || Number(number) < 2) return null
  const before = join(dirname(roundDir), `round-${Number(number) - 1}`)
  return existsSync(before) ? before : null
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
