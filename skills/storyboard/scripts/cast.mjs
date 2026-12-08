import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { atlasClient, jobRecord, outputsOf, reportedCost } from '../../blockout/scripts/atlas.mjs'
import { briefModel, GENERATED_DIR, readBuiltRound } from '../../blockout/scripts/generated.mjs'
import { estimatePrice, findModel, MODELS, requestBody } from '../../blockout/scripts/models.mjs'
import { asPng } from '../../blockout/scripts/png.mjs'
import { launchChromium } from '../../design-loop/scripts/chromium.mjs'
import { readBrief } from './board.mjs'
import { buildRound, readBuiltBoard } from './build.mjs'
import { startJob } from './job.mjs'
import { nextNumber } from './media.mjs'
import { approveLook, CAST_DIR, CAST_SIZE, castSheetSvg, lookShown, personWords } from './people.mjs'
import { castPrompt } from './picture.mjs'

// Makes a person's look, the still every picture of them is drawn from: their face and their whole
// outfit on a plain backdrop, 2 to 4 options at a time, on the same image models as the shots' pictures.
// Each is kept as cast/<id>-<n>.png with a .json of how it was made. --approve takes one of them as the
// person's look, the one each of their shots sends; --from-picture takes a picture of a shot already
// made, in generated/, copies it into cast/ as an option and approves it. Neither costs anything nor
// sends anything to Atlas Cloud. Each way the round is built again, quietly, so the studio shows it;
// an approval sends the person's shots as built again, whose pictures now send the look. Making costs
// money: run it only when the user presses Make in the studio's Cast, or asks.

const job = startJob(`Usage: node cast.mjs <video folder> --round <n> --person <id> [--model <id>] [--count 2-4] [--json]
       node cast.mjs <video folder> --round <n> --person <id> --approve <file in cast/> [--json]
       node cast.mjs <video folder> --round <n> --person <id> --from-picture <file in generated/> [--json]
  e.g. node cast.mjs .storyboard/bakery-ad --round 3 --person mara --count 3`, { person: { type: 'string' }, model: { type: 'string' }, count: { type: 'string' }, approve: { type: 'string' }, 'from-picture': { type: 'string' } })
const { options, videoDir, round, say, fail, cancel } = job

const board = readBuiltBoard(join(videoDir, `${round}.html`))
if (!board) fail(`No built storyboard round at ${relative(process.cwd(), join(videoDir, `${round}.html`))}. Build it with round.mjs first.`)
const person = (board.cast ?? []).find(item => item.id === options.person)
if (!person) fail(`No person ${options.person ?? '(none named)'} in ${round}'s cast. Its cast: ${(board.cast ?? []).map(item => item.id).join(', ') || 'none: write cast.json'}`)

if (options.approve !== undefined) {
  if (!/^[\w.-]+\.png$/.test(options.approve) || !person.options.some(option => option.file === options.approve)) fail(`No look ${options.approve} for ${person.name} in ${CAST_DIR}/.`)
  await approve(options.approve, null)
}

const picked = options['from-picture']
if (picked !== undefined) {
  const source = join(videoDir, GENERATED_DIR, String(picked))
  if (!/^[\w.-]+\.png$/.test(picked) || !existsSync(source)) fail(`No picture ${picked} in ${GENERATED_DIR}/.`)
  const made = readJson(source.replace(/\.png$/, '.json'))
  const dir = join(videoDir, CAST_DIR)
  mkdirSync(dir, { recursive: true })
  const file = `${person.id}-${nextNumber(dir, `${person.id}-`)}.png`
  copyFileSync(source, join(dir, file), constants.COPYFILE_EXCL)
  const shot = board.shots[made?.label]
  const record = {
    file,
    person: person.id,
    from: `${GENERATED_DIR}/${picked}`,
    model: made?.model ?? null,
    name: shot ? `From shot ${shot.n}` : 'From a picture',
    look: person.look,
    cost: 0,
    created: new Date().toISOString(),
  }
  writeFileSync(join(dir, file.replace(/\.png$/, '.json')), `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' })
  await approve(file, lookShown(record, person, videoDir))
}

// Approves a file in cast/ as the person's look, builds the round again, and sends the person's shots
// as built, with the option when it is new.
async function approve(file, shown) {
  approveLook(videoDir, person.id, file)
  say('status', { text: `Building the round again with ${person.name}'s look` })
  await buildRound(join(videoDir, round), { quiet: true })
  if (!options.json) console.log(`Approved ${file} as ${person.name}'s look`)
  say('result', { result: { approved: true, person: person.id, file, shots: shotsBuilt() }, ...(shown ? { shown } : {}) })
  say('done', { files: [] })
  process.exit(0)
}

// The person's shots as the round was built again, { <label>: { start, parts, prompt } }: the studio
// puts them in place, so their pictures send the look and name it at once.
function shotsBuilt() {
  const htmlFile = join(videoDir, `${round}.html`)
  const built = readBuiltBoard(htmlFile)
  const prompts = readBuiltRound(htmlFile)?.prompts ?? {}
  return Object.fromEntries(person.shots.filter(label => built?.shots[label]).map(label => [label, { start: built.shots[label].prompts?.start ?? null, parts: built.shots[label].parts ?? null, prompt: prompts[label] ?? null }]))
}

function readJson(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')) }
  catch { return null }
}

const count = Number(options.count ?? 2)
if (!Number.isInteger(count) || count < 1 || count > 4) fail(`--count is 1 to 4, not ${options.count}`)
const model = findModel(options.model ?? briefModel(videoDir))
if (!model) fail(`The studio does not know the model ${options.model}. Pick one of: ${MODELS.map(item => item.id).join(', ')}.`)
const prompt = castPrompt({ ...person, ...personWords(person.look) }, readBrief(videoDir))
let atlas
try { atlas = atlasClient({ lab: videoDir, kind: 'cast', signal: cancel.signal, onStatus: text => say('status', { text }) }) }
catch (error) { fail(error.message) }
job.hideKey(atlas.key)

const dir = join(videoDir, CAST_DIR)
mkdirSync(dir, { recursive: true })
const started = Date.now()
const saved = []
const browser = await launchChromium()
try {
  say('status', { text: 'Drawing the look sheet' })
  const sheet = await sheetPng()
  say('status', { text: 'Uploading the look sheet to Atlas Cloud' })
  const imageUrl = await atlas.upload(sheet, `cast-${person.id}.png`, 'image/png')
  const body = requestBody(model, { prompt, imageUrls: [imageUrl], size: CAST_SIZE })
  say('status', { text: `Waiting for ${model.name}` })
  const settled = await Promise.allSettled(Array.from({ length: count }, () => makeOne(body)))
  if (cancel.signal.aborted) throw new Error(`Cancelled. ${saved.length ? `Kept ${saved.length} that came back first.` : 'Nothing was saved.'}`)
  const failure = settled.find(outcome => outcome.status === 'rejected')
  if (failure) throw failure.reason
}
catch (error) {
  await finish()
  fail(error?.message || error)
}
await finish()
if (!options.json) for (const file of saved) console.log(relative(process.cwd(), join(dir, file)))
say('done', { files: saved })

async function finish() {
  await browser.close().catch(() => {})
  if (saved.length) await buildRound(join(videoDir, round), { quiet: true })
}

// The sheet each option is drawn over, as a PNG at CAST_SIZE.
async function sheetPng() {
  const page = await browser.newPage({ viewport: { width: CAST_SIZE[0], height: CAST_SIZE[1] } })
  await page.setContent(`<!doctype html><html><body style="margin:0">${castSheetSvg()}</body></html>`)
  const png = await page.screenshot({ type: 'png' })
  await page.close()
  return png
}

async function makeOne(body) {
  const prediction = await atlas.run('generateImage', body, model.name, estimatePrice(model, CAST_SIZE, prompt))
  const [output] = outputsOf(prediction)
  if (!output) throw new Error(`${model.name} finished with no image.`)
  const png = await asPng(browser, await atlas.download(output, 'the look'))
  // The number is taken as each one lands, so options made side by side never share one; wx never
  // writes over a file that is there.
  const file = `${person.id}-${nextNumber(dir, `${person.id}-`)}.png`
  writeFileSync(join(dir, file), png, { flag: 'wx' })
  const cost = reportedCost(prediction)
  const record = jobRecord({
    file,
    person: person.id,
    model: model.id,
    name: model.name,
    prompt,
    look: person.look,
    size: CAST_SIZE,
    estimate: estimatePrice(model, CAST_SIZE, prompt),
    ...(cost === undefined ? {} : { cost }),
    prediction: prediction.id,
    created: new Date().toISOString(),
    seconds: Math.round((Date.now() - started) / 100) / 10,
  })
  writeFileSync(join(dir, file.replace(/\.png$/, '.json')), `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' })
  saved.push(file)
  say('status', { text: `Saved ${saved.length} of ${count}` })
  say('result', { result: record, shown: lookShown(record, person, videoDir) })
  return record
}
