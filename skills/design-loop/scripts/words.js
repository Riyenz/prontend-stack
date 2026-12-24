// The words of a storyboard's script, changed where they are read: a line, how it is said and a shot's
// headline, in the script's table (beats.js) and under Sound & voice's lines (sound.js, voices.js). Added
// after draft.js. A click or a tap on the words edits them in place, as ready.js's captions: Enter or a
// click away saves, Esc puts them back. Under the open words: whether they fit the shot, and past the
// script what else they change. Every line has its own ▶, which plays its take, else its free draft.
//
// The studio server writes a change into the round's board file and keeps what it said (words.mjs),
// builds the round again and makes the draft voice (words-build.mjs). The page shows the new words at
// once, with nothing recorded for them, and asks every WORDS_POLL_MS until both are done: what that
// build made of the words then goes into the open page, or the page reloads into it when the shots now
// last other lengths. Nothing here costs money. With no studio the change becomes a note.

const WORDS_POLL_MS = 1500;
// The words being edited, { key, label, k, what, box, before }: what 'line', 'said', how the voice says
// it, or 'headline'; k the line's place in its shot; before the text as it was.
let wordsOpen = null;
// By key, the words on their way to the studio, and those it could not save, { ctx, text, error }.
const wordsPending = new Map();
const wordsUnsaved = new Map();
// The changes as the server lists them (words.mjs's wordsShown), and the time of the newest.
let wordEdits = [];
let wordsTime = BOARD.words?.at ?? 0;
let wordsTimer = 0;
// Saves go one after another, so an undo never passes the change before it.
let wordsSaving = Promise.resolve();

const flatWords = function flatWords(text) { return String(text ?? '').replace(/\s+/g, ' ').trim(); };
const wordsKey = function wordsKey(label, k, what) { return [label, k, what].join(' '); };

// The newest change is not in this page's own data yet.
function wordsMoved() {
  return wordsTime > (BOARD.words?.at ?? 0);
}

function wordsBusy() {
  return Boolean(wordsOpen) || wordsPending.size > 0 || wordsUnsaved.size > 0;
}

// Before anything is sent: the open words are saved, and whether all of them are.
async function wordsSettled() {
  closeWords(true);
  await wordsSaving;
  if (wordsUnsaved.size) showToast('Some words are not saved yet. Try again or put them back first.');
  return !wordsUnsaved.size;
}

// ---- The words on the page.

// A narrator's line, or line of a shot whose speakers are named: ▶, the words, how they are said when that
// differs, and what is under them. play false leaves ▶ to the row around it.
function lineWords(shot, line, { play = true } = {}) {
  const says = line ?? shot;
  const kind = line ? lineKind(shot, line) : 'vo';
  const k = line?.k ?? 0;
  const text = makePromptText(shot.label, kind, says.vo, 'Shot ' + shot.n + (line ? ' · ' + line.name + '\'s line' : '\'s narrator line'));
  const words = element('div', 'words-body');
  words.append(text);
  if (says.spoken && says.spoken !== says.vo) words.append(saidWords(shot, line, says.spoken));
  if (BOARD.stage === 'concepts') return words;
  makeEditable(text, { shot, k, what: 'line' });
  words.append(wordsUnder(shot, k, 'line'));
  if (!play) return words;
  const row = element('div', 'words-line');
  row.append(linePlay(shot, line), words);
  return row;
}

// How the voice says a line, where the brief's Say list or the line's own say changes it.
function saidWords(shot, line, spoken) {
  const said = element('p', 'beats-said', 'Said as: ');
  said.title = 'How the voice reads the line. The script and the captions keep the words as written';
  const text = element('span', 'words-said', spoken);
  text.setAttribute('aria-label', 'How the line of shot ' + shot.n + ' is said');
  said.append(text);
  if (BOARD.stage !== 'concepts') makeEditable(text, { shot, k: line?.k ?? 0, what: 'said' });
  return said;
}

// A shot's headline, box its words with the accent marked.
function headlineWords(shot, box) {
  if (BOARD.stage === 'concepts') return box;
  const words = element('div', 'words-body');
  box.setAttribute('aria-label', 'Shot ' + shot.n + '\'s headline');
  makeEditable(box, { shot, k: 0, what: 'headline' });
  words.append(box, wordsUnder(shot, 0, 'headline'));
  return words;
}

function shotLocked(shot) {
  return shot.approved || shotNotes(shot.label, 'approve').length > 0;
}

function makeEditable(box, { shot, k, what }) {
  const ctx = { key: wordsKey(shot.label, k, what), label: shot.label, k, what, box };
  box.dataset.words = what;
  if (shotLocked(shot)) {
    box.addEventListener('click', function onLocked() { if (getSelection()?.isCollapsed) sayLocked(shot); });
    return;
  }
  box.contentEditable = 'plaintext-only';
  if (box.contentEditable !== 'plaintext-only') box.contentEditable = 'true';
  box.spellcheck = true;
  box.enterKeyHint = 'done';
  box.setAttribute('role', 'textbox');
  box.setAttribute('aria-multiline', 'false');
  box.removeAttribute('aria-readonly');
  const typed = wordsUnsaved.get(ctx.key)?.text ?? wordsPending.get(ctx.key);
  if (typed !== undefined) box.textContent = typed;
  box.addEventListener('focus', function onOpen() { openWords(ctx); });
  box.addEventListener('blur', function onLeave() {
    // Another window in front is not a click away.
    if (wordsOpen?.box === box && document.activeElement !== box) closeWords(true);
  });
  box.addEventListener('input', renderOpenWords);
  box.addEventListener('keydown', function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeWords(false);
    }
    else if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      // ⌘↵ goes on to Send, which waits for the save.
      if (!event.metaKey && !event.ctrlKey) event.stopPropagation();
      closeWords(true);
    }
  });
}

function sayLocked(shot) {
  if (shot.approved && shotNotes(shot.label, 'unlock').length) showToast('Shot ' + shot.n + ' is locked until the next round. A note on it goes with your next Send.');
  else {
    showToast('Shot ' + shot.n + ' is locked. Unlock it to change its words, or leave a note.', { label: 'Unlock', run: function onUnlock() {
      toggleApprove(shot.label);
      renderBoard();
      if (shot.approved) showToast('Unlock is in the notes. Shot ' + shot.n + ' opens in the next round.');
    } });
  }
}

// ---- Open, and closed again.

function openWords(ctx) {
  if (wordsOpen?.box === ctx.box) return;
  wordsOpen = { ...ctx, before: flatWords(ctx.box.textContent) };
  ctx.box.dataset.editing = 'true';
  if (playing) stopPlaying();
  renderOpenWords();
}

function typedWords() {
  return flatWords(wordsOpen.box.textContent);
}

function closeWords(keep) {
  if (!wordsOpen) return;
  const ctx = wordsOpen;
  const text = typedWords();
  wordsOpen = null;
  delete ctx.box.dataset.editing;
  if (document.activeElement === ctx.box) {
    ctx.box.blur();
    lineButton(ctx)?.focus({ preventScroll: true });
  }
  const empty = !text && ctx.what !== 'said';
  if (!keep || empty) {
    wordsUnsaved.delete(ctx.key);
    ctx.box.textContent = ctx.before;
  }
  if (keep && empty) showToast('A line needs some words, so it is back as it was. To take it out, leave a note.');
  else if (keep && (text !== ctx.before || wordsUnsaved.has(ctx.key))) saveWords(ctx, text);
  renderWords();
  followPendingRound();
}

function lineButton({ box }) {
  return (box.closest('.sound-line') ?? box.closest('.words-line'))?.querySelector('.words-play:not(:disabled)');
}

// The page is drawn again once the focus has landed, a press under way has ended, as its button would go,
// and the board has stopped playing.
let pressing = false;
let renderTimer = 0;
addEventListener('pointerdown', function onDown() { pressing = true; }, true);
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, function onUp() { pressing = false; }, true);

function renderWords() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(function onRest() {
    if (pressing || playing) {
      renderTimer = setTimeout(renderWords, 100);
      return;
    }
    renderBoard();
    renderSendButtons();
  });
}

// Whether a view holds the open words, so it is not drawn again under them; its other lines are.
function wordsHeld(view) {
  if (!wordsOpen || !view.contains(wordsOpen.box)) return false;
  const { box } = wordsOpen;
  const isOther = function isOther(row) { return !row.contains(box); };
  if (view === scriptView) for (const group of [...view.querySelectorAll('.beats-shot')].filter(isOther)) group.replaceWith(beatRow(BOARD.shots[group.dataset.shot]));
  else {
    const board = currentBoard();
    const fresh = [...(board.speakers ? sceneLines(board) : voiceLines(board)).children];
    [...box.closest('.music-line').children].forEach(function swap(row, index) { if (isOther(row)) row.replaceWith(fresh[index]); });
  }
  renderPlays();
  return true;
}

// ---- Under the words.

function wordsUnder(shot, k, what) {
  const under = element('div', 'words-under');
  under.dataset.words = wordsKey(shot.label, k, what);
  under.append(...savedWords(shot, k, what));
  return under;
}

function wordsButton(name, run) {
  const button = element('button', 'text-button', name);
  button.type = 'button';
  // The open words keep the focus until the press does its work.
  button.addEventListener('mousedown', function onHold(event) { event.preventDefault(); });
  button.addEventListener('click', run);
  return button;
}

function wordsRow(className, ...parts) {
  const row = element('p', className);
  row.append(...parts);
  return row;
}

// Words that could not be saved; or, once changed, what they said before with Undo, and that the draft
// voice is on its way.
function savedWords(shot, k, what) {
  const lost = [what, ...(what === 'line' ? ['said'] : [])].map(function lostOf(each) { return wordsUnsaved.get(wordsKey(shot.label, k, each)); }).filter(Boolean);
  if (lost.length) {
    return lost.map(function rowOf({ ctx, text, error }) {
      const row = wordsRow('words-lost', 'Not saved. ' + error + ' ', wordsButton('Try again', function onAgain() { saveWords(ctx, text); renderWords(); }), wordsButton('Put back', function onBack() { wordsUnsaved.delete(ctx.key); renderWords(); followPendingRound(); }));
      row.setAttribute('role', 'alert');
      return row;
    });
  }
  const edit = wordEdits.find(function isIt(each) { return each.round === ROUND && each.label === shot.label && each.k === k && each.what === what; });
  if (!edit?.before) return [];
  const { before, now } = edit;
  const was = what === 'headline' ? 'Was “' + before.super + '”' : before.vo !== now.vo ? 'Was “' + before.vo + '”' : 'Was said as “' + before.spoken + '”';
  const says = shot.lines?.[k] ?? shot;
  const making = what === 'line' && draftBeingMade(boardOf(shot.variant)) && !(says.voice ?? says.draft);
  return [...(making ? [element('p', 'words-making', 'Making the draft voice…')] : []), ...(shotLocked(shot) ? [] : [wordsRow('words-was', was + ' ', wordsButton('Undo', function onUndo() { undoWordsOf(edit); }))])];
}

// While words are open: whether the line fits, what else a change touches, a note in their place, and
// how the line is said.
function renderOpenWords() {
  if (!wordsOpen) return;
  const { label, k, what, box, before } = wordsOpen;
  const shot = BOARD.shots[label];
  const text = typedWords();
  const under = box.closest('.words-body').querySelector('.words-under');
  const parts = [];
  // In the script's table it stands in for the cell's own, which words.css hides meanwhile.
  if (what === 'line') parts.push(typedFit(shot, k, text));
  if (what === 'said') parts.push(element('p', 'words-hint', 'Write it the way it sounds. Leave it empty to read the line as written.'));
  const touched = what === 'said' ? [] : alsoChanges(shot, what);
  if (touched.length) parts.push(element('p', 'words-hint', 'Also changes ' + new Intl.ListFormat('en').format(touched) + '. Nothing is made again until you say so.'));
  const line = shot.lines?.[k];
  const tools = element('div', 'words-tools');
  if (box.closest('.beats-cell') && what !== 'said') {
    tools.append(wordsButton('Leave a note instead', function onNote() {
      closeWords(text !== before);
      openPromptNote({ label, kind: what === 'headline' ? 'headline' : line ? lineKind(shot, line) : 'vo', quote: '', pin: null });
    }));
  }
  if (what === 'line' && !box.parentElement.querySelector('.words-said')) {
    tools.append(wordsButton('Change how it is said', function onSaid() {
      const said = saidWords(shot, line, text === before ? (line ?? shot).spoken || text : text);
      box.after(said);
      said.querySelector('.words-said').focus();
    }));
  }
  if (tools.childElementCount) parts.push(tools);
  under.replaceChildren(...parts);
  const play = (box.closest('.sound-line') ?? box.closest('.words-line'))?.querySelector('.words-play');
  if (play) playState(play);
}

// The shot's fit with the typed words, by the check the script has: at the usual pace. A shot that follows
// its voice lasts as long as its line, so it is held against the length planned for it.
function typedFit(shot, k, text) {
  const all = shot.lines ? shot.lines.map(function textOf(line) { return line.k === k ? text : line.vo; }).join(' ') : text;
  if (all === shot.vo) return fitBar(shot);
  const follows = boardOf(shot.variant).followsVoice;
  const duration = follows ? shot.written ?? shot.duration : shot.duration;
  const fit = fitBar({ ...shot, duration, ...timeOf(all, duration) });
  const { voSeconds, over } = timeOf(all, duration);
  if (follows) fit.querySelector('.board-meter').textContent = 'About ' + boardSeconds(voSeconds) + '. ' + (over > 0 ? 'The shot gets ' + boardSeconds(over) + ' longer than the ' + boardSeconds(duration) + ' planned.' : 'Fits the ' + boardSeconds(duration) + ' planned.');
  return fit;
}

// How long words take to say, as board.mjs's timeShots reckons it with nothing recorded.
function timeOf(text, duration) {
  const words = flatWords(text).split(' ').filter(function isWord(word) { return /[\p{L}\p{N}]/u.test(word); }).length;
  const voSeconds = Math.round(words / BOARD.pace * 10) / 10;
  return { words, voSeconds, measured: false, over: Math.max(0, Math.round((voSeconds - duration) * 10) / 10), meter: words + (words === 1 ? ' word' : ' words') };
}

// Past the script, what is already made or drawn from the words.
function alsoChanges(shot, what) {
  if (BOARD.stage === 'script') return [];
  const board = boardOf(shot.variant);
  return [
    ...(what === 'line' && playedTake(board) && !shot.speech?.leftOut ? ['the voice-over'] : []),
    ...(what === 'line' && speakingClip(shot) ? ['this shot\'s clip'] : []),
    ...(what === 'line' && board.subtitles?.on ? ['the subtitles'] : []),
    ...(shot.composition ? ['this shot\'s motion graphics'] : []),
    ...(board.film?.renders?.final ? ['the finished film'] : []),
  ];
}

// ---- ▶ on each line.

const playLines = new WeakMap();

// What is recorded for a line now: its take, else its draft.
function lineSound(shot, k) {
  const says = shot.lines?.[k] ?? shot;
  return says.voice ?? clipSound(shot, says) ?? says.draft ?? null;
}

function linePlay(shot, line) {
  const play = element('button', 'icon-button board-round words-play');
  play.type = 'button';
  play.dataset.focus = shot.label + ' line' + (line ? ' ' + line.k : '');
  playLines.set(play, { shot, k: line?.k ?? 0 });
  play.addEventListener('click', function onPlay() {
    const sound = lineSound(shot, line?.k ?? 0);
    if (sound) toggleVoice(sound.src);
    else speak(line ? { ...shot, lines: [line] } : shot);
  });
  playState(play);
  return play;
}

// Disabled while its words are typed or saved, or their draft is made: what is recorded says others.
function playState(play) {
  const { shot, k } = playLines.get(play);
  const line = shot.lines?.[k];
  const sound = lineSound(shot, k);
  const sounding = Boolean(sound && voiceSounds(sound.src));
  const making = !sound && draftBeingMade(boardOf(shot.variant));
  const isTyped = ['line', 'said'].some(function isChanged(what) {
    const key = wordsKey(shot.label, k, what);
    return wordsPending.has(key) || wordsUnsaved.has(key) || (wordsOpen?.key === key && typedWords() !== wordsOpen.before);
  });
  play.textContent = sounding ? '❚❚' : '▶';
  play.disabled = making || isTyped;
  play.title = making ? 'The draft voice is being made' : isTyped ? 'Save the words to hear them' : '';
  play.setAttribute('aria-label', (sounding ? 'Pause ' : 'Play ') + (line ? line.name + '\'s line in shot ' + shot.n : 'the line of shot ' + shot.n));
}

function renderPlays() {
  for (const play of document.querySelectorAll('.words-play')) playState(play);
}
for (const type of ['play', 'pause', 'ended']) voAudio.addEventListener(type, renderPlays);

// ---- Saving.

function sendWords(ask) {
  const sent = wordsSaving.then(function onTurn() { return askStudioJson('/words', { round: ROUND, ...ask }); });
  wordsSaving = sent.catch(function noAnswer() {});
  return sent;
}

function saveWords(ctx, text) {
  const { key, label, k, what } = ctx;
  const shot = BOARD.shots[label];
  wordsUnsaved.delete(key);
  if (!studioKnown()) {
    wordsAsNote(ctx, text);
    return;
  }
  // The old words are not to be heard while the new ones are on their way.
  const sound = what === 'headline' ? null : lineSound(shot, k);
  if (sound && voiceSounds(sound.src)) stopVoice();
  wordsPending.set(key, text);
  const saved = sendWords({ variant: shot.variant, shot: shot.id, k, what, text, before: what === 'headline' ? shot.super : (shot.lines?.[k] ?? shot).vo }).then(function onSaved(answer) {
    wordsPending.delete(key);
    if (!answer || answer.error) wordsUnsaved.set(key, { ctx, text, error: answer?.error ?? 'The studio didn\'t answer.' });
    else if (answer.round !== ROUND) showToast('Saved in ' + roundLabel(answer.round + '.html') + ', the newest round.', { label: 'Open it', run: function onNewest() { goToRound(answer.round + '.html'); } });
    else takeWords(answer);
    renderWords();
    followPendingRound();
  });
  wordsSaving = saved;
}

async function undoWordsOf(edit) {
  stopVoice();
  const answer = await sendWords({ undo: edit.id });
  if (!answer || answer.error) showToast(answer?.error ?? 'The studio didn\'t answer, so nothing changed.');
  else takeWords(answer);
  renderWords();
}

// With no studio to write it, the change is a note on those words.
function wordsAsNote({ label, k, what }, text) {
  const shot = BOARD.shots[label];
  const line = shot.lines?.[k];
  const ask = what === 'said' ? (text ? 'Say this line as: “' + text + '”' : 'Say this line as it is written.') : 'Change it to: “' + text + '”';
  notes.pins.push({ label, device: 'image', ...WHOLE_SCREEN, prompt: what === 'headline' ? 'headline' : line ? lineKind(shot, line) : 'vo', text: ask, sent: false });
  saveNotes();
  showToast('The studio isn\'t set up on this Mac, so your change is a note. Send it to your agent.');
}

// ---- What the studio made of it.

// An answer of the server's: its list of changes, shown at once, then what the round's build made of
// them. One from before the newest change here is let go.
function takeWords(answer) {
  if (answer.round !== ROUND || answer.at < wordsTime) return;
  wordsTime = answer.at;
  wordEdits = answer.edits;
  if (!wordsMoved()) return;
  for (const edit of wordEdits) if (edit.round === ROUND && edit.at > (BOARD.words?.at ?? 0)) applyWords(edit);
  clearTimeout(wordsTimer);
  // A job's result goes into the page as it is, and the board plays on: both end first.
  if (answer.board && !playing && !boardBusy()) landWords(answer.board);
  else {
    draftVoice = 'making';
    wordsTimer = setTimeout(askWords, WORDS_POLL_MS);
  }
}

async function askWords() {
  clearTimeout(wordsTimer);
  if (!studioKnown()) return;
  const answer = await askStudioJson('/words', { round: ROUND });
  if (answer && !answer.error) takeWords(answer);
  else if (wordsMoved()) wordsTimer = setTimeout(askWords, WORDS_POLL_MS * 3);
  renderWords();
}

// The new words in the page until the round is built with them: nothing recorded says them, and only
// their own speaker's voice is out of date.
function applyWords({ label, k, what, now }) {
  const shot = BOARD.shots[label];
  if (!shot) return;
  if (what === 'headline') {
    Object.assign(shot, now);
    return;
  }
  const says = shot.lines?.[k] ?? shot;
  if (says.vo === now.vo && says.spoken === now.spoken) return;
  const board = boardOf(shot.variant);
  const again = says.spoken !== now.spoken;
  Object.assign(says, now, again ? { voice: null, draft: null } : {});
  if (shot.lines) Object.assign(shot, { vo: shot.lines.map(function voOf(line) { return line.vo; }).join(' '), spoken: shot.lines.map(function spokenOf(line) { return line.spoken; }).join(' ') });
  if (again) {
    // A shot that follows its voice gets the length its line needs.
    Object.assign(shot, { voice: null, draft: null, ...timeOf(shot.vo, board.followsVoice ? Infinity : shot.duration) });
    clipOutOfWords(shot);
    const played = playedTake(board);
    // A line its clip says is not in the voice-over.
    if (!shot.speech?.leftOut) {
      if (played) played.stale = true;
      const speaker = board.speakers?.find(function isIt(each) { return each.id === says.speaker; });
      if (speaker && !speaker.needs) speaker.needs = 'words';
    }
  }
  for (const track of [board.subtitles, board.draftSubtitles]) if (track) track.chunks = track.chunks.filter(function isElsewhere(chunk) { return chunk.end <= shot.in || chunk.start >= shot.out; });
}

// The round as built with the words and their draft voice, into the open page. When shots last other
// lengths now, the page reloads into it as after a new take, and until then has the voice alone.
function landWords(made) {
  const moved = Object.entries(made.shots).some(function isMoved([label, shot]) { return BOARD.shots[label] && BOARD.shots[label].duration !== shot.duration; });
  for (const [label, shot] of Object.entries(made.shots)) {
    if (!BOARD.shots[label]) continue;
    const { vo, spoken, lines, voice, draft } = shot;
    Object.assign(BOARD.shots[label], moved ? { vo, spoken, voice, draft, ...(lines ? { lines } : {}) } : shot);
  }
  if (!moved) for (const board of BOARD.boards) Object.assign(board, made.boards[board.variant]);
  BOARD.words = { at: made.at };
  draftVoice = 'off';
  if (moved) lengthsChanged = true;
  followLengths();
}

// ---- What the agent is told.

function unsentWords() {
  return wordEdits.filter(function isUnsent(edit) { return edit.unsent; });
}

// The agent is being sent every change up to now.
function tellWords() {
  for (const edit of wordEdits) Object.assign(edit, { unsent: false, told: edit.now });
  sendWords({ told: wordsTime });
}

// The section of a message with the words changed since the last one, line by line, and where the old
// ones still show. Approve script lists every change of the round.
function wordLines(picked) {
  const all = Boolean(picked.pick?.script);
  const edits = all ? wordEdits.filter(function isHere(edit) { return edit.round === ROUND || edit.unsent; }) : picked.words ?? [];
  const lines = edits.flatMap(function linesOf(edit) {
    const shot = BOARD.shots[edit.label];
    if (!shot) return [];
    const { label, k, what, now, round } = edit;
    const from = all ? edit.was : edit.told ?? edit.was;
    const line = shot.lines?.[k];
    const name = what === 'headline' ? 'headline' : noteTarget(line ? lineKind(shot, line) : 'vo', shot).name;
    const changes = what === 'headline' ? [[name, from.super, now.super]] : [[name, from.vo, now.vo], ...(from.spoken !== now.spoken && (from.spoken !== from.vo || now.spoken !== now.vo) ? [[name + ', said as', from.spoken, now.spoken]] : [])];
    const changed = changes.filter(function isChanged([, old, next]) { return old !== next; });
    if (!changed.length) return [];
    const still = oldWordsShown(shot, what, what === 'headline' ? from.super : from.vo, what === 'headline' ? now.super : now.vo);
    return [
      ...changed.map(function rowOf([place, old, next]) { return '- Shot ' + shot.n + ', id ' + shot.id + ', ' + place + ': “' + old + '” → “' + next + '”'; }),
      '  In ' + FOLDER + '/' + round + '/' + splitLabel(label).name + '.board.json.' + (still.length ? ' Look at: ' + still.join('; ') + '.' : ''),
    ];
  });
  if (!lines.length) return [];
  return ['', '## Words the user changed in the studio', '', ...lines, '', 'They are in the board file already. Keep each word for word in the next round, and change what else shows the old words: headlines, captions, motion graphics, and the brief. The subtitles follow the voice by themselves. Make no voice, picture or clip again until the user presses its button.'];
}

// Where words that are gone from a line or headline still show: other text of the board that has one, and
// the shot's composition.
function oldWordsShown(shot, what, old, now) {
  const wordsIn = function wordsIn(text) { return flatWords(text).toLowerCase().match(/[\p{L}\p{N}$€£.'’-]*[\p{L}\p{N}]/gu) ?? []; };
  const kept = new Set(wordsIn(now));
  const gone = new Set(wordsIn(old).filter(function isGone(word) { return !kept.has(word) && (word.length > 3 || /\d/.test(word)); }));
  const places = boardOf(shot.variant).labels.flatMap(function textsOf(label) {
    const other = BOARD.shots[label];
    return [['headline', other.super], ['caption', other.caption], ['line', other.vo]].filter(function isOther([field, text]) {
      return text && !(other === shot && field === (what === 'headline' ? 'headline' : 'line')) && wordsIn(text).some(function isOld(word) { return gone.has(word); });
    }).map(function nameOf([field, text]) { return 'shot ' + other.n + '\'s ' + field + ' “' + flatWords(text) + '”'; });
  });
  return [...places, ...(shot.composition ? ['its motion graphics, ' + shot.composition.file] : [])];
}

document.addEventListener('studio:server', askWords);
setTimeout(askWords);
