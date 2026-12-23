import { spawn, spawnSync } from 'node:child_process'
import { readdirSync, statSync, writeFileSync } from 'node:fs'
import { isIP } from 'node:net'
import { join } from 'node:path'

// Gets a video from a public link with yt-dlp, as anyone with no account sees it: no cookies, no login,
// no settings of the user's own, and nothing to get round a block. A link that needs any of those is
// one this cannot read, and the user drops the video in instead. PRONTEND_YTDLP names a stand-in in tests.
export const CANT_READ = 'This one can\'t be read from its link. Save the video on your phone and drop it here.'
const YTDLP = process.env.PRONTEND_YTDLP || 'yt-dlp'
const PLAIN = ['--ignore-config', '--no-cookies', '--no-cookies-from-browser', '--no-update', '--no-playlist', '--playlist-items', '1', '--no-progress', '--no-warnings']
const MAX_SIZE = '500M'
const LOOK_MS = 60000
const GET_MS = 600000
// A video up to this long comes whole: yt-dlp gets a part of one many times slower than all of it.
const WHOLE_SECONDS = 1200

export class ReelRefusal extends Error {}

// A web address on the public internet, or a ReelRefusal: never a file, this Mac or the home network.
export function publicLink(text) {
  let url
  try { url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text.trim()) ? text.trim() : `https://${text.trim()}`) }
  catch { throw new ReelRefusal('That is not a link. Paste the address of the video.') }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || isIP(host) || !host.includes('.') || /\.(?:local|localhost|internal|home|lan|ts\.net)$/.test(host)) throw new ReelRefusal('That is not a link to a video on the web. Paste the address of the video.')
  return url
}

function run(args, ms) {
  return new Promise((done) => {
    const child = spawn(YTDLP, args, { stdio: ['ignore', 'pipe', 'ignore'] })
    const stop = () => child.kill('SIGTERM')
    const timer = setTimeout(stop, ms)
    process.once('exit', stop)
    let out = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { out += chunk })
    child.on('error', () => done(null))
    child.on('close', (code) => {
      clearTimeout(timer)
      process.off('exit', stop)
      done(code === 0 ? out : null)
    })
  })
}

// Saves the video of url as source.<ext> in dir, or the first `most` seconds of a very long one, and
// returns { file, seconds }, seconds the length of the whole video when its page says it.
export async function getLink(url, dir, most) {
  if (spawnSync(YTDLP, ['--version'], { stdio: 'ignore' }).error) throw new ReelRefusal('Links need yt-dlp, which is not on this Mac. Save the video and drop it here.')
  const about = await run([...PLAIN, '--dump-single-json', '--', url.href], LOOK_MS)
  let info = null
  try { info = JSON.parse(about) }
  catch {}
  // A post of several gives its first.
  if (info?.entries) info = info.entries[0]
  if (!info || info.is_live) throw new ReelRefusal(CANT_READ)
  const seconds = Number(info.duration) || null
  const page = join(dir, '.page.json')
  writeFileSync(page, JSON.stringify(info))
  const part = seconds > WHOLE_SECONDS ? ['--download-sections', `*0-${most}`] : []
  // About 720 lines is plenty to study, and quick to get.
  const got = await run([...PLAIN, '-S', 'res:720', '--max-filesize', MAX_SIZE, ...part, '-o', join(dir, 'source.%(ext)s'), '--load-info-json', page], GET_MS)
  const file = readdirSync(dir).find(name => /^source\.\w+$/.test(name) && !name.endsWith('.part'))
  if (got === null || !file || !statSync(join(dir, file)).size) throw new ReelRefusal(CANT_READ)
  return { file, seconds }
}
