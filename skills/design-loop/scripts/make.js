// The storyboard's Make view (key M), added after board.js in a board round: music.js's card for the
// film's music first, then cast.js's Cast, then a table of the board on screen, one row per shot and a
// column each for its voice, its picture and its clip, so many can be made at once instead of shot by
// shot. Each cell shows its step's state and what was made, and a picture or clip cell its own Make
// button with its price; the Picture and Clip heads have Make all for what is missing, or for the rows
// selected, and Cancel all for what it started. The Voice head makes one take of every line, the
// voice-over, and each voice cell plays its shot's line of it. Every job is board.js's, side by side
// as in the shot panel's Make tab, and lands in its cell as it comes back. Under the table, what was
// spent and what is left; the step bar's Make sentence counts the same. A click on a row's head opens
// that shot's Make tab in the shot panel. On a phone the rows are cards and Make all opens a sheet.
// Nothing here runs without a press: a batch over $1 asks first.

// The three ways to make a column of pictures or clips at once: { id, column, one, many, open(shot),
// price(shot), command(shot), none(shots) }. open says whether the shot misses it and can start it now:
// not made, not being made, and for a clip, with what it starts from.
const MAKE_ALL = [
  {
    id: 'picture',
    column: 'picture',
    one: 'picture',
    many: 'pictures',
    open: function pictureOpen(shot) { return ['todo', 'failed'].includes(pictureStep(shot).state); },
    price: picturePrice,
    command: function pictureCommand(shot) { return 'generate.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + shot.variant + ' --screen ' + shot.id + ' --model ' + modelFor(shot.label).id + ' --count ' + imageCount(); },
    none: function pictureNone(shots) {
      return shots.map(pictureStep).some(function waits(step) { return step.waits; }) ? 'The others wait for the shot they continue from.' : 'Every shot has its picture.';
    },
  },
  ...['draft', 'final'].map(function clipAction(pass) {
    return {
      id: pass,
      column: 'clip',
      pass,
      one: pass === 'draft' ? 'preview' : 'final',
      many: pass === 'draft' ? 'previews' : 'finals',
      open: function clipOpen(shot) { return shot.kind !== 'motion' && !jobOf(shot.label, 'clip') && Boolean(shot.clipSeconds[pass]) && startImageFor(shot).ready && !hasClip(shot, pass); },
      price: function clipPrice(shot) { return clipCost(shot, pass); },
      command: function clipCommand(shot) { const still = startImageFor(shot).still; return 'clip.mjs ' + FOLDER + ' --round ' + ROUND + ' --shot ' + shot.label + ' --pass ' + pass + (still ? ' --still ' + still : ''); },
      none: function clipNone(shots) { return filmed(shots).some(function waits(shot) { return !hasClip(shot, pass) && !startImageFor(shot).ready; }) ? 'The others need a picture chosen first.' : 'Every shot has its ' + (pass === 'draft' ? 'preview.' : 'final.'); },
    };
  }),
];
const MAKE_COLUMNS = [
  { kind: 'voice', title: 'Voice', hint: 'The narrator reads every line in one take.' },
  { kind: 'picture', title: 'Picture', hint: 'The first frame. Each clip starts from it.' },
  { kind: 'clip', title: 'Clip', hint: 'The shot moving: a quick preview, then the final.' },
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

// Whether the shot has a clip of the pass from its motion prompt and its chosen picture as they are. A
// final is all a preview would be for, so it counts for both.
function hasClip(shot, pass) {
  return shot.clips.some(function isMade(clip) { return !clip.stale && !fromEarlierPicture(shot, clip) && (clip.pass === pass || clip.pass === 'final'); });
}

function clipCost(shot, pass) {
  return shot.clipSeconds[pass] ? clipRate(passModel(shot, pass), shot) * shot.clipSeconds[pass] : 0;
}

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

// What is left before every filmed shot has its final clip: { voiceOver, music, pictures, finals, cost,
// made, total, motion }, voiceOver whether the board needs a take of its voice-over, music what the
// music needs, as musicLeft says, the others lists of shots, including what is being made. Pictures
// count only for shots with no final. made and total count filmed shots; motion says whether any shot
// is motion graphics.
function leftToMake() {
  const board = currentBoard();
  const shots = boardShots();
  const voiceOver = shots.some(function needsVoice(shot) { const step = voiceStep(shot); return step.needed && (!step.done || step.state === 'stale'); });
  const clips = filmed(shots);
  const finals = clips.filter(function needsFinal(shot) { return !hasClip(shot, 'final'); });
  const pictures = finals.filter(function needsPicture(shot) { return ['todo', 'failed', 'making', 'waiting'].includes(pictureStep(shot).state); });
  const music = musicLeft(board);
  const cost = (voiceOver ? takeCost(board) : 0) + (music === 'make' ? musicPrice(board) : 0) + sum(pictures, picturePrice) + sum(finals, function finalCost(shot) { return clipCost(shot, 'final'); });
  return { voiceOver, music, pictures, finals, cost, made: clips.length - finals.length, total: clips.length, motion: clips.length < shots.length };
}

// "Spent $1.20 so far · about $2.40 left to make everything".
function totalsWords() {
  const left = leftToMake();
  const spent = (BOARD.spent ?? 0) + spentHere;
  return (spent > 0 ? 'Spent ' + money(spent) + ' so far' : 'Nothing spent yet') + ' · ' + (left.cost > 0 ? 'about ' + money(left.cost) + ' left to make everything' : 'everything is made');
}

// The Make step's sentence in the step bar: how many shots have their final clip, then what is left,
// as the totals under the Make view count it, and the music to pick when it has takes and none chosen.
function makeSentence() {
  const left = leftToMake();
  const head = left.made + ' of ' + left.total + (left.motion ? ' filmed shots' : ' shots') + ' have a final clip.';
  const pick = left.music === 'pick' ? ' Pick the music.' : '';
  const parts = [...(left.voiceOver ? ['the voice-over'] : []), ...(left.music === 'make' ? ['the music'] : []), ...[[left.pictures.length, 'picture'], [left.finals.length, 'final clip']].filter(function some([count]) { return count; }).map(function words([count, name]) { return count + ' ' + name + (count === 1 ? '' : 's'); })];
  if (!parts.length) return head + pick + ' Export when you are ready.';
  return head + ' Left to make: ' + listWords(parts) + ', about ' + money(left.cost) + '.' + pick + ' Then export.';
}

// What the export confirm adds about the shots with no final clip yet, by number, and the music when
// none is chosen, or nothing.
function exportGaps() {
  const missing = leftToMake().finals.map(function number(shot) { return shot.n; });
  const clips = !missing.length ? ''
    : missing.length === 1 ? ' Shot ' + missing[0] + ' has no final clip yet: it exports with its start frame and prompts.'
      : ' Shots ' + listWords(missing.map(String)) + ' have no final clip yet: they export with their start frame and prompts.';
  return clips + (playedBed() ? '' : ' No music chosen: the film exports with the voice only.');
}

// ---- Making at once.

function openShots(action) {
  return scopeShots().filter(action.open);
}

function batchJobs(action) {
  return [...jobs.values()].filter(function isBatch(job) { return job.batch === action.id; });
}

// "Make finals for 4 shots · $1.44", "Make all voices · $0.11", or with rows selected "Make finals
// for 3 selected · $1.08".
function makeAllWords(action, shots) {
  const some = selectedRows.size > 0 ? shots.length + ' selected' : shots.length + (shots.length === 1 ? ' shot' : ' shots');
  return (action.all && !selectedRows.size ? action.all : 'Make ' + action.many + ' for ' + some);
}

// "Make 4 previews", "Make 10 pictures": what a batch makes, for its confirm.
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
    else makeClip(shot.label, action.pass, startImageFor(shot).still, action.id);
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

// The confirm for a batch over $1: "Make 4 finals for $1.44?".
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
  const go = element('button', 'button primary', overLimit(total) ? 'Make anyway' : 'Make ' + batchThings(action, shots));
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

// The clip the animatic plays, as a small poster marked P or F; a click plays it in place, muted.
function posterOf(shot, clip, earlier = false) {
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
  poster.dataset.pass = clip.pass;
  poster.dataset.earlier = String(earlier);
  poster.dataset.focus = shot.label + ' poster';
  poster.title = 'Play the ' + passName(clip.pass).toLowerCase() + ' here: ' + clip.name + ', ' + clip.seconds + ' s';
  poster.setAttribute('aria-label', passName(clip.pass) + ' clip of shot ' + shot.n + ', ' + clip.seconds + ' seconds. Play it');
  const mark = element('span', 'make-pass', clip.pass === 'final' ? 'F' : 'P');
  mark.setAttribute('aria-hidden', 'true');
  poster.append(video, mark);
  poster.addEventListener('click', function onPoster() {
    if (video.paused) video.play().catch(function cannotPlay() {});
    else video.pause();
  });
  return poster;
}

function clipCell(shot) {
  const step = clipStep(shot);
  const cell = makeCell(shot, 'clip', step);
  const played = clipToPlay(shot);
  const earlier = Boolean(played) && fromEarlierPicture(shot, played);
  if (played) cell.append(posterOf(shot, played, earlier));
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
  const choice = element('div', 'make-choice');
  for (const pass of ['draft', 'final']) {
    const seconds = shot.clipSeconds[pass];
    const look = hasClip(shot, pass) ? 'quiet' : earlier && pass === 'draft' ? 'primary' : '';
    const button = priceButton(step.state === 'failed' && step.pass === pass ? 'Try again' : passName(pass), clipCost(shot, pass), look, shot.label + ' ' + pass, function onClip() { makeClip(shot.label, pass, startImageFor(shot).still); });
    button.dataset.pass = pass;
    button.title = (pass === 'draft' ? 'A quick, cheap clip to judge the motion' : 'The clip the edit uses') + ': ' + passModel(shot, pass).name + (seconds ? ', a ' + seconds + ' s clip' : ', whose clips are too short for the shot');
    button.disabled = !seconds;
    choice.append(button);
  }
  cell.append(choice);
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
    // The preview and the final often say the same, such as "The others need a picture chosen first.": once.
    const done = !shots.length && !running.length ? action.none(scopeShots()) : null;
    if (done && ![...box.querySelectorAll('.make-done')].some(function same(line) { return line.textContent === done; })) box.append(element('p', 'make-done', done));
  }
  // Who has no approved look yet, once for the column: their pictures are made all the same.
  if (kind === 'picture') {
    const missing = new Map(scopeShots().flatMap(missingLooks).map(function byId(person) { return [person.id, person]; }));
    if (missing.size) box.append(looksLine([...missing.values()], 'make-done make-looks-line'));
  }
  return box;
}

// The picture model and How many, which the Picture column's buttons price.
function pictureSettings() {
  if (!GENERATED) return null;
  const settings = element('div', 'make-settings');
  const model = element('select', 'make-model');
  model.dataset.focus = 'model';
  model.setAttribute('aria-label', 'Picture model');
  for (const item of GENERATED.models) {
    const option = element('option', '', item.name);
    option.value = item.id;
    option.selected = item.id === modelChoice(pickedModel).id;
    model.append(option);
  }
  model.addEventListener('change', function onModel() { pickModel(model.value); });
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
  settings.append(setting('Model', model), setting('How many', count));
  return settings;
}

function columnHead(column) {
  const head = element('th', 'make-head');
  head.scope = 'col';
  head.dataset.column = column.kind;
  head.append(element('h3', '', column.title), element('p', 'make-hint', column.hint));
  if (column.kind === 'picture') head.append(...[pictureSettings()].filter(Boolean));
  head.append(columnActions(column.kind));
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
    if (column.kind === 'picture') group.append(...[pictureSettings()].filter(Boolean));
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
  top.append(element('h2', 'make-title', variantName(board.variant) + ' · Make'));
  if (phone) {
    const all = element('button', 'tool make-open-sheet', selectedRows.size ? 'Make for ' + selectedRows.size + ' selected' : 'Make all');
    all.type = 'button';
    all.dataset.focus = 'open sheet';
    all.setAttribute('aria-controls', makeSheet.id);
    all.setAttribute('aria-expanded', String(openSheet() === 'make'));
    all.addEventListener('click', function onOpenSheet() { setSheet(openSheet() === 'make' ? null : 'make'); });
    top.append(all);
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
