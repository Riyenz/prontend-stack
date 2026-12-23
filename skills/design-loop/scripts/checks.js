// The safe zones and the round's checks, added after beats.js in a storyboard round. Safe zones (key
// O, or its button under the frame) draw over the frame where TikTok's and Reels' buttons and text
// cover it, from BOARD.safe: a soft tint and a thin line, each zone's name only on hover or focus, and
// on a 9:16 frame the centre line. A text a check finds in a zone, or off the centre, is outlined. The
// round's checks, from the storyboard's checks.mjs at build, count in the step bar's sentence, « 2
// things to check », which opens their list: each names its shot and opens it on a click. What the check of
// the finished film found (film.js) is in the same list, with its moment, a still and who mends it, free or
// for how much, and a press goes to that moment of the film.

const SAFE_KEY = 'prontend-studio:safe-zones';
let safeShown = false;
try { safeShown = localStorage.getItem(SAFE_KEY) === 'on'; }
catch {}
const safeLayer = element('div', 'safe-layer');
safeLayer.hidden = true;
safeLayer.setAttribute('aria-label', 'Safe zones');
deviceWrap.append(safeLayer);

// The checks of the board on screen and of its film, open ones first, each { id, name, label, n, text,
// kept, zones, box }, and for the film's { film, at, still, fix } too.
function boardChecks() {
  const checks = [...filmChecks(currentBoard()), ...(currentBoard().checks ?? [])];
  return checks.filter(function isOpen(check) { return !check.kept; }).concat(checks.filter(function isKept(check) { return check.kept; }));
}

function openChecks() {
  return boardChecks().filter(function isOpen(check) { return !check.kept; });
}

function setSafeShown(shown) {
  safeShown = shown;
  try { localStorage.setItem(SAFE_KEY, shown ? 'on' : 'off'); }
  catch {}
  if (shown && !frameOnScreen()) setView('board');
  renderSafe();
  renderTimeline();
}

function renderSafe() {
  const safe = BOARD.safe;
  safeLayer.hidden = !safeShown || !safe || !frameOnScreen() || BOARD.stage === 'concepts';
  if (safeLayer.hidden) return safeLayer.replaceChildren();
  const shot = currentShot();
  const checks = openChecks().filter(function onShot(check) { return shot && check.label === shot.label && check.box; });
  const hit = new Set(checks.flatMap(function zonesOf(check) { return check.zones ?? []; }));
  const parts = safe.zones.map(function zoneOf(zone) {
    const box = element('div', 'safe-zone');
    place(box, zone);
    box.dataset.zone = zone.id;
    box.dataset.hit = String(hit.has(zone.id));
    box.tabIndex = 0;
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', zone.name);
    box.append(element('span', 'safe-label', zone.name));
    return box;
  });
  if (safe.centre !== null) {
    const centre = element('div', 'safe-centre');
    centre.style.left = safe.centre + '%';
    centre.setAttribute('aria-hidden', 'true');
    parts.push(centre);
  }
  for (const check of checks) {
    const text = element('div', 'safe-text');
    place(text, check.box);
    text.title = check.text;
    parts.push(text);
  }
  safeLayer.replaceChildren(...parts);
}

function place(node, box) {
  node.style.left = box.x + '%';
  node.style.top = box.y + '%';
  node.style.width = box.w + '%';
  node.style.height = box.h + '%';
}

// The Safe zones button, in the timeline's head beside Sound.
const SAFE_ICON = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.25" y="1.75" width="11.5" height="12.5" rx="1.5"/><path d="M4.75 4.25h6.5v6h-6.5z" stroke-dasharray="1.5 1.5"/></svg>';

function safeButton() {
  const button = playSwitch('board-safe', 'Safe zones', SAFE_ICON, safeShown, (safeShown ? 'Hide' : 'Show') + ' the safe zones, key O: ' + (BOARD.safe?.reel ? 'where TikTok\'s and Reels\' buttons and text cover the frame, and its centre line' : 'the side margins, where text stays off the frame\'s edges'));
  button.id = 'board-safe';
  button.addEventListener('click', function onSafe() {
    setTransportMenu(false);
    setSafeShown(!safeShown);
  });
  return button;
}

// ---- The checks: a count in the step bar's sentence, which opens the list under it.

const checksButton = element('button', 'text-button step-checks');
checksButton.type = 'button';
checksButton.id = 'step-checks';
checksButton.setAttribute('aria-haspopup', 'dialog');
checksButton.setAttribute('aria-controls', 'checks-panel');
document.getElementById('step-now').after(checksButton);
const checksPanel = element('section', 'checks-panel');
checksPanel.id = 'checks-panel';
checksPanel.hidden = true;
checksPanel.setAttribute('role', 'dialog');
checksPanel.setAttribute('aria-label', 'Things to check');
document.getElementById('step-strip').after(checksPanel);

function checksWords(count) {
  return count === 1 ? '1 thing to check' : count + ' things to check';
}

function renderChecks() {
  const all = boardChecks();
  const open = openChecks().length;
  checksButton.hidden = !all.length || BOARD.stage === 'concepts';
  checksButton.dataset.open = String(open > 0);
  checksButton.textContent = open ? checksWords(open) : all.length === 1 ? '1 check kept' : all.length + ' checks kept';
  checksButton.setAttribute('aria-expanded', String(!checksPanel.hidden));
  if (!checksPanel.hidden) fillChecks();
  renderSafe();
}

function fillChecks() {
  const all = boardChecks();
  const open = all.filter(function isOpen(check) { return !check.kept; });
  const head = element('div', 'checks-head');
  head.append(element('h2', 'checks-title', open.length ? checksWords(open.length) : 'Nothing to check'));
  const close = element('button', 'icon-button checks-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  close.addEventListener('click', function onClose() { setChecksOpen(false); });
  head.append(close);
  const list = element('ol', 'checks-list');
  for (const check of all) list.append(checkRow(check));
  checksPanel.replaceChildren(head, list);
}

// A check's row: its shot, its name and what it found, or why it stays; a click opens the shot.
function checkRow(check) {
  const item = element('li', 'checks-item');
  item.dataset.kept = String(Boolean(check.kept));
  const button = element('button', 'checks-open');
  button.type = 'button';
  const shot = BOARD.shots[check.label];
  button.append(element('span', 'checks-where', 'Shot ' + check.n + (shot ? ' · ' + (shot.beat || pretty(shot.id)) : '') + (check.film ? ' · ' + filmClock(check.at) : '')), element('strong', 'checks-name', check.name), element('span', 'checks-text', check.text));
  if (check.film) {
    button.dataset.film = 'true';
    const still = element('img', 'checks-still');
    still.src = check.still;
    still.alt = '';
    button.prepend(still);
    if (!check.kept) button.append(element('span', 'checks-fix', check.fix.by === 'owner' ? check.fix.text : 'Your agent can fix this for free.'));
  }
  if (check.kept) button.append(element('span', 'checks-kept', 'Kept: ' + check.kept));
  button.addEventListener('click', function onOpen() { openCheck(check); });
  item.append(button);
  return item;
}

function openCheck(check) {
  setChecksOpen(false);
  stopPlaying();
  if (check.film) return showFilmAt(check);
  if (check.label !== currentLabel()) showShot(check.label);
  if (check.box && !safeShown) setSafeShown(true);
  else if (check.box && boardView !== 'board') setView('board');
  else if (!check.box && boardView === 'make') setView('board');
  renderSafe();
}

// The list opens under the step bar, its title taking the focus so Tab reaches the checks.
function setChecksOpen(open) {
  checksPanel.hidden = !open;
  checksButton.setAttribute('aria-expanded', String(open));
  if (!open) return;
  if (!phoneLayout()) checksPanel.style.top = Math.round(document.getElementById('step-strip').getBoundingClientRect().bottom + 6) + 'px';
  fillChecks();
  const title = checksPanel.querySelector('.checks-title');
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}

checksButton.addEventListener('click', function onChecks() { setChecksOpen(checksPanel.hidden); });
document.addEventListener('pointerdown', function onOutsideChecks(event) {
  if (!checksPanel.hidden && !event.target.closest('#checks-panel, #step-checks')) setChecksOpen(false);
});
window.addEventListener('keydown', function onChecksEscape(event) {
  if (event.key !== 'Escape' || checksPanel.hidden) return;
  setChecksOpen(false);
  checksButton.focus();
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);

// O shows or hides the safe zones, ahead of the studio's keys.
window.addEventListener('keydown', function onSafeKey(event) {
  if (String(event.key).toLowerCase() !== 'o' || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  if (event.target.closest?.('input, textarea, select, [contenteditable="true"]') || !noteBox.hidden || editor || BOARD.stage === 'concepts') return;
  setSafeShown(!safeShown);
  event.preventDefault();
});
helpList.append(element('dt'), element('dd', '', 'Safe zones over the frame: where the apps\' buttons and text cover it'));
helpList.lastElementChild.previousElementSibling.append(element('kbd', '', 'O'));
