// The fake Atlas: a stand-in for Atlas Cloud on this Mac that costs nothing. It serves the endpoints the
// gate (skills/blockout/scripts/atlas.mjs) calls, as the docs at atlascloud.ai describe them: upload,
// generateImage, generateVideo and generateAudio, each submitted and then polled, speech-to-text, the
// picture check's generateContent, the account balance, and the files a finished job lists, small
// generic ones in test/atlas-fake/ unless a test gives its own. It records every request, so a test
// can check what went out. Every test runs against it with PRONTEND_ATLAS=fake (fake-env.mjs).
//
// Run on its own, for screenshots or a manual check, it says how to point the studio at it:
//   node test/atlas-fake.mjs [port]
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'

export const FAKE_KEY = 'fake-atlas-key-0000'
const canned = name => readFileSync(fileURLToPath(new URL(`./atlas-fake/${name}`, import.meta.url)))

// port is where it listens, any free one by default; key is the one key it takes. image, video and audio are what finished jobs give; lastFrame, when set,
// comes back as a second output of a video whose request asked for return_last_frame. words are what
// speech-to-text hears, each { text, start, end, type } in seconds. costs is, by model id, what a
// finished job reports it cost; a model not in it reports none. balance is the account's in US
// dollars, as Atlas Cloud writes it, or null for no balance endpoint; balanceMs holds its answer back.
// check: false answers no picture check. failure is what a failed job says.
//
// state.mode: 'ok'; 'failed', jobs that fail; 'hold' (or 'slow'), jobs that stay processing until the
// mode changes back; 'broke' (or 'balance'), a 402 on submit, as an account with no credit left;
// 'quota', a 429 on submit, as a key whose weekly limit is used up; 'down', a 500 on the balance that
// echoes the key it was sent. state.image, state.video, state.audio, state.words and state.check (what the check
// finds, such as { teeth: true }) change what comes back from then on. state.voices has the sound of each
// voice by name, { audio, seconds, words }, for a scene read by more than one; one with fails is a job that
// fails, and speech-to-text hears the voice whose take is as long as the file sent.
export async function startAtlasFake({ port = 0, key = FAKE_KEY, image = canned('picture.png'), video = canned('clip.mp4'), audio = canned('voice.mp3'), lastFrame = null, words = [], costs = {}, balance = '22.830000', balanceMs = 0, check = true, failure = { error: 'The fake job failed.' } } = {}) {
  const requests = []
  const uploads = []
  const predictions = new Map()
  // Each fake's job ids are its own, as Atlas Cloud's are, so two tests never share one in a ledger.
  const run = randomBytes(3).toString('hex')
  const state = { mode: 'ok', image, video, audio, words, costs, balance, balanceMs, check: {}, voices: {} }
  const server = createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    const url = new URL(request.url, 'http://127.0.0.1')
    requests.push({ method: request.method, path: url.pathname, url: request.url, headers: request.headers, body })
    const send = (status, json) => {
      response.writeHead(status, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(json))
    }
    const file = (type, bytes) => {
      response.writeHead(200, { 'Content-Type': type })
      response.end(bytes)
    }
    if (url.pathname === '/outputs/clip.mp4') return file('video/mp4', state.video)
    if (url.pathname === '/outputs/last.png') return file('image/png', lastFrame)
    if (url.pathname === '/outputs/line.wav') return file(state.audio.subarray(0, 4).toString('latin1') === 'RIFF' ? 'audio/wav' : 'audio/mpeg', state.audio)
    const spoken = state.voices[/^\/outputs\/voice-(\w+)\.wav$/.exec(url.pathname)?.[1]]
    if (spoken) return file('audio/wav', spoken.audio)
    if (/^\/outputs\/[\w-]+\.png$/.test(url.pathname)) return file('image/png', state.image)
    // The Public API's balance: amounts as six-decimal strings, errors as { error, request_id }. A key
    // it refuses comes back in the message, so a test can see that nothing passes it on.
    if (request.method === 'GET' && url.pathname === '/public/v1/balance' && state.balance !== null) {
      await new Promise(done => setTimeout(done, state.balanceMs))
      const sent = String(request.headers.authorization ?? '').replace(/^Bearer /, '')
      if (state.mode === 'down') return send(500, { error: { type: 'api_error', code: 'internal', message: `Balance lookup failed for ${sent}`, param: null }, request_id: 'req_fake' })
      if (sent !== key) return send(401, { error: { type: 'authentication_error', code: 'invalid_api_key', message: `Invalid API key: ${sent}`, param: null }, request_id: 'req_fake' })
      const money = value => ({ value, currency: 'usd' })
      return send(200, { object: 'balance', scope: 'account', account: { id: 'acc_fake', name: 'Studio', type: 'personal' }, available: money(state.balance), cash: money(state.balance), bonus: money('0.000000'), subscription_bonus: money('0.000000'), frozen: money('0.000000'), credit_grant: { status: 'active', granted: money('0.000000'), used: money('0.000000'), remaining_overdraft: money('0.000000'), overdrawn: money('0.000000') }, request_id: 'req_fake' })
    }
    if (request.headers.authorization !== `Bearer ${key}`) return send(401, { code: 401, msg: 'invalid token', data: null })
    if (request.method === 'POST' && url.pathname === '/api/v1/model/uploadMedia') {
      const boundary = /boundary=(.+)$/.exec(request.headers['content-type'] ?? '')?.[1]
      const start = body.indexOf('\r\n\r\n') + 4
      const end = body.indexOf(Buffer.from(`\r\n--${boundary}`), start)
      uploads.push(body.subarray(start, end))
      return send(200, { code: 200, data: { download_url: `${base}/media/${uploads.length}.png`, filename: 'upload.png', size: end - start } })
    }
    const kind = { '/api/v1/model/generateVideo': 'video', '/api/v1/model/generateAudio': 'audio', '/api/v1/model/generateImage': 'image' }[url.pathname]
    if (request.method === 'POST' && kind) {
      if (['broke', 'balance'].includes(state.mode)) return send(402, { code: 402, msg: 'insufficient balance', data: null })
      if (state.mode === 'quota') return send(429, { code: 429, msg: 'key weekly quota reached', data: null })
      const id = `prediction-${run}-${predictions.size + 1}`
      const json = JSON.parse(body.toString('utf8'))
      predictions.set(id, { kind, json, polls: 0, cost: state.costs[json.model] })
      return send(200, { code: 200, data: { id, status: 'created', urls: { get: `${base}/api/v1/model/prediction/${id}` } } })
    }
    // The picture check: Gemini over Atlas Cloud's Gemini protocol, answering state.check, a clean
    // picture unless a test says otherwise.
    if (check && request.method === 'POST' && /^\/v1\/models\/[\w./-]+:generateContent$/.test(url.pathname)) {
      const answer = { teeth: false, text: false, hands: false, band: 'empty', screen: false, ...state.check }
      return send(200, { candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(answer) }] } }], usageMetadata: { promptTokenCount: 1420, candidatesTokenCount: 48, totalTokenCount: 1468 } })
    }
    const polled = /^\/api\/v1\/model\/prediction\/(.+)$/.exec(url.pathname)?.[1]
    if (request.method === 'GET' && predictions.has(polled)) {
      const prediction = predictions.get(polled)
      prediction.polls++
      if (state.mode === 'failed' || state.voices[prediction.json.voice]?.fails) return send(200, { code: 200, data: { id: polled, status: 'failed', outputs: [], ...failure } })
      if (prediction.polls < 2 || ['hold', 'slow'].includes(state.mode)) return send(200, { code: 200, data: { id: polled, status: 'processing', outputs: [] } })
      const cost = prediction.cost === undefined ? {} : { cost: prediction.cost }
      if (prediction.kind === 'audio' && prediction.json.audio_url) return send(200, { code: 200, data: { id: polled, status: 'completed', outputs: [], stt_result: { text: heardIn(prediction.json.audio_url).map(item => item.text).join(' '), words: heardIn(prediction.json.audio_url) }, ...cost } })
      const outputs = prediction.kind === 'audio' ? [state.voices[prediction.json.voice] ? `${base}/outputs/voice-${prediction.json.voice}.wav` : `${base}/outputs/line.wav`] : prediction.kind === 'image' ? [`${base}/outputs/${polled}.png`] : [`${base}/outputs/clip.mp4`, ...(prediction.json.return_last_frame && lastFrame ? [`${base}/outputs/last.png`] : [])]
      return send(200, { code: 200, data: { id: polled, status: 'completed', outputs, error: null, ...cost } })
    }
    send(404, { code: 404, msg: 'not found', data: null })
  })
  // A take goes up as an MP3 at 160 kbit/s, so its size says how long it is.
  const heardIn = (url) => {
    const long = (uploads[Number(/(\d+)\.png$/.exec(url)?.[1]) - 1]?.length ?? 0) / 20000
    return Object.values(state.voices).filter(voice => voice.words).sort((a, b) => Math.abs(a.seconds - long) - Math.abs(b.seconds - long))[0]?.words ?? state.words
  }
  await new Promise(done => server.listen(port, '127.0.0.1', done))
  const base = `http://127.0.0.1:${server.address().port}`
  return { base, key, requests, uploads, predictions, state, close: () => new Promise(done => server.close(done)) }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fake = await startAtlasFake({ port: Number(process.argv[2]) || 0 })
  console.log(`The fake Atlas is on ${fake.base}. Start the studio, or a script, with:\n  PRONTEND_ATLAS=fake ATLASCLOUD_API_BASE=${fake.base} PRONTEND_ATLAS_FAKE_KEY=${FAKE_KEY}\nCtrl+C stops it.`)
}
