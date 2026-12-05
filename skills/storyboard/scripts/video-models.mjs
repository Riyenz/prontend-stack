// The image-to-video models a shot can target on Atlas Cloud (atlascloud.ai). Fields, durations and
// prices are from each model's https://www.atlascloud.ai/models/<id>/llms.txt, read 2026-12-05.
// Limits change: read the page again before you change a row, and add a model the same way.
//
// durations lists the clip lengths in seconds the model accepts. end is the field that takes an end
// frame, or null. negative is the negative prompt field, or null: a model without one gets positive
// phrasing only. audio is the field that turns sound on, or null for a silent model; a silent model
// gets no "SFX:" or "Ambient noise:" cues. price is US dollars per second of video.

export const DEFAULT_VIDEO_MODEL = 'kwaivgi/kling-v3.0-pro/image-to-video'

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index)

export const VIDEO_MODELS = [
  { id: 'kwaivgi/kling-v3.0-pro/image-to-video', name: 'Kling 3.0 Pro', durations: range(3, 15), end: 'end_image', negative: null, audio: 'sound', price: 0.0952, promptMax: 2500, note: 'keeps the start image\'s layout and text; the output follows the image\'s shape' },
  { id: 'google/veo3.1/image-to-video', name: 'Veo 3.1', durations: [4, 6, 8], end: 'last_image', negative: 'negative_prompt', audio: 'generate_audio', price: 0.4, promptMax: null, note: 'dialogue in quotes and sound cues; 16:9 or 9:16 only' },
  { id: 'bytedance/seedance-2.0/image-to-video', name: 'Seedance 2.0', durations: range(4, 15), end: 'last_image', negative: null, audio: 'generate_audio', price: 0.09, promptMax: null, note: 'can return its last frame, for continuous shots' },
  { id: 'alibaba/wan-3.0-prime/image-to-video', name: 'Wan 3.0 Prime', durations: range(2, 30), end: 'last_image', negative: null, audio: 'audio', price: 0.0612, promptMax: 5000, note: 'long takes; has a seed' },
  { id: 'minimax/h3-max/image-to-video', name: 'MiniMax H3 Max', durations: range(5, 15), end: 'end_image', negative: null, audio: null, price: 0.38, promptMax: null, note: 'no sound' },
]

export function findVideoModel(id) {
  return VIDEO_MODELS.find(model => model.id === id) ?? null
}

// The clip to ask the model for: the shortest length it accepts that covers the shot, which the editor
// trims to the shot. null when the shot is longer than the model's longest clip.
export function clipSeconds(model, shotSeconds) {
  return model.durations.find(seconds => seconds >= shotSeconds - 1e-9) ?? null
}

// What the studio's model picker shows of each model.
export function videoModelChoices() {
  return VIDEO_MODELS.map(({ id, name, durations, end, negative, audio, price, note }) => ({ id, name, durations, end: Boolean(end), negative: Boolean(negative), audio: Boolean(audio), price, note }))
}
