// Real footage in a storyboard, added after large.js in a board round: a filmed shot can use a video or
// photo of the owner's, or a free stock clip, as one more take of its clip, beside the made ones and
// chosen the same way. ownPart(shot) is what a clip's cell in the Make view and its card in the shot
// panel show of it; make.js and board.js ask ownPlayed, ownComing and startsFromOwn where they count and
// price. « Film this yourself » and « Find a free clip » are two tabs of one dialog: what to film, from
// the board, to read on the phone that films it; and a search of free stock video. « Trim and move » is
// the same dialog on a take: which seconds the shot uses, and where the frame sits over the picture.
// A file goes to this Mac in pieces (upload.js) and the studio server does the rest (own-route.mjs), so
// the page can close meanwhile. Nothing here costs anything, and no file goes to a model.

const OWN_ASK_MS = 1000;
const OWN_VIEWS = { film: 'Film this yourself', stock: 'Find a free clip' };
// Files on their way to the Mac, by shot label: { name, share, stop }.
const ownUploads = new Map();
// What the server says of its jobs, and why the last one of a shot did not work, by label.
let ownJobs = [];
const ownProblems = new Map();
const ownLanded = new Set();
let ownAsked = false;
let ownAsking = false;

// The take of real footage a shot plays, or null.
function ownPlayed(shot) {
  const clip = clipToPlay(shot);
  return clip?.own ? clip : null;
}

// A job with its take made is over for the page, which shows it, while the studio builds the round again.
const ownGoing = function ownGoing(job) { return !job.shown && (job.state === 'waiting' || job.state === 'running'); };

// What of a shot's footage is on its way now: { text, share, stop }, or null.
function ownWork(shot) {
  const upload = ownUploads.get(shot.label);
  if (upload) return { text: 'Sending ' + upload.name + ' to ' + studioPlace(), share: upload.share, stop: function stop() { upload.stop.abort(); } };
  const job = ownJobs.find(function isHere(each) { return each.label === shot.label && each.round === ROUND && ownGoing(each); });
  return job ? { text: job.text, share: job.share, stop: function stop() { askOwn({ stop: job.id }); } } : null;
}

// Whether a shot with no clip will have one of the owner's in a moment: nothing makes one meanwhile.
function ownComing(shot) {
  return !hasClip(shot) && Boolean(ownWork(shot));
}

// The shot before, when this one's clip would start from the last frame of its real footage, which then
// goes to the video model: only a press on this shot's own button does that. Else null.
function startsFromOwn(shot) {
  const before = shotBefore(shot);
  return before && before.kind !== 'motion' && (shot.continues || builtJoin(shot).type === 'match') && ownPlayed(before) ? before : null;
}

// A shot with no clip that sends this one's picture with its own: that picture is needed still.
function pictureNeededBy(shot) {
  return shot.kind === 'motion' ? null : Object.values(BOARD.shots).find(function isFollower(each) { return each.follows === shot.label && !hasClip(each) && !ownComing(each); }) ?? null;
}

// ---- The studio server's jobs.

async function askOwn(body) {
  const answer = await askStudioJson('/own', body);
  if (answer?.jobs) takeOwnJobs(answer.jobs);
  return answer;
}

// A job that ended since this page opened lands its take, which the shot then plays. One that ended
// before is in the page already, as the round was built with it.
function takeOwnJobs(next) {
  const before = JSON.stringify(ownJobs);
  for (const job of next) {
    if (ownGoing(job) || ownLanded.has(job.id)) continue;
    ownLanded.add(job.id);
    const shot = BOARD.shots[job.label];
    if (job.round !== ROUND || !shot || job.ago > performance.now()) continue;
    if (job.state === 'failed') {
      ownProblems.set(job.label, job.text);
      showToast('Shot ' + shot.n + ': ' + job.text);
    }
    if (job.shown) {
      shot.clips = [job.shown, ...shot.clips.filter(function isOther(clip) { return clip.file !== job.shown.file && !(clip.own && clip.take === job.shown.take); })];
      shot.clipChosen = job.shown.file;
      showToast('Shot ' + shot.n + ' plays ' + (job.shown.stock ? 'the clip from ' + job.shown.stock.source : 'your clip') + '.');
    }
  }
  ownJobs = next;
  if (before !== JSON.stringify(next)) ownChanged();
}

// While a file is on its way the tab stays on this round, as while anything is made.
function ownChanged() {
  const busy = ownUploads.size || ownJobs.some(ownGoing);
  if (busy) document.body.dataset.uploading = 'true';
  else delete document.body.dataset.uploading;
  if (ownRows.size && moveOwnRows()) return;
  if (!playing) renderBoard();
  if (!busy) followPendingRound();
}

async function followOwn() {
  const others = runningJobs(Date.now()).some(function isOwn(job) { return job.kind === 'own' && !ownJobs.some(function isKnown(each) { return each.label === job.label && ownGoing(each); }); });
  if (studioKnown() && !ownAsking && (!ownAsked || others || ownJobs.some(ownGoing))) {
    ownAsking = true;
    const answer = await askOwn({ look: true }).catch(function lost() { return null; });
    ownAsked = Boolean(answer?.jobs);
    ownAsking = false;
  }
  setTimeout(followOwn, OWN_ASK_MS);
}

function ownProblem(label, text) {
  ownProblems.set(label, text);
  renderBoard();
}

// A video or photo for a shot: sent to this Mac, then made a take of it. The page goes on meanwhile.
async function addOwnFile(label, file) {
  const shot = BOARD.shots[label];
  if (!file || !shot) return;
  if (!studioKnown()) {
    showToast('Your clip goes through the studio, and it isn\'t running on this Mac. Ask your agent to start it.');
    return;
  }
  if (ownUploads.has(label)) {
    showToast('Shot ' + shot.n + ' is getting a file already.');
    return;
  }
  const upload = { name: file.name, share: 0, stop: new AbortController() };
  ownProblems.delete(label);
  ownUploads.set(label, upload);
  closeOwn();
  renderBoard();
  ownChanged();
  const sent = await uploadFile(file, { photos: true, signal: upload.stop.signal, onProgress: function onSending(part) {
    upload.share = part;
    moveOwnRows();
  } });
  const answer = sent.id ? await askOwn({ round: ROUND, label, upload: sent.id }) : sent;
  ownUploads.delete(label);
  if (!answer) ownProblem(label, 'Couldn\'t reach the studio on ' + studioPlace() + '. Try again.');
  else if (answer.error) ownProblem(label, answer.error);
  renderBoard();
  ownChanged();
}

// ---- What a clip's cell and card show.

// The rows that show how far a file is, and the shot of each.
const ownRows = new Map();

function ownProgress(shot) {
  const row = element('div', 'own-progress');
  row.setAttribute('role', 'status');
  const bar = element('div', 'board-progress-bar');
  bar.append(element('i'));
  bar.setAttribute('aria-hidden', 'true');
  const stop = element('button', 'text-button board-progress-cancel', 'Stop');
  stop.type = 'button';
  stop.dataset.focus = shot.label + ' own stop';
  stop.addEventListener('click', function onStop() { ownWork(shot)?.stop(); });
  row.append(bar, element('p', 'board-progress-line'), stop);
  ownRows.set(row, shot);
  return row;
}

// Moves the rows on screen; false once one has nothing to show any more, or another shot has.
function moveOwnRows() {
  const seen = new Set();
  for (const [row, shot] of ownRows) {
    const work = row.isConnected ? ownWork(shot) : null;
    if (!row.isConnected) {
      ownRows.delete(row);
      continue;
    }
    if (!work) return false;
    seen.add(shot.label);
    row.querySelector('i').style.width = Math.max(3, Math.round(work.share * 100)) + '%';
    row.querySelector('.board-progress-line').textContent = work.text + (work.share ? ' · ' + Math.round(work.share * 100) + '%' : '');
  }
  return [...ownUploads.keys(), ...ownJobs.filter(ownGoing).map(function labelOf(job) { return job.label; })].every(function isSeen(label) { return seen.has(label) || !document.querySelector('[data-own="' + CSS.escape(label) + '"]'); });
}

function ownButton(label, focus, onClick, className = 'text-button own-link') {
  const button = element('button', className, label);
  button.type = 'button';
  button.dataset.focus = focus;
  button.addEventListener('click', onClick);
  return button;
}

function ownLinks(...buttons) {
  const row = element('div', 'own-links');
  row.append(...buttons);
  return row;
}

// { parts, alone } for a shot: what its cell or card adds, and alone when that stands in place of
// everything about making a clip: while a file is on its way, and once the shot plays real footage.
function ownPart(shot) {
  if (ownWork(shot)) {
    const row = ownProgress(shot);
    requestAnimationFrame(moveOwnRows);
    return { alone: true, parts: [row] };
  }
  const problem = ownProblems.get(shot.label);
  const said = problem ? [Object.assign(element('p', 'make-line own-problem', problem), { role: 'alert' })] : [];
  const played = ownPlayed(shot);
  const open = function open(view) { return function onOpen() { openOwn(shot.label, view, shot.label + ' own ' + view); }; };
  if (played) {
    return { alone: true, parts: [...said, ownLinks(
      ownButton(played.own.photo ? 'Move the photo' : 'Trim and move', shot.label + ' own fit', open('fit'), 'tool quiet'),
      ownButton('Don\'t use it', shot.label + ' own drop', function onDrop() { dropOwn(shot); }),
    )] };
  }
  const links = hasClip(shot) ? [ownButton('Use your own', shot.label + ' own film', open('film'))] : [ownButton(OWN_VIEWS.film, shot.label + ' own film', open('film')), ownButton(OWN_VIEWS.stock, shot.label + ' own stock', open('stock'))];
  return { alone: false, parts: [...said, ownLinks(...links)] };
}

// Back to what a model made for the shot, if anything. The take stays, to choose again.
function dropOwn(shot) {
  const made = shot.clips.filter(function isMade(clip) { return !clip.own && !clip.stale; });
  shot.clipChosen = made[0]?.file ?? null;
  renderBoard();
  showToast('Shot ' + shot.n + (made.length ? ' plays ' + takeName(made[0]) + ' again.' : ' has no clip now. Yours stays in its takes.'));
  askStudioLines('/clip', { round: ROUND, label: shot.label, use: 'none' }).then(function kept(problem) {
    if (problem) showToast(problem);
    followPendingRound();
  });
}

// A free job whose answer comes in lines: null once it is kept, or why it was not.
async function askStudioLines(path, body) {
  try {
    const response = await studioFetch(path, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) });
    const lines = (await response.text()).split('\n').filter(Boolean).map(function parse(line) { return JSON.parse(line); });
    const failed = lines.find(function isError(event) { return event.type === 'error'; });
    return failed ? 'Could not keep that: ' + failed.text : null;
  }
  catch { return 'Couldn\'t reach the studio on ' + studioPlace() + ', so this is on this page only.'; }
}

// ---- The dialog.

const ownView = document.createElement('dialog');
ownView.className = 'own';
ownView.id = 'own-view';
ownView.setAttribute('aria-labelledby', 'own-title');
const ownTitle = element('h2', 'own-title');
ownTitle.id = 'own-title';
const ownClose = element('button', 'icon-button own-close');
ownClose.type = 'button';
ownClose.title = 'Close';
ownClose.setAttribute('aria-label', 'Close');
ownClose.innerHTML = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
ownClose.addEventListener('click', closeOwn);
const ownTabs = element('div', 'segmented own-tabs');
ownTabs.setAttribute('role', 'group');
ownTabs.setAttribute('aria-label', 'Where the clip comes from');
for (const [view, name] of Object.entries(OWN_VIEWS)) {
  const tab = element('button', '', name);
  tab.type = 'button';
  tab.dataset.ownTab = view;
  tab.addEventListener('click', function onTab() { showOwn(view); });
  ownTabs.append(tab);
}
const ownHead = element('header', 'own-head');
ownHead.append(ownTitle, ownClose, ownTabs);
const ownBody = element('div', 'own-body');
ownView.append(ownHead, ownBody);
document.body.append(ownView);
const ownPick = element('input');
Object.assign(ownPick, { type: 'file', accept: 'video/*,image/*', hidden: true, id: 'own-pick' });
ownPick.addEventListener('change', function onPick() {
  const [file] = ownPick.files;
  if (own && file) addOwnFile(own.shot.label, file);
  ownPick.value = '';
});
ownView.append(ownPick);

// What is open: { shot, view, opener, inHistory }, or null.
let own = null;

function openOwn(label, view, opener) {
  hush();
  own = { shot: BOARD.shots[label], view, opener, inHistory: false };
  ownTitle.textContent = 'Shot ' + own.shot.n + ' · ' + (own.shot.beat || pretty(own.shot.id));
  if (!ownView.open) ownView.showModal();
  showOwn(view);
  if (phoneLayout()) {
    history.pushState({ own: true }, '');
    own.inHistory = true;
  }
}

function closeOwn() {
  if (!own) return;
  const { opener, inHistory } = own;
  own = null;
  for (const video of ownBody.querySelectorAll('video')) dropOwnVideo(video);
  ownBody.replaceChildren();
  ownView.close();
  document.querySelector('[data-focus="' + CSS.escape(opener) + '"]')?.focus({ preventScroll: true });
  if (inHistory) history.back();
  else followPendingRound();
}

function dropOwnVideo(video) {
  video.pause();
  video.removeAttribute('src');
  video.load();
}

function showOwn(view) {
  own.view = view;
  ownTabs.hidden = view === 'fit';
  for (const tab of ownTabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.ownTab === view));
  for (const video of ownBody.querySelectorAll('video')) dropOwnVideo(video);
  ownBody.dataset.view = view;
  ownBody.replaceChildren(...{ film: filmGuide, stock: stockSearch, fit: ownFit }[view](own.shot));
  ownBody.scrollTop = 0;
}

ownView.addEventListener('keydown', function onOwnKey(event) { event.stopPropagation(); });
ownView.addEventListener('cancel', function onOwnEscape(event) {
  event.preventDefault();
  closeOwn();
});
ownView.addEventListener('click', function onOwnOutside(event) { if (event.target === ownView) closeOwn(); });
window.addEventListener('popstate', function onOwnBack() {
  if (!own?.inHistory) return;
  own.inHistory = false;
  closeOwn();
});

// ---- A file dropped on a shot: its row in the Make view, its card in the shot panel, or the dialog.

function ownDropPlace(event) {
  if (!event.dataTransfer?.types?.includes('Files') || !(event.target instanceof Element)) return null;
  const place = event.target.closest('#own-view, .make-row, .board-step[data-own]');
  const label = place === ownView ? own?.shot.label : place?.dataset.shot ?? place?.dataset.own;
  return label && BOARD.shots[label].kind !== 'motion' ? { place, label } : null;
}

let ownOver = null;
function markOwnOver(place) {
  if (ownOver !== place) delete ownOver?.dataset.over;
  ownOver = place;
  if (place) place.dataset.over = 'true';
}

window.addEventListener('dragover', function onOwnOver(event) {
  const drop = ownDropPlace(event);
  markOwnOver(drop?.place ?? null);
  if (!drop) return;
  event.preventDefault();
  event.stopPropagation();
  event.dataTransfer.dropEffect = 'copy';
}, true);
window.addEventListener('dragleave', function onOwnLeave(event) { if (!event.relatedTarget) markOwnOver(null); }, true);
window.addEventListener('drop', function onOwnDrop(event) {
  const drop = ownDropPlace(event);
  markOwnOver(null);
  if (!drop) return;
  event.preventDefault();
  event.stopPropagation();
  addOwnFile(drop.label, event.dataTransfer.files[0]);
}, true);

// ---- What to film, in plain words from the board.

const OWN_DISTANCE = {
  EWS: 'Stand far back, so the whole place shows.',
  WS: 'Stand back, so the whole scene shows.',
  MWS: 'Show the person from the knees up.',
  MS: 'Show the person from the waist up.',
  MCU: 'Show the person from the chest up.',
  CU: 'Go close, so the main thing fills most of the picture.',
  ECU: 'Go very close, so one detail fills the picture.',
};
const OWN_MOVES = {
  'static': 'Keep it still. Lean it on something, or hold it with both hands.',
  'push-in': 'Walk slowly closer while you film.',
  'pull-out': 'Walk slowly back while you film.',
  'pan-left': 'Turn slowly to the left while you film.',
  'pan-right': 'Turn slowly to the right while you film.',
  'tilt-up': 'Tip the phone slowly up while you film.',
  'tilt-down': 'Tip the phone slowly down while you film.',
  'track-left': 'Step slowly to the left while you film.',
  'track-right': 'Step slowly to the right while you film.',
  'orbit-left': 'Walk slowly round to the left while you film.',
  'orbit-right': 'Walk slowly round to the right while you film.',
  'crane-up': 'Lift the phone slowly while you film.',
  'crane-down': 'Lower the phone slowly while you film.',
  'follow': 'Follow along behind or beside them.',
  'handheld': 'Hold it in your hand. A little shake is fine.',
  'whip-pan': 'Turn fast to one side at the end.',
};

function ownHeight(shot) {
  const words = shot.plain?.framing ?? '';
  if (/straight above/.test(words)) return 'Hold it flat, straight above.';
  if (/from above/.test(words)) return 'Hold it higher than the subject and point it down.';
  if (/from below/.test(words)) return 'Hold it low and point it up.';
  return 'Hold it at eye level.';
}

// The seconds of footage the shot shows: its own, and the join into the next shot, under which it plays.
function ownNeed(shot) {
  const labels = boardOf(shot.variant).labels;
  return shot.duration + (BOARD.shots[labels[labels.indexOf(shot.label) + 1]]?.transitionIn.seconds || 0);
}

// Where the words on screen go: "at the top", "at the bottom" or "in the middle".
function ownWordsPlace(box) {
  const middle = box.y + box.h / 2;
  return middle < 40 ? 'at the top' : middle > 60 ? 'at the bottom' : 'in the middle';
}

function filmLines(shot) {
  const [wide, tall] = BOARD.frame;
  const need = ownNeed(shot);
  const film = Math.max(5, Math.ceil(need + 4));
  const lines = [
    ['What happens', [shot.action || shot.beat || pretty(shot.id)]],
    ['Hold the phone', [(wide > tall ? 'Sideways.' : wide < tall ? 'Upright.' : 'Upright; the sides are cut to a square.') + ' ' + (OWN_DISTANCE[shot.plain?.size] ?? ''), ownHeight(shot), OWN_MOVES[shot.moveKind] ?? OWN_MOVES.static]],
    ['How long', ['Film about ' + film + ' seconds. The shot uses ' + boardSeconds(need) + '; you choose which after.']],
  ];
  if (shot.superBox && shot.super) lines.push(['Leave room', ['The words « ' + shot.super + ' » go ' + ownWordsPlace(shot.superBox) + ', so keep that part plain.']]);
  if (shot.onCamera) lines.push(['Say it', ['To the camera, in a quiet place, close to the phone: « ' + shot.vo + ' »']]);
  else if (shot.clipSound) lines.push(['Sound', ['Film where it is quiet, close to whoever speaks.']]);
  else if (shot.vo) lines.push(['Sound', ['It doesn\'t matter: the narrator talks over this shot.']]);
  return lines;
}

function filmGuide(shot) {
  const picture = element('img', 'own-frame');
  picture.src = chosenPicture(shot)?.src ?? shot.thumb;
  picture.alt = 'How the shot should look';
  picture.style.aspectRatio = BOARD.frame.join(' / ');
  const list = element('ol', 'own-list');
  for (const [title, words] of filmLines(shot)) {
    const item = element('li');
    item.append(element('h3', '', title), ...words.filter(Boolean).map(function line(text) { return element('p', '', text.trim()); }));
    list.append(item);
  }
  const choose = ownButton(phoneLayout() ? 'Film or choose a video' : 'Choose a video or photo', 'own choose', function onChoose() { ownPick.click(); }, 'button primary own-choose');
  const add = element('div', 'own-add');
  add.append(choose, element('p', 'own-hint', phoneLayout() ? 'It goes to your Mac. Keep this page open until it is sent.' : 'Or drop it here. It stays on this Mac.'));
  return [picture, list, add];
}

// ---- Which seconds the shot uses, and where the frame sits.

function ownFit(shot) {
  const clip = ownPlayed(shot);
  const { id, photo, seconds } = clip.own;
  const need = Math.min(ownNeed(shot), photo ? Infinity : seconds);
  const last = photo ? 0 : Math.max(0, seconds - need);
  const fit = { from: Math.min(clip.own.from, last), x: clip.own.x, y: clip.own.y, sound: clip.own.sound };
  const src = function src(end) { return 'own/' + id + end; };

  const box = element('div', 'own-box');
  box.style.aspectRatio = BOARD.frame.join(' / ');
  box.style.setProperty('--own-shape', String(BOARD.frame[0] / BOARD.frame[1]));
  box.tabIndex = 0;
  box.dataset.focus = 'own box';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'The picture in the frame. Drag it, or use the arrow keys, to move it');
  const media = element(photo ? 'img' : 'video', 'own-media');
  if (photo) {
    media.alt = '';
    media.draggable = false;
  }
  else {
    Object.assign(media, { muted: !fit.sound, playsInline: true, loop: true, preload: 'auto' });
    // It plays the seconds chosen, round and round.
    media.addEventListener('timeupdate', function onTime() { if (!sliding && (media.currentTime >= fit.from + need || media.currentTime < fit.from - 0.3)) media.currentTime = fit.from; });
    media.addEventListener('loadedmetadata', function onReady() {
      media.currentTime = fit.from;
      media.play().catch(function noSound() {
        media.muted = true;
        media.play().catch(function noPlay() {});
      });
    });
  }
  media.src = src(photo ? '-view.jpg' : '-view.mp4');
  box.append(media);
  const hint = element('p', 'own-hint');
  let sliding = false;

  // The room the picture has to move in the frame, in pixels each way.
  const room = function room() {
    const [wide, tall] = photo ? [media.naturalWidth, media.naturalHeight] : [media.videoWidth, media.videoHeight];
    if (!wide || !tall) return [0, 0];
    const scale = Math.max(box.clientWidth / wide, box.clientHeight / tall);
    // A sliver from rounding is no room.
    return [[wide * scale, box.clientWidth], [tall * scale, box.clientHeight]].map(function some([side, frame]) { return side - frame < frame * 0.01 ? 0 : side - frame; });
  };
  const place = function place() { media.style.objectPosition = fit.x * 100 + '% ' + fit.y * 100 + '%'; };
  const within = function within(value, most) { return Math.min(most, Math.max(0, value)); };
  const sayRoom = function sayRoom() {
    const [across, down] = room();
    box.dataset.moves = String(Boolean(across || down));
    hint.textContent = across || down ? 'Drag the picture to move it in the frame.' : '';
  };
  media.addEventListener(photo ? 'load' : 'loadeddata', sayRoom);
  place();
  dragOwn(box, function onStart() {
    const from = { ...fit };
    return function onMove(dx, dy) {
      const [across, down] = room();
      if (across) fit.x = within(from.x - dx / across, 1);
      if (down) fit.y = within(from.y - dy / down, 1);
      place();
    };
  });
  box.addEventListener('keydown', function onBoxKey(event) {
    const [dx, dy] = { ArrowLeft: [0.02, 0], ArrowRight: [-0.02, 0], ArrowUp: [0, 0.02], ArrowDown: [0, -0.02] }[event.key] ?? [];
    if (dx === undefined) return;
    event.preventDefault();
    fit.x = within(fit.x + dx, 1);
    fit.y = within(fit.y + dy, 1);
    place();
  });

  const side = element('div', 'own-side');
  if (!photo) {
    const strip = element('div', 'own-strip');
    strip.style.backgroundImage = 'url("' + src('-strip.jpg') + '")';
    const part = element('div', 'own-window');
    part.tabIndex = last ? 0 : -1;
    part.dataset.focus = 'own window';
    part.setAttribute('role', 'slider');
    part.setAttribute('aria-label', 'The seconds the shot uses');
    part.setAttribute('aria-valuemin', '0');
    part.setAttribute('aria-valuemax', String(Math.round(last * 10) / 10));
    const words = element('p', 'own-seconds');
    const tenth = function tenth(value) { return String(Math.round(value * 10) / 10); };
    const say = function say() {
      part.style.left = fit.from / seconds * 100 + '%';
      part.style.width = need / seconds * 100 + '%';
      const text = last ? 'Uses ' + tenth(fit.from) + ' to ' + tenth(fit.from + need) + ' of ' + tenth(seconds) + ' seconds' : 'Uses all ' + boardSeconds(seconds);
      words.textContent = text;
      part.setAttribute('aria-valuenow', String(Math.round(fit.from * 10) / 10));
      part.setAttribute('aria-valuetext', text);
    };
    const slide = function slide(from) {
      fit.from = Math.round(within(from, last) * 100) / 100;
      media.currentTime = fit.from;
      say();
    };
    dragOwn(strip, function onStart(event) {
      if (!last) return null;
      const frame = strip.getBoundingClientRect();
      // A press off the window brings its middle there first.
      if (!part.contains(event.target)) slide((event.clientX - frame.left) / frame.width * seconds - need / 2);
      const from = fit.from;
      sliding = true;
      media.pause();
      return function onMove(dx) { slide(from + dx / frame.width * seconds); };
    }, function onEnd() {
      sliding = false;
      media.play().catch(function noPlay() {});
    });
    part.addEventListener('keydown', function onWindowKey(event) {
      const step = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1, PageDown: -1, PageUp: 1, Home: -Infinity, End: Infinity }[event.key];
      if (step === undefined) return;
      event.preventDefault();
      slide(fit.from + (event.shiftKey ? step * 10 : step));
    });
    strip.append(part);
    side.append(element('h3', '', 'Which seconds'), strip, words);
    if (last) side.append(element('p', 'own-hint', 'Drag the window along your video.'));
    if (ownNeed(shot) > seconds + 0.05) side.append(element('p', 'own-hint own-problem', 'Your video is shorter than the shot, which lasts ' + boardSeconds(ownNeed(shot)) + ': its last picture holds until the shot ends.'));
    say();
    if (clip.own.hasSound) {
      const label = element('label', 'own-sound');
      const check = element('input');
      Object.assign(check, { type: 'checkbox', checked: fit.sound });
      check.setAttribute('role', 'switch');
      check.addEventListener('change', function onSound() {
        fit.sound = check.checked;
        media.muted = !check.checked;
      });
      label.append(check, element('span', '', 'Use its own sound'));
      side.append(label);
    }
  }
  if (clip.stock) side.append(stockCredit(clip.stock));
  const keep = ownButton('Done', 'own keep', async function onKeep() {
    const same = ['from', 'x', 'y', 'sound'].every(function isSame(key) { return fit[key] === clip.own[key]; });
    closeOwn();
    if (same) return;
    const answer = await askOwn({ round: ROUND, label: shot.label, take: clip.file, ...fit });
    if (!answer || answer.error) ownProblem(shot.label, answer?.error ?? 'Couldn\'t reach the studio on ' + studioPlace() + ', so the clip stays as it was.');
  }, 'button primary own-keep');
  side.append(keep);
  const stage = element('div', 'own-stage');
  stage.append(box, hint);
  return [stage, side];
}

// A drag on a part: start(event) gives what each move does, with how far the finger went; end is its end.
function dragOwn(part, start, end = function noEnd() {}) {
  part.addEventListener('pointerdown', function onDown(event) {
    if (event.button) return;
    const move = start(event);
    if (!move) return;
    event.preventDefault();
    part.setPointerCapture(event.pointerId);
    const [x, y] = [event.clientX, event.clientY];
    const onMove = function onMove(next) { move(next.clientX - x, next.clientY - y); };
    const onUp = function onUp() {
      part.removeEventListener('pointermove', onMove);
      part.removeEventListener('pointerup', onUp);
      part.removeEventListener('pointercancel', onUp);
      end();
    };
    part.addEventListener('pointermove', onMove);
    part.addEventListener('pointerup', onUp);
    part.addEventListener('pointercancel', onUp);
  });
}

// ---- Free stock video.

const OWN_PLAIN = new Set('a an the of on in at to by with and or from into onto over under up down out off is are was were be her his their its my your our she he they it this that as for while then'.split(' '));
// The source's key as the studio last said, null until it did; the last search of each shot: { query,
// videos, state, text }.
let stockKey = null;
const stockSearches = new Map();

// Every name on the board: the cast, and any word with a capital past the start of a sentence, in lower case.
function boardNames() {
  const names = new Set();
  for (const person of BOARD.cast ?? []) for (const word of (person.name ?? person.id).toLowerCase().split(/[\s-]+/)) names.add(word);
  for (const shot of Object.values(BOARD.shots)) {
    for (const text of [shot.action, shot.vo, shot.prompts?.start, shot.prompts?.motion]) {
      for (const [, name] of String(text ?? '').matchAll(/[\p{L}\p{N},;]\s+(\p{Lu}[\p{L}\p{N}]*)/gu)) names.add(name.toLowerCase());
    }
  }
  return names;
}

// What to search for: the board's own words for it, else the plain words of what happens, no name of a
// person or the brand.
function stockWords(shot) {
  if (shot.stock) return shot.stock;
  const names = boardNames();
  const words = (shot.action || shot.beat || '').toLowerCase().replace(/[’']s\b/g, '').match(/[\p{L}\p{N}-]+/gu) ?? [];
  return words.filter(function isPlain(word) { return !names.has(word) && !OWN_PLAIN.has(word); }).slice(0, 5).join(' ');
}

function stockLink(text, href) {
  if (!href) return element('span', '', text);
  const link = element('a', '', text);
  Object.assign(link, { href, target: '_blank', rel: 'noopener noreferrer' });
  return link;
}

// Who a stock clip is by, and what its licence allows.
function stockCredit(stock) {
  const line = element('p', 'own-hint own-credit');
  line.append('By ', stockLink(stock.author, stock.page), ' on ' + stock.source + '. ', stockLink(stock.licence, stock.licencePage), ': free to use in ads.');
  return line;
}

function drawStock() {
  if (own?.view !== 'stock') return;
  const focus = ownBody.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  for (const video of ownBody.querySelectorAll('video')) dropOwnVideo(video);
  ownBody.replaceChildren(...stockSearch(own.shot));
  if (focus) ownBody.querySelector('[data-focus="' + CSS.escape(focus) + '"]')?.focus({ preventScroll: true });
}

async function askStockKey() {
  stockKey = await askStudioJson('/stock/status') ?? { lost: true };
  drawStock();
}

function stockSearch(shot) {
  if (!studioKnown()) return [element('p', 'own-line', 'Free clips come through the studio, and it isn\'t running on this Mac. Ask your agent to start it.')];
  if (!stockKey) {
    askStockKey();
    return [element('p', 'own-line', 'One moment…')];
  }
  if (stockKey.lost) {
    stockKey = null;
    return [element('p', 'own-line', 'Couldn\'t reach the studio on ' + studioPlace() + '. Try again in a moment.')];
  }
  if (stockKey.key === 'none' || stockKey.key === 'refused') return stockKeyCard();
  const search = stockSearches.get(shot.label) ?? { query: stockWords(shot), videos: [], state: 'new', text: '' };
  stockSearches.set(shot.label, search);
  const form = element('form', 'own-search');
  const input = element('input');
  Object.assign(input, { type: 'search', value: search.query, placeholder: 'What the clip shows, such as « opening a shop door »', autocomplete: 'off', maxLength: 100, enterKeyHint: 'search' });
  input.setAttribute('aria-label', 'What the clip shows');
  input.dataset.focus = 'own search';
  input.addEventListener('input', function onType() { search.query = input.value; });
  const go = element('button', 'button primary', 'Search');
  go.disabled = search.state === 'busy';
  form.append(input, go);
  form.addEventListener('submit', function onSearch(event) {
    event.preventDefault();
    findStock(shot, search);
  });
  if (search.state === 'new' && search.query) findStock(shot, search);
  const parts = [form];
  if (search.state === 'busy') parts.push(element('p', 'own-line', 'Searching Pexels…'));
  else if (search.text) parts.push(element('p', 'own-line', search.text));
  if (search.videos.length && search.state !== 'busy') {
    const list = element('ul', 'own-found');
    list.dataset.tall = String(BOARD.frame[1] > BOARD.frame[0]);
    list.append(...search.videos.map(function card(video) { return stockCard(shot, video); }));
    parts.push(list);
  }
  const foot = element('p', 'own-hint own-foot');
  foot.append('Videos from ', stockLink('Pexels', 'https://www.pexels.com'), ', ', stockLink('free to use in ads', 'https://www.pexels.com/license/'), '. Choose one where no face or brand seems to back yours.');
  if (keyFromHere() && stockKey.key === 'saved') {
    foot.append(' ', ownButton('Remove the key …' + stockKey.ending, 'own remove key', async function onRemove() {
      const answer = await askStudioJson('/stock/remove');
      if (answer?.key) stockKey = answer;
      else showToast(answer?.error ?? 'Couldn\'t reach the studio on this Mac, so the key stays.');
      drawStock();
    }));
  }
  parts.push(foot);
  return parts;
}

async function findStock(shot, search) {
  if (!search.query.trim() || search.state === 'busy') return;
  Object.assign(search, { state: 'busy', text: '', videos: [] });
  setTimeout(drawStock);
  const answer = await askStudioJson('/stock/search', { query: search.query.trim(), size: BOARD.frame });
  search.state = 'done';
  if (answer?.videos) {
    search.videos = answer.videos;
    search.text = answer.videos.length ? '' : 'Nothing found. Try fewer or plainer words.';
  }
  else if (answer?.none || answer?.refused) {
    stockKey = { key: answer.none ? 'none' : 'refused' };
    search.state = 'new';
  }
  else search.text = answer?.error ?? 'Couldn\'t reach the studio on ' + studioPlace() + '. Try again in a moment.';
  drawStock();
}

// A clip found: a press plays it there, small and silent, with Use this clip under it.
function stockCard(shot, video) {
  const item = element('li', 'own-card');
  const show = element('button', 'own-still');
  show.type = 'button';
  show.dataset.focus = 'own video ' + video.id;
  show.style.aspectRatio = BOARD.frame.join(' / ');
  show.setAttribute('aria-label', 'Play the clip by ' + video.stock.author + ', ' + boardSeconds(video.seconds));
  const still = element('img');
  Object.assign(still, { src: video.picture ?? '', alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' });
  show.append(still, element('span', 'own-length', boardSeconds(video.seconds)));
  show.addEventListener('click', function onPlay() {
    const playing = show.querySelector('video');
    for (const other of ownBody.querySelectorAll('.own-still video')) {
      dropOwnVideo(other);
      other.remove();
    }
    if (playing) return;
    const media = element('video');
    Object.assign(media, { muted: true, loop: true, playsInline: true, src: video.preview });
    show.append(media);
    media.play().catch(function noPlay() {});
  });
  const by = element('p', 'own-by');
  by.append('By ', stockLink(video.stock.author, video.stock.page));
  const short = video.seconds + 0.05 < ownNeed(shot);
  const use = ownButton('Use this clip', 'own use ' + video.id, async function onUse() {
    ownProblems.delete(shot.label);
    closeOwn();
    const answer = await askOwn({ round: ROUND, label: shot.label, stock: video.id });
    if (!answer || answer.error) ownProblem(shot.label, answer?.error ?? 'Couldn\'t reach the studio on ' + studioPlace() + '. Try again.');
  }, 'button own-use');
  item.append(show, by, ...(short ? [element('p', 'own-by', 'Shorter than the shot')] : []), use);
  return item;
}

// With no key: what turns it on, in a line, and on the Mac the place for it, as for the Atlas Cloud key.
function stockKeyCard() {
  if (!keyFromHere()) return [element('p', 'own-line', 'Free clips come from Pexels. To turn them on, open the studio on your Mac and save a free Pexels key here.')];
  const card = element('form', 'atlas-card own-key');
  const field = element('div', 'atlas-field');
  const input = element('input');
  Object.assign(input, { type: 'password', autocomplete: 'off', spellcheck: false, placeholder: 'Paste your API key' });
  for (const [name, value] of [['autocapitalize', 'off'], ['autocorrect', 'off'], ['data-1p-ignore', ''], ['data-lpignore', 'true'], ['data-bwignore', ''], ['data-form-type', 'other'], ['aria-label', 'Pexels API key']]) input.setAttribute(name, value);
  input.dataset.focus = 'own key';
  const eye = element('button', 'atlas-eye');
  eye.type = 'button';
  eye.innerHTML = document.getElementById('atlas-eye').innerHTML;
  const showKey = function showKey(shown) {
    input.type = shown ? 'text' : 'password';
    eye.setAttribute('aria-pressed', String(shown));
    eye.title = shown ? 'Hide the key' : 'Show the key';
    eye.setAttribute('aria-label', eye.title);
  };
  showKey(false);
  eye.addEventListener('click', function onEye() { showKey(input.type === 'password'); });
  field.append(input, eye);
  const refused = stockKey.key === 'refused' ? 'Pexels didn\'t accept the saved key. Paste a new one.' : '';
  const message = element('p', 'atlas-message', refused);
  message.setAttribute('role', 'status');
  message.hidden = !message.textContent;
  const save = element('button', 'button primary', 'Save key');
  const get = stockLink('Get a free key', 'https://www.pexels.com/api/');
  get.className = 'text-button';
  const buttons = element('div', 'atlas-actions');
  buttons.append(save, get);
  card.append(element('p', 'atlas-about', 'Free clips come from Pexels. To turn them on, paste a free Pexels key. It is saved in your Mac\'s Keychain, never in the studio\'s files.'), field, message, buttons);
  card.addEventListener('submit', async function onSave(event) {
    event.preventDefault();
    if (save.disabled || !input.value.trim()) return;
    save.disabled = true;
    message.hidden = false;
    message.textContent = 'Checking the key…';
    const answer = await askStudioJson('/stock/key', { key: input.value });
    save.disabled = false;
    if (answer?.key) {
      input.value = '';
      stockKey = answer;
      showToast('Pexels connected. The key is in your Mac\'s Keychain.');
      drawStock();
      return;
    }
    message.textContent = !answer ? 'Couldn\'t reach the studio on this Mac. Ask your agent to start it.' : answer.refused ? 'Pexels didn\'t accept this key. Check it and try again.' : answer.error;
    input.focus();
  });
  return [card];
}

if (BOARD.stage !== 'concepts') followOwn();
