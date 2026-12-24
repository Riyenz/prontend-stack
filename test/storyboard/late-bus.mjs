// A made-up drama for the tests of a voice for each person: a narrator, Mara and Ben at a bus stop, with a
// talk of three lines in one shot. lateBus(dir) writes its video folder with round-1 as the Sound & voice
// step; with frames it is drawn, on the pictures of beats/round-2, for the board and the hand-off. VOICES is
// what the fake Atlas's state.voices gives for its three voices, a tone each (tone-take.mjs).
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { toneTake } from './tone-take.mjs'

const beats = fileURLToPath(new URL('beats', import.meta.url))

export const BRIEF = `# The late bus, 15 s

Type: short drama
Output: 1080x1920
Length: 15 s
Price: $3.99/mo
Voiceover: yes

Look: A bus stop at night in light rain, one street lamp, 35 mm lens, shallow depth of field.

Voice: A calm storyteller, unhurried.
Voice name: Sulafat
Voice Mara: Tired and dry, a woman in her 30s who has waited too long.
Voice name Mara: Kore
Voice Ben: Out of breath, sorry and fast.
Voice name Ben: Algenib
`
export const SHOTS = [
  { id: 'rain', part: 'hook', beat: 'Rain', duration: 2, action: 'Rain falls on an empty bus stop.', vo: 'The last bus was late.' },
  { id: 'talk', part: 'product', beat: 'The talk', duration: 5, cast: ['mara', 'ben'], action: 'Ben runs up to Mara.', lines: [{ speaker: 'mara', vo: 'You are late again.' }, { speaker: 'Ben', vo: 'I ran here.' }, { speaker: 'mara', vo: 'From where?', pause: 1.2 }] },
  { id: 'answer', part: 'product', beat: 'The answer', duration: 3, cast: ['ben'], action: 'Ben looks away.', vo: 'From the wrong stop.', speaker: 'ben' },
  { id: 'end', part: 'end', beat: 'End', duration: 3, action: 'The bus comes.', vo: 'Then it came.' },
]
const CAST = { cast: [{ id: 'mara', name: 'Mara', look: 'a woman in her 30s, short curls, a mustard coat' }, { id: 'ben', name: 'Ben', look: 'a man in his 30s, a wet grey hoodie' }] }
const DRAWN = { rain: 'logo', talk: 'hook', answer: 'water', end: 'end' }

export const [NARRATOR, MARA, BEN] = [440, 300, 150]
export const VOICES = {
  Sulafat: toneTake(['The last bus was late.', 'Then it came.'], NARRATOR, 0.5),
  Kore: toneTake(['You are late again.', 'From where?'], MARA, 0.12),
  Algenib: toneTake(['I ran here.', 'From the wrong stop.'], BEN, 0.4),
}

export function lateBus(dir, { shots = SHOTS, frames = false, ...board } = {}) {
  const round = join(dir, 'round-1')
  mkdirSync(round, { recursive: true })
  writeFileSync(join(dir, 'brief.md'), BRIEF)
  cpSync(join(beats, 'captions.json'), join(dir, 'captions.json'))
  writeFileSync(join(round, 'cast.json'), JSON.stringify(CAST))
  let written = shots
  if (frames) {
    for (const name of ['card.json', 'flat.json']) cpSync(join(beats, 'round-2', name), join(round, name))
    for (const [id, from] of Object.entries(DRAWN)) cpSync(join(beats, `round-2/A-water--${from}.scene.json`), join(round, `A-stop--${id}.scene.json`))
    const drawn = JSON.parse(readFileSync(join(beats, 'round-2/A-water.board.json'), 'utf8')).shots
    written = shots.map((shot) => {
      const { size, angle, move, start, motion } = drawn.find(each => each.id === DRAWN[shot.id])
      return { size, angle, move, start, motion, ...shot }
    })
  }
  writeFileSync(join(round, 'A-stop.board.json'), JSON.stringify({ script: 'approved', music: { mood: 'Quiet', tempo: 'Slow', instruments: 'Soft piano', lifts: 'At the end', avoid: 'Vocals' }, ...board, shots: written }, null, 2))
}
