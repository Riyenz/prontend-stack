// Notes on motion graphics, added after motion.js. In annotate mode (C) on a shot with a composition,
// the composition stops at the playhead and holds there, live in its iframe, with a see-through layer
// over it that takes every click, so none reaches the composition. A click drops a pin; a drag draws a
// box; on a phone a tap pins, and the handle on the pin's corner draws the box out. The note keeps the
// shot, the composition's file, and its range when the shot plays one, the time inside it, the box in
// frame pixels, and what is under it, read from the composition's own document, which the page can
// reach as its srcdoc shares the page's origin: "the headline 'Clock in fast'", "the phone". On a
// footage + motion shot the note is about the graphics when one is under the click, else about the
// footage, and its About switch changes that. Its pin shows while the playhead is within half a
// second of its time, over the composition held at that moment. Once saved, the studio server draws a
// still of that moment with the box on it, kept with the note's images. The message names the file,
// the time, the element and the box: "Shot 4 · motion/turn.html at 1.20 s · the headline 'Clock in
// fast' (x 120–960, y 300–420): make it smaller".

const MOTION_PIN_WINDOW = 0.5;
// A press that moves less than this, in screen pixels, is a click.
const DRAG_MIN = 6;
// An element that covers this much of the frame is a layer, not a thing the note is about.
const LAYER_SHARE = 0.9;

// The see-through layer over the held composition, the box being drawn on it, and the corner handle
// of the open note's box.
const motionCatch = element('div', 'motion-catch');
motionCatch.hidden = true;
motionCatch.setAttribute('aria-hidden', 'true');
const motionDraft = element('div', 'motion-draft');
motionDraft.hidden = true;
motionCatch.append(motionDraft);
const motionHandle = element('button', 'motion-handle');
motionHandle.type = 'button';
motionHandle.hidden = true;
motionHandle.setAttribute('aria-label', 'Drag to draw the note\'s box');
deviceWrap.append(motionCatch, motionHandle);
// The note box's About switch, for a footage + motion shot, and the still of a saved motion note.
const aboutSwitch = element('div', 'motion-about');
aboutSwitch.setAttribute('role', 'group');
aboutSwitch.setAttribute('aria-label', 'What the note is about');
aboutSwitch.hidden = true;
aboutSwitch.append(element('span', 'motion-about-label', 'About'));
const aboutButtons = {};
for (const about of ['graphics', 'footage']) {
  const button = element('button', 'motion-about-option', about);
  button.type = 'button';
  button.dataset.about = about;
  button.addEventListener('click', function onAbout() { setAbout(about); });
  aboutButtons[about] = button;
  aboutSwitch.append(button);
}
const stillLine = element('div', 'motion-still');
stillLine.hidden = true;
document.getElementById('note-target').after(aboutSwitch, stillLine);
// The shot held at rest, by label, or null; stills being drawn, by pin.
let heldLabel = null;
const stillsDrawing = new Set();

function round2(value) {
  return Math.round(value * 100) / 100;
}

// "1.20 s".
function seconds2(value) {
  return value.toFixed(2) + ' s';
}

// The moment of the video a held shot shows: the playhead, inside the shot.
function heldMoment(shot) {
  return Math.max(shot.in, Math.min(playhead, shot.out - 0.001));
}

// Seconds into the composition at a moment of the video, from its range's start when it plays one.
function compositionTime(shot, at) {
  const composition = shot.composition;
  return (composition.from || 0) + Math.max(0, Math.min(at - shot.in, composition.duration - LAST_MOMENT));
}

// The composition's path from the repo's root, for the agent.
function compositionPath(composition) {
  return composition.project ?? FOLDER + '/' + composition.file;
}

// "motion/turn.html", or with a range "reel/index.html, 2.00–4.50 s".
function compositionPlace(motion) {
  return motion.file + (motion.range ? ', ' + motion.range.map(function each(value) { return value.toFixed(2); }).join('–') + ' s,' : '');
}

// Whether a click in annotate mode lands on held motion graphics, for the line under Annotate.
function motionAnnotating() {
  return annotating && Boolean(heldLabel);
}

function isMotionPin(pin) {
  return Boolean(pin?.motion);
}

// A motion note's pin shows only near its moment, as the frame then shows what it is about.
function pinShownNow(pin) {
  return !isMotionPin(pin) || Math.abs(playhead - pin.at) <= MOTION_PIN_WINDOW + 1e-6;
}

function motionPinsNow(shot) {
  return notes.pins.filter(function isHere(pin) { return isMotionPin(pin) && pin.label === shot.label && pinShownNow(pin); });
}

// The shot to hold at rest: the one on screen, with a composition, while annotating, while a motion note
// is open, or while one of its motion notes is near the playhead.
function shotToHold() {
  if (playing || looking || boardView !== 'board' || BOARD.stage === 'concepts') return null;
  const shot = currentShot();
  if (!shot?.composition) return null;
  return annotating || (editor?.pin && isMotionPin(editor.pin) && editor.pin.label === shot.label) || motionPinsNow(shot).length ? shot : null;
}

// Shows the held composition at the playhead, over the frame, or lets it go.
function renderHold() {
  const shot = shotToHold();
  document.body.dataset.motionHold = String(Boolean(shot));
  motionCatch.hidden = !(shot && annotating);
  if (!shot) {
    if (heldLabel) {
      heldLabel = null;
      if (!playing) composeMotion(null);
      restMotion();
    }
    renderHandle();
    return;
  }
  heldLabel = shot.label;
  const group = motionGroup(shot);
  for (const other of motionGroups.values()) {
    if (other === group) continue;
    other.box.dataset.shown = 'false';
    hideFootage(other);
  }
  hideFootage(group);
  Object.assign(group.box.style, { zIndex: '2', opacity: '', transform: '' });
  group.box.dataset.shown = 'true';
  motionColour.hidden = true;
  motionStage.dataset.shown = 'true';
  motionStage.dataset.join = '';
  seekGroup(group, shot, heldMoment(shot) - shot.in);
  renderHandle();
}

// ---- What is under a spot of the composition.

// "price-line" and "priceLine" as "price line".
function nameWords(name) {
  return String(name).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').trim().toLowerCase();
}

function shownText(node) {
  return clip(node.innerText || node.getAttribute?.('aria-label') || node.getAttribute?.('alt') || '', 40);
}

// What the agent finds the element by: its id, its data-name, else its place under the root.
function motionSelector(node, root) {
  const parts = [];
  for (let at = node; at && at !== root && at.tagName !== 'BODY'; at = at.parentElement) {
    if (at.id) return ['#' + CSS.escape(at.id), ...parts].join(' > ');
    if (at.dataset?.name) return ['[data-name="' + at.dataset.name + '"]', ...parts].join(' > ');
    const twins = [...at.parentElement.children].filter(function isTwin(child) { return child.tagName === at.tagName; });
    parts.unshift(at.tagName.toLowerCase() + (twins.length > 1 ? ':nth-of-type(' + (twins.indexOf(at) + 1) + ')' : ''));
  }
  return parts.join(' > ');
}

// The named element at or above node, below the root: by its id or its data-name.
function namedAbove(node, root) {
  for (let at = node; at && at !== root && at.tagName !== 'BODY'; at = at.parentElement) {
    if (at.id || at.dataset?.name) return at;
  }
  return null;
}

// The graphics under a point of the frame, in frame pixels, as plain words and what finds them:
// { words, id, name, text, tag, selector }, or null when only the backdrop is there.
function graphicsAt(shot, x, y) {
  const group = motionGroups.get(shot.label);
  let doc = null;
  try { doc = group?.frame.contentDocument; }
  catch {}
  if (!doc) return null;
  const root = doc.querySelector('[data-composition-id]');
  const area = shot.composition.width * shot.composition.height;
  const hit = doc.elementsFromPoint(x, y).find(function isThing(node) {
    if (node === doc.documentElement || node === doc.body || node === root) return false;
    const rect = node.getBoundingClientRect();
    return rect.width * rect.height < area * LAYER_SHARE || shownText(node) !== '' && node.children.length === 0;
  });
  if (!hit) return null;
  const named = namedAbove(hit, root);
  const own = hit.id || hit.dataset?.name ? hit : null;
  const text = shownText(hit);
  const nameOf = function nameOf(node) { return nameWords(node.dataset?.name || node.id); };
  let words;
  if (own) words = 'the ' + nameOf(own) + (text && text.toLowerCase() !== nameOf(own) ? ' \'' + text + '\'' : '');
  else if (text) words = 'the text \'' + text + '\'' + (named ? ' in the ' + nameOf(named) : '');
  else if (named) words = 'the ' + nameOf(named);
  else words = 'the ' + ({ IMG: 'picture', SVG: 'drawing', svg: 'drawing', VIDEO: 'clip', CANVAS: 'drawing' }[hit.tagName] ?? 'shape') + ' at ' + Math.round(x) + ', ' + Math.round(y);
  const node = own ?? hit;
  return { words, id: node.id || '', name: node.dataset?.name || '', text, tag: node.tagName.toLowerCase(), selector: motionSelector(node, root) };
}

// The sketch's region under a point, as fractions of the frame, for a note about the footage.
function footageAt(fx, fy) {
  try {
    const view = frame.contentWindow;
    // The graphics' still lies over the sketch as an image: the region is under it.
    const region = frame.contentDocument.elementsFromPoint(fx * view.innerWidth, fy * view.innerHeight).map(pickable).find(Boolean);
    return region ? describeElement(region) : null;
  }
  catch {
    return null;
  }
}

// ---- Drawing a note: a click pins, a drag draws a box.

// A point on the catch layer as fractions of the frame, kept inside it.
function framePoint(event) {
  const rect = motionCatch.getBoundingClientRect();
  return { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)), rect };
}

// The box between two points, as fractions of the frame.
function spanOf(a, b) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

// Fills a pin's place and what it is about from a box, as fractions of the frame (w and h 0 for a spot).
function placeMotionPin(pin, shot, span) {
  const { width, height } = shot.composition;
  const percent = function percent(fraction) { return Math.round(fraction * 1000) / 10; };
  const box = { x: Math.round(span.x * width), y: Math.round(span.y * height), w: Math.round(span.w * width), h: Math.round(span.h * height) };
  const center = { x: span.x + span.w / 2, y: span.y + span.h / 2 };
  const graphics = graphicsAt(shot, center.x * width, center.y * height);
  const footage = shot.kind === 'footage+motion' ? footageAt(center.x, center.y) : null;
  Object.assign(pin, { x: percent(span.x), y: percent(span.y), w: percent(span.w), h: percent(span.h), target: footage });
  Object.assign(pin.motion, { box, element: graphics });
  // On footage + motion the note is about the graphics when one is under it, until the user says.
  if (!pin.motion.aboutSet) pin.motion.about = shot.kind === 'footage+motion' && !graphics ? 'footage' : 'graphics';
}

function makeMotionNote(span) {
  const shot = currentShot();
  if (!shot?.composition) return;
  closeNote(true);
  const at = heldMoment(shot);
  const composition = shot.composition;
  const pin = {
    label: shot.label,
    device: 'image',
    whole: false,
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    selector: '',
    target: null,
    at: round2(at),
    motion: {
      file: composition.file,
      path: compositionPath(composition),
      range: composition.range ? [composition.from, composition.to] : null,
      t: round2(compositionTime(shot, at)),
      size: [composition.width, composition.height],
      box: null,
      element: null,
      about: 'graphics',
    },
    text: '',
    sent: false,
    ...onResult(),
  };
  placeMotionPin(pin, shot, span);
  openNote({ pin, chain: [] });
}

let pressed = null;
motionCatch.addEventListener('pointerdown', function onPress(event) {
  if (!annotating || !heldLabel || event.button > 0) return;
  event.preventDefault();
  event.stopPropagation();
  motionCatch.setPointerCapture(event.pointerId);
  pressed = { start: framePoint(event), screen: { x: event.clientX, y: event.clientY }, dragged: false };
});
motionCatch.addEventListener('pointermove', function onDrag(event) {
  if (!pressed) return;
  if (!pressed.dragged && Math.hypot(event.clientX - pressed.screen.x, event.clientY - pressed.screen.y) < DRAG_MIN) return;
  pressed.dragged = true;
  const span = spanOf(pressed.start, framePoint(event));
  motionDraft.hidden = false;
  Object.assign(motionDraft.style, { left: span.x * 100 + '%', top: span.y * 100 + '%', width: span.w * 100 + '%', height: span.h * 100 + '%' });
});
function onRelease(event) {
  if (!pressed) return;
  const { start, dragged } = pressed;
  pressed = null;
  motionDraft.hidden = true;
  if (event.type === 'pointercancel') return;
  event.stopPropagation();
  makeMotionNote(dragged ? spanOf(start, framePoint(event)) : { x: start.x, y: start.y, w: 0, h: 0 });
}
motionCatch.addEventListener('pointerup', onRelease);
motionCatch.addEventListener('pointercancel', onRelease);
// A click ends here: the stage under the layer would read it as a click on the space round the shot.
motionCatch.addEventListener('click', function onCatchClick(event) { event.stopPropagation(); });

// The handle on the open motion note's corner: a drag draws its box out from the pin.
function renderHandle() {
  const pin = editor?.pin;
  const shown = isMotionPin(pin) && heldLabel === pin.label && !playing;
  motionHandle.hidden = !shown;
  if (!shown) return;
  motionHandle.style.left = Math.min(100, pin.x + pin.w) + '%';
  motionHandle.style.top = Math.min(100, pin.y + pin.h) + '%';
}

motionHandle.addEventListener('pointerdown', function onHandle(event) {
  const pin = editor?.pin;
  const shot = pin && BOARD.shots[pin.label];
  if (!isMotionPin(pin) || !shot) return;
  event.preventDefault();
  event.stopPropagation();
  motionHandle.setPointerCapture(event.pointerId);
  const anchor = { x: pin.x / 100, y: pin.y / 100 };
  const move = function onMove(moved) {
    placeMotionPin(pin, shot, spanOf(anchor, framePoint(moved)));
    renderPins();
    renderHandle();
  };
  const end = function onEnd() {
    motionHandle.removeEventListener('pointermove', move);
    motionHandle.removeEventListener('pointerup', end);
    motionHandle.removeEventListener('pointercancel', end);
    if (notes.pins.includes(pin)) {
      pin.sent = false;
      saveNotes();
    }
    renderNoteTarget();
    placeNoteBox();
  };
  motionHandle.addEventListener('pointermove', move);
  motionHandle.addEventListener('pointerup', end);
  motionHandle.addEventListener('pointercancel', end);
});

// ---- The note box: what the note is on, the About switch and the still.

// "(x 120–960, y 300–420)", or "(at x 540, y 360)" for a spot.
function boxWords(box) {
  return box.w || box.h ? '(x ' + box.x + '–' + (box.x + box.w) + ', y ' + box.y + '–' + (box.y + box.h) + ')' : '(at x ' + box.x + ', y ' + box.y + ')';
}

function aboutFootage(pin) {
  return pin.motion.about === 'footage';
}

// What the note box says the note is on. A note about the footage leads with the sketch's region, as a
// pin on any frame does.
function motionTargetWords(pin) {
  const motion = pin.motion;
  if (aboutFootage(pin)) return (pin.target ? describeTarget(pin.target) + ' · the footage' : 'The footage') + ' at ' + seconds2(pin.at) + ' ' + boxWords(motion.box);
  return (motion.element ? capitalize(motion.element.words) : 'The background') + ' · ' + compositionPlace(motion) + ' at ' + seconds2(motion.t) + ' ' + boxWords(motion.box);
}

function renderNoteTarget() {
  const pin = editor?.pin;
  const motion = isMotionPin(pin);
  if (motion) {
    const target = document.getElementById('note-target');
    target.textContent = motionTargetWords(pin);
    target.hidden = false;
  }
  const shot = motion ? BOARD.shots[pin.label] : null;
  aboutSwitch.hidden = !(motion && shot?.kind === 'footage+motion');
  for (const [about, button] of Object.entries(aboutButtons)) button.setAttribute('aria-pressed', String(motion && pin.motion.about === about));
  const still = motion ? pin.still : null;
  stillLine.hidden = !motion || (!still && !stillsDrawing.has(pin));
  if (!motion) return;
  if (still) {
    const open = element('button', 'motion-still-open');
    open.type = 'button';
    open.setAttribute('aria-label', 'Open the still');
    const picture = element('img');
    picture.src = still.file;
    picture.alt = '';
    open.append(picture);
    open.addEventListener('click', function onStill() { openImageView(still); });
    stillLine.replaceChildren(open, element('span', 'motion-still-words', 'Still of ' + seconds2(pin.motion.t) + ' with the box, for your agent'));
  }
  else stillLine.replaceChildren(element('span', 'motion-still-words', 'Drawing a still of this moment…'));
}

function setAbout(about) {
  const pin = editor?.pin;
  if (!isMotionPin(pin) || pin.motion.about === about) return;
  pin.motion.about = about;
  pin.motion.aboutSet = true;
  // The sketch may still have been loading at the click: look for its region again.
  if (about === 'footage' && !pin.target) pin.target = footageAt((pin.x + pin.w / 2) / 100, (pin.y + pin.h / 2) / 100);
  if (notes.pins.includes(pin)) {
    pin.sent = false;
    saveNotes();
  }
  renderNoteTarget();
  placeNoteBox();
}

// ---- The still: once a motion note is saved, the studio server draws its moment with the box.

function stillUrl() {
  if (SERVED) return 'api/still';
  if (!studioServer) return null;
  return 'http://127.0.0.1:' + studioServer.port + '/file/' + encodeURIComponent(studioServer.lab) + '/still?key=' + encodeURIComponent(studioServer.key);
}

function stillKey(pin) {
  return [pin.label, pin.motion.t, JSON.stringify(pin.motion.box)].join(' ');
}

async function drawMotionStill(pin) {
  const url = stillUrl();
  if (!url || stillsDrawing.has(pin) || (pin.still && pin.motion.stillFor === stillKey(pin))) return;
  const key = stillKey(pin);
  stillsDrawing.add(pin);
  if (editor?.pin === pin) renderNoteTarget();
  let answer = null;
  try {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ round: ROUND, label: pin.label, t: pin.motion.t, box: pin.motion.box }) });
    answer = await response.json().catch(function noJson() { return null; });
  }
  catch {}
  stillsDrawing.delete(pin);
  if (answer?.file && answer.path && stillKey(pin) === key && notes.pins.includes(pin)) {
    pin.still = { file: answer.file, path: answer.path };
    pin.motion.stillFor = key;
    saveNotes();
  }
  else if (answer?.error) console.warn('No still for the note: ' + answer.error);
  if (editor?.pin === pin) {
    renderNoteTarget();
    placeNoteBox();
  }
}

// ---- The message: the note's line and what the agent does with it.

// The words after "- Pin 3: " for a motion note, before its own words.
function motionPinLead(pin) {
  const shot = BOARD.shots[pin.label];
  const motion = pin.motion;
  if (aboutFootage(pin)) return 'Shot ' + shot.n + ' · the footage at ' + seconds2(pin.at) + ' · ' + (pin.target ? describeTarget(pin.target) : 'the filmed picture') + ' ' + boxWords(motion.box);
  return 'Shot ' + shot.n + ' · ' + compositionPlace(motion) + ' at ' + seconds2(motion.t) + ' · ' + (motion.element?.words ?? 'the background') + ' ' + boxWords(motion.box);
}

// The lines under a motion note: where to make the change, and the still.
function motionPinLines(pin) {
  const shot = BOARD.shots[pin.label];
  const motion = pin.motion;
  const lines = [];
  const frame = motion.size ? ' of the ' + motion.size.join(' × ') + ' frame' : '';
  if (aboutFootage(pin)) {
    lines.push('  About: the filmed footage under the graphics of ' + motion.path + ', not the graphics. Change the shot\'s sketch, its start or its motion prompt in ' + ROUND + '/' + shot.variant + '.board.json, not the composition.');
    if (pin.target?.region) lines.push('  Region: ' + describeTarget(pin.target));
    lines.push('  Box: ' + boxWords(motion.box).slice(1, -1) + frame + ', ' + seconds2(pin.at) + ' into the video.');
  }
  else {
    lines.push('  Composition: ' + motion.path + ', ' + seconds2(motion.t) + ' into it' + (motion.range ? ', in the part shot ' + shot.n + ' plays, ' + motion.range.map(function each(value) { return value.toFixed(2); }).join('–') + ' s' : '') + '. Edit that composition at that time for this note.');
    if (motion.element) lines.push('  Element: ' + motion.element.selector + (motion.element.text ? ', "' + motion.element.text + '"' : '') + ' (' + motion.element.tag + ')');
    lines.push('  Box: ' + boxWords(motion.box).slice(1, -1) + frame + '.');
  }
  if (pin.still) lines.push('  Still: ' + pin.still.path + ', that moment with the box drawn in red.');
  return lines;
}

// ---- Wiring.

document.addEventListener('studio:annotate', function onAnnotate() {
  // C while the animatic plays stops it where it is.
  if (annotating && playing) stopPlaying();
  renderHold();
  renderNotesHint();
});
document.addEventListener('studio:note', function onNoteShown() {
  // A motion note opened from the Notes list takes the playhead to its moment, where its pin is.
  const pin = editor?.pin;
  if (isMotionPin(pin) && !playing && Math.abs(playhead - pin.at) > MOTION_PIN_WINDOW) {
    playhead = pin.at;
    renderTimeline();
  }
  renderNoteTarget();
  renderHold();
});
document.addEventListener('studio:note-closed', function onNoteClosed() { renderHold(); });
document.addEventListener('studio:note-saved', function onNoteSaved(event) {
  if (isMotionPin(event.detail)) drawMotionStill(event.detail);
});
document.addEventListener('board:seek', function onSeek() {
  renderHold();
  renderPins();
});
document.addEventListener('studio:show', function onMotionShow() {
  renderHold();
  renderNotesHint();
});
document.addEventListener('studio:pins', function onPins() { renderHandle(); });
