// A lab with no framework, for testing the studio. Each .html file in the round folder is one variant:
// a fragment of markup that page.js swaps in when the viewer asks for it.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const [roundDir, distDir] = process.argv.slice(2)
const variants = Object.fromEntries(readdirSync(roundDir)
  .filter(file => file.endsWith('.html'))
  .map(file => [basename(file, '.html'), readFileSync(join(roundDir, file), 'utf8')])
  .sort(([a], [b]) => a.localeCompare(b)))

mkdirSync(distDir, { recursive: true })
writeFileSync(join(distDir, 'index.html'), '<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="./app.css"></head><body><div id="app"></div><script src="./app.js"></script></body></html>\n')
writeFileSync(join(distDir, 'app.css'), readFileSync(new URL('./app.css', import.meta.url)))
writeFileSync(join(distDir, 'app.js'), `const VARIANTS = ${JSON.stringify(variants)};\n${readFileSync(new URL('./page.js', import.meta.url), 'utf8')}`)
