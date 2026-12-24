import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { findModel } from '../../blockout/scripts/models.mjs'
import { findMusicModel, findSpeakingModel, findVideoModel, findVoiceModel, VIDEO_MODELS } from './video-models.mjs'

// The model each step of a video is made with, picked in the studio's Make step and kept with the
// video in <video folder>/models.json, { voice, picture, clip, speaking, music }, speaking the model of the
// shots where someone speaks on camera (talking.mjs), so every page of it, on the Mac
// or a phone, makes with the same one. A step with no pick, or a pick no longer known, makes with its
// default. pick-model.mjs writes it.
export const PICKS_FILE = 'models.json'
export const STEPS = { voice: findVoiceModel, picture: findModel, clip: id => (VIDEO_MODELS.some(model => model.id === id) ? findVideoModel(id) : null), speaking: findSpeakingModel, music: findMusicModel }

// The video's picks, each a known model's id; a step with none is left out.
export function readPicks(videoDir) {
  let saved = {}
  try { saved = JSON.parse(readFileSync(join(videoDir, PICKS_FILE), 'utf8')) ?? {} }
  catch {}
  return Object.fromEntries(Object.entries(STEPS).filter(([step, find]) => typeof saved[step] === 'string' && find(saved[step])).map(([step]) => [step, saved[step]]))
}

// Keeps one step's pick. Returns the picks as they are now.
export function writePick(videoDir, step, id) {
  if (!STEPS[step]?.(id)) throw new Error(`${id} is not a ${step} model the storyboard knows.`)
  const picks = { ...readPicks(videoDir), [step]: id }
  const path = join(videoDir, PICKS_FILE)
  writeFileSync(`${path}.tmp`, `${JSON.stringify(picks, null, 2)}\n`)
  renameSync(`${path}.tmp`, path)
  return picks
}
