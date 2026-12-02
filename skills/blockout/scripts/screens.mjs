import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { checkScene, sceneToSvg } from './scene.mjs'

const SCREEN_SEPARATOR = '--'
const SCENE = '.scene.json'

// Each .svg file in a round folder is one screen, labelled by its file name: "A-split" or, for one
// size of several, "A-split--1080x1920". A 3D variant is a .scene.json file instead; it is drawn
// into an SVG in .build/<round>/, so every screen is an SVG from here on. file is the SVG to draw,
// size its viewBox's width and height (null without one), and problems what keeps it from building.
export async function readRound(roundDir) {
  const screens = readdirSync(roundDir)
    .filter(file => (file.endsWith('.svg') || file.endsWith(SCENE)) && !file.startsWith('.'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((name) => {
      const source = join(roundDir, name)
      const text = readFileSync(source, 'utf8')
      if (name.endsWith('.svg')) return { label: basename(name, '.svg'), kind: 'svg', source, file: source, svg: text, size: viewBoxSize(text), problems: [] }
      let scene = null
      try {
        scene = JSON.parse(text)
      }
      catch (error) {
        return { label: basename(name, SCENE), kind: 'scene', source, file: null, svg: '', size: null, problems: [`not valid JSON: ${error.message}`] }
      }
      const problems = checkScene(scene)
      return { label: basename(name, SCENE), kind: 'scene', source, file: null, svg: '', size: problems.length ? null : scene.size, scene, problems }
    })
  const scenes = screens.filter(screen => screen.kind === 'scene' && !screen.problems.length)
  if (scenes.length) {
    const buildDir = join(dirname(roundDir), '.build', basename(roundDir))
    mkdirSync(buildDir, { recursive: true })
    const browser = await launchChromium()
    for (const screen of scenes) {
      const { svg, problems } = await sceneToSvg(browser, screen.scene)
      screen.problems.push(...problems)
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

// A size written into a label, as in "A-split--1080x1920" or "A-split--story-1080x1920".
export function sizeInName(label) {
  const match = /(\d+)x(\d+)$/.exec(label.split(SCREEN_SEPARATOR)[1] ?? '')
  return match ? [Number(match[1]), Number(match[2])] : null
}

// The sizes the image must come in, from the "Output: 1080x1350" line of brief.md. Several sizes
// go on the one line: "Output: 1080x1350, 1080x1920".
export function readOutputSizes(imageDir) {
  const brief = join(imageDir, 'brief.md')
  if (!existsSync(brief)) return []
  const line = /^[\s>*_-]*output[*_]*\s*:[*_]*\s*(.+)$/im.exec(readFileSync(brief, 'utf8'))?.[1] ?? ''
  return [...line.matchAll(/(\d+)\s*[x×]\s*(\d+)/g)].map(match => [Number(match[1]), Number(match[2])])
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
