import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { assetUrls, inlinePage, measurePage } from './page.mjs'
import { briefText } from '../../design-loop/scripts/brand-file.mjs'
import { readStyle } from './prompt.mjs'
import { loadScene, sceneToSvg } from './scene.mjs'

const SCREEN_SEPARATOR = '--'
const SCENE = '.scene.json'
const PAGE = '.html'

// The three kinds of blockout, by the value of brief.md's Medium line, which stays 3D or SVG so every
// lab from before still builds. files is the kind of file each variant is: a Photo is a 3D scene and a
// Graphic an SVG, both grey boxes an image model draws over; a Design is an HTML page at the exact size,
// the final image itself.
export const KINDS = {
  '3D': { kind: 'photo', name: 'Photo', files: 'scene' },
  'SVG': { kind: 'graphic', name: 'Graphic', files: 'svg' },
  'HTML': { kind: 'design', name: 'Design', files: 'html' },
}

// Each .svg file in a round folder is one screen, labelled by its file name: "A-split" or, for one
// size of several, "A-split--1080x1920". A 3D variant is a .scene.json file instead; it is drawn
// into an SVG in .build/<round>/, so every Photo or Graphic screen is an SVG from here on. A Design's
// screen is an .html page, kind 'html', whose size is the page's own, measured in Chromium. file is
// the SVG or page to draw, size its viewBox's or page's width and height (null without one), problems
// what keeps it from building, and warnings what a person should know. A scene also has ms, the time
// its render took, camera, the view it was drawn from, which its scene then holds too (a split
// screen's panels each hold their own, and camera is null), and labels,
// each label's box. prepare(label,
// scene), when given, says how to draw a scene: { scene, screens, clear, keepOff } for sceneToSvg,
// with problems and warnings of its own.
export async function readRound(roundDir, { prepare = null } = {}) {
  const screens = readdirSync(roundDir)
    .filter(file => (file.endsWith('.svg') || file.endsWith(SCENE) || file.endsWith(PAGE)) && !file.startsWith('.'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((name) => {
      const source = join(roundDir, name)
      if (name.endsWith('.svg')) {
        const text = readFileSync(source, 'utf8')
        return { label: basename(name, '.svg'), kind: 'svg', source, file: source, svg: text, size: viewBoxSize(text), problems: [], warnings: [] }
      }
      if (name.endsWith(PAGE)) return { label: basename(name, PAGE), kind: 'html', source, file: source, svg: '', html: readFileSync(source, 'utf8'), size: null, problems: [], warnings: [] }
      const { scene, problems } = loadScene(source)
      return { label: basename(name, SCENE), kind: 'scene', source, file: null, svg: '', size: problems.length ? null : scene.size, scene, problems, warnings: [] }
    })
  const scenes = screens.filter(screen => screen.kind === 'scene' && !screen.problems.length)
  const pages = screens.filter(screen => screen.kind === 'html')
  if (pages.length) {
    // The files the round's pages load, each read once for the studio: a page's parts name them by number.
    const assets = new Map()
    const browser = await launchChromium()
    for (const screen of pages) {
      const { size, problems } = await measurePage(browser, screen.file)
      const { parts, problems: inlined } = inlinePage(screen.file, screen.html, assets)
      // What the studio could not take in, such as a font from the network: verify.mjs fails on it.
      Object.assign(screen, { size, page: parts, assets, pageProblems: inlined })
      screen.problems.push(...problems)
    }
    await browser.close()
  }
  if (scenes.length) {
    const buildDir = join(dirname(roundDir), '.build', basename(roundDir))
    mkdirSync(buildDir, { recursive: true })
    const browser = await launchChromium()
    for (const screen of scenes) {
      const prepared = prepare?.(screen.label, screen.scene) ?? {}
      screen.problems.push(...(prepared.problems ?? []))
      screen.warnings.push(...(prepared.warnings ?? []))
      if (prepared.scene) screen.scene = prepared.scene
      const { svg, problems, warnings, ms, camera, cameras, labels } = await sceneToSvg(browser, screen.scene, prepared)
      screen.problems.push(...problems)
      screen.warnings.push(...warnings)
      Object.assign(screen, { ms, camera, labels })
      // The scene keeps the camera it was drawn from, each panel its own: a framing camera becomes the
      // place it was put.
      if (camera) screen.scene = { ...screen.scene, camera }
      if (cameras) screen.scene = { ...screen.scene, panels: screen.scene.panels.map((panel, index) => ({ ...panel, camera: cameras[index] })) }
      if (!svg) continue
      screen.svg = svg
      screen.file = join(buildDir, `${screen.label}.svg`)
      writeFileSync(screen.file, svg)
    }
    await browser.close()
  }
  return screens
}

function viewBoxSize(svg) {
  const viewBox = /<svg\b[^>]*?\sviewBox\s*=\s*["']([^"']+)["']/i.exec(svg)?.[1].trim().split(/[\s,]+/).map(Number)
  return viewBox?.length === 4 && viewBox.every(Number.isFinite) ? [viewBox[2], viewBox[3]] : null
}

export function variantOf(label) {
  return label.split(SCREEN_SEPARATOR)[0]
}

// What a label says of its screen's shape: { size } for pixels, as in "A-split--1080x1920" or
// "A-split--story-1080x1920", or { ratio } for a ratio of numbers under 100, as in "A-split--9x16"
// from the studio's ratio menu. null when it says neither.
export function shapeInName(label) {
  const match = /(\d+)x(\d+)$/.exec(label.split(SCREEN_SEPARATOR)[1] ?? '')
  if (!match) return null
  const pair = [Number(match[1]), Number(match[2])]
  return pair.every(side => side < 100) ? { ratio: pair } : { size: pair }
}

// Whether a size has a ratio, within the pixel its rounding may cost: 1600 x 686 is 21:9.
export function hasRatio([width, height], [across, down]) {
  return Math.abs(width * down / across - height) <= 1 || Math.abs(height * across / down - width) <= 1
}

// The sizes the image must come in, from the "Output: 1080x1350" line of brief.md. Several sizes
// go on the one line: "Output: 1080x1350, 1080x1920".
export function readOutputSizes(imageDir) {
  const brief = join(imageDir, 'brief.md')
  if (!existsSync(brief)) return []
  const line = /^[\s>*_-]*output[*_]*\s*:[*_]*\s*(.+)$/im.exec(readFileSync(brief, 'utf8'))?.[1] ?? ''
  return [...line.matchAll(/(\d+)\s*[x×]\s*(\d+)/g)].map(match => [Number(match[1]), Number(match[2])])
}

// The medium brief.md picks on its "Medium: 3D", "Medium: SVG" or "Medium: HTML" line: '3D', 'SVG',
// 'HTML', the line's own words when it names none of them, or null when there is no line.
export function readMedium(imageDir) {
  const brief = join(imageDir, 'brief.md')
  if (!existsSync(brief)) return null
  const line = /^[\s>*_-]*medium[*_]*\s*:[*_]*\s*(.+)$/im.exec(readFileSync(brief, 'utf8'))?.[1].trim()
  if (!line) return null
  return /\b3d\b/i.test(line) ? '3D' : /\bsvg\b/i.test(line) ? 'SVG' : /\bhtml\b/i.test(line) ? 'HTML' : line
}

// The kind brief.md picks, a value of KINDS, or null for no Medium line or one that names no kind.
export function readKind(imageDir) {
  return KINDS[readMedium(imageDir)] ?? null
}

// The brand colours of the brief's "Colours: Paper #F4EFE6, Ink #1E2A24" line, for a Design's
// Background swatches, else of the repo's brand file: [{ name, hex }], hex as #RRGGBB in capitals, the
// line's order. [] with neither.
export function readColours(imageDir) {
  const line = /^[\s>*_-]*colou?rs[*_]*\s*:[*_]*\s*(.+)$/im.exec(briefText(imageDir))?.[1] ?? ''
  const long = hex => (hex.length === 3 ? [...hex].map(digit => digit + digit).join('') : hex).toUpperCase()
  return [...line.matchAll(/([^,;#]*?)\s*#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map(([, name, hex]) => ({ name: name.replace(/^[\s(,;:-]+|[\s(:-]+$/g, '') || `#${long(hex)}`, hex: `#${long(hex)}` }))
}

// Whether a round's files are the kind the Medium line names. problem, when they are not, says how to
// fix it: verify.mjs fails on it, and round.mjs only warns, so a lab from before still builds. warning
// is for a brief with no Medium line, or one that names no kind. Each is a line or null.
export function mediumCheck(roundDir, screens) {
  const medium = readMedium(dirname(roundDir))
  const folder = `${basename(roundDir)}/`
  const what = basename(roundDir) === 'concepts' ? 'concepts' : 'variants'
  const lines = Object.entries(KINDS).map(([value, kind]) => `"Medium: ${value}" for a ${kind.name}`)
  if (!medium) return { problem: null, warning: `medium: brief.md has no Medium line. Add ${lines.slice(0, -1).join(', ')} or ${lines.at(-1)}` }
  const kind = KINDS[medium]
  if (!kind) return { problem: null, warning: `medium: brief.md says "Medium: ${medium}"; write Medium: 3D, Medium: SVG or Medium: HTML` }
  const others = [...new Set(screens.map(screen => screen.kind).filter(files => files !== kind.files))]
  if (!others.length) return { problem: null, warning: null }
  const called = files => ({ svg: 'SVG', scene: '.scene.json', html: '.html' })[files]
  const matching = Object.entries(KINDS).find(([, other]) => others.length === 1 && other.files === others[0])
  const instead = matching ? `, or change the Medium line to Medium: ${matching[0]} for a ${matching[1].name}` : ''
  return { problem: `medium: brief.md says Medium: ${medium}, a ${kind.name}, but ${folder} holds ${others.map(called).join(' and ')} files. Build ${called(kind.files)} ${what}${instead}`, warning: null }
}

// Words that ask for a photo: "photo", "photograph", "photorealistic", but not "no photo" or "not a photo".
const PHOTO_WORDS = /(?<!\b(?:no|not|not a|never|without|nor|than)\s)\bphoto(?:s|graphs?|graphy|graphic|realistic)?\b/i

// A Graphic is flat art. People, places and things in a real space are a Photo, a 3D scene, so a Graphic
// whose Style paragraph asks for a photo, or one with a region that is a photo, as "photo: owner at the
// counter", is the wrong kind. regions holds each SVG's regions by label, [{ id, label }], as
// inspectSvg reads them. Returns a line per finding, each with the fix: verify.mjs fails on them and
// round.mjs prints them. [] under any other Medium line.
export function photoInGraphic(roundDir, screens, regions = {}) {
  const imageDir = dirname(roundDir)
  if (readMedium(imageDir) !== 'SVG') return []
  const fix = `People, places and things in a real space are a Photo: change the Medium line to Medium: 3D and build .scene.json ${basename(roundDir) === 'concepts' ? 'concepts' : 'variants'}, with a flat band where words go`
  const lines = []
  const said = new Set()
  for (const variant of new Set(screens.map(screen => variantOf(screen.label)))) {
    const style = readStyle(imageDir, variant) ?? ''
    const word = PHOTO_WORDS.exec(style)?.[0]
    if (!word || said.has(style)) continue
    said.add(style)
    lines.push(`medium: the Style paragraph${readStyle(imageDir, '') === style ? '' : ` for ${variant}`} asks for a ${word.toLowerCase()}, but brief.md says Medium: SVG, a Graphic of flat art. ${fix}`)
  }
  for (const [label, found] of Object.entries(regions)) {
    for (const region of found.filter(item => PHOTO_WORDS.test(item.label))) lines.push(`medium: ${label}: #${region.id} is a photo, "${region.label.slice(0, 60)}", in a Graphic of flat art. ${fix}`)
  }
  return lines
}

// The page inside the studio's frame. It holds every screen and draws one at a time straight into the
// body, so the studio reads its regions as DOM nodes and the screen fills the frame at its own size: an
// SVG, or a Design's page, whose styles go in a style of their own and whose files come from ASSETS.
export function screenPage(screens) {
  const shown = Object.fromEntries(screens.map(screen => [screen.label, screen.page ?? screen.svg.replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>/gi, '').trim()]))
  const assets = screens.find(screen => screen.assets)?.assets
  const json = value => JSON.stringify(value).replace(/</g, '\\u003c')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>html, body { margin: 0; height: 100%; overflow: hidden; background: #fff; } body > svg { display: block; width: 100%; height: 100%; }</style>
<style id="page-style"></style>
</head>
<body>
<script>
const SCREENS = ${json(shown)};
const ASSETS = ${json(assets ? assetUrls(assets) : [])};
const SHELL = { html: [...document.documentElement.attributes].map(attribute => [attribute.name, attribute.value]), body: [] };
const filled = text => text.replace(/__ASSET_(\\d+)__/g, (whole, index) => ASSETS[Number(index)] ?? whole);
// A page's own attributes on html and body, over the shell's, keeping the studio's own on html.
function setAttributes(element, shell, text) {
  for (const { name } of [...element.attributes]) if (!name.startsWith('data-design-')) element.removeAttribute(name);
  for (const [name, value] of shell) element.setAttribute(name, value);
  const holder = document.createElement('div');
  holder.innerHTML = '<div ' + text + '></div>';
  for (const { name, value } of holder.firstChild.attributes) element.setAttribute(name, value);
}
function show(label) {
  const screen = SCREENS[label];
  const page = screen && typeof screen === 'object' ? screen : null;
  document.getElementById('page-style').textContent = page ? filled(page.style) : '';
  setAttributes(document.documentElement, SHELL.html, page?.htmlAttrs ?? '');
  setAttributes(document.body, SHELL.body, page?.bodyAttrs ?? '');
  document.body.innerHTML = page ? filled(page.body) : screen ?? '';
}
addEventListener('message', (event) => {
  if (event.data?.type === 'design-lab:show') show(event.data.variant);
});
show(Object.keys(SCREENS)[0]);
parent.postMessage({ type: 'design-lab:ready', variants: Object.keys(SCREENS) }, '*');
</script>
</body>
</html>
`
}
