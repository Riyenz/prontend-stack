import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { GENERATED_DIR } from '../../blockout/scripts/generated.mjs'
import { MEDIA_DIR as NOTES_MEDIA_DIR } from '../../design-loop/scripts/notes-media.mjs'
import { FINAL_DIR } from './film.mjs'
import { CLIPS_DIR, DRAFT_DIR, MUSIC_DIR, TAKES_DIR, VOICE_DIR } from './media.mjs'
import { MOTION_DIR, motionUrls } from './motion.mjs'
import { CAST_DIR } from './people.mjs'

// The folders of a video folder whose files a round opened from its file loads from beside it, too
// big to pack in: the clips, the voice-over's lines and takes, the draft voice, the music, the cast's looks, pictures
// of other rounds, the exported film, the images in notes, and motion graphics' frames. A folder the
// studio starts to load from goes here, or verify.mjs blocks its files and fails the round.
export const MEDIA_FOLDERS = [CLIPS_DIR, VOICE_DIR, TAKES_DIR, DRAFT_DIR, MUSIC_DIR, CAST_DIR, GENERATED_DIR, FINAL_DIR, NOTES_MEDIA_DIR, MOTION_DIR]

// What a round may load, as blockNetwork takes it: the round file; any file in MEDIA_FOLDERS, each a
// file: URL ending in /; the brief's Music: file, wherever it is in the video folder; and every file of
// the folders motion graphics load their kit, GSAP and fonts from. Nothing else of the video folder,
// so a part the round should pack in still shows as a problem.
export function studioFiles(htmlFile, built, motionFolders) {
  const videoDir = dirname(htmlFile)
  return [
    pathToFileURL(htmlFile).href,
    ...MEDIA_FOLDERS.map(folder => `${pathToFileURL(join(videoDir, folder)).href}/`),
    ...(built?.music?.brief ? [pathToFileURL(join(videoDir, built.music.brief)).href] : []),
    ...motionUrls(motionFolders),
  ]
}
