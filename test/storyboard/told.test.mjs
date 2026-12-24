// How a video is told (told.mjs), a voice-over, ugc or a drama, on the made-up drama of late-bus.mjs: the line in
// brief.md and what it may say; who speaks on camera from it, in each kind, with a shot's own setting over it, and in a
// brief from before the line; the user's choice, which an agent that is building never writes over, and its Undo; what
// the script round tells the agent; the face in the picture prompt; and a change after clips are made: what it says
// before, what plays after, and the same clips again when it is changed back. No model is asked. storyboard.test.mjs
// runs it.
// Run: node test/storyboard/told.test.mjs
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { onCamera, speechStale } from '../../skills/storyboard/scripts/talking.mjs'
import { keepTold, readTold, setTold, undoTold } from '../../skills/storyboard/scripts/told.mjs'
import { toldChecks } from '../../skills/storyboard/scripts/told-plan.mjs'
import { BRIEF, lateBus, SHOTS } from './late-bus.mjs'

const scripts = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../skills/storyboard/scripts')
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-told-'))
process.on('exit', () => rmSync(repo, { recursive: true, force: true }))
const lab = name => join(repo, '.storyboard', name)
const env = { ...process.env, WHISPER_CLI: 'none', PRONTEND_ALIGNER: 'none', PRONTEND_DRAFT_VOICE: 'none' }
const node = (script, ...args) => promisify(execFile)(process.execPath, [join(scripts, script), ...args], { cwd: repo, env, maxBuffer: 1 << 25 }).then(({ stdout, stderr }) => ({ code: 0, out: stdout + stderr }), error => ({ code: error.code, out: error.stdout + error.stderr }))
const run = async (...args) => {
  const { code, out } = await node(...args)
  assert.equal(code, 0, out)
  return out
}
const built = name => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(lab(name), 'round-1.html'), 'utf8'))[1])
const brief = name => readFileSync(join(lab(name), 'brief.md'), 'utf8')
const told = kind => BRIEF.replace('Type: short drama\n', `Type: short drama\nTold as: ${kind}\n`)
const cameras = name => Object.fromEntries(Object.values(built(name).shots).map(shot => [shot.id, shot.onCamera?.id ?? null]))

// ---- Who speaks, by kind.
const cast = [{ id: 'mara', name: 'Mara' }, { id: 'ben', name: 'Ben' }]
const shots = [
  { id: 'over', vo: 'It was late.', cast: [], lines: null },
  { id: 'mara', vo: 'You are late.', cast: ['mara'], lines: [{ speaker: 'mara', vo: 'You are late.' }] },
  { id: 'unseen', vo: 'I ran.', cast: ['mara'], lines: [{ speaker: 'ben', vo: 'I ran.' }] },
  { id: 'both', vo: 'Why? I ran.', cast: ['mara', 'ben'], lines: [{ speaker: 'mara', vo: 'Why?' }, { speaker: 'ben', vo: 'I ran.' }] },
  { id: 'told', vo: 'He ran. I did.', cast: ['ben'], lines: [{ speaker: 'narrator', vo: 'He ran.' }, { speaker: 'ben', vo: 'I did.' }] },
  { id: 'app', vo: 'Look.', cast: ['mara'], still: 'frame', lines: [{ speaker: 'mara', vo: 'Look.' }] },
  { id: 'graphics', kind: 'motion', vo: 'Now.', cast: [], lines: null },
].map(({ lines, ...shot }) => ({ kind: 'footage', still: 'generate', ...shot, ...(lines ? { lines } : {}) }))
const says = (as, { type = 'short drama', picked = {}, from = shots } = {}) => Object.fromEntries([...onCamera(from, { brief: { type, told: as }, cast, picked }).byShot].map(([id, { who }]) => [id, who?.id ?? null]))
const nobody = Object.fromEntries(shots.map(shot => [shot.id, null]))
assert.deepEqual(says('voice-over', { type: 'UGC' }), nobody, 'a voice-over wins over the words of Type:')
assert.deepEqual(says('drama'), { ...nobody, mara: 'mara', told: 'ben' }, 'the one in the picture; not someone unseen, two at once, or an app screen')
assert.deepEqual(says(null), nobody, 'a drama in Type: alone says nothing, as before')
assert.deepEqual(says(null, { type: 'UGC-style, one person' }), says('ugc'), 'UGC in Type: counts as it did')
const own = shots.map(shot => (shot.id === 'over' ? { ...shot, cast: ['mara'], onCamera: true } : shot.id === 'mara' ? { ...shot, onCamera: false } : shot))
assert.deepEqual([says('voice-over', { from: own }).over, says('drama', { from: own }).mara], ['narrator', null], 'a shot\'s own setting wins')
assert.equal(says('voice-over', { picked: { both: 'ben' } }).both, 'ben', 'and so does the user\'s')
const one = [{ ...shots[1] }, { id: 'screen', kind: 'motion', still: 'generate', cast: [], vo: 'One tap.' }, { ...shots[0], id: 'more', cast: ['mara'] }]
assert.equal(says('ugc', { from: one }).more, 'mara', 'in ugc a line that names no one is the one person\'s')
ok('who speaks on camera, for each kind and for a brief with none')

// Clips from before a clip kept who speaks in it.
const [silent, heygen, veo, footage] = [{ model: 'kwaivgi/kling-v3.0-std/image-to-video' }, { model: 'heygen/avatar-6/image-to-video' }, { model: 'google/veo3.1/image-to-video', sound: true, prompt: 'She says: “You are late.”' }, { own: { id: 'x' } }]
const goes = (told, who) => [silent, heygen, veo, footage].map(record => speechStale(record, { who, said: 'You are late.', told }))
assert.deepEqual(goes('drama', cast[0]), ['nobody speaks in it', null, null, null])
assert.deepEqual(goes('voice-over', null), [null, 'made speaking', 'made speaking', null])
assert.deepEqual([...goes(null, cast[0]), ...goes(null, null)], Array(8).fill(null), 'an older video plays them all on')
ok('a silent clip is out where someone speaks, and a speaking one where nobody does')

const check = (kind, from, drawn = false) => toldChecks({ variant: 'A', shots: from }, { brief: { told: kind }, onScreen: onCamera(from, { brief: { told: kind }, cast, picked: {} }).byShot, drawn })
assert.deepEqual(check('drama', shots).problems, ['A--both: Mara and Ben both have a line in one shot, and only one person speaks on camera in a shot. Give the answer a shot of its own'])
assert.equal(check('drama', shots, true).problems.length, 0, 'only a warning once the shots are drawn')
assert.match(check('drama', shots, true).warnings.join(), /A--both/)
assert.match(check('drama', [shots[0]]).problems.join(), /no line says who says it/)
assert.match(check('ugc', shots).warnings.join(), /Mara and Ben speak/)
assert.match(check('drama', [{ ...shots[1], size: 'WS' }]).warnings.join(), /too wide to see the mouth/)
for (const kind of [null, 'voice-over']) assert.deepEqual(check(kind, shots), { problems: [], warnings: [] })
ok('the script round tells the agent to give an answer its own shot, to name who speaks, and to frame closer')

// ---- The line, and the user's choice over it.
const folder = lab('line')
mkdirSync(folder, { recursive: true })
const write = text => writeFileSync(join(folder, 'brief.md'), text)
write(BRIEF)
assert.equal(readTold(folder).as, null)
write(told('Drama'))
assert.deepEqual(readTold(folder), { as: 'drama', by: 'brief', problem: null })
write(told('a sad drama'))
assert.match(readTold(folder).problem, /"a sad drama" is not one of voice-over, ugc, drama/)
write(told('voice-over'))
assert.equal(setTold(folder, 'drama', { clips: { talk: 'talk-clip-1.mp4' } }), true)
assert.equal(brief('line'), told('drama'), 'the one line changes')
write(told('voice-over'))
assert.equal(readTold(folder).as, 'drama', 'an agent that wrote an older copy changes nothing')
assert.match(keepTold(folder).join(), /the user chose "Told as: drama".*brief\.md said "voice-over"/)
assert.equal(brief('line'), told('drama'))
assert.equal(setTold(folder, 'drama', { by: 'pick' }), false, 'using an idea does not make it less the user\'s')
assert.equal(readTold(folder).by, 'user')
undoTold(folder)
assert.equal(brief('line'), told('voice-over'))
assert.equal(readTold(folder).by, 'brief')
assert.equal(undoTold(folder), false)
write(BRIEF)
setTold(folder, 'ugc')
assert.equal(brief('line'), told('ugc'), 'a brief with no line gets one after Type:')
undoTold(folder)
assert.equal(brief('line'), BRIEF, 'and Undo takes it out again')
ok('Told as: in brief.md, the user\'s choice over an agent\'s, and Undo')

// ---- A round, with clips, changed and changed back.
const talks = SHOTS.flatMap(shot => (shot.id !== 'talk' ? [shot] : shot.lines.map(({ speaker, vo }, index) => ({ ...shot, id: `talk-${index + 1}`, duration: 2, lines: undefined, cast: [speaker.toLowerCase()], speaker, vo })))).map(shot => ({ ...shot, start: 'A person at a bus stop at night.', motion: 'The camera holds still as the rain falls.' }))
lateBus(lab('bus'), { shots: talks })
await run('round.mjs', '.storyboard/bus/round-1')
let board = built('bus')
assert.equal(board.told.as, null)
assert.deepEqual(Object.values(cameras('bus')).filter(Boolean), [], 'a drama with no line in its brief is made as it was')
assert.deepEqual(board.shots['A-stop--talk-1'].unsaid, [{ id: 'mara', name: 'Mara' }], 'and it is said before a clip is paid for')
const clip = (id, n, record) => {
  mkdirSync(join(lab('bus'), 'clips'), { recursive: true })
  const file = `${id}-clip-${n}.mp4`
  writeFileSync(join(lab('bus'), 'clips', file), 'x')
  writeFileSync(join(lab('bus'), 'clips', file.replace('.mp4', '.json')), JSON.stringify({ file, shot: id, model: 'kwaivgi/kling-v3.0-std/image-to-video', name: 'Kling 3.0 Std', prompt: board.shots[`A-stop--${id}`].prompts.motion, seconds: 5, cost: 0.42, created: `2026-12-0${n}T10:00:00.000Z`, start: { kind: 'still' }, ...record }))
}
for (const id of ['rain', 'talk-1', 'talk-2']) clip(id, 1)
clip('talk-1', 2)
writeFileSync(join(lab('bus'), 'clips/use.json'), JSON.stringify({ 'talk-1': 'talk-1-clip-1.mp4' }))
const chosen = () => Object.fromEntries(Object.values(built('bus').shots).filter(shot => shot.clipChosen).map(shot => [shot.id, shot.clipChosen]))
await run('round.mjs', '.storyboard/bus/round-1')
const before = { chosen: chosen(), lengths: Object.values(built('bus').shots).map(shot => shot.duration), brief: brief('bus') }
assert.deepEqual(before.chosen, { rain: 'rain-clip-1.mp4', 'talk-1': 'talk-1-clip-1.mp4', 'talk-2': 'talk-2-clip-1.mp4' })
const look = JSON.parse((await run('told-as.mjs', '.storyboard/bus', '--round', '1', '--look', '--json')).trim()).told
const labels = list => list.map(shot => shot.label.replace('A-stop--', ''))
assert.deepEqual(labels(look.plans.drama.out), ['talk-1', 'talk-2'])
assert.deepEqual(labels(look.plans.drama.on), ['talk-1', 'talk-2', 'talk-3', 'answer'])
assert.equal(look.plans.drama.cost, 0.44, 'two clips of 2 s on the model that has people speak, $0.11 a second')
assert.deepEqual(look.plans['voice-over'].out, [])
assert.equal(existsSync(join(lab('bus'), 'told-as.json')), false, 'looking changes nothing')
await run('told-as.mjs', '.storyboard/bus', '--round', '1', '--as', 'drama')
assert.deepEqual(chosen(), { rain: 'rain-clip-1.mp4' })
assert.deepEqual(cameras('bus'), { rain: null, 'talk-1': 'mara', 'talk-2': 'ben', 'talk-3': 'mara', answer: 'ben', end: null })
board = built('bus')
assert.equal(board.shots['A-stop--talk-1'].clips.length, 2, 'every take stays in the list')
assert.equal(board.shots['A-stop--talk-1'].clips[0].odd, 'nobody speaks in it')
assert.match(board.shots['A-stop--talk-1'].prompts.start, /Mara's face is clear and large in the frame, seen from the front or three-quarters, mouth closed\./)
assert.doesNotMatch(board.shots['A-stop--rain'].prompts.start ?? '', /mouth closed\./)
assert.deepEqual([board.told.written, board.told.before], [null, { as: null }])
clip('talk-1', 3, { model: 'heygen/avatar-6/image-to-video', speech: { by: 'clip', who: 'mara', said: 'You are late again.' } })
await run('told-as.mjs', '.storyboard/bus', '--round', '1', '--undo')
assert.deepEqual({ chosen: chosen(), lengths: Object.values(built('bus').shots).map(shot => shot.duration), brief: brief('bus') }, before, 'changed back, all is as it was')
// Another clip picked meanwhile is what plays from then on, under that kind alone.
writeFileSync(join(lab('bus'), 'clips/use.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(lab('bus'), 'clips/use.json'), 'utf8')), 'talk-1': 'talk-1-clip-2.mp4' }))
await run('told-as.mjs', '.storyboard/bus', '--round', '1', '--as', 'drama')
assert.equal(chosen()['talk-1'], 'talk-1-clip-3.mp4', 'a drama plays the clip in which she speaks')
await run('told-as.mjs', '.storyboard/bus', '--round', '1', '--undo')
assert.equal(chosen()['talk-1'], 'talk-1-clip-2.mp4')
ok('a change says what stays, what goes and about what it costs, keeps every take, and changes back')

// An agent built from a copy made before the choice, and one told by the user in the chat.
await run('told-as.mjs', '.storyboard/bus', '--round', '1', '--as', 'voice-over')
writeFileSync(join(lab('bus'), 'brief.md'), told('drama'))
assert.match(await run('round.mjs', '.storyboard/bus/round-1'), /told: the user chose "Told as: voice-over"/)
assert.deepEqual(Object.values(cameras('bus')).filter(Boolean), [])
assert.deepEqual(built('bus').shots['A-stop--talk-1'].unsaid, [], 'a voice-over by the user\'s own choice asks nothing before a clip')
assert.equal(built('bus').told.written, 'voice-over', 'the agent has it')
ok('an agent that builds with an older brief gets the user\'s choice back')

// Many shots turned on in one build, and one kept off.
await run('told-as.mjs', '.storyboard/bus', '--round', '1', '--undo')
await run('on-camera.mjs', '.storyboard/bus', '--round', '1', '--set', 'A-stop--talk-1=mara', '--set', 'A-stop--talk-2=no')
board = built('bus')
assert.equal(board.shots['A-stop--talk-1'].onCamera.id, 'mara')
assert.deepEqual([board.shots['A-stop--talk-2'].unsaid, board.shots['A-stop--talk-3'].unsaid.length], [[], 1])
ok('Speaks on camera for many shots at once, and off for good')
console.log('all told checks passed')
