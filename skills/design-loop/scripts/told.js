// How the whole video is told, in a storyboard board, added after words.js: a voice-over, UGC or a drama. The Idea
// step shows the three beside the ideas, or above a video the user likes, with one chosen already: what brief.md says,
// or what fits. Touching nothing is an answer: Use idea sends the choice with the pick. Later, the Script view says it
// beside its title, and Change shows what a new choice does to what is made before it is kept. The studio's told-as.mjs
// keeps it, and storyboard/scripts/told.mjs and told-plan.mjs have the rules. BOARD.told is { as, by, guess, before,
// written, needs, plans }: as null in a video that does not say, written the kind the round was written for, needs why its
// script does not suit the kind now, and plans what each other kind would do.
//
// It also holds what a line says of who says it, in the Script view, and the word before money is spent on a clip in
// which someone in the picture has the line and nobody says it.

const TOLD_KINDS = [
  { id: 'voice-over', name: 'Voice-over', line: 'A narrator speaks over the pictures. Nobody’s lips move.', a: 'a voice-over' },
  { id: 'ugc', name: 'UGC', line: 'One person talks to the camera, like a post from a phone.', a: 'UGC' },
  { id: 'drama', name: 'Drama', line: 'People talk to each other, each in their own voice.', a: 'a drama' },
];
const inIdeas = ROUND === 'concepts';
let told = BOARD.told ?? { as: null, guess: 'voice-over', before: null, written: null, needs: null, plans: null };
// The last choice on its way to the studio, one at a time in the order they were pressed.
let toldSaving = Promise.resolve();
let toldWaiting = 0;

const toldKind = function toldKind(id) { return TOLD_KINDS.find(function isKind(kind) { return kind.id === id; }); };
const toldNow = function toldNow() { return told.as ?? told.guess; };

// Asks the studio's told-as.mjs. Resolves to { told }, or { trouble } when it could not.
async function askTold(body) {
  let answer = null;
  const ended = await runInStudio('/told', { round: ROUND, ...body }, { signal: new AbortController().signal, onEvent: function onEvent(event) { if (event.type === 'done') answer = event.told; } });
  return ended || !answer ? { trouble: ended ?? { text: 'The studio did not answer.' } } : { told: answer };
}

function tellTrouble(trouble) {
  showToast(trouble.trouble === 'none' ? 'The studio isn\'t running on this Mac. Your choice goes to your agent with the next message.' : 'Could not keep that: ' + keyFree(trouble.text ?? '').split('\n')[0]);
}

// The three as radio buttons, in a fieldset: name keeps two of them on one page apart. Each says what it is; over the
// ideas, which need the room, only the chosen one does, under them (renderToldIdea).
function toldCards(name, title, chosen, onChoose) {
  const set = element('fieldset', 'told-set');
  set.append(element('legend', 'told-title', title));
  const cards = element('div', 'told-cards');
  for (const kind of TOLD_KINDS) {
    const card = element('label', 'told-card');
    const input = element('input');
    input.type = 'radio';
    input.name = name;
    input.value = kind.id;
    input.checked = kind.id === chosen;
    input.dataset.focus = name + ' ' + kind.id;
    input.addEventListener('change', function onKind() { onChoose(kind.id); });
    card.title = kind.line;
    card.append(input, element('span', 'told-name', kind.name), element('span', 'told-line', kind.line));
    cards.append(card);
  }
  set.append(cards);
  return set;
}

// ---- The Idea step.

const toldIdea = element('section', 'told-idea');
let toldDrawn = '';
// On a phone the ideas need the height, so the choice is a button in the line of what to do now, which opens the same
// three in a sheet (told.css).
const toldSheet = element('dialog', 'told-dialog');
toldSheet.setAttribute('aria-label', 'How it is told');
toldSheet.addEventListener('click', function onBack(event) { if (event.target === toldSheet) toldSheet.close(); });
const toldOpen = element('button', 'told-open phone-only');
toldOpen.type = 'button';
toldOpen.innerHTML = '<span></span><svg class="icon caret" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6.5 8 10l3.5-3.5"/></svg>';
toldOpen.addEventListener('click', function onOpen() { toldSheet.showModal(); });

function renderToldIdea() {
  if (!inIdeas) return;
  const later = isOlderRound();
  const state = JSON.stringify([toldNow(), told.written, told.guess, later, boardView === 'reel']);
  if (state === toldDrawn) return;
  toldDrawn = state;
  const place = [toldIdea, toldSheet].find(function holds(each) { return each.contains(document.activeElement); });
  const focused = place ? document.activeElement.dataset.focus : null;
  toldOpen.hidden = later;
  toldIdea.dataset.later = String(later);
  if (later) {
    toldIdea.replaceChildren(element('p', 'told-note', 'This video is told as ' + toldKind(toldNow()).a + '. You can change it in ' + placeName(newestRound(), true) + ', in Script.'));
    toldIdea.hidden = !told.as;
    return;
  }
  const other = !BOARD.reelOnly && boardView !== 'reel' && toldNow() !== (told.written ?? told.guess);
  const note = function note() {
    const line = element('p', 'told-note', other ? 'These ideas were written as ' + toldKind(told.written ?? told.guess).a + '. Your agent adapts the one you use.' : '');
    line.setAttribute('role', 'status');
    return line;
  };
  const what = element('p', 'told-what', toldKind(toldNow()).line);
  what.setAttribute('role', 'status');
  toldIdea.replaceChildren(toldCards('told', 'How is it told?', toldNow(), chooseTold), what, note());
  toldOpen.firstChild.textContent = toldKind(toldNow()).name;
  toldOpen.setAttribute('aria-label', 'How is it told? ' + toldKind(toldNow()).name);
  const done = element('button', 'button primary', 'Done');
  done.type = 'button';
  done.addEventListener('click', function onDone() { toldSheet.close(); });
  const effects = element('div', 'told-effects');
  if (other) effects.append(note());
  const actions = element('div', 'told-actions');
  actions.append(done);
  toldSheet.replaceChildren(toldCards('told-sheet', 'How is it told?', toldNow(), chooseTold), effects, actions);
  if (focused) place.querySelector('[data-focus="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
}

// Kept at once, so another page, or an agent that is building, has it too. With no studio it stays here and goes with
// the message.
function chooseTold(kind) {
  const before = told;
  told = { ...told, as: kind, by: 'user' };
  renderToldIdea();
  keepIdeaTold({ as: kind }, before);
}

function keepIdeaTold(body, before) {
  toldWaiting++;
  toldSaving = toldSaving.then(async function save() {
    const { told: kept, trouble } = await askTold(body);
    toldWaiting--;
    if (toldWaiting) return;
    if (kept) told = kept;
    else {
      if (trouble.trouble !== 'none') told = before;
      if (!body.pick) tellTrouble(trouble);
    }
    renderToldIdea();
  });
}

// An idea is used, or three are asked for, with the kind that stands there: it is the user's from now on.
function useTold() {
  if (!inIdeas || isOlderRound() || told.by === 'user' || told.by === 'pick') return;
  const before = told;
  told = { ...told, as: toldNow(), by: 'pick' };
  keepIdeaTold({ as: told.as, pick: true }, before);
}

// Under « Use idea B? ».
function toldAsk() {
  if (!inIdeas || isOlderRound()) return '';
  return ' It is told as ' + toldKind(toldNow()).a + (toldNow() === (told.written ?? told.guess) ? '.' : ', so your agent adapts the idea to it.');
}

// ---- What the agent is sent.

// A change the script does not suit yet: it goes with the next message as a change of its own, once.
function unsentTold() {
  return !inIdeas && told.as && told.as !== told.written && told.needs && notes.told !== told.as ? told.as : null;
}

function toldLines(picked) {
  const as = inIdeas ? toldNow() : told.as;
  if (!as || (inIdeas && (!picked.pick || isOlderRound())) || (!inIdeas && as === told.written)) return [];
  const lines = ['Told as: ' + as + (told.by === 'user' ? ', the user\'s own choice' : '')];
  if (inIdeas) return as === (told.written ?? told.guess) ? lines : [...lines, 'The ideas were written as ' + toldKind(told.written ?? told.guess).a + '. Adapt the picked idea to ' + toldKind(as).a + ' in the script round. Make no new ideas first.'];
  return [...lines, 'It was ' + (told.written ? toldKind(told.written).a : 'not said') + ' when you wrote this round, and brief.md has it already. ' + (told.needs ? told.needs + ' Change the script for it in the next round, and keep what is made and still fits.' : 'Write what comes next for it.')];
}

// ---- The Script view: how it is told, and changing it.

function toldHead() {
  if (inIdeas) return null;
  const row = element('p', 'told-head');
  row.append(element('span', '', told.as ? 'Told as ' + toldKind(told.as).a : 'How is it told?'));
  const change = element('button', 'text-button', told.as ? 'Change' : 'Choose');
  change.type = 'button';
  change.dataset.focus = 'told change';
  change.setAttribute('aria-label', told.as ? 'Change how the video is told' : 'Choose how the video is told');
  change.addEventListener('click', openTold);
  row.append(change);
  if (told.before && told.as !== told.written) {
    const undo = element('button', 'text-button', 'Undo');
    undo.type = 'button';
    undo.dataset.focus = 'told undo';
    undo.title = told.before.as ? 'Back to ' + toldKind(told.before.as).a : 'Back to how it was before you chose';
    undo.addEventListener('click', function onUndo() { saveTold({ undo: true }); });
    row.append(undo);
  }
  return row;
}

const toldDialog = document.createElement('dialog');
toldDialog.className = 'told-dialog';
toldDialog.setAttribute('aria-label', 'How the video is told');
toldDialog.addEventListener('click', function onBack(event) { if (event.target === toldDialog) toldDialog.close(); });
toldDialog.addEventListener('close', function onClose() {
  document.querySelector('[data-focus="told change"]')?.focus({ preventScroll: true });
  followPendingRound();
});
document.body.append(toldDialog);
let toldPicked = null;

async function openTold() {
  toldPicked = told.as;
  renderToldDialog();
  toldDialog.showModal();
  // Another page may have made or set something since this one was built.
  const { told: now } = await askTold({ look: true });
  if (!now || !toldDialog.open) return;
  told = now;
  renderToldDialog();
}

function renderToldDialog() {
  const focused = toldDialog.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  const effects = element('div', 'told-effects');
  effects.setAttribute('role', 'status');
  const changes = toldPicked && toldPicked !== told.as;
  if (changes) effects.append(...toldEffects(toldPicked));
  const actions = element('div', 'told-actions');
  const save = element('button', 'button primary', toldPicked && (changes || !told.as) ? (told.as ? 'Change to ' : 'Tell it as ') + toldKind(toldPicked).a : 'Change');
  save.type = 'button';
  save.disabled = !changes || boardBusy();
  save.dataset.focus = 'told save';
  save.title = boardBusy() ? 'Something is being made. Wait for it, then change this' : '';
  save.addEventListener('click', function onSave() { saveTold({ as: toldPicked }); });
  const cancel = element('button', 'button', 'Cancel');
  cancel.type = 'button';
  cancel.dataset.focus = 'told cancel';
  cancel.addEventListener('click', function onCancel() { toldDialog.close(); });
  actions.append(save, cancel);
  toldDialog.replaceChildren(toldCards('told-change', 'How is this video told?', toldPicked, function onPick(kind) {
    toldPicked = kind;
    renderToldDialog();
  }), effects, actions);
  if (focused) toldDialog.querySelector('[data-focus="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
}

function shotsWords(shots, one, more) {
  return (shots.length === 1 ? 'Shot ' : 'Shots ') + listWords(shots.map(function numberOf(shot) { return String(shot.n); })) + ' ' + (shots.length === 1 ? one : more);
}

// What the kind would do, a line each: what stays first, then what does not and about what it costs.
function toldEffects(kind) {
  const plan = told.plans?.[kind];
  if (!plan) return [];
  const row = function row(text, tone) {
    const line = element('p', 'told-effect', text);
    if (tone) line.dataset.tone = tone;
    return line;
  };
  const clips = Object.values(BOARD.shots).filter(function isMade(shot) { return shot.clipChosen; }).length - plan.out.length;
  const voices = BOARD.boards.some(function hasVoice(board) { return board.take || board.speakers?.some(function hasTake(speaker) { return speaker.take; }); });
  const made = [GENERATED?.results.length ? 'pictures' : null, BOARD.music?.takes?.length ? 'music' : null, voices && !plan.voices.length ? 'voices' : null, clips > 0 ? clips + (clips === 1 ? ' clip' : ' clips') : null].filter(Boolean);
  const voiceCost = plan.voices.reduce(function sum(total, voice) { return total + voice.cost; }, 0);
  return [
    made.length ? row('Stays as it is: your ' + listWords(made) + '.') : null,
    plan.on.length ? row(shotsWords(plan.on, 'is said on camera.', 'are said on camera.')) : null,
    plan.off.length ? row(shotsWords(plan.off, 'gets a voice over the picture.', 'get a voice over the picture.')) : null,
    plan.own.length ? row(shotsWords(plan.own, 'stays as it was set by hand.', 'stay as they were set by hand.')) : null,
    plan.back.length ? row(shotsWords(plan.back, 'plays the clip made for this before.', 'play the clips made for this before.')) : null,
    plan.out.length ? row((plan.out.length === 1 ? 'The clip of shot ' : 'The clips of shots ') + listWords(plan.out.map(function numberOf(shot) { return String(shot.n); })) + (plan.out.length === 1 ? ' no longer fits. A new one costs' : ' no longer fit. New ones cost') + ' about ' + money(plan.cost) + '. The old ' + (plan.out.length === 1 ? 'one stays' : 'ones stay') + ' in the list.', 'warn') : null,
    plan.voices.length ? row(listWords(plan.voices.map(function nameOf(voice) { return voice.name; })) + ' gets more lines to read, about ' + money(voiceCost) + '.', 'warn') : null,
    plan.script ? row(plan.script + ' Your agent changes the script for it in the next round.') : null,
    row('Nothing is made or paid for until you press Make.'),
  ].filter(Boolean);
}

async function saveTold(body) {
  if (toldDialog.open) toldDialog.close();
  if (!studioKnown()) {
    showToast('The studio isn\'t set up on this Mac: ask your agent to run told-as.mjs ' + FOLDER + ' --round ' + ROUND + (body.undo ? ' --undo' : ' --as ' + body.as));
    return;
  }
  stopPlaying();
  cameraKeeping = 'told';
  renderBoard();
  const { told: now, trouble } = await askTold(body);
  cameraKeeping = null;
  if (now) {
    told = now;
    lengthsChanged = true;
  }
  else tellTrouble(trouble);
  renderBoard();
  followLengths();
}

// ---- Who says a line, under it in the Script view, with the switch for it.

function saidWhere(shot, line) {
  if (inIdeas || !shot.vo) return null;
  const id = line?.speaker ?? shot.speakable?.[0]?.id;
  const on = Boolean(shot.onCamera) && shot.onCamera.id === id;
  const row = element('p', 'said-where');
  row.dataset.onCamera = String(on);
  row.append(element('span', '', on ? cameraName(shot) + ' says it on camera' : 'Plays over the picture'));
  if (!shot.speakable?.some(function isIt(person) { return person.id === id; }) || (shot.realScreen && !on)) return row;
  const button = element('button', 'text-button', 'Change');
  button.type = 'button';
  button.disabled = cameraKeeping !== null || boardBusy();
  button.dataset.focus = shot.label + ' said ' + (line?.k ?? 0);
  const what = on ? 'Play it over the picture' : 'Have it said on camera';
  button.title = what;
  button.setAttribute('aria-label', 'Shot ' + shot.n + ': ' + what.toLowerCase());
  button.addEventListener('click', function onChange(event) {
    event.stopPropagation();
    keepCamera(shot, on ? false : shot.speakable.length === 1 ? true : id);
  });
  row.append(button);
  return row;
}

// ---- Before a clip is paid for.

const unsaidNames = function unsaidNames(shot) { return listWords(shot.unsaid.map(function nameOf(person) { return person.name; })); };

// "Mara has this line, but does not say it on camera.", with the switch; null when nothing is left unsaid.
function unsaidLine(shot) {
  if (!shot.unsaid?.length) return null;
  const box = element('div', 'unsaid');
  const line = element('p', '', shot.unsaid.length > 1 ? unsaidNames(shot) + ' have lines here, but nobody says one on camera.' : unsaidNames(shot) + ' has this line, but does not say it on camera.');
  line.setAttribute('role', 'status');
  const actions = element('div', 'unsaid-actions');
  actions.append(...[cameraSetting(shot), keepOff([shot])].filter(Boolean));
  box.append(line, actions);
  return box;
}

function keepOff(shots) {
  const off = element('button', 'text-button', 'Keep it off');
  off.type = 'button';
  off.disabled = cameraKeeping !== null || boardBusy();
  off.dataset.focus = shots[0].label + ' keep off' + (shots.length > 1 ? ' all' : '');
  off.title = 'The voice plays over the picture, and this is not said again';
  off.addEventListener('click', function onOff() { keepCameras(Object.fromEntries(shots.map(function pick(shot) { return [shot.label, false]; }))); });
  return off;
}

// The same beside Make all, for the shots it would make: one line for those with one person, who are all turned on at once,
// and one for each shot where the user says who.
function unsaidAll(shots) {
  const open = shots.filter(function isOpen(shot) { return shot.unsaid?.length; });
  if (!open.length) return null;
  const single = open.filter(function isOne(shot) { return shot.unsaid.length === 1; });
  const box = element('div', 'unsaid-all');
  if (single.length === 1) box.append(numbered(unsaidLine(single[0]), single[0]));
  else if (single.length) {
    const row = element('div', 'unsaid');
    const names = [...new Set(single.map(unsaidNames))];
    const line = element('p', '', shotsWords(single, '', '').trim() + ': ' + listWords(names) + (names.length === 1 ? ' has' : ' have') + ' the lines, but ' + (names.length === 1 ? 'does' : 'do') + ' not say them on camera.');
    line.setAttribute('role', 'status');
    const on = element('button', 'tool board-speaks', 'Say them on camera');
    on.type = 'button';
    on.disabled = cameraKeeping !== null || boardBusy();
    on.dataset.focus = 'unsaid all on';
    on.addEventListener('click', function onAll() { keepCameras(Object.fromEntries(single.map(function pick(shot) { return [shot.label, shot.unsaid[0].id]; }))); });
    const actions = element('div', 'unsaid-actions');
    const off = keepOff(single);
    off.textContent = 'Keep them off';
    actions.append(on, off);
    row.append(line, actions);
    box.append(row);
  }
  for (const shot of open.filter(function isMore(shot) { return shot.unsaid.length > 1; })) box.append(numbered(unsaidLine(shot), shot));
  return box;
}

function numbered(row, shot) {
  row.querySelector('p').prepend('Shot ' + shot.n + ': ');
  for (const button of row.querySelectorAll('[data-focus]')) button.dataset.focus = 'all ' + button.dataset.focus;
  return row;
}

// ---- Wiring.

if (inIdeas) {
  // At the top of the left panel, where it takes no height from the ideas. With no ideas yet there is no panel, so it
  // stands over the video the user likes.
  if (BOARD.reelOnly) document.querySelector('.variant-strip').before(toldIdea);
  else document.querySelector('.review-panel .panel-scroll').prepend(toldIdea);
  document.getElementById('step-now').after(toldOpen);
  document.body.append(toldSheet);
  for (const event of ['studio:show', 'studio:server', 'studio:pick']) document.addEventListener(event, renderToldIdea);
  renderToldIdea();
  // Chosen on the phone, seen on the Mac.
  document.addEventListener('visibilitychange', async function onBack() {
    if (document.visibilityState !== 'visible' || toldWaiting || !studioKnown()) return;
    const { told: now } = await askTold({ look: true });
    if (!now || toldWaiting) return;
    told = now;
    renderToldIdea();
  });
}
