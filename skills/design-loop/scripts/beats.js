// The storyboard's script view (key V) as a beat table, the way the reels were planned: a row a shot,
// with its time, its part of the video, its picture, the narrator's line, the headline with its accent
// words in the brand colour, the caption and the sound; under it the film's music line, from music.js.
// Added after board.js in a storyboard round.
// Every cell has Note, a note on that field of the shot: it opens under the row, as a prompt note does
// under a prompt, and reaches the agent under "## Notes on the script" with the field to change. A
// click on a row opens the shot in the shot panel. On a phone the rows are cards.

// The table's columns: { kind, head }, kind the prompt kind of a cell's notes.
const BEAT_COLUMNS = [
  { kind: 'time', head: 'Time' },
  { kind: 'part', head: 'Beat' },
  { kind: 'picture', head: 'Picture' },
  { kind: 'vo', head: 'Voice' },
  { kind: 'headline', head: 'Headline' },
  { kind: 'caption', head: 'Caption' },
  { kind: 'sound', head: 'Sound' },
];
// The parts of a video as board.mjs names them.
const PART_NAMES = { hook: 'Hook', logo: 'Logo beat', product: 'Product', end: 'End card', other: 'Other' };

function renderScript() {
  const board = currentBoard();
  const kept = scriptView.querySelector('.beats-scroll');
  const left = kept ? kept.scrollLeft : 0;
  const top = scriptView.scrollTop;
  const head = element('div', 'beats-top');
  head.append(element('h2', 'beats-title', variantName(board.variant) + ' · Script'));
  const fit = fitButton(board);
  if (fit) head.append(fit);
  const table = element('table', 'beats-table');
  const columns = element('colgroup');
  for (const column of BEAT_COLUMNS) {
    const col = element('col');
    col.dataset.kind = column.kind;
    columns.append(col);
  }
  const thead = element('thead');
  const row = element('tr');
  for (const column of BEAT_COLUMNS) {
    const cell = element('th', '', column.head);
    cell.scope = 'col';
    row.append(cell);
  }
  thead.append(row);
  table.append(columns, thead);
  for (const label of board.labels) table.append(beatRow(BOARD.shots[label]));
  const scroll = element('div', 'beats-scroll');
  scroll.append(table);
  const words = board.labels.reduce(function sum(total, label) { return total + BOARD.shots[label].words; }, 0);
  const total = element('p', 'beats-total', boardSeconds(board.total) + (BOARD.target ? ' of ' + boardSeconds(BOARD.target) : '') + ' · the narrator reads ' + words + ' words in ' + boardSeconds(words / BOARD.pace));
  if (BOARD.brand?.length) scriptView.style.setProperty('--brand-accent', BOARD.brand[0].hex);
  scriptView.replaceChildren(head, scroll, total, musicRow(board));
  scroll.scrollLeft = left;
  scriptView.scrollTop = top;
  markScriptRow();
}

// A shot's rows: its cells, then a row the width of the table for the notes on any of them.
function beatRow(shot) {
  const group = element('tbody', 'beats-shot');
  group.dataset.shot = shot.label;
  group.setAttribute('aria-current', String(shot.label === currentLabel()));
  const row = element('tr', 'beats-row');
  row.tabIndex = 0;
  row.setAttribute('aria-label', 'Shot ' + shot.n + ', ' + (shot.beat || pretty(shot.id)) + '. Enter opens it');
  const cells = {
    time: timeCell(shot),
    part: partCell(shot),
    picture: pictureCellOf(shot),
    vo: voiceCellOf(shot),
    headline: headlineCell(shot),
    caption: captionCell(shot),
    sound: soundCell(shot),
  };
  for (const column of BEAT_COLUMNS) {
    const cell = element('td', 'beats-cell');
    cell.dataset.kind = column.kind;
    cell.dataset.name = column.head;
    const body = element('div', 'beats-body');
    body.append(...cells[column.kind]);
    cell.append(body, beatNoteButton(shot, column));
    row.append(cell);
  }
  const open = function openRow(event) {
    if (event.target.closest('button, a, input, .prompt-text, .prompt-note')) return;
    openShotStory(shot.label);
  };
  row.addEventListener('click', open);
  row.addEventListener('keydown', function onKey(event) {
    if (event.target !== row || event.key !== 'Enter') return;
    event.preventDefault();
    openShotStory(shot.label);
  });
  const notesRow = element('tr', 'beats-notes');
  const notesCell = element('td');
  notesCell.colSpan = BEAT_COLUMNS.length;
  for (const column of BEAT_COLUMNS) notesCell.append(makePromptNotes(shot.label, column.kind));
  notesRow.append(notesCell);
  // The row under shows only while a note on the shot's cells is there or open.
  const shown = function shown() { notesRow.hidden = ![...notesCell.children].some(function hasNotes(list) { return !list.hidden; }); };
  shown();
  new MutationObserver(shown).observe(notesCell, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
  group.append(row, notesRow);
  return group;
}

// The Note of a cell: a note on that field of the shot, quoting the words selected in the cell's text.
function beatNoteButton(shot, column) {
  const button = promptNoteButton(function labelOf() { return shot.label; }, column.kind);
  button.classList.add('beats-note');
  button.title = 'A note on shot ' + shot.n + '\'s ' + column.head.toLowerCase() + (column.kind === 'vo' ? '. Select words in it first to quote them' : '');
  button.setAttribute('aria-label', 'Note on shot ' + shot.n + '\'s ' + column.head.toLowerCase());
  return button;
}

// Opens the shot in the shot panel on its Story tab, the table staying beside it.
function openShotStory(label) {
  stopPlaying();
  if (label !== currentLabel()) showShot(label);
  playhead = BOARD.shots[label].in;
  if (boardTab !== 'story') setTab('story');
  if (phoneLayout()) setSheet('image');
  else if (!imagePanelShown()) setImagePanel(true, false);
  renderTimeline();
}

function timeCell(shot) {
  const span = element('strong', 'beats-time', shotTime(shot.in) + '–' + shotTime(shot.out));
  const parts = [span, element('span', 'beats-sub', boardSeconds(shot.duration))];
  const fit = voiceFits(currentBoard())[shot.label];
  if (fit !== undefined) {
    const line = element('span', 'beats-fit', boardSeconds(shot.duration) + ' → ' + boardSeconds(fit) + ' to fit the voice');
    line.title = 'The take says this line ' + (fit < shot.duration ? 'sooner' : 'longer') + ' than the shot lasts. Fit shots to the voice asks for every new length at once';
    parts.push(line);
  }
  return parts;
}

// The length each voiced shot needs for the take that plays to line up with the shots, by label, for
// the shots off by 0.2 s or more: from where its line starts in the take to where the next line
// starts, less the silent shots between; the last line its own length, when that is longer. Nothing
// while the take says other words than the board, or has no cut points.
function voiceFits(board) {
  const played = playedTake(board);
  const shots = board.labels.map(function shotOf(label) { return BOARD.shots[label]; });
  const voiced = shots.filter(function hasCut(shot) { return shot.voice && typeof shot.voice.at === 'number'; });
  if (!played || played.stale || !voiced.length || voiced.length !== shots.filter(function speaks(shot) { return shot.vo; }).length) return {};
  const fits = {};
  voiced.forEach(function fitOf(shot, index) {
    const next = voiced[index + 1];
    const silent = next ? shots.slice(shots.indexOf(shot) + 1, shots.indexOf(next)).reduce(function add(total, other) { return total + other.duration; }, 0) : 0;
    const length = Math.round((next ? Math.max(0.5, next.voice.at - shot.voice.at - silent) : Math.max(shot.duration, shot.voice.seconds)) * 10) / 10;
    if (Math.abs(length - shot.duration) >= 0.2) fits[shot.label] = length;
  });
  return fits;
}

// Fit shots to the voice: one note with every new length, on the first shot it changes. Pressed again
// before Send, it takes the note back.
function fitButton(board) {
  const fits = voiceFits(board);
  const labels = Object.keys(fits);
  const asked = board.labels.flatMap(function fitNotes(label) { return shotNotes(label, 'fit'); }).find(function unsent(pin) { return !pin.sent; });
  if (!labels.length && !asked) return null;
  const button = element('button', 'text-button beats-fit-all');
  button.type = 'button';
  button.setAttribute('aria-pressed', String(Boolean(asked)));
  button.textContent = asked ? 'Fit to the voice asked · take back' : 'Fit shots to the voice';
  button.title = asked ? 'Takes back the note that sets every voiced shot to its line\'s length' : 'A note that sets ' + labels.length + (labels.length === 1 ? ' shot' : ' shots') + ' to the length of their line in the take';
  button.addEventListener('click', function onFit() {
    if (asked) dropShotNote(asked);
    else {
      const lengths = labels.map(function lengthOf(label) { const shot = BOARD.shots[label]; return 'shot ' + shot.n + ' (' + shot.id + ') ' + boardSeconds(shot.duration) + ' → ' + boardSeconds(fits[label]); });
      addShotNote(labels[0], { fit: true, text: 'Fit shots to the voice: ' + lengths.join('; ') + '. Set each duration so the take lines up with the shots.' });
      showToast('Fit to the voice is in the notes. Send them to ask for it.');
    }
    renderBoard();
  });
  return button;
}

function partCell(shot) {
  const parts = [element('strong', 'beats-part', shot.n + ' · ' + (PART_NAMES[shot.part] ?? 'Other'))];
  if (shot.beat && shot.beat !== PART_NAMES[shot.part]) parts.push(element('span', 'beats-sub', shot.beat));
  if (BOARD.stage !== 'concepts') parts.push(kindTag(shot, { short: true }));
  return parts;
}

function pictureCellOf(shot) {
  if (!shot.thumb) return [element('span', 'beats-none', 'No frame yet')];
  const picture = element('img', 'beats-thumb');
  picture.src = shot.thumb;
  picture.alt = 'Shot ' + shot.n + '\'s frame';
  const parts = [picture];
  if (shot.plain && BOARD.stage !== 'concepts' && shot.kind !== 'motion') {
    const camera = element('span', 'beats-sub beats-camera', shot.plain.framing + ' · ' + shot.plain.move.replace(/^The camera/, 'camera'));
    if (shot.plain.film) camera.title = shot.plain.film;
    parts.push(camera);
  }
  if (shot.realUI) parts.push(element('span', 'board-chip beats-kind', 'Real app screen'));
  if (shot.composition) parts.push(element('span', 'board-chip beats-kind', shot.composition.file));
  if (shot.n > 1 && shot.transitionIn && shot.transitionIn.type !== 'cut') {
    const join = element('span', 'board-chip beats-kind board-av-join', 'In: ' + shot.transitionIn.name);
    join.dataset.type = shot.transitionIn.type;
    parts.push(join);
  }
  return parts;
}

// The narrator's line, to select and quote; how it fits the shot; and how the voice says it, where
// the brief's Say as list or the shot's say changes it.
function voiceCellOf(shot) {
  if (!shot.vo) return [element('span', 'beats-none', 'No narrator')];
  const parts = [makePromptText(shot.label, 'vo', shot.vo, 'Shot ' + shot.n + '\'s narrator line'), fitBar(shot)];
  if (shot.spoken && shot.spoken !== shot.vo) {
    const said = element('p', 'beats-said', 'Said as: ' + shot.spoken);
    said.title = 'How the voice reads the line. The script and the captions keep the words as written';
    parts.push(said);
  }
  return parts;
}

// The headline with its accent words marked in the brand colour, then the other options offered,
// each a button that opens a note to use it.
function headlineCell(shot) {
  if (!shot.super) return [element('span', 'beats-none', 'No headline')];
  const parts = [accentText(shot.super, shot.accent)];
  const others = (shot.headlines ?? []).filter(function isOther(line) { return line !== shot.super; });
  if (others.length) {
    const list = element('div', 'beats-options');
    list.append(element('span', 'beats-sub', 'Other options'));
    for (const line of others) {
      const use = element('button', 'beats-option', line);
      use.type = 'button';
      use.title = 'A note to use “' + line + '” as the headline';
      use.addEventListener('click', function onUse() {
        openPromptNote({ label: shot.label, kind: 'headline', quote: '', pin: null, text: 'Use “' + line + '” as the headline.' });
      });
      list.append(use);
    }
    parts.push(list);
  }
  return parts;
}

function accentText(text, accent) {
  const line = element('p', 'beats-headline');
  const at = accent ? text.toLowerCase().indexOf(accent.toLowerCase()) : -1;
  if (at < 0) {
    line.textContent = text;
    return line;
  }
  const mark = element('span', 'beats-accent', text.slice(at, at + accent.length));
  mark.title = 'In the brand colour';
  line.append(text.slice(0, at), mark, text.slice(at + accent.length));
  return line;
}

function captionCell(shot) {
  if (!shot.caption) return [element('span', 'beats-none', 'Off')];
  const on = element('span', 'beats-on', 'On');
  return [on, element('p', 'beats-caption', shot.caption)];
}

function soundCell(shot) {
  return [shot.sfx ? element('p', 'beats-sound', shot.sfx) : element('span', 'beats-none', 'None')];
}

// The selected shot's row, and while the board plays the row on screen, kept in view.
function markScriptRow() {
  if (boardView !== 'script') return;
  const label = playing ? playing.label : null;
  for (const group of scriptView.querySelectorAll('.beats-shot[data-shot]')) {
    group.setAttribute('aria-current', String(group.dataset.shot === currentLabel()));
    const now = group.dataset.shot === label;
    if (group.dataset.playing === String(now)) continue;
    group.dataset.playing = String(now);
    if (now) group.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

// A note on a cell, from the Notes list: the table shows, with the note open under its row.
document.addEventListener('studio:prompt', function onScriptPrompt(event) {
  if (!isScriptKind(event.detail.kind) && !(event.detail.kind === 'vo' && boardView === 'script')) return;
  if (boardView !== 'script') setView('script');
});

// A shot picked on the timeline while the table shows opens in the shot panel, as its row does.
timeline.addEventListener('click', function onScriptBlock(event) {
  if (boardView !== 'script' || phoneLayout() || imagePanelShown() || !event.target.closest('.board-block')) return;
  setImagePanel(true, false);
});
