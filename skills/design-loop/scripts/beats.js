// The storyboard's script view (key V) as a beat table, the way the reels were planned: a row a shot,
// with its time, its part of the video, its picture, the narrator's line, the headline with its accent
// words in the brand colour, the caption and the sound. Added after board.js in a storyboard round.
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
// The parts of a video as board.mjs names them, and the motion graphics kinds a shot may carry.
const PART_NAMES = { hook: 'Hook', logo: 'Logo beat', product: 'Product', end: 'End card', other: 'Other' };
const SHOT_KINDS = { footage: 'Filmed', motion: 'Motion graphics', 'footage+motion': 'Filmed with graphics' };

function renderScript() {
  const board = currentBoard();
  const kept = scriptView.querySelector('.beats-scroll');
  const left = kept ? kept.scrollLeft : 0;
  const top = scriptView.scrollTop;
  const head = element('div', 'beats-top');
  head.append(element('h2', 'beats-title', variantName(board.variant) + ' · Script'));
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
  scriptView.replaceChildren(head, scroll, total);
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
  return [span, element('span', 'beats-sub', boardSeconds(shot.duration))];
}

function partCell(shot) {
  const parts = [element('strong', 'beats-part', shot.n + ' · ' + (PART_NAMES[shot.part] ?? 'Other'))];
  if (shot.beat && shot.beat !== PART_NAMES[shot.part]) parts.push(element('span', 'beats-sub', shot.beat));
  if (SHOT_KINDS[shot.kind]) parts.push(element('span', 'board-chip beats-kind', SHOT_KINDS[shot.kind]));
  return parts;
}

function pictureCellOf(shot) {
  if (!shot.thumb) return [element('span', 'beats-none', 'No frame yet')];
  const picture = element('img', 'beats-thumb');
  picture.src = shot.thumb;
  picture.alt = 'Shot ' + shot.n + '\'s frame';
  if (!shot.plain || BOARD.stage === 'concepts') return [picture];
  const camera = element('span', 'beats-sub', shot.plain.framing + ' · ' + shot.plain.move.replace(/^The camera/, 'camera'));
  if (shot.plain.film) camera.title = shot.plain.film;
  return [picture, camera];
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
