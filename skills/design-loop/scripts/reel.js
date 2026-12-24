// « From a video », the second tab of a storyboard's Idea step, added after board.js on the concepts
// page: a place to paste a link or drop a video the user likes, how far its study is, then what was
// learned, a strip of stills with the parts under it, what the ideas keep, each line to turn off, and
// what they change. The step's primary there is Make 3 ideas like this, which sends the agent the lines
// still on. The studio server studies the video (reel-route.mjs) and the agent writes what it learned;
// this page asks how it stands, so a phone and the Mac show the same. A page with no ideas yet
// (BOARD.reelOnly) has this view alone. Under the Ideas tab a line says what each idea kept.

const REEL_KEY = 'prontend-studio:reel:' + FOLDER;
const REEL_ASK_MS = 1500;
const REEL_LEARN_MS = 5000;
// The reel the ideas start from, as the server last said, else as the page was built with it.
let reel = BOARD.reel;
// What this browser is doing: { sending, stop } while a video goes to the Mac, sending 0 to 1.
let reelUpload = null;
let reelProblem = null;
let reelLink = '';
// The user asked for another video while one is shown.
let reelAnother = false;
let reelAsking = false;
let reelDrawn = '';

// By reel, the lines turned off and the ideas on the page when its ask went, kept in this browser.
function reelChoice() {
  try { return { off: [], sent: null, ...JSON.parse(localStorage.getItem(REEL_KEY) ?? '{}')[reel.id] }; }
  catch { return { off: [], sent: null }; }
}

function keepReelChoice(change) {
  try {
    const all = JSON.parse(localStorage.getItem(REEL_KEY) ?? '{}');
    localStorage.setItem(REEL_KEY, JSON.stringify({ ...all, [reel.id]: { ...reelChoice(), ...change } }));
  }
  catch {}
}

// The ideas on this page, to tell when the agent made others.
const ideasHere = function ideasHere() { return JSON.stringify(BOARD.boards.map(function idea(board) { return [board.variant, board.labels, board.like]; })); };

function reelSent() {
  return Boolean(reel?.learned) && reelChoice().sent === ideasHere();
}

function reelState() {
  if (reelUpload) return 'sending';
  if (reel?.state === 'working') return 'working';
  if (reelAnother || !reel || reel.state !== 'studied') return 'empty';
  return reel.learned ? 'learned' : 'studied';
}

// ---- The two tabs, and what an idea kept.

const reelView = element('section', 'reel-view');
reelView.id = 'reel-view';
reelView.setAttribute('aria-label', 'From a video you like');
centre.insertBefore(reelView, timeline);
const ideaTabs = element('div', 'segmented idea-tabs');
ideaTabs.setAttribute('role', 'group');
ideaTabs.setAttribute('aria-label', 'Ideas');
document.body.dataset.reelOnly = String(BOARD.reelOnly);
for (const [view, name] of [['board', 'Ideas'], ['reel', 'From a video you like']]) {
  const tab = element('button', '', name);
  tab.type = 'button';
  tab.dataset.ideaView = view;
  tab.addEventListener('click', function onIdeaTab() { setView(view); });
  ideaTabs.append(tab);
}
const keptLine = element('p', 'idea-kept');
const ideaStrip = document.querySelector('.variant-strip');
ideaStrip.classList.add('idea-strip');
ideaStrip.prepend(ideaTabs);
ideaStrip.append(keptLine);

function renderIdeaTabs() {
  for (const tab of ideaTabs.children) tab.setAttribute('aria-pressed', String((boardView === 'reel') === (tab.dataset.ideaView === 'reel')));
  const like = currentBoard().like;
  keptLine.hidden = !like;
  if (like) keptLine.replaceChildren(element('strong', '', 'Kept from the video'), ' ' + like.kept.join(' · '));
}
document.addEventListener('studio:show', renderIdeaTabs);

// ---- Talking to the studio.

async function askReel(body) {
  const response = await studioFetch('/reel', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) });
  return response.json();
}

// Takes what the server says of the newest reel. A look that crossed a press is dropped.
function takeReel(next) {
  // Another video that could not be studied: back to the place for a video, which says why.
  if (reel?.state === 'working' && next?.failed) {
    reelAnother = true;
    reelProblem = next.failed;
  }
  reel = next;
  renderReelView();
}

async function startReel(body) {
  reelProblem = null;
  reelAsking = true;
  renderReelView();
  try {
    const answer = await askReel(body);
    if (answer.error) reelProblem = answer.error;
    else {
      reelAnother = false;
      reelLink = '';
      takeReel(answer.reel);
    }
  }
  catch { reelProblem = 'Couldn\'t reach the studio on ' + studioPlace() + '. Try again in a moment.'; }
  reelAsking = false;
  renderReelView();
}

async function studyLink() {
  const link = reelLink.trim();
  if (!link || reelAsking) return;
  if (studioKnown()) {
    startReel({ link });
    return;
  }
  // No studio on this Mac: the agent studies it.
  const lines = messageHead('A video to start from, from the storyboard studio.');
  lines.push('Link: ' + link, '', 'Next: use the storyboard skill, Start from a video the user likes: study this link with reel.mjs, write what you learned, then build and check concepts again, and stop there. The user first picks what to keep.');
  await deliver(lines.join('\n') + '\n', 'the link', '', { send: markSent({ pins: [], general: null, pick: null }), next: 'concepts.html' });
}

async function studyFile(file) {
  if (!file || reelUpload || reelAsking) return;
  if (!studioKnown()) {
    reelProblem = 'A video goes through the studio, and it isn\'t running on this Mac. Ask your agent to start it.';
    renderReelView();
    return;
  }
  const stop = new AbortController();
  reelProblem = null;
  reelUpload = { sending: 0, stop };
  document.body.dataset.uploading = 'true';
  renderReelView();
  const sent = await uploadFile(file, { signal: stop.signal, onProgress: function onSending(part) {
    reelUpload.sending = part;
    moveSending();
  } });
  reelUpload = null;
  delete document.body.dataset.uploading;
  if (sent.id) await startReel({ upload: sent.id });
  else {
    reelProblem = sent.error ?? null;
    renderReelView();
  }
  followPendingRound();
}

async function stopReel() {
  if (reelUpload) {
    reelUpload.stop.abort();
    return;
  }
  try { takeReel((await askReel({ stop: true })).reel); }
  catch { showToast('Couldn\'t reach the studio on ' + studioPlace() + '.'); }
}

// Asks how the study stands while the view is open and there is something to wait for.
async function followReel() {
  const state = reelState();
  const waits = state === 'working' || state === 'studied';
  if (boardView === 'reel' && studioKnown() && !reelAsking && (waits || !followReel.asked) && document.visibilityState === 'visible') {
    try {
      const { reel: next } = await askReel({ look: true });
      followReel.asked = true;
      if (!reelAsking && !reelUpload && JSON.stringify(next) !== JSON.stringify(reel)) takeReel(next);
    }
    catch {}
  }
  setTimeout(followReel, reelState() === 'studied' ? REEL_LEARN_MS : REEL_ASK_MS);
}

// ---- The view.

function renderReelView() {
  if (boardView !== 'reel') return;
  const state = reelState();
  // Nothing new to show leaves what is typed, open and scrolled as it is.
  const now = JSON.stringify([state, reel, reelProblem, reelAsking, reelAnother, agentListening()]);
  if (now === reelDrawn) return;
  reelDrawn = now;
  const focused = reelView.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  const body = element('div', 'reel-body');
  body.dataset.state = state;
  body.append(...{ empty: reelForm, sending: reelWait, working: reelWait, studied: reelStudied, learned: reelLearned }[state]());
  reelView.replaceChildren(body);
  moveSending();
  renderStep();
  if (focused) reelView.querySelector('[data-focus="' + focused + '"]')?.focus({ preventScroll: true });
}

function reelHead(title, line) {
  const head = element('header', 'reel-head');
  const words = element('div');
  words.append(element('h2', 'reel-title', title));
  if (line) words.append(element('p', 'reel-line', line));
  head.append(words);
  return head;
}

function reelForm() {
  const form = element('form', 'reel-form');
  const input = element('input', 'reel-link');
  Object.assign(input, { type: 'text', inputMode: 'url', autocapitalize: 'off', autocomplete: 'off', spellcheck: false, placeholder: 'Paste its link', value: reelLink });
  input.dataset.focus = 'link';
  input.setAttribute('aria-label', 'Link of the video');
  const study = element('button', 'button primary', reelAsking ? 'Starting…' : 'Study it');
  study.disabled = reelAsking || !reelLink.trim();
  input.addEventListener('input', function onLink() {
    reelLink = input.value;
    study.disabled = reelAsking || !reelLink.trim();
  });
  form.addEventListener('submit', function onStudy(event) {
    event.preventDefault();
    studyLink();
  });
  form.append(input, study);
  const drop = element('div', 'reel-drop');
  const pick = element('input');
  Object.assign(pick, { type: 'file', accept: 'video/*,.mov,.mp4,.webm,.mkv', hidden: true });
  pick.addEventListener('change', function onPick() { studyFile(pick.files[0]); });
  const choose = element('button', 'button', 'Choose a video');
  choose.type = 'button';
  choose.dataset.focus = 'choose';
  choose.addEventListener('click', function onChoose() { pick.click(); });
  drop.append(element('span', 'reel-drop-words', 'Or drop the video here'), choose, pick);
  const why = reelProblem ?? (reel?.state === 'failed' ? reel.text : null);
  const problem = why && !reelAsking ? element('p', 'reel-problem', why) : null;
  problem?.setAttribute('role', 'alert');
  const head = reelHead('Start from a video you like', 'You see what makes it work, then get three ideas in that shape for your own product. Its words, footage and music are never used.');
  if (reel?.state === 'studied') head.append(textButton('Back', 'back', function onBack() {
    reelAnother = false;
    reelProblem = null;
    renderReelView();
  }));
  return [head, form, ...(problem ? [problem] : []), drop];
}

function textButton(words, focus, onPress) {
  const button = element('button', 'text-button', words);
  button.type = 'button';
  button.dataset.focus = focus;
  button.addEventListener('click', onPress);
  return button;
}

function reelWait() {
  const row = element('div', 'reel-wait');
  const bar = element('div', 'reel-bar');
  bar.append(element('i'));
  bar.setAttribute('aria-hidden', 'true');
  const line = element('p', 'reel-wait-line', reelUpload ? '' : reel.text + '…');
  line.setAttribute('role', 'status');
  row.append(line, textButton('Stop', 'stop', stopReel), bar);
  return [reelHead(reelUpload ? 'Sending the video to ' + studioPlace() : 'Studying the video', reelUpload ? null : reel.from.name), row];
}

function moveSending() {
  const line = reelView.querySelector('.reel-wait-line');
  if (!reelUpload || !line) return;
  const percent = Math.floor(reelUpload.sending * 100);
  line.textContent = percent + '%';
  Object.assign(reelView.querySelector('.reel-bar i').style, { width: percent + '%', animation: 'none' });
}

// "youtube.com · 24 seconds · a cut about every 2.1 seconds".
function reelFacts() {
  const cuts = reel.pace.cuts ? 'a cut about every ' + secondsWords(reel.pace.shot) : 'no cuts';
  const whole = reel.seconds > reel.studied + 0.5;
  return reel.from.name + ' · ' + (whole ? shotTime(Math.round(reel.seconds)) + ' long, so only the first 3 minutes were studied' : secondsWords(Math.round(reel.seconds))) + ' · ' + cuts;
}

function anotherButton() {
  return textButton('Use another video', 'another', function onAnother() {
    reelAnother = true;
    renderReelView();
    reelView.querySelector('.reel-link').focus();
  });
}

function reelStill(still) {
  const image = element('img', 'reel-still');
  image.src = still.src;
  image.alt = '';
  image.width = reel.size[0];
  image.height = reel.size[1];
  return image;
}

function reelStudied() {
  const strip = element('div', 'reel-strip');
  const shots = element('div', 'reel-stills');
  shots.append(...reel.stills.map(reelStill));
  strip.append(shots);
  const head = reelHead('Studied', reelFacts());
  head.append(anotherButton());
  const wait = element('p', 'reel-next', agentListening() ? capitalize(agentName()) + ' is writing down what makes it work. It shows here.' : capitalize(agentName()) + ' writes down what makes it work once it listens again. It shows here.');
  wait.setAttribute('role', 'status');
  return [head, strip, wait];
}

// The stills of a part: up to 3, spread over it; the nearest one for a part that has none.
function partStills(part) {
  const own = reel.stills.filter(function isIn(still) { return still.at >= part.from && still.at < part.to; });
  if (!own.length) return [reel.stills.reduce(function nearer(a, b) { return Math.abs(b.at - part.from) < Math.abs(a.at - part.from) ? b : a; })];
  return own.length <= 3 ? own : [own[0], own[Math.floor(own.length / 2)], own[own.length - 1]];
}

function reelLearned() {
  const { learned } = reel;
  const head = reelHead('Why it works', learned.why);
  head.firstChild.append(element('p', 'reel-facts', reelFacts()));
  head.append(anotherButton());
  const strip = element('ol', 'reel-strip');
  strip.setAttribute('aria-label', 'The parts of the video');
  strip.tabIndex = 0;
  for (const part of learned.parts) {
    const item = element('li', 'reel-part');
    const stills = element('div', 'reel-stills');
    stills.append(...partStills(part).map(reelStill));
    const name = element('p', 'reel-part-name', part.name);
    name.append(' ', element('span', 'detail', secondsWords(part.to - part.from)));
    item.append(stills, name, element('p', 'reel-part-what', part.what));
    strip.append(item);
  }
  const choices = element('div', 'reel-choices');
  const { off } = reelChoice();
  const keep = element('fieldset', 'reel-keep');
  keep.append(element('legend', 'reel-label', 'What we keep'));
  for (const line of learned.keep) {
    const row = element('label', 'reel-row');
    const box = element('input');
    box.type = 'checkbox';
    box.checked = !off.includes(line);
    box.dataset.focus = 'keep ' + learned.keep.indexOf(line);
    box.addEventListener('change', function onKeep() {
      const others = reelChoice().off.filter(function isOther(item) { return item !== line; });
      keepReelChoice({ off: box.checked ? others : [...others, line], sent: null });
      renderStep();
    });
    row.append(box, element('span', '', line));
    keep.append(row);
  }
  const change = element('div', 'reel-change');
  const list = element('ul');
  list.append(...learned.change.map(function changed(line) { return element('li', '', line); }));
  change.append(element('h3', 'reel-label', 'What we change'), list);
  choices.append(keep, change);
  const more = element('details', 'reel-more');
  const facts = element('dl');
  for (const [name, key] of [['The first 3 seconds', 'opening'], ['Cuts', 'cuts'], ['Words on screen', 'text'], ['Voice and music', 'sound'], ['The end', 'ending']]) facts.append(element('dt', '', name), element('dd', '', learned[key]));
  more.append(element('summary', '', 'How it is made'), facts);
  return [head, strip, choices, more];
}

// A video dropped anywhere on the view while it has a drop place.
for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
  reelView.addEventListener(type, function onDrag(event) {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    // images.js says of a drop on the page that it goes on a note.
    event.stopPropagation();
    const over = reelState() === 'empty' && (type === 'dragover' || type === 'dragenter');
    reelView.dataset.over = String(over);
    if (type === 'drop' && reelState() === 'empty') studyFile(event.dataTransfer.files[0]);
  });
}

// ---- The step bar while this view is open: viewer.js asks both.

function reelSentence() {
  const state = reelState();
  if (state === 'sending') return 'Keep this page open while it sends.';
  if (state === 'working') return 'About a minute. You can close this page.';
  if (state === 'studied') return 'Next, what to keep of it.';
  if (state === 'empty') return 'Paste a link, or drop the video.';
  return reelSent() ? 'Sent. Three ideas in this shape come here.' : 'Untick what you don\'t want kept.';
}

// Make 3 ideas like this, once there is something to keep; null hides the button.
function reelAction() {
  if (reelState() !== 'learned') return null;
  if (reelSent()) return { kind: null, label: 'Sent', short: 'Sent', title: 'Sent to ' + agentName(), key: null, sent: true };
  const none = reelKept().length === 0;
  return { kind: 'reel', label: 'Make 3 ideas like this', short: 'Make 3 ideas', title: none ? 'Keep at least one line first' : 'Your agent makes three ideas in this shape, for your product. It is free', key: null, sent: false, disabled: none };
}

function reelKept() {
  const { off } = reelChoice();
  return reel.learned.keep.filter(function isOn(line) { return !off.includes(line); });
}

async function sendReelIdeas() {
  const kept = reelKept();
  const dropped = reel.learned.keep.filter(function isOff(line) { return !kept.includes(line); });
  const bullets = function bullets(lines) { return lines.map(function bullet(line) { return '- ' + line; }); };
  useTold();
  const lines = messageHead('Ideas from a video, from the storyboard studio.');
  lines.push('Video the user likes: ' + FOLDER + '/reels/' + reel.id, 'Told as: ' + toldNow() + (told.by === 'user' ? ', the user\'s own choice' : ''), '', 'Keep:', ...bullets(kept));
  if (dropped.length) lines.push('', 'Do not keep:', ...bullets(dropped));
  lines.push('', 'Change:', ...bullets(reel.learned.change), '', 'Next: use the storyboard skill, Start from a video the user likes: write 3 new concepts in ' + FOLDER + '/concepts/ in this shape, told as ' + toldKind(toldNow()).a + ', from the brief\'s own product, facts and brand' + (BOARD.reelOnly ? '' : ', after moving the boards there to a concepts-before-<n>/ folder') + '. Give each "like": { "reel": "' + reel.id + '", "kept": [...] }, log it in brief.md, then build and check concepts again.');
  const send = markSent({ pins: [], general: null, pick: null });
  keepReelChoice({ sent: ideasHere() });
  await deliver(lines.join('\n') + '\n', 'your ask for three ideas', '', { send, next: 'concepts.html' });
  reelDrawn = '';
  renderReelView();
}

// ---- Wiring.

// The page opens here when there is something to pick, and moves to the ideas once they are made.
const ideasMade = Boolean(reel) && BOARD.boards.some(function isMade(board) { return board.like?.reel === reel.id; });
if (BOARD.reelOnly || (reel && !ideasMade && !start.get('b') && ['working', 'studied'].includes(reel.state))) boardView = 'reel';
else if (boardView === 'reel' && ideasMade && reel.learned && reelChoice().sent && !reelSent()) boardView = 'board';
followReel();
