// The fake Atlas (test/atlas-fake.mjs) as the Generate tests use it: its own key, the image a finished
// job gives, the words Atlas Cloud's image models use for a prompt they refuse, and no picture check.
import { startAtlasFake } from '../atlas-fake.mjs'

export const MOCK_KEY = 'mock-key-7d1f0c'

// output is the image a finished job gives. The fake's state has the rest: mode, costs, balance and
// balanceMs.
export function startAtlasMock({ output }) {
  return startAtlasFake({ key: MOCK_KEY, image: output, check: false, failure: { error: 'Prompt contains disallowed content', error_code: 1039 } })
}
