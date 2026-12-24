// Sound & voice for a storyboard board with more than one speaker, added after sound.js: a row for each
// person, with their voice in plain words, ▶ to hear them, Change voice, and Again with its price once
// made; one button for whoever still needs a voice; and the lines in the script's order, each with who says
// it. Each person reads all their lines in a take of their own (voice.mjs), and the studio lays the lines as
// one scene as it builds the round, so the page reloads into the round built again after a voice is made,
// picked or changed, as sound.js's followLengths does it. BOARD gives the board its speakers and each shot
// its lines (speakers.mjs). A board with one voice has neither: its card is sound.js's.
//
// Change voice opens the list under the person's row: every voice by how it sounds, the lower ones and the
// higher ones, with ▶ on a short sample where the skill ships one. Nothing in it costs anything, and a voice
// someone else in the video has cannot be picked.

// Whose list is open under their row, { id, what }, what 'voice' or 'takes'; and whose pick is being kept.
let voiceOpen = null;
let voiceKeeping = null;

function speakersLeft(board) {
  return board.speakers.filter(function isLeft(speaker) { return speaker.needs; });
}

// Whether a line, or part of one, is missing from the take someone plays: their row says which, with Again.
function isFaulty(speaker) { return speaker.needs === 'fault'; }

// Who the main button makes: everyone who needs it, or on a board that plays an older take of every line, all.
function speakersToMake(board) {
  const left = speakersLeft(board);
  return left.length ? left : board.speakers;
}

function speakersCost(speakers, model = voiceModel()) {
  return speakers.reduce(function add(total, speaker) {
    return total + speaker.chars / 1000 * model.pricePerThousand + (BOARD.voice.speech ? speaker.seconds / 60 * BOARD.voice.speech.perMinute : 0);
  }, 0);
}

const allSpeakers = function allSpeakers(board, speakers) { return speakers.length === board.speakers.length; };

function voicesWords(board, speakers) {
  return allSpeakers(board, speakers) ? 'the voices' : speakers.length === 1 ? speakers[0].name + '\'s voice' : speakers.length + ' voices';
}

// Where the voices stand, as sound.js's voiceOverStep says it of one take.
function voicesStep(board) {
  const played = playedTake(board);
  const job = jobStep({ label: board.variant }, 'voice', Boolean(played));
  if (job) return job;
  const left = speakersLeft(board);
  if (!left.length) return stepOf('made', { done: true });
  // A take of every line made before the board had speakers, which still says its words.
  if (played && !played.scene && !played.stale) return stepOf('made', { done: true, line: played.name + ' reads every line. Make the voices to give each person their own.' });
  if (left.some(function isNew(speaker) { return speaker.needs === 'take'; })) return stepOf('todo');
  if (left.some(isFaulty)) return stepOf('fault');
  return stepOf('stale', { done: true, ...(left.some(function isReworded(speaker) { return speaker.needs === 'words'; }) ? {} : { pill: 'New voice' }) });
}

// ---- The card.

function voicesCard(board, step) {
  const card = element('section', 'music-card');
  card.id = 'sound-voice';
  card.dataset.state = step.state;
  card.setAttribute('aria-labelledby', 'voice-card-title');
  const head = element('div', 'music-head');
  const title = element('h3', 'music-title', 'Voice-over');
  title.id = 'voice-card-title';
  const words = element('div');
  words.append(title, element('p', 'music-hint', !step.needed ? step.line : board.speakers.length === 1 ? 'One voice, the same all through.' : board.speakers.length + ' voices. Each person sounds the same all through.'));
  head.append(words, statePill(step));
  const people = element('ul', 'voice-people');
  const again = [];
  for (const speaker of board.speakers) people.append(speakerRow(board, speaker, step, again));
  const lines = element('div', 'voice-lines');
  lines.append(element('h4', 'music-label', 'What they say'), sceneLines(board));
  card.append(head, ...(step.needed ? [people, voicesMake(board, step, again)] : []), lines);
  return card;
}

const VOICE_NEEDS = { take: 'Not made yet', words: 'Words changed', voice: 'New voice, not made yet', fault: 'Not finished' };

function speakerRow(board, speaker, step, again) {
  const row = element('li', 'voice-person');
  row.dataset.speaker = speaker.id;
  row.dataset.needs = speaker.needs ?? '';
  const making = step.job?.speakers?.includes(speaker.id);
  // Before they are read in the voice they have now, ▶ plays that voice's sample.
  const heard = speaker.take && speaker.needs !== 'voice' ? speaker.take : choiceOf(speaker.voice)?.sample ?? null;
  const sounding = heard && voiceSounds(heard);
  const play = element('button', 'icon-button board-round', sounding ? '❚❚' : '▶');
  play.type = 'button';
  play.disabled = !heard;
  play.dataset.focus = speaker.id + ' play';
  play.setAttribute('aria-label', (sounding ? 'Pause ' : 'Hear ') + speaker.name);
  play.title = !heard ? 'Not made yet' : heard === speaker.take ? 'Hear ' + speaker.name : 'Hear a sample of the voice';
  play.addEventListener('click', function onPlay() { toggleVoice(heard); });
  const about = element('div', 'voice-about');
  about.append(element('strong', 'voice-name', speaker.name), element('span', 'voice-sounds', speaker.sounds ?? speaker.voice));
  const state = making ? 'Making…' : voiceKeeping === speaker.id ? 'Changing…' : step.state === 'todo' && board.speakers.every(function isNew(each) { return each.needs === 'take'; }) ? null : VOICE_NEEDS[speaker.needs];
  if (state) about.append(element('span', 'voice-state', state));
  const buttons = element('div', 'voice-buttons');
  const opens = function opens(what, label) {
    const button = element('button', 'text-button', label);
    button.type = 'button';
    button.dataset.focus = speaker.id + ' ' + what;
    button.disabled = Boolean(step.job) || voiceKeeping !== null;
    button.setAttribute('aria-expanded', String(voiceOpen?.id === speaker.id && voiceOpen.what === what));
    button.addEventListener('click', function onOpen() {
      voiceOpen = voiceOpen?.id === speaker.id && voiceOpen.what === what ? null : { id: speaker.id, what };
      renderSoundView();
    });
    return button;
  };
  if (speaker.takes.length > 1) buttons.append(opens('takes', speaker.takes.length + ' takes'));
  buttons.append(opens('voice', 'Change voice'));
  if (!speaker.needs || isFaulty(speaker)) {
    const button = priceButton('Again', speakersCost([speaker]), speaker.needs ? 'primary' : 'quiet', speaker.id + ' again', function onAgain() { pressVoices(board, speaker); });
    button.title = 'Read ' + speaker.name + '\'s lines again. Everyone else stays as they are';
    button.setAttribute('aria-label', 'Make ' + speaker.name + '\'s voice again, ' + money(speakersCost([speaker])));
    button.disabled = Boolean(step.job);
    again.push(button);
    buttons.append(button);
  }
  row.append(play, about, buttons);
  if (speaker.failed && !making) {
    const failed = element('p', 'voice-failed board-step-note', troubleWords({ text: speaker.failed }, voiceModel(), { thing: 'voice', otherwise: keyFree(speaker.failed).split('\n')[0] }));
    failed.dataset.tone = 'error';
    row.append(failed);
  }
  const played = speaker.takes.find(function isPlayed(take) { return take.src === speaker.take; });
  const notes = !played ? [] : isFaulty(speaker) ? [played.fault] : speaker.needs ? [] : [played.note, ...played.warnings].filter(Boolean);
  if (notes.length && !making) row.append(element('p', 'voice-failed board-step-note', notes.join(' ')));
  if (voiceOpen?.id === speaker.id && !step.job) row.append(voiceOpen.what === 'takes' ? speakerTakes(board, speaker) : voiceList(board, speaker));
  return row;
}

function pressVoices(board, speaker) {
  const cost = speakersCost(speaker ? [speaker] : speakersToMake(board));
  if (!studioKnown() || atlasReady(cost)) makeVoices(board, speaker);
}

// The one main button, while anyone needs a voice; while one is made, how it goes.
function voicesMake(board, step, again) {
  const part = element('div', 'music-make');
  part.append(...[stepLine(step)].filter(Boolean));
  if (step.job) {
    part.append(progressRow(step.job));
    return part;
  }
  const settings = element('div', 'make-settings');
  settings.append(setting('Model', stepModelPicker('voice', function price(model) { return speakersCost(speakersToMake(board), model); })));
  const buttons = element('div', 'music-buttons');
  const left = speakersLeft(board);
  const priced = [...again];
  // Someone whose take is not finished has Again in their row; the one button is for the others.
  if (!left.every(isFaulty)) {
    const make = priceButton('Make ' + voicesWords(board, left), speakersCost(left), step.state === 'made' ? 'quiet' : 'primary', 'voice make', function onMake() { pressVoices(board, null); });
    make.id = 'voice-make';
    make.title = 'Read each person\'s lines in one go, in their own voice' + (studioKnown() ? '' : '. The studio isn\'t set up on this Mac, so this copies a message for your agent');
    buttons.append(make);
    priced.unshift(make);
  }
  const tries = board.attempts.some(function isFailed(attempt) { return attempt.error; }) ? takesButton(null, 'voice') : null;
  buttons.append(...[tries].filter(Boolean));
  part.append(settings, ...(buttons.childElementCount ? [buttons] : []), spendNote(...priced));
  return part;
}

// ---- The lines, in the order they are said.

function sceneLines(board) {
  const list = element('div', 'music-line');
  for (const shot of voiceShots(board)) {
    for (const line of shot.lines) {
      const kind = lineKind(shot, line);
      const row = element('div', 'music-part sound-line');
      row.dataset.shot = shot.label;
      row.setAttribute('aria-current', String(shot.label === currentLabel()));
      const name = element('div', 'sound-line-name');
      const cut = line.voice ?? (shot.speech?.by === 'clip' && line.speaker === shot.onCamera.id ? shot.voice : null);
      if (cut) {
        const sounding = voiceSounds(cut.src);
        const play = element('button', 'icon-button board-round', sounding ? '❚❚' : '▶');
        play.type = 'button';
        play.dataset.focus = shot.label + ' line ' + line.k;
        play.setAttribute('aria-label', (sounding ? 'Pause' : 'Play') + ' ' + line.name + '\'s line in shot ' + shot.n);
        play.addEventListener('click', function onPlay() { toggleVoice(cut.src); });
        name.append(play);
      }
      const about = element('span', 'music-part-name voice-says', line.name);
      about.append(element('span', 'music-facts', 'Shot ' + shot.n + (line.voice ? ' · ' + boardSeconds(line.voice.seconds) : '') + cameraFact(shot, line.speaker)));
      name.append(about);
      const note = promptNoteButton(function labelOf() { return shot.label; }, kind);
      note.classList.add('music-note');
      note.title = 'A note on this line. Select words in it first to quote them';
      note.setAttribute('aria-label', 'Note on ' + line.name + '\'s line in shot ' + shot.n);
      const text = element('div');
      text.append(makePromptText(shot.label, kind, line.vo, 'Shot ' + shot.n + ' · ' + line.name + '\'s line'));
      const extra = [line.spoken !== line.vo ? 'Read as: ' + line.spoken : null, line.pause ? boardSeconds(line.pause) + ' of quiet before it' : null].filter(Boolean);
      if (extra.length) text.append(element('p', 'music-hint', extra.join(' · ')));
      row.append(name, text, note, makePromptNotes(shot.label, kind));
      list.append(row);
    }
  }
  return list;
}

// ---- Someone's takes, and the list of voices.

function speakerTakes(board, speaker) {
  const list = element('div', 'voice-list');
  const tiles = element('div', 'music-take-list');
  for (const take of speaker.takes) {
    tiles.append(takeTile({ focus: speaker.id, id: take.file, name: take.name, facts: [take.seconds ? boardSeconds(take.seconds) : null, take.voice, take.fault ? 'not finished' : take.stale ? 'older words' : null], chosen: take.src === speaker.take, playing: voiceSounds(take.src), onPlay: function onPlay() { toggleVoice(take.src); }, onUse: function onUse() { keepVoice(board, speaker, { use: take.file }, speaker.name + ' plays ' + take.name.toLowerCase() + '.'); } }));
  }
  list.append(tiles);
  return list;
}

function voiceList(board, speaker) {
  const list = element('div', 'voice-list');
  list.append(element('p', 'music-hint', speaker.needs === 'take' ? 'Pick how ' + speaker.name + ' sounds. Nothing is made yet.' : 'Pick how ' + speaker.name + ' sounds. Their lines are then read again when you press Make.'));
  const now = Boolean(choiceOf(speaker.voice)?.lower);
  for (const lower of [now, !now]) {
    const tiles = element('div', 'voice-tiles');
    for (const voice of BOARD.voice.choices.filter(function isKind(each) { return each.lower === lower; })) tiles.append(voiceTile(board, speaker, voice));
    list.append(element('h5', 'music-label', lower ? 'Lower voices' : 'Higher voices'), tiles);
  }
  return list;
}

function choiceOf(name) {
  return BOARD.voice.choices.find(function isIt(voice) { return voice.name === name; });
}

function voiceTile(board, speaker, voice) {
  const tile = element('div', 'music-tile voice-tile');
  const chosen = voice.name === speaker.voice;
  const other = board.speakers.find(function hasIt(each) { return each !== speaker && each.voice === voice.name; });
  tile.dataset.chosen = String(chosen);
  if (voice.sample) {
    const sounding = voiceSounds(voice.sample);
    const play = element('button', 'icon-button music-play', sounding ? '❚❚' : '▶');
    play.type = 'button';
    play.dataset.focus = 'sample ' + voice.name;
    play.setAttribute('aria-label', (sounding ? 'Pause' : 'Hear') + ' the ' + voice.sounds.toLowerCase() + ' voice, ' + voice.name);
    play.addEventListener('click', function onPlay() { toggleVoice(voice.sample); });
    tile.append(play);
  }
  const about = element('div', 'music-about');
  about.append(element('strong', '', voice.sounds), element('span', 'music-facts', other ? other.name + ' has it' : voice.name));
  tile.append(about);
  if (!other) {
    const use = element('button', chosen ? 'tool quiet music-use' : 'tool music-use', chosen ? 'In use' : 'Use');
    use.type = 'button';
    use.disabled = chosen;
    use.dataset.focus = 'use ' + voice.name;
    use.setAttribute('aria-label', chosen ? voice.name + ' is ' + speaker.name + '\'s voice' : 'Give ' + speaker.name + ' the ' + voice.sounds.toLowerCase() + ' voice, ' + voice.name);
    use.addEventListener('click', function onUse() { keepVoice(board, speaker, { voice: voice.name }, speaker.name + ' has the ' + voice.sounds.toLowerCase() + ' voice now.'); });
    tile.append(use);
  }
  return tile;
}

// Keeps a take or a voice picked for someone, for free: the studio writes it and builds the round again.
async function keepVoice(board, speaker, pick, done) {
  const command = 'voice.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + board.variant + ' --speaker ' + speaker.id + (pick.use ? ' --use ' + pick.use : ' --voice ' + pick.voice);
  if (!studioKnown()) {
    showToast('The studio isn\'t set up on this Mac: ask your agent to run ' + command);
    return;
  }
  stopPlaying();
  stopVoice();
  voiceOpen = null;
  voiceKeeping = speaker.id;
  renderSoundView();
  const ended = await runInStudio('/voice', { round: ROUND, variant: board.variant, speaker: speaker.id, ...pick }, { signal: new AbortController().signal, onEvent: function ignore() {} });
  voiceKeeping = null;
  if (ended) showToast(speaker.name + ': ' + troubleWords(ended, voiceModel(), { thing: 'voice', otherwise: keyFree(ended.text ?? '').split('\n')[0] }));
  else {
    showToast(done);
    lengthsChanged = true;
  }
  renderBoard();
  followLengths();
}

// Makes the voices of everyone who needs one, or one person's again: one job, side by side.
function makeVoices(board, speaker, batch = null) {
  const who = speaker ? [speaker] : speakersToMake(board);
  const model = voiceModel();
  const what = voicesWords(board, who);
  const command = 'voice.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + board.variant + ' --model ' + model.id + (speaker ? ' --speaker ' + speaker.id : '');
  const message = ['Make ' + what + ' of ' + variantName(board.variant) + ' in ' + roundLabel(ROUND + '.html') + ' on ' + model.name + ': ' + who.map(function voiceOf(each) { return each.name + ' in ' + each.voice; }).join(', '), '', 'Video folder: ' + FOLDER, 'Round: ' + ROUND + ' (' + FOLDER + '/' + ROUND + '.html)', '', 'Next: use the storyboard skill. Run ' + command + '. It reads each person\'s lines in one take of their own, lays them as one scene and builds the round again, so the studio plays it.'].join('\n');
  voiceOpen = null;
  startJob({
    batch,
    label: board.variant,
    kind: 'voice',
    model,
    speakers: who.map(function idOf(each) { return each.id; }),
    price: speakersCost(who, model),
    path: '/voice',
    body: { round: ROUND, variant: board.variant, model: model.id, ...(speaker ? { speaker: speaker.id } : {}) },
    what: what.replace(/^the /, ''),
    thing: 'voice',
    doing: 'Making ' + what,
    expected: takeSeconds(),
    offline: function offline() { copyToClipboard(message, 'message for your agent: the studio isn\'t set up on this Mac. Paste it into your agent'); },
    // Each person as they come back; the scene comes with the round built again.
    land: function land(event) {
      const made = board.speakers.find(function isIt(each) { return each.id === event.speaker; });
      if (!made) return;
      const { file, voice, seconds, took, note, warnings, take } = event.result;
      Object.assign(made, { needs: event.fault ? 'fault' : null, failed: null, take: 'voice-takes/' + file, takes: [{ file, src: 'voice-takes/' + file, name: 'Take ' + take, voice, seconds, took, note, warnings, fault: event.fault ?? null, stale: false }, ...made.takes] });
      if (event.fault) this.done = event.fault;
    },
  });
}

document.addEventListener('studio:job-end', function onVoicesEnd(event) {
  const { job } = event.detail;
  if (job.kind === 'voice' && job.speakers && job.landed) lengthsChanged = true;
});
