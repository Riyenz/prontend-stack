import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { loadScene, sceneToSvg } from './scene.mjs'

const SCREEN_SEPARATOR = '--'
const SCENE = '.scene.json'

// Each .svg file in a round folder is one screen, labelled by its file name: "A-split" or, for one
// size of several, "A-split--1080x1920". A 3D variant is a .scene.json file instead; it is drawn
// into an SVG in .build/<round>/, so every screen is an SVG from here on. file is the SVG to draw,
// size its viewBox's width and height (null without one), problems what keeps it from building, and
// warnings what a person should know. A scene also has ms, the time its render took, camera, the view
// it was drawn from, which its scene then holds too, and labels, each label's box. prepare(label,
// scene), when given, says how to draw a scene: { scene, screens, clear, keepOff } for sceneToSvg,
// with problems and warnings of its own.
export async function readRound(roundDir, { prepare = null } = {}) {
  const screens = readdirSync(roundDir)
    .filter(file => (file.endsWith('.svg') || file.endsWith(SCENE)) && !file.startsWith('.'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((name) => {
      const source = join(roundDir, name)
      if (name.endsWith('.svg')) {
        const text = readFileSync(source, 'utf8')
        return { label: basename(name, '.svg'), kind: 'svg', source, file: source, svg: text, size: viewBoxSize(text), problems: [], warnings: [] }
      }
      const { scene, problems } = loadScene(source)
      return { label: basename(name, SCENE), kind: 'scene', source, file: null, svg: '', size: problems.length ? null : scene.size, scene, problems, warnings: [] }
    })
  const scenes = screens.filter(screen => screen.kind === 'scene' && !screen.problems.length)
  if (scenes.length) {
    const buildDir = join(dirname(roundDir), '.build', basename(roundDir))
    mkdirSync(buildDir, { recursive: true })
    const browser = await launchChromium()
    for (const screen of scenes) {
      const prepared = prepare?.(screen.label, screen.scene) ?? {}
      screen.problems.push(...(prepared.problems ?? []))
      screen.warnings.push(...(prepared.warnings ?? []))
      if (prepared.scene) screen.scene = prepared.scene
      const { svg, problems, warnings, ms, camera, labels } = await sceneToSvg(browser, screen.scene, prepared)
      screen.problems.push(...problems)
      screen.warnings.push(...warnings)
      Object.assign(screen, { ms, camera, labels })
      // The scene keeps the camera it was drawn from: a framing camera becomes the place it was put.
      if (camera) screen.scene = { ...screen.scene, camera }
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

// The medium brief.md picks on its "Medium: 3D" or "Medium: SVG" line: '3D', 'SVG', the line's own
// words when it names neither, or null when there is no line.
export function readMedium(imageDir) {
  const brief = join(imageDir, 'brief.md')
  if (!existsSync(brief)) return null
  const line = /^[\s>*_-]*medium[*_]*\s*:[*_]*\s*(.+)$/im.exec(readFileSync(brief, 'utf8'))?.[1].trim()
  if (!line) return null
  return /\b3d\b/i.test(line) ? '3D' : /\bsvg\b/i.test(line) ? 'SVG' : line
}

// One line when a round's files are not the medium brief.md picks, or when the brief picks none;
// null when they agree. It only warns, so a round of the other kind, or an old brief, still builds.
export function mediumWarning(roundDir, screens) {
  const medium = readMedium(dirname(roundDir))
  const folder = `${basename(roundDir)}/`
  const what = basename(roundDir) === 'concepts' ? 'concepts' : 'variants'
  if (!medium) return 'medium: brief.md has no Medium line. Add "Medium: 3D" for a photo or render of a real space, or "Medium: SVG" for a flat layout'
  if (medium !== '3D' && medium !== 'SVG') return `medium: brief.md says "Medium: ${medium}"; write Medium: 3D or Medium: SVG`
  if (medium === '3D' && screens.some(screen => screen.kind === 'svg')) return `medium: brief.md says Medium: 3D but ${folder} holds SVG files; build .scene.json ${what}`
  if (medium === 'SVG' && screens.some(screen => screen.kind === 'scene')) return `medium: brief.md says Medium: SVG but ${folder} holds .scene.json files; build SVG ${what}`
  return null
}

// The page inside the studio's frame. It holds every screen and draws one SVG at a time straight into
// the body, so the studio reads its regions as DOM nodes and the svg fills the frame at its own size.
export function screenPage(screens) {
  const svgs = Object.fromEntries(screens.map(screen => [screen.label, screen.svg.replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>/gi, '').trim()]))
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>html, body { margin: 0; height: 100%; overflow: hidden; background: #fff; } body > svg { display: block; width: 100%; height: 100%; }</style>
</head>
<body>
<script>
const SCREENS = ${JSON.stringify(svgs).replace(/</g, '\\u003c')};
function show(label) {
  document.body.innerHTML = SCREENS[label] ?? '';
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
