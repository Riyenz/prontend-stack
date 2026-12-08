// A stand-in for Atlas Cloud's video, audio and image APIs, for the storyboard tests: upload,
// generateVideo, generateAudio, generateImage, poll and the output URLs, as the docs at atlascloud.ai
// describe them, and the picture check's generateContent. It records every request so a test can check
// what went out. mode 'failed' makes predictions fail, 'hold' keeps them processing until the mode
// changes back, and 'broke' refuses new ones with 402, as an account with no credit left. state.audio, when set, is the audio from then on; state.check is what the picture check
// finds, such as { teeth: true }. A generateAudio request with an audio_url is speech-to-text: it comes
// back with stt_result, its words state.words, each { text, start, end, type } in seconds.
import { createServer } from 'node:http'

export const MOCK_KEY = 'mock-key-5b2e91'

// video is an MP4, audio a WAV and image a PNG the finished predictions give; lastFrame, when set, comes
// back as a second output of a video whose request asked for return_last_frame. key is the one key it
// accepts.
export async function startMediaMock({ video, audio, image, lastFrame, words = [], key = MOCK_KEY }) {
  const requests = []
  const state = { mode: 'ok', words, check: {} }
  const predictions = new Map()
  const server = createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    const url = new URL(request.url, 'http://127.0.0.1')
    requests.push({ method: request.method, path: url.pathname, headers: request.headers, body })
    const send = (status, json) => {
      response.writeHead(status, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(json))
    }
    const output = { '/outputs/clip.mp4': ['video/mp4', video], '/outputs/line.wav': ['audio/wav', state.audio ?? audio], '/outputs/last.png': ['image/png', lastFrame], '/outputs/picture.png': ['image/png', image] }[url.pathname]
    if (output) {
      response.writeHead(200, { 'Content-Type': output[0] })
      return response.end(output[1])
    }
    if (request.headers.authorization !== `Bearer ${key}`) return send(401, { code: 401, msg: 'invalid token', data: null })
    if (request.method === 'POST' && url.pathname === '/api/v1/model/uploadMedia') return send(200, { code: 200, data: { download_url: `${base}/media/${requests.length}.png` } })
    const kind = { '/api/v1/model/generateVideo': 'video', '/api/v1/model/generateAudio': 'audio', '/api/v1/model/generateImage': 'image' }[url.pathname]
    if (request.method === 'POST' && kind && state.mode === 'broke') return send(402, { code: 402, msg: 'insufficient balance', data: null })
    if (request.method === 'POST' && kind) {
      const id = `prediction-${predictions.size + 1}`
      predictions.set(id, { kind, json: JSON.parse(body.toString('utf8')), polls: 0 })
      return send(200, { code: 200, data: { id, status: 'created' } })
    }
    // The picture check: Gemini over Atlas Cloud's Gemini protocol, answering state.check, a clean picture
    // unless a test says otherwise.
    if (request.method === 'POST' && /^\/v1\/models\/[\w./-]+:generateContent$/.test(url.pathname)) {
      const answer = { teeth: false, text: false, hands: false, band: 'empty', screen: false, ...state.check }
      return send(200, { candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(answer) }] } }], usageMetadata: { promptTokenCount: 1420, candidatesTokenCount: 48, totalTokenCount: 1468 } })
    }
    const polled = /^\/api\/v1\/model\/prediction\/(.+)$/.exec(url.pathname)?.[1]
    if (request.method === 'GET' && predictions.has(polled)) {
      const prediction = predictions.get(polled)
      prediction.polls++
      if (state.mode === 'failed') return send(200, { code: 200, data: { id: polled, status: 'failed', error: 'The image did not pass review', outputs: [] } })
      if (prediction.polls < 2 || state.mode === 'hold') return send(200, { code: 200, data: { id: polled, status: 'processing', outputs: [] } })
      if (prediction.kind === 'audio' && prediction.json.audio_url) return send(200, { code: 200, data: { id: polled, status: 'completed', outputs: [], stt_result: { text: state.words.map(item => item.text).join(' '), words: state.words } } })
      const outputs = prediction.kind === 'audio' ? [`${base}/outputs/line.wav`] : prediction.kind === 'image' ? [`${base}/outputs/picture.png`] : [`${base}/outputs/clip.mp4`, ...(prediction.json.return_last_frame && lastFrame ? [`${base}/outputs/last.png`] : [])]
      return send(200, { code: 200, data: { id: polled, status: 'completed', outputs } })
    }
    send(404, { code: 404, msg: 'not found', data: null })
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  const base = `http://127.0.0.1:${server.address().port}`
  return { base, requests, state, predictions, close: () => new Promise(done => server.close(done)) }
}
