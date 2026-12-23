import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'

// A piece's captions and the places it posts to, for the studio's Ready to post step, the last of a
// blockout Design and of a storyboard. The agent writes captions.json in the piece's folder, beside
// brief.md:
//
//   { "account": "fernhillbakery", "avatar": "brand/logo.svg", "posts": "Thu, Jan 21",
//     "places": { "facebook-instagram": { "English": "Fresh loaves at 7.\nSourdough, every morning." },
//                 "tiktok": { "English": "Fresh loaves at 7.\n#Bakery #Sourdough" } } }
//
// account is the name the post shows, avatar a picture in the piece's folder or the repo for its round
// face, posts when it goes out; each is optional. places holds one caption per place and language, the
// language as the user reads it. A place is a folder name under final/; the ones below the studio knows
// by look and by the sizes they take, and any other shows as a feed post and takes every size.
//
// The agent writes them, and the user only edits: round.mjs stops an agent's build of a round that can go
// to Ready to post while one is missing (captionsGap), and the studio asks the agent for them if a page
// still opens without.
//
// Approve and send writes each caption to final/<place>/caption.md, or caption-<language>.md when the
// place has more than one, beside that place's files. A caption is approved while its file says the
// same words. Nothing else in final/<place>/ is a caption, and an export never removes one.
export const CAPTIONS_FILE = 'captions.json'
export const PLACES = {
  'facebook-instagram': { title: 'Facebook · Instagram', look: 'feed', ratios: [[4, 5], [1, 1], [191, 100]] },
  'tiktok': { title: 'TikTok', look: 'tiktok', ratios: [[9, 16]] },
}
const PLACE = /^[a-z0-9][a-z0-9-]*$/
const AVATAR_TYPES = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }
const AVATAR_BYTES = 256 * 1024
const CAPTION_FILE = /^caption(?:-[a-z0-9-]+)?\.md$/

export function placeInfo(key) {
  return PLACES[key] ?? { title: key.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' '), look: 'feed', ratios: null }
}

// Whether a size [width, height] is one of a place's ratios, to within 1%.
function fits(place, size) {
  if (!place.ratios) return true
  return place.ratios.some(([across, down]) => Math.abs(size[0] / size[1] - across / down) <= 0.01 * (across / down))
}

// The labels of the screens that go to a place, from { label: [width, height] }, in their order.
export function screensFor(key, sizes) {
  const place = placeInfo(key)
  return Object.entries(sizes ?? {}).filter(([, size]) => Array.isArray(size) && fits(place, size)).map(([label]) => label)
}

// The places a piece with no captions.json posts to, by the sizes it has: the feed for a 4:5, 1:1 or
// wide screen, TikTok for a tall one, and the feed when it has none of these.
export function placesForSizes(sizes) {
  const keys = Object.keys(PLACES).filter(key => screensFor(key, sizes).length)
  return keys.length ? keys : ['facebook-instagram']
}

const slug = language => String(language).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-')

// Where a place's caption is saved: caption.md, or caption-<language>.md when the place has several.
export function captionFile(place, language, languages) {
  return join('final', place, languages > 1 ? `caption-${slug(language)}.md` : 'caption.md')
}

// captions.json as written, checked: { account, avatar, posts, places: { place: { language: text } } },
// the places and languages it names, with words or not, and the problems that kept a part out. null when
// there is no file.
export function readCaptions(folder) {
  const file = join(folder, CAPTIONS_FILE)
  if (!existsSync(file)) return null
  let data
  try { data = JSON.parse(readFileSync(file, 'utf8')) }
  catch (error) { return { account: null, avatar: null, posts: null, places: {}, named: { places: [], languages: [] }, problems: [`${CAPTIONS_FILE} is not JSON: ${error.message}`] } }
  return checkCaptions(data)
}

export function checkCaptions(data) {
  const problems = []
  const text = (value, name) => {
    if (value == null) return null
    if (typeof value === 'string' && value.trim()) return value.trim()
    problems.push(`${name} is not words`)
    return null
  }
  const places = {}
  const named = { places: [], languages: [] }
  const given = data && typeof data === 'object' ? data : {}
  if (!data || typeof data !== 'object' || Array.isArray(data)) problems.push(`${CAPTIONS_FILE} is not an object`)
  for (const [place, captions] of Object.entries(given.places ?? {})) {
    if (!PLACE.test(place)) {
      problems.push(`place "${place}" is not a folder name such as facebook-instagram`)
      continue
    }
    named.places.push(place)
    if (!captions || typeof captions !== 'object' || Array.isArray(captions)) {
      problems.push(`${place} is not { "<language>": "<caption>" }`)
      continue
    }
    const kept = {}
    for (const [language, caption] of Object.entries(captions)) {
      if (language.trim() && !named.languages.includes(language.trim())) named.languages.push(language.trim())
      const words = text(caption, `${place}'s ${language} caption`)
      if (words && language.trim()) kept[language.trim()] = words.replace(/\r\n?/g, '\n')
    }
    if (Object.keys(kept).length) places[place] = kept
    else problems.push(`${place} has no caption`)
  }
  return { account: text(given.account, 'account'), avatar: text(given.avatar, 'avatar'), posts: text(given.posts, 'posts'), places, named, problems }
}

// What the studio page needs: the account, its face as a data: URL, when it posts, each place with
// its title, look and ratios, its captions, each with whether it is approved and since when, and the
// files in final/<place>/, the languages, and the captions still missing. sizes are the screens' sizes,
// for the places of a piece with no captions.json; a video, a storyboard's film, goes to every place.
// repo is the folder an avatar path may also start from.
export function captionsForPage(folder, { sizes = {}, repo = null, video = false } = {}) {
  const read = readCaptions(folder)
  const problems = [...(read?.problems ?? [])]
  const keys = read?.named.places.length ? read.named.places : video ? Object.keys(PLACES) : placesForSizes(sizes)
  const places = keys.map((key) => {
    const languages = Object.entries(read?.places[key] ?? {})
    const captions = languages.map(([language, text]) => {
      const file = join(folder, captionFile(key, language, languages.length))
      const saved = existsSync(file) ? readFileSync(file, 'utf8').trim() : null
      return { language, text, approved: saved === text, at: saved === text ? statSync(file).mtimeMs : null }
    })
    const dir = join(folder, 'final', key)
    const files = existsSync(dir) ? readdirSync(dir).filter(name => !name.startsWith('.') && !CAPTION_FILE.test(name)).sort() : []
    return { key, ...placeInfo(key), captions, files }
  })
  const languages = read?.named.languages ?? []
  return { account: read?.account ?? null, avatar: avatarUrl(folder, repo, read?.avatar, problems), posts: read?.posts ?? null, places, languages, missing: missingCaptions(places, languages), problems }
}

// The captions no one has written, as [{ place, language }]: every place needs one in every language the
// piece's captions use; language is null for a piece with none yet.
function missingCaptions(places, languages) {
  return places.flatMap(place => (languages.length ? languages : [null])
    .filter(language => !place.captions.some(caption => caption.language === language))
    .map(language => ({ place: place.key, language })))
}

// What stops an agent's build of a round that can go to Ready to post next, a storyboard once its frames
// are approved and a Design from its first round of variants, while a caption is missing: the lines to
// print, which captions, where to write them and how; none when nothing is missing or the round is not
// there yet. step is the round's, a key of the studio's LOOPS, name the folder as the agent names it.
export function captionsGap(folder, { step, board = false, design = false, sizes = {}, name }) {
  if (board ? step !== 'make' : !design || step === 'concepts') return []
  const { places, languages, missing, problems } = captionsForPage(folder, { sizes, video: board })
  if (!missing.length) return []
  const which = missing.map(({ place, language }) => `${placeInfo(place).title}${language ? ` in ${language}` : ''}`)
  const texts = Object.fromEntries((languages.length ? languages : ['English']).map(language => [language, '…']))
  const shape = { places: Object.fromEntries(places.map(place => [place.key, texts])) }
  return [
    `captions: none yet for ${which.join(', ')}. Write them yourself; the user only edits them, in Ready to post.`,
    `captions: in ${name}/${CAPTIONS_FILE}, one for each place and language, 10 to 25 words with a first line of 10 or fewer: ${JSON.stringify(shape)}`,
    'captions: then build the round again. The format is in the design-loop skill\'s references/ready-to-post.md.',
    ...problems.filter(line => !line.startsWith('avatar')).map(line => `captions.json: ${line}`),
  ]
}

// The avatar as a data: URL, so the page shows it from a file or the studio server alike; null for none.
function avatarUrl(folder, repo, path, problems) {
  if (!path) return null
  const type = AVATAR_TYPES[extname(path).toLowerCase()]
  const found = [folder, repo].filter(Boolean).map(base => resolve(base, path)).find(file => existsSync(file))
  if (!type || !found) {
    problems.push(`avatar ${path} is not ${type ? 'in the piece\'s folder or the repo' : 'an .svg, .png, .jpg or .webp'}`)
    return null
  }
  const bytes = readFileSync(found)
  if (bytes.length > AVATAR_BYTES) {
    problems.push(`avatar ${path} is over 256 KB: use a small square picture`)
    return null
  }
  return `data:${type};base64,${bytes.toString('base64')}`
}

// Approve: the captions as sent, { place: { language: text } }, into captions.json, so the next build
// shows them, and each into its final/<place>/ file. Returns the files written, relative to the folder.
export function approveCaptions(folder, places) {
  const before = readCaptions(folder)
  const checked = checkCaptions({ places })
  if (checked.problems.length) throw new Error(checked.problems.join('; '))
  const data = { ...(before?.account ? { account: before.account } : {}), ...(before?.avatar ? { avatar: before.avatar } : {}), ...(before?.posts ? { posts: before.posts } : {}), places: checked.places }
  writeAtomic(join(folder, CAPTIONS_FILE), `${JSON.stringify(data, null, 2)}\n`)
  const written = []
  for (const [place, captions] of Object.entries(checked.places)) {
    const languages = Object.entries(captions)
    mkdirSync(join(folder, 'final', place), { recursive: true })
    for (const [language, text] of languages) {
      const file = captionFile(place, language, languages.length)
      writeAtomic(join(folder, file), `${text}\n`)
      written.push(file.split(sep).join('/'))
    }
  }
  return written
}

function writeAtomic(file, text) {
  const temp = `${file}.tmp`
  writeFileSync(temp, text)
  renameSync(temp, file)
}

// The files a place keeps when its new files come: its captions. Everything else of an earlier export
// goes, so the folder holds one round's files.
export function isCaptionFile(name) {
  return CAPTION_FILE.test(name)
}
