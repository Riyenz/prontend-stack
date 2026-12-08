// The fake Atlas (test/atlas-fake.mjs) as the storyboard tests use it: its own key, the clip, audio,
// picture and last frame the tests give, the words of their speech-to-text, no balance endpoint, and
// the words a refused picture comes back with.
import { startAtlasFake } from '../atlas-fake.mjs'

export const MOCK_KEY = 'mock-key-5b2e91'

export function startMediaMock({ video, audio, image, lastFrame, words = [], key = MOCK_KEY }) {
  return startAtlasFake({ key, video, audio, image, lastFrame, words, balance: null, failure: { error: 'The image did not pass review' } })
}
