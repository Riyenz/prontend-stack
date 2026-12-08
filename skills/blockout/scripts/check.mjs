// The picture check: a cheap vision model on Atlas Cloud looks at a storyboard shot's picture as soon as
// it is made, in the same job, before anyone pays for a clip from it. It looks for what went wrong in the
// past reels: teeth in a smile, garbled or made-up text, broken hands, something in the band the caption
// needs, and a phone screen the model drew. What it finds is a warning on the picture, in plain words; it
// never blocks.
//
// The model is Gemini 3.1 Flash Lite, over Atlas Cloud's Gemini protocol: an image and a question in,
// JSON out. Its rates are from https://www.atlascloud.ai/models/google/gemini-3.1-flash-lite/llms.txt,
// read 2026-12-07: $0.25 a million tokens in, $1.50 a million out. A check sends one image, about 1,120
// tokens, and a 300-token question, and gets back about 100 tokens, with any thinking: about $0.0008, so
// the studio prices it at $0.001 a picture. The bill comes from the tokens the answer reports.

export const CHECK_MODEL = {
  id: 'google/gemini-3.1-flash-lite',
  name: 'Gemini 3.1 Flash Lite',
  perMillion: { in: 0.25, out: 1.5 },
  price: 0.001,
}

// Each thing the check looks for, the key the model answers with, and what the studio says when it finds
// it. The band answers "empty", "text" or "busy".
export const CHECK_WORDS = {
  teeth: 'Teeth showing',
  text: 'Garbled or made-up text',
  hands: 'Extra or broken fingers',
  bandText: 'Text in the caption band',
  bandBusy: 'Something in the caption band',
  screen: 'A drawn phone screen',
}

// The question, with the caption band where the shot keeps it, { words, box } in percent of the frame,
// or null for a shot with no caption.
export function checkQuestion(band) {
  const keys = [
    '"teeth": true when any person shows teeth, in a smile or an open mouth',
    '"text": true when any letters, words, numbers or signs are garbled, misspelt or made up',
    '"hands": true when any hand has extra, missing, fused or wrongly bent fingers',
    ...(band ? [`"band": the caption band, ${band.words}: from ${band.box.x}% to ${Math.round((band.box.x + band.box.w) * 10) / 10}% of the width and ${band.box.y}% to ${Math.round((band.box.y + band.box.h) * 10) / 10}% of the height. "empty" when it is plain, "text" when it holds any letters, "busy" when a face, a hand or anything the eye goes to sits in it`] : []),
    '"screen": true when a phone, tablet or laptop screen shows an app, words or a picture; false when it is dark, blank or faces away',
  ]
  return `You check a still from a video ad before it is animated. Look closely, then answer with one JSON object and nothing else, with these keys:\n${keys.map(line => `- ${line}`).join('\n')}`
}

// The request body for Atlas Cloud's Gemini protocol: the picture inline, then the question.
export function checkRequest(png, band) {
  return {
    contents: [{ role: 'user', parts: [{ inline_data: { mime_type: 'image/png', data: png.toString('base64') } }, { text: checkQuestion(band) }] }],
    generationConfig: { temperature: 0, maxOutputTokens: 400, responseMimeType: 'application/json' },
  }
}

// What the answer found, as the studio says it: the warnings in CHECK_WORDS's order. An answer with no
// JSON in it throws.
export function checkWarnings(answer, band) {
  const text = (answer?.candidates?.[0]?.content?.parts ?? []).map(part => part.text ?? '').join('')
  const found = /\{[\s\S]*\}/.exec(text)
  if (!found) throw new Error(`${CHECK_MODEL.name} sent no answer to read.`)
  const json = JSON.parse(found[0])
  const yes = value => value === true || /^(true|yes)$/i.test(String(value))
  const bandSays = band ? String(json.band ?? '').toLowerCase() : ''
  return [
    yes(json.teeth) && CHECK_WORDS.teeth,
    yes(json.text) && CHECK_WORDS.text,
    yes(json.hands) && CHECK_WORDS.hands,
    bandSays === 'text' && CHECK_WORDS.bandText,
    bandSays === 'busy' && CHECK_WORDS.bandBusy,
    yes(json.screen) && CHECK_WORDS.screen,
  ].filter(Boolean)
}

// What the check cost, from the tokens the answer reports; the estimate when it reports none.
export function checkCost(answer) {
  const usage = answer?.usageMetadata
  if (!usage) return CHECK_MODEL.price
  const out = (Number(usage.candidatesTokenCount) || 0) + (Number(usage.thoughtsTokenCount) || 0)
  const dollars = ((Number(usage.promptTokenCount) || 0) * CHECK_MODEL.perMillion.in + out * CHECK_MODEL.perMillion.out) / 1e6
  return Math.round(dollars * 1e6) / 1e6
}

// Checks one picture with the atlas client: { model, warnings, cost }, or { model, error } when the check
// could not run, which the studio says without blocking anything.
export async function checkPicture(atlas, png, band) {
  try {
    const answer = await atlas.api(`/v1/models/${CHECK_MODEL.id}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(checkRequest(png, band)) })
    atlas.spent(CHECK_MODEL.id, checkCost(answer))
    return { model: CHECK_MODEL.id, warnings: checkWarnings(answer, band), cost: checkCost(answer) }
  }
  catch (error) {
    if (/Cancelled/.test(error?.message)) throw error
    return { model: CHECK_MODEL.id, error: String(error?.message || error).slice(0, 300) }
  }
}
