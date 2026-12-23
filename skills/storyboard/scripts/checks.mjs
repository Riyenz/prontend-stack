import { neverWords } from '../../design-loop/scripts/brand-file.mjs'
import { countWords, seconds } from './board.mjs'
import { FILM_CHECKS } from './film-findings.mjs'
import { subtitleBox } from './subtitles.mjs'

// The round's checks: what the reels got wrong before they were delivered, in plain words, each on
// the shot it is about, so the studio lists them and opens the shot on a click, and verify.mjs prints
// them. A shot keeps one open on purpose with "allow": { "<check id>": "why it stays" }, and the
// studio shows it as kept, with the reason, and counts it no more. What the check of the finished film
// finds (film-check.mjs) joins the same list, and is kept the same way.

// Every check, by id, with its name in the list.
export const CHECKS = {
  'safe-zone': 'Text in a safe zone',
  'off-centre': 'Headline off-centre',
  'caption-long': 'Caption over 3 words',
  'caption-repeats': 'Caption repeats the headline',
  'headline-line': 'Headline repeats the voice line',
  'price-twice': 'Price shown more than once',
  'price-missing': 'No price on the end card',
  'brand-hook': 'Brand colours in the hook',
  'length': 'Length against the brief',
  'voice-long': 'Voice line longer than its shot',
  'subtitles-headline': 'Subtitles on a headline or caption',
  'no-headline': 'Headline where your rule wants none',
  'never-words': 'Words your rule leaves out',
}

// Where TikTok's and Instagram Reels' buttons and text cover a 9:16 frame at 1080 x 1920, as measured
// from screenshots of both apps for the past reels: the top bar, the caption and music at the bottom,
// the like, comment and share buttons at the right from y 780 to 1560, and a margin at each side.
// Text keeps out of them and is centred on x 540. Other 9:16 sizes scale them; 4:5, 1:1 and others
// keep only the side margins, and no centre line.
const REEL = { width: 1080, height: 1920, top: 270, bottom: 380, buttons: { x: 900, y: 780, to: 1560 }, side: 50 }
export const ZONE_NAMES = { top: 'Top bar · tabs and search', bottom: 'Bottom bar · caption and music', buttons: 'Buttons · like, comment, share', left: 'Side margin', right: 'Side margin' }
export const ZONE_WORDS = { top: 'the top bar', bottom: 'the bottom bar', buttons: 'the buttons at the right', left: 'the side margin', right: 'the side margin' }

// The zones of a frame [width, height] in pixels: { reel, zones: [{ id, name, x, y, w, h }], centre },
// centre the x every text is centred on, or null.
export function safeZones([width, height]) {
  const side = Math.round(REEL.side * width / REEL.width)
  const sides = [
    { id: 'left', x: 0, y: 0, w: side, h: height },
    { id: 'right', x: width - side, y: 0, w: side, h: height },
  ]
  const reel = Math.abs(width / height - 9 / 16) < 0.01
  const named = zones => zones.map(zone => ({ ...zone, name: ZONE_NAMES[zone.id] }))
  if (!reel) return { reel, zones: named(sides), centre: null }
  const scale = height / REEL.height
  const at = value => Math.round(value * scale)
  return {
    reel,
    zones: named([
      { id: 'top', x: 0, y: 0, w: width, h: at(REEL.top) },
      { id: 'bottom', x: 0, y: height - at(REEL.bottom), w: width, h: at(REEL.bottom) },
      { id: 'buttons', x: at(REEL.buttons.x), y: at(REEL.buttons.y), w: width - at(REEL.buttons.x), h: at(REEL.buttons.to - REEL.buttons.y) },
      ...sides,
    ]),
    centre: width / 2,
  }
}

// The zones as the studio draws them, in percent of the frame.
export function safeZonesShown(size) {
  const { reel, zones, centre } = safeZones(size)
  const [width, height] = size
  const percent = (value, whole) => Math.round(value / whole * 10000) / 100
  return {
    reel,
    zones: zones.map(zone => ({ id: zone.id, name: zone.name, x: percent(zone.x, width), y: percent(zone.y, height), w: percent(zone.w, width), h: percent(zone.h, height) })),
    centre: centre === null ? null : percent(centre, width),
  }
}

const TEXT_NAMES = { super: 'headline', caption: 'caption' }
// A box overlaps a zone by more than this many pixels each way, so a box that only touches one does not count.
const TOUCH = 2

function overlaps(box, zone) {
  const across = Math.min(box.x + box.w, zone.x + zone.w) - Math.max(box.x, zone.x)
  const down = Math.min(box.y + box.h, zone.y + zone.h) - Math.max(box.y, zone.y)
  return across > TOUCH && down > TOUCH
}

const words = text => String(text ?? '').toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []

// Whether a caption says what the headline says: every word of it in the headline, or most of them.
export function repeats(caption, headline) {
  const said = new Set(words(headline))
  const own = words(caption)
  if (!own.length || !said.size) return false
  const shared = own.filter(word => said.has(word)).length
  return shared / own.length > 0.5
}

// Whether a headline says the whole voice line: every word of the line is in it.
export function saysLine(headline, line) {
  const said = new Set(words(headline))
  const own = words(line)
  return own.length > 0 && own.every(word => said.has(word))
}

// A price on screen: the brief's Price, or an amount with a currency sign or a period such as /mo.
const MONEY = /[₱$€£¥₹]\s?\d|\b\d[\d,.]*\s?(?:php|usd|eur|pesos?)\b|\d\s?\/\s?(?:mo|month|yr|year)\b/i
function showsPrice(text, price) {
  if (!text) return false
  const amount = price ? /[₱$€£¥₹]?\s?\d[\d,.]*/.exec(price)?.[0].replace(/\s/g, '') : null
  if (amount && text.replace(/\s/g, '').includes(amount)) return true
  return MONEY.test(text)
}

const percentWords = share => `about ${Math.max(1, Math.round(share * 100))}%`

// The checks of one board. shots are its timed shots in play order, each with texts, its #super and
// #caption boxes in pixels as [{ id, box }], subtitleState, whether it shows subtitles (subtitles.mjs),
// and colours, the share of its picture in each brand colour by hex, or null when it has no picture to
// look at. Returns [{ id, label, n, text, kept }],
// kept the shot's reason for keeping it, and problems, each an allow that names no check. rules are the
// user's from the brand file: no-headline and never-words run only for a rule that asks for them, and
// what a rule asks for is said with it.
export function checkBoard({ shots, brief, size, total, rules = [] }) {
  const found = []
  const problems = []
  const ruleFor = id => rules.find(rule => rule.check === id)
  const never = rules.filter(rule => rule.check === 'never-words' && neverWords(rule.text))
  const add = (shot, id, text, { rule = ruleFor(id), ...more } = {}) => found.push({ id, name: CHECKS[id], label: shot.label, n: shot.n, text: withRule(text, rule), kept: shot.allow?.[id] ?? null, ...more })
  // A text's box in percent of the frame, for the studio to outline over the safe zones.
  const shown = box => ({ x: box.x / size[0] * 100, y: box.y / size[1] * 100, w: box.w / size[0] * 100, h: box.h / size[1] * 100 })
  const { zones, centre } = safeZones(size)
  const upright = size[0] <= size[1]
  const hooks = shots.some(shot => shot.part) ? shots.filter(shot => shot.part === 'hook') : shots.slice(0, 1)
  const priced = []
  // Where the subtitles go, when the brief has them: a shot that shows them, or will once its line is
  // heard, keeps its texts out of their box.
  const subtitles = brief.subtitles ? subtitleBox(size) : null
  for (const shot of shots) {
    for (const id of Object.keys(shot.allow ?? {})) {
      if (!CHECKS[id] && !FILM_CHECKS[id]) problems.push(`${shot.label}: allow names "${id}", which is no check. The checks: ${Object.keys({ ...CHECKS, ...FILM_CHECKS }).join(', ')}`)
    }
    for (const { id, box } of shot.texts ?? []) {
      const hit = zones.filter(zone => overlaps(box, zone))
      if (hit.length) add(shot, 'safe-zone', `The ${TEXT_NAMES[id]} reaches into ${listWords([...new Set(hit.map(zone => ZONE_WORDS[zone.id]))])}.`, { zones: hit.map(zone => zone.id), box: shown(box) })
    }
    for (const { id, box } of subtitles && ['shown', 'unheard'].includes(shot.subtitleState) ? shot.texts ?? [] : []) {
      if (overlaps(box, subtitles)) add(shot, 'subtitles-headline', `The subtitles land on the ${TEXT_NAMES[id]}: it reaches below y ${subtitles.y}, where they start. Move it up, or set "subtitles": false on this shot.`, { box: shown(box) })
    }
    const headline = (shot.texts ?? []).find(text => text.id === 'super')
    if (headline && upright) {
      const off = Math.round(headline.box.x + headline.box.w / 2 - size[0] / 2)
      if (Math.abs(off) > size[0] * 0.01) add(shot, 'off-centre', `The headline sits ${Math.abs(off)} px ${off < 0 ? 'left' : 'right'} of the centre line${centre === null ? '' : ` at x ${centre}`}.`, { box: shown(headline.box) })
    }
    if (shot.caption && countWords(shot.caption) > 3) add(shot, 'caption-long', `The caption has ${countWords(shot.caption)} words: “${shot.caption}”. Keep it to one phrase of 3.`)
    if (shot.caption && shot.super && repeats(shot.caption, shot.super)) add(shot, 'caption-repeats', `The caption “${shot.caption}” says what the headline “${shot.super}” says. Drop the caption here.`)
    if (subtitles && ['shown', 'unheard'].includes(shot.subtitleState) && shot.super && saysLine(shot.super, shot.vo)) add(shot, 'headline-line', `The headline “${shot.super}” says the whole voice line, which the subtitles carry. Make the headline the key words, not the whole line.`)
    if (ruleFor('no-headline') && shot.super && ['shown', 'unheard'].includes(shot.subtitleState)) add(shot, 'no-headline', `The headline “${shot.super}” shows over a line the subtitles carry. Take it out.`)
    for (const rule of never) {
      const where = [['voice line', shot.vo], ['headline', shot.super], ['caption', shot.caption]].filter(([, text]) => ` ${words(text).join(' ')} `.includes(` ${words(neverWords(rule.text)).join(' ')} `)).map(([name]) => name)
      if (where.length) add(shot, 'never-words', `The ${listWords(where)} ${where.length > 1 ? 'have' : 'has'} “${neverWords(rule.text)}”.`, { rule })
    }
    if (showsPrice(shot.super, brief.price) || showsPrice(shot.caption, brief.price)) priced.push(shot)
    if (shot.over > 0) add(shot, 'voice-long', `The voice line takes ${seconds(shot.voSeconds)} in a ${seconds(shot.duration)} shot, ${seconds(shot.over)} too long.`)
  }
  for (const shot of priced.slice(1)) add(shot, 'price-twice', `The price shows again: shot ${priced[0].n} shows it already.`)
  const end = shots.find(shot => shot.part === 'end') ?? (shots.some(shot => shot.part) ? null : shots[shots.length - 1])
  if (/\bads?\b|advert/i.test(brief.type ?? '') && end && !priced.includes(end)) add(end, 'price-missing', `This ${brief.type} ends with no price on the end card.`)
  for (const shot of hooks) {
    const named = brief.brand.filter(colour => [colour.name, colour.hex].filter(Boolean).some(word => [shot.start, shot.motion, shot.action].some(text => String(text ?? '').toLowerCase().includes(word))))
    const seen = brief.brand.filter(colour => (shot.colours?.[colour.hex] ?? 0) >= 0.03)
    if (named.length) add(shot, 'brand-hook', `The hook names the brand's ${listWords(named.map(colour => colour.name ?? colour.hex))}. Keep the brand colours for after the hook.`)
    else if (seen.length) add(shot, 'brand-hook', `The hook's picture is ${listWords(seen.map(colour => `${percentWords(shot.colours[colour.hex])} ${colour.name ?? colour.hex}`))}. Keep the brand colours for after the hook.`)
  }
  if (brief.length && shots.length && Math.abs(total - brief.length) > 0.5) add(shots[shots.length - 1], 'length', `The video runs ${seconds(total)}; the brief asks for ${seconds(brief.length)}.`)
  const order = new Map(shots.map((shot, index) => [shot.label, index]))
  found.sort((a, b) => order.get(a.label) - order.get(b.label) || Object.keys(CHECKS).indexOf(a.id) - Object.keys(CHECKS).indexOf(b.id))
  return { checks: found, problems }
}

// What a check found, with the user's rule that asked for it, if one did.
const withRule = (text, rule) => (rule ? `${text} Your rule: “${rule.text.replace(/\.$/, '')}”.` : text)

function listWords(items) {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

// The share of a picture in each brand colour, by hex: a pixel counts for a colour when it looks like
// it, nearBrand's test. src is a data: URL; browser a launched Chromium. Pictures are read at 96 px
// across, which is plenty.
export async function colourShares(browser, src, brand) {
  if (!src || !brand.length) return null
  const page = await browser.newPage()
  try {
    await page.setContent('<canvas></canvas>')
    const pixels = await page.evaluate(async (src) => {
      const image = new Image()
      image.src = src
      await image.decode()
      const width = 96
      const height = Math.max(1, Math.round(image.naturalHeight / image.naturalWidth * width))
      const canvas = document.querySelector('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0, width, height)
      return Array.from(context.getImageData(0, 0, width, height).data)
    }, src)
    const labs = brand.map(colour => labOf([1, 3, 5].map(at => Number.parseInt(colour.hex.slice(at, at + 2), 16))))
    const counts = brand.map(() => 0)
    for (let at = 0; at < pixels.length; at += 4) {
      const lab = labOf([pixels[at], pixels[at + 1], pixels[at + 2]])
      labs.forEach((colour, index) => {
        if (nearBrand(lab, colour)) counts[index]++
      })
    }
    return Object.fromEntries(brand.map((colour, index) => [colour.hex, counts[index] / (pixels.length / 4)]))
  }
  catch {
    return null
  }
  finally {
    await page.close()
  }
}

// A colour [r, g, b], 0 to 255, in CIE Lab under D65 daylight: [L, a, b], where a distance is about
// as far apart as two colours look.
export function labOf([red, green, blue]) {
  const linear = value => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4)
  const [r, g, b] = [red, green, blue].map(linear)
  const f = t => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047)
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722)
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

// Whether a pixel looks like a brand colour, both in Lab: within NEAR of it (delta E), and for a
// colour with a hue, as tinted, at least half its chroma, and of much the same hue. A grey or a black
// is never a tinted brand colour, however dark: a charcoal machine is no midnight teal.
const NEAR = 12
const TINTED = 4
const HUE = 25
export function nearBrand([l, a, b], [brandL, brandA, brandB]) {
  if (Math.hypot(l - brandL, a - brandA, b - brandB) >= NEAR) return false
  const chroma = Math.hypot(a, b)
  const brandChroma = Math.hypot(brandA, brandB)
  if (brandChroma < TINTED) return chroma < TINTED
  if (chroma < Math.max(TINTED, brandChroma / 2)) return false
  const turn = Math.abs(Math.atan2(b, a) - Math.atan2(brandB, brandA)) * 180 / Math.PI
  return Math.min(turn, 360 - turn) <= HUE
}
