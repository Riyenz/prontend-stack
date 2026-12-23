// captions.json, the captions Ready to post shows for a blockout Design or a storyboard: what a bad file
// says, which places a piece with no file posts to by its sizes, which screens a place takes, where a
// caption is saved for one language or several, and when a caption counts as approved: while its file
// in final/<place>/ says the same words. Approving keeps the account, its face and the post date, and
// writes each caption beside its place's files. The brand is made up. studio.test.mjs runs it.
// Run: node test/design-loop/captions.test.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { approveCaptions, captionFile, captionsForPage, captionsGap, checkCaptions, isCaptionFile, placesForSizes, readCaptions, screensFor } from '../../skills/design-loop/scripts/captions.mjs'

const ok = text => console.log(`ok  ${text}`)

// ---- A bad file says what is wrong, and keeps the rest.
{
  const read = checkCaptions({ account: 'fernhillbakery', posts: '', places: { 'Facebook': { English: 'Hi' }, 'tiktok': { English: '  Fresh at 7.\r\nEvery day.  ', Filipino: 3 }, 'threads': {} } })
  assert.deepEqual(read.places, { tiktok: { English: 'Fresh at 7.\nEvery day.' } })
  assert.deepEqual(read.problems, ['place "Facebook" is not a folder name such as facebook-instagram', 'tiktok\'s Filipino caption is not words', 'threads has no caption', 'posts is not words'])
  assert.equal(read.account, 'fernhillbakery')
  assert.deepEqual(checkCaptions([]).problems, ['captions.json is not an object'])
  const folder = mkdtempSync(join(tmpdir(), 'captions-'))
  assert.equal(readCaptions(folder), null, 'no file is no captions')
  writeFileSync(join(folder, 'captions.json'), '{ nope')
  assert.match(readCaptions(folder).problems[0], /^captions\.json is not JSON: /)
  ok('a bad captions.json names each problem and keeps the captions that are right')
}

// ---- Places by size, and the screens each takes.
{
  assert.deepEqual(placesForSizes({ 'A--1': [1080, 1350] }), ['facebook-instagram'])
  assert.deepEqual(placesForSizes({ 'A--1': [1080, 1920] }), ['tiktok'])
  assert.deepEqual(placesForSizes({ 'A--1': [1080, 1350], 'A--2': [1080, 1920] }), ['facebook-instagram', 'tiktok'])
  assert.deepEqual(placesForSizes({ 'A--1': [1600, 900] }), ['facebook-instagram'], 'a size no place takes still posts to the feed')
  const sizes = { 'A--1': [1080, 1350], 'A--2': [1080, 1920], 'A--3': [1200, 628], 'A--4': [1080, 1080] }
  assert.deepEqual(screensFor('facebook-instagram', sizes), ['A--1', 'A--3', 'A--4'])
  assert.deepEqual(screensFor('tiktok', sizes), ['A--2'])
  assert.deepEqual(screensFor('pinterest', sizes), ['A--1', 'A--2', 'A--3', 'A--4'], 'a place the studio does not know takes every size')
  ok('a piece with no captions.json posts to the places its sizes fit; each place takes the screens of its ratios, to within 1%')
}

// ---- Where a caption is saved, and when it is approved.
{
  assert.equal(captionFile('tiktok', 'English', 1), join('final', 'tiktok', 'caption.md'))
  assert.equal(captionFile('tiktok', 'Filipino', 2), join('final', 'tiktok', 'caption-filipino.md'))
  assert.equal(captionFile('tiktok', 'Español (MX)', 2), join('final', 'tiktok', 'caption-espanol-mx.md'))
  assert.ok(isCaptionFile('caption.md') && isCaptionFile('caption-filipino.md'))
  assert.ok(!isCaptionFile('A-warm.png') && !isCaptionFile('caption.md.tmp') && !isCaptionFile('notes.md'))
  const folder = mkdtempSync(join(tmpdir(), 'captions-'))
  mkdirSync(join(folder, 'brand'))
  writeFileSync(join(folder, 'brand/logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/></svg>')
  const places = { 'facebook-instagram': { English: 'Fresh loaves at 7.', Filipino: 'Bagong tinapay tuwing 7.' }, 'tiktok': { English: 'Fresh at 7. #Bakery' } }
  writeFileSync(join(folder, 'captions.json'), JSON.stringify({ account: 'fernhillbakery', avatar: 'brand/logo.svg', posts: 'Thu, Jan 21', places }))
  let page = captionsForPage(folder)
  assert.deepEqual([page.languages, page.missing], [['English', 'Filipino'], [{ place: 'tiktok', language: 'Filipino' }]], 'a language one place has, every place needs')
  assert.match(page.avatar, /^data:image\/svg\+xml;base64,/)
  assert.deepEqual(page.places.map(place => [place.key, place.title, place.look, place.captions.map(caption => [caption.language, caption.approved])]), [
    ['facebook-instagram', 'Facebook · Instagram', 'feed', [['English', false], ['Filipino', false]]],
    ['tiktok', 'TikTok', 'tiktok', [['English', false]]],
  ])
  const written = approveCaptions(folder, { ...places, tiktok: { English: 'Fresh at 7, every day. #Bakery' } })
  assert.deepEqual(written, ['final/facebook-instagram/caption-english.md', 'final/facebook-instagram/caption-filipino.md', 'final/tiktok/caption.md'])
  assert.equal(readFileSync(join(folder, 'final/tiktok/caption.md'), 'utf8'), 'Fresh at 7, every day. #Bakery\n')
  const saved = JSON.parse(readFileSync(join(folder, 'captions.json'), 'utf8'))
  assert.deepEqual([saved.account, saved.avatar, saved.posts, saved.places.tiktok.English], ['fernhillbakery', 'brand/logo.svg', 'Thu, Jan 21', 'Fresh at 7, every day. #Bakery'])
  page = captionsForPage(folder)
  assert.ok(page.places.every(place => place.captions.every(caption => caption.approved && caption.at)), 'every caption approved')
  writeFileSync(join(folder, 'final/tiktok/A-warm--1080x1920.png'), '')
  // The agent changes a caption after it was approved: it is not approved until it is again.
  writeFileSync(join(folder, 'captions.json'), JSON.stringify({ ...saved, places: { ...saved.places, tiktok: { English: 'New words.' } } }))
  page = captionsForPage(folder)
  assert.deepEqual(page.places[1].captions.map(caption => caption.approved), [false])
  assert.deepEqual(page.places[1].files, ['A-warm--1080x1920.png'], 'a place\'s files leave out its captions')
  assert.throws(() => approveCaptions(folder, { 'Not a folder': { English: 'Hi' } }), /is not a folder name/)
  ok('one language saves caption.md, several caption-<language>.md; approving writes them and keeps the account, face and date; a caption is approved while its file says the same words')
}

// ---- A film goes to every place; an avatar that is not there, or too big, is a problem, not a crash.
{
  const folder = mkdtempSync(join(tmpdir(), 'captions-'))
  assert.deepEqual(captionsForPage(folder, { sizes: { 'A--1': [1080, 1920] }, video: true }).places.map(place => place.key), ['facebook-instagram', 'tiktok'])
  const empty = captionsForPage(folder, { sizes: { 'A--1': [1080, 1350] } })
  assert.deepEqual([empty.missing, empty.account, empty.avatar, empty.places.map(place => [place.key, place.captions.length])], [[{ place: 'facebook-instagram', language: null }], null, null, [['facebook-instagram', 0]]])
  writeFileSync(join(folder, 'big.png'), Buffer.alloc(300 * 1024))
  writeFileSync(join(folder, 'captions.json'), JSON.stringify({ avatar: 'big.png', places: {} }))
  assert.deepEqual(captionsForPage(folder).problems, ['avatar big.png is over 256 KB: use a small square picture'])
  writeFileSync(join(folder, 'captions.json'), JSON.stringify({ avatar: 'gone.svg', places: {} }))
  assert.deepEqual(captionsForPage(folder).problems, ['avatar gone.svg is not in the piece\'s folder or the repo'])
  ok('a film posts to every place; with no captions.json the places come from the sizes, empty; a missing or big avatar is a problem')
}

// ---- What stops an agent's build: a round that can go to Ready to post with a caption missing, and
// only then. A place or a language named with no words is missing too.
{
  const folder = mkdtempSync(join(tmpdir(), 'captions-'))
  const gap = options => captionsGap(folder, { name: '.storyboard/bake', ...options })
  const write = places => writeFileSync(join(folder, 'captions.json'), JSON.stringify({ places }))
  for (const step of ['concepts', 'script', 'sound', 'frames']) assert.deepEqual(gap({ step, board: true }), [], step)
  assert.deepEqual(gap({ step: 'concepts', design: true }), [])
  assert.deepEqual(gap({ step: 'rounds' }), [], 'a Photo or a Graphic has no Ready to post')
  const none = gap({ step: 'make', board: true }).join('\n')
  assert.match(none, /none yet for Facebook · Instagram, TikTok\. Write them yourself/)
  assert.ok(none.includes('in .storyboard/bake/captions.json') && none.includes('{"places":{"facebook-instagram":{"English":"…"},"tiktok":{"English":"…"}}}'), none)
  assert.match(gap({ step: 'rounds', design: true, sizes: { 'A--1': [1080, 1350] } })[0], /none yet for Facebook · Instagram\. /)
  write({ 'facebook-instagram': { English: 'Fresh at 7.', Filipino: 'Bago tuwing 7.' }, 'tiktok': { English: 'Fresh at 7.' } })
  assert.match(gap({ step: 'make', board: true })[0], /none yet for TikTok in Filipino\. /)
  write({ 'facebook-instagram': { English: 'Fresh at 7.' }, 'tiktok': {} })
  assert.match(gap({ step: 'make', board: true })[0], /none yet for TikTok in English\. /)
  write({ tiktok: { English: 'Fresh at 7.' } })
  assert.deepEqual(gap({ step: 'make', board: true }), [], 'the agent names the places')
  writeFileSync(join(folder, 'captions.json'), '{ nope')
  assert.match(gap({ step: 'make', board: true }).at(-1), /is not JSON/)
  ok('a build stops for a missing caption only once the round can go to Ready to post, and says which, where and how')
}
