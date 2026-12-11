// Improve mode, for a screen that exists: brief.md says Mode: improve. The loop starts from Now, the
// screen as it is in the repo today, rendered once and kept frozen. Its steps are Review, Rounds and Final:
// the Review page, now.html, shows Now live with the agent's numbered review pins, each what is wrong and
// why it matters to the user; the user drops a pin they disagree with, adds their own with C, and Make
// variants, the step's primary, sends the kept pins for round 1. Rethink it asks for 3 concepts instead.
// On every later page Now sits first in the variant bar, as a picture: it can't be marked final, but
// notes go on it. A variant shows « Fixes 1, 2, 4 », the pins it fixes; Compare with now, key N, splits
// the variant on screen against Now at the same screen and device, with a line to drag and what changed
// outlined; on a phone, a press and hold shows Now. Loaded just before viewer.js, whose names its
// functions use once startImprove() runs; viewer.js calls these only when IMPROVE is set.

// nowShown, Now on the canvas in place of the variant, at nowScreen of Now's screens; comparing, Compare
// with now on, with Now's side ending at divider, in percent across; holding, a phone's press on the
// screen that shows Now; focusedPin, the review pin picked in the list, outlined on its own.
let nowShown = false;
let nowScreen = 0;
let comparing = false;
let divider = 50;
let holding = false;
let focusedPin = null;
let reviewDrawn = [];
let compareDrawn = [];

// The design-loop's loop with Review in place of Concepts, and Concepts back once the user asked to
// rethink it. Make variants and Rethink it list the pins they send, under pins.
function improveLoop() {
  const base = LOOPS['design-loop'];
  return {
    steps: IMPROVE.concepts ? ['Review', 'Concepts', 'Rounds', 'Final'] : ['Review', 'Rounds', 'Final'],
    states: {
      review: { step: 'Review', primary: 'variants', now: 'Drop a pin you disagree with or add your own with C, then make variants that fix them.' },
      ...base.states,
    },
    primaries: {
      ...base.primaries,
      variants: { label: 'Make variants', short: 'Make variants', ask: 'Make variants?', next: 'Your agent builds 3 variants, A, B and C, that each fix these pins in a different way, and you move on to Rounds.', verb: 'Make variants', pins: 'Pins to fix', sent: 'Sent · your agent builds 3 variants that fix the kept pins. This tab moves to them.' },
      rethink: { label: 'Rethink it', short: 'Rethink it', ask: 'Rethink it?', next: 'Your agent makes 3 concepts that change the screen more, each fixing these pins, and you move on to Concepts.', verb: 'Rethink it', pins: 'Pins the concepts fix', sent: 'Sent · your agent makes 3 concepts that fix the kept pins. This tab moves to them.' },
    },
  };
}

function isNowLabel(label) {
  return /^Now(?:--|$)/.test(label ?? '');
}

function isReviewPage() {
  return ROUND === 'now';
}

// Now as a variant of its own, from its pictures: { name, screens: [{ label, screen }] }.
function nowGroup() {
  return { name: 'Now', screens: (IMPROVE.now?.labels ?? []).map(function screenOf(label) { return { label, screen: splitLabel(label).screen }; }) };
}

function hasNowTab() {
  return Boolean(NOW_SHOTS) && !isReviewPage() && nowGroup().screens.length > 0;
}

function nowLabel() {
  return nowGroup().screens[nowScreen]?.label;
}

// Now's screen with the same name as a label's, or -1.
function nowIndexFor(label) {
  const screen = splitLabel(label ?? '').screen;
  return nowGroup().screens.findIndex(function isSame(item) { return item.screen === screen; });
}

function nowPicture(label, device) {
  return NOW_SHOTS?.[label]?.[device] ?? null;
}

// Now on the canvas, at one of its screens: the picture over the variant, which stays loaded under it.
function showNow(index) {
  const screens = nowGroup().screens;
  if (!screens[index]) return false;
  closeNote(true);
  if (comparing) comparing = false;
  nowShown = true;
  nowScreen = index;
  document.body.dataset.variant = nowLabel();
  for (const button of variantBar.querySelectorAll('[data-index]')) button.setAttribute('aria-pressed', 'false');
  if (document.body.dataset.screens === 'true') renderScreens();
  renderStep();
  renderPick();
  fit();
  renderPins();
  focusedChange = null;
  renderChanges();
  renderImprove();
  saveState();
  document.dispatchEvent(new CustomEvent('studio:show', { detail: { label: nowLabel() } }));
  return true;
}

// A variant goes on the canvas: show() calls this first, and draws the rest.
function leaveNow() {
  nowShown = false;
  holding = false;
}

// The Now tab, first in the bar, before A, B and C, with key 0. It has no number, so the checks and the
// keys of the variants stay as they were.
function addNowTab() {
  if (!hasNowTab()) return;
  const button = makeTab('Now', '0', function onNowTab() { showNow(Math.max(0, nowIndexFor(currentLabel()))); });
  button.dataset.now = 'true';
  button.title = 'Now, the screen as it is today. Key 0';
  const tab = document.createElement('div');
  tab.className = 'tab now-tab';
  tab.append(button);
  variantBar.prepend(tab);
}

// The view a reload keeps: Now on the canvas, at its screen, and Compare with now.
function improveHash() {
  return (nowShown ? '&o=' + (nowScreen + 1) : '') + (comparing ? '&x=1' : '');
}

function restoreImprove(params) {
  const at = Number(params.get('o'));
  if (at && hasNowTab()) showNow(at - 1);
  else if (params.get('x') === '1' && hasNowTab()) setComparing(true);
}

// The step's action while the Review page has nothing to send, or Now is on the canvas: shown, but it
// only says why it does nothing. null otherwise.
function heldAction() {
  const state = LOOP.states[roundState()];
  if (!state.primary || sentDecision()) return null;
  if (nowShown) {
    const final = state.primary === 'final';
    return { kind: null, label: final ? 'Mark final' : 'Use concept', short: final ? 'Final' : 'Use', title: 'Now is the screen as it is today, so it can\'t be ' + (final ? 'marked final' : 'used') + '. Show a variant first.', key: null, sent: false, disabled: true };
  }
  if (isReviewPage() && !keptNumbers().length) return { kind: null, label: 'Make variants', short: 'Make variants', title: 'Every pin is dropped. Keep one, or add your own with C, to make variants.', key: null, sent: false, disabled: true };
  return null;
}

// Rethink it, beside Make variants on the Review page while nothing went.
function renderImproveStep(action, older) {
  const rethink = document.getElementById('step-rethink');
  rethink.hidden = !isReviewPage() || older || !action?.kind;
  rethink.title = 'Ask for 3 concepts that change the screen more, in place of fixing the pins one by one';
  document.body.dataset.now = nowShown ? 'shown' : 'hidden';
}

// The review pins this page shows: on the Review page the agent's, as the user's own are their notes.
function reviewPins() {
  return IMPROVE.review.pins.filter(function isShown(pin) { return !(isReviewPage() && pin.by); });
}

// Dropped by the user on the Review page, else as review.json says.
function isDropped(pin) {
  const chosen = isReviewPage() ? notes.review?.[pin.pin] : null;
  return chosen ? chosen === 'dropped' : pin.dropped;
}

// The pins Make variants sends: the review pins kept and, on the Review page, the user's own notes.
function keptNumbers() {
  const kept = reviewPins().filter(function isKept(pin) { return !isDropped(pin); }).map(function numberOf(pin) { return pin.pin; });
  const own = isReviewPage() ? notes.pins.filter(function isOnFrame(pin) { return !pin.prompt; }).map(pinNumber) : [];
  return [...kept, ...own];
}

// The confirm's list of what Make variants sends: each pin, its number and its sentence.
function keptPinItems() {
  const review = reviewPins().filter(function isKept(pin) { return !isDropped(pin); }).map(function itemOf(pin) { return pin.pin + ' · ' + pin.note; });
  const own = notes.pins.filter(function isOnFrame(pin) { return !pin.prompt; }).map(function itemOf(pin) { return pinNumber(pin) + ' · ' + pin.text + ' (yours)'; });
  return [...review, ...own];
}

function pinPlace(pin) {
  return [pin.screen === 'Default' ? '' : labelParts(pin.screen, SCREEN_PATTERN).text, pin.device ? DEVICE_NAMES[pin.device] : 'every device', pin.box ? '' : 'whole screen'].filter(Boolean).join(' · ');
}

// "Make variants: fix pins 1, 2, 4 and 6", "Rethink: make 3 concepts, each fixing pins 1, 2 and 4".
function improvePickLine(pick) {
  const pins = listWords(pick.keep.map(String));
  return pick.rethink ? 'Rethink: make 3 concepts, each fixing pins ' + pins : 'Make variants: fix pins ' + pins;
}

// The review pins a Make variants or Rethink it sends: each kept pin with its place, then those dropped.
function reviewLines(picked) {
  if (!picked.pick?.variants && !picked.pick?.rethink) return [];
  const pins = reviewPins();
  const kept = pins.filter(function isKept(pin) { return !isDropped(pin); });
  const dropped = pins.filter(isDropped);
  const lines = ['', '## Review pins to fix', ''];
  for (const pin of kept) {
    lines.push('- Pin ' + pin.pin + ', ' + pinPlace(pin) + ': ' + pin.note);
    if (pin.box) lines.push('  Box: ' + pin.box[0] + '% across, ' + pin.box[1] + '% down, ' + pin.box[2] + '% wide, ' + pin.box[3] + '% high.');
  }
  if (!kept.length) lines.push('None: the user dropped every review pin. Their own pins follow.');
  if (dropped.length) lines.push('', 'Dropped by the user: ' + listWords(dropped.map(function droppedOf(pin) { return 'pin ' + pin.pin + ' (' + pin.note.replace(/\.$/, '') + ')'; })) + '. Leave ' + (dropped.length === 1 ? 'it' : 'them') + ' as ' + (dropped.length === 1 ? 'it is' : 'they are') + '.');
  return lines;
}

// What the agent does with Make variants or Rethink it.
function improveNext(picked) {
  const keep = listWords(picked.pick.keep.map(String));
  const dropped = reviewPins().filter(isDropped).map(function numberOf(pin) { return pin.pin; });
  const own = notes.pins.filter(function isOnFrame(pin) { return picked.pins.includes(pin) && !pin.prompt; }).map(pinNumber);
  const record = [dropped.length ? 'mark pin' + (dropped.length === 1 ? ' ' : 's ') + listWords(dropped.map(String)) + ' "dropped": true' : '', own.length ? 'add the user\'s pin' + (own.length === 1 ? ' ' : 's ') + listWords(own.map(String)) + ' with "by": "you"' : ''].filter(Boolean);
  const inReview = record.length ? 'in review.json, ' + record.join(' and ') + '; ' : '';
  const tail = ' In your reply, say how each variant fixes each pin.';
  if (picked.pick.rethink) {
    return 'Next: build the concepts: 3 concepts that differ in structure or flow, each fixing pins ' + keep + '. Use the design-loop skill, 3. Concepts: in ' + FOLDER + ', ' + inReview + 'log this in brief.md, then build and check concepts. Now stays first in the studio to compare with.' + tail;
  }
  const next = nextRoundName();
  return 'Next: build ' + next + ' as 3 variants, A, B and C, that each fix pins ' + keep + ' in a different way. Use the design-loop skill: in ' + FOLDER + ', ' + inReview + 'log the kept pins in brief.md, write the pins each variant fixes in ' + next + '/changes.json as "fixes", then build and check ' + next + '.' + tail;
}

// Final in an Improve loop also writes the hand-off: each change from Now with the pin it fixes.
function improveFinalLine(group) {
  return ' Before the build, run handoff.mjs on the final round and ' + group.name + ', and give the path of its handoff.html: it lists each change from Now with the pin it fixes.';
}

// Keys: 0 shows Now, N turns Compare with now on or off.
function improveKey(event) {
  const key = String(event.key);
  if ((key === '0' || event.code === 'Digit0' || event.code === 'Numpad0') && hasNowTab()) {
    showNow(Math.max(0, nowIndexFor(currentLabel())));
    return true;
  }
  if (key.toLowerCase() === 'n' && !event.shiftKey && hasNowTab()) {
    setComparing(!comparing);
    return true;
  }
  return false;
}

// A note on Now, from the Notes list: Now goes on the canvas at its screen and device.
function jumpToNow(pin) {
  if (isReviewPage() || !isNowLabel(pin.label)) return false;
  const index = nowGroup().screens.findIndex(function isPin(screen) { return screen.label === pin.label; });
  if (index < 0) {
    showToast(pin.label + ' is not one of Now\'s screens.');
    return true;
  }
  showNow(index);
  setDevice(pin.device);
  openNote({ pin });
  return true;
}

// Compare with now, on or off. On with Now on the canvas, the variant it came from goes back on.
function setComparing(on) {
  if (on && !hasNowTab()) return;
  comparing = on;
  holding = false;
  if (on && annotating) setAnnotating(false);
  if (on && nowShown) showVariant(currentGroup);
  else renderImprove();
  // The row of labels above the frame takes room, so the frame fits again.
  fit();
  saveState();
}

// Everything Improve mode draws, after a show, a device switch or a change of state.
function renderImprove() {
  document.body.dataset.now = nowShown ? 'shown' : 'hidden';
  document.body.dataset.compare = comparing ? 'on' : 'off';
  const nowTab = variantBar.querySelector('[data-now]');
  if (nowTab) nowTab.setAttribute('aria-pressed', String(nowShown));
  const image = document.getElementById('now-image');
  const picture = nowShown ? nowPicture(nowLabel(), document.body.dataset.device) : null;
  image.hidden = !picture;
  if (picture && image.getAttribute('src') !== picture) image.src = picture;
  renderFixes();
  renderReview();
  renderCompare();
  drawReview();
}

// « Fixes 1, 2, 4 · 3 not fixed »: the pins the variant on screen fixes, from this round's changes.json,
// and those it leaves.
function renderFixes() {
  const line = document.getElementById('fixes-line');
  const variant = groups[currentGroup]?.name;
  const fixed = !nowShown && variant ? IMPROVE.fixes?.[variant] : null;
  line.hidden = !fixed;
  if (!fixed) return;
  const kept = IMPROVE.review.pins.filter(function isKept(pin) { return !pin.dropped; });
  const missing = kept.map(function numberOf(pin) { return pin.pin; }).filter(function isLeft(number) { return !fixed.includes(number); });
  line.textContent = 'Fixes ' + fixed.join(', ') + (missing.length ? ' · ' + listWords(missing.map(String)) + ' not fixed' : '');
  const noteOf = function noteOf(number) { return number + ': ' + (IMPROVE.review.pins.find(function isPin(pin) { return pin.pin === number; })?.note ?? 'a pin from the review'); };
  line.title = variantName(variant) + ' fixes\n' + fixed.map(noteOf).join('\n') + (missing.length ? '\n\nNot fixed\n' + missing.map(noteOf).join('\n') : '');
}

// The Review section of the Review page: each of the agent's pins, its place, and Drop or Keep.
function renderReview() {
  const section = document.getElementById('review-section');
  section.hidden = !isReviewPage();
  if (section.hidden) return;
  const pins = reviewPins();
  const kept = pins.filter(function isKept(pin) { return !isDropped(pin); }).length;
  document.getElementById('review-count').textContent = pins.length ? kept + ' of ' + pins.length + ' kept' : '';
  const hint = document.getElementById('review-hint');
  hint.textContent = 'No review pins yet. Your agent writes them in review.json, then builds this page again.';
  hint.hidden = pins.length > 0;
  document.getElementById('review-list').replaceChildren(...pins.map(function makeReviewRow(pin) {
    const dropped = isDropped(pin);
    const row = document.createElement('li');
    row.className = 'review-row';
    row.dataset.dropped = String(dropped);
    row.dataset.pin = String(pin.pin);
    if (focusedPin === pin.pin) row.setAttribute('aria-current', 'true');
    const main = document.createElement('button');
    main.type = 'button';
    main.className = 'review-main';
    main.title = 'Show pin ' + pin.pin + ' on the screen';
    const badge = document.createElement('span');
    badge.className = 'review-badge';
    badge.textContent = String(pin.pin);
    const body = document.createElement('span');
    body.className = 'review-body';
    const text = document.createElement('span');
    text.className = 'review-text';
    text.textContent = pin.note;
    const where = document.createElement('span');
    where.className = 'review-where';
    where.textContent = capitalize(pinPlace(pin)) + (dropped ? ' · Dropped' : '');
    body.append(text, where);
    main.append(badge, body);
    main.addEventListener('click', function onReviewRow() { focusReviewPin(focusedPin === pin.pin ? null : pin); });
    const drop = document.createElement('button');
    drop.type = 'button';
    drop.className = 'text-button review-drop';
    drop.textContent = dropped ? 'Keep' : 'Drop';
    drop.title = dropped ? 'Put pin ' + pin.pin + ' back among the pins to fix' : 'Leave pin ' + pin.pin + ' out: the variants won\'t change it';
    drop.addEventListener('click', function onDrop() { setDropped(pin, !dropped); });
    row.append(main, drop);
    return row;
  }));
}

function setDropped(pin, dropped) {
  notes.review = { ...notes.review, [pin.pin]: dropped ? 'dropped' : 'kept' };
  if (dropped && focusedPin === pin.pin) focusedPin = null;
  saveNotes();
  renderImprove();
  showToast(dropped ? 'Dropped pin ' + pin.pin + '. The variants leave it as it is.' : 'Kept pin ' + pin.pin + '.');
}

// A click on a pin in the list shows it, on its screen and device, outlined on its own.
function focusReviewPin(pin) {
  focusedPin = pin?.pin ?? null;
  if (pin) {
    const label = nowGroup().screens.find(function isScreen(screen) { return screen.screen === pin.screen; })?.label;
    const groupIndex = groups.findIndex(function hasLabel(group) { return group.screens.some(function isLabel(screen) { return screen.label === label; }); });
    if (isReviewPage() && groupIndex >= 0 && label !== currentLabel()) show(groupIndex, groups[groupIndex].screens.findIndex(function isLabel(screen) { return screen.label === label; }));
    if (pin.device && pin.device !== document.body.dataset.device) setDevice(pin.device);
  }
  renderImprove();
}

// The review pins on Now: on the Review page, and on Now's picture in a round. A pin with a box is
// outlined with its number at the corner; one on the whole screen has its number along the top edge.
function drawReview() {
  const label = currentLabel();
  const onNow = isReviewPage() || nowShown;
  const device = document.body.dataset.device;
  const pins = onNow && label ? reviewPins().filter(function isHere(pin) { return !isDropped(pin) && pin.screen === splitLabel(label).screen && (!pin.device || pin.device === device) && (focusedPin === null || focusedPin === pin.pin); }) : [];
  reviewDrawn = pins.map(function drawPin(pin) {
    const badge = document.createElement('button');
    badge.type = 'button';
    badge.className = 'review-pin';
    badge.textContent = String(pin.pin);
    badge.title = pin.note;
    badge.setAttribute('aria-label', 'Review pin ' + pin.pin + ': ' + pin.note);
    badge.addEventListener('click', function onReviewPin(event) {
      event.stopPropagation();
      const row = document.querySelector('.review-row[data-pin="' + pin.pin + '"]');
      if (row) {
        if (phoneLayout()) setSheet('notes');
        row.scrollIntoView({ block: 'nearest' });
        row.querySelector('.review-main').focus();
      }
      else showToast(pin.pin + ': ' + pin.note);
    });
    const outline = document.createElement('div');
    outline.className = 'review-box';
    outline.hidden = !pin.box;
    return { pin, badge, outline };
  });
  document.getElementById('review-pins').replaceChildren(...reviewDrawn.map(function badgeOf(drawnPin) { return drawnPin.badge; }));
  document.getElementById('review-boxes').replaceChildren(...reviewDrawn.map(function outlineOf(drawnPin) { return drawnPin.outline; }));
  positionImprove();
}

// Compare with now: Now's picture of the same screen and device on the left of the line, the variant on
// the right, and the areas verify.mjs found changed from Now outlined. A screen Now does not have says
// so. On a phone there is no line: a press and hold on the screen shows Now.
function renderCompare() {
  const button = document.getElementById('compare-button');
  button.hidden = !hasNowTab();
  button.setAttribute('aria-pressed', String(comparing));
  const label = currentLabel();
  const device = document.body.dataset.device;
  const on = comparing && !nowShown && Boolean(label);
  const nowAt = on ? nowIndexFor(label) : -1;
  const picture = nowAt >= 0 ? nowPicture(nowGroup().screens[nowAt].label, device) : null;
  const phone = phoneLayout();
  const shown = Boolean(picture) && (!phone || holding);
  const layer = document.getElementById('compare-now');
  layer.hidden = !shown;
  const image = document.getElementById('compare-image');
  if (picture && image.getAttribute('src') !== picture) image.src = picture;
  layer.style.clipPath = phone ? '' : 'inset(0 ' + (100 - divider) + '% 0 0)';
  const line = document.getElementById('compare-divider');
  line.hidden = !picture || phone;
  line.style.left = divider + '%';
  line.setAttribute('aria-valuenow', String(Math.round(divider)));
  document.getElementById('compare-tags').hidden = !picture || (phone && !holding);
  document.getElementById('compare-right').textContent = phone ? '' : variantName(groups[currentGroup]?.name ?? '');
  document.getElementById('compare-hold').hidden = !(on && picture && phone);
  const note = document.getElementById('compare-note');
  note.textContent = on && !picture ? 'New screen, nothing to compare' : 'Press and hold to see now';
  note.hidden = !on || (Boolean(picture) && (!phone || holding));
  // The outlines are where the variant changed: not over Now while it is held on a phone.
  const areas = picture && !(phone && holding) ? IMPROVE.nowAreas?.[label]?.[device] ?? [] : [];
  compareDrawn = areas.map(function drawArea(area) {
    const box = document.createElement('div');
    box.className = 'change-box compare-box';
    return { area, box };
  });
  document.getElementById('compare-boxes').replaceChildren(...compareDrawn.map(function boxOf(drawnArea) { return drawnArea.box; }));
  positionImprove();
}

// The review pins and the areas changed from Now are where they were in the picture, at the top of the
// screen: they move with its scroll, and so does Now's picture beside the variant.
function positionImprove() {
  let scroll = [0, 0];
  try { scroll = [frame.contentWindow.scrollX, frame.contentWindow.scrollY]; }
  catch {}
  if (nowShown) scroll = [0, 0];
  const [width, height] = viewSize();
  const [left, top] = [scroll[0] / width * 100, scroll[1] / height * 100];
  let stacked = 0;
  for (const { pin, badge, outline } of reviewDrawn) {
    const [x, y, w, h] = pin.box ?? [0, 0, 100, 100];
    badge.style.left = pin.box ? x - left + '%' : stacked++ * STACK_GAP + 'px';
    badge.style.top = pin.box ? y - top + '%' : '0%';
    badge.dataset.whole = String(!pin.box);
    Object.assign(outline.style, { left: x - left + '%', top: y - top + '%', width: w + '%', height: h + '%' });
  }
  for (const { area, box } of compareDrawn) Object.assign(box.style, { left: area.x - left + '%', top: area.y - top + '%', width: area.w + '%', height: area.h + '%' });
  document.getElementById('compare-image').style.transform = 'translate(' + -left + '%, ' + -top + '%)';
}

// The line between Now and the variant follows the pointer, and the arrow keys while it has focus.
function dragDivider(event) {
  const box = deviceBox.getBoundingClientRect();
  divider = Math.min(100, Math.max(0, (event.clientX - box.left) / box.width * 100));
  renderCompare();
}

function setHolding(on) {
  if (holding === on) return;
  holding = on;
  renderCompare();
}

function startImprove() {
  document.body.dataset.improve = 'true';
  for (const node of document.querySelectorAll('.now-key')) node.hidden = !hasNowTab();
  document.getElementById('compare-button').addEventListener('click', function onCompare() { setComparing(!comparing); });
  document.getElementById('step-rethink').addEventListener('click', function onRethink() { openPrimary(false, 'rethink'); });
  const line = document.getElementById('compare-divider');
  line.addEventListener('pointerdown', function onLineDown(event) {
    event.preventDefault();
    line.setPointerCapture(event.pointerId);
    line.dataset.dragging = 'true';
  });
  line.addEventListener('pointermove', function onLineMove(event) { if (line.dataset.dragging === 'true') dragDivider(event); });
  for (const type of ['pointerup', 'pointercancel']) line.addEventListener(type, function onLineUp() { line.dataset.dragging = 'false'; });
  line.addEventListener('keydown', function onLineKey(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    divider = Math.min(100, Math.max(0, divider + (event.key === 'ArrowLeft' ? -5 : 5)));
    renderCompare();
  });
  const hold = document.getElementById('compare-hold');
  hold.addEventListener('pointerdown', function onHold(event) {
    if (event.button > 0) return;
    hold.setPointerCapture(event.pointerId);
    setHolding(true);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) hold.addEventListener(type, function onLetGo() { setHolding(false); });
  hold.addEventListener('contextmenu', function onHoldMenu(event) { event.preventDefault(); });
  // A note on Now's picture is a spot on it: the variant under it is not what the note is about.
  const image = document.getElementById('now-image');
  image.addEventListener('click', function onNowClick(event) {
    if (!annotating) return;
    const box = image.getBoundingClientRect();
    selectElement(null, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
  });
  PHONE.addEventListener('change', function onLayout() { renderCompare(); });
  renderImprove();
}
