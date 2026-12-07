import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CHECK_MODEL } from './check.mjs'
import { DEFAULT_MODEL, findModel, modelChoices } from './models.mjs'
import { readTexts } from './text.mjs'

// Images an image model drew from a blockout, kept in <image folder>/generated/: one PNG per image,
// <round>-<label>-<n>.png, as it came back, and beside it a .json with how it was made. Nothing here
// is ever overwritten: a new image takes the next n.

export const GENERATED_DIR = 'generated'

export function resultPrefix(round, label) {
  return `${round}-${label}-`
}

// The PNG and .json files for the next image of a round's screen, n after the highest kept.
export function nextResultNumber(imageDir, round, label) {
  const dir = join(imageDir, GENERATED_DIR)
  if (!existsSync(dir)) return 1
  const prefix = resultPrefix(round, label)
  const taken = readdirSync(dir)
    .filter(file => file.startsWith(prefix))
    .map(file => /^(\d+)\.(?:png|json)$/.exec(file.slice(prefix.length))?.[1])
    .filter(Boolean)
    .map(Number)
  return Math.max(0, ...taken) + 1
}

// The model for an image: the one named in brief.md's "Model: <id>" line, else the default.
export function briefModel(imageDir) {
  const brief = join(imageDir, 'brief.md')
  if (!existsSync(brief)) return DEFAULT_MODEL
  const id = /^[\s>*_-]*model[*_]*\s*:[*_]*\s*`?([\w./-]+)`?\s*$/im.exec(readFileSync(brief, 'utf8'))?.[1]
  return id && findModel(id) ? id : DEFAULT_MODEL
}

// The .json of every image kept for one round, newest first.
export function readRecords(imageDir, round) {
  const dir = join(imageDir, GENERATED_DIR)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter(file => file.startsWith(`${round}-`) && file.endsWith('.json'))
    .map(file => JSON.parse(readFileSync(join(dir, file), 'utf8')))
    .filter(result => result.round === round && existsSync(join(dir, result.file)))
    .sort((a, b) => b.created.localeCompare(a.created) || b.file.localeCompare(a.file, undefined, { numeric: true }))
}

// Every image kept for one round, newest first, each its .json with the PNG as a data: URL in src,
// so the studio shows and downloads it from the round file with no server.
export function readResults(imageDir, round) {
  return readRecords(imageDir, round).map(result => ({ ...result, src: `data:image/png;base64,${readFileSync(join(imageDir, GENERATED_DIR, result.file)).toString('base64')}` }))
}

// What a blockout round packs for Generate: the models to pick from, each with its price for each
// screen, the image's model, the round's results, the text layers set over them, and whether the brief
// asks for words and a logo over the image. canvas and prompts are the round's, by label: each screen's
// [width, height] and { text, references, check }, references the images a storyboard shot sends after
// its sketch, and check whether its pictures are checked, which adds the check's price.
export function generatedFor(imageDir, round, { canvas, prompts }) {
  const screens = Object.fromEntries(Object.entries(canvas).map(([label, size]) => [label, { size, prompt: prompts[label]?.text ?? '', references: 1 + (prompts[label]?.references?.length ?? 0), extra: prompts[label]?.check ? CHECK_MODEL.price : 0 }]))
  return { models: modelChoices(screens), model: briefModel(imageDir), results: readResults(imageDir, round), texts: readTexts(imageDir, round), words: briefWords(imageDir) }
}

// Whether brief.md asks for words or a logo over the image: a "Text:" or "Logo:" line that says more
// than none. With neither, the studio's Use this picture exports the picture as it is.
export function briefWords(imageDir) {
  const brief = join(imageDir, 'brief.md')
  const text = existsSync(brief) ? readFileSync(brief, 'utf8') : ''
  const says = (name) => {
    const value = new RegExp(`^[\\s>*_-]*${name}[*_]*\\s*:[*_]*(.*)$`, 'im').exec(text)?.[1].trim() ?? ''
    return Boolean(value) && !/^(none|no|n\/a|-|—)\.?$/i.test(value)
  }
  return { text: says('text'), logo: says('logo') }
}

// A built round as the studio shows it, read from its round file: each screen's SVG, its size, and
// its prompt. Generate sends exactly this image and prompt, so what goes to the model is what the
// user sees, whatever changed in the folder since the build.
export function readBuiltRound(htmlFile) {
  if (!existsSync(htmlFile)) return null
  const html = readFileSync(htmlFile, 'utf8')
  const constant = (name, text) => {
    const line = new RegExp(`^const ${name} = (.*);$`, 'm').exec(text)
    return line ? JSON.parse(line[1]) : undefined
  }
  const screenPage = constant('SCREEN', html)
  const canvas = constant('CANVAS', html)
  const prompts = constant('PROMPTS', html)
  const svgs = typeof screenPage === 'string' ? constant('SCREENS', screenPage) : undefined
  if (!canvas || !prompts || !svgs) return null
  return { canvas, prompts, svgs }
}
