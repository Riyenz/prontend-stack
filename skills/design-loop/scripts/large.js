// The large view of a made picture or clip, over the page, added before make.js in a storyboard round.
// openLarge({ title, items, id, opener, use }) opens it on the item id. items is a function that gives
// what the arrows step through, in order, each time it is asked: { id, kind: 'picture' or 'clip', src,
// name, model, chosen, use, closes }, name as "Clip 2", use null when it cannot be chosen, else what
// choosing it does, closes true when choosing it also closes the view. use is the words of the button that does it: "Use this clip". opener is the data-focus of
// the thumbnail that opened it, which gets the focus back, as the page may be drawn again meanwhile.
// refreshLarge() draws the count and the button again when the page's takes or choices change; it never
// changes the picture or clip on screen.
// A clip plays at once in a loop, muted, with play, a scrubber and, when it has sound, a sound button.
// On a phone it fills the screen, a swipe steps, two fingers or two taps zoom a picture, and Back
// closes it.

const LARGE_ICONS = {
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  previous: '<path d="M10 3.5 5.5 8l4.5 4.5"/>',
  next: '<path d="M6 3.5 10.5 8 6 12.5"/>',
  play: '<path d="M5 3.25v9.5L12.5 8z" fill="currentColor"/>',
  pause: '<path d="M5.5 3.5v9M10.5 3.5v9"/>',
  muted: '<path d="M2.5 6.25v3.5h2.25L8 12.5v-9L4.75 6.25zM10.75 6.25l3 3.5M13.75 6.25l-3 3.5"/>',
  sound: '<path d="M2.5 6.25v3.5h2.25L8 12.5v-9L4.75 6.25zM10.5 6a3 3 0 0 1 0 4M12.25 4.25a5.5 5.5 0 0 1 0 7.5"/>',
};
const LARGE_ZOOM = 5;
const LARGE_SWIPE = 48;

const largeView = document.createElement('dialog');
largeView.className = 'large';
largeView.id = 'large-view';
largeView.setAttribute('aria-labelledby', 'large-title');
largeView.tabIndex = -1;
document.body.append(largeView);

// What is open: { title, items, use, opener, item, zoom, inHistory }, or null.
let large = null;

function largeButton(name, icon, className, onClick) {
  const button = element('button', 'large-button ' + className);
  button.type = 'button';
  button.addEventListener('click', onClick);
  setLargeIcon(button, name, icon);
  return button;
}

function setLargeIcon(button, name, icon) {
  button.innerHTML = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true">' + LARGE_ICONS[icon] + '</svg>';
  button.setAttribute('aria-label', name);
  button.title = name;
}

const largeTitle = element('h2', 'large-title');
largeTitle.id = 'large-title';
const largeAbout = element('p', 'large-about');
largeAbout.setAttribute('role', 'status');
const largeWords = element('div', 'large-words');
largeWords.append(largeTitle, largeAbout);
const largeHead = element('div', 'large-head');
largeHead.append(largeWords, largeButton('Close', 'close', 'large-close', closeLarge));
const largeStage = element('div', 'large-stage');
const largePrevious = largeButton('The one before', 'previous', 'large-previous', function onPrevious() { stepLarge(-1); });
const largeNext = largeButton('The next one', 'next', 'large-next', function onNext() { stepLarge(1); });
const largePlay = largeButton('Pause', 'pause', 'large-play', toggleLargePlay);
const largeScrub = element('input', 'large-scrub');
largeScrub.type = 'range';
largeScrub.min = '0';
largeScrub.step = '0.01';
largeScrub.setAttribute('aria-label', 'Where the clip is, in seconds');
const largeSound = largeButton('Turn the sound on', 'muted', 'large-sound', function onSound() {
  const media = largeMedia();
  media.muted = !media.muted;
  sayLargeClip();
});
const largeControls = element('div', 'large-controls');
largeControls.append(largePlay, largeScrub, largeSound);
const largeCount = element('p', 'large-count');
const largeUse = element('button', 'large-use');
largeUse.type = 'button';
largeUse.addEventListener('click', useLarge);
const largeFoot = element('div', 'large-foot');
largeFoot.append(largeControls, largeCount, largeUse);
largeView.append(largeHead, largePrevious, largeStage, largeNext, largeFoot);

function largeMedia() {
  return largeStage.firstElementChild;
}

function openLarge({ title, items, id, opener, use }) {
  hush();
  large = { title, items, use, opener, item: items().find(function isId(item) { return item.id === id; }), zoom: { scale: 1, x: 0, y: 0 }, inHistory: false };
  largeTitle.textContent = title;
  if (!largeView.open) largeView.showModal();
  showLargeItem(large.item);
  largeView.focus({ preventScroll: true });
  // On a phone Back closes it and stays on the round.
  if (phoneLayout()) {
    history.pushState({ large: true }, '');
    large.inHistory = true;
  }
}

function closeLarge() {
  if (!large) return;
  const { opener, inHistory } = large;
  dropLargeMedia();
  fingers.clear();
  large = null;
  largeView.close();
  document.querySelector('[data-focus="' + CSS.escape(opener) + '"]')?.focus({ preventScroll: true });
  if (inHistory) history.back();
  else followPendingRound();
}

function dropLargeMedia() {
  const media = largeMedia();
  if (media?.tagName === 'VIDEO') {
    media.pause();
    media.removeAttribute('src');
    media.load();
  }
  media?.remove();
}

// Puts an item on the stage: its picture, or its clip playing.
function showLargeItem(item) {
  dropLargeMedia();
  large.item = item;
  const media = element(item.kind === 'clip' ? 'video' : 'img', 'large-media');
  if (item.kind === 'clip') {
    media.muted = true;
    media.loop = true;
    media.playsInline = true;
    media.setAttribute('aria-label', item.name);
    for (const type of ['play', 'pause', 'timeupdate', 'durationchange', 'loadeddata', 'volumechange']) media.addEventListener(type, sayLargeClip);
    media.addEventListener('loadedmetadata', fitLarge);
  }
  else {
    media.alt = item.name + ' of ' + large.title;
    media.draggable = false;
    media.addEventListener('load', fitLarge);
  }
  media.src = item.src;
  largeStage.append(media);
  zoomLarge(1, 0, 0);
  largeControls.hidden = item.kind !== 'clip';
  if (item.kind === 'clip') {
    media.play().catch(function cannotPlay() {});
    sayLargeClip();
  }
  fitLarge();
  refreshLarge();
}

// Whole, as large as the room allows, in its own shape.
function fitLarge() {
  const media = largeMedia();
  const wide = media?.naturalWidth || media?.videoWidth;
  const tall = media?.naturalHeight || media?.videoHeight;
  if (!wide || !tall) return;
  const scale = Math.min(largeStage.clientWidth / wide, largeStage.clientHeight / tall);
  media.style.width = Math.floor(wide * scale) + 'px';
  media.style.height = Math.floor(tall * scale) + 'px';
}
new ResizeObserver(fitLarge).observe(largeStage);

// The count, the arrows and the button, from the takes as they are now. An item that left the list
// stays on screen.
function refreshLarge() {
  if (!large) return;
  const items = large.items();
  const at = items.findIndex(function isShown(item) { return item.id === large.item.id; });
  if (at >= 0) large.item = items[at];
  const { item } = large;
  const about = [item.name, item.model].filter(Boolean).join(' · ');
  if (largeAbout.textContent !== about) largeAbout.textContent = about;
  largeCount.textContent = items.length > 1 && at >= 0 ? (at + 1) + ' of ' + items.length : '';
  for (const [button, there] of [[largePrevious, at > 0], [largeNext, at >= 0 && at < items.length - 1]]) {
    button.hidden = items.length < 2;
    button.setAttribute('aria-disabled', String(!there));
  }
  largeUse.hidden = !item.chosen && !item.use;
  largeUse.dataset.chosen = String(item.chosen);
  largeUse.setAttribute('aria-disabled', String(item.chosen));
  largeUse.textContent = item.chosen ? 'Chosen ✓' : large.use;
}

function stepLarge(by) {
  const items = large.items();
  const at = items.findIndex(function isShown(item) { return item.id === large.item.id; });
  const next = at < 0 ? items[0] : items[at + by];
  if (next) showLargeItem(next);
}

// Without the studio a choice may open a message to copy, under this view: it closes first.
function useLarge() {
  const { item } = large;
  if (item.chosen || !item.use) return;
  if (item.closes || !studioKnown()) closeLarge();
  item.use();
  refreshLarge();
}

// ---- A clip's controls.

function toggleLargePlay() {
  const media = largeMedia();
  if (large.item.kind !== 'clip') return;
  if (media.paused) media.play().catch(function cannotPlay() {});
  else media.pause();
  sayLargeClip();
}

// Whether a clip's file has sound: no browser says it one way, and Chrome and Safari only once some of
// it was read.
function clipHasSound(media) {
  return Boolean(media.mozHasAudio || media.webkitAudioDecodedByteCount || media.audioTracks?.length);
}

function sayLargeClip() {
  const media = largeMedia();
  if (media?.tagName !== 'VIDEO') return;
  const playing = !media.paused;
  if (largePlay.dataset.playing !== String(playing)) {
    largePlay.dataset.playing = String(playing);
    setLargeIcon(largePlay, playing ? 'Pause' : 'Play', playing ? 'pause' : 'play');
  }
  if (Number.isFinite(media.duration)) largeScrub.max = String(media.duration);
  largeScrub.value = String(media.currentTime);
  largeScrub.setAttribute('aria-valuetext', boardSeconds(media.currentTime));
  largeSound.hidden = !clipHasSound(media);
  if (largeSound.dataset.muted !== String(media.muted)) {
    largeSound.dataset.muted = String(media.muted);
    setLargeIcon(largeSound, media.muted ? 'Turn the sound on' : 'Turn the sound off', media.muted ? 'muted' : 'sound');
  }
}

largeScrub.addEventListener('input', function onScrub() {
  const media = largeMedia();
  media.pause();
  media.currentTime = Number(largeScrub.value);
});

// ---- Keys, the click outside, Back, and the fingers.

// Every key stays in here: the studio's own keys act on the page under it.
largeView.addEventListener('keydown', function onLargeKey(event) {
  event.stopPropagation();
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const onButton = event.target.closest('button');
  if (event.key === 'Tab') {
    const stops = [...largeView.querySelectorAll('button, input')].filter(function isShown(stop) { return stop.checkVisibility(); });
    const [from, to] = event.shiftKey ? [stops[0], stops[stops.length - 1]] : [stops[stops.length - 1], stops[0]];
    if (event.target !== from && !(event.shiftKey && event.target === largeView)) return;
    to.focus();
  }
  else if (event.key === 'ArrowLeft' && event.target !== largeScrub) stepLarge(-1);
  else if (event.key === 'ArrowRight' && event.target !== largeScrub) stepLarge(1);
  else if (event.key === 'Enter' && !onButton) useLarge();
  else if (event.key === ' ' && !onButton) toggleLargePlay();
  else return;
  event.preventDefault();
});
largeView.addEventListener('cancel', function onEscape(event) {
  event.preventDefault();
  closeLarge();
});
largeView.addEventListener('click', function onOutside(event) {
  if ([largeView, largeStage, largeHead, largeFoot].includes(event.target)) closeLarge();
});
window.addEventListener('popstate', function onBack() {
  // The entry gone back to keeps what the page shows now, as a choice may have changed it.
  try { history.replaceState(null, '', stateHash() + viewHash()); }
  catch {}
  if (!large) return followPendingRound();
  large.inHistory = false;
  closeLarge();
});

// scale 1 is the whole picture; x and y, in pixels, move it, never past its edges.
function zoomLarge(scale, x, y) {
  const media = largeMedia();
  const room = function room(side) { return Math.max(0, (side * scale - side) / 2); };
  const within = function within(value, most) { return Math.min(most, Math.max(-most, value)); };
  large.zoom = { scale, x: within(x, room(media.offsetWidth)), y: within(y, room(media.offsetHeight)) };
  media.style.transform = scale === 1 ? '' : 'translate(' + large.zoom.x + 'px, ' + large.zoom.y + 'px) scale(' + scale + ')';
}

const fingers = new Map();
// Where the fingers and the zoom were when the count of fingers last changed.
let grip = null;
let lastTap = 0;

function takeGrip() {
  const [a, b] = [...fingers.values()];
  grip = a ? { x: b ? (a.x + b.x) / 2 : a.x, y: b ? (a.y + b.y) / 2 : a.y, apart: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0, zoom: { ...large.zoom } } : null;
}

largeStage.addEventListener('pointerdown', function onFinger(event) {
  if (event.pointerType !== 'touch') return;
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  takeGrip();
});
largeStage.addEventListener('pointermove', function onDrag(event) {
  if (!fingers.has(event.pointerId) || !grip || large?.item.kind !== 'picture') return;
  fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  const [a, b] = [...fingers.values()];
  const { zoom } = grip;
  if (b) {
    // The spot between the fingers stays between them.
    const scale = Math.min(LARGE_ZOOM, Math.max(1, zoom.scale * Math.hypot(a.x - b.x, a.y - b.y) / grip.apart));
    const box = largeStage.getBoundingClientRect();
    const [midX, midY] = [box.left + box.width / 2, box.top + box.height / 2];
    zoomLarge(scale, (a.x + b.x) / 2 - midX - (grip.x - midX - zoom.x) * scale / zoom.scale, (a.y + b.y) / 2 - midY - (grip.y - midY - zoom.y) * scale / zoom.scale);
  }
  else if (zoom.scale > 1) zoomLarge(zoom.scale, zoom.x + a.x - grip.x, zoom.y + a.y - grip.y);
});
largeStage.addEventListener('pointerup', function onLift(event) {
  if (!fingers.delete(event.pointerId) || !large) return;
  if (!fingers.size && grip && !grip.apart && grip.zoom.scale === 1) {
    const [across, down] = [event.clientX - grip.x, event.clientY - grip.y];
    if (Math.abs(across) > LARGE_SWIPE && Math.abs(across) > Math.abs(down)) stepLarge(across < 0 ? 1 : -1);
  }
  if (!fingers.size && large.item.kind === 'picture' && event.target === largeMedia() && grip && Math.hypot(event.clientX - grip.x, event.clientY - grip.y) < 10) {
    const twice = event.timeStamp - lastTap < 300;
    lastTap = twice ? 0 : event.timeStamp;
    if (twice) zoomLarge(large.zoom.scale > 1 ? 1 : 2.5, 0, 0);
  }
  takeGrip();
});
largeStage.addEventListener('pointercancel', function onLost(event) {
  fingers.delete(event.pointerId);
  if (large) takeGrip();
});
