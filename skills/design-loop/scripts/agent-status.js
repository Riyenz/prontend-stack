// The status bar at the foot of Prontend Studio, the same on every view and on a phone: one live line
// for the agent, and a count of what is queued. A click opens the queue: Now, what the agent is doing,
// since when, and the notes it has; Queued, the notes it has not taken yet and the jobs still running;
// Done recently, notes in a round, answered or not done, and jobs that ended; and Wake the agent,
// wake.js, the Orca link of each bot the studio sends to. Each sent note shows where it stands as a chip.
// It reads the lab's status.js, which inbox.mjs, the studio server, the round builds and the agent's
// status.mjs write, polled with rounds.js; inbox.js says whether the agent listens. Loaded before
// viewer.js, so viewer.js may call it as it starts: it reads viewer.js's names only inside its functions.

// With notes open and no word from the agent for this long, it has gone quiet.
const QUIET_MS = 15 * 60 * 1000;
// A round build or a job with no word for this long ended without saying so.
const MAKING_STALE_MS = 30 * 60 * 1000;
const JOB_LOST_MS = 10 * 60 * 1000;
// Done recently goes back this far, this many rows at most.
const RECENT_MS = 24 * 60 * 60 * 1000;
const RECENT_ROWS = 12;
// inbox.mjs writes a beat into inbox.js every 10 s while it listens.
const BEAT_STALE_MS = 35000;
// status.js not read for this long, from a page that polls every 1.5 s: the page is not live.
const STALE_READ_MS = 12000;
const CHIP_WORDS = { sent: 'Sent', has: '{a} has it', working: 'Working on it', round: 'In {r}', answered: 'Answered', 'not-done': 'Not done' };
const JOB_WORDS = { generate: 'Picture', clip: 'Clip', voice: 'Voice-over', render: 'Film', cast: 'Look', music: 'Music', words: 'Words', background: 'Background', export: 'Export', post: 'Ready to post' };

// status.js as last read, and when; null and 0 before it loads.
const PAGE_OPENED = Date.now();
let agentStatus = null;
let statusReadAt = 0;
let notesSignature = '';
let queueOpen = false;
let barTimer = 0;
let shownBar = '';
let shownQueue = '';

// status.js: what the agent and the jobs are doing. The note chips change only when the sends do.
window.designLabStatus = function onStatus(info) {
  agentStatus = info && typeof info === 'object' ? info : null;
  statusReadAt = Date.now();
  const signature = JSON.stringify(agentStatus?.sends ?? []);
  if (signature !== notesSignature) {
    notesSignature = signature;
    if (typeof renderNotes === 'function' && document.body.dataset.ready === 'true') renderNotes();
    if (typeof readyStatusChanged === 'function' && document.body.dataset.ready === 'true') readyStatusChanged();
  }
  renderAgentBar();
};

// An inbox.js whose beat stopped is a helper that no longer listens, as if there were none.
function liveHelper(info) {
  return info && Number.isFinite(info.beat) && Date.now() - info.beat > BEAT_STALE_MS ? null : info;
}

function sendRecord(id) {
  return (agentStatus?.sends ?? []).find(function isSend(send) { return send.id === id; }) ?? null;
}

function openSend(send) {
  return !send.built && send.notes.some(function isOpenRef(ref) { return !send.answers?.[ref]; });
}

// Where a sent note stands: { state, text, round }, or null for one not sent. A note sent before the
// studio tracked notes, or whose send has no record, is Sent.
function noteStanding(note) {
  if (!note?.sent) return null;
  const send = note.send ? sendRecord(note.send) : null;
  if (!send) return { state: 'sent' };
  const answer = send.answers?.[note.ref];
  if (answer) return { state: answer.state === 'answered' ? 'answered' : 'not-done', text: answer.text };
  if (send.built) return { state: 'round', round: send.built };
  if (send.working) return { state: 'working' };
  if (send.took) return { state: 'has' };
  return { state: 'sent' };
}

function chipWords(standing) {
  return CHIP_WORDS[standing.state].replace('{a}', capitalize(agentName())).replace('{r}', standing.round ? placeName(standing.round + '.html') : '');
}

// The chip for a sent note, and under it the agent's reply or reason: { chip, reply }, or null. In
// round N opens that round on a click.
function standingNodes(note) {
  const standing = noteStanding(note);
  if (!standing) return null;
  const chip = document.createElement('span');
  chip.className = 'note-chip';
  chip.dataset.state = standing.state;
  chip.textContent = chipWords(standing);
  if (standing.state === 'round' && standing.round + '.html' !== HERE) {
    chip.dataset.round = standing.round + '.html';
    chip.title = 'Open ' + placeName(standing.round + '.html');
    chip.addEventListener('click', function onRoundChip(event) {
      event.stopPropagation();
      event.preventDefault();
      goToRound(chip.dataset.round);
    });
  }
  let reply = null;
  if (standing.text) {
    reply = document.createElement('span');
    reply.className = 'note-reply';
    reply.dataset.state = standing.state;
    reply.textContent = (standing.state === 'answered' ? capitalize(agentName()) + ': ' : 'Why: ') + standing.text;
  }
  return { chip, reply };
}

// "3 min", "1 h 5 min": how long, in whole minutes, at least one.
function agoWords(ms) {
  const minutes = Math.max(1, Math.round(ms / 60000));
  return minutes < 60 ? minutes + ' min' : Math.floor(minutes / 60) + ' h' + (minutes % 60 ? ' ' + (minutes % 60) + ' min' : '');
}

function refName(ref) {
  const pin = /^pin (\d+)$/.exec(ref);
  return pin ? 'Pin ' + pin[1] : { general: 'General note', pick: 'Pick', final: 'Final', post: 'Ready to post', request: 'Request' }[ref] ?? ref;
}

// The text of a sent note, from this browser's notes of the round it came from; '' when it has none.
function sentNoteText(send, ref) {
  const kept = send.round + '.html' === HERE ? notes : loadNotes(notesKey(send.round + '.html'));
  if (ref === 'general') return kept.general?.send === send.id ? kept.general.text : '';
  if (ref === 'pick') return kept.pick?.send === send.id ? decisionName(kept.pick) : '';
  if (ref === 'post') return 'Approve and send';
  const pin = kept.pins.find(function isRef(item) { return item.send === send.id && item.ref === ref; });
  return pin?.text ?? '';
}

// The notes still open, oldest first, each { send, ref, standing }.
function openNotes() {
  return (agentStatus?.sends ?? []).filter(openSend).flatMap(function refsOf(send) {
    return send.notes.filter(function isOpenRef(ref) { return !send.answers?.[ref]; }).map(function openRef(ref) { return { send, ref, standing: noteStanding({ sent: true, send: send.id, ref }) }; });
  });
}

// An open note the agent has: it took it, and may work on it. The queue lists it under Now.
function isHeld(item) {
  return item.standing.state === 'has' || item.standing.state === 'working';
}

// The jobs running now, with a word in the last JOB_LOST_MS.
function runningJobs(now) {
  return (agentStatus?.jobs ?? []).filter(function isRunning(job) { return job.state === 'running' && now - job.at < JOB_LOST_MS; });
}

// "Shot 3 · clip", "Voice-over", "Look for Mara": what a job makes.
function jobName(job) {
  const shot = BOARD?.shots?.[job.label];
  const thing = job.kind === 'generate' && !BOARD ? 'Image' : job.kind === 'cast' && job.person ? 'Look for ' + capitalize(job.person.replace(/-/g, ' ')) : JOB_WORDS[job.kind] ?? capitalize(job.kind);
  if (shot) return 'Shot ' + shot.n + ' · ' + thing.toLowerCase();
  if (job.label && !shot) return variantName(splitLabel(job.label).name) + ' · ' + thing.toLowerCase();
  return thing;
}

// The round this page should move on to: one built while the tab was held, or the round built from
// notes sent from here while the user looks at an older one.
function readyRound(now) {
  if (pendingRound) return pendingRound;
  if (!isOlderRound()) return null;
  const built = (agentStatus?.sends ?? []).some(function builtFromHere(send) { return send.round === ROUND && send.built + '.html' === newestRound() && now - send.builtAt < RECENT_MS; });
  return built ? newestRound() : null;
}

const SEEN_KEY = function seenKey() { return 'prontend-studio:answers-seen:' + FOLDER; };

function answersSeen() {
  try { return Number(localStorage.getItem(SEEN_KEY())) || 0; }
  catch { return 0; }
}

// The newest answer the user has not opened yet: a send the agent answered whole, with no round.
function unseenAnswer(now) {
  const seen = answersSeen();
  const send = [...(agentStatus?.sends ?? [])].reverse().find(function isAnswered(item) { return !item.built && !openSend(item); });
  if (!send) return null;
  const answers = Object.values(send.answers ?? {});
  const at = Math.max(...answers.map(function atOf(answer) { return answer.at; }));
  return at > seen && now - at < RECENT_MS ? { at, answered: answers.some(function isAnswer(answer) { return answer.state === 'answered'; }) } : null;
}

// This tab's last send while status.js has no record of it: copied to paste, or sent through an inbox.mjs
// from before the studio tracked notes, or before the record came in.
function localLine(now, name) {
  if (!outbox || (outbox.send && sendRecord(outbox.send))) return null;
  // Why it was copied; once the bot is linked, "has no Orca link yet" is old news.
  if (outbox.via === 'copy') return { state: 'copied', text: 'Copied at ' + clockTime(outbox.at) + (outbox.why && !(outbox.unlinked && sendsTo() !== 'copy') ? ': ' + outbox.why : '') + '. Paste it in ' + (outbox.why ? outbox.to + '\'s' : 'your agent\'s') + ' chat' + (outbox.next ? ': this tab moves on when ' + placeName(outbox.next) + (outbox.next === HERE ? ' is built again.' : ' is built.') : '.') };
  if (outbox.from !== HERE && outbox.next !== HERE) return null;
  if (now - outbox.at > QUIET_MS) return { state: 'quiet', text: 'No word from ' + name + ' for ' + agoWords(now - outbox.at) };
  return { state: 'sent', text: 'Sent to ' + (outbox.via === 'orca' ? outbox.to + ' in Orca' : outbox.to) + ' at ' + clockTime(outbox.at) };
}

// The bar's one line now: { state, text, moving, action, more }. moving shows the small mark that
// breathes, only while the agent works; action a button, such as Open round 40; more how many queued
// items the line does not cover.
function barState(now) {
  const name = capitalize(agentName());
  const line = agentStatus?.now ?? null;
  const open = openNotes();
  const jobs = runningJobs(now).length;
  const making = agentStatus?.making && now - agentStatus.making.at < MAKING_STALE_MS ? agentStatus.making : null;
  const them = open.length === 1 ? 'note' : 'notes';
  const taken = open.filter(isHeld);
  const untaken = open.length - taken.length;
  if (making) return { state: 'making', text: name + ' is making ' + placeName(making.round + '.html') + makingWords(making), moving: true, more: untaken + jobs };
  const ready = readyRound(now);
  if (ready) return { state: 'ready', text: placeName(ready, true) + ' is ready', action: { label: 'Open ' + placeName(ready), run: function openReady() { goToRound(ready); } }, more: untaken + jobs };
  if (open.length) {
    const lastWord = Math.max(line?.at ?? 0, ...open.map(function wordOf(item) { return Math.max(item.send.at, item.send.took ?? 0, item.send.working ?? 0); }));
    const working = open.filter(function isWorking(item) { return item.standing.state === 'working'; });
    if (now - lastWord > QUIET_MS) return { state: 'quiet', text: 'No word from ' + name + ' for ' + agoWords(now - lastWord), more: untaken + jobs };
    if (line && working.length) return { state: 'working', text: name + ' has your ' + (working.length === 1 ? 'note' : 'notes') + ' and is working on it: ' + line.text + ' · ' + agoWords(now - line.since), moving: true, more: untaken + jobs, covers: true };
    if (taken.length) return { state: 'has', text: name + ' has your ' + (taken.length === 1 ? 'note' : 'notes') + ' · ' + agoWords(now - Math.min(...taken.map(function tookOf(item) { return item.send.took; }))), moving: true, more: untaken + jobs, covers: true };
    return { state: 'sent', text: 'Your ' + them + ' ' + (open.length === 1 ? 'is' : 'are') + ' waiting for ' + name + (open[0].send.via === 'orca' ? ' in Orca' : ''), more: jobs, covers: true };
  }
  const answer = unseenAnswer(now);
  if (answer) return { state: 'answered', text: name + (answer.answered ? ' answered your note' : ' didn\'t do your note'), action: { label: 'See the answer', run: function seeAnswer() { setQueueOpen(true); } }, more: jobs };
  if (line && now - line.at < QUIET_MS) return { state: 'working', text: name + ' is working on it: ' + line.text + ' · ' + agoWords(now - line.since), moving: true, more: jobs };
  const local = localLine(now, name);
  if (local) return { ...local, more: jobs };
  if (agentWaiting()) return { state: 'waiting', text: name + ' is waiting for notes.', more: jobs };
  if (sendsTo() === 'copy' && orcaUnset()) return { state: 'away', text: name + ' isn\'t listening right now, and no Orca bot is set to get notes, so Send copies them to paste in its chat.', more: jobs };
  if (sendsTo() === 'copy' && unlinkedBot()) return { state: 'away', text: name + ' isn\'t listening right now and has no Orca link yet, so Send copies your notes to paste in its chat.', more: jobs };
  return { state: 'away', text: name + ' isn\'t listening right now. ' + (sendsTo() === 'copy' ? 'Send copies your notes to paste in its chat.' : 'Your notes are saved and wait for it.'), more: jobs };
}

// " · 2 of 5 shots", " · 6 shots", or nothing, as far as the build can tell.
function makingWords(making) {
  if (!making.total) return '';
  const unit = making.unit || 'parts';
  return making.done ? ' · ' + making.done + ' of ' + making.total + ' ' + unit : ' · ' + making.total + ' ' + unit;
}

// Whether this page follows status.js live: its polls still load it, served or from a file. Right after
// it opened, before the first poll, it gets the benefit of the doubt.
function followsLive(now) {
  return now - (statusReadAt || PAGE_OPENED) < STALE_READ_MS;
}

function renderAgentBar() {
  const bar = document.getElementById('agent-bar');
  if (!bar) return;
  const now = Date.now();
  const state = barState(now);
  const live = followsLive(now);
  const more = state.more ? ' · ' + state.more + (state.covers ? ' more queued' : ' queued') : '';
  const signature = JSON.stringify([state.state, state.text, more, state.action?.label, state.moving, live]);
  if (signature !== shownBar) {
    shownBar = signature;
    bar.dataset.state = state.state;
    bar.dataset.moving = String(Boolean(state.moving));
    bar.dataset.live = String(live);
    const text = document.getElementById('agent-text');
    if (text.textContent !== state.text) text.textContent = state.text;
    document.getElementById('agent-more').textContent = more;
    document.getElementById('agent-stale').hidden = live;
    const action = document.getElementById('agent-action');
    action.hidden = !state.action;
    action.textContent = state.action?.label ?? '';
    action.onclick = state.action ? function onAction(event) { event.stopPropagation(); state.action.run(); } : null;
  }
  if (queueOpen) renderQueue(now, state);
  clearTimeout(barTimer);
  barTimer = setTimeout(renderAgentBar, live ? 30000 : STALE_READ_MS);
}

function setQueueOpen(open) {
  queueOpen = open;
  document.body.dataset.queue = String(open);
  document.getElementById('agent-queue').hidden = !open;
  document.getElementById('agent-line').setAttribute('aria-expanded', String(open));
  if (open) {
    try { localStorage.setItem(SEEN_KEY(), String(Date.now())); }
    catch {}
    shownQueue = '';
    if (typeof loadWake === 'function') loadWake();
  }
  renderAgentBar();
}

// One row of the queue: what, the line under it, its state, and a button when it has one.
function queueRow({ what, about, state, chip, action }) {
  const row = document.createElement('li');
  row.className = 'queue-row';
  if (state) row.dataset.state = state;
  const body = document.createElement('div');
  body.className = 'queue-body';
  const head = document.createElement('p');
  head.className = 'queue-what';
  head.textContent = what;
  if (chip) {
    const mark = document.createElement('span');
    mark.className = 'note-chip';
    mark.dataset.state = state;
    mark.textContent = chip;
    head.append(' ', mark);
  }
  body.append(head);
  if (about) {
    const line = document.createElement('p');
    line.className = 'queue-about';
    line.textContent = about;
    body.append(line);
  }
  row.append(body);
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'text-button queue-action';
    button.textContent = action.label;
    button.addEventListener('click', action.run);
    row.append(button);
  }
  return row;
}

function noteWhat(send, ref) {
  const text = sentNoteText(send, ref);
  return refName(ref) + (text ? ': ' + text : '') + ' · ' + placeName(send.round + '.html');
}

// Now, Queued and Done recently, drawn again only when what they say changed.
function renderQueue(now, state) {
  const name = capitalize(agentName());
  const line = agentStatus?.now;
  const making = state.state === 'making' ? agentStatus.making : null;
  const open = openNotes();
  const noteRow = function noteRow(item) {
    return { what: noteWhat(item.send, item.ref), about: 'Sent ' + clockTime(item.send.at) + (item.send.via === 'orca' ? ' to ' + (item.send.to || name) + ' in Orca' : ''), state: item.standing.state, chip: chipWords(item.standing) };
  };
  const nowRows = [];
  if (making) nowRows.push({ what: 'Making ' + placeName(making.round + '.html') + makingWords(making), about: 'Since ' + clockTime(making.started) + ' · ' + agoWords(now - making.started), state: 'making' });
  else if (line && (state.state === 'working' || state.state === 'quiet')) nowRows.push({ what: capitalize(line.text), about: 'Since ' + clockTime(line.since) + ' · updated ' + agoWords(now - line.at) + ' ago', state: state.state });
  else nowRows.push({ what: state.text.replace(/\.$/, ''), state: state.state });
  nowRows.push(...open.filter(isHeld).map(noteRow));
  const waiting = open.filter(function isWaiting(item) { return !isHeld(item); }).map(noteRow);
  const jobs = runningJobs(now).map(function jobRow(job) {
    return { what: jobName(job), about: job.text + ' · ' + agoWords(now - job.started), state: 'running', chip: 'Running' };
  });
  const done = [];
  for (const send of agentStatus?.sends ?? []) {
    for (const ref of send.notes) {
      const standing = noteStanding({ sent: true, send: send.id, ref });
      if (!['round', 'answered', 'not-done'].includes(standing.state)) continue;
      const at = send.answers?.[ref]?.at ?? send.builtAt ?? send.at;
      if (now - at > RECENT_MS) continue;
      const round = standing.state === 'round' && standing.round + '.html' !== HERE ? standing.round + '.html' : null;
      done.push({ at, what: noteWhat(send, ref), about: standing.text ? (standing.state === 'answered' ? name + ': ' : 'Why: ') + standing.text : '', state: standing.state, chip: chipWords(standing), action: round ? { label: 'Open ' + placeName(round), run: function openRound() { goToRound(round); } } : null });
    }
  }
  for (const job of agentStatus?.jobs ?? []) {
    const lost = job.state === 'running' && now - job.at >= JOB_LOST_MS;
    if (job.state === 'running' && !lost) continue;
    const failed = lost || job.state === 'failed';
    done.push({ at: job.ended ?? job.at, what: jobName(job), about: (lost ? 'No word from the studio since ' + clockTime(job.at) : failed ? job.text || 'It didn\'t work' : 'Made at ' + clockTime(job.ended)), state: failed ? 'failed' : 'made', chip: failed ? 'Failed' : 'Made' });
  }
  done.sort(function newestFirst(a, b) { return b.at - a.at; });
  const recent = done.slice(0, RECENT_ROWS);
  const foot = !statusReadAt ? 'This page can\'t read what your agent is doing. Open it from the studio server to see it live.' : followsLive(now) ? '' : 'Not live: this page last heard at ' + clockTime(statusReadAt) + '. Reload it to see the latest.';
  const signature = JSON.stringify([nowRows, waiting, jobs, recent.map(function plainRow(row) { return [row.what, row.about, row.chip, row.action?.label]; }), foot]);
  if (signature === shownQueue) return;
  shownQueue = signature;
  document.getElementById('queue-now').replaceChildren(...nowRows.map(queueRow));
  const queued = [...waiting, ...jobs];
  document.getElementById('queue-waiting').replaceChildren(...queued.map(queueRow));
  document.getElementById('queue-waiting-empty').hidden = queued.length > 0;
  document.getElementById('queue-done').replaceChildren(...recent.map(queueRow));
  document.getElementById('queue-done-empty').hidden = recent.length > 0;
  const footLine = document.getElementById('queue-foot');
  footLine.hidden = !foot;
  footLine.textContent = foot;
}

document.getElementById('agent-line').addEventListener('click', function onAgentLine() { setQueueOpen(!queueOpen); });
document.getElementById('queue-close').addEventListener('click', function onQueueClose() { setQueueOpen(false); });
document.getElementById('queue-scrim').addEventListener('click', function onQueueScrim() { setQueueOpen(false); });
// Esc closes the queue before anything else it would close.
document.addEventListener('keydown', function onQueueKey(event) {
  if (event.key !== 'Escape' || !queueOpen) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  setQueueOpen(false);
  document.getElementById('agent-line').focus();
}, true);
document.addEventListener('pointerdown', function onOutside(event) {
  if (queueOpen && !document.getElementById('agent-bar').contains(event.target)) setQueueOpen(false);
});
