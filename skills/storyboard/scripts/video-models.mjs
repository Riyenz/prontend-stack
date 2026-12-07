// The image-to-video models a shot can target on Atlas Cloud (atlascloud.ai), and the voice model.
// Fields, durations and prices are from each model's https://www.atlascloud.ai/models/<id>/llms.txt,
// read 2026-12-05. Limits change: read the page again before you change a row, and add a model the
// same way.
//
// durations lists the clip lengths in seconds the model accepts. end is the field that takes an end
// frame, or null. negative is the negative prompt field, or null: a model without one gets positive
// phrasing only. audio is the field that turns sound on, or null for a silent model. Clips are made
// silent, sound false in that field, since the voice and the sound are laid in the edit: a shot's audio
// cues are for the edit, and only a shot that sets clipSound, such as someone speaking on camera, gets
// sound and its cues in the motion prompt. lastFrame is the field that asks for the clip's last frame
// back, for a continuous next shot. extra is sent as it is. price is US dollars per second of video,
// and soundPrice the price with sound on where it is higher. Atlas's pages list only the price: Kling
// bills sound on at 1.5 times it (a 3 s Kling 3.0 Std clip with sound came to $0.3213 on 2026-12-05).
// typical is about how many seconds a clip takes, for the studio's progress bar until this video has
// clips of its own to time: Kling 3.0 Std's is a real run's (117.5 s), the others a guess from it.

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index)

export const VIDEO_MODELS = [
  { id: 'kwaivgi/kling-v3.0-std/image-to-video', name: 'Kling 3.0 Std', durations: range(3, 15), end: 'end_image', negative: null, audio: 'sound', lastFrame: null, extra: {}, price: 0.0714, typical: 120, soundPrice: 0.1071, promptMax: 2500, note: 'keeps the start image\'s layout and text; the output follows the image\'s shape' },
  { id: 'kwaivgi/kling-v3.0-pro/image-to-video', name: 'Kling 3.0 Pro', durations: range(3, 15), end: 'end_image', negative: null, audio: 'sound', lastFrame: null, extra: {}, price: 0.0952, typical: 150, soundPrice: 0.1428, promptMax: 2500, note: 'Kling Std\'s finer tier' },
  { id: 'bytedance/seedance-2.0/image-to-video', name: 'Seedance 2.0', durations: range(4, 15), end: 'last_image', negative: null, audio: 'generate_audio', lastFrame: 'return_last_frame', extra: { resolution: '1080p', ratio: 'adaptive' }, price: 0.09, typical: 180, promptMax: null, note: 'returns its last frame, for continuous shots' },
  { id: 'google/veo3.1/image-to-video', name: 'Veo 3.1', durations: [4, 6, 8], end: 'last_image', negative: 'negative_prompt', audio: 'generate_audio', lastFrame: null, extra: { resolution: '1080p' }, price: 0.4, typical: 120, promptMax: null, note: 'dialogue in quotes and sound cues; 16:9 or 9:16 only' },
  { id: 'alibaba/wan-3.0-prime/image-to-video', name: 'Wan 3.0 Prime', durations: range(2, 30), end: 'last_image', negative: null, audio: 'audio', lastFrame: null, extra: { resolution: '1080p' }, price: 0.0612, typical: 180, promptMax: 5000, note: 'long takes; has a seed' },
  { id: 'minimax/h3-max/image-to-video', name: 'MiniMax H3 Max', durations: range(5, 15), end: 'end_image', negative: null, audio: null, lastFrame: null, extra: { resolution: '768P' }, price: 0.38, typical: 150, promptMax: null, note: 'no sound' },
]

// Every clip is a draft or a final. Drafts are cheap, to judge timing and motion in the animatic;
// finals are the clips the edit uses. Both take the same motion prompt. brief.md's "Draft model:" and
// "Final model:" lines change a pass's model for the video, and a shot's "model" its final model.
export const PASSES = ['draft', 'final']
export const PASS_MODELS = { draft: 'kwaivgi/kling-v3.0-std/image-to-video', final: 'bytedance/seedance-2.0/image-to-video' }

export function findVideoModel(id) {
  return VIDEO_MODELS.find(model => model.id === id) ?? null
}

// A clip runs a little past its shot, so the edit has room to cut: CLIP_MARGIN seconds. A hook's clip
// is HOOK_CLIP long, 4 to 5 s: the pain hook cuts fast, and a longer ask pays for footage the edit drops.
export const CLIP_MARGIN = 0.25
export const HOOK_CLIP = [4, 5]

// A shot that is the hook: its part is hook, or its beat says so, such as "Hook" or "Pain hook".
export function isHook(shot) {
  return shot?.part === 'hook' || /\bhook\b/i.test(shot?.beat ?? '')
}

// The clip to ask the model for: the shortest length it accepts that covers the shot and its margin, at
// least HOOK_CLIP's 4 s for a hook, which the editor trims to the shot. null when that is longer than
// the model's longest clip.
export function clipSeconds(model, shotSeconds, { hook = false } = {}) {
  const wanted = Math.max(shotSeconds + CLIP_MARGIN, hook ? HOOK_CLIP[0] : 0)
  return model.durations.find(seconds => seconds >= wanted - 1e-9) ?? null
}

// US dollars for a second of the model's clip, with sound on or off.
export function clipRate(model, sound) {
  return sound && model.audio ? model.soundPrice ?? model.price : model.price
}

// The request for one clip, in the model's own fields: what it does not take is left out.
export function videoRequest(model, { prompt, image, seconds, sound, endImage, negative, lastFrame }) {
  return {
    model: model.id,
    image,
    prompt,
    duration: seconds,
    ...(model.audio ? { [model.audio]: Boolean(sound) } : {}),
    ...(endImage && model.end ? { [model.end]: endImage } : {}),
    ...(negative && model.negative ? { [model.negative]: negative } : {}),
    ...(lastFrame && model.lastFrame ? { [model.lastFrame]: true } : {}),
    ...model.extra,
  }
}

// What the studio shows of each model.
export function videoModelChoices() {
  return VIDEO_MODELS.map(({ id, name, durations, end, negative, audio, lastFrame, price, soundPrice, typical, note }) => ({ id, name, durations, end: Boolean(end), negative: Boolean(negative), audio: Boolean(audio), lastFrame: Boolean(lastFrame), price, soundPrice: soundPrice ?? price, typical, note }))
}

// The voice for the voice-over: Gemini 2.5 Pro TTS on Atlas Cloud, which reads plain text and takes
// its direction (who speaks, how, at what pace) as words before the lines. It returns a WAV at 24 kHz.
// brief.md's "Voice name:" line picks another of its voices. typical is about how many seconds a take
// of a whole voice-over takes: a guess from single lines, which took 6.5 to 6.9 s.
export const VOICE_MODEL = { id: 'google/gemini-2.5-pro-tts', name: 'Gemini 2.5 Pro TTS', pricePerThousand: 0.08, typical: 15 }
export const VOICE_NAMES = ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar', 'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Achird', 'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat']
export const DEFAULT_VOICE = 'Leda'
export const DEFAULT_DIRECTION = 'Say this warmly and clearly, at a calm, unhurried pace.'
// The pause between lines is asked for in words. On a real take (2026-12-07) Gemini read this in one
// go and left 0.4 to 0.6 s between lines, while a breath inside a line ran up to 0.45 s: take.mjs
// finds the breaks by where they fall, not by length alone.
const READ_IN_ORDER = 'Read the lines after the colon in order as one continuous voiceover, nothing else, with a one-second pause between lines:'

// The text the voice model gets for one take: the direction once, then every line as the voice says
// it, one a row, in shot order.
export function takeText(direction, lines) {
  const lead = (direction || DEFAULT_DIRECTION).trim().replace(/\s*say only the words after the colon[^:]*:\s*$/i, '').replace(/:\s*$/, '.')
  return `${lead} ${READ_IN_ORDER}${lines.map(line => `\n${line}`).join('')}`
}

// Word times for a take when this Mac has no speech-to-text of its own: Seed ASR 2.0 on Atlas Cloud,
// with a time for each word, at $0.002 a minute of audio (atlascloud.ai, 2026-12-07). voice.mjs asks it
// once per take, as part of the voice job and its price.
export const SPEECH_MODEL = { id: 'bytedance/seed-asr-2.0', name: 'Seed ASR 2.0', perMinute: 0.002 }

export function speechCost(seconds) {
  return Math.round(seconds / 60 * SPEECH_MODEL.perMinute * 10000) / 10000
}

export function voiceCost(text) {
  return Math.round(text.length / 1000 * VOICE_MODEL.pricePerThousand * 10000) / 10000
}
