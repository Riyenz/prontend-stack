// A stand-in for Atlas Cloud's image API, for the Generate tests: upload, submit, poll and the image
// URL, and the account balance that checks a key, as the docs at atlascloud.ai describe them. It
// records every request, so a test can check what went out, and mode makes it answer as Atlas Cloud
// does when something goes wrong.
import { createServer } from 'node:http'

export const MOCK_KEY = 'mock-key-7d1f0c'

// output is the image a finished prediction gives. mode: 'ok'; 'balance', a 402 on submit; 'failed', a
// prediction that fails; 'slow', one that never finishes; 'down', a 500 on the balance that echoes the
// key it was sent. costs is, by model id, the cost a finished prediction reports; a model not in it
// reports none, as Seedream 5.5 does. balance is the account's in US dollars, as Atlas Cloud writes it;
// balanceMs holds the balance's answer back, as a slow network does.
export async function startAtlasMock({ output }) {
  const requests = []
  const uploads = []
  const state = { mode: 'ok', output, costs: {}, balance: '22.830000', balanceMs: 0 }
  const predictions = new Map()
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
    if (url.pathname.startsWith('/outputs/')) {
      response.writeHead(200, { 'Content-Type': 'image/png' })
      return response.end(state.output)
    }
    // The Public API's balance: amounts as six-decimal strings, errors as { error, request_id }. A key
    // it refuses comes back in the message, so a test can see that nothing passes it on.
    if (request.method === 'GET' && url.pathname === '/public/v1/balance') {
      await new Promise(done => setTimeout(done, state.balanceMs))
      const sent = String(request.headers.authorization ?? '').replace(/^Bearer /, '')
      if (state.mode === 'down') return send(500, { error: { type: 'api_error', code: 'internal', message: `Balance lookup failed for ${sent}`, param: null }, request_id: 'req_mock' })
      if (sent !== MOCK_KEY) return send(401, { error: { type: 'authentication_error', code: 'invalid_api_key', message: `Invalid API key: ${sent}`, param: null }, request_id: 'req_mock' })
      const money = value => ({ value, currency: 'usd' })
      return send(200, { object: 'balance', scope: 'account', account: { id: 'acc_mock', name: 'Studio', type: 'personal' }, available: money(state.balance), cash: money(state.balance), bonus: money('0.000000'), subscription_bonus: money('0.000000'), frozen: money('0.000000'), credit_grant: { status: 'active', granted: money('0.000000'), used: money('0.000000'), remaining_overdraft: money('0.000000'), overdrawn: money('0.000000') }, request_id: 'req_mock' })
    }
    if (request.headers.authorization !== `Bearer ${MOCK_KEY}`) return send(401, { code: 401, msg: 'invalid token', data: null })
    if (request.method === 'POST' && url.pathname === '/api/v1/model/uploadMedia') {
      const boundary = /boundary=(.+)$/.exec(request.headers['content-type'] ?? '')?.[1]
      const start = body.indexOf('\r\n\r\n') + 4
      const end = body.indexOf(Buffer.from(`\r\n--${boundary}`), start)
      uploads.push(body.subarray(start, end))
      return send(200, { code: 200, data: { download_url: `${base}/media/${uploads.length}.png`, filename: 'upload.png', size: end - start } })
    }
    if (request.method === 'POST' && url.pathname === '/api/v1/model/generateImage') {
      if (state.mode === 'balance') return send(402, { code: 402, msg: 'insufficient balance', data: null })
      const id = `prediction-${predictions.size + 1}`
      predictions.set(id, { polls: 0, cost: state.costs[JSON.parse(body.toString('utf8')).model] })
      return send(200, { code: 200, data: { id, status: 'created', urls: { get: `${base}/api/v1/model/prediction/${id}` } } })
    }
    const polled = /^\/api\/v1\/model\/prediction\/(.+)$/.exec(url.pathname)?.[1]
    if (request.method === 'GET' && predictions.has(polled)) {
      const prediction = predictions.get(polled)
      prediction.polls++
      if (state.mode === 'failed') return send(200, { code: 200, data: { id: polled, status: 'failed', error: 'Prompt contains disallowed content', error_code: 1039, outputs: [] } })
      if (state.mode === 'slow' || prediction.polls < 2) return send(200, { code: 200, data: { id: polled, status: 'processing', outputs: [] } })
      return send(200, { code: 200, data: { id: polled, status: 'completed', outputs: [`${base}/outputs/${polled}.png`], error: null, ...(prediction.cost === undefined ? {} : { cost: prediction.cost }) } })
    }
    send(404, { code: 404, msg: 'not found', data: null })
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  const base = `http://127.0.0.1:${server.address().port}`
  return { base, requests, uploads, state, close: () => new Promise(done => server.close(done)) }
}
