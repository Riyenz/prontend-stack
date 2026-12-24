// The storyboard's Sound & voice view (key J), added after music.js once the script is approved: the
// voice-over in its card, then music.js's card for the film's music, both made before any frame is
// drawn, so the Board plays as the film will sound. The only place either is made again; Make all makes
// one that was never made. The voice-over is one take of every narrator line, cut per shot: its card has
// each line to play and to note, the takes with the one the film plays ringed, the Model, and Make with
// its price. The timeline stays under the cards, so Play is the voice and the music together, and key N
// a note at that moment. Nothing here costs money without a press.
// On a board whose shots follow the voice (followsVoice), a new take changes every shot's length: the
// studio builds the round again, and the page reloads into it once nothing sounds, runs or is written.

const soundView = element('section', 'sound-view');
soundView.id = 'sound-view';
soundView.setAttribute('aria-label', 'Sound & voice');
centre.insertBefore(soundView, timeline);
for (const type of ['play', 'pause', 'ended']) {
  voAudio.addEventListener(type, function onVoiceSounds() {
    if (boardView === 'sound') renderSoundView();
    if (type !== 'play') followLengths();
  });
}

// ---- Where the sound stands.

// The voice-over of a board as a step: made while its take says the board's words, all of them.
function voiceOverStep(board) {
  if (!voiceShots(board).length) return stepOf('none', { line: 'No shot has a narrator line.' });
  if (!askedShots(board).length) return stepOf('none', { done: true, line: 'Every line is said in its clip, so there is no voice-over to make.' });
  if (board.speakers) return voicesStep(board);
  const played = playedTake(board);
  const job = jobStep({ label: board.variant }, 'voice', Boolean(played));
  if (job) return job;
  if (!played) return stepOf('todo');
  if (played.fault) return stepOf('fault', { line: played.fault });
  return played.stale ? stepOf('stale', { done: true, line: 'Some words changed since this take. Make it again to hear them.' }) : stepOf('made', { done: true });
}

// What the film still sounds without, in words: 'sound', 'voice-over' or 'music'; null with nothing left.
function soundGap() {
  const board = currentBoard();
  const voice = voiceOverStep(board);
  const noVoice = voice.needed && (!voice.done || voice.state === 'stale');
  const noMusic = musicLeft(board) !== null;
  return noVoice && noMusic ? 'sound' : noVoice ? 'voice-over' : noMusic ? 'music' : null;
}

// The step bar's sentence while this view is open on a round past the sound: what to do here, then, once
// both are made, that the board plays with them. A phone cuts it to a line, so it starts with the point.
function soundSentence() {
  const board = currentBoard();
  const voice = voiceOverStep(board);
  const music = musicLeft(board);
  const makeVoice = voice.needed && !voice.done;
  if (voice.state === 'fault') return 'Make ' + (board.speakers ? voicesWords(board, speakersToMake(board)) : 'the voice-over') + ' again: part of it is missing.' + (music ? ' Then ' + music + ' the music.' : '');
  if (board.speakers && (makeVoice || voice.state === 'stale')) return 'Make ' + voicesWords(board, speakersToMake(board)) + (music ? (music === 'pick' ? ' and pick' : ' and') + ' the music' : '') + ', then play the board.';
  if (makeVoice && music) return (music === 'pick' ? 'Make the voice-over and pick the music' : 'Make the voice-over and music') + ', then play the board with them.';
  if (makeVoice) return 'Make the voice-over, then play the board with it.';
  if (voice.state === 'stale') return 'Make the voice-over again: some of its words changed.' + (music ? ' Then ' + music + ' the music.' : '');
  if (music) return (music === 'pick' ? 'Pick' : 'Make') + ' the music, then play the board with it.';
  const sounds = [...(voice.needed ? ['voice-over'] : []), ...(playedBed() ? ['music'] : [])];
  if (!sounds.length) return 'Nothing to make here: the script has no narrator line and no music.';
  return 'The board now plays with the ' + sounds.join(' and ') + '.';
}

function soundMaking() {
  const board = currentBoard();
  return Boolean(takeJob(board) || musicJob(board));
}

// The timeline's word on the shots' lengths while no take says them: null once one does.
function timingPill(board) {
  if (BOARD.stage === 'concepts' || !askedShots(board).length) return null;
  const played = playedTake(board);
  if (played && !played.stale) return null;
  const draft = !played && draftPlays(board);
  const pill = element('span', 'board-pill board-timing', filmWarnings(board).length ? 'Voice not finished' : played ? 'Older words in the voice-over' : !draft ? 'Estimated timing' : board.followsVoice ? 'Draft timing' : 'Draft voice');
  pill.title = filmWarnings(board).length ? filmWarnings(board).join(' ') : draft ? (board.followsVoice ? 'Each shot lasts as long as its line in a free draft voice, until the voice-over is made in Sound & voice' : 'A free draft voice reads the lines, until the voice-over is made in Sound & voice. The shots keep their written lengths') : played ? (board.speakers ? 'Some voices are not made as they are now. Sound & voice makes them' : 'Some words changed since ' + played.name + '. Sound & voice makes it again') : 'Until the voice-over is made in Sound & voice, each line takes as long as its words usually do';
  return pill;
}

// ---- The view.

function renderSoundView() {
  const board = currentBoard();
  const top = soundView.scrollTop;
  const focused = soundView.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  const typing = holdPromptFocus();
  const body = element('div', 'sound-body');
  body.append(element('h2', 'make-title', variantName(board.variant) + ' · Sound & voice'));
  // With no Atlas Cloud key, the card that connects it, which the shot panel's Make tab has elsewhere.
  if (atlasCardShown()) body.append(pictureParts.atlas);
  else if (soundView.contains(pictureParts.atlas)) parked.append(pictureParts.atlas);
  body.append(voiceOverCard(board), musicCard());
  soundView.replaceChildren(body);
  soundView.scrollTop = top;
  typing();
  if (focused) soundView.querySelector('[data-focus="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
}

function voiceOverCard(board) {
  const step = voiceOverStep(board);
  if (board.speakers) return voicesCard(board, step);
  const card = element('section', 'music-card');
  card.id = 'sound-voice';
  card.dataset.state = step.state;
  card.setAttribute('aria-labelledby', 'voice-card-title');
  const head = element('div', 'music-head');
  const title = element('h3', 'music-title', 'Voice-over');
  title.id = 'voice-card-title';
  const words = element('div');
  words.append(title, element('p', 'music-hint', step.needed ? (board.voice ?? BOARD.voice).name + ' reads every line in one go, so they sound alike.' : step.line));
  head.append(words, statePill(step));
  card.append(head);
  if (!step.needed) {
    if (voiceShots(board).length) card.append(voiceLines(board));
    return card;
  }
  const lines = element('div', 'music-side');
  lines.append(element('h4', 'music-label', 'What it says'), voiceLines(board));
  const make = element('div', 'music-side');
  make.append(...[voiceTakesPart(board), voiceMakePart(board, step)].filter(Boolean));
  const body = element('div', 'music-body');
  body.append(lines, make);
  card.append(body);
  return card;
}

function voiceSounds(src) {
  return !voAudio.paused && voAudio.src.endsWith(encodeURI(src));
}

function toggleVoice(src) {
  if (voiceSounds(src)) stopVoice();
  else playAudio(src, 0);
}

// Each narrator line, a row: its shot and length, ▶ once it is recorded, its words to select, and Note.
function voiceLines(board) {
  const list = element('div', 'music-line');
  for (const shot of voiceShots(board)) {
    const row = element('div', 'music-part sound-line');
    row.dataset.shot = shot.label;
    row.setAttribute('aria-current', String(shot.label === currentLabel()));
    const name = element('div', 'sound-line-name');
    if (shot.voice) {
      const sounding = voiceSounds(shot.voice.src);
      const play = element('button', 'icon-button board-round', sounding ? '❚❚' : '▶');
      play.type = 'button';
      play.dataset.focus = shot.label + ' line';
      play.setAttribute('aria-label', (sounding ? 'Pause' : 'Play') + ' the line of shot ' + shot.n);
      play.addEventListener('click', function onPlay() { toggleVoice(shot.voice.src); });
      name.append(play);
    }
    const about = element('span', 'music-part-name', 'Shot ' + shot.n);
    about.append(element('span', 'music-facts', (shot.voice ? '' : 'about ') + boardSeconds(shot.voice?.seconds ?? shot.voSeconds) + cameraFact(shot)));
    name.append(about);
    const note = promptNoteButton(function labelOf() { return shot.label; }, 'vo');
    note.classList.add('music-note');
    note.title = 'A note on this line. Select words in it first to quote them';
    note.setAttribute('aria-label', 'Note on the line of shot ' + shot.n);
    const text = element('div');
    text.append(makePromptText(shot.label, 'vo', shot.vo, 'Shot ' + shot.n + ' · The narrator\'s line'));
    if (shot.spoken && shot.spoken !== shot.vo) text.append(element('p', 'music-hint', 'Read as: ' + shot.spoken));
    row.append(name, text, note, makePromptNotes(shot.label, 'vo'));
    list.append(row);
  }
  return list;
}

function voiceTakesPart(board) {
  const takes = boardTakes(board);
  if (!takes.length) return null;
  const part = element('div', 'music-takes');
  part.setAttribute('role', 'group');
  part.setAttribute('aria-label', 'Takes of the voice-over');
  const list = element('div', 'music-take-list');
  for (const each of takes) {
    list.append(takeTile({ focus: 'voice', id: each.file, name: each.name, facts: [each.seconds ? boardSeconds(each.seconds) : null, each.voice, each.fault ? 'not finished' : each.stale ? 'older words' : null], chosen: each.src === board.take, playing: voiceSounds(each.src), onPlay: function onPlay() { toggleVoice(each.src); }, onUse: function onUse() { pickTake(board, each.src); } }));
  }
  part.append(element('h4', 'music-label', 'Takes'), list);
  return part;
}

// How the take was cut, when not at its pauses; the Model with its price; Make, or Make again; and every
// take made. While one is made, the job's progress.
function voiceMakePart(board, step) {
  const part = element('div', 'music-make');
  part.append(...[stepLine(step), takeNote(playedTake(board))].filter(Boolean));
  if (step.job) {
    part.append(progressRow(step.job));
    return part;
  }
  const settings = element('div', 'make-settings');
  settings.append(setting('Model', stepModelPicker('voice', function price(model) { return takeCost(board, model); })));
  const some = Boolean(playedTake(board));
  const make = priceButton(step.state === 'failed' ? 'Try again' : some ? 'Make again' : 'Make the voice-over', takeCost(board), some && !['stale', 'fault'].includes(step.state) ? 'quiet' : 'primary', 'voice make', function onMake() {
    if (!studioKnown() || atlasReady(takeCost(board))) makeTake(board.variant);
  });
  make.id = 'voice-make';
  make.title = 'Read every narrator line in one take with ' + (board.voice ?? BOARD.voice).name + (studioKnown() ? '' : '. The studio isn\'t set up on this Mac, so this copies a message for your agent');
  const buttons = element('div', 'music-buttons');
  // The list adds nothing to the tiles until a try failed.
  const tries = board.attempts.length > boardTakes(board).length ? takesButton(null, 'voice') : null;
  buttons.append(...[make, tries].filter(Boolean));
  part.append(settings, buttons, spendNote(make));
  return part;
}

// ---- The lengths a new take gives the shots.

let lengthsChanged = false;

// Whether anything the user started sounds: the board, a line or take, or a take of the music.
function boardSounds() {
  return Boolean(playing) || !voAudio.paused || !musicPreview.paused;
}

// Reloads into the round as built again, on the view and shot on screen: goToRound's own checks hold it
// while a note is written or anything is made. Make all's run lives in the page, so it ends first.
function followLengths() {
  if (!lengthsChanged || makeRun || boardSounds()) return;
  pendingRound ??= HERE;
  followPendingRound();
}

// A kept pick or a finished take: the round on disk has the new lengths.
function takeKept(board) {
  if (board.followsVoice) lengthsChanged = true;
  followLengths();
}

// ---- Wiring.

document.addEventListener('studio:job-end', function onVoiceEnd(event) {
  const { job, made } = event.detail;
  if (made && job.kind === 'voice') lengthsChanged ||= boardOf(job.label).followsVoice;
  // After Make all has started what waited for this job.
  setTimeout(followLengths);
});
document.addEventListener('board:seek', function onVoiceStop() { setTimeout(followLengths); });
document.addEventListener('studio:cost', function onSoundCost() {
  if (boardView === 'sound') renderSoundView();
});
// A note on a narrator's line, from the Notes list: Sound & voice shows it, or the script while it is open.
document.addEventListener('studio:prompt', function onLinePrompt(event) {
  if (isLineKind(event.detail.kind) && BOARD_VIEWS.includes('sound') && !['script', 'sound'].includes(boardView)) setView('sound');
});
