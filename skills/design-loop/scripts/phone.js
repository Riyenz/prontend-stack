// Prontend Studio on a phone, below 700 px wide, with phone.css: the step bar folded to one line under
// the top bar, "Step 3 of 5 · Board", which opens the steps and what to do now, or in a storyboard, whose
// top bar tabs are the steps, board.js's one line of what to do now; the bar at the foot with
// Notes and its count, Image, Send notes while there is something new to send, and the step's primary,
// drawn by renderStep; Notes and the Image panel as bottom sheets, closed by a drag down or a tap outside;
// the ⋯ menu with Download or the devices; a swipe on the canvas to the next or previous variant; a note as a
// sheet over the keyboard; and the copy sheet's Copy button. It runs after viewer.js and uses its
// functions and state. Keys work as on a desktop.
const moreMenu = document.getElementById('more-menu');
const moreButton = document.getElementById('more-button');
const copyWhy = document.getElementById('copy-why');
const DESKTOP_COPY_WHY = copyWhy.textContent;
// A swipe: at least this far across, and twice as far across as down.
const SWIPE_MIN = 56;
// A sheet dragged down this far, or flicked, closes.
const DRAG_CLOSE = 80;

function renderPhoneBar() {
  const sheet = openSheet();
  document.getElementById('bar-notes').setAttribute('aria-expanded', String(sheet === 'notes'));
  const image = document.getElementById('bar-image');
  image.hidden = !WORDS.panel;
  image.querySelector('.label').textContent = WORDS.panel ?? '';
  image.setAttribute('aria-expanded', String(sheet === 'image'));
  // Send notes only while there is something new to send: the others widen.
  const name = sendName(outgoing(false), true);
  const send = document.getElementById('bar-send');
  send.hidden = !name;
  document.getElementById('bar-send-label').textContent = name ?? 'Send notes';
  send.title = sendButton.title;
  document.getElementById('bar-count').textContent = unsentCount() || '';
}

// The step line opens the steps and what to do now under it, over a scrim; a tap outside, the line
// again or Esc folds them.
function setStepOpen(open) {
  document.getElementById('step-strip').dataset.open = String(open);
  document.getElementById('step-toggle').setAttribute('aria-expanded', String(open));
  document.body.dataset.stepOpen = String(open);
}

function toggleSheet(name) {
  setSheet(openSheet() === name ? null : name);
}

// The menu under ⋯: Download in a blockout or storyboard, the devices in a UI round; a storyboard's
// done steps with no tab and light or dark, from board.js.
function setMoreMenu(open) {
  if (open) {
    setRoundMenu(false, false);
    for (const row of moreMenu.querySelectorAll('[data-device]')) row.setAttribute('aria-pressed', String(row.dataset.device === document.body.dataset.device));
  }
  moreMenu.hidden = !open;
  moreButton.setAttribute('aria-expanded', String(open));
}

// The sheet follows the finger down from its handle or head; let go far enough, or with a flick, and it closes.
function startDrag(event) {
  if (!phoneLayout() || event.button > 0 || event.target.closest('button')) return;
  const handle = event.currentTarget;
  const sheet = handle.closest('.panel');
  const from = { y: event.clientY, at: performance.now() };
  let down = 0;
  sheet.style.transition = 'none';
  handle.setPointerCapture?.(event.pointerId);
  const move = function onDragMove(moved) {
    down = Math.max(0, moved.clientY - from.y);
    sheet.style.setProperty('--drag', down + 'px');
  };
  const end = function onDragEnd() {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', end);
    handle.removeEventListener('pointercancel', end);
    sheet.style.transition = '';
    sheet.style.removeProperty('--drag');
    const speed = down / Math.max(1, performance.now() - from.at);
    if (down > DRAG_CLOSE || (down > 24 && speed > 0.5)) setSheet(null);
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}

// A swipe across the canvas shows the next variant to the left, the previous to the right. Points come
// in page pixels: a touch in the screen's frame is scaled down with it.
let swipeFrom = null;

function swipeStart(event, scale) {
  swipeFrom = phoneLayout() && event.touches.length === 1 ? { x: event.touches[0].clientX * scale, y: event.touches[0].clientY * scale } : null;
}

function swipeEnd(event, scale) {
  if (!swipeFrom || event.touches.length) return;
  const across = event.changedTouches[0].clientX * scale - swipeFrom.x;
  const down = event.changedTouches[0].clientY * scale - swipeFrom.y;
  swipeFrom = null;
  if (editor || Math.abs(across) < SWIPE_MIN || Math.abs(across) < 2 * Math.abs(down)) return;
  const next = currentGroup + (across < 0 ? 1 : -1);
  // In Improve mode Now comes before the first variant.
  if (typeof nowShown !== 'undefined' && nowShown) {
    if (across < 0) showVariant(currentGroup);
  }
  else if (groups[next]) showVariant(next);
  else if (next < 0 && IMPROVE && hasNowTab()) showNow(Math.max(0, nowIndexFor(currentLabel())));
}

function frameScale() {
  return frame.getBoundingClientRect().width / (frame.offsetWidth || 1);
}

// The variant on screen keeps its tab in view in the strip.
function revealTab() {
  const tab = variantBar.querySelector('[data-index][aria-pressed="true"]');
  if (!tab || !phoneLayout()) return;
  const [inner, outer] = [tab.getBoundingClientRect(), variantBar.getBoundingClientRect()];
  if (inner.left < outer.left) variantBar.scrollLeft -= outer.left - inner.left + 8;
  else if (inner.right > outer.right) variantBar.scrollLeft += inner.right - outer.right + 8;
}

// The keyboard covers the foot of the screen; the note sheet sits above it.
function placeAboveKeyboard() {
  const view = window.visualViewport;
  const covered = view ? Math.max(0, Math.round(innerHeight - view.height - view.offsetTop)) : 0;
  document.body.style.setProperty('--keyboard', covered + 'px');
}

// Copy, in the copy sheet: the old copy command first, while the tap still counts, then the clipboard.
async function copyFromSheet() {
  copyText.focus();
  copyText.select();
  copyText.setSelectionRange(0, copyText.value.length);
  let copied = false;
  try { copied = document.execCommand('copy'); }
  catch {}
  if (!copied) {
    try {
      await navigator.clipboard.writeText(copyText.value);
      copied = true;
    }
    catch {}
  }
  showToast(copied ? 'Copied. Paste it into your agent.' : 'The phone blocked the copy. The text is selected: copy it from there.');
}

document.getElementById('annotate-text').textContent = annotateHint();
document.getElementById('annotate-done').addEventListener('click', function onAnnotateDone() { setAnnotating(false); });
document.getElementById('bar-notes').addEventListener('click', function onBarNotes() { toggleSheet('notes'); });
document.getElementById('bar-image').addEventListener('click', function onBarImage() { setImagePanel(!imagePanelShown(), true); });
document.getElementById('bar-action').addEventListener('click', onStepPrimary);
document.getElementById('step-toggle').addEventListener('click', function onStepToggle() { setStepOpen(document.getElementById('step-strip').dataset.open !== 'true'); });
document.getElementById('step-scrim').addEventListener('click', function onStepScrim() { setStepOpen(false); });
document.getElementById('bar-send').addEventListener('click', function onBarSend() { sendNotes(false); });
document.getElementById('sheet-scrim').addEventListener('click', function onScrim() { setSheet(null); });
for (const handle of document.querySelectorAll('.sheet-handle, .image-panel .panel-head')) handle.addEventListener('pointerdown', startDrag);
moreButton.addEventListener('click', function onMore() { setMoreMenu(moreMenu.hidden); });
document.getElementById('more-download').addEventListener('click', function onMoreDownload() {
  setMoreMenu(false);
  downloadImage(false);
});
document.getElementById('more-labels').addEventListener('click', function onMoreLabels() {
  setMoreMenu(false);
  downloadImage(true);
});
for (const row of moreMenu.querySelectorAll('[data-device]')) {
  row.addEventListener('click', function onMoreDevice() {
    setMoreMenu(false);
    setDevice(row.dataset.device);
  });
}
document.addEventListener('pointerdown', function onOutsideMore(event) {
  if (!moreMenu.hidden && !event.target.closest('.more-switcher')) setMoreMenu(false);
});
window.addEventListener('keydown', function onStepEscape(event) {
  if (event.key !== 'Escape' || document.body.dataset.stepOpen !== 'true') return;
  event.preventDefault();
  event.stopImmediatePropagation();
  setStepOpen(false);
  document.getElementById('step-toggle').focus();
}, true);
window.addEventListener('keydown', function onMoreEscape(event) {
  if (event.key !== 'Escape' || moreMenu.hidden) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  setMoreMenu(false);
  moreButton.focus();
}, true);
document.getElementById('copy-button').addEventListener('click', copyFromSheet);
stage.addEventListener('touchstart', function onStageTouch(event) { swipeStart(event, 1); }, { passive: true });
stage.addEventListener('touchend', function onStageTouchEnd(event) { swipeEnd(event, 1); }, { passive: true });
frame.addEventListener('load', function onPhoneFrame() {
  try {
    const screenWindow = frame.contentWindow;
    screenWindow.addEventListener('touchstart', function onScreenTouch(event) { swipeStart(event, frameScale()); }, { passive: true });
    screenWindow.addEventListener('touchend', function onScreenTouchEnd(event) { swipeEnd(event, frameScale()); }, { passive: true });
    screenWindow.addEventListener('pointerdown', function onScreenDown() { setMoreMenu(false); });
  }
  catch {}
});
document.addEventListener('studio:sheet', function onSheet() {
  setMoreMenu(false);
  if (!openSheet() && document.querySelector('.panel:focus-within')) document.activeElement.blur();
  renderPhoneBar();
});
document.addEventListener('studio:send', renderPhoneBar);
document.addEventListener('studio:pick', renderPhoneBar);
document.addEventListener('studio:show', function onPhoneShow() {
  renderPhoneBar();
  revealTab();
});
// Notes copied because no bot is set to get them in Orca: the sheet says so, and how to set one; or
// because the bot's Orca link didn't wake it: the sheet says why.
document.addEventListener('studio:copy', function onCopyShown(event) {
  const how = phoneLayout() ? 'Copy the text, then paste it into your coding agent.' : DESKTOP_COPY_WHY;
  copyWhy.textContent = event.detail?.orcaUnset ? 'No Orca bot is set to get this lab\'s notes yet. ' + how + ' ' + SET_ORCA_BOT : event.detail?.why ? event.detail.why + '. ' + how : how;
});
// Crossing 700 px swaps the layouts: no sheet or menu stays open, none slides, and the screen fits again.
PHONE.addEventListener('change', function onLayout() {
  delete document.body.dataset.sheet;
  renderPhoneBar();
  setMoreMenu(false);
  setStepOpen(false);
  renderNotes();
  document.getElementById('annotate-text').textContent = annotateHint();
  placeNoteBox();
});
window.visualViewport?.addEventListener('resize', placeAboveKeyboard);
window.visualViewport?.addEventListener('scroll', placeAboveKeyboard);
placeAboveKeyboard();
renderPhoneBar();
