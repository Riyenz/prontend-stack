import { createWriteStream, existsSync, rmSync } from 'node:fs'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

// « Find a free clip »: free stock video from Pexels, for a filmed shot of a storyboard. Pexels' licence
// lets a video be used and changed for free, in ads too, with no credit; it does not let one suggest that
// the people or brands in it back a product. It needs a free key, which the owner pastes into the studio
// on this Mac: it goes into the Keychain item named pexels, as atlas.mjs saves the Atlas Cloud key, and
// PEXELS_API_KEY comes before it. Without one nothing is asked of Pexels.
//
//   stockStatus()                        → { key: 'none' }, or { key: 'saved' or 'env', ending }
//   saveStockKey(key)                    → { key: 'saved', ending } or { refused: true }
//   searchStock({ query, size, key })    → [{ id, seconds, width, height, picture, preview, file, stock }]
//   fetchStock(video, to, { onShare })   saves the video's file
//
// The words searched for go to Pexels, and nothing else: no name, folder or picture of the lab. Every
// address used comes from Pexels' own answer, and only on its own hosts. With the fake Atlas on, as in
// every test, only a stand-in on this Mac is asked, PRONTEND_STOCK_BASE, with the key PRONTEND_STOCK_FAKE_KEY.
const ATLAS = fileURLToPath(new URL('../../blockout/scripts/atlas.mjs', import.meta.url))
const PEXELS = 'https://api.pexels.com'
const ITEM = 'pexels'
const SOURCE = { source: 'Pexels', licence: 'Pexels License', licencePage: 'https://www.pexels.com/license/' }
const FEW = 12
// The longest worth offering for a shot of seconds, and the biggest file fetched.
const LONGEST = 60
const MAX_BYTES = 600 * 1024 * 1024
const LOCAL = new Set(['127.0.0.1', 'localhost'])

// A failure in plain words for the page.
export class StockProblem extends Error {}

async function gate() {
  if (!existsSync(ATLAS)) throw new StockProblem('The blockout skill is not here, so the studio cannot keep a key.')
  return import(ATLAS)
}

const base = fake => (fake && process.env.PRONTEND_STOCK_BASE) || PEXELS

// url when it is one the studio may fetch from, else null.
function allowed(url, fake) {
  let at
  try { at = new URL(url) }
  catch { return null }
  if (fake) return LOCAL.has(at.hostname) ? at.href : null
  return at.protocol === 'https:' && (at.hostname === 'pexels.com' || at.hostname.endsWith('.pexels.com')) ? at.href : null
}

export async function findStockKey() {
  const atlas = await gate()
  const env = (atlas.fakeAtlas() ? process.env.PRONTEND_STOCK_FAKE_KEY : process.env.PEXELS_API_KEY)?.trim()
  if (env) return { key: env, from: 'env' }
  const saved = atlas.readKeychain(ITEM)
  return { key: saved, from: saved ? 'saved' : '' }
}

export async function stockStatus() {
  const { key, from } = await findStockKey()
  return key ? { key: from, ending: (await gate()).keyEnding(key) } : { key: 'none' }
}

// Checks a pasted key with one search, then saves it.
export async function saveStockKey(pasted) {
  const atlas = await gate()
  const key = String(pasted ?? '').trim()
  if (!atlas.isKeyShaped(key)) return { refused: true }
  const answer = await ask({ query: 'sky', per_page: 1 }, key)
  if (answer.refused) return { refused: true }
  await atlas.saveApiKey(key, ITEM)
  return { key: 'saved', ending: atlas.keyEnding(key) }
}

export const removeStockKey = async () => (await gate()).removeApiKey(ITEM)

async function ask(params, key) {
  const atlas = await gate()
  const url = allowed(`${base(atlas.fakeAtlas())}/v1/videos/search?${new URLSearchParams(params)}`, atlas.fakeAtlas())
  if (!url) throw new StockProblem('The fake Atlas is on, so nothing goes to Pexels.')
  let response
  try { response = await fetch(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(20000) }) }
  catch { throw new StockProblem('Couldn\'t reach Pexels. Check the Mac\'s internet, then try again.') }
  if (response.status === 401 || response.status === 403) return { refused: true }
  if (response.status === 429) throw new StockProblem('Pexels takes 200 searches an hour, and this hour\'s are used. Try again later.')
  const json = await response.json().catch(() => null)
  if (!response.ok || !Array.isArray(json?.videos)) throw new StockProblem('Pexels did not answer that search. Try again in a moment.')
  return json
}

// size is the video's frame, [width, height]: the videos come in its shape, each with the smallest file
// that fills it, else its largest. Throws a StockProblem, or answers { refused: true } for a key Pexels no
// longer takes.
export async function searchStock({ query, size: [width, height], key }) {
  const { fakeAtlas } = await gate()
  const json = await ask({ query, per_page: FEW * 2, orientation: width > height ? 'landscape' : width < height ? 'portrait' : 'square' }, key)
  if (json.refused) return json
  const videos = []
  for (const video of json.videos) {
    const files = (Array.isArray(video.video_files) ? video.video_files : []).filter(file => file.file_type === 'video/mp4' && file.width > 0 && file.height > 0 && allowed(file.link, fakeAtlas())).sort((a, b) => a.width * a.height - b.width * b.height)
    if (!files.length || !(video.duration > 0) || video.duration > LONGEST) continue
    const file = files.find(each => each.width >= width && each.height >= height) ?? files.at(-1)
    videos.push({
      id: String(video.id), seconds: video.duration, width: file.width, height: file.height,
      picture: allowed(video.image, fakeAtlas()), preview: files[0].link, file: file.link,
      stock: { ...SOURCE, id: String(video.id), author: String(video.user?.name ?? 'Unknown').slice(0, 80), authorPage: allowed(video.user?.url, fakeAtlas()), page: allowed(video.url, fakeAtlas()) },
    })
    if (videos.length === FEW) break
  }
  return videos
}

export async function fetchStock(video, to, { signal, onShare = () => {} } = {}) {
  const { fakeAtlas } = await gate()
  const lost = 'The clip did not come from Pexels. Try again, or choose another.'
  try {
    const response = await fetch(video.file, { signal })
    // Followed elsewhere, it is not Pexels' file.
    if (!response.ok || !response.body || !allowed(response.url, fakeAtlas())) throw new StockProblem(lost)
    const size = Number(response.headers.get('content-length')) || 0
    let have = 0
    const counted = new Transform({
      transform(chunk, _encoding, next) {
        have += chunk.length
        if (size) onShare(have / size)
        next(have > MAX_BYTES ? new StockProblem('That clip is too large. Choose another.') : null, chunk)
      },
    })
    await pipeline(Readable.fromWeb(response.body), counted, createWriteStream(to), { signal })
  }
  catch (error) {
    rmSync(to, { force: true })
    throw error instanceof StockProblem || signal?.aborted ? error : new StockProblem(lost)
  }
}
