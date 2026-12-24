// The storyboard's Make view (key M), added after board.js in a board round: cast.js's Cast, then a
// table of the board on screen, one row per shot and a column each for its picture and its clip. The
// voice-over and the music are sound.js's; Make all makes them too when they never were. Each head has
// « Make the next ones with », the model its column makes with, picked for the whole video, each with its
// price, and the Picture head How many. Each cell shows its step's state and what was made, and its
// different takes, a copy a round carries forward never twice, the chosen one ringed with the model that
// made it, and its own button to make that one thing, « Make again · $0.36 » once it is made. Every
// job is board.js's, side by side as in the shot panel's Make tab, and lands in its cell as it comes
// back. Under the table, what was spent and what is left; the step bar's Make sentence counts the same.
// A click on a picture or clip opens it large, with large.js, where it is chosen; on a row's head, that
// shot's Make tab in the shot panel.
// The title row has Shots | Film, in the same place in both. Film opens the film in the table's place
// and plays it from its start: the board's own frame and timeline, on Result, with every picture, clip,
// voice-over, music and motion graphic made so far and the subtitles; Shots or Esc brings the table
// back. At the end of the row, in both, is Make all with what is left and about what it costs, the step bar's sum: one press makes it all, for the
// rows checked or else every shot. The music, the voice-over and the pictures start at once, each clip
// as soon as its picture is made; a picture made as more than one takes waits for one to be picked.
// While it runs the button says how far it is, with Stop; once nothing is left it goes.
// On a phone the rows are cards, and Models opens a sheet of each column's Model.
// Nothing here runs without a press. Make all past this week's Atlas limit does not start, and says
// what is left of the week and what does not fit.

const MAKE_COLUMNS = [
  { kind: 'picture', title: 'Picture', hint: 'The first frame. Each clip starts from it.' },
  { kind: 'clip', title: 'Clip', hint: 'The shot moving, made from its picture.' },
];

const makeView = element('section', 'make-view');
makeView.id = 'make-view';
makeView.setAttribute('aria-label', 'Make');
centre.insertBefore(makeView, timeline);
// The rows picked by their checkbox, by label: Make all then makes only for them.
const selectedRows = new Set();
// A clip's poster in a cell, one muted video a clip, kept across renders so it loads once.
const makePosters = new Map();
// Where the table was scrolled to when the film opened, to come back to.
let tableTop = null;

// What a Picture button makes for a shot: on model, by default the one picked, or one that takes every
// image the shot sends, How many times.
function picturePrice(shot, model = modelFor(shot.label)) {
  return (GENERATED ? model?.prices[shot.label] ?? 0 : 0) * imageCount();
}

function boardShots() {
  return currentBoard().labels.map(function shotOf(label) { return BOARD.shots[label]; });
}

// The rows Make all acts on: those checked, else every shot of the board.
function scopeShots() {
  const shots = boardShots();
  const picked = shots.filter(function isSelected(shot) { return selectedRows.has(shot.label); });
  return picked.length ? picked : shots;
}

// The shots the video model makes: motion graphics play live and are rendered with the film.
function filmed(shots) {
  return shots.filter(function isFilmed(shot) { return shot.kind !== 'motion'; });
}

function sum(shots, price) {
  return shots.reduce(function add(total, shot) { return total + price(shot); }, 0);
}

// What is left before every filmed shot of shots, by default the board's, has its clip, by hasClip:
// { voiceOver, music, pictures, clips, cost, made, coming, total, motion }, voiceOver whether the board has no
// take of its voice-over yet, as one whose words changed is made again in Sound & voice, music what the
// music needs, as musicLeft says, the others lists of shots,
// including what is being made. coming lists the shots a video of the owner's is
// on its way to, which nothing makes a clip for. Pictures count only for shots with no clip, and for real
// footage whose picture another shot goes with, and a picture that waits
// for the picture of the shot it continues from counts too. Each is priced on its step's model. made
// and total count filmed shots; motion says whether any shot is motion graphics, which cost nothing
// here: they render with the film.
function leftToMake(shots = boardShots()) {
  const board = currentBoard();
  const voice = voiceOverStep(board);
  const voiceOver = voice.needed && !voice.done;
  const filmedShots = filmed(shots);
  const coming = filmedShots.filter(ownComing);
  const clips = filmedShots.filter(function needsClip(shot) { return !hasClip(shot) && !ownComing(shot); });
  const pictures = filmedShots.filter(function hasTo(shot) { return clips.includes(shot) || ((ownPlayed(shot) || ownComing(shot)) && pictureNeededBy(shot) && !chosenPicture(shot)); }).filter(function needsPicture(shot) { const step = pictureStep(shot); return ['todo', 'failed', 'making', 'waiting'].includes(step.state) || Boolean(step.follows); });
  const music = musicLeft(board);
  const cost = (voiceOver ? takeCost(board) : 0) + (music === 'make' ? musicPrice(board) : 0) + sum(pictures, picturePrice) + sum(clips, function clipCost(shot) { return clipPrice(shot); });
  return { voiceOver, music, pictures, clips, cost, made: filmedShots.length - clips.length - coming.length, coming, total: filmedShots.length, motion: filmedShots.length < shots.length };
}

// "the voice-over, the music, 1 picture and 2 clips": what is left, in words.
function leftWords(left) {
  return listWords([...(left.voiceOver ? ['the voice-over'] : []), ...(left.music === 'make' ? ['the music'] : []), ...[[left.pictures.length, 'picture'], [left.clips.length, 'clip']].filter(function some([count]) { return count; }).map(function words([count, name]) { return count + ' ' + name + (count === 1 ? '' : 's'); })]);
}

// "Spent $1.20 so far · about $2.40 left to make everything".
function totalsWords() {
  const left = leftToMake();
  const spent = (BOARD.spent ?? 0) + spentHere;
  return (spent > 0 ? 'Spent ' + money(spent) + ' so far' : 'Nothing spent yet') + ' · ' + (left.cost > 0 ? 'about ' + money(left.cost) + ' left to make everything' : 'everything is made');
}

// Whether the Make step's work is done: nothing left to make. Picking the music among its takes, and a
// new take of changed words, are asked for and do not hold it.
function makeDone() {
  const left = leftToMake();
  return !left.voiceOver && left.music !== 'make' && !left.pictures.length && !left.clips.length && !left.coming.length;
}

// The Make step's sentence in the step bar, the most useful part first: the voice-over to make again and
// the music to pick, which Make all leaves alone, then what is left, as the totals under the Make view
// and Make all count it, then, with nothing to ask for, how many shots have their clip. Once nothing is
// left, where the film is: to render, or rendered from the board as it is.
function makeSentence() {
  const left = leftToMake();
  const head = left.made + ' of ' + left.total + (left.motion ? ' filmed shots' : ' shots') + (left.made === 1 ? ' has' : ' have') + ' a clip.';
  const asks = [
    ...(voiceOverStep(currentBoard()).state === 'stale' ? ['Narrator words changed: make the voice-over again in Sound & voice.'] : []),
    ...(left.music === 'pick' ? ['Pick the music in Sound & voice.'] : []),
  ];
  const words = leftWords(left);
  if (words) return [...asks, 'Left to make: ' + words + ', about ' + money(left.cost) + '.', ...(asks.length ? [] : [head])].join(' ');
  if (left.coming.length) return [...asks, head, 'Adding your clip to shot ' + listWords(left.coming.map(function number(shot) { return String(shot.n); })) + '.'].join(' ');
  return [...asks, head, filmDone(currentBoard()) ? 'The film is rendered: check its posts in Ready to post.' : 'Check its posts in Ready to post, where the film renders.'].join(' ');
}

// ---- Make all: one press for everything left.

// The one Make all while it runs, else null: { items, picks }. items, by job key in the order they
// start, are { key, kind, label, price, state }: kind music, voice, picture or clip, label the shot's,
// or the board's variant for the music and the voice-over; state planned until it can start, started
// once its job is in the line, made when something came back, else over. picks holds the shots whose
// picture came back as more than one: their clip waits until one is picked.
let makeRun = null;
// Whether Make all was pressed past the week's Atlas limit: a line by it says why it did not start,
// while it still would not fit.
let makeAllRefused = false;

function makeItem(label, kind, price) {
  const key = jobKey(label, kind);
  return { key, kind, label, price, state: jobs.has(key) ? 'started' : 'planned' };
}

// What Make all covers: everything left for the rows checked, as leftToMake has it, but what it cannot
// make, a clip on a model whose clips are too short for its shot, one that would send a frame of real
// footage to the model, or a picture no model can draw. What
// is being made already is in it, started, so a clip can wait for its picture; the press pays only for
// the planned.
function makeAllItems() {
  const board = currentBoard();
  const left = leftToMake(scopeShots());
  return [
    ...(left.music === 'make' ? [makeItem(board.variant, 'music', musicPrice(board))] : []),
    ...(left.voiceOver && voiceShots(board).length ? [makeItem(board.variant, 'voice', takeCost(board))] : []),
    ...left.pictures.filter(function drawable(shot) { return GENERATED && Boolean(modelFor(shot.label)); }).map(function picture(shot) { return makeItem(shot.label, 'picture', picturePrice(shot)); }),
    ...left.clips.filter(function canBeMade(shot) { return clipPrice(shot) > 0 && !startsFromOwn(shot) && (!speechWaits(shot) || left.voiceOver || Boolean(takeJob(board))); }).map(function clip(shot) { return makeItem(shot.label, 'clip', clipPrice(shot)); }),
  ];
}

function planned(items) {
  return items.filter(function isPlanned(item) { return item.state === 'planned'; });
}

function itemsCost(items) {
  return items.reduce(function add(total, item) { return total + item.price; }, 0);
}

// The press: everything planned starts, or what it waits for first, all at once, with no confirm. Past
// the week's limit it does not start; with no studio on this Mac it copies one message for the agent.
function makeAll() {
  const items = makeAllItems();
  const cost = itemsCost(planned(items));
  if (!planned(items).length) return;
  if (!studioKnown()) {
    copyMakeAll(planned(items));
    return;
  }
  if (overLimit(cost)) {
    makeAllRefused = true;
    renderMakeView();
    return;
  }
  makeAllRefused = false;
  if (!atlasReady(cost)) return;
  makeRun = { items: new Map(items.map(function byKey(item) { return [item.key, item]; })), picks: new Set() };
  advanceMakeAll();
  renderBoard();
}

// Whether the voice-over being made will give the shots their lengths: a clip waits for it, to be made
// as long as its shot will be.
function lengthsComing() {
  const board = currentBoard();
  return board.followsVoice && Boolean(takeJob(board));
}

// Whether an item can start now: a picture once the picture it continues from is made and picked, a
// clip once its start image is there, no picture of its shot is being made and none waits to be picked.
function canStart(item) {
  if (item.kind === 'music' || item.kind === 'voice') return true;
  const shot = BOARD.shots[item.label];
  if (item.kind === 'picture') return !pictureWaits(shot) && !makeRun.picks.has(followedShot(shot)?.label);
  return !hasClip(shot) && !ownComing(shot) && !lengthsComing() && !speechWaits(shot) && !jobOf(item.label, 'picture') && !makeRun.picks.has(item.label) && startImageFor(shot).ready;
}

function startItem(item) {
  const board = currentBoard();
  if (item.kind === 'music') makeMusic(board, 'all');
  else if (item.kind === 'voice') makeTake(board.variant, 'all');
  else if (item.kind === 'picture') makePicture(item.label, 'all');
  else makeClip(item.label, startImageFor(BOARD.shots[item.label]).still, 'all');
}

// Whether a planned item waits for a job in the line, its own or one pressed by hand: a picture for
// the picture of the shot it continues from, a clip for its picture or the clip it continues.
function waitsOnLine(item) {
  const shot = BOARD.shots[item.label];
  if (item.kind === 'picture') return Boolean(jobOf(followedShot(shot)?.label, 'picture'));
  return item.kind === 'clip' && Boolean(lengthsComing() || (followsLine(shot) && takeJob(currentBoard())) || jobOf(item.label, 'picture') || jobOf(shotBefore(shot)?.label, 'clip'));
}

function runGoing(items) {
  return items.some(function going(item) { return item.state === 'started' ? jobs.has(item.key) : item.state === 'planned' && waitsOnLine(item); });
}

// Starts each planned item that can start, in order, so a clip that continues another follows it; one
// made by hand meanwhile is made. Once nothing of it is in the line or waited for there, and no
// picture waits to be picked, the run is over: what it could not start stays left, for the next press.
function advanceMakeAll() {
  for (const item of makeRun.items.values()) {
    if (item.state !== 'planned') continue;
    if (jobs.has(item.key)) item.state = 'started';
    else if (item.kind === 'clip' && (hasClip(BOARD.shots[item.label]) || ownComing(BOARD.shots[item.label]))) item.state = 'made';
    else if (canStart(item)) {
      startItem(item);
      item.state = jobs.has(item.key) ? 'started' : 'over';
    }
  }
  for (const item of makeRun.items.values()) {
    if (item.kind === 'clip' && item.state !== 'planned') makeRun.picks.delete(item.label);
  }
  if (!runGoing([...makeRun.items.values()]) && !makeRun.picks.size) makeRun = null;
}

// A job left the line: its item is made or over. A picture made as more than one takes holds its
// shot's clip for a pick; one picture is the clip's start image by itself.
document.addEventListener('studio:job-end', function onJobEnd(event) {
  if (!makeRun) return;
  const { job, made } = event.detail;
  const item = makeRun.items.get(job.key);
  if (item) item.state = made ? 'made' : 'over';
  if (made && job.kind === 'picture' && job.body.count > 1 && makeRun.items.get(jobKey(job.label, 'clip'))?.state === 'planned') makeRun.picks.add(job.label);
  advanceMakeAll();
});

// A picture picked for a shot whose clip waits for it: the clip starts from it.
document.addEventListener('studio:picked', function onPicked(event) {
  if (!makeRun?.picks.delete(event.detail.label)) return;
  advanceMakeAll();
  renderBoard();
});

// Stop: what Make all put in the line leaves it, what runs stops, and nothing more starts. What came
// back stays.
function stopMakeAll() {
  const items = [...makeRun.items.values()];
  makeRun = null;
  const stopping = items.map(function jobOfItem(item) { return jobs.get(item.key); }).filter(function isRun(job) { return job?.batch === 'all'; });
  for (const job of stopping) {
    job.quiet = true;
    if (job.state === 'running') job.controller.abort();
    else {
      jobs.delete(job.key);
      jobLeft(job, false);
    }
  }
  showToast('Stopped Make all.' + (items.some(function isMade(item) { return item.state === 'made'; }) ? ' Kept what was made.' : ''));
  renderBoard();
}

// "Making · 3 of 7 done"; with only picks left, "6 of 7 done · Pick a picture for shot 4".
function runWords() {
  const items = [...makeRun.items.values()];
  const done = items.filter(function isMade(item) { return item.state === 'made'; }).length + ' of ' + items.length + ' done';
  if (runGoing(items)) return 'Making · ' + done;
  const shots = [...makeRun.picks].map(function number(label) { return BOARD.shots[label].n; }).sort(function byNumber(a, b) { return a - b; });
  return done + ' · Pick a picture for ' + (shots.length === 1 ? 'shot ' : 'shots ') + listWords(shots.map(String));
}

// "$1.80 is left of this week's $10 Atlas limit, and Make all needs about $2.40: 2 clips don't fit."
// What fits is counted in the order Make all starts things; what does not, in words.
function limitWords(items) {
  const room = Math.max(0, atlasKey.week.limit - weekSpent());
  let used = 0;
  const out = items.filter(function doesNotFit(item) {
    if (used + item.price <= room + 1e-9) {
      used += item.price;
      return false;
    }
    return true;
  });
  return cents(room) + ' is left of this week\'s ' + limitText(atlasKey.week.limit) + ' Atlas limit, and Make all needs about ' + money(itemsCost(items)) + ': ' + itemsWords(out) + (out.length === 1 ? ' doesn\'t fit.' : ' don\'t fit.');
}

// "the voice-over, 3 pictures and 4 clips": Make all's items in words, as leftWords says what is left.
function itemsWords(items) {
  const of = function of(kind) { return items.filter(function isKind(item) { return item.kind === kind; }); };
  return leftWords({ voiceOver: of('voice').length > 0, music: of('music').length ? 'make' : null, pictures: of('picture'), clips: of('clip') });
}

// With no studio server this page knows of: one message for the agent with every command, in the
// order Make all would run them.
function copyMakeAll(items) {
  const board = currentBoard();
  const commands = items.map(function command(item) {
    const shot = BOARD.shots[item.label];
    if (item.kind === 'music') return 'music.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + board.variant + ' --model ' + musicModel().id + ' --count ' + musicCount;
    if (item.kind === 'voice') return 'voice.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + board.variant + ' --model ' + voiceModel().id;
    if (item.kind === 'picture') return 'generate.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + shot.variant + ' --screen ' + shot.id + ' --model ' + modelFor(shot.label).id + ' --count ' + imageCount();
    const still = startImageFor(shot).still;
    return 'clip.mjs ' + FOLDER + ' --round ' + ROUND + ' --shot ' + shot.label + ' --model ' + clipModel(shot).id + (still ? ' --still ' + still : '');
  });
  const message = [
    'Make everything left in ' + roundLabel(ROUND + '.html') + ': ' + itemsWords(items),
    '',
    'Video folder: ' + FOLDER,
    'Round: ' + ROUND + ' (' + FOLDER + '/' + ROUND + '.html)',
    '',
    'Next: use the storyboard skill, and the blockout skill for generate.mjs. Run these in order, each clip after its shot\'s picture is made and chosen, then build ' + ROUND + ' again so the studio shows them:',
    ...commands,
  ].join('\n') + '\n';
  copyToClipboard(message, 'message for your agent: the studio isn\'t set up on this Mac. Paste it into your agent');
}

// The title row's Make all: « Make all · about $0.81 », filled, while something is left that it can
// make; while it runs, how far it is, with Stop. null with nothing to make.
function makeAllPart() {
  const part = element('div', 'make-all-part');
  if (makeRun) {
    const state = element('p', 'make-all-state', runWords());
    state.setAttribute('role', 'status');
    const stop = element('button', 'text-button make-all-stop', 'Stop');
    stop.type = 'button';
    stop.dataset.focus = 'stop all';
    stop.title = 'Stop what Make all started: what came back stays';
    stop.addEventListener('click', stopMakeAll);
    part.append(state, stop);
    return part;
  }
  const items = makeAllItems();
  const open = planned(items);
  if (!open.length) return null;
  const cost = itemsCost(open);
  const button = element('button', 'tool board-main primary make-all-button');
  button.type = 'button';
  button.dataset.focus = 'make all';
  button.dataset.price = String(cost);
  button.append(element('span', 'label', selectedRows.size ? 'Make ' + selectedRows.size + ' checked' : 'Make all'), element('span', 'board-price', '· about ' + money(cost)));
  button.title = 'Make ' + itemsWords(open) + (selectedRows.size ? ', for the shots checked' : '') + '. Each clip starts as soon as its picture is made; with How many over 1, once you pick the picture';
  button.addEventListener('click', makeAll);
  part.append(button);
  return part;
}

// Under the title row, after a press of Make all past the week's limit, the line that says why it did
// not start, while it still would not fit; else null.
function makeAllLimit() {
  const open = makeRun ? [] : planned(makeAllItems());
  if (!makeAllRefused || !open.length || !overLimit(itemsCost(open))) {
    makeAllRefused = false;
    return null;
  }
  const line = element('p', 'make-all-limit', limitWords(open));
  line.setAttribute('role', 'status');
  return line;
}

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

function pictureCell(shot) {
  const step = pictureStep(shot);
  const cell = makeCell(shot, 'picture', step);
  if (shot.still === 'frame') {
    const line = element('p', 'make-line', 'Uses the app screen');
    line.title = 'No picture model draws a real app screen: it would bend it. For movement, make this a motion-graphics shot.';
    cell.append(line);
    return cell;
  }
  if (step.state === 'none') return cell;
  if ((step.state === 'blocked' && !step.waits) || step.state === 'ready') {
    cell.append(element('p', 'make-line', shot.continues ? (step.state === 'ready' ? 'Starts where shot ' + (shot.n - 1) + ' ends' : 'Needs shot ' + (shot.n - 1) + '\'s clip first') : step.line));
    return cell;
  }
  const chosen = chosenResult(shot.label);
  const pictures = picturesOf(shot);
  if (pictures.length) {
    const row = thumbRow(shot, pictures, picturesOf, 'Use this picture');
    const old = pictures[0].old;
    if (old) row.append(element('span', 'make-line', old));
    cell.append(row);
  }
  const error = errorLine(step);
  if (error) error.dataset.tone = 'error';
  cell.append(...[error, takesButton(shot, 'picture')].filter(Boolean), ...pictureCheckLine(chosen), ...useAsLookButtons(shot, chosenPicture(shot)?.file, 'make-use-look'));
  if (step.job) cell.append(progressRow(step.job));
  else if (step.waits) cell.append(element('p', 'make-line', step.line));
  else {
    const count = imageCount();
    const some = Boolean(chosenPicture(shot));
    const name = step.state === 'failed' ? 'Try again' : some ? 'Make again' : count > 1 ? 'Make ' + count : 'Make';
    const button = priceButton(name, picturePrice(shot), some ? 'quiet' : '', shot.label + ' picture', function onPicture() { makePicture(shot.label); });
    if (some && count > 1) button.title = count + ' more pictures of shot ' + shot.n;
    cell.append(button);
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

// A shot's pictures as large.js steps through them: this round's, newest first, else the one an earlier
// round made, chosen by itself while the sketch is the same.
function picturesOf(shot) {
  const chosen = chosenResult(shot.label);
  const made = labelResults(shot.label).map(function asItem(result) {
    return { id: result.file, kind: 'picture', src: result.src, name: resultName(result.file), model: result.name, chosen: result === chosen, use: function use() { pickPicture(result); } };
  });
  const old = shot.oldPicture;
  if (made.length || !old) return differentTakes(shot, 'picture', made);
  const from = roundLabel(old.round + '.html');
  return [{ id: oldPictureFile(shot), kind: 'picture', src: old.src, name: 'Picture from ' + from.toLowerCase(), model: takeOf(shot, 'picture', oldPictureFile(shot))?.model ?? '', chosen: chosenPicture(shot)?.file === oldPictureFile(shot), old: old.sameSketch ? 'Made in ' + from : 'Made from the old sketch', use: function use() { pickOldPicture(shot); } }];
}

// A shot's takes of its clip, but those of an older motion prompt.
function clipsOf(shot) {
  const played = clipToPlay(shot);
  return differentTakes(shot, 'clip', shot.clips.filter(function isFresh(clip) { return !clip.stale; }).map(function asItem(clip) {
    return { id: clip.file, kind: 'clip', src: clip.src, name: takeName(clip), model: clip.name, chosen: clip === played, earlier: fromEarlierPicture(shot, clip), use: function use() { chooseClip(shot, clip); } };
  }));
}

// The take a file is of, among those the round was built with: a later round's copy is the same take.
function takeOf(shot, kind, file) {
  return (shot.attempts?.[kind] ?? []).find(function isOf(attempt) { return attempt.files.includes(file); });
}

// Items, each take once, by the id of its newest copy: chosen when any of its copies is.
function differentTakes(shot, kind, items) {
  const byTake = new Map();
  for (const item of items) {
    const take = takeOf(shot, kind, item.id) ?? item.id;
    const seen = byTake.get(take);
    if (!seen) byTake.set(take, item);
    else if (item.chosen) byTake.set(take, { ...item, id: seen.id });
  }
  return [...byTake.values()];
}

// A cell's takes, small, with the model that made the chosen one right by it.
function thumbRow(shot, items, itemsOf, use) {
  const row = element('div', 'make-thumbs');
  for (const item of items) {
    row.append(thumbOf(shot, item, itemsOf, use));
    if (item.chosen && item.model) row.append(element('span', 'make-made-by', item.model));
  }
  return row;
}

// A small picture or clip in a cell, whole in its own shape, the chosen one ringed. A click opens it
// large, where it is chosen. A clip's is a muted video on its first frame, kept across renders so it
// loads once.
function thumbOf(shot, item, itemsOf, use) {
  const thumb = element('button', item.kind === 'clip' ? 'make-poster' : 'make-thumb');
  thumb.type = 'button';
  thumb.dataset.file = item.id;
  thumb.dataset.focus = shot.label + ' ' + item.id;
  thumb.setAttribute('aria-current', String(item.chosen));
  thumb.setAttribute('aria-haspopup', 'dialog');
  thumb.setAttribute('aria-label', item.name + ' of shot ' + shot.n + (item.chosen ? ', chosen' : '') + '. Open it large');
  thumb.title = [item.name, item.model].filter(Boolean).join(', ') + (item.chosen ? ', the chosen one' : '') + ': open it large';
  if (item.kind === 'clip') {
    thumb.dataset.earlier = String(item.earlier);
    thumb.append(posterVideo(item.src));
  }
  else {
    const image = element('img');
    image.src = item.src;
    image.alt = '';
    thumb.append(image);
  }
  thumb.addEventListener('click', function onOpen() {
    openLarge({ title: 'Shot ' + shot.n + ' · ' + (shot.beat || pretty(shot.id)), items: function items() { return itemsOf(shot); }, id: item.id, opener: thumb.dataset.focus, use });
  });
  return thumb;
}

function posterVideo(src) {
  if (!makePosters.has(src)) {
    const video = element('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = src + '#t=0.1';
    video.setAttribute('aria-hidden', 'true');
    makePosters.set(src, video);
  }
  return makePosters.get(src);
}

function clipCell(shot) {
  const step = clipStep(shot);
  const cell = makeCell(shot, 'clip', step);
  const played = clipToPlay(shot);
  const earlier = Boolean(played) && fromEarlierPicture(shot, played);
  const takes = clipsOf(shot);
  if (takes.length) {
    cell.append(thumbRow(shot, takes, clipsOf, 'Use this clip'));
  }
  if (earlier) cell.append(earlierPictureNote(shot, played, 'make-line make-earlier'));
  cell.append(...[cameraLine(shot)].filter(Boolean), ...clipNotes(shot, played, 'make-line'));
  const error = errorLine(step);
  if (error) error.dataset.tone = 'error';
  cell.append(...[error, takesButton(shot, 'clip')].filter(Boolean));
  if (step.job) {
    cell.append(progressRow(step.job));
    return cell;
  }
  const footage = ownPart(shot);
  cell.dataset.own = shot.label;
  if (footage.alone) {
    cell.append(...footage.parts);
    return cell;
  }
  const start = startImageFor(shot);
  const ends = matchEndLine(shot);
  if (ends) cell.append(element('p', 'make-line board-match-end', ends));
  if (start.own) cell.append(element('p', 'make-line', start.text));
  if (!start.ready && !start.own) {
    const fromClip = shot.continues || builtJoin(shot).type === 'match';
    const waits = makeRun?.items.get(jobKey(shot.label, 'clip'))?.state === 'planned';
    const line = waits ? 'Make all starts it once ' + (fromClip ? 'shot ' + (shot.n - 1) + '\'s clip' : 'its picture') + ' is made' : fromClip ? start.text.replace(/:.*$/, '') : 'Choose a picture first';
    cell.append(element('p', 'make-line', line), ...footage.parts);
    return cell;
  }
  // Make all made more than one picture: a pick starts the clip.
  if (makeRun?.picks.has(shot.label)) {
    cell.append(element('p', 'make-line make-pick-line', 'Pick a picture to make its clip'), ...footage.parts);
    return cell;
  }
  if (speechWaits(shot)) {
    cell.append(element('p', 'make-line make-voice-line', makeRun?.items.get(jobKey(shot.label, 'clip'))?.state === 'planned' ? 'Make all starts it once the voice is made' : speechWaits(shot)), ...footage.parts);
    return cell;
  }
  const model = clipModel(shot);
  const seconds = shot.clipSeconds[model.id];
  const name = step.state === 'failed' ? 'Try again' : played ? 'Make again' : 'Make clip';
  const button = priceButton(name, clipPrice(shot, model), played ? 'quiet' : '', shot.label + ' clip', function onClip() { const now = startImageFor(shot); makeClip(shot.label, now.still, null, Boolean(now.own)); });
  button.title = model.name + (seconds ? ', a ' + seconds + ' s clip' : '');
  button.disabled = !seconds;
  cell.append(...[unsaidLine(shot)].filter(Boolean), button, doubtLine(function thisShot() { return [shot]; }));
  if (!seconds) cell.append(element('p', 'make-line', model.name + '\'s clips are too short for this shot. Pick another model.'));
  cell.append(...footage.parts);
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

// What a column's buttons do not say in its head: who has no approved look yet, once for the Picture
// column, as their pictures are made all the same.
function columnActions(kind) {
  if (kind !== 'picture') return null;
  const missing = new Map(scopeShots().flatMap(missingLooks).map(function byId(person) { return [person.id, person]; }));
  if (!missing.size) return null;
  const box = element('div', 'make-actions');
  box.append(looksLine([...missing.values()], 'make-done make-looks-line'));
  return box;
}

// What a column costs on a model, for its option in the Model: the shots Make all would make it for,
// else one of every shot in the column.
function columnPrice(kind, model) {
  const left = leftToMake(scopeShots());
  if (kind === 'picture') {
    const shots = left.pictures.length ? left.pictures : scopeShots().filter(function drawsPicture(shot) { return shot.kind !== 'motion' && shot.still !== 'frame' && !shot.continues && !ownPlayed(shot); });
    return sum(shots, function price(shot) { return picturePrice(shot, model); });
  }
  const ofKind = function ofKind(shot) { return Boolean(shot.onCamera) === (kind === 'speaking'); };
  const waiting = left.clips.filter(ofKind);
  return sum(waiting.length ? waiting : filmed(scopeShots()).filter(function isModels(shot) { return ofKind(shot) && !ownPlayed(shot); }), function price(shot) { return clipPrice(shot, model); });
}

// A column head's settings: the Model, each with what the column's Make costs on it, and for the
// pictures How many, which the Picture column's buttons price.
function columnSettings(kind) {
  if (kind === 'picture' && !GENERATED) return null;
  const settings = element('div', 'make-settings');
  // The shots where someone speaks on camera are made on a model of their own, picked once for all of them.
  const shots = kind === 'clip' ? filmed(boardShots()) : [];
  const speaking = shots.filter(function speaks(shot) { return shot.onCamera; }).length;
  if (!speaking || speaking < shots.length) settings.append(setting('Make the next ones with', stepModelPicker(kind, function price(model) { return columnPrice(kind, model); })));
  if (speaking) settings.append(setting(speaking < shots.length ? 'Speaking shots with' : 'Make the next ones with', stepModelPicker('speaking', function price(model) { return columnPrice('speaking', model); })));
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
  head.append(element('h3', '', column.title), element('p', 'make-hint', column.hint), ...[columnSettings(column.kind), columnActions(column.kind)].filter(Boolean));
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

// The foot: the rows checked with Clear, and the totals.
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
    picked.append(element('span', '', selectedRows.size + ' checked · '), clear);
    foot.append(picked);
  }
  const totals = element('p', 'make-totals', totalsWords());
  totals.id = 'make-totals';
  foot.append(totals);
  return foot;
}

// ---- On a phone, where the table has no heads: Models at the top opens a sheet of each column's
// Model, and How many pictures.

const makeSheet = element('aside', 'panel make-sheet');
makeSheet.id = 'make-sheet';
makeSheet.setAttribute('role', 'dialog');
makeSheet.setAttribute('aria-label', 'Models');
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
  head.append(element('h2', '', 'Models'), close);
  const body = element('div', 'make-sheet-body');
  for (const column of MAKE_COLUMNS) {
    const group = element('section', 'make-sheet-group');
    group.dataset.column = column.kind;
    group.append(element('h3', '', column.title), ...[columnSettings(column.kind), columnActions(column.kind)].filter(Boolean));
    body.append(group);
  }
  body.append(element('p', 'make-totals', totalsWords()));
  makeSheet.replaceChildren(handle, head, body);
}

// ---- Drawing it, keeping the scroll and the focus.

// The two parts of the view beside its title, the open one marked: Shots, the table, and Film, which
// opens the film in the table's place and plays it from its start. A press on the open one does nothing.
function makeTabs() {
  const tabs = element('div', 'segmented make-tabs');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Show');
  for (const [name, film, title, open] of [
    ['Shots', false, 'Each shot\'s picture and clip, key Esc from the film', function toShots() { showMakeFilm(false); }],
    ['Film', true, 'Play the film here from its start, with everything made so far, its voice and music, key Space', playFilm],
  ]) {
    const tab = element('button', '', name);
    tab.type = 'button';
    tab.title = title;
    tab.dataset.focus = 'tab ' + name;
    tab.setAttribute('aria-pressed', String(makeFilm === film));
    tab.addEventListener('click', function onTab() { if (makeFilm !== film) open(); });
    tabs.append(tab);
  }
  return tabs;
}

function renderMakeView() {
  const scroller = makeView.querySelector('.make-scroll');
  // The table's scroll is read before the film takes its place, which scrolls it to the top.
  if (makeFilm && tableTop === null) tableTop = makeView.scrollTop;
  document.body.dataset.makeFilm = String(makeFilm);
  const kept ={ top: makeFilm ? 0 : tableTop ?? makeView.scrollTop, left: scroller?.scrollLeft ?? 0 };
  if (!makeFilm) tableTop = null;
  const focused = (makeView.contains(document.activeElement) || makeSheet.contains(document.activeElement)) ? document.activeElement.dataset.focus : null;
  const phone = phoneLayout();
  const board = currentBoard();
  const [wide, tall] = sizeOf(boardShots()[0].label, 'image');
  makeView.dataset.tall = String(tall > wide);
  const top = element('div', 'make-top');
  const actions = element('div', 'make-top-actions');
  const all = makeAllPart();
  if (all) actions.append(all);
  top.append(element('h2', 'make-title', variantName(board.variant)), makeTabs());
  if (phone) {
    const models = element('button', 'tool quiet make-open-sheet', 'Models');
    models.type = 'button';
    models.dataset.focus = 'open sheet';
    models.title = 'Each column\'s Model, and How many pictures';
    models.setAttribute('aria-controls', makeSheet.id);
    models.setAttribute('aria-expanded', String(openSheet() === 'make'));
    models.addEventListener('click', function onOpenSheet() { setSheet(openSheet() === 'make' ? null : 'make'); });
    top.append(models);
  }
  // A phone's step bar has no room for the week: it says it here.
  // Make all makes the missing pictures first, so a shot that only lacks its picture is no doubt.
  const clipsNext = function clipsNext() { return makeAllItems().filter(function isClip(item) { return item.kind === 'clip' && item.state === 'planned'; }).map(function shotOf(item) { return BOARD.shots[item.label]; }); };
  const doubts = all && doubtLine(clipsNext);
  top.append(...[all && !makeRun ? unsaidAll(clipsNext()) : null, all && actions, doubts, makeAllLimit(), phone ? spendLineFor([]) : null].filter(Boolean));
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
    // A motion shot has nothing to make: one cell across the picture and the clip.
    const cells = shot.kind === 'motion' ? [motionMakeCell(shot)] : [pictureCell(shot), clipCell(shot)];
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
  makeView.replaceChildren(...[top, castStrip(), scroll, makeFoot()].filter(Boolean));
  makeView.scrollTop = kept.top;
  scroll.scrollLeft = kept.left;
  if (phone) renderMakeSheet();
  else makeSheet.replaceChildren();
  if (focused) document.querySelector('[data-focus="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
  refreshLarge();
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
  if (event.key !== 'Escape' || openSheet() !== 'make') return;
  setSheet(null);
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
