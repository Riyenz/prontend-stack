// The repo's brand file and the owner's rules. In a temp repo with a worktree and a made-up plant shop,
// Leafy: every worktree finds the one file in the main checkout; a brief takes what it does not state
// from it and wins where it does, for the voice's words too, and a voice-over already made keeps its
// reading; a build of each skill prints the values that came from it and the rules no check tests; the
// checks test the rules they can; a rule that disagrees with an older one takes its place, and Undo
// brings that back; a line the owner wrote stays as written; the command line saves a rule from chat and
// drafts a first file from past briefs and notes, which counts only once accepted. Then the studio,
// served with mock CLIs: Always do this under an applied note alone, Saved for every video with Undo,
// after a reload too, the list with Edit, Remove and Undo, by mouse, keys and on a phone, and from a
// page opened from its file; and the server refuses what is no note of the round.
// storyboard.test.mjs runs it.
// Run: node test/storyboard/brand.test.mjs [folder for screenshots]
import '../fake-env.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readStyle } from '../../skills/blockout/scripts/prompt.mjs'
import { readColours } from '../../skills/blockout/scripts/screens.mjs'
import { acceptDraft, brandFile, checkFor, disagree, mainCheckout, neverWords, parseBrand, readBrand, removeRule, restoreRule, rulesFor, saveRule, sayFor } from '../../skills/design-loop/scripts/brand-file.mjs'
import { launchChromium } from '../../skills/design-loop/scripts/chromium.mjs'
import { readBrief, spokenLine } from '../../skills/storyboard/scripts/board.mjs'
import { checkBoard } from '../../skills/storyboard/scripts/checks.mjs'
import { studioSandbox } from '../design-loop/serve-mocks/studio-server.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const skills = resolve(here, '../../skills')
const shotsDir = process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href ? resolve(process.argv[2]) : null
if (shotsDir) mkdirSync(shotsDir, { recursive: true })
const ok = text => console.log(`ok  ${text}`)

const sandbox = await studioSandbox()
const { env, port } = sandbox
const repo = join(sandbox.root, 'repo')
const worktree = join(sandbox.root, 'other-worktree')
mkdirSync(repo)
const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], { cwd: repo, stdio: 'pipe', encoding: 'utf8' })
git('init', '-q')
git('commit', '-q', '--allow-empty', '-m', 'start')
git('worktree', 'add', '-q', worktree)
const put = (file, text) => {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
}
const node = (script, args, { cwd = repo, code = 0 } = {}) => {
  const result = spawnSync(process.execPath, [join(skills, script), ...args], { cwd, env: { ...env, PATH: `${env.PATH}:${process.env.PATH}` }, encoding: 'utf8' })
  assert.equal(result.status, code, `${script} ${args.join(' ')}:\n${result.stdout}${result.stderr}`)
  return result.stdout + result.stderr
}

// ---- One file per repo, whichever worktree or skill asks.
const file = join(repo, '.brand/brand.md')
for (const dir of [join(repo, '.storyboard/spring'), join(worktree, '.blockout/post'), join(worktree, '.design-lab/basket')]) assert.equal(brandFile(dir), file)
const bare = join(sandbox.root, 'bare')
mkdirSync(bare)
git('clone', '-q', '--bare', repo, join(bare, '.bare'))
execFileSync('git', ['--git-dir', join(bare, '.bare'), 'worktree', 'add', '-q', join(bare, 'main')], { stdio: 'pipe' })
assert.equal(mainCheckout(join(bare, 'main')), bare, 'worktrees of a bare repo share the folder that holds it')
assert.equal(mainCheckout(sandbox.root), sandbox.root, 'a folder in no repo is its own')
ok('one file per repo: a worktree\'s pieces and all three skills find .brand/brand.md in the main checkout')

// ---- What wins: the brief, then the brand file, then the skill's default.
const HAND = `# Brand

A note I wrote for myself.

Say as:
- leafy.example: leafy dot example
- Leafy: LEE-fee

Brand colours: leaf green #2f9e44, sun #fcc419
Display font: Sprout, brand/Sprout.woff2
People look: Gardeners with
  muddy hands.
Voice: Say this like a neighbour over the fence.
Voice name: Kore
Music recipe: A soft groove, about 118 bpm.
Price: $3.99/mo

<!-- Price: $9 was the old one. -->

## Rules

- People smile with their mouths closed.

## My own list

- Water the ferns.
`
put(file, HAND)
const spring = join(worktree, '.storyboard/spring')
put(join(spring, 'brief.md'), '# Spring reel\n\nOutput: 1080x1920\n\nVoice name: Puck\n\nSay Leafy: LEAF-ee\n')
let brief = readBrief(spring)
assert.deepEqual([brief.voice, brief.price, brief.peopleLook, brief.placesLook, brief.brand.map(colour => colour.hex)], [{ direction: 'Say this like a neighbour over the fence.', name: 'Puck', language: null }, '$3.99/mo', 'Gardeners with muddy hands.', null, ['#2f9e44', '#fcc419']])
assert.deepEqual(brief.say, [{ word: 'Leafy', spoken: 'LEAF-ee' }, { word: 'leafy.example', spoken: 'leafy dot example' }], 'the brief says its own word its way')
const longer = join(sandbox.root, 'longer/.storyboard/spring')
put(join(sandbox.root, 'longer/.brand/brand.md'), 'Say as:\n- Leafy Pro: leafy PROH\n')
put(join(longer, 'brief.md'), 'Say Leafy: LEAF-ee\n')
assert.deepEqual(readBrief(longer).say.map(pair => pair.word), ['Leafy Pro', 'Leafy'], 'a longer word from the brand file goes before the brief\'s own word inside it, which would break it up')
assert.deepEqual(brief.displayFont, { family: 'Sprout', src: 'brand/Sprout.woff2' })
assert.equal(readBrief(join(repo, '.storyboard/none')).exists, false, 'a piece with no brief has none, brand file or not')
const post = join(repo, '.blockout/post')
put(join(post, 'brief.md'), 'Output: 1080x1350\n')
assert.deepEqual(readColours(post), [{ name: 'leaf green', hex: '#2F9E44' }, { name: 'sun', hex: '#FCC419' }], 'a Design\'s Background offers the brand\'s colours')
put(join(post, 'brief.md'), 'Output: 1080x1350\nColours: Ink #111111\n')
assert.deepEqual(readColours(post), [{ name: 'Ink', hex: '#111111' }])
assert.equal(parseBrand('Voice:\n\n## Rules\n- Voice: always lively.\n').values.Voice, undefined, 'a rule is never read as a value')
const kept = sayFor(spring, ['Order at leafy.example today.'])
assert.deepEqual([kept.added, kept.earlier.map(pair => pair.word)], [[], ['leafy.example']], 'a voice-over that says the word as written keeps its reading')
assert.deepEqual(sayFor(spring, ['Order at leafy dot example today.']).earlier, [], 'one that says it the brand\'s way follows it')
ok('the brief wins, then the brand file, then the default, for the voice\'s words too; a voice-over already made is never turned stale by it')

// ---- A line with a name of its own ends the value above it, in the brand file and in a brief alike.
const packed = join(sandbox.root, 'packed/.storyboard/spring')
const PACKED = `Logo:
Price: $3.99/mo
Voiceover: yes, by a neighbour
Display font: Sprout, brand/Sprout.woff2
Say 9:15 AM: nine fifteen A.M.
**Voice:** Say this like a neighbour,
slowly at first: then faster, about 9:30 in tone.
Owner's rule (May 2): no shouting.
Look: Soft morning light
on wet leaves.
Hook timing: 2 s
`
const values = parseBrand(PACKED).values
assert.deepEqual([values.Logo, values.Price, values['Display font'], values.Voice], [undefined, '$3.99/mo', 'Sprout, brand/Sprout.woff2', 'Say this like a neighbour, slowly at first: then faster, about 9:30 in tone.'])
put(join(packed, 'brief.md'), PACKED)
brief = readBrief(packed)
assert.deepEqual([brief.price, brief.displayFont, brief.voice.direction, brief.look], ['$3.99/mo', { family: 'Sprout', src: 'brand/Sprout.woff2' }, values.Voice, 'Soft morning light on wet leaves.'])
assert.deepEqual(brief.say, [{ word: '9:15 AM', spoken: 'nine fifteen A.M.' }])
assert.equal(spokenLine({ vo: 'Water at 9:15 AM.' }, brief), 'Water at nine fifteen A.M..')
put(join(sandbox.root, 'packed/.brand/brand.md'), 'Say as:\n- 7:40 PM: seven forty\n\nSay 6:05 AM: six oh five\n\nPrice: $1\n')
put(join(packed, 'brief.md'), 'Price:\nVoiceover: yes\n')
assert.deepEqual([readBrief(packed).say.map(pair => pair.word).sort(), readBrief(packed).price], [['6:05 AM', '7:40 PM'], '$1'], 'an empty line states nothing, so the brand file gives it')
put(join(sandbox.root, 'packed/.blockout/post/brief.md'), 'Style: Flat art of ferns.\nText: Ferns today\n\nColours:\nOutput: 1080x1350\n')
assert.equal(readStyle(join(sandbox.root, 'packed/.blockout/post'), 'A'), 'Flat art of ferns.')
assert.deepEqual(readColours(join(sandbox.root, 'packed/.blockout/post')), [])
ok('a line with its own name ends the value above it, in a brief and in the brand file; a word with a colon in it is read whole')

// ---- Rules: saving, what disagrees, undo, and the owner's own lines.
const inSpring = { from: 'storyboard/spring, round 4, pin 2', date: '2026-03-02' }
const top = saveRule(spring, { words: 'Put the headline\nat the top.', ...inSpring }).rule
assert.equal(readFileSync(file, 'utf8'), HAND.replace('closed.\n', 'closed.\n- Put the headline at the top. (2026-03-02, storyboard/spring, round 4, pin 2)\n'), 'a rule goes at the end of the Rules, and every other line stays as the owner wrote it')
assert.deepEqual(saveRule(spring, { words: 'put the headline at the top' }), { rule: top, replaced: [] }, 'the same words again change nothing')
const noTop = saveRule(join(repo, '.storyboard/summer'), { words: 'No text at the top, the subtitles already say it', date: '2026-04-01' })
assert.deepEqual([noTop.rule.check, noTop.replaced.map(rule => rule.text)], ['no-headline', ['Put the headline at the top.']])
assert.deepEqual(readBrand(spring).rules.map(rule => rule.text), ['No text at the top, the subtitles already say it', 'People smile with their mouths closed.'], 'newest first, without the one it replaced')
removeRule(spring, noTop.rule.id, { undo: true })
assert.deepEqual(readBrand(spring).rules.map(rule => [rule.text, rule.from]), [['Put the headline at the top.', 'storyboard/spring, round 4, pin 2'], ['People smile with their mouths closed.', null]], 'undo brings the older rule back')
const block = removeRule(spring, readBrand(spring).rules[0].id)
assert.equal(readFileSync(file, 'utf8'), HAND)
restoreRule(spring, block)
assert.equal(readBrand(spring).rules[0].text, 'Put the headline at the top.')
removeRule(spring, readBrand(spring).rules[0].id)
assert.throws(() => restoreRule(spring, '- One.\n- Two.'), /no rule/)
const rule = text => ({ text })
for (const [one, two, clash] of [
  ['Text at the bottom', 'Headline at the top', true],
  ['No logo on the end card', 'The logo on the end card, big', true],
  ['Subtitles stay small', 'Subtitles should be bigger', true],
  ['No text at the top. We have subtitles at the bottom', 'Subtitles at the bottom', false],
  ['No text at the top', 'Text at the bottom', false],
  ['No price in the hook', 'Say the price', false],
  ['No music', 'Music should be lively', false],
]) assert.equal(disagree(rule(one), rule(two)), clash, `${one} / ${two}`)
assert.equal(disagree({ text: 'it is LEE-fee', say: { word: 'Leafy', spoken: 'LEE-fee' } }, { text: 'say it right', say: { word: 'leafy', spoken: 'LAY-fee' } }), true, 'one word said two ways')
const spoken = saveRule(spring, { words: 'it should be Sprow-t', say: { word: 'Sprout', spoken: 'Sprow-t' }, ...inSpring }).rule
assert.deepEqual(readBrief(spring).say.find(pair => pair.word === 'Sprout'), { word: 'Sprout', spoken: 'Sprow-t' }, 'a rule on how a word is said reaches the voice')
removeRule(spring, spoken.id)
ok('a rule keeps the owner\'s words, day and piece; one that disagrees takes the older one\'s place, and undo brings it back; the rest of the file stays as written')

// ---- The rules checks can test.
for (const [words, check] of [['No text at the top, the subtitles say it', 'no-headline'], ['remove the super, we have subtitles', 'no-headline'], ['Subtitles at the bottom, small and readable', null], ['No white space at the top', null], ['No logo at the top, text is fine', null], ['Never say “cheap”.', 'never-words'], ['Show the price only once', 'price-twice']]) assert.equal(checkFor(words), check, words)
assert.equal(neverWords('Don’t use the word "Pro."'), 'pro')
const shot = (n, more) => ({ id: `s${n}`, label: `A--s${n}`, n, part: 'body', texts: [], subtitleState: 'shown', vo: 'Water it on time.', duration: 3, over: 0, ...more })
const found = checkBoard({
  shots: [shot(1, { super: 'On time' }), shot(2, { super: 'Quiet', subtitleState: 'off' }), shot(3, { super: 'Kept', allow: { 'no-headline': 'The date must show' } }), shot(4, { vo: 'A cheap plant.', caption: 'Cheap!' })],
  brief: { brand: [], subtitles: true }, size: [1080, 1920], total: 12,
  rules: ['No text at the top, the subtitles say it.', 'Never say “cheap”'].map(text => ({ text, check: checkFor(text) })),
})
assert.deepEqual(found.problems, [])
assert.deepEqual(found.checks.map(check => [check.n, check.id, check.kept]), [[1, 'no-headline', null], [3, 'no-headline', 'The date must show'], [4, 'never-words', null]])
assert.equal(found.checks[0].text, 'The headline “On time” shows over a line the subtitles carry. Take it out. Your rule: “No text at the top, the subtitles say it”.')
assert.equal(found.checks[2].text, 'The voice line and caption have “cheap”. Your rule: “Never say “cheap””.')
ok('a rule on headlines, words to leave out or the price is a check on every shot, with the rule beside what it found; allow keeps one')

// ---- What each skill's build prints.
const video = join(repo, '.storyboard/spring')
cpSync(join(here, 'video'), video, { recursive: true })
saveRule(video, { words: 'No text at the top, the subtitles already say it.', from: 'storyboard/winter, round 3, pin 1', date: '2026-01-10' })
const built = node('storyboard/scripts/round.mjs', ['.storyboard/spring/round-2'])
assert.match(built, /brand: from the brand file, as brief\.md does not state them: Brand colours; Display font; People look; Voice name; Music recipe; Price; how to say leafy\.example, Leafy/)
assert.match(built, /rules: go through this rule of the user's[^\n]*\n {4}1\. People smile with their mouths closed\.\n/)
assert.match(built, /rules: tested by check no-headline/)
assert.match(built, /check: shot 2: The headline “One tap” shows over a line the subtitles carry/)
assert.match(built, /from the brand file's Music recipe: A soft groove/)
assert.match(built, /Display font's file, brand\/Sprout\.woff2, is not a font file/, 'a font that is not there is said')
writeFileSync(join(video, 'brief.md'), `${readFileSync(join(video, 'brief.md'), 'utf8')}\nSkip rule: No text at the top\n`)
assert.deepEqual([rulesFor(video).rules.length, rulesFor(video).skipped.length], [1, 1])
assert.match(node('storyboard/scripts/round.mjs', ['.storyboard/spring/round-2']), /left out here by brief\.md's Skip rule: “No text at the top/)
cpSync(join(here, 'video/brief.md'), join(video, 'brief.md'))
cpSync(join(here, '../blockout/round-1'), join(post, 'round-1'), { recursive: true })
writeFileSync(join(post, 'brief.md'), 'Output: 1080x1350, 1080x1920\n\nMedium: SVG\n\nStyle: Flat art.\n')
assert.match(node('blockout/scripts/round.mjs', ['.blockout/post/round-1']), /these 2 rules[^\n]*\n {4}1\. No text at the top[^\n]*storyboard\/winter, round 3, pin 1\)\n {4}2\. People smile/)
put(join(repo, '.claude/skills/design-lab/lab.json'), JSON.stringify({ build: `node ${JSON.stringify(join(here, '../design-loop/lab/build.mjs'))} {round} {dist}` }))
cpSync(join(here, '../design-loop/round-1'), join(repo, '.design-lab/basket/round-1'), { recursive: true })
assert.match(node('design-loop/scripts/round.mjs', ['.design-lab/basket/round-1']), /these 2 rules/)
assert.equal(git('status', '--porcelain', '--', '.brand'), '?? .brand/\n', 'a file the owner made is theirs to ignore or commit')
ok('every skill\'s build prints what came from the brand file and the rules to go through; Skip rule in a brief leaves one out')

// ---- The command line: a rule from chat, and a first draft from past pieces.
const cli = (args, options) => node('design-loop/scripts/brand.mjs', args, options)
assert.match(cli(['show', '.storyboard/new']), /From the brand file: Brand colours, Display font/)
assert.match(cli(['rule', '.storyboard/spring', 'Text at the top is fine again', '--check', 'none']), /Saved for every later piece[\s\S]*It replaces an older rule[^\n]*No text at the top/)
assert.match(cli(['rule', '.storyboard/spring'], { code: 1 }), /Usage/)
rmSync(join(repo, '.brand'), { recursive: true })
rmSync(join(repo, '.storyboard'), { recursive: true })
rmSync(join(repo, '.blockout'), { recursive: true })
const past = (piece, lines, notes) => {
  put(join(repo, '.storyboard', piece, 'brief.md'), lines)
  notes.forEach((text, at) => put(join(repo, '.storyboard', piece, `notes/2026-0${at + 2}-01T08-00-00-000Z.md`), `Design notes from the storyboard studio.\n\nRound: round-${at + 1} (x)\n\n${text}\n\nNext: use the storyboard skill.\n`))
}
past('winter', 'Voice name: Kore\n\nSay Leafy: LEE-fee\n\nPrice: $3.99/mo\n', ['- Pin 1, whole shot: no text at the top, the subtitles already say it\n  Region: #super, labelled "super"', '- Pin 2: Shot 5 · motion/end.html at 2.83 s · the stage \'9:41\' (at x 636, y 456): the pot should be blue'])
past('spring', 'Voice name: Kore\n\nSay Leafy: LAY-fee\n\nPrice: $3.99/mo\n', ['## General note\n\nremove text at the top\nsubtitles already say it\n\nReference image 1: /tmp/x.png', '- Pin 3, whole shot: Transition into shot 2: Zoom 0.5 s'])
past('summer', 'Voice name: Puck\n\nSay Leafy: LEE-fee\n', ['- Pin 1, whole shot: Transition into shot 2: Zoom 0.5 s'])
// Notes given twice that make no rule alone, one whose clear wording is the older, and values with a
// named line right under them.
put(join(repo, '.storyboard/winter/round-1/A-pots.board.json'), JSON.stringify({ shots: [{ id: 'one', vo: 'And the ferns get their water too.' }] }))
const notes = lines => lines.map(line => `- ${line}`)
past('autumn', 'Voice name: Kore\nVoiceover: yes\n\nSay 9:15 AM: nine fifteen\nPrice: $3.99/mo\nCTA: Come by\n', notes(['Pin 1: same leaves as this one', 'Pin 2: remove and the ferns get their water', 'Pin 3: never show empty pots on shelves', 'Pin 4: leaves look strange to readers', 'Pin 5: can you check the pots shadow']))
past('late', 'Price: $3.99/mo\nCTA: Come by\n', [notes(['Pin 1: same leaves as this one', 'Pin 2: remove and the ferns get their water', 'Pin 3: this one shows empty pots on shelves', 'Pin 4: leaves look strange to readers', 'Pin 5: can you check the pots shadow']).join('\n')])
const drafted = cli(['draft', '.storyboard/spring'])
const draftFile = join(repo, '.brand/brand.draft.md')
const draft = readFileSync(draftFile, 'utf8')
assert.match(drafted, /A draft from 5 pieces and 13 notes, 2 of them kept as rules\. Nothing reads it yet\./)
for (const part of ['- Leafy: LEE-fee\n', '- 9:15 AM: nine fifteen\n', 'Voice name: Kore\n', 'Voice name, in other pieces:\n  Puck  (storyboard/summer)', 'Leafy was also said:\n  LAY-fee  (storyboard/spring)', 'Price: $3.99/mo\n']) assert.ok(draft.includes(part), `${part}\nin\n${draft}`)
assert.match(draft, /## Rules\n\n- (?:remove text at the top subtitles already say it|no text at the top, the subtitles already say it) \(2026-02-01, storyboard\/\w+, round 1(?:, pin 1)?\)\n- never show empty pots on shelves \(2026-04-01, storyboard\/autumn, round 3, pin 3\)\n$/)
assert.deepEqual([existsSync(file), readBrand(spring).rules], [false, []], 'a draft counts for nothing')
assert.equal(readFileSync(join(repo, '.brand/.gitignore'), 'utf8'), '*\n', 'the skill\'s own file is never in a commit until the owner wants it')
assert.ok(!git('status', '--porcelain').includes('.brand'))
cli(['accept', '.storyboard/spring'])
assert.deepEqual([existsSync(draftFile), readBrand(spring).rules.length, readBrand(spring).values['Voice name']], [false, 2, 'Kore'])
assert.ok(!/draft/i.test(readFileSync(file, 'utf8')))
writeFileSync(file, '# Brand\n\nVoice name: Zephyr\n\n## Rules\n\n- Put text at the top. (2026-05-01)\n')
cli(['draft', '.storyboard/spring'])
acceptDraft(spring)
assert.deepEqual([readBrand(spring).values['Voice name'], readBrand(spring).values.Price, readBrand(spring).rules.map(item => item.text), readBrand(spring).say.length], ['Zephyr', '$3.99/mo', ['Put text at the top.', 'never show empty pots on shelves'], 2], 'an accepted draft adds to the file there and changes nothing in it')
assert.match(cli(['accept', '.storyboard/spring'], { code: 1 }), /There is no draft/)
ok('show, rule from chat, and a draft from past briefs and repeated notes that counts only once accepted, beside a file already there too')

// ---- The studio: round 3 with a note of every kind.
rmSync(join(repo, '.brand'), { recursive: true })
rmSync(join(repo, '.storyboard'), { recursive: true })
cpSync(join(here, 'video'), video, { recursive: true })
cpSync(join(video, 'round-2'), join(video, 'round-3'), { recursive: true })
const NOTE = 'No text at the top, the subtitles already say it'
writeFileSync(join(video, 'round-3/changes.json'), JSON.stringify({ round: 'round-3', from: 'round-2', notes: [
  { pin: 1, variant: 'A-tour', screen: 'tap-in', note: NOTE, status: 'applied', change: 'The headline is out; the subtitles carry the line' },
  { pin: 2, variant: 'A-tour', screen: 'end', note: 'it should be leafy dot example', status: 'applied', change: 'The voice says the address word by word', say: { word: 'leafy.example', spoken: 'leafy dot example' } },
  { pin: 'general', note: 'Make it feel like spring', status: 'partly', change: 'Warmer light', reason: 'The clips are made already' },
  { pin: 'pick', note: 'Approve frames: round-2 (A Tour)', status: 'applied', change: 'Every shot is locked' },
] }))
node('storyboard/scripts/round.mjs', ['.storyboard/spring/round-3'])
const started = sandbox.serve(['start'])
assert.equal(started.code, 0, started.err + started.out)
const labs = JSON.parse(readFileSync(join(sandbox.cache, 'labs.json'), 'utf8')).labs
const labId = Object.keys(labs).find(id => labs[id].dir === video)
const base = `http://127.0.0.1:${port}/${sandbox.token()}/${labId}`

const browser = await launchChromium()
const errors = []
const DESKTOP = { viewport: { width: 1280, height: 860 } }
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
async function open(options, link = `${base}/round-3.html#b=board`) {
  const context = await browser.newContext(options)
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/Failed to load resource/.test(message.text()) && errors.push(message.text()))
  await page.goto(link)
  await page.waitForSelector('body[data-ready="true"]')
  await page.waitForSelector('.always-line', { state: 'attached' })
  return page
}
const shoot = async (page, name) => {
  if (shotsDir) await page.screenshot({ path: join(shotsDir, `${name}.png`) })
}
const lines = page => page.locator('#changes-list > *').evaluateAll(rows => rows.map(row => row.querySelector('.always-line')?.innerText.replace(/\s+/g, ' ').trim() ?? null))
const ruleTexts = page => page.locator('.brand-rule').evaluateAll(rows => rows.map(row => row.querySelector('.brand-words')?.textContent ?? row.innerText.replace(/\s+/g, ' ').trim()))
const until = (page, line) => page.waitForFunction(wanted => [...document.querySelectorAll('.always-line')].some(row => row.innerText.includes(wanted)), line)
const rulesOnDisk = () => readBrand(video).rules.map(item => item.text)

const page = await open(DESKTOP)
assert.deepEqual(await lines(page), ['Always do this', 'Always do this', null, null], 'only a note applied in full offers it, never the pick')
assert.equal(await page.locator('#brand-button').isVisible(), false, 'no rules, no button for them')
await shoot(page, 'desktop-1-always-do-this')
const first = page.locator('.always-line').first()
await first.locator('button').focus()
await page.keyboard.press('Enter')
await until(page, 'Saved for every video')
assert.deepEqual(rulesOnDisk(), [NOTE])
assert.equal(readBrand(video).rules[0].from, 'storyboard/spring, round 2, pin 1', 'from the round the note was on')
assert.equal((await lines(page))[0], 'Saved for every video Undo')
assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Undo', 'the focus stays on the line')
assert.equal(await page.locator('#brand-button').isVisible(), true)
await shoot(page, 'desktop-2-saved')
await page.locator('.always-line').nth(1).locator('button').click()
await until(page, 'The voice says leafy.example as “leafy dot example”.')
assert.deepEqual(readBrand(video).say, [{ word: 'leafy.example', spoken: 'leafy dot example' }])
await page.reload()
await until(page, 'Saved for every video')
assert.deepEqual((await lines(page)).map(line => line?.startsWith('Saved') ?? null), [true, true, null, null], 'a reload still says so')
await first.locator('button').click()
await until(page, 'Always do this')
assert.deepEqual(rulesOnDisk(), ['it should be leafy dot example'], 'undo takes it out')
// An older rule that says the opposite.
saveRule(video, { words: 'Put the headline at the top', from: 'storyboard/winter, round 5, pin 3', date: '2026-01-10' })
await first.locator('button').click()
await until(page, 'It disagrees with an older rule')
assert.equal((await lines(page))[0], 'Saved for every video Undo It disagrees with an older rule, so this one wins and takes its place: “Put the headline at the top”')
assert.ok(!rulesOnDisk().includes('Put the headline at the top'))
await shoot(page, 'desktop-3-saved-newer-wins')
await first.locator('button').click()
await until(page, 'Always do this')
assert.ok(rulesOnDisk().includes('Put the headline at the top'), 'Undo brings the older rule back')
ok('Always do this saves an applied note, with its piece and round; it reads Saved for every video, with Undo, after a reload too; a newer rule wins and the studio says so')

// ---- Your rules.
saveRule(video, { words: 'Never say “cheap”.', from: 'storyboard/winter, round 2, general note', date: '2026-01-08' })
await page.locator('#brand-button').click()
await page.waitForFunction(() => document.querySelectorAll('.brand-rule').length === 3)
assert.deepEqual(await ruleTexts(page), ['it should be leafy dot example', 'Put the headline at the top', 'Never say “cheap”.'])
assert.deepEqual(await page.locator('.brand-rule').nth(2).locator('.brand-from').allTextContents(), ['From winter, round 2 · 8 Jan 2026 · Checked on every video'])
await page.waitForTimeout(150)
await shoot(page, 'desktop-4-your-rules')
await page.locator('.brand-rule').nth(1).getByText('Edit').click()
await page.keyboard.press('Escape')
assert.equal(await page.locator('.brand-form').count(), 0, 'Esc puts an edit back, and the list stays open')
await page.locator('.brand-rule').nth(1).getByText('Edit').click()
await page.locator('.brand-form textarea').fill('Put the headline in the middle')
await shoot(page, 'desktop-5-edit')
await page.keyboard.press('Enter')
await page.waitForFunction(() => document.querySelectorAll('.brand-words')[1]?.textContent === 'Put the headline in the middle')
assert.equal(readBrand(video).rules[1].from, 'storyboard/winter, round 5, pin 3', 'an edit keeps where it came from')
await page.locator('.brand-rule').nth(0).getByText('Edit').click()
await page.locator('.brand-form input').fill('leafy point example')
await page.getByRole('button', { name: 'Save' }).click()
await page.waitForFunction(() => document.querySelector('.brand-from').textContent.includes('leafy point example'))
assert.equal(readBrand(video).say[0].spoken, 'leafy point example')
await page.locator('.brand-rule').nth(1).getByText('Remove').click()
await page.locator('.brand-removed').waitFor()
assert.deepEqual(await ruleTexts(page), ['it should be leafy dot example', 'Removed Undo', 'Never say “cheap”.'])
assert.equal(rulesOnDisk().length, 2)
await shoot(page, 'desktop-6-removed')
await page.locator('.brand-removed button').click()
await page.waitForFunction(() => document.querySelectorAll('.brand-words').length === 3)
assert.equal(rulesOnDisk().length, 3)
await page.keyboard.press('c')
assert.notEqual(await page.evaluate(() => document.body.dataset.annotate), 'true', 'no key of the studio runs behind the list')
await page.keyboard.press('Escape')
assert.deepEqual([await page.locator('#brand-dialog').isVisible(), await page.evaluate(() => document.activeElement.id)], [false, 'brand-button'])
await page.evaluate(() => { document.documentElement.dataset.theme = 'dark' })
await page.locator('#brand-button').click()
await shoot(page, 'desktop-7-your-rules-dark')
await page.context().close()
ok('Your rules, from the top bar once there is one: each with where it came from, Edit, Remove with Undo; Esc closes and the focus goes back')

// ---- On a phone, and from a page opened from its file.
const phone = await open(PHONE)
await phone.locator('#bar-notes').tap()
await phone.locator('.always-line').first().scrollIntoViewIfNeeded()
await phone.waitForTimeout(400)
await shoot(phone, 'phone-1-always-do-this')
assert.ok((await phone.locator('.always-line button').first().boundingBox()).height >= 44, 'a target of 44 px')
await phone.locator('.always-line button').first().tap()
await phone.waitForSelector('.change-entry[data-note="0"] .always-line[data-saved="true"]')
await shoot(phone, 'phone-2-saved')
assert.ok(rulesOnDisk().includes(NOTE))
await phone.evaluate(() => setSheet(null))
await phone.locator('#more-button').tap()
await phone.waitForTimeout(300)
await shoot(phone, 'phone-3-more')
await phone.locator('#more-brand').tap()
await phone.waitForFunction(() => document.querySelectorAll('.brand-rule').length === 4)
const card = await phone.locator('.brand-dialog').boundingBox()
assert.ok(card.x >= 0 && card.x + card.width <= 390 && card.y >= 0 && card.y + card.height <= 844, `the list fits the phone: ${JSON.stringify(card)}`)
await shoot(phone, 'phone-4-your-rules')
await phone.locator('.brand-rule').first().getByText('Edit').tap()
await shoot(phone, 'phone-5-edit')
await phone.context().close()
const fromFile = await open(DESKTOP, `${pathToFileURL(join(video, 'round-3.html')).href}#b=board`)
assert.match((await lines(fromFile))[0], /^Saved for every video/)
await fromFile.locator('.always-line button').first().click()
await until(fromFile, 'Always do this')
assert.ok(!rulesOnDisk().includes(NOTE))
await sandbox.serve(['stop'])
await fromFile.locator('.always-line button').first().click()
await until(fromFile, 'did not answer. Try again.')
await fromFile.context().close()
ok('the same on a phone at 390 px, and from a page opened from its file; with the studio stopped the line says it is not saved')

// ---- The server takes only a note of the round.
assert.equal(sandbox.serve(['start']).code, 0)
const ask = async (body, headers = {}) => {
  const response = await fetch(`${base}/api/brand`, { method: 'POST', body: JSON.stringify(body), headers })
  return [response.status, await response.json().catch(() => null)]
}
const before = readFileSync(file, 'utf8')
assert.deepEqual((await ask({ action: 'save', round: 'round-3', index: 0, note: 'Words of a page' })), [409, { error: 'This round was built again. Reload the page.' }])
assert.equal((await ask({ action: 'save', round: 'round-3', index: 2, note: 'Make it feel like spring' }))[0], 409, 'a note applied in part')
assert.equal((await ask({ action: 'constructor', round: 'round-3' }))[0], 400)
assert.equal((await ask({ action: 'remove', round: 'round-3', id: 'gone' }))[0], 409)
assert.equal((await ask({ action: 'list', round: 'round-3' }, { Origin: 'http://elsewhere.example' }))[0], 403)
assert.equal(readFileSync(file, 'utf8'), before)
await sandbox.serve(['stop'])
await browser.close()
assert.deepEqual(errors, [], 'no page errors')
ok('the server saves only an applied note of the round, in its own words, and refuses another origin')
