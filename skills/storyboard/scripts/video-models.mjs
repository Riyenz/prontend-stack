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

// The models that make a person on camera say the line (talking.mjs). speaks is 'sound' for one that moves the
// start picture to a recording it is sent, the line cut from the voice-over, whose length is the clip's: it
// takes no length, end image or last frame, and motion_prompt in place of prompt. It is 'itself' for one that
// speaks the line from the prompt, in a voice of its own. Avatar's pages were read 2026-12-24: a real 2.7 s
// clip on Avatar 6 Turbo took 39 s, and its first frame is close to the start picture, not the same.
const heygen = { end: null, negative: null, audio: null, lastFrame: null, extra: {}, durations: null, promptMax: 1200, speaks: 'sound' }
export const SPEAKING_MODELS = [
  { id: 'heygen/avatar-6/image-to-video', name: 'HeyGen Avatar 6', ...heygen, price: 0.11, typical: 60, note: 'moves the picture to the voice-over: the same voice all through' },
  { id: 'heygen/avatar-6-turbo/image-to-video', name: 'HeyGen Avatar 6 Turbo', ...heygen, price: 0.055, typical: 40, note: 'the same at half the price, less finely' },
  { ...VIDEO_MODELS.find(model => model.id === 'google/veo3.1/image-to-video'), speaks: 'itself', note: 'speaks the line itself, in a voice of its own, not the voice-over\'s' },
]
export const DEFAULT_SPEAKING_MODEL = SPEAKING_MODELS[0].id

export function findSpeakingModel(id) {
  return SPEAKING_MODELS.find(model => model.id === id) ?? null
}

// A shot's clips are takes, each made on the model picked in the studio's Make step when it was made,
// with that model's own fields, lengths and price. A video with no pick makes them on Kling 3.0 Std.
export const DEFAULT_VIDEO_MODEL = 'kwaivgi/kling-v3.0-std/image-to-video'

export function findVideoModel(id) {
  return VIDEO_MODELS.find(model => model.id === id) ?? findSpeakingModel(id)
}

// A hook longer than this, in seconds, is told to split: a pain hook cuts fast.
export const HOOK_MOST = 5

// A shot that is the hook: its part is hook, or its beat says so, such as "Hook" or "Pain hook".
export function isHook(shot) {
  return shot?.part === 'hook' || /\bhook\b/i.test(shot?.beat ?? '')
}

// The clip to ask the model for: the shortest length it accepts that covers the footage the film shows,
// the shot and the join into the next one, under which it still plays. Every second is paid for, so
// nothing more. null when that is longer than the model's longest clip. A model that follows a recording makes
// the recording's length, and one that speaks the line itself gets SPEAK_ROOM more, as it sets its own pace.
const SPEAK_ROOM = 0.5
export function clipSeconds(model, shotSeconds, joinSeconds = 0) {
  if (model.speaks === 'sound') return Math.ceil(Math.round((shotSeconds + joinSeconds) * 1000) / 100) / 10
  if (model.speaks === 'itself') shotSeconds += SPEAK_ROOM
  return model.durations.find(seconds => seconds >= shotSeconds + joinSeconds - 1e-9) ?? null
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
export function videoModelChoices(models = VIDEO_MODELS) {
  return models.map(({ id, name, durations, end, negative, audio, lastFrame, price, soundPrice, typical, note, speaks }) => ({ id, name, ...(speaks ? { speaks } : {}), durations, end: Boolean(end), negative: Boolean(negative), audio: Boolean(audio), lastFrame: Boolean(lastFrame), price, soundPrice: soundPrice ?? price, typical, note }))
}

// The voice for the voice-over: Gemini 2.5 Pro TTS on Atlas Cloud, which reads plain text and takes
// its direction (who speaks, how, at what pace) as words before the lines. It returns a WAV at 24 kHz.
// brief.md's "Voice name:" line picks another of its voices. typical is about how many seconds a take
// of a whole voice-over takes: a guess from single lines, which took 6.5 to 6.9 s.
export const VOICE_MODEL = { id: 'google/gemini-2.5-pro-tts', name: 'Gemini 2.5 Pro TTS', pricePerThousand: 0.08, typical: 15 }
// The voice models the Make step offers, the default first.
export const VOICE_MODELS = [VOICE_MODEL]

export function findVoiceModel(id) {
  return VOICE_MODELS.find(model => model.id === id) ?? null
}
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

export function voiceCost(text, model = VOICE_MODEL) {
  return Math.round(text.length / 1000 * model.pricePerThousand * 10000) / 10000
}

// The music bed: one instrumental track under the whole film, made from the board's music line, its
// parts in this order. Prices are Atlas Cloud's (atlascloud.ai, 2026-12-07). Suno v6 is the default:
// held to the line's style it makes the steady bed a voice needs, two tracks for one price. ElevenLabs
// Music and Sonilo make the length they are asked for, the film's length and MUSIC_TAIL more, for the
// fade at the end; MiniMax picks its own length, asked in words. typical is about how many seconds a
// take takes.
export const MUSIC_PARTS = { mood: 'Mood', tempo: 'Tempo', instruments: 'Instruments', lifts: 'Lifts and hits', avoid: 'Avoid' }
export const MUSIC_TAIL = 1
export const MUSIC_MODELS = [
  {
    id: 'suno/chirp-v6',
    name: 'Suno v6',
    perTake: 0.132,
    tracks: 2,
    typical: 120,
    note: 'Sends two tracks for one price. The default.',
    // variety off keeps both tracks close to the style, and style_weight holds them to it: a steady bed.
    request: (text, seconds, line) => ({ custom: true, instrumental: true, title: 'Background music', style: musicText({ ...line, avoid: '' }), negative_tags: line.avoid ?? '', duration: Math.min(360, Math.max(10, seconds)), variety: 'off', style_weight: 0.9 }),
  },
  {
    id: 'elevenlabs/music-v2.5/text-to-music',
    name: 'ElevenLabs Music v2.5',
    perMinute: 0.178,
    exact: true,
    typical: 60,
    note: 'Makes the exact length.',
    request: (text, seconds) => ({ prompt: text, duration: seconds, force_instrumental: true }),
  },
  {
    id: 'minimax/music-3.0',
    name: 'MiniMax Music 3.0',
    perTake: 0.15,
    typical: 120,
    note: 'Picks its own length, about the one asked for.',
    request: (text, seconds) => ({ prompt: `${text} About ${seconds} seconds long, with a clean ending.`, is_instrumental: true, format: 'mp3' }),
  },
  {
    id: 'sonilo/v1.1/text-to-music',
    name: 'Sonilo v1.1',
    perSecond: 0.003,
    minSeconds: 10,
    exact: true,
    typical: 60,
    note: 'Makes the exact length, 10 s or more.',
    request: (text, seconds) => ({ prompt: text, duration: Math.max(10, seconds), num_samples: 1 }),
  },
]
export const DEFAULT_MUSIC_MODEL = MUSIC_MODELS[0].id

export function findMusicModel(id) {
  return MUSIC_MODELS.find(model => model.id === id) ?? null
}

// The model a video's music is made with, from readMusic's { takes, use }: the one its playing take
// was made with, else its newest made take's, so a video keeps the model its music started on; the
// default for a video with none.
export function videoMusicModel({ takes, use }) {
  const made = takes.filter(take => findMusicModel(take.model))
  return (made.find(take => take.n === use) ?? made.at(-1))?.model ?? DEFAULT_MUSIC_MODEL
}

// The seconds asked for: the film's length and the tail, whole.
export function musicSeconds(total) {
  return Math.max(3, Math.ceil(total + MUSIC_TAIL))
}

// What one take costs on a model, for the seconds asked.
export function musicCost(model, seconds) {
  if (model.perMinute) return model.perMinute * seconds / 60
  if (model.perSecond) return model.perSecond * Math.max(model.minSeconds ?? 0, seconds)
  return model.perTake
}

// The words the model gets: what the track is for, then each part of the line that has words.
export function musicText(line) {
  const parts = Object.entries(MUSIC_PARTS).filter(([key]) => line?.[key]).map(([key, name]) => `${name}: ${line[key].replace(/[.\s]+$/, '')}.`)
  return ['Instrumental background music for a short video, no vocals.', ...parts].join(' ')
}

export function musicRequest(model, { line, seconds }) {
  return { model: model.id, ...model.request(musicText(line), seconds, line) }
}

// The models as the studio offers them, with the price of one take of each board's music, by variant.
export function musicModelChoices(totals) {
  return MUSIC_MODELS.map(model => ({
    id: model.id,
    name: model.name,
    note: model.note,
    tracks: model.tracks ?? 1,
    typical: model.typical,
    prices: Object.fromEntries(Object.entries(totals).map(([variant, total]) => [variant, Math.round(musicCost(model, musicSeconds(total)) * 10000) / 10000])),
  }))
}
