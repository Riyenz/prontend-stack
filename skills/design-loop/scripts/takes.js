// Every try at a picture, a clip, the voice-over or the music, failed ones too, added before make.js in
// a storyboard round. A Make view cell with tries shows "3 takes · $0.84", and Sound & voice's cards the
// voice-over's and the music's, each opening their list: a try a row, with its model, what it cost, how long it
// is, how long it took to make, when, and what it made, or why it failed in plain words, its prompt
// folded under it. From BOARD.shots[label].attempts, each board's attempts and BOARD.music.attempts,
// which media.mjs reads.

const TAKE_KINDS = { picture: 'Picture', clip: 'Clip', voice: 'Voice-over', music: 'Music' };

const takesPanel = element('section', 'checks-panel takes-panel');
takesPanel.id = 'takes-panel';
takesPanel.hidden = true;
takesPanel.setAttribute('role', 'dialog');
document.getElementById('step-strip').after(takesPanel);
let takesOpener = null;

// A shot's tries at a picture or clip, or with no shot the board's takes of its voice-over or the
// film's of its music.
function triesOf(shot, kind) {
  if (kind === 'music') return BOARD.music.attempts;
  return kind === 'voice' ? currentBoard().attempts ?? [] : shot?.attempts?.[kind] ?? [];
}

function triesWords(tries) {
  const cost = tries.reduce(function add(total, attempt) { return total + attempt.cost; }, 0);
  return tries.length + (tries.length === 1 ? ' take' : ' takes') + (cost > 0 ? ' · ' + money(cost) : '');
}

// "3 takes · $0.84", which opens the list; nothing when there is no try yet.
function takesButton(shot, kind) {
  const tries = triesOf(shot, kind);
  if (!tries.length) return null;
  const button = element('button', 'text-button takes-open', triesWords(tries));
  button.type = 'button';
  button.dataset.focus = (shot ? shot.label : 'board') + ' ' + kind + ' takes';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', 'takes-panel');
  const failed = tries.filter(function isFailed(attempt) { return attempt.error; }).length;
  button.title = (kind === 'music' ? 'Every take of the music' : 'Every ' + TAKE_KINDS[kind].toLowerCase()) + ' made' + (shot ? ' for shot ' + shot.n : '') + (failed ? ', ' + failed + ' failed' : '') + ', with what each cost';
  button.addEventListener('click', function onTakes() { openTakes(shot, kind, button); });
  return button;
}

function openTakes(shot, kind, opener) {
  const tries = triesOf(shot, kind);
  takesOpener = opener;
  const head = element('div', 'checks-head');
  const title = element('h2', 'checks-title', (shot ? 'Shot ' + shot.n + ' · ' : '') + TAKE_KINDS[kind] + ' · ' + triesWords(tries));
  title.tabIndex = -1;
  const close = element('button', 'icon-button checks-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  close.addEventListener('click', function onClose() { closeTakes(); });
  head.append(title, close);
  const list = element('ol', 'takes-list');
  for (const attempt of tries) list.append(tryRow(attempt, shot));
  takesPanel.setAttribute('aria-label', title.textContent);
  takesPanel.replaceChildren(head, list);
  takesPanel.hidden = false;
  if (!phoneLayout()) takesPanel.style.top = Math.round(document.getElementById('step-strip').getBoundingClientRect().bottom + 6) + 'px';
  title.focus({ preventScroll: true });
}

function closeTakes() {
  if (takesPanel.hidden) return;
  for (const media of takesPanel.querySelectorAll('audio, video')) media.pause();
  takesPanel.hidden = true;
  if (takesOpener?.isConnected) takesOpener.focus();
  takesOpener = null;
}

// A try: its name and state, the clip the film plays marked Chosen, then model · length · time to make ·
// price · when, then what it made or its error, then its prompt, folded.
function tryRow(attempt, shot) {
  const item = element('li', 'takes-item');
  item.dataset.failed = String(Boolean(attempt.error));
  const top = element('div', 'takes-top');
  top.append(element('strong', 'takes-name', attempt.name));
  if (attempt.error) {
    const pill = element('span', 'board-step-state make-pill', 'Failed');
    pill.dataset.tone = 'error';
    top.append(pill);
  }
  else if (attempt.kind === 'clip' && attempt.files.includes(shot?.clipChosen)) {
    const pill = element('span', 'board-step-state make-pill', 'Chosen ✓');
    pill.dataset.tone = 'ok';
    top.append(pill);
  }
  // A try that failed before it made anything costs nothing, and shows no price.
  const price = !attempt.cost && (attempt.error || attempt.own) ? null : (attempt.reported ? '' : 'about ') + money(attempt.cost);
  const facts = [attempt.model, attempt.seconds ? boardSeconds(attempt.seconds) + ' long' : null, attempt.took ? 'took ' + boardSeconds(attempt.took) : null, price, whenWords(attempt.created)].filter(Boolean);
  item.append(top, element('p', 'takes-facts', facts.join(' · ')));
  if (attempt.error) item.append(element('p', 'takes-error', attempt.error));
  else if (attempt.kind === 'picture') {
    const image = element('img', 'takes-picture');
    image.src = attempt.src;
    image.alt = attempt.name;
    image.loading = 'lazy';
    item.append(image);
  }
  else {
    const media = element(attempt.kind === 'clip' ? 'video' : 'audio', 'takes-media');
    media.controls = true;
    media.preload = 'none';
    media.src = attempt.src;
    media.setAttribute('aria-label', 'Play ' + attempt.name);
    item.append(media);
  }
  if (attempt.prompt) {
    const prompt = element('details', 'takes-prompt');
    prompt.append(element('summary', '', attempt.kind === 'voice' ? 'What it read' : 'Prompt'), element('p', '', attempt.prompt));
    item.append(prompt);
  }
  return item;
}

// "7 Dec 14:02", when a try was made.
function whenWords(created) {
  const date = new Date(created);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' ' + date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

document.addEventListener('pointerdown', function onOutsideTakes(event) {
  if (!takesPanel.hidden && !event.target.closest('#takes-panel, .takes-open')) closeTakes();
});
window.addEventListener('keydown', function onTakesEscape(event) {
  if (event.key !== 'Escape' || takesPanel.hidden) return;
  closeTakes();
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
