// The film's background music, added after takes.js and before make.js in a storyboard round. The
// script writes a music line: its mood, tempo, instruments, where it lifts and what to avoid, a row under
// the beat table with Note on each part. The Make view's first card makes the bed from it on Atlas
// Cloud: a model, How many and a priced Make, the takes landing in place as small players, each with
// Use this, the first made chosen by itself, a file of the user's own, and how loud it sits under the voice. The animatic plays the
// chosen bed from 0:00 under the voice, evened by its gain and dipping while the narrator speaks, as
// close as a volume comes to the carve the exported film makes. BOARD.music holds the takes, the one
// chosen, the level and the levels' values from board.mjs.
// Nothing here costs money without a press of Make.

const MUSIC_ON_KEY = 'prontend-studio:storyboard-music';
// The model picked in the card, kept for this video alone: another video opens on its own.
const MUSIC_MODEL_KEY = 'prontend-studio:music-model:' + FOLDER;
const MUSIC_COUNT_KEY = 'prontend-studio:music-count';
const MUSIC_LEVEL_NAMES = { quiet: 'Quiet', normal: 'Normal', loud: 'Loud' };
const MUSIC_KIND = 'music-';
// The longest file of your own the studio takes, as jobs.mjs has it.
const OWN_MUSIC_BYTES = 40 * 1024 * 1024;

let musicOn = true;
let musicModelId = BOARD.music.model;
let musicCount = 1;
try {
  musicOn = localStorage.getItem(MUSIC_ON_KEY) !== 'off';
  musicModelId = localStorage.getItem(MUSIC_MODEL_KEY) ?? musicModelId;
  musicCount = Number(localStorage.getItem(MUSIC_COUNT_KEY)) || 1;
}
catch {}
if (![1, 2, 3].includes(musicCount)) musicCount = 1;
// The bed under the animatic, and a take played on its own from the card.
const musicAudio = new Audio();
musicAudio.preload = 'auto';
musicAudio.loop = true;
const musicPreview = new Audio();
let previewing = null;
musicPreview.addEventListener('ended', function onPreviewEnd() {
  previewing = null;
  if (boardView === 'make') renderMakeView();
});
// A file of the user's own being kept: its name, while the studio evens it.
let keepingOwn = null;
const ownInput = element('input', 'music-own-input');
ownInput.type = 'file';
ownInput.accept = 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac';
ownInput.hidden = true;
ownInput.addEventListener('change', function onOwn() {
  const file = ownInput.files[0];
  ownInput.value = '';
  if (file) useOwnFile(file);
});
document.body.append(ownInput);

// ---- What the music is.

function chosenBed() {
  return BOARD.music.takes.find(function isChosen(take) { return take.n === BOARD.music.use; }) ?? null;
}

// What the film plays under the voice, as film.mjs's musicBed picks it: the chosen take, else the
// brief's Music: file at Normal from its start, else null. { src, level, startAt, name }.
function playedBed() {
  const take = chosenBed();
  if (take) return { src: 'music/' + take.file, gain: take.gain, level: BOARD.music.level, startAt: BOARD.music.startAt, name: 'Take ' + take.n };
  return BOARD.music.brief ? { src: BOARD.music.brief, gain: BOARD.music.briefGain, level: 'normal', startAt: 0, name: BOARD.music.brief } : null;
}

// The model the card makes with: the one picked for this video, else the one its music was made with,
// as BOARD.music.model says, which is Suno v6 for a video with none.
function musicModel() {
  const find = function find(id) { return BOARD.music.models.find(function isIt(model) { return model.id === id; }); };
  return find(musicModelId) ?? find(BOARD.music.model) ?? BOARD.music.models[0];
}

// What Make costs for the board: the model's price for its length, How many times.
function musicPrice(board) {
  return (musicModel().prices[board.variant] ?? 0) * musicCount;
}

function musicJob(board) {
  return jobOf(board.variant, 'music');
}

// Whether a take was made from other words than the board's music line has now.
function olderLine(take, board) {
  return Boolean(take.line) && Object.keys(BOARD.music.parts).some(function differs(part) { return (take.line[part] ?? '') !== (board.music?.[part] ?? ''); });
}

// Where the music stands, as a step of the Make view: made once a take is chosen, which a make that
// failed since does not change, or while the brief's Music: file plays in its place.
function musicStep(board) {
  const chosen = chosenBed();
  const job = jobStep({ label: board.variant }, 'music', Boolean(chosen));
  if (job?.job) return job;
  if (chosen) return stepOf('made', { done: true, pill: 'Chosen ✓' });
  if (job) return job;
  if (BOARD.music.brief) return stepOf('made', { done: true, pill: 'From the brief', line: 'The film plays ' + BOARD.music.brief + ', the brief\'s Music: line, until a take is chosen.' });
  if (BOARD.music.takes.length) return stepOf('todo', { pill: 'Pick a take', line: 'Pick the take that plays under the film.' });
  if (!board.music) return stepOf('blocked', { line: 'The script has no music line yet. A note on the music asks your agent for one.' });
  return stepOf('todo');
}

// What the music still needs before the film is made: 'make' when there is no take yet and a line to
// make one from, or one is being made; 'pick' when there are takes and none is chosen; else null, as
// when the brief's Music: file plays.
function musicLeft(board) {
  if (musicJob(board)) return 'make';
  if (playedBed()) return null;
  if (BOARD.music.takes.length) return 'pick';
  return board.music ? 'make' : null;
}

// ---- Making it: one job of the board, kind music, as board.js runs the others.

function makeMusic(board, batch = null) {
  const model = musicModel();
  const count = musicCount;
  if (studioKnown() && !batch && !atlasReady(musicPrice(board))) return;
  const command = 'music.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + board.variant + ' --model ' + model.id + ' --count ' + count;
  const message = ['Make ' + (count === 1 ? 'a take' : count + ' takes') + ' of the music for ' + variantName(board.variant) + ' in ' + roundLabel(ROUND + '.html') + ' with ' + model.name, '', 'Video folder: ' + FOLDER, 'Round: ' + ROUND + ' (' + FOLDER + '/' + ROUND + '.html)', '', 'Next: use the storyboard skill. Run ' + command + '. It builds the round again, so the studio shows the takes.'].join('\n');
  startJob({
    batch,
    label: board.variant,
    kind: 'music',
    model,
    price: musicPrice(board),
    path: '/music',
    body: { round: ROUND, variant: board.variant, model: model.id, count },
    what: 'music',
    doing: 'Making ' + (count === 1 ? 'the music' : count + ' takes of the music') + ' with ' + model.name,
    expected: model.typical,
    offline: function offline() { copyToClipboard(message, 'message for your agent: the studio isn\'t set up on this Mac. Paste it into your agent'); },
    land: landMusic,
  });
}

// A take as it comes back: on the card at once, and in the takes list. A file of your own plays at once.
function landMusic(event) {
  if (event.result) BOARD.music.takes = [...BOARD.music.takes.filter(function isOther(take) { return take.n !== event.result.n; }), event.result].sort(function byNumber(a, b) { return a.n - b.n; });
  if (event.attempt) BOARD.music.attempts = [event.attempt, ...BOARD.music.attempts];
  if (event.music) Object.assign(BOARD.music, event.music);
  if (!playing) renderBoard();
}

// The take the film plays, or none: here at once, and kept through the studio, for nothing.
function chooseBed(n) {
  if (BOARD.music.use === n) return;
  BOARD.music.use = n;
  if (playing) planMusic(boardOf(playing.variant));
  renderBoard();
  sendMusic({ use: n }, n === null ? 'The film plays no music.' : 'Take ' + n + ' plays under the film.', '--use ' + (n ?? 'none'));
}

function setMusicLevel(level) {
  if (BOARD.music.level === level) return;
  BOARD.music.level = level;
  renderBoard();
  sendMusic({ level }, 'The music plays ' + MUSIC_LEVEL_NAMES[level].toLowerCase() + ' under the voice.', '--level ' + level);
}

// Sends a change of what plays to the studio, which keeps it in music/use.json and builds the round
// again. A page that knows no studio says the command that keeps it.
function sendMusic(change, done, flag) {
  const board = currentBoard();
  const command = 'music.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + board.variant + ' ' + flag;
  if (!studioKnown()) {
    showToast(done + ' The studio isn\'t set up on this Mac: ask your agent to run ' + command + ' to keep it.');
    return;
  }
  studioFetch('/music', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ round: ROUND, variant: board.variant, ...change }) })
    .then(function read(response) { return response.text(); })
    .then(function kept(text) {
      const failed = musicEvents(text).find(function isError(event) { return event.type === 'error'; });
      showToast(failed ? 'Could not keep it: ' + failed.text : done);
      followPendingRound();
    })
    .catch(function lost() { showToast(done + ' Couldn\'t reach the studio on ' + studioPlace() + ': ask your agent to run ' + command + ' to keep it.'); });
}

function musicEvents(text) {
  return text.split('\n').filter(Boolean).map(function parse(line) { return JSON.parse(line); });
}

// A sound file of the user's own: sent to the studio, evened and kept as a take, and played.
function useOwnFile(file) {
  const board = currentBoard();
  if (!studioKnown()) {
    showToast('The studio isn\'t set up on this Mac: ask your agent to run music.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + board.variant + ' --file <your file>.');
    return;
  }
  if (file.size > OWN_MUSIC_BYTES) {
    showToast(file.name + ' is over 40 MB. Use a shorter file, or an MP3.');
    return;
  }
  keepingOwn = file.name;
  renderBoard();
  const reader = new FileReader();
  reader.addEventListener('load', function onRead() {
    const own = { name: file.name, data: String(reader.result).split(',')[1] ?? '' };
    studioFetch('/music', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ round: ROUND, variant: board.variant, own }) })
      .then(function read(response) { return response.text(); })
      .then(function kept(text) {
        const events = musicEvents(text);
        const failed = events.find(function isError(event) { return event.type === 'error'; });
        for (const event of events.filter(function isResult(item) { return item.type === 'result'; })) landMusic(event);
        showToast(failed ? 'Could not use ' + file.name + ': ' + failed.text : file.name + ' plays under the film.');
      })
      .catch(function lost() { showToast('Couldn\'t reach the studio on ' + studioPlace() + ': ' + file.name + ' was not kept.'); })
      .finally(function done() {
        keepingOwn = null;
        renderBoard();
        followPendingRound();
      });
  });
  reader.readAsDataURL(file);
}

// ---- The music line: a row a part, its words to select and quote, Note, and the notes on it under.
// A note on it is a prompt note on the board's first shot, of kind music-<part>.

function musicLine(board) {
  const label = board.labels[0];
  const list = element('div', 'music-line');
  for (const [part, name] of Object.entries(BOARD.music.parts)) {
    if (!board.music[part]) continue;
    const kind = MUSIC_KIND + part;
    const row = element('div', 'music-part');
    const note = promptNoteButton(function labelOf() { return label; }, kind);
    note.classList.add('music-note');
    note.title = 'A note on the music\'s ' + name.toLowerCase() + '. Select words in it first to quote them';
    note.setAttribute('aria-label', 'Note on the music\'s ' + name.toLowerCase());
    row.append(element('span', 'music-part-name', name), makePromptText(label, kind, board.music[part], 'Music · ' + name), note, makePromptNotes(label, kind));
    list.append(row);
  }
  return list;
}

// With no line yet, one Note asks for it.
function noMusicLine(board) {
  const label = board.labels[0];
  const box = element('div', 'music-none');
  const note = promptNoteButton(function labelOf() { return label; }, MUSIC_KIND + 'line');
  note.classList.add('music-note');
  note.textContent = 'Note on the music';
  note.title = 'Ask your agent for the music: what it should feel like, how fast, what plays it';
  box.append(element('p', 'music-hint', 'No music line yet: its mood, tempo, instruments, where it lifts and what to avoid.'), note, makePromptNotes(label, MUSIC_KIND + 'line'));
  return box;
}

// The script view's row under the beat table.
function musicRow(board) {
  const box = element('section', 'music-row');
  box.setAttribute('aria-labelledby', 'music-row-title');
  const head = element('div', 'music-head');
  const title = element('h3', 'music-title', 'Music');
  title.id = 'music-row-title';
  head.append(title, element('p', 'music-hint', 'One track under the whole film, lower while the narrator speaks. The Sound column keeps each shot\'s cues.'));
  box.append(head, board.music ? musicLine(board) : noMusicLine(board));
  return box;
}

// ---- The Make view's card.

function musicCard() {
  const board = currentBoard();
  const step = musicStep(board);
  const card = element('section', 'music-card');
  card.id = 'make-music';
  card.dataset.state = step.state;
  card.setAttribute('aria-labelledby', 'music-card-title');
  const head = element('div', 'music-head');
  const title = element('h3', 'music-title', 'Music · whole film');
  title.id = 'music-card-title';
  const words = element('div');
  words.append(title, element('p', 'music-hint', 'One track under every shot, from 0:00, lower while the narrator speaks.'));
  head.append(words, statePill(step));
  const line = element('div', 'music-side');
  line.append(element('h4', 'music-label', 'What we ask for'), board.music ? musicLine(board) : noMusicLine(board));
  const make = element('div', 'music-side');
  make.append(...[musicTakesPart(board), chosenBed() ? musicLevelPart() : null, musicMakePart(board, step)].filter(Boolean));
  const body = element('div', 'music-body');
  body.append(line, make);
  card.append(head, body);
  return card;
}

// The takes as small players, each with its length and Use this, which plays it under the film; the
// one that plays is ringed and says so. No music turns it off.
function musicTakesPart(board) {
  const takes = BOARD.music.takes;
  if (!takes.length && !keepingOwn) return null;
  const part = element('div', 'music-takes');
  part.setAttribute('role', 'group');
  part.setAttribute('aria-label', 'Takes of the music');
  part.append(element('h4', 'music-label', 'Takes'));
  const list = element('div', 'music-take-list');
  for (const take of takes) list.append(musicTile(take, board));
  if (keepingOwn) list.append(element('p', 'make-line music-keeping', 'Keeping ' + keepingOwn + '…'));
  part.append(list);
  if (BOARD.music.use !== null) {
    const none = element('button', 'text-button music-none-button', 'No music');
    none.type = 'button';
    none.dataset.focus = 'music none';
    none.title = 'The film plays with the voice and sounds only';
    none.addEventListener('click', function onNone() { chooseBed(null); });
    part.append(none);
  }
  return part;
}

function musicTile(take, board) {
  const tile = element('div', 'music-tile');
  const chosen = take.n === BOARD.music.use;
  tile.dataset.chosen = String(chosen);
  const play = element('button', 'icon-button music-play', previewing === take.n ? '❚❚' : '▶');
  play.type = 'button';
  play.dataset.focus = 'music play ' + take.n;
  play.setAttribute('aria-label', (previewing === take.n ? 'Pause take ' : 'Play take ') + take.n);
  play.addEventListener('click', function onPlay() { previewTake(take); });
  const about = element('div', 'music-about');
  const facts = [boardSeconds(take.seconds), take.own ? take.original ?? 'Your file' : shortMusicModel(take.name ?? take.model), olderLine(take, board) ? 'older line' : null].filter(Boolean);
  about.append(element('strong', '', 'Take ' + take.n), element('span', 'music-facts', facts.join(' · ')));
  const use = element('button', chosen ? 'tool quiet music-use' : 'tool music-use', chosen ? 'Playing in the film' : 'Use this');
  use.type = 'button';
  use.dataset.focus = 'music use ' + take.n;
  use.disabled = chosen;
  use.setAttribute('aria-label', chosen ? 'Take ' + take.n + ' plays in the film' : 'Use take ' + take.n + ' in the film');
  use.addEventListener('click', function onUse() { chooseBed(take.n); });
  tile.append(play, about, use);
  return tile;
}

function shortMusicModel(name) {
  return String(name).replace(/\s+v?[\d.]+$/i, '');
}

function previewTake(take) {
  if (previewing === take.n) {
    musicPreview.pause();
    previewing = null;
  }
  else {
    stopPlaying();
    musicPreview.src = 'music/' + take.file;
    musicPreview.currentTime = 0;
    musicPreview.play().catch(function noPlay() {});
    previewing = take.n;
  }
  renderMakeView();
}

// How loud the chosen take sits under the voice.
function musicLevelPart() {
  const group = element('div', 'segmented music-levels');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Music under the voice');
  for (const level of Object.keys(BOARD.music.levels)) {
    const button = element('button', '', MUSIC_LEVEL_NAMES[level] ?? pretty(level));
    button.type = 'button';
    button.dataset.focus = 'music level ' + level;
    button.setAttribute('aria-pressed', String(BOARD.music.level === level));
    button.addEventListener('click', function onLevel() { setMusicLevel(level); });
    group.append(button);
  }
  const part = element('div', 'music-level');
  part.append(setting('Music under the voice', group));
  return part;
}

// The model with its price, How many, Make with the total, a file of your own, and every take made;
// while takes are made, the job's progress in Make's place.
function musicMakePart(board, step) {
  const part = element('div', 'music-make');
  // With no line, the card's other side says so.
  const line = step.state === 'blocked' ? null : stepLine(step);
  if (line) part.append(line);
  if (step.job) {
    part.append(progressRow(step.job));
    return part;
  }
  const settings = element('div', 'make-settings');
  const models = element('select', 'make-model');
  models.dataset.focus = 'music model';
  models.setAttribute('aria-label', 'Music model');
  for (const model of BOARD.music.models) {
    const price = model.prices[board.variant];
    const option = element('option', '', model.name + (price ? ' · ' + money(price) + (model.tracks > 1 ? ' for ' + model.tracks + ' tracks' : '') : ''));
    option.value = model.id;
    option.title = model.note;
    option.selected = model.id === musicModel().id;
    models.append(option);
  }
  models.addEventListener('change', function onModel() {
    musicModelId = models.value;
    try { localStorage.setItem(MUSIC_MODEL_KEY, musicModelId); }
    catch {}
    // Make's price is in the step bar's Make sentence too.
    renderMakeView();
    renderStep();
  });
  const count = element('div', 'segmented make-count');
  count.setAttribute('role', 'group');
  count.setAttribute('aria-label', 'How many takes');
  for (const number of [1, 2, 3]) {
    const button = element('button', '', String(number));
    button.type = 'button';
    button.dataset.focus = 'music count ' + number;
    button.setAttribute('aria-pressed', String(musicCount === number));
    button.setAttribute('aria-label', number + (number === 1 ? ' take' : ' takes'));
    button.addEventListener('click', function onCount() {
      musicCount = number;
      try { localStorage.setItem(MUSIC_COUNT_KEY, String(number)); }
      catch {}
      renderMakeView();
      renderStep();
    });
    count.append(button);
  }
  settings.append(setting('Model', models), setting('How many', count));
  const buttons = element('div', 'music-buttons');
  let spend = null;
  if (board.music) {
    const label = BOARD.music.takes.length ? (musicCount === 1 ? 'Make another' : 'Make ' + musicCount + ' more') : musicCount === 1 ? 'Make' : 'Make ' + musicCount + ' takes';
    const make = priceButton(label, musicPrice(board), BOARD.music.takes.length ? 'quiet' : '', 'music make', function onMake() { makeMusic(board); });
    make.id = 'music-make';
    make.title = musicModel().name + ': ' + musicModel().note + (studioKnown() ? '' : ' The studio isn\'t set up on this Mac, so this copies a message for your agent.');
    buttons.append(make);
    spend = phoneSpend(make);
  }
  const own = element('button', 'text-button music-own', 'Use my own file');
  own.type = 'button';
  own.dataset.focus = 'music own';
  own.title = 'An MP3, WAV, M4A, AAC, OGG or FLAC file, up to 40 MB. It costs nothing';
  own.addEventListener('click', function onOwn() { ownInput.click(); });
  buttons.append(own);
  const tries = takesButton(null, 'music');
  if (tries) buttons.append(tries);
  if (board.music) part.append(settings);
  part.append(...[buttons, spend].filter(Boolean));
  return part;
}

// The phone's Make all sheet: the music's group, first.
function musicSheetGroup() {
  const board = currentBoard();
  const group = element('section', 'make-sheet-group');
  group.dataset.column = 'music';
  group.append(element('h3', '', 'Music'));
  const job = musicJob(board);
  if (job) group.append(progressRow(job));
  else if (board.music) {
    const make = priceButton(musicCount === 1 ? 'Make the music' : 'Make ' + musicCount + ' takes of the music', musicPrice(board), BOARD.music.takes.length ? 'quiet' : '', 'sheet music', function onMake() { makeMusic(board); });
    make.classList.add('make-all');
    group.append(make, phoneSpend(make));
  }
  else group.append(element('p', 'make-done', 'The script has no music line yet.'));
  return group;
}

// ---- The bed in the animatic: what playedBed says plays, from the film's 0:00, startAt seconds into
// its file, evened by its gain and at its level's: down by dip while the narrator speaks, over ramp
// seconds, and back up by release after, as the film's carve comes back, a pause shorter than hold
// kept down; faded in at the start and out at the end, as film.mjs mixes it. Its volume follows the
// board's clock every frame, so it dips in step with the voice it hears.

function planMusic(board) {
  stopMusic();
  const bed = playedBed();
  if (!playing || !voiceOn || !musicOn || !bed) {
    if (playing) playing.music = null;
    return;
  }
  playing.music = { spans: speechSpans(board), total: board.total, gain: bed.gain, level: bed.level, startAt: bed.startAt };
  if (!musicAudio.src.endsWith(bed.src)) musicAudio.src = bed.src;
  musicAudio.currentTime = musicSecond(playhead);
  musicAudio.volume = bedVolume(playing.music, playhead);
  musicAudio.play().catch(function noPlay() {});
}

function tickMusic() {
  const plan = playing?.music;
  if (!plan) return;
  musicAudio.volume = bedVolume(plan, playhead);
  // The board's clock eases to the voice; the bed jumps only when it is well off.
  const off = musicAudio.currentTime - musicSecond(playhead);
  if (!musicAudio.seeking && musicAudio.readyState > 1 && Math.abs(off) > 0.3) musicAudio.currentTime = musicSecond(playhead);
}

function stopMusic() {
  musicAudio.pause();
  if (previewing !== null) {
    musicPreview.pause();
    previewing = null;
  }
}

// The second of the bed's file that sounds at the film's second at; the bed loops when shorter.
function musicSecond(at) {
  const second = playing.music.startAt + at;
  return Number.isFinite(musicAudio.duration) && musicAudio.duration > 0 ? second % musicAudio.duration : second;
}

// When the narrator speaks, in the film's seconds: [[from, to]], from each line's first word to its
// last, or the whole line with no word times. A take that plays as one track places its lines as the
// voice plan started it; else each line starts with its shot. A line with no recording, which the
// browser reads, takes as long as its words at the board's pace.
function speechSpans(board) {
  const track = playing.until === null ? takeTrack(board) : null;
  const start = track ? playing.voice?.starts[0] : null;
  if (track && !start) return [];
  const spans = voiceShots(board).map(function spanOf(shot) {
    if (!shot.voice) return [shot.in, shot.in + shot.voSeconds];
    const base = track ? start.from + shot.voice.at - start.seek : shot.in;
    const words = shot.voice.words ?? [];
    return words.length ? [base + words[0].start, base + words[words.length - 1].end] : [base, base + shot.voice.seconds];
  }).sort(function byStart(a, b) { return a[0] - b[0]; });
  const merged = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last && span[0] - last[1] < BOARD.music.hold) last[1] = Math.max(last[1], span[1]);
    else merged.push(span.slice());
  }
  return merged;
}

// The bed's volume at the film's second at, 0 to 1.
function bedVolume(plan, at) {
  const { gain, dip } = BOARD.music.levels[plan.level];
  const { ramp, release, fade } = BOARD.music;
  const clamp = function clamp(value) { return Math.max(0, Math.min(1, value)); };
  const under = plan.spans.reduce(function deepest(most, [from, to]) { return Math.max(most, at <= to ? clamp((at - from + ramp) / ramp) : Math.exp((to - at) / release)); }, 0);
  const edges = clamp(at / fade.in) * clamp((plan.total - at) / Math.min(fade.out, plan.total / 4));
  return Math.min(1, 10 ** ((plan.gain + gain - dip * under) / 20) * edges);
}

// The timeline's Music switch, beside Sound, while there is music to play.
function musicSwitch() {
  const bed = playedBed();
  if (!bed) return null;
  const button = element('button', 'text-button board-music');
  button.type = 'button';
  button.textContent = musicOn ? 'Music: on' : 'Music: off';
  button.title = bed.name + ' under the animatic' + (voiceOn ? '' : '. Sound is off, so it is silent too');
  button.setAttribute('aria-pressed', String(musicOn));
  button.addEventListener('click', function onMusic() {
    musicOn = !musicOn;
    try { localStorage.setItem(MUSIC_ON_KEY, musicOn ? 'on' : 'off'); }
    catch {}
    if (playing) planMusic(boardOf(playing.variant));
    renderTimeline();
  });
  return button;
}

// A note on the music, from the Notes list: the Make view shows it in a board round, else the script.
document.addEventListener('studio:prompt', function onMusicPrompt(event) {
  if (!String(event.detail.kind).startsWith(MUSIC_KIND) || boardView !== 'board') return;
  setView(BOARD_VIEWS.includes('make') ? 'make' : 'script');
});
