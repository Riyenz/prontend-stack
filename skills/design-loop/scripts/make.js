// The storyboard's Make view (key M), added after board.js in a board round: music.js's card for the
// film's music first, then cast.js's Cast, then a table of the board on screen, one row per shot and a
// column each for its voice, its picture and its clip, so many can be made at once instead of shot by
// shot. Each head has the Model its column makes with, picked for the whole video, each model with
// its price. Each cell shows its step's state and what was made, and a picture or clip cell its takes,
// the chosen one ringed, and its own Make button with its price; the Picture and Clip heads have Make
// all for what is missing, or for the rows selected, and Cancel all for what it started. The Voice head
// makes one take of every line, the voice-over, and each voice cell plays its shot's line of it. Every job is board.js's, side by side
// as in the shot panel's Make tab, and lands in its cell as it comes back. Under the table, what was
// spent and what is left; the step bar's Make sentence counts the same. A click on a row's head opens
// that shot's Make tab in the shot panel. Play at the top, or Space, plays the film on the Board view,
// on Result, from its start. On a phone the rows are cards and Make all opens a sheet.
// Nothing here runs without a press: a batch over $1 asks first.

// The two ways to make a column of pictures or clips at once: { id, column, one, many, open(shot, model),
// price(shot, model), command(shot), none(shots) }, model the column's, the one picked by default. open
// says whether the shot misses it and can start it now: not made, not being made, and for a clip, with
// what it starts from and a model whose clips are long enough.
const MAKE_ALL = [
  {
    id: 'picture',
    column: 'picture',
    one: 'picture',
    many: 'pictures',
    open: function pictureOpen(shot) { return ['todo', 'failed'].includes(pictureStep(shot).state); },
    price: function pictureCost(shot, model) { return model ? (GENERATED ? model.prices[shot.label] ?? 0 : 0) * imageCount() : picturePrice(shot); },
    command: function pictureCommand(shot) { return 'generate.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + shot.variant + ' --screen ' + shot.id + ' --model ' + modelFor(shot.label).id + ' --count ' + imageCount(); },
    none: function pictureNone(shots) {
      return shots.map(pictureStep).some(function waits(step) { return step.waits; }) ? 'The others wait for the shot they continue from.' : 'Every shot has its picture.';
    },
  },
  {
    id: 'clip',
    column: 'clip',
    one: 'clip',
    many: 'clips',
    open: function clipOpen(shot, model = clipModel()) { return shot.kind !== 'motion' && !jobOf(shot.label, 'clip') && Boolean(shot.clipSeconds[model.id]) && startImageFor(shot).ready && !hasClip(shot); },
    price: function clipCost(shot, model) { return clipPrice(shot, model); },
    command: function clipCommand(shot) { const still = startImageFor(shot).still; return 'clip.mjs ' + FOLDER + ' --round ' + ROUND + ' --shot ' + shot.label + ' --model ' + clipModel().id + (still ? ' --still ' + still : ''); },
    none: function clipNone(shots) {
      const missing = filmed(shots).filter(function needsClip(shot) { return !hasClip(shot); });
      if (missing.some(function waits(shot) { return !startImageFor(shot).ready; })) return 'The others need a picture chosen first.';
      return missing.some(function tooShort(shot) { return !shot.clipSeconds[clipModel().id]; }) ? clipModel().name + '\'s clips are too short for the others. Pick another model.' : 'Every shot has its clip.';
    },
  },
];
const MAKE_COLUMNS = [
  { kind: 'voice', title: 'Voice', hint: 'The narrator reads every line in one take.' },
  { kind: 'picture', title: 'Picture', hint: 'The first frame. Each clip starts from it.' },
  { kind: 'clip', title: 'Clip', hint: 'The shot moving, made from its picture.' },
];
const CONFIRM_OVER = 1;

const makeView = element('section', 'make-view');
makeView.id = 'make-view';
makeView.setAttribute('aria-label', 'Make');
centre.insertBefore(makeView, timeline);
// The rows picked by their checkbox, by label: Make all then makes only for them.
const selectedRows = new Set();
// A clip's poster in a cell, one muted video a clip, kept across renders so it loads once.
const makePosters = new Map();

// What a Picture button makes for a shot: the model picked, or one that takes every image the shot
// sends, How many times.
function picturePrice(shot) {
  return (GENERATED ? modelFor(shot.label)?.prices[shot.label] ?? 0 : 0) * imageCount();
}

function boardShots() {
  return currentBoard().labels.map(function shotOf(label) { return BOARD.shots[label]; });
}

// The rows Make all acts on: those selected, else every shot of the board.
function scopeShots() {
  const shots = boardShots();
  const picked = shots.filter(function isSelected(shot) { return selectedRows.has(shot.label); });
  return picked.length ? picked : shots;
}

// The shots the video model makes: motion graphics play live and are rendered at export.
function filmed(shots) {
  return shots.filter(function isFilmed(shot) { return shot.kind !== 'motion'; });
}

function sum(shots, price) {
  return shots.reduce(function add(total, shot) { return total + price(shot); }, 0);
}

// What is left before every filmed shot has its clip, by hasClip: { voiceOver, music, pictures, clips,
// cost, made, total, motion }, voiceOver whether the board needs a take of its voice-over, music what
// the music needs, as musicLeft says, the others lists of shots, including what is being made.
// Pictures count only for shots with no clip. Each is priced on its step's model. made and total count
// filmed shots; motion says whether any shot is motion graphics.
function leftToMake() {
  const board = currentBoard();
  const shots = boardShots();
  const voiceOver = shots.some(function needsVoice(shot) { const step = voiceStep(shot); return step.needed && (!step.done || step.state === 'stale'); });
  const filmedShots = filmed(shots);
  const clips = filmedShots.filter(function needsClip(shot) { return !hasClip(shot); });
  const pictures = clips.filter(function needsPicture(shot) { return ['todo', 'failed', 'making', 'waiting'].includes(pictureStep(shot).state); });
  const music = musicLeft(board);
  const cost = (voiceOver ? takeCost(board) : 0) + (music === 'make' ? musicPrice(board) : 0) + sum(pictures, picturePrice) + sum(clips, function clipCost(shot) { return clipPrice(shot); });
  return { voiceOver, music, pictures, clips, cost, made: filmedShots.length - clips.length, total: filmedShots.length, motion: filmedShots.length < shots.length };
}

// "Spent $1.20 so far · about $2.40 left to make everything".
function totalsWords() {
  const left = leftToMake();
  const spent = (BOARD.spent ?? 0) + spentHere;
  return (spent > 0 ? 'Spent ' + money(spent) + ' so far' : 'Nothing spent yet') + ' · ' + (left.cost > 0 ? 'about ' + money(left.cost) + ' left to make everything' : 'everything is made');
}

// Whether the Make step's work is done: nothing left to make. Picking the music among its takes is
// asked for, and does not hold it.
function makeDone() {
  const left = leftToMake();
  return !left.voiceOver && left.music !== 'make' && !left.pictures.length && !left.clips.length;
}

// The Make step's sentence in the step bar: how many shots have their clip, then what is left, as the
// totals under the Make view count it, and the music to pick when it has takes and none chosen. Once
// nothing is left, where the film is: to render, or rendered from the board as it is.
function makeSentence() {
  const left = leftToMake();
  const head = left.made + ' of ' + left.total + (left.motion ? ' filmed shots' : ' shots') + (left.made === 1 ? ' has' : ' have') + ' a clip.';
  const pick = left.music === 'pick' ? ' Pick the music.' : '';
  const parts = [...(left.voiceOver ? ['the voice-over'] : []), ...(left.music === 'make' ? ['the music'] : []), ...[[left.pictures.length, 'picture'], [left.clips.length, 'clip']].filter(function some([count]) { return count; }).map(function words([count, name]) { return count + ' ' + name + (count === 1 ? '' : 's'); })];
  if (!parts.length) return head + pick + (filmDone(currentBoard()) ? ' The film is rendered: check its posts in Ready to post.' : ' Check its posts in Ready to post, where the film renders.');
  return head + ' Left to make: ' + listWords(parts) + ', about ' + money(left.cost) + '.' + pick + ' Then check its posts in Ready to post.';
}

// ---- Making at once.

function openShots(action) {
  return scopeShots().filter(function isOpen(shot) { return action.open(shot); });
}

function batchJobs(action) {
  return [...jobs.values()].filter(function isBatch(job) { return job.batch === action.id; });
}

// "Make clips for 4 shots · $1.44", or with rows selected "Make clips for 3 selected · $1.08".
function makeAllWords(action, shots) {
  const some = selectedRows.size > 0 ? shots.length + ' selected' : shots.length + (shots.length === 1 ? ' shot' : ' shots');
  return (action.all && !selectedRows.size ? action.all : 'Make ' + action.many + ' for ' + some);
}

// "4 clips", "10 pictures": what a batch makes, for its confirm.
function batchThings(action, shots) {
  const count = action.id === 'picture' ? shots.length * imageCount() : shots.length;
  return count + ' ' + (count === 1 ? action.one : action.many);
}

function makeAll(action) {
  const shots = openShots(action);
  if (!shots.length) return;
  const total = sum(shots, action.price);
  if (total > CONFIRM_OVER) openMakeConfirm(action, shots, total);
  else runBatch(action, shots, total);
}

function runBatch(action, shots, total) {
  if (!studioKnown()) {
    copyBatch(action, shots);
    return;
  }
  if (!atlasReady(total)) return;
  for (const shot of shots) {
    if (action.id === 'picture') makePicture(shot.label, action.id);
    else makeClip(shot.label, startImageFor(shot).still, action.id);
  }
}

// Cancel all: what waits in line leaves it first, so none starts as the running ones stop.
function cancelBatch(action) {
  const batch = batchJobs(action);
  for (const job of batch) job.quiet = true;
  for (const job of batch.filter(function isWaiting(job) { return job.state === 'waiting'; })) jobs.delete(job.key);
  for (const job of batch.filter(function isRunning(job) { return job.state === 'running'; })) job.controller.abort();
  showToast('Cancelled ' + batchThings(action, batch) + '.');
  renderBoard();
}

// With no studio server this page knows of: one message for the agent with a command per shot.
function copyBatch(action, shots) {
  const skill = action.id === 'picture' ? 'blockout' : 'storyboard';
  const message = [
    'Make ' + batchThings(action, shots) + ' in ' + roundLabel(ROUND + '.html') + ': shots ' + listWords(shots.map(function number(shot) { return String(shot.n); })),
    '',
    'Video folder: ' + FOLDER,
    'Round: ' + ROUND + ' (' + FOLDER + '/' + ROUND + '.html)',
    '',
    'Next: use the ' + skill + ' skill. Run each of these, then build ' + ROUND + ' again so the studio shows them:',
    ...shots.map(action.command),
  ].join('\n') + '\n';
  copyToClipboard(message, 'message for your agent: the studio isn\'t set up on this Mac. Paste it into your agent');
}

// The confirm for a batch over $1: "Make 4 clips for $1.44?". Past the weekly limit its button says
// what it makes, then anyway.
const makeConfirm = element('div', 'overlay');
makeConfirm.id = 'make-confirm';
makeConfirm.hidden = true;
let confirming = null;

function openMakeConfirm(action, shots, total) {
  confirming = { action, shots, total, from: document.activeElement };
  const dialog = element('div', 'dialog final-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'make-confirm-title');
  const title = element('h2', '', 'Make ' + batchThings(action, shots) + ' for ' + money(total) + '?');
  title.id = 'make-confirm-title';
  const go = element('button', 'button primary', 'Make ' + batchThings(action, shots) + (overLimit(total) ? ' anyway' : ''));
  go.type = 'button';
  go.id = 'make-confirm-go';
  go.addEventListener('click', function onGo() {
    closeMakeConfirm();
    runBatch(action, shots, total);
  });
  const cancel = element('button', 'button', 'Cancel');
  cancel.type = 'button';
  cancel.append(element('kbd', '', 'Esc'));
  cancel.addEventListener('click', closeMakeConfirm);
  const buttons = element('div', 'actions');
  buttons.append(go, cancel);
  dialog.append(title, element('p', 'final-next', 'Shots ' + listWords(shots.map(function number(shot) { return String(shot.n); })) + '. Up to ' + MAX_JOBS + ' are made at once; the rest wait in line. You can cancel them all, or one at a time.'), spendLine([total]), buttons);
  makeConfirm.replaceChildren(dialog);
  makeConfirm.hidden = false;
  go.focus();
}

function closeMakeConfirm() {
  const from = confirming?.from;
  confirming = null;
  makeConfirm.hidden = true;
  if (from?.isConnected) from.focus();
}
document.body.append(makeConfirm);
makeConfirm.addEventListener('click', function onOutside(event) { if (event.target === makeConfirm) closeMakeConfirm(); });

// ---- The table.

// A button with its price inside: "Make · $0.06".
function priceButton(label, price, look, focusKey, onClick) {
  const button = mainButton(label, price, look);
  button.dataset.focus = focusKey;
  button.addEventListener('click', onClick);
  return button;
}

function statePill(step) {
  const pill = element('span', 'board-step-state make-pill', step.pill);
  pill.dataset.tone = step.tone;
  return pill;
}

// A cell: its kind's name, shown on a phone, its pill, then what it holds. The row puts it in its td.
function makeCell(shot, kind, step) {
  const cell = element('div', 'make-cell');
  cell.dataset.kind = kind;
  cell.dataset.state = step.state;
  const top = element('div', 'make-cell-top');
  top.append(element('span', 'make-cell-name', MAKE_COLUMNS.find(function isKind(column) { return column.kind === kind; }).title), statePill(step));
  cell.append(top);
  return cell;
}

function errorLine(step) {
  return step.state === 'failed' && step.line ? element('p', 'board-step-note make-line', step.line) : null;
}

// A voice cell plays the shot's line of the take; the column's head makes the take.
function voiceCell(shot) {
  const step = voiceStep(shot);
  const cell = makeCell(shot, 'voice', step);
  if (step.state === 'none') return cell;
  if (shot.voice) cell.append(take(boardSeconds(shot.voice.seconds) + ' · ' + shot.voice.name, 'Play the voice of shot ' + shot.n, function onPlay() { playVoice(shot); }));
  const line = ['failed', 'stale'].includes(step.state) && step.line ? element('p', 'board-step-note make-line', step.line) : null;
  if (line) line.dataset.tone = 'error';
  cell.append(...[line].filter(Boolean));
  if (step.job) cell.append(progressRow(step.job));
  return cell;
}

function pictureCell(shot) {
  const step = pictureStep(shot);
  const cell = makeCell(shot, 'picture', step);
  if (shot.still === 'frame') {
    const line = element('p', 'make-line', 'Uses the app screen');
    line.title = 'No picture model draws a real app screen: it would bend it. For movement, make this a motion-graphics shot.';
    cell.append(line);
    return cell;
  }
  if ((step.state === 'blocked' && !step.waits) || step.state === 'ready') {
    cell.append(element('p', 'make-line', shot.continues ? (step.state === 'ready' ? 'Starts where shot ' + (shot.n - 1) + ' ends' : 'Needs shot ' + (shot.n - 1) + '\'s clip first') : step.line));
    return cell;
  }
  const made = labelResults(shot.label);
  const chosen = chosenResult(shot.label);
  if (made.length) {
    const row = element('div', 'make-thumbs');
    for (const result of made) {
      const thumb = element('button', 'make-thumb');
      thumb.type = 'button';
      thumb.dataset.file = result.file;
      thumb.dataset.focus = result.file;
      thumb.setAttribute('aria-pressed', String(result === chosen));
      thumb.title = resultName(result.file) + ', by ' + result.name + (result === chosen ? ': the chosen one, which the clip starts from' : ': click to choose it, so the clip starts from it');
      thumb.setAttribute('aria-label', resultName(result.file) + ' of shot ' + shot.n + (result === chosen ? ', chosen' : ''));
      const image = element('img');
      image.src = result.src;
      image.alt = '';
      thumb.append(image);
      thumb.addEventListener('click', function onPick() { pickPicture(result); });
      row.append(thumb);
    }
    cell.append(row);
  }
  else if (shot.oldPicture) {
    // A picture an earlier round made: chosen by itself while the sketch is the same, else a click
    // chooses it.
    const old = element('div', 'make-thumbs');
    const chosenOld = chosenPicture(shot)?.file === oldPictureFile(shot);
    const thumb = element(shot.oldPicture.sameSketch ? 'span' : 'button', 'make-thumb make-thumb-old');
    thumb.dataset.chosen = String(chosenOld);
    if (!shot.oldPicture.sameSketch) {
      thumb.type = 'button';
      thumb.dataset.focus = shot.label + ' old picture';
      thumb.setAttribute('aria-pressed', String(chosenOld));
      thumb.title = 'Made from the old sketch' + (chosenOld ? ': the chosen one, which the clip starts from' : ': click to choose it, so the clip starts from it');
      thumb.addEventListener('click', function onPick() { pickOldPicture(shot); });
    }
    const image = element('img');
    image.src = shot.oldPicture.src;
    image.alt = 'The picture ' + roundLabel(shot.oldPicture.round + '.html') + ' made';
    thumb.append(image);
    old.append(thumb, element('span', 'make-line', shot.oldPicture.sameSketch ? 'Made in ' + roundLabel(shot.oldPicture.round + '.html') : 'Made from the old sketch'));
    cell.append(old);
  }
  const error = errorLine(step);
  if (error) error.dataset.tone = 'error';
  cell.append(...[error, takesButton(shot, 'picture')].filter(Boolean), ...pictureCheckLine(chosen), ...useAsLookButtons(shot, chosenPicture(shot)?.file, 'make-use-look'));
  if (step.job) cell.append(progressRow(step.job));
  else if (step.waits) cell.append(element('p', 'make-line', step.line));
  else {
    const count = imageCount();
    const some = Boolean(chosenPicture(shot));
    const name = step.state === 'failed' ? 'Try again' : some ? (count > 1 ? 'Make ' + count + ' more' : 'Make another') : count > 1 ? 'Make ' + count : 'Make';
    cell.append(priceButton(name, picturePrice(shot), some ? 'quiet' : '', shot.label + ' picture', function onPicture() { makePicture(shot.label); }));
    if (missingLooks(shot).length) cell.append(looksLine(missingLooks(shot), 'make-line make-looks-line'));
  }
  return cell;
}

// What the picture check found on the chosen picture, a line in the cell: it warns and never blocks.
function pictureCheckLine(chosen) {
  const check = pictureCheck(chosen);
  if (!check.warnings.length) return [];
  const line = element('p', 'make-line make-check-line', check.warnings.join(' · '));
  line.dataset.tone = 'warn';
  line.title = 'The picture check found this on the chosen picture. It only warns: make another, or keep it.';
  return [line];
}

// A take of the clip as a small poster, a muted video kept across renders so it loads once. A click on
// the chosen one plays it in place; on another, chooses it, so the animatic, the film and the export
// play it, and plays it. Its model is in the takes list.
function posterOf(shot, clip, chosen, earlier = false) {
  if (!makePosters.has(clip.src)) {
    const video = element('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = clip.src + '#t=0.1';
    video.setAttribute('aria-hidden', 'true');
    video.addEventListener('ended', function onEnded() { video.currentTime = 0.1; });
    makePosters.set(clip.src, video);
  }
  const video = makePosters.get(clip.src);
  const poster = element('button', 'make-poster');
  poster.type = 'button';
  poster.dataset.file = clip.file;
  poster.dataset.earlier = String(earlier);
  poster.dataset.focus = shot.label + ' ' + clip.file;
  poster.setAttribute('aria-pressed', String(chosen));
  poster.title = takeName(clip) + ', ' + clip.name + ', ' + clip.seconds + ' s' + (chosen ? ': the chosen one, which the film plays. Click to play it here' : ': click to choose it and play it here');
  poster.setAttribute('aria-label', takeName(clip) + ' of shot ' + shot.n + ', ' + clip.seconds + ' seconds' + (chosen ? ', chosen. Play it' : '. Choose it'));
  poster.append(video);
  poster.addEventListener('click', function onPoster() {
    if (!chosen) chooseClip(shot, clip);
    const playing = makePosters.get(clip.src);
    if (playing.paused) playing.play().catch(function cannotPlay() {});
    else playing.pause();
  });
  return poster;
}

function clipCell(shot) {
  const step = clipStep(shot);
  const cell = makeCell(shot, 'clip', step);
  const played = clipToPlay(shot);
  const earlier = Boolean(played) && fromEarlierPicture(shot, played);
  const takes = shot.clips.filter(function isFresh(clip) { return !clip.stale; });
  if (takes.length) {
    const row = element('div', 'make-thumbs make-posters');
    for (const clip of takes) row.append(posterOf(shot, clip, clip === played, fromEarlierPicture(shot, clip)));
    cell.append(row);
  }
  if (earlier) cell.append(earlierPictureNote(shot, played, 'make-line make-earlier'));
  const error = errorLine(step);
  if (error) error.dataset.tone = 'error';
  cell.append(...[error, takesButton(shot, 'clip')].filter(Boolean));
  if (step.job) {
    cell.append(progressRow(step.job));
    return cell;
  }
  const start = startImageFor(shot);
  const ends = matchEndLine(shot);
  if (ends) cell.append(element('p', 'make-line board-match-end', ends));
  if (!start.ready) {
    cell.append(element('p', 'make-line', shot.continues || builtJoin(shot).type === 'match' ? start.text.replace(/:.*$/, '') : 'Choose a picture first'));
    return cell;
  }
  const model = clipModel();
  const seconds = shot.clipSeconds[model.id];
  const name = step.state === 'failed' ? 'Try again' : played ? 'Make another' : 'Make clip';
  const button = priceButton(name, clipPrice(shot, model), played ? 'quiet' : '', shot.label + ' clip', function onClip() { makeClip(shot.label, startImageFor(shot).still); });
  button.title = model.name + (seconds ? ', a ' + seconds + ' s clip' : '');
  button.disabled = !seconds;
  cell.append(button);
  if (!seconds) cell.append(element('p', 'make-line', model.name + '\'s clips are too short for this shot. Pick another model.'));
  return cell;
}

// A row's head: its checkbox, then the shot's sketch, number, name and length, which opens its Make
// tab in the shot panel.
function rowHead(shot) {
  const head = element('th', 'make-shot');
  head.scope = 'row';
  const inner = element('div', 'make-shot-inner');
  const check = element('label', 'make-check');
  const box = element('input');
  box.type = 'checkbox';
  box.checked = selectedRows.has(shot.label);
  box.dataset.focus = shot.label + ' check';
  box.setAttribute('aria-label', 'Select shot ' + shot.n);
  box.addEventListener('change', function onSelect() {
    if (box.checked) selectedRows.add(shot.label);
    else selectedRows.delete(shot.label);
    renderMakeView();
  });
  check.append(box);
  const open = element('button', 'make-shot-open');
  open.type = 'button';
  open.dataset.focus = shot.label + ' open';
  open.title = 'Open shot ' + shot.n + '\'s Make tab';
  const picture = element('img', 'make-shot-thumb');
  picture.src = shot.thumb;
  picture.alt = '';
  const words = element('span', 'make-shot-words');
  words.append(element('strong', '', shot.n + ' ' + (shot.beat || pretty(shot.id))), element('span', '', secondsWords(shot.duration)), kindTag(shot, { short: true }));
  open.append(picture, words);
  open.addEventListener('click', function onOpen() { openShotMake(shot.label); });
  inner.append(check, open);
  head.append(inner);
  return head;
}

function openShotMake(label) {
  stopPlaying();
  if (label !== currentLabel()) showShot(label);
  if (boardTab !== 'make') setTab('make');
  if (phoneLayout()) setSheet('image');
  else if (!imagePanelShown()) setImagePanel(true, false);
}

// The Voice column's head: one take of every line of the board, Make the voice-over or a New take with
// its price, filled while the board has no take that says its words; while one is made, Making the
// voice-over with Cancel.
function takeActions() {
  const box = element('div', 'make-actions');
  const board = currentBoard();
  const job = takeJob(board);
  const played = playedTake(board);
  if (!voiceShots(board).length) box.append(element('p', 'make-done', 'No shot has a narrator line.'));
  else if (job) {
    const line = element('p', 'make-batch');
    line.dataset.action = 'voice';
    const cancel = element('button', 'text-button', 'Cancel');
    cancel.type = 'button';
    cancel.dataset.focus = 'cancel voice';
    cancel.addEventListener('click', function onCancel() { cancelJob(job.key); });
    line.append(element('span', '', 'Making the voice-over · '), cancel);
    box.append(line);
  }
  else {
    const button = priceButton(played ? 'New take of the whole voice-over' : 'Make the voice-over', takeCost(board), played && !played.stale ? 'quiet' : '', 'all voice', function onTake() {
      if (studioKnown() && !atlasReady(takeCost(board))) return;
      makeTake(board.variant, 'voice');
    });
    button.classList.add('make-all');
    button.dataset.action = 'voice';
    button.title = 'Read every narrator line in one take with ' + BOARD.voice.name + ', so they sound alike';
    box.append(button, spendNote(button));
  }
  const tries = takesButton(null, 'voice');
  if (tries) box.append(tries);
  return box;
}

// A column's Make all: its button with the total and the week's line under it, or a line when nothing is
// left; and while a batch of it runs, how many are being made, with Cancel all.
function columnActions(kind) {
  if (kind === 'voice') return takeActions();
  const box = element('div', 'make-actions');
  for (const action of MAKE_ALL.filter(function isColumn(item) { return item.column === kind; })) {
    const shots = openShots(action);
    const running = batchJobs(action);
    if (shots.length) {
      const button = priceButton(makeAllWords(action, shots), sum(shots, action.price), '', 'all ' + action.id, function onAll() { makeAll(action); });
      button.classList.add('make-all');
      button.dataset.action = action.id;
      box.append(button, spendNote(button));
    }
    if (running.length) {
      const line = element('p', 'make-batch');
      line.dataset.action = action.id;
      const cancel = element('button', 'text-button', 'Cancel all');
      cancel.type = 'button';
      cancel.dataset.focus = 'cancel ' + action.id;
      cancel.addEventListener('click', function onCancelAll() { cancelBatch(action); });
      line.append(element('span', '', 'Making ' + running.length + ' ' + (running.length === 1 ? action.one : action.many) + ' · '), cancel);
      box.append(line);
    }
    if (!shots.length && !running.length) box.append(element('p', 'make-done', action.none(scopeShots())));
  }
  // Who has no approved look yet, once for the column: their pictures are made all the same.
  if (kind === 'picture') {
    const missing = new Map(scopeShots().flatMap(missingLooks).map(function byId(person) { return [person.id, person]; }));
    if (missing.size) box.append(looksLine([...missing.values()], 'make-done make-looks-line'));
  }
  return box;
}

// What a column's Make costs on a model, for its option in the Model: the shots Make all would make
// with it, else one of every shot in the column; for the voice, a take of the board.
function columnPrice(kind, model) {
  if (kind === 'voice') return takeCost(currentBoard(), model);
  const action = MAKE_ALL.find(function isColumn(item) { return item.column === kind; });
  const open = scopeShots().filter(function isOpen(shot) { return action.open(shot, model); });
  const shots = open.length ? open : kind === 'clip' ? filmed(scopeShots()) : scopeShots().filter(function drawsPicture(shot) { return shot.kind !== 'motion' && shot.still !== 'frame' && !shot.continues; });
  return sum(shots, function price(shot) { return action.price(shot, model); });
}

// A column head's settings: the Model, each with what the column's Make costs on it, and for the
// pictures How many, which the Picture column's buttons price.
function columnSettings(kind) {
  if (kind === 'picture' && !GENERATED) return null;
  const settings = element('div', 'make-settings');
  settings.append(setting('Model', stepModelPicker(kind, function price(model) { return columnPrice(kind, model); })));
  if (kind === 'picture') {
    const count = element('div', 'segmented make-count');
    count.setAttribute('role', 'group');
    count.setAttribute('aria-label', 'How many pictures a shot');
    for (const number of [1, 2, 3, 4]) {
      const button = element('button', '', String(number));
      button.type = 'button';
      button.dataset.focus = 'count ' + number;
      button.setAttribute('aria-pressed', String(imageCount() === number));
      button.setAttribute('aria-label', number + (number === 1 ? ' picture' : ' pictures') + ' a shot');
      button.addEventListener('click', function onCount() { setImageCount(number); });
      count.append(button);
    }
    settings.append(setting('How many', count));
  }
  return settings;
}

function columnHead(column) {
  const head = element('th', 'make-head');
  head.scope = 'col';
  head.dataset.column = column.kind;
  head.append(element('h3', '', column.title), element('p', 'make-hint', column.hint), ...[columnSettings(column.kind)].filter(Boolean), columnActions(column.kind));
  return head;
}

function selectAllHead() {
  const head = element('th', 'make-head make-head-shot');
  head.scope = 'col';
  const shots = boardShots();
  const picked = shots.filter(function isSelected(shot) { return selectedRows.has(shot.label); }).length;
  const check = element('label', 'make-check');
  const box = element('input');
  box.type = 'checkbox';
  box.checked = picked === shots.length;
  box.indeterminate = picked > 0 && picked < shots.length;
  box.dataset.focus = 'check all';
  box.setAttribute('aria-label', 'Select every shot');
  box.addEventListener('change', function onAll() {
    for (const shot of shots) {
      if (box.checked) selectedRows.add(shot.label);
      else selectedRows.delete(shot.label);
    }
    renderMakeView();
  });
  check.append(box);
  head.append(check, element('h3', '', 'Shot'));
  return head;
}

// The foot: the rows selected with Clear, and the totals.
function makeFoot() {
  const foot = element('div', 'make-foot');
  if (selectedRows.size) {
    const picked = element('p', 'make-selected');
    const clear = element('button', 'text-button', 'Clear');
    clear.type = 'button';
    clear.dataset.focus = 'clear';
    clear.addEventListener('click', function onClear() {
      selectedRows.clear();
      renderMakeView();
    });
    picked.append(element('span', '', selectedRows.size + ' selected · '), clear);
    foot.append(picked);
  }
  const totals = element('p', 'make-totals', totalsWords());
  totals.id = 'make-totals';
  foot.append(totals);
  return foot;
}

// ---- On a phone: Make all at the top opens a sheet with each column's Make all.

const makeSheet = element('aside', 'panel make-sheet');
makeSheet.id = 'make-sheet';
makeSheet.setAttribute('role', 'dialog');
makeSheet.setAttribute('aria-label', 'Make all');
document.querySelector('.workspace').append(makeSheet);

function renderMakeSheet() {
  const handle = element('div', 'sheet-handle phone-only');
  handle.setAttribute('aria-hidden', 'true');
  handle.addEventListener('pointerdown', startDrag);
  const head = element('div', 'make-sheet-head');
  const close = element('button', 'text-button', 'Done');
  close.type = 'button';
  close.dataset.focus = 'sheet done';
  close.addEventListener('click', function onDone() { setSheet(null); });
  head.append(element('h2', '', selectedRows.size ? 'Make for ' + selectedRows.size + ' selected' : 'Make all'), close);
  const body = element('div', 'make-sheet-body');
  body.append(musicSheetGroup());
  for (const column of MAKE_COLUMNS) {
    const group = element('section', 'make-sheet-group');
    group.dataset.column = column.kind;
    group.append(element('h3', '', column.title));
    group.append(...[columnSettings(column.kind)].filter(Boolean));
    const actions = columnActions(column.kind);
    group.append(actions);
    body.append(group);
  }
  body.append(element('p', 'make-totals', totalsWords()));
  makeSheet.replaceChildren(handle, head, body);
}

// ---- Drawing it, keeping the scroll and the focus.

function renderMakeView() {
  const scroller = makeView.querySelector('.make-scroll');
  const kept = { top: makeView.scrollTop, left: scroller?.scrollLeft ?? 0 };
  const focused = (makeView.contains(document.activeElement) || makeSheet.contains(document.activeElement)) ? document.activeElement.dataset.focus : null;
  const phone = phoneLayout();
  const board = currentBoard();
  const top = element('div', 'make-top');
  const actions = element('div', 'make-top-actions');
  const play = element('button', 'tool make-play');
  play.type = 'button';
  play.dataset.focus = 'play';
  play.title = 'Play the film from its start on the board, with its voice and music, key Space';
  play.append(element('span', 'board-play-icon', '▶'), element('span', 'label', 'Play'));
  play.addEventListener('click', playFilm);
  actions.append(play);
  top.append(element('h2', 'make-title', variantName(board.variant) + ' · Make'), actions);
  if (phone) {
    const all = element('button', 'tool make-open-sheet', selectedRows.size ? 'Make for ' + selectedRows.size + ' selected' : 'Make all');
    all.type = 'button';
    all.dataset.focus = 'open sheet';
    all.setAttribute('aria-controls', makeSheet.id);
    all.setAttribute('aria-expanded', String(openSheet() === 'make'));
    all.addEventListener('click', function onOpenSheet() { setSheet(openSheet() === 'make' ? null : 'make'); });
    actions.append(all);
  }
  const table = element('table', 'make-table');
  if (!phone) {
    const head = element('thead');
    const row = element('tr');
    row.append(selectAllHead(), ...MAKE_COLUMNS.map(columnHead));
    head.append(row);
    table.append(head);
  }
  const body = element('tbody');
  for (const shot of boardShots()) {
    const row = element('tr', 'make-row');
    row.dataset.shot = shot.label;
    row.setAttribute('aria-current', String(shot.label === currentLabel()));
    // A motion shot has nothing to make but its voice: one cell across the picture and the clip.
    const cells = shot.kind === 'motion' ? [voiceCell(shot), motionMakeCell(shot)] : [voiceCell(shot), pictureCell(shot), clipCell(shot)];
    row.dataset.kind = shot.kind ?? 'footage';
    row.append(rowHead(shot), ...cells.map(function inCell(cell) {
      const td = element('td', 'make-td');
      if (cell.dataset.kind === 'motion') td.colSpan = 2;
      td.append(cell);
      return td;
    }));
    body.append(row);
  }
  table.append(body);
  const scroll = element('div', 'make-scroll');
  scroll.append(table);
  makeView.replaceChildren(...[top, musicCard(), castStrip(), scroll, makeFoot()].filter(Boolean));
  makeView.scrollTop = kept.top;
  scroll.scrollLeft = kept.left;
  if (phone) renderMakeSheet();
  else makeSheet.replaceChildren();
  if (focused) document.querySelector('[data-focus="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
}

// ---- Wiring.

document.addEventListener('studio:cost', function onMakeCost() {
  if (boardView === 'make') renderMakeView();
});
document.addEventListener('studio:sheet', function onMakeSheet() {
  document.body.dataset.makeSheet = String(openSheet() === 'make');
  document.querySelector('.make-open-sheet')?.setAttribute('aria-expanded', String(openSheet() === 'make'));
});
window.addEventListener('keydown', function onMakeEscape(event) {
  if (event.key !== 'Escape') return;
  if (confirming) closeMakeConfirm();
  else if (openSheet() === 'make') setSheet(null);
  else return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
PHONE.addEventListener('change', function onMakeLayout() {
  if (boardView === 'make') renderMakeView();
});

// Start the board, now that every part of it is here.
renderPlayOverlays(null);
setView(boardView);
renderBoard();
