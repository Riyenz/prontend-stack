// Motion graphics and transitions in the storyboard, added after board.js and before make.js. A shot is
// footage, made by the video model; motion, a HyperFrames composition from the repo's motion kit; or
// footage with a composition over it. This file says which in words and an icon, plays each
// composition live in the animatic, seeking its registered GSAP timeline in step with the playhead,
// and plays the transition into each shot with the two shots overlapping. The strip has a chip at each
// cut that names the transition and opens a menu to change it: the change plays at once, and goes to
// the agent with Send notes as a line, "Transition into shot 4: Fade 0.4 s".

// ---- The kinds of shot, in plain words with an icon.

const SHOT_KINDS = {
  'footage': {
    short: 'Filmed',
    words: 'Filmed look · made by the video model',
    icon: '<rect x="1.5" y="4.5" width="9" height="7" rx="1.5"/><path d="M10.5 7l4-2v6l-4-2"/>',
  },
  'motion': {
    short: 'Motion',
    words: 'Motion graphics',
    icon: '<rect x="2" y="2" width="7" height="7" rx="1.5"/><circle cx="11" cy="11" r="3.2"/>',
  },
  'footage+motion': {
    short: 'Filmed + graphics',
    words: 'Filmed look with graphics on top',
    icon: '<rect x="1.5" y="6" width="9" height="7" rx="1.5"/><path d="M10.5 8.5l4-2v6l-4-2"/><rect x="5" y="1.5" width="5" height="3" rx="1"/>',
  },
};

function kindOf(shot) {
  return SHOT_KINDS[shot.kind] ?? SHOT_KINDS.footage;
}

function kindIcon(shot) {
  const icon = element('span', 'board-kind-icon');
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round">' + kindOf(shot).icon + '</svg>';
  return icon;
}

// "logo" for motion/logo.html, "showcase-reel" for showcase-reel/index.html, with the part of it a
// shot plays, "showcase-reel, 0:03.2 – 0:04.6", when it plays a range.
function compositionName(composition) {
  const parts = composition.file.split('/');
  const name = (parts.at(-1) === 'index.html' && parts.length > 1 ? parts.at(-2) : parts.at(-1)).replace(/\.html$/, '');
  return composition.range ? name + ', ' + shotTime(composition.from) + ' – ' + shotTime(composition.to) : name;
}

// A shot's kind in words: motion graphics name their composition, and say they are built from the
// app's screens only when the shot shows real ones.
function kindWords(shot) {
  if (shot.kind !== 'motion') return kindOf(shot).words;
  return ['Motion graphics', shot.composition && compositionName(shot.composition), shot.realUI && 'built from the app\'s screens'].filter(Boolean).join(' · ');
}

// The shot's kind as a tag: its icon and its words, or its short name.
function kindTag(shot, { short = false } = {}) {
  const tag = element('span', 'board-kind');
  tag.dataset.kind = shot.kind ?? 'footage';
  tag.title = kindWords(shot);
  tag.append(kindIcon(shot), element('span', '', short ? kindOf(shot).short : kindWords(shot)));
  return tag;
}

// ---- Transitions: each shot's transitionIn, as built and as changed in this page.

const TRANSITION_TYPES = Object.keys(BOARD.transitions ?? {});
// The transition each shot was built with, so a change back takes its note away.
const builtJoins = Object.fromEntries(Object.values(BOARD.shots).map(function keepJoin(shot) { return [shot.label, { ...shot.transitionIn }]; }));

function joinSpec(shot) {
  return BOARD.transitions?.[shot.transitionIn?.type ?? 'cut'] ?? { name: 'Cut', seconds: 0 };
}

// "Fade 0.4 s", "Match".
function joinName(join) {
  const spec = BOARD.transitions[join.type];
  return spec.seconds ? spec.name + ' ' + Math.round(join.seconds * 10) / 10 + ' s' : spec.name;
}

function sameJoin(a, b) {
  return a.type === b.type && (a.seconds || 0) === (b.seconds || 0);
}

// Sets a shot's transition in this page: the strip, the animatic and the panel follow it.
function setJoin(shot, join) {
  const spec = BOARD.transitions[join.type];
  const built = builtJoins[shot.label];
  const keep = built.type === join.type;
  shot.transitionIn = {
    type: join.type,
    seconds: spec.seconds ? join.seconds : 0,
    color: spec.colour ? (keep && built.color) || shot.joinColour || '#000000' : null,
    direction: join.type === 'push' ? (keep && built.direction) || 'left' : null,
  };
  shot.transitionIn.name = joinName(shot.transitionIn);
}

// The transition the round was built with, which a clip made now follows.
function builtJoin(shot) {
  return builtJoins[shot.label] ?? shot.transitionIn ?? { type: 'cut' };
}

// A changed transition is a note on the shot it leads into, kept with the round's notes: a reload, or
// the tab following a build of the same round, plays it as chosen, and a note taken away puts the
// built one back. Returns whether any changed.
function syncJoins() {
  let changed = false;
  for (const shot of Object.values(BOARD.shots)) {
    const pin = shotNotes(shot.label, 'transition').pop();
    const join = pin?.transition ?? builtJoin(shot);
    if (sameJoin(join, shot.transitionIn)) continue;
    setJoin(shot, join);
    changed = true;
  }
  return changed;
}
syncJoins();

function chooseJoin(shot, join) {
  for (const pin of shotNotes(shot.label, 'transition').filter(function isUnsent(pin) { return !pin.sent; })) dropShotNote(pin);
  if (!sameJoin(join, builtJoin(shot))) {
    const seconds = BOARD.transitions[join.type].seconds ? join.seconds : 0;
    addShotNote(shot.label, { transition: { type: join.type, seconds }, text: 'Transition into shot ' + shot.n + ': ' + joinName({ type: join.type, seconds }) });
  }
  syncJoins();
  renderTimeline();
  if (boardView === 'script') renderScript();
  previewJoin(shot);
}

// Plays the cut into a shot: a second of the shot before, the transition, and a little after it.
function previewJoin(shot) {
  stopPlaying();
  const before = shotBefore(shot);
  playhead = Math.max(before ? before.in : 0, shot.in - 1);
  startPlaying(Math.min(shot.out - 0.02, shot.in + (shot.transitionIn.seconds || 0) + 0.8));
}

// What the agent reads for a note on a motion shot or a transition: the composition and its time, or
// the transitionIn to write. viewer.js adds these lines under the note.
function boardPinLines(pin) {
  const shot = BOARD.shots[pin.label];
  // A note on the graphics themselves has its own lines, from motion-notes.js.
  if (!shot || pin.motion) return [];
  const lines = [];
  if (pin.at !== undefined && shot.composition && !pin.transition) lines.push('  Composition: ' + FOLDER + '/' + shot.composition.file + ', at ' + Math.round(Math.max(0, pin.at - shot.in) * 10) / 10 + ' s into it. Edit that file for this note.');
  if (pin.transition) {
    const join = { type: pin.transition.type, ...(pin.transition.seconds ? { seconds: pin.transition.seconds } : {}) };
    lines.push('  Write on shot ' + shot.id + ' in ' + ROUND + '/' + shot.variant + '.board.json: "transitionIn": ' + JSON.stringify(join).replace(/,/g, ', ').replace(/:/g, ': ') + (join.type === 'cut' ? ', or leave transitionIn out.' : '.'));
  }
  return lines;
}

// ---- The chips between the strip's cards, and the menu one opens.

// A chip at each cut of the board on screen, once the concepts are past. placeJoinChips puts each where
// the shot it leads into starts on the lane. The button is the chip's target; the pill in it, what shows.
function joinChips(board) {
  if (BOARD.stage === 'concepts') return [];
  return board.labels.slice(1).map(function chipOf(label) {
    const shot = BOARD.shots[label];
    const chip = element('button', 'board-join');
    const pill = element('span', 'board-join-pill', BOARD.transitions[shot.transitionIn.type].name);
    if (BOARD.transitions[shot.transitionIn.type].seconds) pill.append(element('span', 'board-join-secs', ' ' + Math.round(shot.transitionIn.seconds * 10) / 10 + ' s'));
    chip.append(pill);
    chip.type = 'button';
    chip.dataset.shot = label;
    chip.dataset.type = shot.transitionIn.type;
    chip.dataset.changed = String(!sameJoin(shot.transitionIn, builtJoins[label]));
    chip.title = 'Into shot ' + shot.n + ': ' + shot.transitionIn.name + '. Click to change it';
    chip.setAttribute('aria-label', 'Transition into shot ' + shot.n + ', ' + shot.transitionIn.name);
    chip.setAttribute('aria-haspopup', 'menu');
    chip.addEventListener('click', function onChip(event) {
      event.stopPropagation();
      openJoinMenu(shot, chip);
    });
    return chip;
  });
}

// Over the gap before each chip's shot, as the lane lays its cards out; again when the timeline resizes.
function placeJoinChips() {
  for (const chip of timeline.querySelectorAll('.board-join')) {
    const card = chip.parentElement.querySelector('.board-block[data-shot="' + CSS.escape(chip.dataset.shot) + '"]');
    chip.style.left = card.offsetLeft - parseFloat(getComputedStyle(chip.parentElement).columnGap || '0') / 2 + 'px';
  }
}
new ResizeObserver(placeJoinChips).observe(timeline);

const joinMenu = element('div', 'board-join-menu');
joinMenu.id = 'board-join-menu';
joinMenu.setAttribute('role', 'menu');
joinMenu.hidden = true;
document.body.append(joinMenu);
let joinMenuFor = null;

// A tiny loop of the transition between the two real shots: the one before, as the strip shows it, gives
// way to this one as the transition does. A match cuts on the same picture, this shot's first frame.
function joinPreview(type, before, shot) {
  const preview = element('span', 'board-join-preview');
  preview.dataset.type = type;
  preview.setAttribute('aria-hidden', 'true');
  const face = function faceOf(item, className) {
    const part = element('span', className);
    const src = item && (shownMedia(item).picture?.src ?? item.thumb);
    if (src) part.style.backgroundImage = 'url("' + src + '")';
    return part;
  };
  preview.append(face(type === 'match' ? shot : before, 'board-join-a'), face(shot, 'board-join-b'));
  return preview;
}

function openJoinMenu(shot, chip) {
  joinMenuFor = { label: shot.label, chip: chip.dataset.shot };
  renderJoinMenu(shot);
  joinMenu.hidden = false;
  placeJoinMenu(chip);
  joinMenu.querySelector('[aria-checked="true"]')?.focus();
}

function closeJoinMenu(focusChip) {
  if (joinMenu.hidden) return;
  joinMenu.hidden = true;
  const label = joinMenuFor?.chip;
  joinMenuFor = null;
  if (focusChip && label) document.querySelector('.board-join[data-shot="' + CSS.escape(label) + '"]')?.focus();
}

// Over the chip, inside the window: above the strip on a desktop, from the screen's foot on a phone.
function placeJoinMenu(chip) {
  const box = chip.getBoundingClientRect();
  const width = joinMenu.offsetWidth;
  const left = Math.max(8, Math.min(innerWidth - width - 8, box.left + box.width / 2 - width / 2));
  joinMenu.style.left = left + 'px';
  joinMenu.style.top = Math.max(8, box.top - joinMenu.offsetHeight - 8) + 'px';
}

function renderJoinMenu(shot) {
  const head = element('div', 'board-join-head');
  head.append(element('strong', '', 'Into shot ' + shot.n), element('span', '', shot.beat || pretty(shot.id)));
  const list = element('div', 'board-join-list');
  const before = shotBefore(shot);
  for (const type of TRANSITION_TYPES) {
    const spec = BOARD.transitions[type];
    const chosen = shot.transitionIn.type === type;
    const item = element('div', 'board-join-item');
    const pick = element('button', 'board-join-pick');
    pick.type = 'button';
    pick.dataset.type = type;
    pick.setAttribute('role', 'menuitemradio');
    pick.setAttribute('aria-checked', String(chosen));
    const seconds = chosen ? shot.transitionIn.seconds : spec.seconds;
    pick.append(joinPreview(type, before, shot), element('span', 'board-join-name', spec.name), element('span', 'board-join-hint', joinHint(type, shot, before)));
    pick.addEventListener('click', function onPick() {
      chooseJoin(shot, { type, seconds });
      renderJoinMenu(shot);
    });
    item.append(pick);
    if (spec.seconds) {
      const length = element('div', 'board-join-length');
      length.setAttribute('role', 'group');
      length.setAttribute('aria-label', spec.name + ' length');
      for (const [step, glyph, name] of [[-0.1, '−', 'Shorter'], [0.1, '+', 'Longer']]) {
        const button = element('button', 'icon-button board-join-step', glyph);
        button.type = 'button';
        button.dataset.step = String(step);
        button.setAttribute('aria-label', name + ' ' + spec.name.toLowerCase());
        const next = Math.round((seconds + step) * 10) / 10;
        button.disabled = next < 0.1 || next > Math.min(2, shot.duration);
        button.addEventListener('click', function onStep() {
          chooseJoin(shot, { type, seconds: next });
          renderJoinMenu(shot);
        });
        length.append(button);
      }
      length.insertBefore(element('span', 'board-join-seconds', Math.round(seconds * 10) / 10 + ' s'), length.lastChild);
      item.append(length);
    }
    list.append(item);
  }
  joinMenu.replaceChildren(head, list);
}

// What each transition does here, in a few words.
function joinHint(type, shot, before) {
  if (type === 'match') {
    if (before && before.kind !== 'motion' && shot.kind === 'motion') return 'Shot ' + before.n + '\'s clip ends on this first frame';
    if (before && before.kind === 'motion' && shot.kind !== 'motion') return 'Starts from shot ' + before.n + '\'s last frame';
    return 'Cuts on the same picture';
  }
  return { cut: 'Straight to the next shot', fade: 'One melts into the next', dip: 'Through a colour', push: 'The next one slides in', zoom: 'Zooms through into the next' }[type];
}

// In the menu, the arrows move between the transitions, and Space and Enter press the one in focus
// instead of reaching the board's keys.
joinMenu.addEventListener('keydown', function onMenuKey(event) {
  event.stopPropagation();
  if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
  const picks = [...joinMenu.querySelectorAll('.board-join-pick')];
  const at = picks.indexOf(document.activeElement);
  picks[(at + (event.key === 'ArrowDown' ? 1 : picks.length - 1)) % picks.length]?.focus();
  event.preventDefault();
});
document.addEventListener('pointerdown', function onOutsideJoin(event) {
  if (!joinMenu.hidden && !event.target.closest('.board-join-menu, .board-join')) closeJoinMenu(false);
});
addEventListener('resize', function onJoinResize() { closeJoinMenu(false); });

// ---- The live animatic: a group a shot over the frame, its composition in an iframe and, while it
// is in a transition, its footage, so the shot before and the shot after both show.

const motionStage = element('div', 'motion-stage');
motionStage.setAttribute('aria-hidden', 'true');
motionStage.dataset.shown = 'false';
clipLayer.after(motionStage);
const motionColour = element('div', 'motion-colour');
motionStage.append(motionColour);
const motionGroups = new Map();
const sketchUrls = new Map();
const MOTION_EASES = {
  'power2.inOut': function cubic(p) { return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; },
};

// The composition as the iframe loads it: its own HTML with a base at its file, so the kit, GSAP and
// fonts beside it load, the timelines' registry, and the seek the build renders with.
// Where a composition is, from this page: in motion/ beside the round, or elsewhere in the project, which
// a page opened from a file reaches by its path and the studio server serves under project/.
function compositionUrl(shot) {
  const path = shot.composition.project && location.protocol !== 'file:' ? 'project/' + shot.composition.project : shot.composition.src ?? shot.composition.file;
  return new URL(path, location.href);
}

function compositionDoc(shot) {
  const base = compositionUrl(shot).href;
  const prelude = '<base href="' + base.replace(/"/g, '&quot;') + '"><script>window.__timelines = window.__timelines || {};'
    + 'window.__seekComposition = function seekComposition(id, t) {'
    + 'for (const clip of document.querySelectorAll(".clip[data-start]")) {'
    + 'const start = Number(clip.getAttribute("data-start")) || 0; const length = Number(clip.getAttribute("data-duration"));'
    + 'clip.style.visibility = t >= start && (!(length > 0) || t < start + length) ? "" : "hidden"; }'
    + 'window.__timelines[id].seek(t, false); };<\/script>';
  const html = shot.composition.html;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, function withPrelude(tag) { return tag + prelude; }) : prelude + html;
}

function motionGroup(shot) {
  if (motionGroups.has(shot.label)) return motionGroups.get(shot.label);
  const box = element('div', 'motion-shot');
  box.dataset.shot = shot.label;
  // loaded settles once the composition's page has loaded, ready or not.
  const group = { label: shot.label, box, video: null, image: null, frame: null, ready: false, wanted: null, loaded: Promise.resolve() };
  if (shot.composition) {
    const frameEl = document.createElement('iframe');
    frameEl.className = 'motion-frame';
    frameEl.title = 'Motion graphics of shot ' + shot.n;
    frameEl.tabIndex = -1;
    frameEl.width = String(shot.composition.width);
    frameEl.height = String(shot.composition.height);
    group.loaded = new Promise(function onLoaded(resolve) {
      frameEl.addEventListener('load', function onComposition() {
        group.ready = typeof frameEl.contentWindow.__timelines?.[shot.composition.id]?.seek === 'function';
        if (!group.ready) console.warn('Shot ' + shot.n + '\'s composition registered no timeline "' + shot.composition.id + '".');
        if (group.wanted !== null) seekGroup(group, shot, group.wanted);
        resolve();
      });
    });
    frameEl.srcdoc = compositionDoc(shot);
    box.append(frameEl);
    group.frame = frameEl;
  }
  motionStage.append(box);
  motionGroups.set(shot.label, group);
  scaleMotion();
  return group;
}

// Each composition of a board, loaded ahead so it plays at once.
function prepareMotion(board) {
  for (const label of board.labels) {
    if (BOARD.shots[label].composition) motionGroup(BOARD.shots[label]);
  }
}

// Compositions are drawn at their own size, scaled to the frame.
function scaleMotion() {
  const width = motionStage.clientWidth;
  if (!width) return;
  for (const group of motionGroups.values()) {
    const shot = BOARD.shots[group.label];
    if (group.frame) group.frame.style.transform = 'scale(' + width / shot.composition.width + ')';
  }
}
new ResizeObserver(scaleMotion).observe(motionStage);

// A composition holds its last frame while the next shot's transition plays over it: a .clip shows only
// before its end, so the seek stops just short of it.
const LAST_MOMENT = 0.001;

function seekGroup(group, shot, t) {
  group.wanted = t;
  if (!group.ready) return;
  try {
    group.frame.contentWindow.__seekComposition(shot.composition.id, (shot.composition.from || 0) + Math.max(0, Math.min(t, shot.composition.duration - LAST_MOMENT)));
  }
  catch (error) {
    group.ready = false;
    console.warn('Shot ' + shot.n + '\'s composition could not seek: ' + (error?.message || error));
  }
}

// Seconds into a clip at a moment of its shot: a clip that ends on the next shot's first frame, for a
// match, plays so its end lands on the cut.
function clipLead(shot, clip) {
  return clip?.endsOn ? Math.max(0, (clip.seconds || shot.duration) - shot.duration) : 0;
}

// The sketch of a shot as a picture, its labels hidden, for a shot in a transition. The frame's page
// keeps every sketch in its SCREENS.
function sketchUrl(shot) {
  if (sketchUrls.has(shot.label)) return sketchUrls.get(shot.label);
  let svg = '';
  try { svg = frame.contentWindow.eval('typeof SCREENS === "object" ? SCREENS : {}')[shot.label] ?? ''; }
  catch {}
  const url = svg ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace(/<svg\b[^>]*>/, function withStyle(tag) { return tag + '<style>text, .leader, .band { display: none !important; }</style>'; })) : shot.thumb;
  sketchUrls.set(shot.label, url);
  return url;
}

// A group's video of a shot's clip, for the footage in a transition.
function footageVideo(group, clip) {
  if (!group.video) {
    group.video = element('video', 'motion-footage');
    group.video.muted = true;
    group.video.playsInline = true;
    group.video.preload = 'auto';
    group.box.prepend(group.video);
  }
  if (group.video.dataset.src !== clip.src) {
    group.video.dataset.src = clip.src;
    group.video.src = clip.src;
  }
  return group.video;
}

// What a shot's footage shows at a moment, in its group: its clip, its picture or its sketch, each as
// the main frame plays it. Playing, the clip plays; at rest it holds at that moment.
function drawFootage(group, shot, at) {
  const media = playedMedia(shot);
  const into = at - shot.in;
  if (media.clip) {
    if (group.image) group.image.hidden = true;
    const video = footageVideo(group, media.clip);
    video.hidden = false;
    const want = into + clipLead(shot, media.clip);
    if (!playing) {
      video.pause();
      if (Math.abs(video.currentTime - heldTime(video, want)) > 0.001) video.currentTime = heldTime(video, want);
      return;
    }
    if (Math.abs(video.currentTime - want) > 0.12) video.currentTime = want;
    if (video.paused) video.play().catch(function noPlay() {});
    return;
  }
  if (group.video) {
    group.video.pause();
    group.video.hidden = true;
  }
  if (!group.image) {
    group.image = element('img', 'motion-footage');
    group.image.alt = '';
    group.box.prepend(group.image);
  }
  const src = media.picture ? media.picture.src : sketchUrl(shot);
  if (group.image.getAttribute('src') !== src) group.image.src = src;
  group.image.hidden = false;
  moveFrame(group.image, shot.kind === 'motion' ? null : shot, Math.max(0, Math.min(1, into / shot.duration)));
}

// What the motion layer waits on before the frame at rest shows a moment: each composition it shows
// loaded, and in a transition each clip seeked to its frame.
function motionPending(board, at) {
  const join = joinAt(board, at);
  const pending = [];
  for (const item of join ? [join.from, join.to] : [shotAt(board, at)]) {
    if (graphicsShown(item)) pending.push(motionGroup(item).loaded);
    const clip = join && !(item.kind === 'motion' && graphicsShown(item)) ? playedMedia(item).clip : null;
    if (clip) pending.push(seekVideo(footageVideo(motionGroup(item), clip), at - item.in + clipLead(item, clip)));
  }
  return pending;
}

function hideFootage(group) {
  if (group.video) {
    group.video.pause();
    group.video.hidden = true;
  }
  if (group.image) group.image.hidden = true;
}

// A side of a transition at progress p, 0 to 1: its opacity and transform, from the table's keys.
function joinStyle(keys, p, direction) {
  if (!keys) return { opacity: '', transform: '' };
  const [from, to] = keys.span ?? [0, 1];
  const local = Math.max(0, Math.min(1, (p - from) / (to - from)));
  const eased = (MOTION_EASES[BOARD.ease] ?? MOTION_EASES['power2.inOut'])(local);
  const value = function value(pair, rest) { return pair ? pair[0] + (pair[1] - pair[0]) * eased : rest; };
  let x = value(keys.x, 0);
  let y = value(keys.y, 0);
  if (direction === 'right') x = -x;
  if (direction === 'up') [x, y] = [0, x];
  if (direction === 'down') [x, y] = [0, -x];
  const scale = value(keys.scale, 1);
  return { opacity: keys.opacity ? String(value(keys.opacity, 1)) : '', transform: 'translate(' + x + '%, ' + y + '%) scale(' + scale + ')' };
}

// The transition playing at a moment of a board: { from, to, p }, or null between transitions.
function joinAt(board, at) {
  const shot = shotAt(board, at);
  const seconds = shot.transitionIn?.seconds || 0;
  if (!seconds || at < shot.in || at >= shot.in + seconds) return null;
  const from = shotBefore(shot);
  return from ? { from, to: shot, p: (at - shot.in) / seconds } : null;
}

// Draws the motion layer for the board at a moment while it plays: the transition with both shots, or
// the shot's composition over its footage. null hides it.
function composeMotion(board, at) {
  if (!board) {
    motionStage.dataset.shown = 'false';
    for (const group of motionGroups.values()) {
      group.box.dataset.shown = 'false';
      hideFootage(group);
    }
    soundEffects([], 0);
    return;
  }
  const shot = shotAt(board, at);
  const join = joinAt(board, at);
  const drawn = new Set();
  const draw = function draw(item, footage, style, layer) {
    const group = motionGroup(item);
    drawn.add(group);
    group.box.dataset.shown = 'true';
    group.box.style.zIndex = String(layer);
    group.box.style.opacity = style.opacity;
    group.box.style.transform = style.transform;
    const graphics = graphicsShown(item);
    if (footage && !(item.kind === 'motion' && graphics)) drawFootage(group, item, at);
    else hideFootage(group);
    if (group.frame) group.frame.hidden = !graphics;
    if (graphics) seekGroup(group, item, at - item.in);
  };
  if (join) {
    const spec = joinSpec(join.to);
    motionColour.style.background = join.to.transitionIn.color || join.to.joinColour || '#000000';
    motionColour.hidden = false;
    draw(join.from, true, joinStyle(spec.out, join.p, join.to.transitionIn.direction), spec.top === 'out' ? 3 : 2);
    draw(join.to, true, joinStyle(spec.in, join.p, join.to.transitionIn.direction), spec.top === 'out' ? 2 : 3);
  }
  else {
    motionColour.hidden = true;
    if (graphicsShown(shot)) draw(shot, false, { opacity: '', transform: '' }, 2);
  }
  for (const group of motionGroups.values()) {
    if (drawn.has(group)) continue;
    group.box.dataset.shown = 'false';
    hideFootage(group);
  }
  motionStage.dataset.shown = String(drawn.size > 0);
  motionStage.dataset.join = join ? join.to.transitionIn.type : '';
  soundEffects([...drawn].map(function shotOf(group) { return BOARD.shots[group.label]; }), at);
}

// ---- A composition's sound effects, in step with the playhead while it plays, under the Sound switch.

const effectSounds = new Map();

// Each effect of the shots on screen sounds while the composition's time is inside it, from where it
// should be by then; any other stops.
function soundEffects(shots, at) {
  const sounding = new Set();
  for (const shot of voiceOn && playing ? shots : []) {
    const composition = shot.composition;
    const time = (composition?.from || 0) + Math.max(0, Math.min(at - shot.in, (composition?.duration ?? 0) - LAST_MOMENT));
    for (const [index, effect] of (composition?.effects ?? []).entries()) {
      const into = time - effect.start;
      if (into < 0 || (effect.duration !== null && into >= effect.duration)) continue;
      const key = shot.label + ' ' + index;
      sounding.add(key);
      let audio = effectSounds.get(key);
      if (!audio) {
        audio = new Audio(new URL(effect.src, compositionUrl(shot)).href);
        audio.preload = 'auto';
        audio.volume = Math.max(0, Math.min(1, effect.volume));
        effectSounds.set(key, audio);
      }
      const want = (effect.mediaStart || 0) + into;
      if (Math.abs(audio.currentTime - want) > 0.15) audio.currentTime = want;
      if (audio.paused) audio.play().catch(function noPlay() {});
    }
  }
  for (const [key, audio] of effectSounds) {
    if (!sounding.has(key) && !audio.paused) audio.pause();
  }
}

// ---- The panel: a motion shot's Story and Make, and a filmed shot's clip that ends on a match.

// The clip step's line for a filmed shot whose next shot matches into it.
function matchEndLine(shot) {
  const labels = boardOf(shot.variant).labels;
  const next = BOARD.shots[labels[labels.indexOf(shot.label) + 1]];
  if (!next || builtJoin(next).type !== 'match' || next.kind !== 'motion' || shot.kind === 'motion') return '';
  return 'Ends on shot ' + next.n + '\'s first frame';
}

function playShotButton(shot) {
  const play = element('button', 'text-button board-play-move', '▶ Play the shot');
  play.type = 'button';
  play.addEventListener('click', function onPlayMotion() { playShot(shot); });
  return play;
}

// What a motion shot is made of, for its Story tab.
function motionStory(shot) {
  const card = element('div', 'board-motion');
  if (shot.composition) card.append(element('p', 'board-step-note', shot.composition.file + (shot.composition.range ? ', ' + shotTime(shot.composition.from) + ' – ' + shotTime(shot.composition.to) + ' of it' : ' · ' + secondsWords(shot.composition.duration)) + ' · its still at ' + shotTime(shot.poster ?? 0)));
  else card.append(element('p', 'board-step-note', 'Not built yet: the next round writes ' + 'motion/' + shot.id + '.html.'));
  if (BOARD.stage === 'board' && shot.composition) card.append(actions(playShotButton(shot)));
  return card;
}

// A motion shot's Make tab: nothing to make or pay for. Its narrator line is read with the others.
function motionMakeSteps(shot, voice) {
  const steps = [];
  if (shot.vo) {
    const item = stepCard(1, 'Voice', 'The narrator reads this line with the others, in the Make view.', voice);
    if (shot.voice) item.append(take(boardSeconds(shot.voice.seconds) + ' · ' + shot.voice.name, 'Play the voice', function onPlay() { playVoice(shot); }));
    steps.push(item);
  }
  const card = element('li', 'board-step board-motion-step');
  card.dataset.state = 'motion';
  card.append(element('p', 'board-motion-line', 'Motion graphics · ' + (resultMode ? 'plays live here' : 'its still on Blockout, live on Result') + '. Rendered with the whole film at export.'));
  if (shot.composition) card.append(element('p', 'board-step-note', shot.composition.file + (BOARD.motionKit ? ', built with ' + BOARD.motionKit : '')), actions(playShotButton(shot)));
  steps.push(card);
  return steps;
}

// A motion row of the Make view: one cell across the picture and the clip.
function motionMakeCell(shot) {
  const cell = element('div', 'make-cell');
  cell.dataset.kind = 'motion';
  cell.dataset.state = 'motion';
  cell.append(kindTag(shot), element('p', 'make-line', 'Motion graphics · plays live here. Rendered with the whole film at export.'));
  return cell;
}

// ---- Wiring.

document.addEventListener('studio:show', function onMotionShow() {
  const shot = currentShot();
  if (shot) prepareMotion(boardOf(shot.variant));
});
document.addEventListener('keydown', function onJoinKey(event) {
  if (event.key === 'Escape' && !joinMenu.hidden) {
    event.preventDefault();
    event.stopImmediatePropagation();
    closeJoinMenu(true);
  }
}, true);
// A transition note taken away, or edited in the notes list, plays the transition it leaves.
new MutationObserver(function onJoinNotes() {
  if (!syncJoins() || playing) return;
  renderTimeline();
  if (boardView === 'script') renderScript();
}).observe(notesList, { childList: true, subtree: true, characterData: true });
requestAnimationFrame(function prepareFirst() {
  prepareMotion(currentBoard());
});
