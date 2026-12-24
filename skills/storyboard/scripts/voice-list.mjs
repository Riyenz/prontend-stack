import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { VOICE_NAMES } from './video-models.mjs'

// Gemini's 30 voices in plain words, for choosing one by ear in the studio and for the agent to pick a
// fitting one: how each sounds, from Google's list of its voices (ai.google.dev, speech generation,
// 2026-12-24), and whether it is one of the lower or the higher ones (docs.cloud.google.com, Chirp 3 HD,
// which has the same 30).
//
// A short neutral clip of each voice may ship in ../voice/samples/<Name>.mp3. The list plays the clips
// that are there and says nothing of the rest: it never makes one.
const LOWER = {
  Achird: 'Friendly', Algenib: 'Gravelly', Algieba: 'Smooth', Alnilam: 'Firm', Charon: 'Matter-of-fact', Enceladus: 'Breathy', Fenrir: 'Excitable', Iapetus: 'Clear',
  Orus: 'Firm', Puck: 'Upbeat', Rasalgethi: 'Matter-of-fact', Sadachbia: 'Lively', Sadaltager: 'Knowledgeable', Schedar: 'Even', Umbriel: 'Easy-going', Zubenelgenubi: 'Casual',
}
const HIGHER = {
  Achernar: 'Soft', Aoede: 'Breezy', Autonoe: 'Bright', Callirrhoe: 'Easy-going', Despina: 'Smooth', Erinome: 'Clear', Gacrux: 'Mature',
  Kore: 'Firm', Laomedeia: 'Upbeat', Leda: 'Youthful', Pulcherrima: 'Direct', Sulafat: 'Warm', Vindemiatrix: 'Gentle', Zephyr: 'Bright',
}
const SAMPLES = fileURLToPath(new URL('../voice/samples', import.meta.url))

export const isLower = name => Object.hasOwn(LOWER, name)

// "Gravelly, lower voice": a voice for someone who does not know its name; null for one not on the list.
export function voiceSounds(name) {
  const trait = LOWER[name] ?? HIGHER[name]
  return trait ? `${trait}, ${isLower(name) ? 'lower' : 'higher'} voice` : null
}

// The list as the studio shows it: [{ name, sounds, lower, sample }], sample a data: URL, or null with no
// clip shipped.
export function voiceChoices() {
  const clips = existsSync(SAMPLES) ? new Set(readdirSync(SAMPLES)) : new Set()
  return VOICE_NAMES.map(name => ({ name, sounds: LOWER[name] ?? HIGHER[name], lower: isLower(name), sample: clips.has(`${name}.mp3`) ? `data:audio/mpeg;base64,${readFileSync(join(SAMPLES, `${name}.mp3`)).toString('base64')}` : null }))
}
