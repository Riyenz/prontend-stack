// A voice for each person in the story, on a made-up drama of two people and a narrator, with serve.mjs, the
// fake Atlas, a tone for each voice (tone-take.mjs) and no word aligner. storyboard.test.mjs runs it.
// Run: node test/storyboard/voices.test.mjs
import { ledgerJobs } from '../temp-cache.mjs'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { MOCK_KEY, startMediaMock } from './atlas-media-mock.mjs'
import { BEN, BRIEF, lateBus, MARA, NARRATOR, SHOTS, VOICES } from './late-bus.mjs'
import { tonesIn, toneTake } from './tone-take.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const scripts = resolve(here, '../../skills/storyboard/scripts')
const ok = text => console.log(`ok  ${text}`)
const exec = promisify(execFile)
const repo = mkdtempSync(join(tmpdir(), 'storyboard-voices-'))
const lab = join(repo, '.storyboard/late-bus')
const mock = await startMediaMock({ audio: Buffer.from('') })
const env = { ...process.env, PRONTEND_ATLAS_FAKE_KEY: MOCK_KEY, ATLASCLOUD_API_BASE: mock.base, ATLASCLOUD_POLL_MS: '20', ATLASCLOUD_KEYCHAIN: 'storyboard-test-no-such-item', WHISPER_CLI: 'none', PRONTEND_ALIGNER: 'none', PRONTEND_DRAFT_VOICE: 'none' }
const node = (script, ...args) => exec(process.execPath, [join(scripts, script), ...args], { cwd: repo, env, maxBuffer: 1 << 24 }).then(({ stdout, stderr }) => ({ code: 0, out: stdout + stderr }), error => ({ code: error.code, out: error.stdout + error.stderr }))
const voice = (...args) => node('voice.mjs', '.storyboard/late-bus', '--round', '1', ...args)
const build = () => node('round.mjs', '.storyboard/late-bus/round-1')
const readJson = file => JSON.parse(readFileSync(file, 'utf8'))
const built = () => JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(lab, 'round-1.html'), 'utf8'))[1])
const boardFile = join(lab, 'round-1/A-stop.board.json')
const change = (edit) => {
  const board = readJson(boardFile)
  edit(board)
  writeFileSync(boardFile, JSON.stringify(board, null, 2))
}
const close = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} against ${b}`)

lateBus(lab)
mock.state.voices = { ...VOICES, Kore: { ...VOICES.Kore } }
const asked = () => mock.requests.filter(request => request.path === '/api/v1/model/generateAudio').map(request => JSON.parse(request.body)).filter(body => body.voice)

// ---- One press reads every speaker in a take of their own, and lays the talk in the script's order.
const first = await build()
assert.equal(first.code, 0, first.out)
const before = built().boards[0]
assert.deepEqual(before.speakers.map(({ id, name, voice, sounds, needs }) => [id, name, voice, sounds, needs]), [['narrator', 'Narrator', 'Sulafat', 'Warm, higher voice', 'take'], ['mara', 'Mara', 'Kore', 'Firm, higher voice', 'take'], ['ben', 'Ben', 'Algenib', 'Gravelly, lower voice', 'take']])
assert.deepEqual([before.take, before.takes], [null, []])
// The whole suite shares one spend log.
const reads = () => ledgerJobs().filter(job => job.kind === 'voice' && !job.model.includes('asr')).length
const readBefore = reads()
const made = await voice()
assert.equal(made.code, 0, made.out)
assert.deepEqual(asked().map(body => [body.voice, body.text.split('\n').slice(1)]).sort(), [['Algenib', ['I ran here.', 'From the wrong stop.']], ['Kore', ['You are late again.', 'From where?']], ['Sulafat', ['The last bus was late.', 'Then it came.']]], 'each speaker\'s lines in one request, in their voice')
assert.ok(asked().find(body => body.voice === 'Kore').text.startsWith('Tired and dry'), 'as the brief says they speak')
const board = built()
const scene = board.boards[0]
assert.match(scene.take, /^voice-takes\/scene-\w+\.mp3$/)
const heard = tonesIn(join(lab, scene.take), [NARRATOR, MARA, BEN])
assert.deepEqual(heard.map(item => item.hz), [NARRATOR, MARA, BEN, MARA, BEN, NARRATOR], 'in the order of the script')
const gaps = heard.slice(1).map((item, index) => item.from - heard[index].to)
gaps.forEach((gap, index) => close(gap, index === 2 ? 1.2 : 0.3, 0.05, `the space before line ${index + 2}`))
assert.ok(Math.max(...heard.map(item => item.loud)) - Math.min(...heard.map(item => item.loud)) < 2.5, `as loud as each other: ${heard.map(item => item.loud.toFixed(1))}`)
const length = (board, id) => board.shots[`A-stop--${id}`].duration
close(length(board, 'talk'), 4, 0.2, 'a shot is as long as its talk')
assert.ok(scene.subtitles.chunks.every(chunk => [SHOTS[0].vo, ...SHOTS[1].lines.map(line => line.vo), SHOTS[2].vo, SHOTS[3].vo].some(line => line.includes(chunk.words.map(word => word.text).join(' ')))), 'no subtitle holds the words of two people')
assert.equal(reads() - readBefore, 3, 'each in the spend log')
ok('one press: each speaker\'s lines in one take, in their own voice and direction, laid in the script\'s order, a quick answer after 0.3 s and the asked pause after 1.2 s, all as loud as each other; shots and subtitles follow')

// ---- One person's words change: only their take is out of date, and only it is read again.
const takesOf = () => Object.fromEntries(built().boards[0].speakers.map(speaker => [speaker.id, [speaker.needs, speaker.take]]))
const had = takesOf()
change((board) => { board.shots[2].vo = 'From the other stop.' })
await build()
assert.deepEqual(takesOf(), { ...had, ben: ['words', had.ben[1]] })
mock.state.voices.Algenib = toneTake(['I ran here.', 'From the other stop.'], BEN, 0.4)
let sent = asked().length
const again = await voice()
assert.equal(again.code, 0, again.out)
assert.deepEqual(asked().slice(sent).map(body => body.voice), ['Algenib'], 'only Ben is read again')
assert.deepEqual(takesOf(), { ...had, ben: [null, 'voice-takes/ben-take-2.mp3'] })
// Again for one person who needs nothing, then their first take picked back.
sent = asked().length
assert.equal((await voice('--speaker', 'mara')).code, 0)
assert.deepEqual([asked().slice(sent).map(body => body.voice), takesOf().mara[1], takesOf().narrator], [['Kore'], 'voice-takes/mara-take-2.mp3', had.narrator])
const second = built().boards[0].take
assert.equal((await voice('--speaker', 'mara', '--use', 'mara-take-1.mp3')).code, 0)
assert.equal(takesOf().mara[1], 'voice-takes/mara-take-1.mp3')
assert.notEqual(built().boards[0].take, second)
assert.equal(asked().length, sent + 1, 'a pick is free')
ok('a changed line puts only its speaker\'s take out of date; Again reads one person; a pick among their takes is free, and the others stay')

// ---- A pause and the order are laid again for free.
change((board) => { board.shots[1].lines[1].pause = 0 })
await build()
const quick = tonesIn(join(lab, built().boards[0].take), [NARRATOR, MARA, BEN])
close(quick[2].from - quick[1].to, 0, 0.05, 'an answer with no pause')
assert.ok(built().boards[0].speakers.every(speaker => !speaker.needs))
assert.equal(asked().length, sent + 1)
ok('a pause changed is laid again with nothing read and nothing spent')

// ---- Change voice: the brief keeps it; a voice someone has is refused; one already read plays at once.
const changed = await voice('--speaker', 'ben', '--voice', 'Charon')
assert.equal(changed.code, 0, changed.out)
assert.match(readFileSync(join(lab, 'brief.md'), 'utf8'), /^Voice name Ben: Charon$/m)
assert.deepEqual([takesOf().ben[0], takesOf().mara[0]], ['voice', null])
const shared = await voice('--speaker', 'ben', '--voice', 'Kore')
assert.notEqual(shared.code, 0)
assert.match(shared.out, /Mara/)
assert.match(readFileSync(join(lab, 'brief.md'), 'utf8'), /^Voice name Ben: Charon$/m, 'the brief is left as it was')
assert.equal((await voice('--speaker', 'ben', '--voice', 'Algenib')).code, 0)
assert.deepEqual(takesOf().ben, [null, 'voice-takes/ben-take-2.mp3'])
assert.equal(asked().length, sent + 1)
writeFileSync(join(lab, 'brief.md'), BRIEF.replace('Mara: Kore', 'Mara: Algenib'))
assert.match((await build()).out, /Mara and Ben both speak in Algenib/)
writeFileSync(join(lab, 'brief.md'), BRIEF)
await build()
ok('Change voice writes the brief and spends nothing; two people never share a voice, and going back plays the take made before')

// ---- One speaker fails: the others are kept, and only that one is left to make.
const failing = join(repo, '.storyboard/failing')
lateBus(failing)
await node('round.mjs', '.storyboard/failing/round-1')
mock.state.voices.Kore.fails = true
const failed = await node('voice.mjs', '.storyboard/failing', '--round', '1')
assert.notEqual(failed.code, 0, failed.out)
delete mock.state.voices.Kore.fails
await node('round.mjs', '.storyboard/failing/round-1')
const left = JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(failing, 'round-1.html'), 'utf8'))[1]).boards[0].speakers
assert.deepEqual(left.map(speaker => [speaker.id, speaker.needs, Boolean(speaker.failed)]), [['narrator', null, false], ['mara', 'take', true], ['ben', null, false]])
sent = asked().length
assert.equal((await node('voice.mjs', '.storyboard/failing', '--round', '1')).code, 0)
assert.deepEqual(asked().slice(sent).map(body => body.voice), ['Kore'])
ok('one voice that fails leaves the others made, says why, and is the only one made next')

// ---- One named speaker is one take in their voice; a take joined by hand, with no speakers, plays on.
const small = join(repo, '.storyboard/alone')
lateBus(small, { shots: [{ ...SHOTS[2], vo: 'I ran here.' }, { ...SHOTS[3], vo: 'From the wrong stop.', speaker: 'Ben' }] })
mock.state.voices.Algenib = toneTake(['I ran here.', 'From the wrong stop.'], BEN, 0.4)
await node('round.mjs', '.storyboard/alone/round-1')
sent = asked().length
const alone = await node('voice.mjs', '.storyboard/alone', '--round', '1')
assert.equal(alone.code, 0, alone.out)
assert.deepEqual(asked().slice(sent).map(body => [body.voice, body.text.startsWith('Out of breath')]), [['Algenib', true]])
assert.deepEqual(readdirSync(join(small, 'voice-takes')).filter(name => name.endsWith('.mp3')), ['take-1.mp3'])
ok('a board with one named speaker is one take, as ever, in that speaker\'s voice')

// ---- The hand-off: script.md, voice-over.mp3 and each line's own cut, for a clip of that person speaking.
const drawn = join(repo, '.storyboard/drawn')
lateBus(drawn, { frames: true })
await node('round.mjs', '.storyboard/drawn/round-1')
await node('verify.mjs', '.storyboard/drawn/round-1.html')
assert.equal((await node('voice.mjs', '.storyboard/drawn', '--round', '1')).code, 0)
const checked = await node('verify.mjs', '.storyboard/drawn/round-1.html')
assert.equal(checked.code, 0, checked.out)
const exported = await node('export.mjs', '.storyboard/drawn/round-1', 'A-stop')
assert.equal(exported.code, 0, exported.out)
const final = readdirSync(join(drawn, 'final'))
for (const name of ['voice-over.mp3', '01-rain.narrator-1.mp3', '02-talk.mara-1.mp3', '02-talk.ben-2.mp3', '02-talk.mara-3.mp3', '02-talk.voice.mp3', '03-answer.ben-1.mp3']) assert.ok(final.includes(name), name)
const script = readFileSync(join(drawn, 'final/script.md'), 'utf8')
assert.match(script, /Mara: You are late again\.<br>Ben: I ran here\.<br>Mara: From where\?/)
assert.match(readFileSync(join(drawn, 'final/shots.md'), 'utf8'), /each speaker in their own voice.*Narrator: Sulafat, Mara: Kore, Ben: Algenib/)
assert.deepEqual(tonesIn(join(drawn, 'final/voice-over.mp3'), [NARRATOR, MARA, BEN]).map(item => item.hz), [NARRATOR, MARA, BEN, MARA, BEN, NARRATOR])
assert.deepEqual(tonesIn(join(drawn, 'final/02-talk.ben-2.mp3'), [NARRATOR, MARA, BEN]).map(item => item.hz), [BEN], 'Ben\'s line alone, for a clip of Ben speaking')
ok('the hand-off: the scene as voice-over.mp3, script.md with who says each line, and each line\'s own cut')

// ---- A video in progress: one take of every line, made or joined before its lines had speakers, plays on.
const joined = join(repo, '.storyboard/joined')
const plain = SHOTS.map(({ speaker, lines, cast, ...shot }) => ({ ...shot, vo: lines ? lines.map(line => line.vo).join(' ') : shot.vo }))
lateBus(joined, { shots: plain })
mock.state.voices.Sulafat = toneTake(plain.map(shot => shot.vo), NARRATOR, 0.5)
await node('round.mjs', '.storyboard/joined/round-1')
assert.equal((await node('voice.mjs', '.storyboard/joined', '--round', '1')).code, 0)
const joinedBoard = () => {
  const { shots, boards } = JSON.parse(/^const BOARD = (.*);$/m.exec(readFileSync(join(joined, 'round-1.html'), 'utf8'))[1])
  return { take: boards[0].take, lengths: boards[0].labels.map(label => shots[label].duration), needs: boards[0].speakers?.map(speaker => speaker.needs) }
}
const one = joinedBoard()
assert.deepEqual([one.take, one.needs], ['voice-takes/take-1.mp3', undefined])
lateBus(joined)
await node('round.mjs', '.storyboard/joined/round-1')
assert.deepEqual(joinedBoard(), { ...one, needs: ['take', 'take', 'take'] })
ok('a take of every line made before its lines had speakers plays as it did, until the voices are made')
await mock.close()
