// What the check of a finished film can find (film-check.mjs), by id, with its name in the studio's list
// of checks, beside the board's own checks (checks.mjs). A shot keeps one on purpose the same way, with
// "allow": { "<check id>": "why it stays" }.
export const FILM_CHECKS = {
  'film-voice-missing': 'A line is not heard',
  'film-voice-order': 'Lines in the wrong order',
  'film-voice-cut': 'The voice is cut off',
  'film-voice-over': 'Two lines at once',
  'film-blank': 'An empty picture',
  'film-clip-held': 'A clip ran out',
  'film-still': 'Nothing moves',
  'film-sketch': 'A sketch in the film',
  'film-open-still': 'The opening does not move',
  'film-open-silent': 'The opening is silent',
  'film-open-empty': 'The cover is empty',
  'film-text-zone': 'Text the apps cover',
  'film-text-small': 'Text too small for a phone',
  'film-text-over': 'Text over other text',
  'film-words-late': 'Words out of step with the voice',
}

// A moment of the film as its player shows it: 0:14.
export const clock = at => `${Math.floor(at / 60)}:${String(Math.floor(at % 60)).padStart(2, '0')}`

// The check of a render as a build shows it: each finding with why its shot keeps it now, or null, so a
// reason written after the render counts with no new render.
export function keptNow(check, shots) {
  if (!check?.findings) return check ?? null
  return { ...check, findings: check.findings.map(item => ({ ...item, kept: shots[item.label]?.allow?.[item.id] ?? null })) }
}

// The findings as the agent reads them, a line each, with what to do about it. The ones kept on purpose
// are left out.
export function findingLines(check) {
  return (check?.findings ?? []).filter(item => !item.kept).map(item => `${clock(item.at)} shot ${item.n} ${item.id}: ${item.text} ${item.fix.by === 'owner' ? 'For the user to decide' : 'Fix it for free'}: ${item.fix.text}`)
}
