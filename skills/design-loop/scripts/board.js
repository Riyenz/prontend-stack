// The storyboard in Prontend Studio, added after viewer.js in a storyboard round. BOARD holds each
// shot by label in play order: its fields, its timing, its prompts, the marks over its frame, a small
// picture, its words for people who do not work in video, and for a shot drawn in 3D, its set. This
// file adds the timeline with the animatic under the stage, the shot panel on the right, the A/V
// script view, and the live 3D set a shot's camera move plays on. Notes, pins, Send, Final, rounds
// and the theme stay viewer.js's: a note at a moment and an approval are notes like any other, so they
// reach the agent the same way. A clip and a take of the voice-over run the storyboard's clip.mjs and
// voice.mjs in the studio server on this Mac, each on the model picked for its step; what comes back
// shows in the open page at once, and the tab then follows the round they build again, on the same
// shot, tab and scroll. The panel speaks plainly (the narrator, text on screen, a clip); the A/V script
// keeps the film terms.

const BOARD_VOICE_KEY = 'prontend-studio:storyboard-voice';
const BOARD_TAB_KEY = 'prontend-studio:storyboard-tab';
const BOARD_LABELS = Object.keys(BOARD.shots);
// 'board' shows the frame; 'script' the A/V script; 'sound' the voice-over and the music, which sound.js
// draws; 'reel', on the concepts page, a video the user likes, which reel.js draws; 'make' every shot's picture and clip, which make.js draws; 'export' Ready to post, the posts ready.js draws over the whole film film.js renders. A script round, with no frames yet,
// opens on the script, a sound round on the sound, and the Make step on Make. The step bar is the way between them.
const BOARD_VIEWS = BOARD.stage === 'board' ? ['board', 'script', 'sound', 'make', 'export'] : BOARD.stage === 'sound' ? ['board', 'script', 'sound'] : BOARD.reelOnly ? ['reel'] : BOARD.stage === 'concepts' ? ['board', 'script', 'reel'] : ['board', 'script'];
const HOME_VIEW = ['script', 'sound'].includes(BOARD.stage) ? BOARD.stage : BOARD.stage === 'board' && roundState() === 'make' ? 'make' : 'board';
let boardView = BOARD_VIEWS.includes(start.get('b')) ? start.get('b') : HOME_VIEW;
// On Make, the film in the table's place: the board's own frame and timeline, on Result, so what is
// made so far can be watched without leaving the step. The Film tab or Space opens it; the Shots
// tab, Esc or another view goes back to the table.
let makeFilm = false;

// Whether the frame is on screen: on the Board view, and on Make while its film shows.
function frameOnScreen() {
  return boardView === 'board' || (boardView === 'make' && makeFilm);
}
// Seconds into the board on screen, where Play starts and a note at a moment lands.
let playhead = 0;
// While the animatic plays: { variant, from, startedAt, label }.
let playing = null;
// Sound in the animatic, one switch: each shot's line of the voice-over, the draft voice (draft.js) for
// a line with none yet, and the music under them.
let voiceOn = true;
try { voiceOn = localStorage.getItem(BOARD_VOICE_KEY) !== 'off'; }
catch {}
// The jobs of the Make tab and the Make view by "<label> <kind>", kind picture, voice or clip, and a
// take of the voice-over by "<variant> voice", one for all the board's lines: { key,
// label, kind, model, path, body, what, doing, expected, offline, land, batch, state, starting,
// started, text, controller, landed, quiet }, state running or waiting in line, starting while a
// running one waits for the studio's first word, batch 'all' when Make all started it (make.js). A job
// leaving the line, made or not, says so with studio:job-end, { job, made }, which Make all follows.
// jobEnds holds how one that didn't work ended, { text }, until the next job of that shot and
// kind. spentHere adds up what came back while the page is open, at its cost.
const MAX_JOBS = 4;
const jobs = new Map();
const jobEnds = new Map();
let spentHere = 0;

function jobKey(label, kind) {
  return label + ' ' + kind;
}

function jobOf(label, kind) {
  return jobs.get(jobKey(label, kind)) ?? null;
}

function boardBusy() {
  return jobs.size > 0 || document.body.dataset.uploading === 'true';
}

function boardSeconds(value) {
  return Math.round(value * 10) / 10 + ' s';
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function boardOf(variant) {
  return BOARD.boards.find(function isBoard(board) { return board.variant === variant; }) ?? BOARD.boards[0];
}

function currentShot() {
  return BOARD.shots[currentLabel()] ?? null;
}

function currentBoard() {
  const shot = currentShot();
  return boardOf(shot ? shot.variant : BOARD.boards[0].variant);
}

function shotAt(board, seconds) {
  const labels = board.labels;
  return BOARD.shots[labels.find(function covers(label) { return BOARD.shots[label].out > seconds; }) ?? labels[labels.length - 1]];
}

function showShot(label) {
  for (const [groupIndex, group] of groups.entries()) {
    const screenIndex = group.screens.findIndex(function isShot(screen) { return screen.label === label; });
    if (screenIndex >= 0) {
      show(groupIndex, screenIndex);
      return;
    }
  }
}

function modelName(id) {
  return [...BOARD.models, ...BOARD.speakingModels].find(function isModel(model) { return model.id === id; })?.name ?? id;
}

// The video model the clips are made on: the one picked in the Make step, for the whole video, and for a shot
// where someone speaks on camera the one picked for those (talking.js).
function clipModel(shot = null) {
  if (shot?.onCamera) return speakingModel();
  return BOARD.models.find(function isModel(model) { return model.id === BOARD.picks.clip; }) ?? BOARD.models[0];
}

// The take of its clip a shot plays, in the animatic, the film and the export: the chosen one, BOARD's
// clipChosen, while it is of the motion prompt as it is. A new take is chosen as it lands. A take of an
// older prompt only lists. A take from an earlier picture plays, marked, until a new one is made.
function clipToPlay(shot) {
  return (shot.clips ?? []).find(function isChosen(clip) { return clip.file === shot.clipChosen && !clip.stale; }) ?? null;
}

// Whether a shot has its clip: a take chosen, of its motion prompt as it is, from any model or round,
// even one made from an earlier picture. The one count of clips: the step bar, the Make cards, Make
// all, Ready to post and the phone all go by it.
function hasClip(shot) {
  return Boolean(clipToPlay(shot));
}

// "Clip 2", a take's name.
function takeName(clip) {
  return 'Clip ' + (clip.take ?? '');
}

// Plays another take of a shot: here at once, and kept for the video through the studio, so the film
// and the export play it too. It costs nothing.
function chooseClip(shot, clip) {
  if (shot.clipChosen === clip.file) return;
  shot.clipChosen = clip.file;
  const voiced = shot.onCamera && (clip.speech === 'clip' || clip.own?.sound || shot.speech.by === 'clip');
  renderBoard();
  const command = 'clip.mjs ' + FOLDER + ' --round ' + ROUND + ' --shot ' + shot.label + ' --use ' + clip.file;
  if (!studioKnown()) {
    showToast(takeName(clip) + ' plays here. The studio isn\'t set up on this Mac: ask your agent to run ' + command + ' to keep it.');
    return;
  }
  studioFetch('/clip', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ round: ROUND, label: shot.label, use: clip.file }) })
    .then(function read(response) { return response.text(); })
    .then(function kept(text) {
      const failed = text.split('\n').filter(Boolean).map(function parse(line) { return JSON.parse(line); }).find(function isError(event) { return event.type === 'error'; });
      showToast(failed ? 'Could not keep ' + takeName(clip) + ': ' + failed.text : 'Shot ' + shot.n + ' plays ' + takeName(clip) + '.');
      if (voiced && !failed) lengthsChanged = true;
      followPendingRound();
      followLengths();
    })
    .catch(function lost() { showToast(takeName(clip) + ' plays here. Couldn\'t reach the studio on ' + studioPlace() + ': ask your agent to run ' + command + ' to keep it.'); });
}

// Whether a clip started from another picture than the one now chosen for its shot: the user picked or
// made a new picture since. A picture carried into a later round is a copy under that round's name,
// with the same key, the hash of its bytes: the same picture.
function fromEarlierPicture(shot, clip) {
  if (!clip?.still) return false;
  const picture = chosenPicture(shot);
  return Boolean(picture) && picture.file !== clip.still && !(picture.key && picture.key === clip.stillKey);
}

// The picture a clip started from, as a small image's src: from this round's pictures, else from the
// shot's takes. null when neither has it.
function stillSrc(shot, file) {
  if (!file) return null;
  return resultByFile(file)?.src ?? (shot.attempts?.picture ?? []).find(function isFile(attempt) { return attempt.files?.includes(file); })?.src ?? null;
}

// "Made from an earlier picture", with that picture small, under a clip the chosen picture replaced.
function earlierPictureNote(shot, clip, className) {
  const note = element('p', className);
  note.dataset.earlier = 'true';
  const src = stillSrc(shot, clip.still);
  if (src) {
    const image = element('img');
    image.src = src;
    image.alt = '';
    note.append(image);
  }
  note.append(element('span', '', 'Made from an earlier picture'));
  note.title = 'This clip starts from ' + clip.still + '. The chosen picture is newer: make a clip from it. The old clip plays until then, and stays in the takes.';
  return note;
}

// A shot's chosen picture, { src, file, key, title }: the one picked, on the canvas or in the Make view, or
// last made, else the newest made, else the still an earlier round's clip started from, while the
// sketch is the same. It plays when the shot has no clip, and a clip starts from it. title says which
// picture it is.
function chosenPicture(shot) {
  const result = chosenResult(shot.label);
  if (result) return { src: result.src, file: result.file, key: result.key ?? null, title: resultName(result.file).toLowerCase() };
  const old = shot.oldPicture;
  return old && (old.sameSketch || lastResult[shot.label] === oldPictureFile(shot)) ? { src: old.src, file: oldPictureFile(shot), title: 'the picture ' + roundLabel(old.round + '.html') + ' made' } : null;
}

// What a shot shows in the animatic and on the strip: { kind, clip, picture },
// kind 'clip' for the take of its clip it plays, 'picture' for its chosen picture, which the camera move
// plays over, 'sketch', or 'motion' for motion graphics, which play live. Result shows the film;
// Blockout the plan, where every shot is its sketch and a motion shot its composition's still.
function shownMedia(shot) {
  if (!resultMode) return { kind: 'sketch' };
  if (shot.kind === 'motion') return { kind: 'motion' };
  const clip = clipToPlay(shot);
  if (clip) return { kind: 'clip', clip };
  const picture = chosenPicture(shot);
  return picture ? { kind: 'picture', picture } : { kind: 'sketch' };
}

// What plays now for a shot: while one shot plays on its own, a filmed shot's sketch with its camera
// move, or a motion shot's graphics.
function playedMedia(shot) {
  if (!playing?.sketch) return shownMedia(shot);
  return { kind: shot.kind === 'motion' ? 'motion' : 'sketch' };
}

// Whether a shot's motion graphics show on the frame: a motion shot's when it plays them, and a
// filmed shot's layer on top over its footage, on Result.
function graphicsShown(shot) {
  if (!shot.composition) return false;
  return shot.kind === 'motion' ? playedMedia(shot).kind === 'motion' : resultMode && !playing?.sketch;
}

// Whether anything in the board is made: a picture, a clip or an earlier round's still.
function boardMade() {
  return results.length > 0 || Object.values(BOARD.shots).some(function isMade(shot) { return clipToPlay(shot) || shot.oldPicture; });
}

function shotBefore(shot) {
  const labels = boardOf(shot.variant).labels;
  return BOARD.shots[labels[labels.indexOf(shot.label) - 1]] ?? null;
}

// What a clip of the shot starts from, and whether it can be made: { ready, still, text }. A drawn
// still is the shot's chosen picture. A match out of motion graphics starts from their last frame; a
// match out of a filmed shot, as a shot that continues it, from its clip's last frame. Both follow the
// transition the round was built with, as the clip is made from the round.
function startImageFor(shot) {
  const before = shotBefore(shot);
  const match = builtJoin(shot).type === 'match' && before;
  if (match && before.kind === 'motion') {
    return before.composition ? { ready: true, still: null, text: 'Starts from the last frame of shot ' + before.n + '\'s motion graphics.' } : { ready: false, still: null, text: 'Needs shot ' + before.n + '\'s motion graphics first: its last frame starts this one.' };
  }
  if (shot.continues || match) {
    const clip = before && ((clipToPlay(before)?.lastFrame ? clipToPlay(before) : null) ?? before.clips.find(function hasLast(item) { return !item.own && !item.stale && item.lastFrame; }));
    // Real footage goes to a model only from a press on this shot's own button.
    if (clip?.own) return { ready: false, own: true, still: null, text: 'Shot ' + before.n + ' is real footage. Its last picture would go to the video model.' };
    return clip ? { ready: true, still: null, text: 'Starts from the last frame of shot ' + before.n + '\'s clip.' } : { ready: false, still: null, text: 'Needs shot ' + (before ? before.n : '?') + '\'s clip first: its last frame starts this one.' };
  }
  if (shot.still === 'frame') return { ready: true, still: null, text: 'Starts from the sketch, with the real app screen in it. No picture to make.' };
  // The chosen picture already shows the people, so a clip waits on nothing else.
  const picture = chosenPicture(shot);
  if (picture) return { ready: true, still: picture.file, text: 'Starts from ' + picture.title + ', ' + picture.file + '.' };
  return { ready: false, still: null, text: 'Needs the picture first, from step 1.' };
}

// ---- The cast: the people of a shot, each kept the same from shot to shot by their approved look,
// which the shot's picture sends with its sketch.

// A person of the cast as BOARD has them, or null.
function castPerson(id) {
  return (BOARD.cast ?? []).find(function isPerson(person) { return person.id === id; }) ?? null;
}

// The approved look of a person, { file, src, ... }, or null.
function approvedLook(person) {
  return person?.options.find(function isApproved(option) { return option.file === person.approved; }) ?? null;
}

// The people of a shot: { id, name, pronoun, look }, look their approved one or null.
function shotPeople(shot) {
  return (shot.cast ?? []).map(function personOf(id) {
    const person = castPerson(id);
    return { id, name: person?.name ?? pretty(id), pronoun: person?.pronoun ?? 'their', look: approvedLook(person) };
  });
}

// The people of a shot's picture with no approved look yet: the picture describes them in words, so
// they may look different from shot to shot. A shot that starts from the real screen, or from the shot
// before's last frame, has no picture.
function missingLooks(shot) {
  if (shot.still === 'frame' || shot.continues) return [];
  return shotPeople(shot).filter(function isMissing(person) { return !person.look; });
}

const SUBJECTS = { her: 'she', his: 'he', their: 'they' };

// "Joy's look isn't approved yet, so she may look different from shot to shot. Approve her look": a
// calm line under a Make button, whose last words open her card in the Cast. A picture never waits for
// a look.
function looksLine(people, className) {
  const one = people.length === 1;
  const line = element('p', className);
  line.dataset.looks = people.map(function idOf(person) { return person.id; }).join(' ');
  const link = element('button', 'text-button board-looks-link', 'Approve ' + (one ? people[0].pronoun + ' look' : 'their looks'));
  link.type = 'button';
  link.title = 'Open ' + people[0].name + ' in the Cast, at the top of the Make view';
  link.addEventListener('click', function onLooks() { showCastPerson(people[0].id); });
  line.append(listWords(people.map(function owner(person) { return person.name + '\'s'; })) + (one ? ' look isn\'t' : ' looks aren\'t') + ' approved yet, so ' + (one ? SUBJECTS[people[0].pronoun] ?? 'they' : 'they') + ' may look different from shot to shot. ', link);
  return line;
}

// "Use as Joy's look" for each person of the shot with no approved look: the picture becomes their
// look, which costs nothing, and their pictures send it from then on.
function useAsLookButtons(shot, file, className) {
  if (!file || !GENERATED) return [];
  return missingLooks(shot).map(function useButton(person) {
    const button = element('button', 'tool quiet ' + className, 'Use as ' + person.name + '\'s look');
    button.type = 'button';
    button.dataset.focus = shot.label + ' use look ' + person.id;
    button.title = 'Approve this picture, ' + file + ', as ' + person.name + '\'s look: every picture of ' + person.name + ' sends it from now on. It costs nothing';
    button.addEventListener('click', function onUse() { useAsLook(person.id, file); });
    return button;
  });
}

// The shot a shot's picture continues from, whose chosen picture goes with its sketch, or null.
function followedShot(shot) {
  return shot.follows ? BOARD.shots[shot.follows] ?? null : null;
}

// Why a shot's picture cannot be made yet, beyond its sketch: { line, follows }, or null, follows when
// it waits for the picture of the shot it continues from, which Make all makes first. A look not
// approved yet never stops it.
function pictureWaits(shot) {
  const followed = followedShot(shot);
  if (followed && !chosenPicture(followed)) return { line: 'Make shot ' + followed.n + '\'s picture first: this shot continues from it, so it goes with the sketch.', follows: true };
  if (GENERATED && !modelFor(shot.label)) return { line: 'No picture model on Atlas Cloud takes the ' + imagesSent(shot.label) + ' images this shot sends. Take a person or the shot before out of it.' };
  return null;
}

// The picture picked for each shot, kept for this round file, so a reload, or the tab following a
// build of the same round, starts its clips from the same one.
const PICKS_KEY = 'prontend-studio:pictures:' + decodeURIComponent(location.pathname);
try {
  for (const [label, file] of Object.entries(JSON.parse(localStorage.getItem(PICKS_KEY) ?? '{}'))) {
    if (resultByFile(file)?.label === label || oldPictureFile(BOARD.shots[label]) === file) lastResult[label] = file;
  }
}
catch {}
document.addEventListener('studio:results', function keepPicks() {
  try { localStorage.setItem(PICKS_KEY, JSON.stringify(lastResult)); }
  catch {}
});

// The file of the picture an earlier round made for a shot, or null.
function oldPictureFile(shot) {
  return shot?.oldPicture?.src.split('/').pop() ?? null;
}

// Chooses the picture an earlier round made from another sketch, so the clip starts from it.
function pickOldPicture(shot) {
  lastResult[shot.label] = oldPictureFile(shot);
  document.dispatchEvent(new CustomEvent('studio:results'));
  renderBoard();
}

// Picks a made picture as its shot's chosen one; on the canvas at once when that shot is on screen.
// studio:picked tells Make all, whose clip may wait for the pick.
function pickPicture(result) {
  if (result.label === currentLabel()) setResultOnCanvas(result);
  else {
    lastResult[result.label] = result.file;
    renderResults();
  }
  document.dispatchEvent(new CustomEvent('studio:picked', { detail: { label: result.label } }));
}

// The notes a shot carries of one kind: approve, unlock or model.
function shotNotes(label, kind) {
  return notes.pins.filter(function isKind(pin) { return pin.label === label && pin[kind]; });
}

function addShotNote(label, fields) {
  const pin = { label, device: 'image', ...WHOLE_SCREEN, sent: false, ...fields };
  notes.pins.push(pin);
  saveNotes();
  return pin;
}

function dropShotNote(pin) {
  notes.pins = notes.pins.filter(function isOther(other) { return other !== pin; });
  saveNotes();
}

// Approve locks a shot: a note asks the agent to set "approved" and leave the shot as it is. Pressed
// again before Send, it takes the note back. A locked shot offers Unlock instead. A script round has no
// frames to lock yet: its approval is the whole script's, the studio's pick.
function toggleApprove(label) {
  const shot = BOARD.shots[label];
  if (!shot || BOARD.stage !== 'board') return;
  if (shot.approved) {
    const unlock = shotNotes(label, 'unlock')[0];
    if (unlock && !unlock.sent) dropShotNote(unlock);
    else if (!unlock) addShotNote(label, { unlock: true, text: 'Unlock this shot: set "approved" to false, so the next round may change it.' });
    return;
  }
  const approval = shotNotes(label, 'approve')[0];
  if (approval && !approval.sent) {
    dropShotNote(approval);
    showToast('Shot ' + shot.n + ' is no longer approved.');
    return;
  }
  if (approval) return;
  addShotNote(label, { approve: true, text: 'Approve this shot: set "approved": true and copy it unchanged into every later round.' });
  showToast('Shot ' + shot.n + ' approved. Send notes to lock it.');
}

// A note on the shot at the playhead, at that moment.
function noteAtPlayhead() {
  const board = currentBoard();
  const shot = shotAt(board, playhead);
  stopPlaying();
  if (shot.label !== currentLabel()) showShot(shot.label);
  closeNote(true);
  openNote({ pin: { label: shot.label, device: 'image', ...WHOLE_SCREEN, at: Math.round(playhead * 10) / 10, text: '', sent: false }, chain: [] });
}

async function copyToClipboard(text, what) {
  if (phoneLayout()) await copyOut(text, '');
  else if (await writeClipboard(text)) showToast('Copied the ' + what + '.');
  else showToast('The browser blocked the clipboard.');
}

// ---- Layout: the timeline under the stage, the shot in the studio's right panel, the view switch on top.

const centre = element('div', 'board-centre');
stage.replaceWith(centre);
const scriptView = element('div', 'board-script');
scriptView.id = 'board-script';
const timeline = element('section', 'board-timeline');
timeline.id = 'board-timeline';
timeline.setAttribute('aria-label', 'Timeline');
centre.append(stage, scriptView, timeline);
// The studio's right panel holds the shot: its head, the Story and Make tabs, and Approve pinned under
// them. ] hides it as in a blockout.
const inspector = document.getElementById('image-scroll');
inspector.classList.add('board-inspector');
inspector.setAttribute('role', 'tabpanel');
const shotHead = element('header', 'board-shot-head');
const shotTabs = element('div', 'segmented board-tabs');
shotTabs.setAttribute('role', 'tablist');
shotTabs.setAttribute('aria-label', 'Shot');
const shotFoot = element('footer', 'board-shot-foot');
inspector.before(shotHead, shotTabs);
inspector.after(shotFoot);
const hideButton = document.getElementById('image-hide');
for (const id of ['image-title', 'image-rail-label']) document.getElementById(id).textContent = 'Shot';
// The studio's prompt, image model and results go into the Picture step, and its Connect Atlas Cloud
// card to the top of the Make tab. Their sections wait here, hidden, still in the page for viewer.js,
// and so do the parts while another tab shows.
const parked = element('div');
parked.hidden = true;
document.getElementById('image-panel').append(parked);
parked.append(document.getElementById('prompt-panel'), document.getElementById('generate'), document.getElementById('results-panel'));
const pictureParts = {
  text: document.getElementById('prompt-text'),
  settings: document.getElementById('prompt-settings'),
  copy: document.getElementById('prompt-copy'),
  model: document.getElementById('model-picker'),
  count: document.getElementById('generate-count'),
  size: document.getElementById('prompt-size'),
  status: document.getElementById('generate-status'),
  results: document.getElementById('results'),
  atlas: document.getElementById('atlas'),
  note: document.getElementById('prompt-note'),
  notes: document.getElementById('prompt-notes'),
};
pictureParts.copy.querySelector('.label').textContent = 'Copy the prompt';
// The Atlas Cloud account's ⋮ menu sits on the Make tab's one quiet line, "Atlas Cloud · $22.70 left".
document.getElementById('atlas-line').append(document.getElementById('atlas-more'), document.getElementById('atlas-menu'));
let boardTab = 'story';
try { boardTab = localStorage.getItem(BOARD_TAB_KEY) === 'make' ? 'make' : 'story'; }
catch {}
// The Make step is the voice, picture and clip of each shot: its panel opens on the Make tab, and the
// canvas on Result. Board opens on the sketches until anything is made, as viewer.js's stepView says.
if (roundState() === 'make') boardTab = 'make';
resultMode = stepView(roundState()) === 'result';
// The shot and tab the panel shows, which keeps its scroll while they stay, and the folds left open.
// A tab that follows a new build of the round comes back to the same scroll and folds.
const PANEL_KEY = 'prontend-studio:shot-panel';
let shownPane = '';
const openParts = new Set();
let keptScroll = null;
try {
  const kept = JSON.parse(sessionStorage.getItem(PANEL_KEY) ?? 'null');
  sessionStorage.removeItem(PANEL_KEY);
  if (kept) {
    for (const key of kept.open ?? []) openParts.add(key);
    keptScroll = { pane: kept.pane, scroll: kept.scroll };
  }
}
catch {}
addEventListener('pagehide', function keepPanel() {
  try { sessionStorage.setItem(PANEL_KEY, JSON.stringify({ pane: shownPane, scroll: inspector.scrollTop, open: [...openParts] })); }
  catch {}
});
const marks = element('div', 'board-marks');
const caption = element('div', 'board-caption');
const superText = element('div', 'board-super');
const slate = element('div', 'board-slate');
// The shot's clip plays over its frame, muted: the voice comes from its own audio, voAudio for a
// line or take played from a card. Each clip has its own video, by src, kept so it loads once and a
// paused one holds its frame while another seeks.
const clipLayer = element('div', 'board-clips');
const clipVideos = new Map();
// A clip a ▶ in the shot panel plays on the frame, over the animatic at rest, or null.
let clipPreview = null;
// A shot's chosen picture while the animatic plays it, the camera move played over it.
const stillLayer = element('div', 'board-still');
stillLayer.hidden = true;
const stillImage = element('img');
stillImage.alt = '';
stillLayer.append(stillImage);
const voAudio = new Audio();
// The words on the film, the super and the subtitles, laid out at the frame's own size in pixels and
// scaled with the frame as one, so they wrap, fit and sit as in the film at any window width.
const FRAME = BOARD.frame ?? [1080, 1920];
const frameSpace = element('div', 'board-frame-space');
Object.assign(frameSpace.style, { width: FRAME[0] + 'px', height: FRAME[1] + 'px' });
frameSpace.style.setProperty('--frame-width', FRAME[0] + 'px');
frameSpace.append(superText);
// The brief's display font, sent as a data: URL, for the super and the subtitles: its family as named,
// else this Mac's heavy sans.
if (BOARD.displayFont) {
  const face = element('style');
  face.textContent = '@font-face { font-family: "Board Display"; src: url("' + BOARD.displayFont.src + '"); font-weight: 1 1000; font-display: block; }';
  document.head.append(face);
  if (BOARD.displayFont.family) frameSpace.style.setProperty('--board-display-font', '"Board Display", ' + JSON.stringify(BOARD.displayFont.family) + ', "Avenir Next", Futura, sans-serif');
}
// The marks for people sit over the film's words. The slate, the shot and the time, is a line over the
// frame, beside its size: the picture shows what the film shows.
// On Blockout a motion shot shows its composition's still, labelled so it is not taken for the film.
const motionTag = element('div', 'board-motion-tag', 'Motion graphics');
motionTag.hidden = true;
deviceWrap.append(stillLayer, clipLayer, frameSpace, marks, motionTag, caption);
document.getElementById('strip-size').before(slate);
new ResizeObserver(function scaleFrameSpace() {
  if (deviceWrap.clientWidth) frameSpace.style.transform = 'scale(' + deviceWrap.clientWidth / FRAME[0] + ')';
}).observe(deviceWrap);
// The shot's super on the frame, playing or paused, as the film has it, drawn by frame-draw.js. Motion
// graphics carry their own words.
function renderSuper(shot) {
  drawSuper(superText, BOARD.stage !== 'concepts' && shot?.super && !shot.composition ? shot.super : null, shot?.superBox, FRAME[0]);
}

// The views, on a phone a switch in the top bar that is its steps, in their order, each tab with its
// step's mark; wider, the step bar's steps open them. A concept round's board is its Idea step.
const viewSwitch = element('div', 'segmented board-views');
viewSwitch.setAttribute('role', 'group');
viewSwitch.setAttribute('aria-label', 'View');
const VIEW_NAMES = { board: [BOARD.stage === 'concepts' ? 'Idea' : 'Board', 'V'], script: ['Script', 'V'], sound: ['Sound', 'O'], make: ['Make', 'M'], export: ['Post', 'X'] };
for (const view of BOARD.stage === 'concepts' ? (BOARD.reelOnly ? [] : ['board', 'script']) : ['script', 'sound', 'board', 'make', 'export']) {
  const [name, key] = VIEW_NAMES[view];
  const button = element('button');
  button.type = 'button';
  button.dataset.view = view;
  button.title = name + ', key ' + key;
  const mark = element('span', 'view-mark');
  mark.setAttribute('aria-hidden', 'true');
  button.append(mark, element('span', 'label', name));
  button.addEventListener('click', function onView() { setView(view); });
  viewSwitch.append(button);
}
document.querySelector('.topbar-center').prepend(viewSwitch);

// The phone's ⋯ menu: the done steps with no tab first, light or dark last, which leaves the top bar to
// the tabs. A tap on the step bar's sentence, one line on a phone, shows it whole.
const moreMenuRows = document.getElementById('more-menu');
const moreSteps = element('div', 'more-steps');
moreMenuRows.prepend(moreSteps);
const moreTheme = element('button', 'more-row more-theme');
moreTheme.type = 'button';
moreTheme.id = 'more-theme';
moreTheme.innerHTML = '<svg class="icon theme-moon" viewBox="0 0 16 16" aria-hidden="true"><path d="M13.25 9.6A5.5 5.5 0 1 1 6.4 2.75a4.25 4.25 0 0 0 6.85 6.85z"/></svg><svg class="icon theme-sun" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="2.75"/><path d="M8 1.5v1.25M8 13.25v1.25M1.5 8h1.25M13.25 8h1.25M3.4 3.4l.9.9M11.7 11.7l.9.9M3.4 12.6l.9-.9M11.7 4.3l.9-.9"/></svg><span class="label theme-moon">Dark mode</span><span class="label theme-sun">Light mode</span>';
moreTheme.addEventListener('click', toggleTheme);
moreMenuRows.append(moreTheme);
document.getElementById('step-now').addEventListener('click', function onStepNowTap() {
  if (!phoneLayout()) return;
  const strip = document.getElementById('step-strip');
  strip.dataset.whole = String(strip.dataset.whole !== 'true');
});

document.body.dataset.board = 'true';
document.body.dataset.boardStage = BOARD.stage;
document.body.dataset.boards = String(BOARD.boards.length);
document.querySelector('.screens-control .section-title').firstChild.textContent = BOARD.stage === 'concepts' ? 'Panels ' : 'Shots ';
variantBar.setAttribute('aria-label', BOARD.stage === 'concepts' ? 'Concepts' : 'Board');

// Add note, in the notes rail: a menu of the three kinds of note, a spot on the frame (key C), the
// shot on screen and the whole film. viewer.js opens it in place of arming annotate.
const noteMenu = element('div', 'generate-menu note-menu');
noteMenu.id = 'note-menu';
noteMenu.setAttribute('role', 'group');
noteMenu.setAttribute('aria-label', 'Add a note');
noteMenu.hidden = true;
const noteSpot = element('button', 'generate-menu-row');
noteSpot.append(element('span', 'label'), element('kbd', '', 'C'));
const noteKinds = [[noteSpot, noteOnSpot], [element('button', 'generate-menu-row', 'Note on this shot'), noteScreen], [element('button', 'generate-menu-row', 'Note on the whole film'), function onFilm() { openGeneral(annotateButton); }]];
for (const [row, onPick] of noteKinds) {
  row.type = 'button';
  row.addEventListener('click', function onNoteKind() {
    setNoteMenu(false);
    onPick();
  });
  noteMenu.append(row);
}
annotateButton.after(noteMenu);
annotateButton.querySelector('.label').textContent = 'Add note';
annotateButton.title = 'Add a note: a spot on the frame (key C), this shot or the whole film';
annotateButton.setAttribute('aria-expanded', 'false');
annotateButton.setAttribute('aria-controls', noteMenu.id);

function setNoteMenu(open) {
  noteSpot.querySelector('.label').textContent = (phoneLayout() ? 'Tap' : 'Click') + ' the frame to mark a spot';
  noteMenu.style.top = annotateButton.offsetTop + annotateButton.offsetHeight + 6 + 'px';
  noteMenu.hidden = !open;
  annotateButton.setAttribute('aria-expanded', String(open));
  if (!open) return;
  noteMenu.scrollIntoView({ block: 'nearest' });
  noteSpot.focus({ preventScroll: true });
}

function toggleNoteMenu() {
  setNoteMenu(noteMenu.hidden);
}

document.addEventListener('studio:annotate', function onNoteAnnotate() { setNoteMenu(false); });
document.addEventListener('click', function onNoteMenuOutside(event) {
  if (!noteMenu.hidden && !noteMenu.contains(event.target) && !annotateButton.contains(event.target)) setNoteMenu(false);
});
document.addEventListener('keydown', function onNoteMenuEscape(event) {
  if (event.key !== 'Escape' || noteMenu.hidden) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  setNoteMenu(false);
  annotateButton.focus();
}, true);

const helpList = help.querySelector('dl');
const approveHelp = BOARD.stage === 'board' ? 'Approve the shot on screen: it locks that shot while you change the others' : null;
const soundHelp = BOARD_VIEWS.includes('sound') ? [[['J'], 'Sound & voice: the voice-over and the music, to make and listen to']] : [];
const makeHelp = BOARD_VIEWS.includes('make') ? [[['M'], 'Make view: every shot\'s picture and clip, to make many at once'], [['X'], 'Ready to post: the posts with their captions, and the film, rendered on this Mac. Key F too']] : [];
const subtitlesHelp = BOARD.stage === 'concepts' ? [] : [[['U'], 'Subtitles in the animatic, on or off']];
for (const [keys, text] of [[['Space'], 'Play or pause the animatic from the playhead' + (BOARD_VIEWS.includes('make') ? '. On Make, play the film from its start' : '')], ...subtitlesHelp, [['V'], 'Board or the script, a table of the beats. Each view\'s key again goes back to the board'], ...soundHelp, ...makeHelp, ...(approveHelp ? [[['A'], approveHelp]] : []), [['N'], 'A note at the playhead\'s moment']]) {
  const term = element('dt');
  for (const key of keys) term.append(element('kbd', '', key));
  helpList.append(term, element('dd', '', text));
}

// ---- The shot panel: a head with the shot's place, name and time and what changed since the round
// before; a Story tab, what the shot shows and says in plain words, and a Make tab, its picture and
// moving clip as two steps; and Approve, pinned under both.

function secondsWords(value) {
  const rounded = Math.round(value * 10) / 10;
  return rounded + (rounded === 1 ? ' second' : ' seconds');
}

// "0:03", the time in the video as the panel and the slate say it.
function shotTime(seconds) {
  const tenths = Math.round(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const rest = (tenths - minutes * 600) / 10;
  return minutes + ':' + String(Math.floor(rest)).padStart(2, '0') + (tenths % 10 ? '.' + (tenths % 10) : '');
}

function setTab(tab) {
  boardTab = tab;
  try { localStorage.setItem(BOARD_TAB_KEY, tab); }
  catch {}
  renderInspector();
}

function renderInspector() {
  const shot = currentShot();
  const pane = shot ? shot.label + ' ' + boardTab : '';
  let scroll = pane === shownPane ? inspector.scrollTop : 0;
  if (keptScroll?.pane === pane) scroll = keptScroll.scroll;
  shownPane = pane;
  const focus = holdPromptFocus();
  parked.append(...Object.values(pictureParts));
  inspector.replaceChildren();
  document.getElementById('image-for').textContent = shot ? 'Shot ' + shot.n : '';
  renderShotHead(shot);
  renderTabs(shot);
  renderFoot(shot);
  if (!shot) return;
  inspector.append(BOARD.stage === 'board' && boardTab === 'make' ? makePane(shot) : storyPane(shot));
  inspector.scrollTop = scroll;
  // The scroll kept from the build before holds until the panel is tall enough to take it and the key
  // line above the steps has come in, which would push the view down otherwise.
  if (keptScroll && (keptScroll.pane !== pane || (inspector.scrollTop >= keptScroll.scroll - 1 && (atlasKey || !studioKnown())))) keptScroll = null;
  focus();
}

// A prompt note, from the Notes list or Note: its prompt shows on the Make tab, its fold open. One on
// the narrator's line is sound.js's.
document.addEventListener('studio:prompt', function onPrompt(event) {
  if (BOARD.stage !== 'board' || isScriptKind(event.detail.kind) || isMusicKind(event.detail.kind) || isLineKind(event.detail.kind)) return;
  const kind = String(event.detail.kind);
  if (!kind.startsWith(PART_KIND)) openParts.add(kind === 'start' ? 'picture' : 'motion');
  if (boardTab === 'make') renderInspector();
  else setTab('make');
});

function renderShotHead(shot) {
  shotHead.replaceChildren();
  if (!shot) return;
  const labels = boardOf(shot.variant).labels;
  const at = labels.indexOf(shot.label);
  const top = element('div', 'board-shot-row');
  const count = element('span', 'board-count', (BOARD.stage === 'concepts' ? 'Panel ' : 'Shot ') + shot.n + ' of ' + labels.length);
  const nav = element('span', 'board-nav');
  for (const [step, name, glyph] of [[-1, 'Previous shot', '‹'], [1, 'Next shot', '›']]) {
    const button = element('button', 'icon-button board-nav-button', glyph);
    button.type = 'button';
    button.title = name;
    button.setAttribute('aria-label', name);
    button.disabled = !labels[at + step];
    button.addEventListener('click', function onStep() {
      stopPlaying();
      showShot(labels[at + step]);
    });
    nav.append(button);
  }
  nav.append(hideButton);
  top.append(count, nav);
  const title = element('h2', 'board-title', shot.beat || pretty(shot.id));
  const kind = BOARD.stage === 'concepts' ? null : kindTag(shot);
  const bottom = element('div', 'board-shot-row');
  bottom.append(element('span', 'board-when', shotTime(shot.in) + ' – ' + shotTime(shot.out) + ' · ' + secondsWords(shot.duration)));
  if (BOARD.from) {
    const since = roundLabel(BOARD.from + '.html').toLowerCase();
    const changes = shot.plain.changes.filter(function isChange(line) { return !/^approved/.test(line); });
    const chip = element('span', 'board-chip', changes.length ? 'Changed: ' + changes.join(', ') : 'No changes since ' + since);
    chip.dataset.changed = String(changes.length > 0);
    chip.title = changes.length ? 'Since ' + since + ': ' + changes.join(', ') : '';
    bottom.append(chip);
  }
  const people = shotPeople(shot);
  shotHead.append(...[top, title, kind, bottom, people.length ? faceChips(people) : null].filter(Boolean));
}

// Who is in the shot, on a row of their own that wraps: a small face and a name each, the face their
// approved look.
function faceChips(people) {
  const row = element('span', 'board-faces');
  for (const person of people) {
    const chip = element('span', 'board-face');
    chip.dataset.approved = String(Boolean(person.look));
    chip.title = person.name + (person.look ? '' : ': no look approved yet');
    const face = element('span', 'board-face-picture');
    face.setAttribute('aria-hidden', 'true');
    if (person.look) {
      const image = element('img');
      image.src = person.look.thumb ?? person.look.src;
      image.alt = '';
      face.append(image);
    }
    else face.textContent = person.name.charAt(0);
    chip.append(face, element('span', 'board-face-name', person.name));
    row.append(chip);
  }
  return row;
}

function renderTabs(shot) {
  shotTabs.replaceChildren();
  shotTabs.hidden = !shot || BOARD.stage !== 'board';
  if (shotTabs.hidden) return;
  const steps = [pictureStep(shot), clipStep(shot)].filter(function isNeeded(step) { return step.needed; });
  const done = steps.filter(function isDone(step) { return step.done; }).length;
  for (const [tab, name] of [['story', 'Story'], ['make', steps.length ? 'Make · ' + done + ' of ' + steps.length + ' done' : 'Make']]) {
    const button = element('button', '', name);
    button.type = 'button';
    button.id = 'board-tab-' + tab;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', String(boardTab === tab));
    button.setAttribute('aria-pressed', String(boardTab === tab));
    button.setAttribute('aria-controls', 'image-scroll');
    button.addEventListener('click', function onTab() { setTab(tab); });
    shotTabs.append(button);
  }
}

// The foot of the shot panel, in a board round: Approve this shot, which locks one shot while the
// others change, or Unlock on a locked shot. The step bar's primary approves every shot at once.
function renderFoot(shot) {
  shotFoot.replaceChildren();
  shotFoot.hidden = !shot || BOARD.stage !== 'board';
  if (shotFoot.hidden) return;
  shotFoot.append(approveButton(shot), element('p', 'board-foot-note', shot.approved ? 'Approved and locked: the next round keeps it exactly as it is.' : 'Locks this shot while you change the others.'));
}

// What Approve says and does for a shot of a board round: { label, text, title, pressed, disabled },
// label short for the phone's bar and text in full for the shot panel.
function approveShotState(label) {
  const shot = BOARD.shots[label];
  const approval = shotNotes(label, 'approve')[0];
  const unlock = shotNotes(label, 'unlock')[0];
  const text = shot.approved
    ? unlock ? (unlock.sent ? 'Unlock sent' : 'Unlock asked, not sent') : 'Unlock'
    : approval ? (approval.sent ? 'Approved, sent' : 'Approved, not sent') : 'Approve this shot';
  const short = shot.approved ? (unlock ? 'Unlock asked' : 'Unlock') : approval ? 'Approved' : 'Approve shot';
  return {
    label: short,
    text,
    title: shot.approved ? 'Approved and locked: the next rounds leave it as it is' : 'Approve: lock this shot as it is, key A',
    pressed: Boolean(approval) || (shot.approved && !unlock),
    disabled: Boolean(approval?.sent || unlock?.sent),
  };
}

function approveButton(shot) {
  const state = approveShotState(shot.label);
  const button = element('button', 'tool board-approve');
  button.type = 'button';
  button.id = 'board-approve';
  button.setAttribute('aria-pressed', String(state.pressed));
  button.title = state.title;
  button.append(element('span', 'board-check', '✓'), element('span', 'label', state.text));
  if (!shot.approved) button.append(element('kbd', '', 'A'));
  button.disabled = state.disabled;
  button.addEventListener('click', function onApprove() { toggleApprove(shot.label); });
  return button;
}

function block(name, ...content) {
  const box = element('section', 'board-block-part');
  box.append(element('h3', 'board-label', name), ...content);
  return box;
}

function actions(...items) {
  const row = element('div', 'board-actions');
  row.append(...items.filter(Boolean));
  return row;
}

function storyPane(shot) {
  const pane = element('div', 'board-pane');
  pane.dataset.tab = 'story';
  pane.append(block('What happens', element('p', 'board-action', shot.action || 'Not written yet.')));
  if (BOARD.stage !== 'concepts' && shot.kind !== 'footage') pane.append(block('Composition', motionStory(shot)));
  if (BOARD.stage !== 'concepts' && shot.kind !== 'motion') pane.append(block('Camera', cameraCard(shot)));
  if (shot.vo) pane.append(block(saysTitle(shot), narratorCard(shot)));
  if (BOARD.stage !== 'concepts') {
    const pairs = element('dl', 'board-pairs');
    const pair = function pair(name, value) {
      pairs.append(element('dt', '', name), element('dd', value ? '' : 'board-none', value || 'None'));
    };
    if (!shot.vo) pair('Narrator says', '');
    pair('Text on screen', shot.super);
    if (shot.vo && subtitleWords(shot)) pair('Subtitles', subtitleWords(shot));
    pair('Sound', shot.sfx);
    pair('Then', shot.plain.then);
    if (shot.realUI) pair('Screen', 'The real app screen');
    if (shot.continues) pair('Starts', 'Where shot ' + (shot.n - 1) + ' ends');
    pane.append(pairs);
  }
  if (BOARD.stage === 'script') pane.append(element('p', 'board-empty', 'A script round: sketches, pictures and clips come once the script is agreed.'));
  else if (BOARD.stage === 'sound') pane.append(element('p', 'board-empty', 'Its sketch comes next, timed to the voice-over.'));
  else if (BOARD.stage === 'board' && !shot.drawn) pane.append(element('p', 'board-empty', 'No sketch of this shot yet.'));
  return pane;
}

// The camera in words: a small picture of the framing with the move's arrows, the framing and the
// move in plain words, the film terms small under them, and buttons to see the move.
function cameraCard(shot) {
  const card = element('div', 'board-camera');
  const words = element('div', 'board-camera-words');
  words.append(element('strong', '', shot.plain.framing), element('span', '', shot.plain.move + '.'));
  if (shot.plain.film) words.append(element('span', 'board-film', shot.plain.film));
  card.append(framingPicture(shot), words);
  if (BOARD.stage === 'board' && shot.drawn) {
    const play = element('button', 'text-button board-play-move');
    play.type = 'button';
    play.textContent = shot.moveKind && shot.moveKind !== 'static' ? '▶ Play the camera move' : '▶ Play the shot';
    play.addEventListener('click', function onPlayMove() { playShot(shot); });
    let lookButton = null;
    if (hasLive(shot)) {
      lookButton = element('button', 'text-button board-look-button', looking?.label === shot.label ? 'Back to the shot\'s framing' : 'Look around the set');
      lookButton.type = 'button';
      lookButton.setAttribute('aria-pressed', String(looking?.label === shot.label));
      lookButton.addEventListener('click', function onLook() { setLooking(looking?.label === shot.label ? null : shot); });
    }
    card.append(actions(play, lookButton));
  }
  return card;
}

// The framing as a picture 64 by 40: the frame, a person at the shot's size, and red arrows for the move.
const FIGURES = {
  EWS: '<circle cx="32" cy="23" r="1.4"/><rect x="31" y="24.6" width="2" height="5" rx="1"/>',
  WS: '<circle cx="32" cy="10" r="3"/><rect x="28.5" y="13.6" width="7" height="22" rx="3"/>',
  MWS: '<circle cx="32" cy="10" r="4.2"/><path d="M23 40 V22 Q23 15.5 32 15.5 Q41 15.5 41 22 V40 Z"/>',
  MS: '<circle cx="32" cy="14" r="6"/><path d="M17 40 Q18 21.5 32 21.5 Q46 21.5 47 40 Z"/>',
  MCU: '<circle cx="32" cy="16" r="8"/><path d="M10 40 Q12 26 32 26 Q52 26 54 40 Z"/>',
  CU: '<circle cx="32" cy="20" r="12"/><path d="M4 40 Q8 33 32 33 Q56 33 60 40 Z"/>',
  ECU: '<circle cx="32" cy="22" r="24"/>',
};

function arrowPath(x1, y1, x2, y2) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const wing = function wing(turn) { return (x2 - 3.2 * Math.cos(angle + turn)).toFixed(1) + ' ' + (y2 - 3.2 * Math.sin(angle + turn)).toFixed(1); };
  return 'M' + x1 + ' ' + y1 + ' L' + x2 + ' ' + y2 + ' M' + wing(0.6) + ' L' + x2 + ' ' + y2 + ' L' + wing(-0.6);
}

const MOVE_MARKS = {
  'push-in': [arrowPath(3, 3, 10, 8), arrowPath(61, 3, 54, 8), arrowPath(3, 37, 10, 32), arrowPath(61, 37, 54, 32)],
  'pull-out': [arrowPath(10, 8, 3, 3), arrowPath(54, 8, 61, 3), arrowPath(10, 32, 3, 37), arrowPath(54, 32, 61, 37)],
  'pan-left': [arrowPath(42, 36, 22, 36)],
  'pan-right': [arrowPath(22, 36, 42, 36)],
  'track-left': [arrowPath(42, 36, 22, 36)],
  'track-right': [arrowPath(22, 36, 42, 36)],
  'tilt-up': [arrowPath(58, 28, 58, 10)],
  'tilt-down': [arrowPath(58, 10, 58, 28)],
  'crane-up': [arrowPath(58, 28, 58, 10)],
  'crane-down': [arrowPath(58, 10, 58, 28)],
  'orbit-left': ['M44 36 Q32 29 20 36', arrowPath(23, 34.6, 20, 36)],
  'orbit-right': ['M20 36 Q32 29 44 36', arrowPath(41, 34.6, 44, 36)],
  'follow': [arrowPath(22, 36, 42, 36)],
  'whip-pan': [arrowPath(46, 33, 18, 33), arrowPath(42, 37, 22, 37)],
  'handheld': ['M20 36 L24 33 L28 37 L32 33 L36 37 L40 33 L44 36'],
};

function framingPicture(shot) {
  const box = element('span', 'board-framing');
  box.setAttribute('aria-hidden', 'true');
  const figure = FIGURES[shot.plain.size] ?? FIGURES.MS;
  const marks = (MOVE_MARKS[shot.moveKind] ?? []).map(function markOf(d) { return '<path d="' + d + '"/>'; }).join('');
  box.innerHTML = '<svg viewBox="0 0 64 40"><defs><clipPath id="board-framing-clip"><rect x="1" y="1" width="62" height="38" rx="2"/></clipPath></defs><g class="board-framing-figure" clip-path="url(#board-framing-clip)">' + figure + '</g><rect class="board-framing-edge" x="1" y="1" width="62" height="38" rx="2"/><g class="board-framing-move">' + marks + '</g></svg>';
  return box;
}

// A line without the quote marks round the whole of it, which the shot panel's own stand in for. Marks
// inside a line stay.
function unquoted(line) {
  const text = line.trim();
  return (/^["“]([^"“”]+)["”]$/.exec(text) ?? /^['‘]([^'‘]+)['’]$/.exec(text))?.[1] ?? line;
}

// Who the shot's words are by: the narrator, one person by name, or a talk.
function saysTitle(shot) {
  return !shot.lines ? 'Narrator says' : shot.lines.every(function isSame(line) { return line.speaker === shot.lines[0].speaker; }) ? shot.lines[0].name + ' says' : 'They say';
}

// The narrator's line, a button to hear it, and whether it fits the shot.
function narratorCard(shot) {
  const card = element('div', 'board-quote');
  if (saysTitle(shot) !== 'They say') card.append(element('q', 'board-vo-line', unquoted(shot.vo)));
  else {
    for (const line of shot.lines) {
      const says = element('p', 'board-vo-line');
      says.append(element('strong', '', line.name + ': '), unquoted(line.vo));
      card.append(says);
    }
  }
  if (shot.spoken && shot.spoken !== shot.vo) card.append(element('p', 'board-note', 'Said as: ' + shot.spoken));
  if (BOARD.stage === 'concepts') return card;
  const play = element('button', 'icon-button board-round', '▶');
  play.type = 'button';
  const line = lineOf(shot);
  const making = draftBeingMade(boardOf(shot.variant));
  play.disabled = !line && making;
  play.setAttribute('aria-label', shot.voice ? 'Play the voice' : line || making ? 'Play the draft voice' : 'Hear the line in the browser\'s voice');
  play.addEventListener('click', function onListen() {
    if (line) playAudio(line.src, 0);
    else speak(shot);
  });
  const about = shot.voice ? (boardOf(shot.variant).speakers ? 'Recorded · ' : shot.voice.name + '\'s voice · ') + secondsWords(shot.voice.seconds) : line ? 'Draft voice · ' + secondsWords(line.seconds) : making ? 'Making the draft voice…' : 'No recording yet: the browser\'s voice reads it';
  card.append(actions(play, element('span', 'board-note', about)), fitBar(shot));
  return card;
}

// "The line runs 0.2 s past this shot.": the animatic plays it on over the next shot, and the next
// line starts on time over its tail.
function overWords(shot) {
  return 'The line runs ' + boardSeconds(shot.over) + ' past this shot.';
}

function fitBar(shot) {
  const fit = element('div', 'board-fit');
  fit.dataset.over = String(shot.over > 0);
  fit.title = shot.meter;
  const bar = element('div', 'board-fit-bar');
  const fill = element('i');
  fill.style.width = Math.min(100, shot.voSeconds / shot.duration * 100) + '%';
  bar.append(fill);
  const words = shot.over > 0
    ? overWords(shot) + ' ' + boardSeconds(shot.voSeconds) + ' for the shot\'s ' + boardSeconds(shot.duration) + '. Cut words, or make the shot longer.'
    : 'Fits: ' + boardSeconds(shot.voSeconds) + ' of the shot\'s ' + boardSeconds(shot.duration);
  fit.append(bar, element('span', 'board-meter', words));
  return fit;
}

// ---- Make: the two steps of making the shot, each a card with where it stands in a pill at its top
// right. Not made: its button makes it, filled on the next step to make and outlined on the others,
// and a step that needs another first says so in a line instead. Making: a bar fills against the time
// the model usually takes, with what is being made, the time left, the step Atlas Cloud is at, and
// Cancel. Made: the card shows what came back, the picture to put on the canvas or the clip the animatic plays, and its button turns quiet. Didn't work: Atlas Cloud's error in a line,
// and Try again. What a job makes shows in the open page as it comes back; the round is built again
// with it after, and the studio follows that build to the same shot, tab and scroll.

const STEP_PILLS = {
  todo: ['Not made', 'muted'],
  blocked: ['Not made', 'muted'],
  starting: ['Starting…', 'accent'],
  making: ['Making…', 'accent'],
  waiting: ['Waiting in line', 'muted'],
  made: ['Made ✓', 'ok'],
  failed: ['Didn\'t work', 'error'],
  ready: ['Ready ✓', 'ok'],
  none: ['Not needed', 'muted'],
  stale: ['Words changed', 'error'],
  fault: ['Not finished', 'error'],
  earlier: ['Earlier picture', 'muted'],
};

// Where a step stands: { needed, done, state, pill, tone, line }. state is a key of STEP_PILLS: ready
// when there is nothing to make, as a shot that starts from its real screen; none when the step does
// not apply. line is what the card says about it, such as what it needs first.
function stepOf(state, fields = {}) {
  const [pill, tone] = STEP_PILLS[state];
  return { needed: state !== 'none', done: false, state, pill, tone, line: '', ...fields };
}

// Where a job of the shot and kind stands, running or waiting in line, or how the last one ended when
// it didn't work; null with neither.
function jobStep(shot, kind, done) {
  const job = jobOf(shot.label, kind);
  if (job) return stepOf(job.state === 'waiting' ? 'waiting' : job.starting ? 'starting' : 'making', { done, job });
  const ended = jobEnds.get(jobKey(shot.label, kind));
  return ended ? stepOf('failed', { done, line: ended.text }) : null;
}

function pictureStep(shot) {
  if (shot.kind === 'motion') return stepOf('none');
  // A shot of real footage has no picture to make, unless another shot goes with it.
  if ((ownPlayed(shot) || ownComing(shot)) && !pictureNeededBy(shot)) return stepOf('none', { done: true });
  if (!shot.drawn) return stepOf('blocked', { line: 'Needs the sketch first. The next round draws it.' });
  if (shot.still === 'frame') return stepOf('ready', { done: true, line: startImageFor(shot).text });
  if (shot.continues || (builtJoin(shot).type === 'match' && shotBefore(shot))) {
    const start = startImageFor(shot);
    return start.ready || start.own ? stepOf('ready', { done: true, line: start.text }) : stepOf('blocked', { line: start.text });
  }
  // Done with a picture chosen: one made in this round, or one an earlier round made, which counts by
  // itself while the sketch stays the same. Takes with none chosen ask for a pick.
  const done = Boolean(chosenPicture(shot));
  const job = jobStep(shot, 'picture', done);
  if (job) return job;
  const waits = pictureWaits(shot);
  if (waits) return stepOf('blocked', { done, line: waits.line, waits: true, follows: Boolean(waits.follows) });
  if (done) return stepOf('made', { done, pill: 'Chosen ✓' });
  if (shot.oldPicture || (shot.attempts?.picture ?? []).some(function isMade(attempt) { return !attempt.error; })) return stepOf('todo', { pill: 'Made · pick one', tone: 'accent' });
  return stepOf('todo');
}

// Done with a take chosen (hasClip). One made from an earlier picture than the one chosen now is
// marked so, and a new take can be made from the new picture.
function clipStep(shot) {
  if (shot.kind === 'motion') return stepOf('none');
  const played = clipToPlay(shot);
  const done = hasClip(shot);
  const job = jobStep(shot, 'clip', done);
  if (job) return job;
  if (ownComing(shot)) return stepOf('blocked', { pill: 'Adding…', tone: 'accent' });
  if (played && fromEarlierPicture(shot, played)) return stepOf('earlier', { done });
  if (played) return stepOf('made', { done, pill: 'Chosen ✓' });
  const start = startImageFor(shot);
  if (!start.ready) return stepOf('blocked', { line: start.text });
  if (speechWaits(shot)) return stepOf('blocked', { line: speechWaits(shot) });
  return stepOf('todo', { line: !shot.clips.length ? '' : shot.clips[0].odd ? 'The last clip is out: ' + staleWords(shot.clips[0]) + '.' : 'The motion prompt changed since the last clip.' });
}

// The steps of the shot, and which one has the filled button: the first not done that can be made.
function makeSteps(shot) {
  const steps = [pictureStep(shot), clipStep(shot)];
  const next = steps.findIndex(function canMake(step) { return !step.done && ['todo', 'failed', 'made', 'stale'].includes(step.state); });
  return steps.map(function mark(step, index) { return { ...step, next: index === next }; });
}

function stepCard(number, title, hint, step) {
  const item = element('li', 'board-step');
  item.dataset.state = step.state;
  const head = element('header', 'board-step-head');
  const words = element('div');
  words.append(element('h3', '', title), element('p', 'board-step-hint', hint));
  const pill = element('span', 'board-step-state', step.pill);
  pill.dataset.tone = step.tone;
  head.append(element('span', 'board-step-number', String(number)), words, pill);
  item.append(head);
  return item;
}

// What a card says about its step: what it needs first, or what went wrong.
function stepLine(step) {
  if (!step.line) return null;
  const line = element('p', 'board-step-note', step.line);
  if (step.state === 'failed') line.dataset.tone = 'error';
  return line;
}

// A step's main button: what it does, with its price inside, and anyway after its words when the price
// would take the week past the weekly limit. The next step to make has it filled, a made step has it quiet.
function mainButton(label, price, look) {
  const button = element('button', 'tool board-main' + (look === 'primary' ? ' primary' : look === 'quiet' ? ' quiet' : ''));
  button.type = 'button';
  button.append(element('span', 'label', label));
  if (price > 0) button.append(element('span', 'board-price', '· ' + money(price)));
  return priced(button, price);
}

// The line under a card's Make buttons, or a Make all. On a desktop it shows only to say a Make would go
// past the weekly limit, since the step bar says the week; on a phone, where the step bar folds away, it
// says the week as well. Each price is on its button.
function spendNote(...buttons) {
  const line = spendLineFor(buttons);
  line.classList.add('spend-note');
  return line;
}

function buttonLook(step) {
  return step.next ? 'primary' : step.state === 'made' ? 'quiet' : '';
}

// The Picture button's price and tooltip, for the model and count picked; they follow a new pick.
function pictureCost(button, shot) {
  const model = modelFor(shot.label);
  const count = imageCount();
  const each = model?.prices[shot.label];
  button.querySelector('.board-price')?.remove();
  if (each !== undefined) button.append(element('span', 'board-price', '· ' + (model.about ? 'about ' : '') + money(each * count)));
  const sends = imagesSent(shot.label) > 1 ? ', with ' + (imagesSent(shot.label) - 1) + ' more image' + (imagesSent(shot.label) > 2 ? 's' : '') + ' to keep people and places the same' : '';
  const checked = PROMPTS[shot.label]?.check ? '; each picture is checked for teeth, made-up text, hands and the caption band' : '';
  button.title = (model ? model.name : 'No model') + (count > 1 ? ', ' + count + ' pictures' : '') + ': the clean sketch and the prompt to the picture model' + sends + checked + (studioKnown() ? '' : '. The studio isn\'t set up on this Mac, so this copies a message for your agent') + ', key I';
}

// ---- Making: a bar that fills against the time the model usually takes, what is being made with the
// time left or how long it has run over, the step it is at, and Cancel. The rows move on their own
// while they show, so the panel is not drawn again under the user's hands.

const progressJobs = new WeakMap();

// The row of a job running or waiting in line; it reads the job as it moves.
function progressRow(job) {
  const row = element('div', 'board-progress');
  const bar = element('div', 'board-progress-bar');
  bar.setAttribute('aria-hidden', 'true');
  bar.append(element('i'));
  const line = element('p', 'board-progress-line');
  const cancel = element('button', 'text-button board-progress-cancel', 'Cancel');
  cancel.type = 'button';
  cancel.addEventListener('click', function onCancel() { cancelJob(job.key); });
  row.append(bar, line, cancel, element('p', 'board-progress-stage'));
  progressJobs.set(row, job);
  moveProgress(row);
  return row;
}

function moveProgress(row) {
  const job = progressJobs.get(row);
  row.dataset.state = job.state;
  if (job.state === 'waiting' || job.starting) {
    row.querySelector('.board-progress-bar i').style.width = '0%';
    row.querySelector('.board-progress-line').textContent = job.starting ? 'Starting… · asking the studio on ' + studioPlace() : 'Waiting in line · it starts when one of the ' + MAX_JOBS + ' being made ends';
    row.querySelector('.board-progress-stage').hidden = true;
    return;
  }
  const elapsed = (Date.now() - job.started) / 1000;
  const over = elapsed > job.expected;
  row.dataset.over = String(over);
  row.querySelector('.board-progress-bar i').style.width = (over ? 100 : Math.max(3, 100 * elapsed / job.expected)).toFixed(1) + '%';
  row.querySelector('.board-progress-line').textContent = job.doing + ' · ' + (over ? 'taking longer than usual · ' + spanWords(elapsed) : 'about ' + spanWords(Math.max(1, job.expected - elapsed)) + ' left');
  const stage = stageWords(job.text);
  const stageLine = row.querySelector('.board-progress-stage');
  stageLine.textContent = stage;
  stageLine.hidden = !stage;
}

setInterval(function tickProgress() {
  for (const row of document.querySelectorAll('.board-progress')) moveProgress(row);
}, 500);

// "8 s", "1 min 20 s": a span of time, to the second.
function spanWords(seconds) {
  const whole = Math.round(seconds);
  return whole < 60 ? whole + ' s' : Math.floor(whole / 60) + ' min' + (whole % 60 ? ' ' + whole % 60 + ' s' : '');
}

// The step a job is at, in plain words, from the status lines the scripts and Atlas Cloud send.
function stageWords(status) {
  const text = String(status ?? '');
  if (/saved|saving|building|cutting|download/i.test(text)) return 'Saving';
  if (/processing|running|in_progress|generating/i.test(text)) return 'Making';
  if (/waiting for|queued|queue|created|starting|pending/i.test(text)) return 'In the queue';
  if (/upload|drawing the clean|reading \d/i.test(text)) return 'Sending';
  return '';
}

function average(values, otherwise) {
  const known = values.filter(function isTime(value) { return value > 0; });
  return known.length ? known.reduce(function add(sum, value) { return sum + value; }, 0) / known.length : otherwise;
}

// About how long a take of the voice-over takes, from the takes before, else the voice model's usual time.
function takeSeconds() {
  return average(BOARD.boards.flatMap(function takesOf(board) { return boardTakes(board).map(function took(take) { return take.took; }); }), BOARD.voice.typical ?? 15);
}

// About how long a clip takes on a model, from its clips before, else the model's usual time.
function clipTime(model) {
  const took = Object.values(BOARD.shots).flatMap(function clipsOf(shot) { return shot.clips; }).filter(function isModel(clip) { return clip.model === model.id; }).map(function tookOf(clip) { return clip.took; });
  return average(took, model.typical ?? 120);
}

// ---- The cards.

// A fold for a step's prompt and settings, kept open across renders.
function disclosure(key, title, ...content) {
  const details = element('details', 'board-more');
  details.dataset.fold = key;
  details.open = openParts.has(key);
  details.addEventListener('toggle', function onToggle() {
    if (details.open) openParts.add(key);
    else openParts.delete(key);
  });
  details.append(element('summary', '', title), ...content.filter(Boolean));
  return details;
}

function copyButton(text, what, key, name = 'Copy') {
  const copy = element('button', 'text-button board-copy');
  copy.type = 'button';
  copy.append(element('span', 'label', name));
  if (key) copy.append(element('kbd', '', key));
  copy.addEventListener('click', function onCopy() { copyToClipboard(text, what); });
  return copy;
}

function makePane(shot) {
  const pane = element('div', 'board-pane');
  pane.dataset.tab = 'make';
  const [picture, clip] = makeSteps(shot);
  const steps = element('ol', 'board-steps');
  if (shot.kind === 'motion') {
    steps.append(...motionMakeSteps(shot));
    pane.append(steps);
    return pane;
  }
  steps.append(pictureCard(shot, picture), clipCard(shot, clip));
  pane.append(pictureParts.atlas, steps);
  return pane;
}

// Every card keeps one order: what was made, the settings that decide what the button makes and what
// it costs, the button, then what the model is asked for.

function take(text, name, onPlay) {
  const row = element('div', 'board-take');
  const play = element('button', 'icon-button board-round', '▶');
  play.type = 'button';
  play.setAttribute('aria-label', name);
  play.addEventListener('click', onPlay);
  row.append(play, element('span', '', text));
  return row;
}

// ---- The voice-over: one take of every narrator line of a board, cut into a line per shot. BOARD
// gives each board its takes, newest first, and the one it plays; a new take or a pick changes them
// here at once.

function boardTakes(board) {
  return board.takes ?? [];
}

function playedTake(board) {
  return boardTakes(board).find(function isPlayed(item) { return item.src === board.take; }) ?? null;
}

function voiceShots(board) {
  return board.labels.map(function shotOf(label) { return BOARD.shots[label]; }).filter(function speaks(shot) { return shot.vo; });
}

function takeJob(board) {
  return jobOf(board.variant, 'voice');
}

// The voice model the takes are made with: the one picked in Sound & voice, for the whole video.
function voiceModel() {
  const models = BOARD.voice.models ?? [{ id: BOARD.voice.model, name: BOARD.voice.model, pricePerThousand: BOARD.voice.pricePerThousand, typical: BOARD.voice.typical }];
  return models.find(function isModel(model) { return model.id === BOARD.picks?.voice; }) ?? models[0];
}

// What a new take costs: the direction once, then every line on its own row.
// A take's price: the voice model's for its characters, and on a Mac with no speech-to-text of its
// own, Atlas Cloud's for the word times, by the minute the lines take to say.
function takeCost(board, model = voiceModel()) {
  if (board.speakers) return speakersCost(speakersToMake(board), model);
  const shots = askedShots(board);
  const spoken = ((board.voice ?? BOARD.voice).lead + shots.reduce(function add(total, shot) { return total + shot.spoken.length + 1; }, 0)) / 1000 * model.pricePerThousand;
  const speech = BOARD.voice.speech ? shots.reduce(function add(total, shot) { return total + shot.voSeconds; }, 0) / 60 * BOARD.voice.speech.perMinute : 0;
  return spoken + speech;
}

// The board's lines as a take says them: each shot plays its line while the take says its words.
function useTake(board, picked) {
  board.take = picked.src;
  for (const shot of askedShots(board)) {
    // A clip's own voice stays its shot's.
    if (shot.speech?.by === 'clip') continue;
    const line = picked.lines[shot.id];
    shot.voice = line && line.said === shot.spoken ? { src: line.src, seconds: line.seconds, at: line.at, file: line.src.split('/').pop(), name: picked.voice, took: picked.took, take: picked.src, words: line.words ?? [] } : null;
    shot.voiceStale = picked.stale;
  }
}

// How the take was cut, when not at its pauses, and a line a check heard in the wrong cut.
function takeNote(played) {
  const lines = played && !played.fault ? [played.note, ...(played.warnings ?? [])].filter(Boolean) : [];
  return lines.length ? element('p', 'board-step-note board-take-note', lines.join(' ')) : null;
}

// Plays another take of the board: here at once, and kept for the round through the helper, which
// builds it again with that take's lengths in the timing. It costs nothing.
function pickTake(board, src) {
  const picked = boardTakes(board).find(function isPicked(item) { return item.src === src; });
  if (!picked) return;
  stopPlaying();
  useTake(board, picked);
  renderBoard();
  const command = 'voice.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + board.variant + ' --use ' + picked.file;
  if (!studioKnown()) {
    showToast(picked.name + ' plays here. The studio isn\'t set up on this Mac: ask your agent to run ' + command + ' to keep it.');
    return;
  }
  studioFetch('/voice', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ round: ROUND, variant: board.variant, use: picked.file }) })
    .then(function read(response) { return response.text(); })
    .then(function kept(text) {
      const failed = text.split('\n').filter(Boolean).map(function parse(line) { return JSON.parse(line); }).find(function isError(event) { return event.type === 'error'; });
      showToast(failed ? 'Could not keep ' + picked.name + ': ' + failed.text : variantName(board.variant) + ' plays ' + picked.name + '.');
      if (!failed) takeKept(board);
      followPendingRound();
    })
    .catch(function lost() { showToast(picked.name + ' plays here. Couldn\'t reach the studio on ' + studioPlace() + ': ask your agent to run ' + command + ' to keep it.'); });
}

// The picture the clip starts from: the pictures made as thumbnails, the one on the canvas ringed, each
// with its download, and one line on the one picked; then the model and how many, the button they
// price, and folded, what the picture model is asked for.
function pictureCard(shot, step) {
  const item = stepCard(1, 'Picture', 'The first frame. The clip starts from it.', step);
  if (step.state === 'ready' && shot.realScreen) {
    item.append(...[stepLine(step)].filter(Boolean), element('p', 'board-step-note board-real-screen', 'No picture model draws a real app screen: it would bend it. For movement, make this a motion-graphics shot.'));
    return item;
  }
  if ((step.state === 'blocked' && !step.waits) || ['ready', 'none'].includes(step.state)) {
    item.append(...[stepLine(step)].filter(Boolean));
    return item;
  }
  const made = labelResults(shot.label);
  if (made.length) {
    pictureParts.results.dataset.shape = CANVAS?.[shot.label] && CANVAS[shot.label][0] < CANVAS[shot.label][1] ? 'tall' : 'wide';
    item.append(pictureParts.results, pictureCaption(made));
  }
  else if (shot.oldPicture) {
    item.append(oldPicture(shot));
    // One from the old sketch is chosen with a click, so the clip starts from it.
    if (!shot.oldPicture.sameSketch && !chosenPicture(shot)) {
      const use = element('button', 'tool quiet board-use-old', 'Use this picture');
      use.type = 'button';
      use.title = 'Choose this picture, made from the old sketch, so the clip starts from it';
      use.addEventListener('click', function onUse() { pickOldPicture(shot); });
      item.append(actions(use));
    }
  }
  const uses = useAsLookButtons(shot, chosenPicture(shot)?.file, 'board-use-look');
  if (uses.length) item.append(actions(...uses));
  item.append(...[stepLine(step)].filter(Boolean));
  if (step.job) item.append(progressRow(step.job));
  else if (!step.waits) {
    const settings = element('div', 'board-settings');
    settings.append(setting('Picture model', pictureParts.model), setting('How many', pictureParts.count));
    const button = mainButton('', 0, buttonLook(step));
    button.id = 'board-picture-button';
    pictureButton(button, shot);
    button.addEventListener('click', function onPicture() { makePicture(shot.label); });
    item.append(settings, actions(button), spendNote(button));
    if (missingLooks(shot).length) item.append(looksLine(missingLooks(shot), 'board-step-note board-looks-line'));
  }
  item.append(...[promptChecks(shot), promptPartsBox(shot)].filter(Boolean));
  const promptPart = element('section', 'prompt-box');
  const head = element('div', 'prompt-head');
  head.append(element('h4', 'prompt-title', promptKind('start').head), pictureParts.note);
  promptPart.append(head, pictureParts.text, pictureParts.notes);
  item.append(disclosure('picture', shot.parts ? 'Full prompt' : 'What we ask the picture model for', promptPart, otherTool(pictureParts.copy, ' and set ', pictureParts.size)));
  return item;
}

// What the prompt check found in the words, one line each, such as "Camera height: it says eye level
// and from above. Keep one." The agent clears them before it shows a round.
function promptChecks(shot) {
  const found = shot.promptCheck ?? [];
  if (!found.length) return null;
  const list = element('ul', 'board-checks');
  list.setAttribute('aria-label', 'Prompt check');
  for (const line of found) {
    const item = element('li', 'board-check', line.text);
    item.dataset.kind = line.kind;
    list.append(item);
  }
  return list;
}

// The picture prompt as its parts, a labelled line each with its own Note: the words of the part,
// selectable, and the part's notes under it.
function promptPartsBox(shot) {
  const parts = (shot.parts ?? []).filter(function hasWords(part) { return part.text; });
  if (!parts.length) return null;
  const box = element('section', 'board-parts');
  box.setAttribute('aria-label', 'The picture prompt, part by part');
  box.append(element('h4', 'board-parts-title', 'The picture prompt'));
  for (const part of parts) {
    const kind = PART_KIND + part.key;
    const row = element('div', 'board-part');
    row.dataset.part = part.key;
    const head = element('div', 'board-part-head');
    head.append(element('span', 'board-part-name', part.head), promptNoteButton(function labelOf() { return shot.label; }, kind));
    row.append(head, makePromptText(shot.label, kind, part.text, part.head + ', in the picture prompt'), makePromptNotes(shot.label, kind));
    box.append(row);
  }
  return box;
}

function setting(name, control) {
  const line = element('div', 'board-setting');
  line.append(element('span', 'board-label', name), control);
  return line;
}

// ---- Each step's model: voice and music, picked in Sound & voice, picture and clip, in Make, each once
// for the whole video, and kept with it through the studio (models.json), so the Mac and a phone make with the
// same one. The same select in Sound & voice's cards, the Make view's column heads, its phone sheet and the
// shot panel: each model by name with what its Make costs.

const MODEL_STEPS = {
  voice: { label: 'Voice model', models: function voiceModels() { return BOARD.voice.models ?? [voiceModel()]; } },
  picture: { label: 'Picture model', models: function pictureModels() { return GENERATED?.models ?? []; } },
  clip: { label: 'Clip model', models: function clipModels() { return BOARD.models; } },
  speaking: { label: 'Model for who speaks on camera', models: function speakingModels() { return BOARD.speakingModels; } },
  music: { label: 'Music model', models: function musicModels() { return BOARD.music.models; } },
};

function pickedModelId(step) {
  return step === 'picture' ? modelChoice(pickedModel).id : BOARD.picks[step];
}

// A step's Model: "Kling 3.0 Std · $0.50" for each, price(model) what a Make costs on it, a number, or
// words such as "$0.13 for 2 tracks"; a model with no price shows its name alone.
function stepModelPicker(step, price, focusKey = step + ' model') {
  const select = element('select', 'make-model');
  select.dataset.focus = focusKey;
  select.dataset.step = step;
  select.setAttribute('aria-label', MODEL_STEPS[step].label);
  for (const model of MODEL_STEPS[step].models()) {
    const cost = price ? price(model) : null;
    const option = element('option', '', model.name + (typeof cost === 'string' ? ' · ' + cost : cost > 0 ? ' · ' + money(cost) : ''));
    option.value = model.id;
    option.selected = model.id === pickedModelId(step);
    if (model.note) option.title = model.note;
    select.append(option);
  }
  select.addEventListener('change', function onModel() { pickStepModel(step, select.value); });
  return select;
}

// Picks a step's model for the whole video: here at once, and kept with it through the studio. The
// picture's is viewer.js's pickModel, which keeps it too.
function pickStepModel(step, id) {
  if (step === 'picture') {
    pickModel(id);
    return;
  }
  if (BOARD.picks[step] === id) return;
  BOARD.picks[step] = id;
  if (step === 'music') BOARD.music.model = id;
  renderBoard();
  keepPick(step, id);
}

// Keeps a pick with the video: the studio writes models.json and builds the round again, quietly. A
// page that knows no studio keeps it for itself; its Make messages name the model.
function keepPick(step, id) {
  if (!studioKnown()) return;
  studioFetch('/model', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ round: ROUND, step, model: id }) })
    .then(function read(response) { return response.text(); })
    .then(function kept(text) {
      const failed = text.split('\n').filter(Boolean).map(function parse(line) { return JSON.parse(line); }).find(function isError(event) { return event.type === 'error'; });
      if (failed) showToast('Could not keep the ' + MODEL_STEPS[step].label.toLowerCase() + ': ' + failed.text);
      followPendingRound();
    })
    .catch(function lost() { showToast('Couldn\'t reach the studio on ' + studioPlace() + ': the ' + MODEL_STEPS[step].label.toLowerCase() + ' is picked on this page only.'); });
}

// "Nano Banana 2.1 · 37 s · $0.061" under the chosen picture, ringed, which the clip starts from.
function pictureCaption(made) {
  const picked = chosenResult(made[0].label);
  const caption = element('p', 'board-picture-caption', [picked.name, resultTook(picked), picked.cost === undefined ? '' : money(picked.cost + (picked.check?.cost ?? 0))].filter(Boolean).join(' · '));
  caption.title = resultName(picked.file) + ', the chosen one: the clip starts from it. Click another to choose it';
  const check = pictureCheck(picked);
  if (!check.warnings.length && !check.skipped) return caption;
  const box = element('div', 'board-picture-words');
  const found = element('p', 'board-picture-check', check.warnings.length ? check.warnings.join(' · ') : check.skipped);
  found.dataset.found = String(check.warnings.length > 0);
  found.title = check.warnings.length ? 'The picture check found this. It only warns: make another, or keep this one.' : '';
  box.append(caption, found);
  return box;
}

// A picture an earlier round made, which the clip starts from while the sketch stays the same.
function oldPicture(shot) {
  const old = shot.oldPicture;
  const figure = element('div', 'board-picture board-picture-old');
  const image = element('img');
  if (CANVAS?.[shot.label]) [image.width, image.height] = CANVAS[shot.label];
  image.src = old.src;
  image.alt = 'The picture ' + roundLabel(old.round + '.html') + ' made, which the clip starts from';
  const chosen = chosenPicture(shot)?.file === oldPictureFile(shot);
  figure.append(image, element('span', 'board-picture-pick', old.sameSketch ? 'Made in ' + roundLabel(old.round + '.html') + ' · the clip starts from it' : chosen ? 'Made from the old sketch · the clip starts from it' : 'Made from the old sketch'));
  return figure;
}

// The Picture button says what the model and How many make, with its price: Make the picture, Make 2
// pictures, Make another, Make 2 more. It follows a new pick at once.
function pictureButton(button, shot) {
  const count = imageCount();
  const step = pictureStep(shot);
  const some = labelResults(shot.label).length > 0 || Boolean(shot.oldPicture?.sameSketch);
  const label = step.state === 'failed' ? 'Try again'
    : some ? (count > 1 ? 'Make ' + count + ' more' : 'Make another')
      : shot.oldPicture ? (count > 1 ? 'Make ' + count + ' new ones' : 'Make a new one')
        : count > 1 ? 'Make ' + count + ' pictures' : 'Make the picture';
  button.querySelector('.label').textContent = label;
  pictureCost(button, shot);
  priced(button, picturePrice(shot));
}

// "Using another tool? Copy the prompt and set 9:16 1080 x 1920": the prompt for another tool, quiet,
// inside the fold.
function otherTool(copy, joint, extra) {
  const line = element('p', 'board-other-tool');
  line.append('Using another tool? ', copy, ...(extra ? [joint, extra] : []));
  return line;
}

// The moving clip: the take the animatic plays as a small poster and the other takes in a list, each to
// play or choose; then the model, picked for the whole video, and for a shot that asks for it the
// clip's sound; Make clip with its price; and folded, how it moves.
function clipCard(shot, step) {
  const item = stepCard(2, 'Moving clip', clipHint(shot), step);
  item.dataset.own = shot.label;
  const footage = ownPart(shot);
  const ends = footage.alone ? null : matchEndLine(shot);
  if (ends) item.append(element('p', 'board-step-note board-match-end', ends + ': the clip is made with it as its end picture, so the cut lands on the same picture.'));
  const played = clipToPlay(shot);
  if (played) item.append(clipPoster(played, fromEarlierPicture(shot, played)));
  if (played && fromEarlierPicture(shot, played)) item.append(earlierPictureNote(shot, played, 'board-step-note board-earlier'));
  item.append(...clipNotes(shot, played, 'board-step-note'));
  const others = shot.clips.filter(function isOther(clip) { return clip !== played; });
  if (others.length) item.append(clipList(shot, others));
  item.append(...[stepLine(step)].filter(Boolean));
  if (footage.alone) {
    item.append(...[cameraSetting(shot)].filter(Boolean), ...footage.parts);
    return item;
  }
  const start = startImageFor(shot);
  if (step.job) item.append(progressRow(step.job));
  else {
    if (step.state !== 'blocked' && !start.ready) item.append(element('p', 'board-step-note', start.text));
    item.append(clipSettings(shot));
    if ((start.ready || start.own) && !speechWaits(shot)) item.append(...clipButton(shot, step, start));
    else if (played && speechWaits(shot)) item.append(element('p', 'board-step-note', speechWaits(shot)));
    item.append(...footage.parts);
  }
  const motion = shot.prompts.motion;
  const model = clipModel(shot);
  const facts = [shot.onCamera ? 'Says the line' : clipSoundOn(shot) && model.audio ? 'Sound on' : 'Sound off', shot.prompts.end || ends ? 'an end picture' : 'no end picture', shot.clipSeconds[model.id] > shot.duration + 1e-9 ? 'trimmed to ' + boardSeconds(shot.duration) + ' in the edit' : ''].filter(Boolean);
  item.append(disclosure('motion', 'How it moves',
    motion ? promptBox(shot.label, 'motion', motion, 'How it moves, for the video model') : null,
    motion ? otherTool(copyButton(motion, 'motion prompt', '', 'Copy the prompt'), ' · ', facts.join(' · ')) : null,
    shot.prompts.end ? promptBox(shot.label, 'end', shot.prompts.end, 'The end picture, for the picture model') : null,
    shot.prompts.end ? otherTool(copyButton(shot.prompts.end, 'end picture prompt', '', 'Copy the end picture prompt')) : null,
    shot.prompts.negative ? promptBox(shot.label, 'negative', shot.prompts.negative, 'What to keep out, for the video model') : null,
  ));
  return item;
}

function clipHint(shot) {
  return shot.onCamera ? cameraName(shot) + ' says the line in the picture' + (followsLine(shot) ? ', in the voice from Sound & voice.' : ', in a voice the clip brings itself.') : 'The shot moving, made from its picture.';
}

// What a take of the shot's clip costs on a model, the one picked by default: its length on the model
// at its price a second, with sound when the shot is made with sound. 0 when its clips are too short.
function clipPrice(shot, model = clipModel(shot)) {
  const seconds = shot.clipSeconds[model.id];
  return seconds ? clipRate(model, shot) * seconds : 0;
}

// Clips are silent: the voice and the sound are laid in the edit. A shot whose data asks for sound made
// with the clip, such as someone speaking on camera, offers it here, on until turned off.
const clipSoundOff = new Set();

function clipSoundOn(shot) {
  return shot.clipSound === true && !clipSoundOff.has(shot.label);
}

function clipSettings(shot) {
  const settings = element('div', 'board-settings');
  settings.append(...[unsaidLine(shot) ?? cameraSetting(shot)].filter(Boolean), setting('Make the next ones with', stepModelPicker(shot.onCamera ? 'speaking' : 'clip', function price(model) { return clipPrice(shot, model); }, shot.label + ' clip model')));
  if (shot.clipSound === true && !shot.onCamera && BOARD.models.some(function hasSound(model) { return model.audio; })) {
    const on = clipSoundOn(shot);
    const sound = element('button', 'tool board-sound', 'Clip sound: ' + (on ? 'on' : 'off'));
    sound.type = 'button';
    sound.setAttribute('aria-pressed', String(on));
    sound.title = on ? 'The clip is made with sound, which costs more on some models. Click to make it silent' : 'The clip is made silent. Click to make it with sound';
    sound.addEventListener('click', function onSound() {
      if (on) clipSoundOff.add(shot.label);
      else clipSoundOff.delete(shot.label);
      renderInspector();
    });
    settings.append(sound);
  }
  return settings;
}

// What would waste a clip of the shot if it were made now, in words that go after its name: a start image
// that is the grey sketch, graphics that would hide the clip, a note not sent or not answered yet.
function clipDoubts(shot) {
  const open = notes.pins.filter(function isOpen(pin) {
    return pin.label === shot.label && !pin.approve && !['round', 'answered', 'not-done'].includes(noteStanding(pin)?.state);
  });
  const start = startImageFor(shot);
  const hides = shot.composition?.hides;
  return [
    start.ready && !start.still && shot.still === 'frame' && !shot.realUI && builtJoin(shot).type !== 'match' ? 'starts from the grey sketch, not a made picture' : null,
    hides === 'stand-in' ? 'still shows a stand-in in its graphics, which would hide the clip' : hides === 'covered' ? 'has graphics that cover the whole clip' : null,
    open.some(function isUnsent(pin) { return !pin.sent; }) ? 'has a note not sent yet' : open.length ? 'has a note ' + agentName() + ' has not answered' : null,
  ].filter(Boolean);
}

// "Shot 3 has a note not sent yet. Shot 5 ...": one line by a button that makes clips of shots, which it
// never stops. shots is a function, as notes and answers come while it shows.
function doubtLine(shots) {
  const line = element('p', 'board-step-note clip-doubts');
  line.dataset.tone = 'warn';
  line.setAttribute('role', 'status');
  line.sayDoubts = function sayDoubts() {
    const words = shots().map(function wordsOf(shot) { return [shot.n, clipDoubts(shot)]; }).filter(function some([, doubts]) { return doubts.length; }).map(function sentence([n, doubts]) { return 'Shot ' + n + ' ' + listWords(doubts) + '.'; }).join(' ');
    line.hidden = !words;
    if (line.textContent !== words) line.textContent = words;
  };
  line.sayDoubts();
  return line;
}

function refreshDoubts() {
  for (const line of document.querySelectorAll('.clip-doubts')) line.sayDoubts();
}

// Make clip, or Make another once the shot has a take, on the model picked, with its price.
function clipButton(shot, step, start) {
  const model = clipModel(shot);
  const seconds = shot.clipSeconds[model.id];
  const label = step.state === 'failed' ? 'Try again' : clipToPlay(shot) ? 'Make another' : 'Make clip';
  const button = mainButton(label, seconds ? clipPrice(shot, model) : 0, buttonLook(step));
  button.classList.add('board-clip-button');
  button.title = model.name + (seconds ? ', a ' + seconds + ' s clip' : '') + (studioKnown() ? '' : '. The studio isn\'t set up on this Mac, so this copies a message for your agent');
  button.disabled = !seconds;
  button.addEventListener('click', function onClip() { makeClip(shot.label, start.still, null, Boolean(start.own)); });
  const short = seconds ? null : element('p', 'board-step-note', model.name + '\'s clips are too short for this shot. Pick another model.');
  return [actions(button), ...[short].filter(Boolean), doubtLine(function thisShot() { return [shot]; }), spendNote(button)];
}

// The take the animatic plays, as a small poster with its name, length and model; a click plays it on
// the frame.
function clipPoster(clip, earlier = false) {
  const poster = element('button', 'board-poster');
  poster.type = 'button';
  poster.dataset.earlier = String(earlier);
  const cost = clip.cost === null ? '' : ', ' + (clip.costReported ? '' : '≈ ') + money(Number(clip.cost));
  poster.title = 'Play this clip on the frame. ' + clip.file + cost;
  const video = element('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.src = clip.src + '#t=0.1';
  video.setAttribute('aria-hidden', 'true');
  const words = element('span', 'board-poster-words');
  words.append(element('strong', '', takeName(clip) + ' · ' + clip.seconds + ' s'), element('span', '', clip.name + ' · plays in the animatic'));
  poster.append(video, words);
  poster.addEventListener('click', function onPlay() { previewClip(clip); });
  return poster;
}

// The model's price for a second of this shot's clip: with sound on, some cost more.
function clipRate(model, shot) {
  return (shot.onCamera ? model.speaks === 'itself' : clipSoundOn(shot)) && model.audio ? model.soundPrice : model.price;
}

// The other takes of the shot, each with its model: older ones, which Use plays in its place, and those
// of an older motion prompt, which no longer play.
function clipList(shot, clips) {
  const list = element('ul', 'board-clip-list');
  for (const clip of clips) {
    const item = element('li', 'board-clip-row');
    const cost = clip.cost === null ? '' : (clip.costReported ? '' : '≈ ') + money(Number(clip.cost));
    const play = element('button', 'icon-button board-round', '▶');
    play.type = 'button';
    play.title = 'Play this clip on the frame';
    play.setAttribute('aria-label', 'Play ' + clip.file);
    play.addEventListener('click', function onPlay() { previewClip(clip); });
    item.append(play, element('strong', 'board-clip-name', takeName(clip)), element('span', '', clip.name + ' · ' + clip.seconds + ' s'));
    if (clip.stale) item.append(element('span', 'board-tag', staleWords(clip)));
    else if (fromEarlierPicture(shot, clip)) item.append(element('span', 'board-tag', 'earlier picture'));
    if (!clip.stale) {
      const use = element('button', 'text-button board-clip-use', 'Use');
      use.type = 'button';
      use.title = 'Play ' + takeName(clip) + ' in the animatic, the film and the export. It costs nothing';
      use.setAttribute('aria-label', 'Use ' + takeName(clip) + ' of shot ' + shot.n);
      use.addEventListener('click', function onUse() { chooseClip(shot, clip); });
      item.append(use);
    }
    item.title = clip.file + ', ' + new Date(clip.created).toLocaleString() + (cost ? ', ' + cost : '');
    list.append(item);
  }
  return list;
}

// ---- Making: every picture, voice and clip being made, one job a shot and kind, side by side. Up to
// MAX_JOBS run at once; more wait in line and start by themselves. Each runs in the studio server on
// this Mac and has its own progress, Cancel and result in its card, which shows what comes back at
// once. A press shows Starting… at once; when the studio does not answer, or stops, the card says why
// in plain words, with Try again. The scripts build the round file again quietly, so the tab stays
// where it is. A page that knows no studio server copies a message asking the agent to run the script.

function startJob(spec) {
  const key = jobKey(spec.label, spec.kind);
  if (jobs.has(key)) return;
  jobEnds.delete(key);
  if (!studioKnown()) {
    jobEnds.set(key, { text: troubleWords({ trouble: 'none' }, spec.model, {}) });
    spec.offline();
    renderBoard();
    return;
  }
  jobs.set(key, { ...spec, key, state: 'waiting', started: 0, text: '', controller: new AbortController(), landed: 0 });
  // A press stops the film; Make all, which starts a clip as its picture comes back, lets it play on.
  if (spec.batch !== 'all') stopPlaying();
  pumpJobs();
  if (!playing) renderBoard();
}

function jobLeft(job, made) {
  document.dispatchEvent(new CustomEvent('studio:job-end', { detail: { job, made } }));
}

// Whether a make that costs total can go out: with no key the Connect Atlas Cloud card shows instead,
// in the shot panel's Make tab or in Sound & voice, and a balance Atlas Cloud said is too low stops it with a line.
function atlasReady(total) {
  if (atlasCardShown()) {
    if (boardView !== 'sound') {
      if (boardTab !== 'make') setTab('make');
      if (!imagePanelShown()) setImagePanel(true, true);
    }
    focusAtlasCard();
    return false;
  }
  const balance = knownBalance();
  if (balance !== undefined && balance < total) {
    showToast('Not enough balance: Atlas Cloud has ' + balanceText(atlasKey.balance) + ', and this costs about ' + exactCost(total) + '.');
    return false;
  }
  return true;
}

// Starts what waits in line while fewer than MAX_JOBS run.
function pumpJobs() {
  const all = [...jobs.values()];
  const free = MAX_JOBS - all.filter(function isRunning(job) { return job.state === 'running'; }).length;
  for (const job of all.filter(function isWaiting(job) { return job.state === 'waiting'; }).slice(0, Math.max(0, free))) runJob(job);
}

function cancelJob(key) {
  const job = jobs.get(key);
  if (!job) return;
  if (job.state === 'running') {
    job.controller.abort();
    return;
  }
  jobs.delete(key);
  jobLeft(job, false);
  showToast('Took the ' + job.what + ' out of the line.');
  renderBoard();
}

async function runJob(job) {
  job.state = 'running';
  job.starting = true;
  job.started = Date.now();
  const ended = await runInStudio(job.path, job.body, {
    signal: job.controller.signal,
    onStarted: function onStarted() {
      job.starting = false;
      job.started = Date.now();
      if (!playing) renderBoard();
    },
    onEvent: function onEvent(event) {
      if (event.type === 'status') {
        job.text = event.text;
        if (typeof event.share === 'number') job.share = event.share;
      }
      if (event.noKey) setAtlasKey({ key: 'none' });
      if (event.type === 'result') {
        job.landed += 1;
        spentHere += (Number(event.result?.cost ?? event.result?.estimate ?? 0) || 0) + (Number(event.result?.check?.cost) || 0);
        job.land(event);
      }
    },
  });
  jobs.delete(job.key);
  // What it cost counts in the week until the studio says the week again, with it in; so does a job
  // cancelled after Atlas Cloud took it.
  const charged = job.landed > 0 || ended?.trouble === 'cancelled';
  if (charged) ranSince.push({ price: job.price, started: job.started });
  if (ended?.trouble === 'cancelled') {
    if (!job.quiet) showToast('Cancelled the ' + job.what + '.' + (job.landed ? ' Kept what came back first.' : ''));
  }
  else if (!job.landed || ended) {
    const text = ended ? troubleWords(ended, job.model, { thing: job.thing ?? (job.kind === 'voice' ? 'voice-over' : job.kind), otherwise: keyFree(ended.text ?? '').split('\n')[0] }) : 'Nothing came back.';
    jobEnds.set(job.key, { text });
    showToast(job.what.charAt(0).toUpperCase() + job.what.slice(1) + ': ' + text);
    if (QUOTA_USED.test(ended?.text ?? '')) emptyTheLine();
  }
  else showToast(job.done ?? 'Made the ' + job.what + '.');
  jobLeft(job, job.landed > 0 && ended?.trouble !== 'cancelled');
  pumpJobs();
  if (!playing) renderBoard();
  if (charged) checkAtlas();
  followPendingRound();
}

// Atlas Cloud refused a job because the key's weekly limit is used up: what waits in line would be
// refused too, so it leaves the line, with one line that says so. Nothing tries again by itself.
const QUOTA_USED = /weekly quota|quota reached|weekly limit is used up/i;
function emptyTheLine() {
  const waiting = [...jobs.values()].filter(function isWaiting(job) { return job.state === 'waiting'; });
  for (const job of waiting) {
    jobs.delete(job.key);
    jobLeft(job, false);
  }
  if (waiting.length) showToast('Took ' + (waiting.length === 1 ? 'the ' + waiting[0].what : waiting.length + ' jobs') + ' out of the line: your Atlas key\'s weekly limit is used up. It resets ' + resetsWords() + '.');
}

// Make the picture, key I: the clean sketch and the prompt to the picture model, How many times. A
// Make all checks the key and the balance for all its pictures first, and names itself in batch.
function makePicture(label, batch = null) {
  const shot = BOARD.shots[label];
  if (!GENERATED || !shot) return;
  const waits = pictureWaits(shot);
  if (waits) {
    showToast(waits.line);
    return;
  }
  const model = modelFor(label);
  if (!batch && !atlasReady((model.prices[label] ?? 0) * imageCount())) return;
  const count = imageCount();
  // A shot that continues from another sends that shot's chosen picture.
  const follows = followedShot(shot) ? chosenPicture(followedShot(shot))?.file ?? null : null;
  startJob({
    batch,
    label,
    kind: 'picture',
    model,
    price: picturePrice(shot),
    path: '/generate',
    body: { round: ROUND, label, model: model.id, count, ...(follows ? { follows } : {}) },
    what: (count > 1 ? count + ' pictures' : 'picture') + ' of shot ' + shot.n,
    doing: 'Drawing ' + (count > 1 ? count + ' pictures' : 'the picture') + ' with ' + model.name,
    expected: pictureSeconds(model),
    offline: function offline() { copyGenerate(label, model, count); },
    land: landPicture,
  });
}

// A picture as it comes back: in the results at once, and on the canvas when its shot is on screen.
function landPicture(event) {
  const result = event.result;
  results.unshift(result);
  freshResults.add(result.file);
  lastResult[result.label] = result.file;
  if (currentLabel() === result.label && !editor && !promptEditor) setResultOnCanvas(result);
  else renderResults();
}

// Make clip: a take of the shot's clip on the model picked, which plays once it lands. ownFrame lets it
// start from the last frame of the real footage before it.
function makeClip(label, still, batch = null, ownFrame = false) {
  const shot = BOARD.shots[label];
  const model = clipModel(shot);
  const sound = clipSoundOn(shot);
  const what = 'clip of shot ' + shot.n;
  const command = 'clip.mjs ' + FOLDER + ' --round ' + ROUND + ' --shot ' + label + ' --model ' + model.id + (still ? ' --still ' + still : '') + (shot.clipSound === true ? ' --sound ' + (sound ? 'on' : 'off') : '') + (ownFrame ? ' --own-frame' : '');
  const message = ['Make a ' + what + ' in ' + roundLabel(ROUND + '.html') + ' with ' + model.name, '', 'Video folder: ' + FOLDER, 'Round: ' + ROUND + ' (' + FOLDER + '/' + ROUND + '.html)', 'Shot: ' + label + ', ' + boardSeconds(shot.duration) + ', a ' + shot.clipSeconds[model.id] + ' s clip', 'Start image: ' + startImageFor(shot).text, '', 'Next: use the storyboard skill. Run ' + command + '. It builds the round again, so the studio shows the clip.'].join('\n');
  startJob({
    batch,
    label,
    kind: 'clip',
    model,
    price: clipPrice(shot, model),
    path: '/clip',
    body: { round: ROUND, label, model: model.id, still: still ?? null, sound, ...(ownFrame ? { ownFrame } : {}) },
    what,
    doing: 'Making the clip with ' + model.name,
    expected: clipTime(model),
    offline: function offline() { copyToClipboard(message, 'message for your agent: the studio isn\'t set up on this Mac. Paste it into your agent'); },
    land: function land(event) {
      if (!event.shown) return;
      shot.clips = [event.shown, ...shot.clips.filter(function isOther(clip) { return clip.file !== event.shown.file; })];
      shot.clipChosen = event.shown.file;
      // Its own voice, and the length it gives the shot, come with the round built again.
      if (shot.onCamera && (event.shown.speech === 'clip' || shot.speech.by === 'clip')) lengthsChanged = true;
    },
  });
}

// A new take of the board's whole voice-over: one job, every line read at once so they sound alike, and
// cut per shot. What comes back plays at once: the board's take, each shot's line in it.
function makeTake(variant, batch = null) {
  const board = boardOf(variant);
  const shots = askedShots(board);
  if (!shots.length) return;
  if (board.speakers) {
    makeVoices(board, null, batch);
    return;
  }
  const model = voiceModel();
  const command = 'voice.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + variant + ' --model ' + model.id;
  const message = ['Make a take of the whole voice-over of ' + variantName(variant) + ' in ' + roundLabel(ROUND + '.html') + ' with ' + (board.voice ?? BOARD.voice).name + ' on ' + model.name, '', 'Video folder: ' + FOLDER, 'Round: ' + ROUND + ' (' + FOLDER + '/' + ROUND + '.html)', 'Lines: ' + shots.map(function line(shot) { return 'shot ' + shot.n; }).join(', '), '', 'Next: use the storyboard skill. Run ' + command + '. It reads every line in one take, cuts it per shot and builds the round again, so the studio plays it.'].join('\n');
  startJob({
    batch,
    label: variant,
    kind: 'voice',
    model,
    price: takeCost(board, model),
    path: '/voice',
    body: { round: ROUND, variant, model: model.id },
    what: 'voice-over',
    doing: 'Reading ' + shots.length + (shots.length === 1 ? ' line' : ' lines') + ' in one take',
    expected: takeSeconds(),
    offline: function offline() { copyToClipboard(message, 'message for your agent: the studio isn\'t set up on this Mac. Paste it into your agent'); },
    land: function land(event) {
      if (!event.shown) return;
      board.takes = [event.shown, ...boardTakes(board).filter(function isOther(item) { return item.src !== event.shown.src; })];
      useTake(board, event.shown);
      if (event.shown.fault) this.done = event.shown.fault;
    },
  });
}

// ---- The timeline: one track per board, each shot as wide as its time, then a ruler and the playhead.
// On a phone it is a transport row (play, the time and ⋯ for the rest of the head) over one strip of
// the board on screen, which scrolls sideways, each shot as wide as its time; no ruler.

function rulerStep(total) {
  return [1, 2, 5, 10, 15, 30, 60].find(function fits(step) { return total / step <= 12; }) ?? 60;
}

function renderTimeline() {
  const board = currentBoard();
  renderSubtitles();
  // The strip keeps its scroll while it shows the same board.
  const shownTrack = timeline.querySelector('.board-track[data-current="true"]');
  const scrolled = shownTrack && shownTrack.dataset.variant === board.variant ? shownTrack.scrollLeft : 0;
  const head = element('div', 'board-timeline-head');
  const play = element('button', 'tool board-play');
  play.type = 'button';
  play.id = 'board-play';
  play.title = (playing ? 'Pause' : 'Play the animatic, each shot with its camera move') + ', key Space';
  play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  play.append(element('span', 'board-play-icon', playing ? '❚❚' : '▶'), element('span', 'label', playing ? 'Pause' : 'Play'), element('kbd', '', 'Space'));
  play.addEventListener('click', togglePlay);
  const clock = element('span', 'detail board-clock', shotTime(playhead) + ' / ' + shotTime(board.total));
  clock.id = 'board-time';
  // The rest of the head: in a row on a wider screen, under ⋯ on a phone.
  const extras = element('div', 'board-extras');
  extras.id = 'board-extras';
  extras.setAttribute('role', 'group');
  extras.setAttribute('aria-label', 'Playback');
  extras.dataset.open = String(transportOpen);
  head.append(play, clock, ...(draftBeingMade(board) ? [element('span', 'board-draft', 'Making the draft voice…')] : []), extras);
  if (BOARD.target) {
    const off = Math.abs(board.total - BOARD.target) > 0.5;
    const runtime = element('span', 'board-pill' + (off ? ' warn' : ''), boardSeconds(board.total) + ' of ' + boardSeconds(BOARD.target));
    runtime.title = off ? 'The shots run ' + (board.total > BOARD.target ? 'over' : 'under') + ' the target length in brief.md' : 'On the target length';
    extras.append(runtime);
  }
  if (BOARD.stage !== 'concepts') {
    const over = board.labels.filter(function isOver(label) { return BOARD.shots[label].over > 0; }).length;
    if (over) extras.append(element('span', 'board-pill warn', over + (over === 1 ? ' narrator line runs over' : ' narrator lines run over')));
  }
  const spacer = element('span', 'board-spacer');
  extras.append(spacer);
  const timing = timingPill(board);
  if (timing) extras.append(timing);
  const voice = playSwitch('board-voice', 'Sound', voiceOn ? SOUND_ICON : SOUND_OFF_ICON, voiceOn, (voiceOn ? 'Sound on' : 'Sound off') + ': the narrator\'s voice and the music in the animatic, and a draft voice for a line with none yet');
  voice.addEventListener('click', function onVoice() {
    voiceOn = !voiceOn;
    try { localStorage.setItem(BOARD_VOICE_KEY, voiceOn ? 'on' : 'off'); }
    catch {}
    if (playing) planVoice(boardOf(playing.variant));
    if (!voiceOn) for (const video of clipVideos.values()) video.muted = true;
    renderTimeline();
  });
  const note = element('button', 'text-button board-note-here');
  note.type = 'button';
  note.id = 'board-note-here';
  note.append(element('span', 'label', 'Note at ' + shotTime(playhead)), element('kbd', '', 'N'));
  note.addEventListener('click', function onNoteHere() {
    setTransportMenu(false);
    noteAtPlayhead();
  });
  extras.append(...[voice, subtitlesButton(board), BOARD.stage !== 'concepts' ? safeButton() : null, note].filter(Boolean));
  const more = element('button', 'icon-button phone-only board-transport-more');
  more.type = 'button';
  more.id = 'board-transport-more';
  more.setAttribute('aria-label', 'Sound, subtitles, safe zones, a note at this moment and the length');
  more.setAttribute('aria-controls', extras.id);
  more.setAttribute('aria-expanded', String(transportOpen));
  more.innerHTML = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><circle class="dot" cx="3.5" cy="8" r="0.9"/><circle class="dot" cx="8" cy="8" r="0.9"/><circle class="dot" cx="12.5" cy="8" r="0.9"/></svg>';
  more.addEventListener('click', function onTransportMore() { setTransportMenu(!transportOpen); });
  head.append(more);

  const tracks = element('div', 'board-tracks');
  for (const item of BOARD.boards) {
    const track = element('div', 'board-track');
    track.dataset.current = String(item === board);
    track.dataset.variant = item.variant;
    if (BOARD.boards.length > 1) track.append(element('span', 'board-track-name', variantName(item.variant) + ' · ' + boardSeconds(item.total)));
    const lane = element('div', 'board-lane');
    lane.style.setProperty('--board-lane-width', laneWidth(item) + 'px');
    for (const label of item.labels) lane.append(shotBlock(BOARD.shots[label]));
    if (item === board) {
      const chips = joinChips(board);
      // The chips sit in a row of their own over the cards, clear of every picture and label.
      lane.dataset.joins = String(chips.length > 0);
      lane.append(playheadMark(board), ...momentMarks(board), ...chips);
    }
    // A click anywhere on a lane picks the shot there and puts the playhead at that moment. On a phone,
    // a tap on a shot's card goes to its start.
    lane.addEventListener('click', function onLane(event) {
      const card = phoneLayout() && event.target.closest('.board-block');
      if (card) {
        seek(item, BOARD.shots[card.dataset.shot].in);
        return;
      }
      const box = lane.getBoundingClientRect();
      seek(item, Math.max(0, Math.min(item.total - 0.05, (event.clientX - box.left) / box.width * item.total)));
    });
    track.append(lane);
    if (item === board) {
      const voiceLane = voiceWordsLane(item);
      if (voiceLane) track.append(voiceLane);
    }
    tracks.append(track);
  }
  const ruler = element('div', 'board-ruler');
  ruler.dataset.total = String(board.total);
  timeline.replaceChildren(head, tracks, ruler);
  placeRuler();
  placeJoinChips();
  const strip = tracks.querySelector('.board-track[data-current="true"]');
  strip.scrollLeft = scrolled;
  revealCard(strip);
}

// A strip on a phone: each second this wide, and the shortest shot no narrower than a card can be.
const STRIP_SECOND = 22;
const STRIP_CARD = 60;

function laneWidth(board) {
  const shortest = Math.min(...board.labels.map(function durationOf(label) { return BOARD.shots[label].duration; }));
  return Math.round(board.total * Math.max(STRIP_SECOND, STRIP_CARD / Math.max(shortest, 0.1)) + 3 * (board.labels.length - 1));
}

// The shot on screen keeps its card in view in a strip that scrolls.
function revealCard(strip) {
  const card = strip.querySelector('.board-block[aria-pressed="true"]');
  if (!card || strip.scrollWidth <= strip.clientWidth) return;
  const [inner, outer] = [card.getBoundingClientRect(), strip.getBoundingClientRect()];
  if (inner.left < outer.left) strip.scrollLeft -= outer.left - inner.left + 8;
  else if (inner.right > outer.right) strip.scrollLeft += inner.right - outer.right + 8;
}

// The ruler's labels at its width: a step with room for a label between two, at most 12 of them,
// and the end. A label that would touch the one before it is skipped; the end is always kept, in place
// of the one before it. The first and the last sit inside the ruler's ends.
const RULER_GAP = 8;

function placeRuler() {
  const ruler = timeline.querySelector('.board-ruler');
  const width = ruler ? ruler.clientWidth : 0;
  if (!width) return;
  const total = Number(ruler.dataset.total);
  const tick = function tick(at) {
    const label = element('span', 'board-tick', shotTime(at));
    label.style.left = at / total * 100 + '%';
    return label;
  };
  const widest = tick(total);
  ruler.replaceChildren(widest);
  // Room for a label centred on its tick beside one that starts or ends at the ruler's edge.
  const room = widest.getBoundingClientRect().width * 1.5 + RULER_GAP;
  const step = Math.max(rulerStep(total), [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find(function fits(seconds) { return seconds / total * width >= room; }) ?? total);
  const labels = [];
  for (let at = 0; at < total - 1e-9; at += step) labels.push(tick(at));
  labels.push(tick(total));
  ruler.replaceChildren(...labels);
  const kept = [labels[0]];
  for (const label of labels.slice(1, -1)) {
    if (label.getBoundingClientRect().left >= kept[kept.length - 1].getBoundingClientRect().right + RULER_GAP) kept.push(label);
    else label.remove();
  }
  const last = labels[labels.length - 1];
  while (kept.length > 1 && last.getBoundingClientRect().left < kept[kept.length - 1].getBoundingClientRect().right + RULER_GAP) kept.pop().remove();
}

// ⋯ on a phone's transport row: Sound, a note at this moment, the length and the rest of the head.
let transportOpen = false;

function setTransportMenu(open) {
  transportOpen = open;
  const extras = document.getElementById('board-extras');
  if (extras) extras.dataset.open = String(open);
  document.getElementById('board-transport-more')?.setAttribute('aria-expanded', String(open));
}

// A switch of the play bar: its name after an icon, pressed while on, and in its tooltip what it does
// and its key.
const SOUND_ICON = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.75 6.25h2.5L8.5 3.5v9L5.25 9.75h-2.5z"/><path d="M10.75 5.9a3 3 0 0 1 0 4.2M12.4 4.3a5.25 5.25 0 0 1 0 7.4"/></svg>';
const SOUND_OFF_ICON = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.75 6.25h2.5L8.5 3.5v9L5.25 9.75h-2.5z"/><path d="M10.75 6.25l3.25 3.5M14 6.25l-3.25 3.5"/></svg>';

function playSwitch(className, name, icon, on, title) {
  const button = element('button', 'text-button board-switch ' + className);
  button.type = 'button';
  button.setAttribute('aria-pressed', String(on));
  button.title = title;
  button.innerHTML = icon;
  button.append(element('span', 'label', name));
  return button;
}

// A clip's first frame on the strip: one muted video a clip, kept across renders so it loads once.
const clipThumbs = new Map();

// The strip's picture of a shot, as the animatic plays it: its clip's first frame, its chosen picture,
// or its sketch; on Blockout a filmed shot's sketch without the graphics that go over it.
function shotThumb(shot) {
  const media = shownMedia(shot);
  if (media.clip) {
    if (!clipThumbs.has(media.clip.src)) {
      const video = element('video', 'board-thumb');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'metadata';
      video.setAttribute('aria-hidden', 'true');
      video.src = media.clip.src + '#t=0.1';
      clipThumbs.set(media.clip.src, video);
    }
    return clipThumbs.get(media.clip.src);
  }
  const picture = element('img', 'board-thumb');
  picture.src = media.picture?.src ?? (resultMode ? shot.thumb : shot.sketchThumb ?? shot.thumb);
  picture.alt = '';
  return picture;
}

// On Result, a filmed shot's graphics over its clip or picture on the strip, as the film has them.
function graphicsThumb(shot) {
  const media = shownMedia(shot);
  if (!shot.overlayStill || !(media.clip || media.picture)) return null;
  const graphics = element('img', 'board-thumb-graphics');
  graphics.src = shot.overlayStill;
  graphics.alt = '';
  return graphics;
}

function shotBlock(shot) {
  const block = element('button', 'board-block');
  block.type = 'button';
  block.dataset.shot = shot.label;
  block.style.flexGrow = String(shot.duration);
  block.setAttribute('aria-pressed', String(shot.label === currentLabel()));
  block.dataset.over = String(shot.over > 0);
  const approval = shotNotes(shot.label, 'approve')[0];
  block.dataset.approved = shot.approved ? 'locked' : approval ? 'asked' : 'no';
  block.title = 'Shot ' + shot.n + ', ' + (shot.beat || shot.id) + ', ' + boardSeconds(shot.duration) + (BOARD.stage === 'concepts' ? '' : '. ' + kindWords(shot)) + (shot.over > 0 ? '. ' + overWords(shot).replace(/\.$/, '') : '') + (shot.approved ? '. Approved and locked' : approval ? '. Approved, ' + (approval.sent ? 'sent' : 'not sent') : '');
  block.setAttribute('aria-label', block.title);
  const picture = shotThumb(shot);
  const name = element('span', 'board-block-name', shot.n + ' ' + (shot.beat || shot.id));
  // The time the narrator runs over, short so a short shot's card shows it whole; the title says it in words.
  const meta = element('span', 'board-block-meta', boardSeconds(shot.duration) + (shot.over > 0 ? ' · +' + boardSeconds(shot.over) : ''));
  // A phone's card has room for the shot's number and time; its name is in the title.
  const short = element('span', 'board-block-short', shot.n + ' · ' + boardSeconds(shot.duration));
  block.append(picture, ...[graphicsThumb(shot)].filter(Boolean), name, meta, short);
  if (BOARD.stage !== 'concepts') {
    const kind = kindIcon(shot);
    kind.classList.add('board-kind-mark');
    kind.dataset.kind = shot.kind ?? 'footage';
    block.append(kind);
  }
  if (block.dataset.approved !== 'no') block.append(element('span', 'board-tick-mark', '✓'));
  const clip = clipToPlay(shot);
  if (clip && fromEarlierPicture(shot, clip)) block.append(element('span', 'board-earlier-mark', 'Earlier picture'));
  if (shot.changes.length && !(shot.changes.length === 1 && /^approved/.test(shot.changes[0]))) block.append(element('span', 'board-changed', ''));
  const count = notes.pins.filter(function isOn(pin) { return pin.label === shot.label && !pin.approve; }).length;
  if (count) block.append(element('span', 'board-notes-count', String(count)));
  return block;
}

// The voice track under the shots: each line as a bar from its shot's start for as long as its cut
// runs, and over it the line's phrases as the subtitles split them, each a block at its time. A phrase
// longer than its block ends in an ellipsis and shows whole on hover or focus; a click puts the
// playhead on it. A line with no take shows no bar.
function voiceWordsLane(board) {
  const shots = board.labels.map(function shotOf(label) { return BOARD.shots[label]; });
  if (!shots.some(function voiced(shot) { return shot.voice; })) return null;
  const lane = element('div', 'board-voice-lane');
  lane.setAttribute('aria-label', 'The voice-over\'s phrases');
  for (const shot of shots) {
    const part = element('div', 'board-voice-part');
    part.style.flexGrow = String(shot.duration);
    if (shot.voice) {
      const bar = element('span', 'board-voice-bar');
      bar.style.width = Math.min(100, shot.voice.seconds / shot.duration * 100) + '%';
      bar.dataset.over = String(shot.voice.seconds > shot.duration + 0.05);
      part.append(bar);
      const phrases = shot.phrases ?? [];
      phrases.forEach(function placePhrase(phrase, index) {
        const block = phraseBlock(board, shot, phrase, phrases[index + 1]?.start ?? phrase.end);
        if (block) part.append(block);
      });
    }
    lane.append(part);
  }
  return lane;
}

// A phrase's block, inside its shot's part of the lane, from its first word until the next phrase
// starts, at until, as the subtitles keep it on screen: null when the shot is cut before it is said.
// In the board's second half it opens to the left when shown whole, so it stays on the lane.
function phraseBlock(board, shot, phrase, until) {
  const start = Math.min(phrase.start, shot.duration);
  const end = Math.min(until, shot.duration);
  if (end - start < 0.05) return null;
  const at = Math.round((shot.in + phrase.start) * 10) / 10;
  const subtitled = Boolean(board.subtitles?.on) && shot.subtitleState === 'shown';
  const block = element('button', 'board-phrase');
  block.type = 'button';
  block.dataset.at = String(at);
  block.dataset.subtitled = String(subtitled);
  block.setAttribute('aria-label', phrase.text + ', at ' + shotTime(at) + (subtitled ? '' : ', with no subtitles'));
  block.style.setProperty('--phrase-width', 'calc(' + (end - start) / shot.duration * 100 + '% - 2px)');
  if ((shot.in + (start + end) / 2) / board.total > 0.5) block.style.right = (1 - end / shot.duration) * 100 + '%';
  else block.style.left = start / shot.duration * 100 + '%';
  block.append(element('span', 'board-phrase-text', phrase.text));
  block.addEventListener('click', function onPhrase() {
    seek(board, at);
    document.querySelector('.board-phrase[data-at="' + at + '"]')?.focus({ preventScroll: true });
  });
  return block;
}

function playheadMark(board) {
  const mark = element('span', 'board-playhead');
  mark.id = 'board-playhead';
  mark.style.left = Math.min(100, playhead / board.total * 100) + '%';
  return mark;
}

// The notes left at a moment, as small marks on the lane.
function momentMarks(board) {
  return notes.pins.filter(function isMoment(pin) { return pin.at !== undefined && board.labels.includes(pin.label); }).map(function markOf(pin) {
    const mark = element('button', 'board-moment', String(pinNumber(pin)));
    mark.type = 'button';
    mark.style.left = pin.at / board.total * 100 + '%';
    mark.title = shotTime(pin.at) + ': ' + pin.text;
    mark.addEventListener('click', function onMoment(event) {
      event.stopPropagation();
      stopPlaying();
      playhead = pin.at;
      jumpTo(pin);
      renderTimeline();
    });
    return mark;
  });
}

function seek(board, seconds) {
  playhead = Math.round(seconds * 10) / 10;
  const shot = shotAt(board, playhead);
  if (playing && playing.variant === board.variant) {
    playing = { ...playing, from: playhead, startedAt: performance.now(), label: null };
    planVoice(board);
    return;
  }
  stopPlaying();
  stopVoice();
  if (shot.label !== currentLabel()) showShot(shot.label);
  renderTimeline();
  document.dispatchEvent(new CustomEvent('board:seek'));
}

// ---- The 3D set: a shot drawn in 3D plays its camera move on a live canvas over its sketch, from the
// framing the build drew, and the user can drag round the set. blockout's live.mjs draws it; the
// round loads it as a module, which may come after this script, so a shot plays its move on the flat
// sketch until it has loaded.

const liveCanvas = element('canvas', 'board-live');
liveCanvas.dataset.shown = 'false';
deviceWrap.querySelector('.device').after(liveCanvas);
const lookHint = element('div', 'board-look-hint', 'Drag to look around the set. Play or Esc goes back to the shot\'s framing.');
deviceWrap.append(lookHint);
let liveView = null;
// The shot the canvas should show, the newest draw asked for while one runs, and the sets that failed.
let liveWanted = null;
let liveNext = null;
let liveDrawing = false;
const liveFailed = new Set();
// While the user looks round a shot's set: { label, yaw, pitch } in degrees.
let looking = null;

function live() {
  if (!liveView && typeof window.boardLive === 'function') liveView = window.boardLive(liveCanvas);
  return liveView;
}

function hasLive(shot) {
  return Boolean(shot?.set && !liveFailed.has(shot.label) && live());
}

function liveInput(shot) {
  const screens = {};
  for (const [id, path] of Object.entries(shot.set.screens)) {
    if (BOARD.pictures[path]) screens[id] = BOARD.pictures[path];
  }
  return { scene: shot.set.scene, regions: shot.set.regions, screens };
}

// Builds the sets of these shots ahead, so a move starts at once.
function prepareLive(shots) {
  for (const shot of shots) {
    if (hasLive(shot)) live().prepare(shot.label, liveInput(shot)).catch(function noSet() {});
  }
}

// Shows shot on the live canvas at t through its move, or with null the sketch again.
function showLive(shot, t) {
  liveWanted = shot ? shot.label : null;
  if (!shot) {
    liveCanvas.dataset.shown = 'false';
    return;
  }
  liveNext = { shot, t };
  if (!liveDrawing) drawLive();
}

async function drawLive() {
  liveDrawing = true;
  while (liveNext) {
    const { shot, t } = liveNext;
    liveNext = null;
    try {
      await live().draw(shot.label, liveInput(shot), { kind: shot.moveKind, speed: shot.moveSpeed, t, look: looking && looking.label === shot.label ? looking : null });
      if (liveWanted === shot.label) liveCanvas.dataset.shown = 'true';
    }
    catch (error) {
      liveFailed.add(shot.label);
      if (liveWanted === shot.label) liveCanvas.dataset.shown = 'false';
      console.warn('Shot ' + shot.n + '\'s 3D set could not be drawn live: ' + (error?.message || error));
    }
  }
  liveDrawing = false;
}

// Look around: the shot's set on the live canvas, turned as the user drags; null goes back.
function setLooking(shot) {
  if (shot && hasLive(shot)) {
    stopPlaying();
    looking = { label: shot.label, yaw: 0, pitch: 0 };
    drawRest();
    hideLabels(true);
    showLive(shot, 0);
  }
  else {
    looking = null;
    if (!playing) drawRest();
  }
  document.body.dataset.looking = String(Boolean(looking));
  renderInspector();
}

liveCanvas.addEventListener('pointerdown', function onGrab(event) {
  if (!looking) return;
  event.preventDefault();
  liveCanvas.setPointerCapture(event.pointerId);
  const start = { x: event.clientX, y: event.clientY, yaw: looking.yaw, pitch: looking.pitch };
  function onDrag(move) {
    if (!looking) return;
    looking.yaw = start.yaw - (move.clientX - start.x) * 0.3;
    looking.pitch = Math.max(-60, Math.min(60, start.pitch + (move.clientY - start.y) * 0.2));
    showLive(BOARD.shots[looking.label], 0);
  }
  function onDrop() {
    liveCanvas.removeEventListener('pointermove', onDrag);
    liveCanvas.removeEventListener('pointerup', onDrop);
    liveCanvas.removeEventListener('pointercancel', onDrop);
  }
  liveCanvas.addEventListener('pointermove', onDrag);
  liveCanvas.addEventListener('pointerup', onDrop);
  liveCanvas.addEventListener('pointercancel', onDrop);
});

// ---- The animatic: each frame for its time, its camera move played on it, its VO as a caption and
// its super in its band. A shot drawn in 3D plays its move on its set; a flat one moves its sketch.
// A clip, once generated, plays in its place.

function screenSvg() {
  try { return frame.contentDocument.body.firstElementChild; }
  catch { return null; }
}

// While the animatic plays, the frame shows without its labels, as the clean frame does.
function hideLabels(hidden) {
  try {
    const head = frame.contentDocument.head;
    const style = head.querySelector('#board-play-style');
    if (hidden && !style) head.append(Object.assign(frame.contentDocument.createElement('style'), { id: 'board-play-style', textContent: 'text, .leader, .band { display: none !important; }' }));
    if (!hidden && style) style.remove();
  }
  catch {}
}

// Moves a flat picture, the sketch's SVG or the shot's chosen picture, through shot's camera move at
// progress, 0 to 1. With no shot it stands still, as a motion shot's still does: its graphics move.
function moveFrame(target, shot, progress) {
  if (!target) return;
  target.style.transformOrigin = '50% 50%';
  target.style.transform = cameraTransform(shot?.moveKind, progress);
}

// The shot's chosen picture over the frame, the camera move played over it, or with null none.
function showStill(picture) {
  stillLayer.hidden = !picture;
  if (picture && stillImage.getAttribute('src') !== picture.src) stillImage.src = picture.src;
}

// A clip's video, made the first time it shows.
function clipVideoFor(clip) {
  if (clipVideos.has(clip.src)) return clipVideos.get(clip.src);
  const video = element('video', 'board-clip');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.hidden = true;
  video.src = clip.src;
  video.addEventListener('ended', function onEnded() {
    if (clipPreview?.src !== clip.src) return;
    clipPreview = null;
    drawRest();
  });
  clipLayer.append(video);
  clipVideos.set(clip.src, video);
  return video;
}

// Shows one clip's video on the frame, or with null none; every other stops and hides.
function showClipVideo(video) {
  for (const other of clipVideos.values()) {
    if (other === video) continue;
    other.pause();
    other.hidden = true;
  }
  if (video) video.hidden = false;
}

// A clip playing on the frame from at, in seconds: the shot's clip while the animatic plays, or one a
// ▶ in the shot panel plays. With null none.
function showClip(clip, at) {
  const video = clip ? clipVideoFor(clip) : null;
  showClipVideo(video);
  if (!video) return;
  try { video.currentTime = at; }
  catch {}
  playClipVideo(video, clip);
}

// Plays a clip's video in the animatic: silent, or with its sound for real footage whose sound the film
// uses, while Sound is on. A browser that lets no sound start plays it silent.
function playClipVideo(video, clip) {
  // The voice of footage of someone who speaks on camera plays with the other voices.
  video.muted = !(playing && voiceOn && clip.own?.sound && !Object.values(BOARD.shots).some(function speaksItself(shot) { return shot.clipChosen === clip.file && shot.speech?.by === 'clip'; }));
  video.play().catch(function noPlay() {
    if (video.muted) return;
    video.muted = true;
    video.play().catch(function noSilentPlay() {});
  });
}

// Pause stops each video on the frame it shows, a little ahead of the playhead's time or behind it.
// While the playhead stays there, a video at rest keeps that frame instead of the playhead's, t.
let pausedFrame = null;
function heldTime(video, t) {
  return pausedFrame?.at === playhead && pausedFrame.times.has(video) ? pausedFrame.times.get(video) : t;
}

// Pauses a video at t, in seconds, and resolves once that frame is in it: at once when it already
// shows it. A video that cannot load resolves too, so the frame round it still draws.
function seekVideo(video, t) {
  video.pause();
  return new Promise(function onSeek(resolve) {
    const want = heldTime(video, Number.isFinite(video.duration) ? Math.min(t, video.duration) : t);
    if (video.readyState >= 2 && !video.seeking && Math.abs(video.currentTime - want) < 0.001) {
      resolve();
      return;
    }
    const done = function done() {
      video.removeEventListener('seeked', done);
      video.removeEventListener('error', done);
      resolve();
    };
    video.addEventListener('seeked', done);
    video.addEventListener('error', done);
    if (video.readyState >= 1) video.currentTime = want;
    else video.addEventListener('loadedmetadata', function onMetadata() { video.currentTime = Math.min(t, video.duration); }, { once: true });
  });
}

function previewClip(clip) {
  stopPlaying();
  restDrawn++;
  clipPreview = clip;
  showClip(clip, 0);
}

// ---- The frame at a moment: what the film shows then on Result, or the plan's sketches on Blockout,
// drawn by the same code playing and paused.

// What the frame shows at a moment of a board: the shot, what it plays, how far through it is, where its
// clip is then, and whether its camera move plays on its 3D set.
function frameAt(board, at) {
  const shot = shotAt(board, at);
  const media = playedMedia(shot);
  return { shot, media, progress: Math.max(0, Math.min(1, (at - shot.in) / shot.duration)), clipAt: at - shot.in + clipLead(shot, media.clip), onSet: media.kind === 'sketch' && hasLive(shot) };
}

// Puts every layer of the frame but the clip at a moment: the picture, or the sketch on its 3D set or
// moved flat, each through the camera move; the motion layer; and the words.
function placeFrame(board, at, { shot, media, progress, onSet }) {
  showStill(media.picture ?? null);
  showLive(onSet ? shot : null, progress);
  moveFrame(screenSvg(), media.kind === 'sketch' && !onSet && shot.kind !== 'motion' ? shot : null, progress);
  moveFrame(stillImage, media.kind === 'picture' ? shot : null, progress);
  composeMotion(board, at);
  motionTag.hidden = !(media.kind === 'sketch' && shot.kind === 'motion');
  renderPlayOverlays(shot);
}

// Whether the frame at rest shows the film at the playhead: on Result, or the plan: the shot's sketch at
// its framing, with its labels and the camera move's arrows, on Blockout and while looking round a set.
function restShowsFilm() {
  return resultMode && !looking && frameOnScreen();
}

// The frame at rest. On Result it is the film at the playhead, held: paused, scrubbed or stepped to,
// it shows what playing shows then, so Pause keeps the frame that was playing. Each video seeks there
// first, and the frame changes once every one has its frame, so no other picture shows meanwhile; a
// newer draw takes over from one still waiting. On Blockout it is the shot's sketch.
let restDrawn = 0;
async function drawRest() {
  if (playing) return;
  const token = ++restDrawn;
  clipPreview = null;
  const board = currentBoard();
  const at = playhead;
  const film = restShowsFilm();
  document.body.dataset.frame = film ? 'film' : 'plan';
  if (!film) {
    showClipVideo(null);
    showStill(null);
    moveFrame(screenSvg(), null, 0);
    moveFrame(stillImage, null, 0);
    if (!looking) showLive(null);
    composeMotion(null);
    hideLabels(false);
    motionTag.hidden = !(frameOnScreen() && currentShot()?.kind === 'motion' && !looking);
    renderPlayOverlays(null);
    holdGraphics();
    return;
  }
  const now = frameAt(board, at);
  const video = now.media.clip ? clipVideoFor(now.media.clip) : null;
  await Promise.all([video && seekVideo(video, now.clipAt), ...motionPending(board, at)].filter(Boolean));
  if (token !== restDrawn || playing) return;
  showClipVideo(video);
  placeFrame(board, at, now);
  hideLabels(true);
  holdGraphics();
}

// Motion graphics held for a note, as motion-notes.js holds them, go over the frame at rest.
function holdGraphics() {
  if (typeof renderHold === 'function') renderHold();
}

function playTake(board) {
  playAudio(playedTake(board).src, 0);
}

function playAudio(src, at) {
  stopPlaying();
  stopVoice();
  voAudio.src = src;
  voAudio.currentTime = at;
  voAudio.play().catch(function noPlay() {});
}

// ---- The voice in the animatic. Every line of the board is loaded before play starts, one audio
// element a file, so each starts on its time with no wait. A take that says the board's words plays
// as one track, sought to the cut of the shot where play starts, so the lines flow as they were read.
// Otherwise each shot's line of its take starts as its shot starts and plays to its end, past the shot
// change and over the next line if it runs that long: a line is never cut. A line no take says plays
// from the draft voice the same way, at its shot, and is silent while that is being made; where none can
// be made the browser's voice reads it (draft.js). Pause stops it all; a seek plans it again from the
// playhead.

const lineAudio = new Map();
// An audio element sounds some milliseconds after it is told to play. voiceLead is how many: 40 ms, a
// typical start, until a line started ahead of its time measures it (the first line of a page, due as
// play starts, can take far longer, so it teaches nothing). Each line due later starts that much early.
// Seeking an audio element while it plays stalls it, so once a line sounds the board keeps time by it
// instead: the board's clock follows the line that started last.
const VOICE_SLACK = 0.03;
let voiceLead = 0.04;

function audioFor(src) {
  let audio = lineAudio.get(src);
  if (!audio) {
    audio = new Audio();
    audio.preload = 'auto';
    audio.src = src;
    audio.load();
    lineAudio.set(src, audio);
  }
  return audio;
}

// The take the board plays as one track: it says every line as the board has it, and knows where
// each line starts in it. null when the take is missing, older than the words, or cut by hand, or a
// silent shot between two lines moves the later ones on (byLine): each line then plays at its shot.
function takeTrack(board) {
  if (board.byLine) return null;
  const played = playedTake(board);
  const shots = voiceShots(board);
  if (!played || played.stale || !shots.length || shots.some(function unknown(shot) { return !shot.voice || typeof shot.voice.at !== 'number'; })) return null;
  return played;
}

function preloadVoice(board) {
  const track = takeTrack(board);
  if (track) audioFor(track.src);
  else for (const shot of voiceShots(board)) if (lineOf(shot)) audioFor(lineOf(shot).src);
}

// What plays from the board's second at, up to until: the take, from the shot whose line is sounding
// there, or from the next shot that speaks when it starts; else every line still to start or still
// sounding, each at its shot's start. One shot played on its own plays its own line, so never the take.
// { starts: [{ audio, from, seek, ahead }], speak: [shot], spoken: Set }: each audio starts at the
// board's second from, seek seconds into it, ahead when that is after at; each shot in speak, the
// browser reads as it starts.
function voicePlan(board, at, until) {
  const shots = voiceShots(board).filter(function before(shot) { return until === null || shot.in < until; });
  const track = until === null ? takeTrack(board) : null;
  if (track) {
    const here = shots.find(function sounding(shot) { return shot.in <= at && at < shot.in + shot.voice.seconds; });
    const next = here ?? shots.find(function after(shot) { return shot.in >= at; });
    return { starts: next ? [{ audio: audioFor(track.src), from: here ? at : next.in, seek: next.voice.at + (here ? at - here.in : 0), ahead: !here }] : [], speak: [], spoken: new Set() };
  }
  const starts = shots.filter(function sounds(shot) { return lineOf(shot) && shot.in + lineOf(shot).seconds > at; }).map(function startOf(shot) {
    return { audio: audioFor(lineOf(shot).src), from: Math.max(at, shot.in), seek: Math.max(0, at - shot.in), ahead: shot.in > at };
  });
  return { starts, speak: shots.filter(function unread(shot) { return !lineOf(shot) && shot.in >= at - 0.3; }), spoken: new Set() };
}

function boardNow() {
  return playing.from + (performance.now() - playing.startedAt) / 1000;
}

// Starts what is due by the playhead, voiceLead early, and keeps the board in time with the last.
function tickVoice() {
  const plan = playing.voice;
  if (!plan || !voiceOn) return;
  for (const start of plan.starts.filter(function due(item) { return !item.started && item.from - voiceLead <= playhead; })) {
    start.started = true;
    start.audio.currentTime = Math.max(start.seek, voiceWanted(start) + voiceLead);
    start.set = start.audio.currentTime;
    start.audio.play().catch(function noPlay() {});
    plan.last = start;
  }
  if (plan.last) followVoice(plan.last);
  for (const shot of plan.speak.filter(function due(item) { return !plan.spoken.has(item) && item.in <= playhead; })) {
    plan.spoken.add(shot);
    if (draftVoice === 'off' && playhead - shot.in < 0.3) speak(shot);
  }
}

// The second of its audio that a start should sound at now.
function voiceWanted(start) {
  return start.seek + boardNow() - start.from;
}

// Once the line sounds, the lead learns how late it came, and the board moves to where the line is.
function followVoice(start) {
  const audio = start.audio;
  if (audio.paused || audio.ended || audio.currentTime === start.set) return;
  const off = audio.currentTime - voiceWanted(start);
  if (start.set !== null && start.ahead) voiceLead = Math.max(0, Math.min(0.3, voiceLead - off));
  start.set = null;
  // Off by more than the slack, the board jumps to the line; less, it eases half the way a frame,
  // so an audio clock a little fast or slow is followed and its jitter never shakes the picture.
  playing.startedAt -= off * (Math.abs(off) > VOICE_SLACK ? 1000 : 500);
}

function stopVoice() {
  for (const audio of lineAudio.values()) audio.pause();
  voAudio.pause();
  try { speechSynthesis.cancel(); }
  catch {}
}

// Plays the board's voice from the playhead, and the music under it: stops what plays, and plans it
// again. A line due now starts here, in the press or click that plays, not a frame later.
function planVoice(board) {
  stopVoice();
  playing.voice = voiceOn ? voicePlan(board, playhead, playing.until) : null;
  tickVoice();
  for (const start of playing.voice?.starts ?? []) allowSound(start);
  planMusic(board);
}

// iPhone Safari lets a page start a sound by itself only on an audio element the user's press played or
// loaded, so the press on Play loads each line that starts later: one press plays them all.
const allowedAudio = new WeakSet();
function allowSound({ audio, started }) {
  if (!started && !allowedAudio.has(audio)) audio.load();
  allowedAudio.add(audio);
}

// While it plays: the board's subtitles, else the narrator's line; the super; and the slate, "Shot 2 ·
// 0:04.1", the shot and the time, paused too. What plays, its take and model, is the shot panel's and
// the strip card's to say.
function renderPlayOverlays(shot) {
  // The line under the frame, unless the subtitles say it over the frame.
  caption.textContent = playing && shot?.vo && !subtitlesShown(boardOf(playing.variant)) ? shot.vo : '';
  caption.hidden = !caption.textContent;
  renderSuper(playing ? shot : currentShot());
  const slated = playing ? shot : BOARD.stage !== 'concepts' ? currentShot() : null;
  slate.textContent = slated ? 'Shot ' + slated.n + ' · ' + shotTime(playhead) : '';
  slate.hidden = !slate.textContent;
  renderSubtitles();
}

function speak(shot) {
  if (!('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const speakers = boardOf(shot.variant).speakers;
    for (const said of speakers ? shot.lines : [shot]) {
      const line = new SpeechSynthesisUtterance(said.vo);
      line.rate = 0.95;
      // Each person apart from the others, as their draft voice is.
      if (speakers) line.pitch = Math.max(0.4, Math.min(1.6, 1 + speakers.find(function isIt(speaker) { return speaker.id === said.speaker; }).tone / 16));
      if (BOARD.voice.language) line.lang = BOARD.voice.language;
      speechSynthesis.speak(line);
    }
  }
  catch {}
}

function togglePlay() {
  if (playing) stopPlaying();
  else startPlaying();
}

// The Make view's Film tab, and Space on its table: the film plays from its start with its voice and music. The
// press that calls it is the one that lets the sound start.
function playFilm() {
  showMakeFilm(true);
  seek(currentBoard(), 0);
  startPlaying();
}

// The film on Make, in the table's place, or with false the table again. It is always the film as it
// is made so far, on Result, whatever the Board view's switch was; closing it stops every sound.
function showMakeFilm(on) {
  if (on === makeFilm) return;
  if (on && !resultMode) setResultMode(true);
  if (!on) hush();
  makeFilm = on;
  renderMakeView();
  renderSafe();
  drawRest();
}

// A note on a spot of the frame, from the Add note menu or key C: on Make the film opens, paused at
// the shot on screen, so there is a frame to click.
function noteOnSpot() {
  if (boardView === 'make') showMakeFilm(true);
  setAnnotating(true);
}

// Plays the board from the playhead; until, in seconds, stops it there and puts the playhead back.
// sketch plays the sketches and their camera moves, never the clips. Looking round a set ends: the
// camera snaps back to the shot's framing.
function startPlaying(until, { sketch = false } = {}) {
  const board = currentBoard();
  closeNote(true);
  if (annotating) setAnnotating(false);
  if (looking) setLooking(null);
  if (playhead >= board.total - 0.05) playhead = 0;
  restDrawn++;
  clipPreview = null;
  playing = { variant: board.variant, from: playhead, startedAt: performance.now(), label: null, until: typeof until === 'number' ? until : null, sketch, voice: null };
  preloadVoice(board);
  planVoice(board);
  document.body.dataset.playing = 'true';
  document.body.dataset.frame = 'film';
  hideLabels(true);
  prepareLive(board.labels.map(function shotOf(label) { return BOARD.shots[label]; }));
  prepareMotion(board);
  renderTimeline();
  requestAnimationFrame(tick);
}

// Plays one shot's camera move on its sketch, with its sound, then shows its first frame again.
function playShot(shot) {
  stopPlaying();
  if (shot.label !== currentLabel()) showShot(shot.label);
  playhead = shot.in;
  startPlaying(shot.out - 0.02, { sketch: true });
}

// Stops the animatic where it is, and the frame holds. Each video on the frame stops on the frame it
// shows, a little ahead of the playhead's own time or behind it, and keeps it while the playhead stays
// where Pause left it, so the clips, the graphics and a transition all hold as they played. At the end
// of the board or of a shot played on its own, a line still sounding plays to its end.
function stopPlaying({ ended = false } = {}) {
  if (!playing) return;
  const videos = [...deviceWrap.querySelectorAll('video:not([hidden])')];
  videos.forEach(function stop(video) { video.pause(); });
  pausedFrame = ended ? null : { at: playhead, times: new Map(videos.map(function time(video) { return [video, video.currentTime]; })) };
  playing = null;
  document.body.dataset.playing = 'false';
  if (!ended) stopVoice();
  stopMusic();
  soundEffects([], 0);
  renderTimeline();
  markScriptRow();
  document.dispatchEvent(new CustomEvent('board:seek'));
}

// ---- Sound only on a press. The board sounds when the user presses Play or a ▶, and only while that
// plays. hush() stops it all: the animatic, a line or take played from a card, the browser's voice,
// the music and its preview, and every audio and video on the page. A switch of view or of shot hushes.
function hush() {
  stopPlaying();
  stopVoice();
  stopMusic();
  for (const media of document.querySelectorAll('audio, video')) media.pause();
}

// Chrome keeps what a page paused for a play from outside it, from the Mac's media keys, headphones or
// Control Center, and resumes it then, unless the page takes that play itself (MediaSessionImpl::Resume
// in Chromium). The board takes it and starts nothing; a pause or stop from outside hushes it.
for (const [action, handler] of [['play', function playFromOutside() {}], ['pause', hush], ['stop', hush]]) {
  try { navigator.mediaSession.setActionHandler(action, handler); }
  catch {}
}

function tick(now) {
  if (!playing) return;
  const board = boardOf(playing.variant);
  playhead = playing.from + (now - playing.startedAt) / 1000;
  const end = playing.until ?? board.total;
  if (playhead >= end) {
    playhead = playing.until === null ? board.total : playing.from;
    stopPlaying({ ended: true });
    return;
  }
  tickVoice();
  tickMusic();
  const frameNow = frameAt(board, playhead);
  const { shot, media } = frameNow;
  // A new shot, or the switch turned while it plays.
  if (shot.label !== playing.label || media.kind !== playing.kind) {
    const entered = shot.label !== playing.label;
    playing.label = shot.label;
    playing.kind = media.kind;
    if (entered && shot.label !== currentLabel()) showShot(shot.label);
    showClip(media.clip ?? null, frameNow.clipAt);
    renderTimeline();
    markScriptRow();
  }
  placeFrame(board, playhead, frameNow);
  const mark = document.getElementById('board-playhead');
  if (mark) mark.style.left = playhead / board.total * 100 + '%';
  const clock = document.getElementById('board-time');
  if (clock) clock.textContent = shotTime(playhead) + ' / ' + shotTime(board.total);
  requestAnimationFrame(tick);
}

// ---- The script view is beats.js's beat table.

// The script, Sound & voice, Make and Ready to post views take the shot panel's room on a desktop, and a row opens it again.
// Going back to the board puts back a panel they folded.
let panelBeforeMake = null;

function setView(view) {
  if (view !== 'board' || view !== boardView) hush();
  if (view !== 'board' && panelBeforeMake === null && !phoneLayout()) {
    panelBeforeMake = imagePanelShown();
    setImagePanel(false, false);
  }
  else if (view === 'board' && panelBeforeMake !== null) {
    if (panelBeforeMake && !imagePanelShown()) setImagePanel(true, false);
    panelBeforeMake = null;
  }
  boardView = view;
  document.body.dataset.boardView = view;
  makeFilm = false;
  document.body.dataset.makeFilm = 'false';
  // The video the user likes is the Idea step too.
  for (const button of viewSwitch.children) button.setAttribute('aria-pressed', String(button.dataset.view === (view === 'reel' ? 'board' : view)));
  renderStep();
  if (view === 'script') renderScript();
  if (view === 'sound') renderSoundView();
  if (view === 'make') renderMakeView();
  if (view === 'export') renderFilmView();
  if (view === 'reel') renderReelView();
  if (BOARD.stage === 'concepts') renderIdeaTabs();
  // The week shows while a Make button does, so it waits for the view's own.
  renderStepSpend();
  renderSafe();
  drawRest();
  try { history.replaceState(null, '', stateHash() + viewHash()); }
  catch {}
  fit();
  followLengths();
}

function viewHash() {
  return boardView === 'board' && HOME_VIEW === 'board' ? '' : '&b=' + boardView;
}

// ---- The step bar is the storyboard's way between its views. Each step after the idea opens its view
// of this round, and on the concepts page the idea opens its panels; a step with no view here links to
// its latest round, as viewer.js's step bar does. Each is marked by the work, not by the view on screen:
// the steps before the round's own are done; the round's own and those after it once their work is,
// Make once nothing is left to make, Ready to post once its posts went to the agent. The current one is
// the first not done, up to the round's own step, or Ready to post after Make, which needs no agent
// between them. A sound skipped, or its words changed since, is neither done nor the current one.
const STEP_VIEWS = { Idea: 'board', Script: 'script', 'Sound & voice': 'sound', Board: 'board', Make: 'make', 'Ready to post': 'export' };
const STEP_TITLES = { Idea: 'The ideas', Script: 'Script, key V', 'Sound & voice': 'Sound & voice, key J', Board: 'Board', Make: 'Make, key M', 'Ready to post': 'Ready to post, key X or F' };

function boardStepView(name) {
  if (BOARD.reelOnly) return name === 'Idea' ? 'reel' : null;
  if (BOARD.stage === 'concepts') return name === 'Idea' || name === 'Script' ? STEP_VIEWS[name] : null;
  return name !== 'Idea' && BOARD_VIEWS.includes(STEP_VIEWS[name]) ? STEP_VIEWS[name] : null;
}

function boardStepDone(name) {
  if (name === 'Make') return roundState() === 'make' && makeDone();
  return name === 'Ready to post' && BOARD.stage === 'board' && Boolean(CAPTIONS) && readyPhase() === 'sent';
}

// The steps for viewer.js's renderStep: current is the round's own step, done whether its decision
// went, latest the latest page of each step.
function boardSteps(current, done, latest) {
  const reach = LOOP.steps[current] === 'Make' ? current + 1 : current;
  const marks = LOOP.steps.map(function isDone(name, index) { return index < current ? name !== 'Sound & voice' || !BOARD_VIEWS.includes('sound') || !soundGap() : (index === current && done) || boardStepDone(name); });
  const first = marks.findIndex(function isOpen(isDone, index) { return !isDone && index >= current && index <= reach; });
  return LOOP.steps.map(function stepOf(name, index) {
    const view = boardStepView(name);
    return { name, state: marks[index] ? 'done' : index === first ? 'current' : 'later', view, selected: view !== null && (view === boardView || (name === 'Idea' && boardView === 'reel')), title: STEP_TITLES[name], file: !view && index < current ? latest[name] : null };
  });
}

// On a phone the top bar's tabs are the steps: each carries its step's mark from boardSteps, ✓ done or
// a dot where the work is now. A done step with no tab, Idea, is a row in ⋯ that goes to its newest
// round. renderStep calls this with the steps it drew.
const CHECK_ICON = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>';
function markViewTabs(steps) {
  for (const tab of document.querySelectorAll('.board-views button[data-view]')) {
    const step = steps.find(function isTab(item) { return item.view === tab.dataset.view; });
    const state = step?.state ?? 'later';
    if (tab.dataset.state === state) continue;
    tab.dataset.state = state;
    tab.querySelector('.view-mark').innerHTML = state === 'done' ? CHECK_ICON : '';
    if (state === 'current') tab.setAttribute('aria-current', 'step');
    else tab.removeAttribute('aria-current');
    tab.setAttribute('aria-description', state === 'done' ? 'Done' : state === 'current' ? 'Where the work is now' : '');
  }
  document.querySelector('#more-menu .more-steps')?.replaceChildren(...steps.filter(function linked(step) { return !step.view && step.file; }).map(function stepRow(step) {
    const row = element('button', 'more-row more-step');
    row.type = 'button';
    row.dataset.state = step.state;
    row.title = 'Go to ' + roundLabel(step.file) + ', the latest of ' + step.name;
    row.innerHTML = CHECK_ICON;
    row.append(element('span', 'label', step.name), element('span', 'detail', roundLabel(step.file)));
    row.addEventListener('click', function onStepRow() { goToRound(step.file); });
    return row;
  }));
}

// Next, at the step bar's right end, once every shot is locked: Make from the Board view, and Ready to
// post from the Make view once nothing is left to make. null elsewhere.
function boardNext() {
  if (roundState() !== 'make') return null;
  if (boardView === 'board') return { view: 'make', name: 'Make', key: 'M' };
  return boardView === 'make' && makeDone() ? { view: 'export', name: 'Ready to post', key: 'X' } : null;
}

// ---- Wiring.

function renderMarks() {
  const shot = currentShot();
  marks.innerHTML = shot && BOARD.stage !== 'concepts' ? shot.overlay : '';
  if (!playing) renderPlayOverlays(null);
}

// Whether the narrator's line shows under the frame as the board plays: the frame makes room for it,
// paused too, so Play does not resize it.
function roomForLine() {
  const board = currentBoard();
  const room = String(!subtitlesShown(board) && board.labels.some(function speaks(label) { return BOARD.shots[label].vo; }));
  if (document.body.dataset.lineRoom === room) return;
  document.body.dataset.lineRoom = room;
  fit();
}

function renderBoard() {
  roomForLine();
  if (BOARD_VIEWS.includes('sound')) preloadVoice(currentBoard());
  renderStep();
  renderChecks();
  renderInspector();
  renderTimeline();
  renderMarks();
  if (boardView === 'script') renderScript();
  if (boardView === 'sound') renderSoundView();
  if (boardView === 'make') renderMakeView();
  if (boardView === 'export') renderFilmView();
  renderStepSpend();
}

// Keys for the storyboard, ahead of the studio's own. Returns true when one did something.
function boardKey(event) {
  const key = String(event.key);
  if (key === 'Escape' && transportOpen) {
    setTransportMenu(false);
    document.getElementById('board-transport-more')?.focus();
    return true;
  }
  // On Make, Esc closes what is open over the film, else the film.
  if (key === 'Escape' && makeFilm && boardView === 'make') {
    if (!closeTopLayer()) showMakeFilm(false);
    return true;
  }
  if (key === 'Escape' && playing) { stopPlaying(); return true; }
  if (key === 'Escape' && looking) { setLooking(null); return true; }
  if (key === 'Escape' && clipPreview) { drawRest(); return true; }
  if (!copyDialog.hidden || !finalDialog.hidden || editor) return false;
  // The video the user likes has no frame, no film and no idea on screen for these to act on.
  if (boardView === 'reel' && /^(?:[ abcehinsuz1-9]|Arrow(?:Up|Down))$/i.test(key)) return key !== ' ' || !/^(?:BUTTON|INPUT|SUMMARY|OL)$/.test(event.target.tagName ?? '');
  // On Make, Space opens the film and plays it, and with the film open it pauses and plays as on the board.
  if (key === ' ' && boardView === 'make' && !makeFilm) { playFilm(); return true; }
  if (key === ' ' && boardView !== 'export') { togglePlay(); return true; }
  if (key.toLowerCase() === 'c' && !event.shiftKey && boardView === 'make' && !annotating) { noteOnSpot(); return true; }
  if (key.toLowerCase() === 'v' && !event.shiftKey) { if (!BOARD.reelOnly) setView(boardView === 'script' ? 'board' : 'script'); return true; }
  if (key.toLowerCase() === 'j' && !event.shiftKey && BOARD_VIEWS.includes('sound')) { setView(boardView === 'sound' ? 'board' : 'sound'); return true; }
  if (key.toLowerCase() === 'm' && !event.shiftKey && BOARD_VIEWS.includes('make')) { setView(boardView === 'make' ? 'board' : 'make'); return true; }
  if (key.toLowerCase() === 'x' && !event.shiftKey && BOARD_VIEWS.includes('export')) { setView(boardView === 'export' ? 'board' : 'export'); return true; }
  if (key.toLowerCase() === 'f' && !event.shiftKey && BOARD_VIEWS.includes('export')) { setView('export'); return true; }
  // Fit, Blockout or Result, and Download act on the frame, so off the Board view they do nothing.
  if (boardView !== 'board' && /^[zbs]$/i.test(key)) return true;
  if (key.toLowerCase() === 'a' && !event.shiftKey && BOARD.stage === 'board') { toggleApprove(currentLabel()); return true; }
  if (key.toLowerCase() === 'n' && !event.shiftKey) { noteAtPlayhead(); return true; }
  if (key.toLowerCase() === 'u' && !event.shiftKey && BOARD.stage !== 'concepts') { toggleSubtitles(currentBoard()); return true; }
  // E picks the picture model, which sits in the Make tab's Picture step, above its button.
  if (key.toLowerCase() === 'e' && !event.shiftKey && GENERATED && BOARD.stage === 'board') {
    setTab('make');
    if (pictureParts.model.offsetParent) setModelMenu(true, true);
    return true;
  }
  return false;
}

let shownLabel = null;
document.addEventListener('studio:show', function onShow() {
  const shot = currentShot();
  // Another shot on screen, from a key, a button, a swipe or another board's tab, hushes the board; the
  // animatic moving on to its next shot does not.
  if (shot?.label !== shownLabel && shot?.label !== playing?.label) hush();
  shownLabel = shot?.label;
  if (shot && !playing && (playhead < shot.in || playhead >= shot.out)) playhead = shot.in;
  if (looking && looking.label !== shot?.label) setLooking(null);
  if (shot && !playing) {
    const labels = boardOf(shot.variant).labels;
    prepareLive([shot, BOARD.shots[labels[labels.indexOf(shot.label) + 1]]]);
  }
  renderBoard();
  drawRest();
  if (boardView === 'board') return;
  markScriptRow();
  try { history.replaceState(null, '', stateHash() + viewHash()); }
  catch {}
});
// A new picture, or another one picked onto the canvas, changes the Picture step and what the clip
// starts from; so does a Generate that starts or ends.
document.addEventListener('studio:cost', function onCost() {
  const button = document.getElementById('board-picture-button');
  if (button && currentShot()) pictureButton(button, currentShot());
});
// The switch turned, or a picture picked, changes what the frame, the strip and the panel show.
document.addEventListener('studio:results', function onResults() {
  if (!playing) {
    renderInspector();
    renderTimeline();
    if (boardView === 'make') renderMakeView();
    drawRest();
  }
});
// Paused, scrubbed or stepped: the frame at the playhead.
document.addEventListener('board:seek', drawRest);
new MutationObserver(function onGenerate() {
  if (!playing && boardTab === 'make') renderInspector();
}).observe(document.getElementById('generate-button'), { attributes: true, attributeFilter: ['disabled'] });
// The live view loads as a module after this script: its shots then offer to look round the set.
document.addEventListener('board:live', function onLive() {
  prepareLive([currentShot()]);
  renderInspector();
});
// A pick or a cleared one changes the concept's Pick button.
document.addEventListener('studio:pick', function onPick() {
  if (!playing) renderInspector();
});
// Notes change the approve button, the counts on the timeline and the moment marks.
new MutationObserver(function onNotes() {
  if (playing) return;
  renderInspector();
  renderTimeline();
  if (boardView === 'script') renderScript();
}).observe(notesList, { childList: true, subtree: true, characterData: true });

// On a phone a tap on the main view plays or pauses the animatic, or closes ⋯'s menu. In annotate mode,
// with a note open or on a pin, a tap does what it did.
function tapToPlay(event) {
  if (!phoneLayout() || annotating || editor || looking || !frameOnScreen() || event.target.closest?.('button, a, .pin')) return;
  if (transportOpen) setTransportMenu(false);
  else togglePlay();
}
stage.addEventListener('click', tapToPlay);
frame.addEventListener('load', function onBoardFrame() {
  try { frame.contentWindow.addEventListener('click', tapToPlay); }
  catch {}
});
document.addEventListener('pointerdown', function onOutsideTransport(event) {
  if (transportOpen && !event.target.closest('.board-timeline-head, .stage')) setTransportMenu(false);
});
// The ruler's labels follow its width; crossing 700 px swaps the timeline's layouts.
new ResizeObserver(placeRuler).observe(timeline);
PHONE.addEventListener('change', function onBoardLayout() {
  setTransportMenu(false);
  renderTimeline();
});

// make.js, the Make view, loads after this file and starts the board.
