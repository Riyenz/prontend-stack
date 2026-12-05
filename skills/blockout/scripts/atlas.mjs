import { execFileSync } from 'node:child_process'

// Atlas Cloud (atlascloud.ai), as generate.mjs and the storyboard's clip.mjs and voice.mjs call it:
// upload a file, submit a job, poll it until it is done, download what it made.
//
// The API key comes from ATLASCLOUD_API_KEY, else the macOS Keychain item named atlascloud. It goes in
// the Authorization header to Atlas Cloud and nowhere else: not in a file, a log or an error.

export const ATLAS_API = (process.env.ATLASCLOUD_API_BASE || 'https://api.atlascloud.ai').replace(/\/+$/, '')
export const KEYCHAIN_ITEM = process.env.ATLASCLOUD_KEYCHAIN || 'atlascloud'
const POLL_MS = Number(process.env.ATLASCLOUD_POLL_MS) || 2000
// Atlas Cloud keeps the files it hosts for a day: callers download them at once.
const MEDIA_HOURS = '24'

// ATLASCLOUD_API_KEY, else the Keychain item, by service name or by label. Never printed.
export function readApiKey() {
  const fromEnv = process.env.ATLASCLOUD_API_KEY?.trim()
  if (fromEnv) return fromEnv
  if (process.platform !== 'darwin') return ''
  for (const flag of ['-s', '-l']) {
    try {
      const found = execFileSync('security', ['find-generic-password', flag, KEYCHAIN_ITEM, '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
      if (found) return found
    }
    catch {}
  }
  return ''
}

export const NO_KEY = `No Atlas Cloud API key. Put it in the ATLASCLOUD_API_KEY environment variable, or in the macOS Keychain as the item ${KEYCHAIN_ITEM}:
  security add-generic-password -s ${KEYCHAIN_ITEM} -a "$USER" -w
(-w with no value asks for the key, so it stays out of your shell history.) Create a key at https://www.atlascloud.ai/console/api-keys`

// key is the API key; signal stops every request and wait; onStatus(text) hears each new job status.
export function atlasClient({ key, signal, onStatus = () => {}, waitMinutes = 6 }) {
  async function api(path, init) {
    let response
    try {
      response = await fetch(`${ATLAS_API}${path}`, { ...init, headers: { Authorization: `Bearer ${key}`, ...init?.headers }, signal })
    }
    catch (error) {
      if (signal?.aborted) throw new Error('Cancelled.')
      throw new Error(`Could not reach Atlas Cloud at ${ATLAS_API}: ${error.cause?.message || error.message}`)
    }
    const text = await response.text()
    let json = null
    try { json = JSON.parse(text) }
    catch {}
    const code = Number(json?.code ?? response.status)
    if (!response.ok || (json?.code !== undefined && code !== 200)) {
      const reason = json?.msg || json?.message || json?.error?.message || text.slice(0, 200) || response.statusText
      const status = response.status === 200 ? code : response.status
      throw new Error(`Atlas Cloud refused ${path.split('/').pop()}: ${status} ${reason}${hint(status)}`)
    }
    if (!json) throw new Error(`Atlas Cloud sent no JSON for ${path}: ${text.slice(0, 200)}`)
    return json
  }

  // A file goes up once and every job that needs it uses its URL.
  async function upload(bytes, name, type) {
    const form = new FormData()
    form.append('file', new Blob([bytes], { type }), name)
    const json = await api('/api/v1/model/uploadMedia', { method: 'POST', body: form })
    const url = json.data?.download_url || json.data?.url || json.url
    if (typeof url !== 'string' || !url) throw new Error(`Atlas Cloud's upload sent no URL: ${JSON.stringify(json).slice(0, 200)}`)
    return url
  }

  // endpoint is generateImage, generateVideo or generateAudio. Returns the finished prediction.
  async function run(endpoint, body, name) {
    const submitted = await api(`/api/v1/model/${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-AtlasCloud-Object-Expiration-Hours': MEDIA_HOURS }, body: JSON.stringify(body) })
    const id = submitted.data?.id
    if (!id) throw new Error(`Atlas Cloud sent no prediction id: ${JSON.stringify(submitted).slice(0, 200)}`)
    return { id, ...(await waitFor(id, name)) }
  }

  async function waitFor(id, name) {
    const deadline = Date.now() + waitMinutes * 60 * 1000
    let last = ''
    while (Date.now() < deadline) {
      const { data } = await api(`/api/v1/model/prediction/${encodeURIComponent(id)}`)
      const status = String(data?.status ?? 'unknown')
      if (status === 'completed' || status === 'succeeded') return data
      if (status === 'failed' || status === 'timeout') {
        const error = typeof data.error === 'string' ? data.error : data.error?.message
        throw new Error(`${name} failed: ${error || status}${data.error_code ? ` (code ${data.error_code})` : ''}`)
      }
      if (status !== last) onStatus(`${name}: ${status}`)
      last = status
      await new Promise((done) => {
        const timer = setTimeout(done, POLL_MS)
        signal?.addEventListener('abort', () => {
          clearTimeout(timer)
          done()
        }, { once: true })
      })
      if (signal?.aborted) throw new Error('Cancelled.')
    }
    throw new Error(`${name} did not finish in ${waitMinutes} minutes.`)
  }

  // What a job made, as it came back. Its URL is Atlas Cloud's storage, not the API: no key goes with it.
  async function download(output, what = 'the file') {
    if (output.startsWith('data:')) return Buffer.from(output.slice(output.indexOf(',') + 1), 'base64')
    const response = await fetch(output, { signal })
    if (!response.ok) throw new Error(`Could not download ${what} from Atlas Cloud: ${response.status}`)
    return Buffer.from(await response.arrayBuffer())
  }

  return { api, upload, run, waitFor, download }
}

// The URLs a finished prediction lists, in order.
export function outputsOf(prediction) {
  return (Array.isArray(prediction.outputs) ? prediction.outputs : [prediction.outputs ?? prediction.output]).filter(item => typeof item === 'string' && item)
}

// The cost a prediction reports, when it reports one.
export function reportedCost(prediction) {
  return ['cost', 'price', 'amount'].map(key => prediction[key]).filter(value => value !== null && value !== '').map(Number).find(Number.isFinite)
}

function hint(status) {
  return {
    401: '. Check the API key.',
    402: '. Top up at https://www.atlascloud.ai/console/billing',
    404: '. The model may not be open to this account.',
    429: '. Too many requests; try again in a minute.',
  }[status] ?? ''
}
