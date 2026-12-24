// Someone in the picture who says the line (talking.mjs), on the made-up drama of late-bus.mjs, with the fake
// Atlas and a tone for each voice: who speaks, by the board, the kind of video or the studio's pick; the clip made
// on HeyGen Avatar 6 from the start picture and that person's own line, padded to where the film plays it, and
// silent under the voice-over; what a clip waits for; and a clip that speaks the line itself, whose own voice is
// then the one sound of its shot, in the round, the film and the hand-off. storyboard.test.mjs runs it.
// Run: node test/storyboard/talking.test.mjs
import '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { onCamera, speakingPrompt, speechStale } from '../../skills/storyboard/scripts/talking.mjs'
import { changeWords, undoWords, wordsShown } from '../../skills/storyboard/scripts/words.mjs'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { BEN, BRIEF, lateBus, MARA, NARRATOR, SHOTS, VOICES } from './late-bus.mjs'
import { tonesIn } from './tone-take.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/storyboard/scripts')
const ok = text => console.log(`ok  ${text}`)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-talking-'))
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args])
// A clip with a tone in it from 0.5 to 2.5 s, as a model that speaks gives.
const [CLIP, SPOKE] = [720, 'spoke.mp4']
ffmpeg('-f', 'lavfi', '-t', '4', '-i', 'testsrc2=s=360x640:r=25', '-f', 'lavfi', '-t', '4', '-i', `sine=f=${CLIP}:r=48000,volume='if(between(t,0.5,2.5),0.6,0)':eval=frame`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(repo, SPOKE))
const mock = await startMediaMock({ audio: VOICES.Sulafat.audio, video: readFileSync(join(repo, SPOKE)) })
mock.state.voices = VOICES
const env = { ATLASCLOUD_API_BASE: mock.base, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none', PRONTEND_ALIGNER: 'none', PRONTEND_DRAFT_VOICE: 'none' }
const exec = promisify(execFile)
const node = (script, ...args) => exec(process.execPath, [join(scripts, script), ...args], { cwd: repo, env: { ...process.env, ...env }, maxBuffer: 1 << 24 }).then(({ stdout, stderr }) => ({ code: 0, out: stdout + stderr }), error => ({ code: error.code, out: error.stdout + error.stderr }))
const lab = name => join(repo, '.storyboard', name)
const built = name => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(lab(name), 'round-1.html'), 'utf8'))[1])
const run = async (script, name, ...args) => {
  const ended = await node(script, `.storyboard/${name}`, '--round', '1', ...args)
  assert.equal(ended.code, 0, ended.out)
  return ended.out
}
const build = async (name) => {
  const ended = await node('round.mjs', `.storyboard/${name}/round-1`)
  assert.equal(ended.code, 0, ended.out)
  return ended.out
}
const sent = () => [...mock.predictions.values()].filter(prediction => prediction.kind === 'video').map(prediction => prediction.json)
// What was sent from its address, as a file.
const upload = (url) => {
  const file = join(repo, 'sent.mp3')
  writeFileSync(file, mock.uploads[Number(/(\d+)\.png$/.exec(url)[1]) - 1])
  return file
}
function pictures(name, ids) {
  mkdirSync(join(lab(name), 'generated'), { recursive: true })
  for (const id of ids) {
    const label = `A-stop--${id}`
    const file = `round-1-${label}-1.png`
    ffmpeg('-f', 'lavfi', '-i', 'color=c=0xb07a4a:size=270x480', '-frames:v', '1', join(lab(name), 'generated', file))
    writeFileSync(join(lab(name), 'generated', file.replace('.png', '.json')), JSON.stringify({ file, round: 'round-1', label, model: 'google/nano-banana-2.1/edit', name: 'Nano Banana', prompt: 'x', size: [270, 480], created: '2026-12-01T10:00:00.000Z', seconds: 20, cost: 0.039 }))
  }
}
const spoken = SHOTS.map(shot => ({ talk: { ...shot, onCamera: 'mara' }, answer: { ...shot, onCamera: true } })[shot.id] ?? shot)

// ---- Who speaks on camera.
{
  const cast = [{ id: 'mara', name: 'Mara' }, { id: 'ben', name: 'Ben' }]
  const shot = more => ({ id: 'one', kind: 'film', vo: 'Late again.', cast: [], ...more })
  const who = (more, { type = 'short drama', picked = {} } = {}) => onCamera([shot(more)], { brief: { type }, cast, picked }).byShot.get('one').who?.name ?? null
  assert.equal(who({ cast: ['mara'] }), null)
  assert.equal(who({ cast: ['mara'], onCamera: true }), 'Mara', 'the one person in the picture, with no name on the line')
  assert.equal(who({}, { type: 'UGC ad' }), 'Narrator')
  assert.equal(who({}, { type: 'A talking video' }), 'Narrator')
  assert.equal(who({ onCamera: false }, { type: 'UGC ad' }), null)
  assert.equal(who({ onCamera: false }, { picked: { one: true } }), 'Narrator', 'the studio\'s pick wins')
  assert.equal(who({ vo: '', onCamera: true }), null)
  const two = [{ speaker: 'mara', vo: 'Late.' }, { speaker: 'ben', vo: 'Sorry.' }]
  assert.equal(who({ cast: ['mara', 'ben'], lines: two, onCamera: 'ben' }), 'Ben')
  assert.match(onCamera([shot({ cast: ['mara', 'ben'], lines: two, onCamera: true })], { brief: {}, cast, picked: {} }).problems[0], /Mara and Ben speak in it/)
  assert.equal(speechStale({ seconds: 3 }, { who: null }), null, 'a clip from before plays as it did')
}
ok('who speaks on camera: the studio\'s pick, then the board, then a UGC or talking video')

// ---- By default the clip is made from that person's own line of the voice-over, and plays silent under it.
lateBus(lab('drama'), { frames: true, shots: spoken })
pictures('drama', ['rain', 'talk', 'answer', 'end'])
await build('drama')
let shots = built('drama').shots
assert.deepEqual(Object.values(shots).map(shot => shot.onCamera?.name ?? null), [null, 'Mara', 'Ben', null])
assert.deepEqual([built('drama').picks.speaking, built('drama').picks.clip], ['heygen/avatar-6/image-to-video', 'kwaivgi/kling-v3.0-std/image-to-video'])
const early = await node('clip.mjs', '.storyboard/drama', '--round', '1', '--shot', 'A-stop--talk')
assert.notEqual(early.code, 0)
assert.match(early.out, /Needs Mara's voice first/)
assert.equal(sent().length, 0, 'nothing was paid for')
await run('voice.mjs', 'drama')
await run('clip.mjs', 'drama', '--shot', 'A-stop--talk')
await run('clip.mjs', 'drama', '--shot', 'A-stop--rain')
const [mara, rain] = sent()
assert.deepEqual([Object.keys(mara).sort(), mara.model], [['audio', 'image', 'model', 'motion_prompt'], 'heygen/avatar-6/image-to-video'])
assert.equal(rain.model, 'kwaivgi/kling-v3.0-std/image-to-video')
const board = built('drama')
shots = board.shots
const talk = shots['A-stop--talk']
const line = tonesIn(upload(mara.audio), [NARRATOR, MARA, BEN])
assert.deepEqual(line.map(item => item.hz), line.map(() => MARA), 'only the one on camera is in the sound sent')
const played = tonesIn(join(lab('drama'), talk.voice.src), [NARRATOR, MARA, BEN]).filter(item => item.hz === MARA)
assert.equal(line.length, played.length)
const starts = talk.speech.sound.at
line.forEach((item, index) => assert.ok(Math.abs(item.from - played[index].from - starts) < 0.12, `line ${index} at ${item.from}, in the film at ${played[index].from + starts}`))
const record = JSON.parse(readFileSync(join(lab('drama'), 'clips/talk-clip-1.json'), 'utf8'))
assert.deepEqual([record.speech.by, record.speech.who, record.speech.lines.length], ['sound', 'mara', 2])
assert.ok(record.seconds >= talk.duration)
assert.equal(talk.speech.by, 'voice')
ok('a speaking shot waits for its voice, then Avatar 6 gets the picture and that person\'s lines where the film has them')

// ---- The film plays the whole voice-over once, and the clip silent.
{
  await run('render.mjs', 'drama', '--variant', 'A-stop', '--quality', 'draft')
  const film = tonesIn(join(lab('drama'), 'final/film-draft.mp4'), [NARRATOR, MARA, BEN, CLIP])
  assert.deepEqual(film.filter(item => item.to - item.from > 0.15).map(item => item.hz).filter((hz, index, all) => hz !== all[index - 1]), [NARRATOR, MARA, BEN, MARA, BEN, NARRATOR], 'the voice-over once, and nothing of the clip')
  await run('on-camera.mjs', 'drama', '--shot', 'A-stop--answer', '--who', 'no')
  assert.equal(built('drama').shots['A-stop--answer'].onCamera, null)
  await run('on-camera.mjs', 'drama', '--shot', 'A-stop--talk', '--who', 'ben')
  const other = built('drama').shots['A-stop--talk']
  assert.equal(other.onCamera.name, 'Ben')
  assert.equal(other.clips[0].odd, 'someone else speaks')
  await run('on-camera.mjs', 'drama', '--shot', 'A-stop--talk', '--who', 'mara')
  assert.ok(!built('drama').shots['A-stop--talk'].clips[0].odd)
}
ok('on-camera.mjs: no one, or another speaker, whose clip is then to be made again')

// ---- A line changed in the studio: the clip that says the old one plays nowhere, and is back with the old words.
{
  changeWords(lab('drama'), { round: 'round-1', variant: 'A-stop', shot: 'talk', k: 0, what: 'line', text: 'You are late, again.  And wet.', before: '' })
  const paid = sent().length
  const refused = await node('clip.mjs', '.storyboard/drama', '--round', '1', '--shot', 'A-stop--talk')
  assert.match(refused.out, /Needs Mara's voice/, 'not made for the old words from a page built before the change')
  assert.equal(sent().length, paid)
  const talk = built('drama').shots['A-stop--talk']
  assert.deepEqual([talk.clipChosen, talk.clips[0].odd], [null, 'older words'])
  undoWords(lab('drama'), wordsShown(lab('drama'), 'round-1')[0].id)
  await build('drama')
  assert.equal(built('drama').shots['A-stop--talk'].clipChosen, 'talk-clip-1.mp4')
}
ok('a line changed in the studio puts the clip that says it out, before anything is paid for')

// ---- Real footage of that person saying it: its sound is on from the start, and is the shot's.
await run('on-camera.mjs', 'drama', '--shot', 'A-stop--answer', '--who', 'yes')
await run('own-clip.mjs', 'drama', '--shot', 'A-stop--answer', '--file', join(repo, SPOKE))
{
  const { own, speech, voice, duration, clipChosen } = { ...built('drama').shots['A-stop--answer'], own: built('drama').shots['A-stop--answer'].clips[0].own }
  assert.deepEqual([own.sound, speech.by, speech.leftOut, voice.src], [true, 'clip', true, `clips/${clipChosen.replace('.mp4', '.voice.mp3')}`])
  assert.ok(Math.abs(duration - 2.8) < 0.11, `as long as the speech in it: ${duration}`)
  // Its line changed in the studio: it plays on, and nothing is filmed with it before a warning.
  const change = text => changeWords(lab('drama'), { round: 'round-1', variant: 'A-stop', shot: 'answer', k: 0, what: 'line', text, before: '' })
  change('From the last stop of all.')
  await build('drama')
  assert.match(built('drama').shots['A-stop--answer'].speech.fault, /^The line changed since your clip was added/)
  const refused = await node('render.mjs', '.storyboard/drama', '--round', '1', '--variant', 'A-stop', '--quality', 'final')
  assert.notEqual(refused.code, 0)
  assert.match(refused.out, /Shot 3: The line changed since your clip was added/)
  await run('own-clip.mjs', 'drama', '--shot', 'A-stop--answer', '--take', built('drama').shots['A-stop--answer'].clipChosen, '--sound', 'on')
  assert.equal(built('drama').shots['A-stop--answer'].speech.fault, null, 'saved again for the new line')
  change('From the wrong stop.')
  await run('clip.mjs', 'drama', '--shot', 'A-stop--answer', '--use', 'none')
  assert.equal(built('drama').shots['A-stop--answer'].speech.by, 'voice', 'without it, the voice-over says the line again')
}
ok('real footage on a speaking shot is heard, and leaves the line to the voice-over when it is taken off')

// ---- A clip that speaks the line itself is its shot's one sound, and its lines leave the voice-over.
lateBus(lab('own'), { frames: true, shots: spoken })
pictures('own', ['rain', 'talk', 'answer', 'end'])
await build('own')
await run('pick-model.mjs', 'own', '--step', 'speaking', '--model', 'google/veo3.1/image-to-video')
assert.ok(built('own').shots['A-stop--talk'].speech.leftOut)
const out = await run('voice.mjs', 'own')
const speakers = built('own').boards[0].speakers
assert.deepEqual(speakers.map(speaker => speaker.id), ['narrator'], `only the voice over the picture is read: ${out}`)
await run('clip.mjs', 'own', '--shot', 'A-stop--answer')
const veo = sent().at(-1)
assert.equal(veo.model, 'google/veo3.1/image-to-video')
assert.ok(JSON.stringify(veo).includes('Ben says in'))
assert.ok(JSON.stringify(veo).includes('From the wrong stop.'))
const answer = built('own').shots['A-stop--answer']
assert.deepEqual([answer.speech.by, answer.clipChosen, answer.voice.src], ['clip', 'answer-clip-1.mp4', 'clips/answer-clip-1.voice.mp3'])
assert.deepEqual(tonesIn(join(lab('own'), answer.voice.src), [NARRATOR, MARA, BEN, CLIP]).map(item => item.hz), [CLIP])
assert.ok(Math.abs(answer.duration - 2.8) < 0.11, `as long as its speech with a little air: ${answer.duration}`)
const exported = await node('export.mjs', '.storyboard/own/round-1', 'A-stop')
assert.equal(exported.code, 0, exported.out)
assert.ok(existsSync(join(lab('own'), 'final/voice-over.mp3')), exported.out)
const mixed = tonesIn(join(lab('own'), 'final/voice-over.mp3'), [NARRATOR, MARA, BEN, CLIP])
assert.deepEqual([...new Set(mixed.map(item => item.hz))], [NARRATOR, CLIP], 'the clip\'s voice between the narrator\'s')
await run('render.mjs', 'own', '--variant', 'A-stop', '--quality', 'draft')
const film = tonesIn(join(lab('own'), 'final/film-draft.mp4'), [NARRATOR, MARA, BEN, CLIP]).filter(item => item.to - item.from > 0.15)
assert.deepEqual(film.map(item => item.hz).filter((hz, index, all) => hz !== all[index - 1]), [NARRATOR, CLIP, NARRATOR], 'the clip\'s voice once, between the narrator\'s lines')
const own = film.filter(item => item.hz === CLIP)
assert.ok(Math.abs(own[0].from - (answer.in + 0.5)) < 0.15, `it sounds with its picture: ${own[0].from}, shot from ${answer.in}`)
ok('Veo 3.1 speaks the line: left out of the voice-over, its own voice cut, evened and as long as it speaks, once in the film and the hand-off')

// ---- Every line said in its clip: no voice-over at all.
lateBus(lab('ugc'), { frames: true, shots: SHOTS.map(({ lines, speaker, cast, ...shot }) => ({ ...shot, vo: shot.vo ?? 'You are late again.' })) })
writeFileSync(join(lab('ugc'), 'brief.md'), BRIEF.replace('Type: short drama', 'Type: UGC').replace(/^Voice (name )?(Mara|Ben).*\n/gm, ''))
await build('ugc')
assert.ok(Object.values(built('ugc').shots).every(shot => shot.onCamera))
await run('pick-model.mjs', 'ugc', '--step', 'speaking', '--model', 'google/veo3.1/image-to-video')
assert.ok(Object.values(built('ugc').shots).every(shot => shot.speech.leftOut))
const none = await node('voice.mjs', '.storyboard/ugc', '--round', '1')
assert.notEqual(none.code, 0)
ok('a UGC video speaks on camera in every shot, and needs no voice-over when its clips speak')
assert.match(speakingPrompt({ ...SHOTS[0], motion: 'She looks up.', onCamera: { id: 'narrator', name: 'Narrator' } }, 'fil-PH'), /The person says in natural Filipino Tagalog: "The last bus was late\."/)

await mock.close()
