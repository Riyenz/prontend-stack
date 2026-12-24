// Notes on a prompt, the words the studio sends a model: a blockout's prompt, a storyboard shot's
// picture prompt, motion prompt, end picture prompt, what to keep out, or the narrator's line. A prompt
// box shows the prompt as text to select and copy, never to type into: the round's data holds it, and
// Make the picture and Generate send that. Note, at the right end of the box's head, opens a note under
// the box. Selecting words in a box, or in a note source such as a beat table's cell, offers "Add note"
// beside them; Note quotes a selection too. Enter saves the note, Esc drops it. A prompt note is a pin
// like any other, with { prompt, quote }, on the whole shot or image but drawn on none: the Notes list
// names the shot and the prompt, a click there opens the box again, and the message names the shot,
// the prompt and the words. A note source shows its saved notes as numbered marks, each opening its
// note, and a note's row in the Notes list is marked while it is open. A note on a part of a
// storyboard's music line is one too, of kind music-<part>, on the board's first shot. Packed before
// viewer.js, in the same scope, so what it keeps is ready when viewer.js first draws the notes; it
// reads viewer.js's names only when called.

// What each prompt is called, in the Notes list and in the message, and a storyboard shot's field that
// holds it. A blockout has one prompt, built from the brief and the labels.
const PROMPT_KINDS = {
  start: { head: 'Picture prompt', name: 'picture prompt', field: 'start' },
  motion: { head: 'Motion prompt', name: 'motion prompt', field: 'motion' },
  end: { head: 'End picture prompt', name: 'end picture prompt', field: 'end' },
  negative: { head: 'What to keep out', name: 'keep-out prompt', field: 'negative' },
  vo: { head: 'Narrator line', name: 'narrator line', field: 'vo', column: 'Voice-over', ask: 'What should change in this line?' },
  // The beat table's cells, a note on one field of the shot each; the picture is the frame itself.
  // column is the table's name for it, which the Notes list shows after the shot.
  time: { head: 'Time', name: 'time', field: 'duration', script: true, column: 'Time', ask: 'What should change in its time?' },
  part: { head: 'Beat', name: 'beat', field: 'part', script: true, column: 'Beat', ask: 'What should change in this beat?' },
  picture: { head: 'Picture', name: 'picture', field: null, script: true, column: 'Picture', ask: 'What should change in the picture?' },
  headline: { head: 'Headline', name: 'headline', field: 'super', script: true, column: 'Headline', ask: 'What should change in the headline?' },
  caption: { head: 'Caption', name: 'caption', field: 'caption', script: true, column: 'Caption', ask: 'What should change in the caption?' },
  sound: { head: 'Sound', name: 'sound', field: 'sfx', script: true, column: 'Sound', ask: 'What should change in the sound?' },
};
const BLOCKOUT_PROMPT = { head: 'Prompt', name: 'prompt', field: null };
// A blockout's text layer has a box per layer for its words, at Text and logo: its kind is 'text:' and
// the layer's id. A note there is on the text layer, about those words.
const TEXT_KIND = 'text:';
// A note on the music line: 'music-mood', 'music-tempo' and so on, or 'music-line' with no line yet.
const MUSIC_NOTE = 'music-';
// A storyboard shot's picture prompt is built from parts, Use, Scene, Set, People, Composition, Camera,
// Light and Avoid, each a line with its own Note: its kind is 'part:' and the part's key, its field that
// part of the shot's start.
const PART_KIND = 'part:';
// A line of a talk, on a storyboard shot with more than one: 'vo-' and its place in the shot, from 0. A
// shot's only line is 'vo'.
const LINE_KIND = 'vo-';
const QUOTE_FLASH_MS = 1600;

// The note open under a prompt box: { label, kind, quote, text, pin }, pin the saved note it edits or null.
let promptEditor = null;
// Each prompt box's text element and the prompt it shows.
const promptSources = new WeakMap();
// The words selected in a box when a Note button was pressed: a tap may clear the selection before
// the click lands.
let pressedQuote = null;
// The Notes list's row of each prompt note, to mark the one open.
const promptRows = new WeakMap();
const quoteButton = document.createElement('button');
quoteButton.type = 'button';
quoteButton.className = 'prompt-quote';
quoteButton.textContent = 'Add note';
quoteButton.hidden = true;
document.body.append(quoteButton);
// The selection when Add note was pressed, as a tap may clear it before the click lands.
let pressedSelection = null;
// The editor stays one element, so a panel drawn again keeps what is typed and where the caret is.
const promptEditorBox = buildPromptEditor();

function promptKind(kind) {
  if (String(kind).startsWith(PART_KIND)) {
    const key = kind.slice(PART_KIND.length);
    const head = pretty(key);
    return { head, name: 'picture prompt, ' + head + ' part', place: 'Picture prompt · ' + head, field: 'start.' + key, ask: 'What should change in this part?' };
  }
  if (isTextKind(kind)) {
    const head = pretty(kind.slice(TEXT_KIND.length));
    return { head, name: head.toLowerCase(), place: 'Text layer · ' + head, field: null, ask: 'What should change in these words?' };
  }
  if (String(kind).startsWith(LINE_KIND)) {
    const at = Number(kind.slice(LINE_KIND.length));
    return { head: 'Line ' + (at + 1), name: 'line ' + (at + 1), place: 'Line ' + (at + 1), field: 'lines[' + at + '].vo', ask: PROMPT_KINDS.vo.ask };
  }
  if (BOARD && isMusicKind(kind)) {
    const part = kind.slice(MUSIC_NOTE.length);
    const name = BOARD.music.parts[part];
    if (!name) return { head: 'Music', name: 'music', field: 'music', ask: 'What should the music feel like, how fast, and what plays it?' };
    return { head: 'Music · ' + name, name: 'music ' + name.toLowerCase(), field: 'music.' + part, ask: 'What should change in the music\'s ' + name.toLowerCase() + '?' };
  }
  return BOARD ? PROMPT_KINDS[kind] : BLOCKOUT_PROMPT;
}

function lineKind(shot, line) {
  return shot.lines.length > 1 ? LINE_KIND + line.k : 'vo';
}

function isLineKind(kind) {
  return kind === 'vo' || String(kind).startsWith(LINE_KIND);
}

// What a prompt note is on, for the agent, and the field of the shot to change: who says the line, on a
// board that names its speakers.
function noteTarget(kind, shot) {
  const { name, field } = promptKind(kind);
  if (!shot?.lines || !isLineKind(kind)) return { name, field };
  if (kind === 'vo' && shot.lines.length > 1) return { name: 'the talk', field: 'lines' };
  const line = kind === 'vo' ? shot.lines[0] : shot.lines[Number(kind.slice(LINE_KIND.length))];
  return { name: kind === 'vo' ? line?.name + '\'s line' : name + (line ? ', ' + line.name : ''), field };
}

function isMusicKind(kind) {
  return String(kind).startsWith(MUSIC_NOTE);
}

// A note on a cell of the beat table, other than the narrator's line, which is a prompt too.
function isScriptKind(kind) {
  return Boolean(BOARD && PROMPT_KINDS[kind]?.script);
}

function isTextKind(kind) {
  return String(kind).startsWith(TEXT_KIND);
}

// The words of a selection, on one line.
function cleanQuote(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

// The prompt box or note source with a selection in it: { text, words, rect }, or null.
function selectedPrompt() {
  const selection = getSelection();
  if (!selection || !selection.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const node = range.commonAncestorContainer;
  const text = (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement)?.closest('.prompt-text[data-prompt], .note-source[data-prompt]');
  const words = cleanQuote(selection.toString());
  if (!text || !words) return null;
  const rects = range.getClientRects();
  return { text, words, rect: rects[rects.length - 1] ?? range.getBoundingClientRect() };
}

// A quote that is the whole prompt says nothing more than a note on the prompt.
function quoteIn(text, words) {
  return words && cleanQuote(promptSources.get(text)) !== words ? words : '';
}

// The words selected in the box or note source of a prompt, as a note's quote, or ''.
function selectedQuote(label, kind) {
  const found = selectedPrompt();
  return found && found.text.dataset.prompt === kind && found.text.dataset.label === label ? quoteIn(found.text, found.words) : '';
}

// A box's text: the prompt, with the words its notes quote marked.
function makePromptText(label, kind, text, name) {
  const box = document.createElement('div');
  box.className = 'prompt-text';
  box.tabIndex = 0;
  box.setAttribute('role', 'textbox');
  box.setAttribute('aria-readonly', 'true');
  box.setAttribute('aria-multiline', 'true');
  box.setAttribute('aria-label', name);
  setPromptText(box, label, kind, text);
  return box;
}

function setPromptText(box, label, kind, text) {
  box.dataset.label = label ?? '';
  box.dataset.prompt = kind;
  promptSources.set(box, text ?? '');
  markPromptText(box);
}

// The first place of each quote in the text, merged where they overlap, as <mark>.
function markPromptText(box) {
  // Words being typed stay as they are.
  if (box.dataset.editing) return;
  const text = promptSources.get(box) ?? '';
  const quotes = promptNotesOn(box.dataset.label, box.dataset.prompt).map(function quoteOf(pin) { return pin.quote; });
  if (promptEditor && promptEditor.label === box.dataset.label && promptEditor.kind === box.dataset.prompt) quotes.push(promptEditor.quote);
  const spans = quotes.filter(Boolean).map(function spanOf(quote) {
    const at = findQuote(text, quote);
    return at ? [at.from, at.to] : null;
  }).filter(Boolean).sort(function byStart(a, b) { return a[0] - b[0]; });
  const merged = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else merged.push(span.slice());
  }
  const parts = [];
  let at = 0;
  for (const [from, to] of merged) {
    if (from > at) parts.push(text.slice(at, from));
    const mark = document.createElement('mark');
    mark.textContent = text.slice(from, to);
    parts.push(mark);
    at = to;
  }
  parts.push(text.slice(at));
  box.replaceChildren(...parts);
}

// Where a quote sits in a prompt, whatever the spaces between its words: { from, to }, or null.
function findQuote(text, quote) {
  const pattern = cleanQuote(quote).split(' ').map(function escape(word) { return word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('\\s+');
  const found = pattern ? new RegExp(pattern).exec(text) : null;
  return found ? { from: found.index, to: found.index + found[0].length } : null;
}

// The Note button of a box's head.
function promptNoteButton(getLabel, kind) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-button prompt-note-button';
  button.textContent = 'Note';
  button.title = isTextKind(kind) ? 'A note on these words, on the text layer. Select words first to quote them' : 'A note on this prompt. Select words in it first to quote them';
  wirePromptNoteButton(button, getLabel, kind);
  return button;
}

function wirePromptNoteButton(button, getLabel, kind) {
  button.addEventListener('pointerdown', function onPress() {
    pressedQuote = selectedQuote(getLabel(), kind);
  });
  button.addEventListener('click', function onNote() {
    const quote = selectedQuote(getLabel(), kind) || pressedQuote || '';
    pressedQuote = null;
    getSelection()?.removeAllRanges();
    openPromptNote({ label: getLabel(), kind, quote, pin: null });
  });
}

// A whole prompt box for the shot panel: the head with Note, the text, and the notes under it.
function promptBox(label, kind, text, name) {
  const box = document.createElement('section');
  box.className = 'prompt-box';
  const head = document.createElement('div');
  head.className = 'prompt-head';
  const title = document.createElement('h4');
  title.className = 'prompt-title';
  title.textContent = promptKind(kind).head;
  head.append(title, promptNoteButton(function labelOf() { return label; }, kind));
  box.append(head, makePromptText(label, kind, text, name), makePromptNotes(label, kind));
  return box;
}

// Under a box: its saved notes, then the open note. openOnly holds the open note alone, for a note
// source whose marks show its saved notes.
function makePromptNotes(label, kind, openOnly = false) {
  const list = document.createElement('div');
  list.className = 'prompt-notes';
  if (openOnly) list.dataset.openOnly = 'true';
  setPromptNotes(list, label, kind);
  return list;
}

function setPromptNotes(list, label, kind) {
  list.dataset.label = label ?? '';
  list.dataset.prompt = kind;
  fillPromptNotes(list);
}

function fillPromptNotes(list) {
  const { label, prompt: kind } = list.dataset;
  const open = promptEditor && promptEditor.label === label && promptEditor.kind === kind;
  const saved = list.dataset.openOnly ? [] : promptNotesOn(label, kind);
  const rows = saved.filter(function isClosed(pin) { return !open || promptEditor.pin !== pin; }).map(function rowOf(pin) {
    return promptNoteRow(pin, false, function onRow() { openPromptNote({ label, kind, quote: pin.quote, pin }); });
  });
  list.replaceChildren(...rows, ...(open ? [promptEditorBox.box] : []));
  list.hidden = !list.childElementCount;
}

function promptNotesOn(label, kind) {
  return notes.pins.filter(function isOn(pin) { return pin.prompt === kind && pin.label === label; });
}

// A note source's marks: a numbered badge a saved note on it, as in the Notes list, each opening its
// note. data-open says a note on it is open.
function makePromptMarks(label, kind) {
  const marks = document.createElement('span');
  marks.className = 'prompt-marks';
  marks.dataset.label = label ?? '';
  marks.dataset.prompt = kind;
  fillPromptMarks(marks);
  return marks;
}

function fillPromptMarks(marks) {
  const { label, prompt: kind } = marks.dataset;
  marks.dataset.open = String(Boolean(promptEditor && promptEditor.label === label && promptEditor.kind === kind));
  const pins = promptNotesOn(label, kind);
  marks.replaceChildren(...pins.map(function markOf(pin) {
    const mark = document.createElement('button');
    mark.type = 'button';
    mark.className = 'prompt-mark';
    mark.dataset.open = String(promptEditor?.pin === pin);
    mark.title = 'Note ' + pinNumber(pin) + (pin.quote ? ', on “' + pin.quote + '”' : '') + ': ' + pin.text;
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.dataset.sent = String(pin.sent);
    badge.textContent = String(pinNumber(pin));
    mark.append(badge);
    mark.addEventListener('click', function onMark() {
      openPromptNote({ label, kind, quote: pin.quote, pin });
      showPromptRow(pin);
    });
    return mark;
  }));
  marks.hidden = !pins.length;
}

// The open note's row in the Notes list, scrolled to where it shows.
function showPromptRow(pin) {
  const row = [...notesList.querySelectorAll('.prompt-note-row')].find(function isIt(other) { return promptRows.get(other) === pin; });
  if (row?.checkVisibility()) row.scrollIntoView({ block: 'nearest' });
}

// Every box and list on the page, drawn again from the notes and the open note. The open note goes in
// the last list of its prompt it is put in, so lists on screen come last: a prompt shown in two places,
// one of them hidden, opens its note in the one on screen.
function renderPromptNotes() {
  const focus = holdPromptFocus();
  for (const box of document.querySelectorAll('.prompt-text[data-prompt]')) markPromptText(box);
  for (const marks of document.querySelectorAll('.prompt-marks[data-prompt]')) fillPromptMarks(marks);
  for (const row of notesList.querySelectorAll('.prompt-note-row')) {
    if (promptEditor?.pin && promptRows.get(row) === promptEditor.pin) row.setAttribute('aria-current', 'true');
    else row.removeAttribute('aria-current');
  }
  const lists = [...document.querySelectorAll('.prompt-notes[data-prompt]')];
  for (const list of lists.sort(function shownLast(a, b) { return Number(onScreen(a)) - Number(onScreen(b)); })) fillPromptNotes(list);
  focus();
}

function onScreen(list) {
  return Boolean(list.parentElement?.checkVisibility());
}

// Call before a panel is drawn again; call what it returns after, and a note being typed keeps focus
// and its caret.
function holdPromptFocus() {
  const field = promptEditorBox.field;
  if (document.activeElement !== field) return function noFocus() {};
  const { selectionStart, selectionEnd } = field;
  return function refocus() {
    if (!field.isConnected || document.activeElement === field) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(selectionStart, selectionEnd);
  };
}

function buildPromptEditor() {
  const box = document.createElement('form');
  box.className = 'prompt-note';
  const quote = document.createElement('q');
  quote.className = 'prompt-note-quote';
  const field = document.createElement('textarea');
  field.rows = 2;
  const actions = document.createElement('div');
  actions.className = 'prompt-note-actions';
  const save = document.createElement('button');
  save.type = 'submit';
  save.className = 'button primary';
  save.textContent = 'Save note';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'button';
  cancel.textContent = 'Cancel';
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'button end';
  remove.textContent = 'Delete';
  const keys = document.createElement('span');
  keys.className = 'prompt-note-keys';
  keys.innerHTML = '<kbd>↵</kbd> save <kbd>Esc</kbd> cancel';
  actions.append(save, cancel, keys, remove);
  // Its images: a tray under the text, and paste and drop on the box.
  const tray = imageTray(function promptDraft() { return promptEditor; }, function onPromptImages(changed, open) {
    if (!changed || !open?.kept) return;
    open.kept.sent = false;
    saveNotes();
  });
  wireImageDrops(box, field, tray);
  box.append(quote, field, tray.tray, actions);
  box.addEventListener('submit', function onSave(event) {
    event.preventDefault();
    closePromptNote(true);
  });
  cancel.addEventListener('click', function onCancel() { closePromptNote(false); });
  remove.addEventListener('click', deletePromptNote);
  field.addEventListener('input', function onType() { if (promptEditor) promptEditor.text = field.value; });
  field.addEventListener('keydown', function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closePromptNote(false);
    }
    else if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      event.stopPropagation();
      closePromptNote(true);
    }
  });
  return { box, quote, field, remove, tray };
}

// Opens the note under a prompt box, for a new note or a saved one, text what a new one starts with.
// Another note open is kept, with what is typed in it.
function openPromptNote({ label, kind, quote, pin, text }) {
  closeNote(true);
  if (promptEditor) commitPromptNote();
  promptEditor = { label, kind, quote: quote ?? '', text: pin?.text ?? text ?? '', pin: pin ?? null, images: [...(pin?.images ?? [])], uploading: 0, sent: Boolean(pin?.sent) };
  const { quote: quoted, field, remove, tray } = promptEditorBox;
  tray.render();
  quoted.textContent = promptEditor.quote;
  quoted.hidden = !promptEditor.quote;
  field.value = promptEditor.text;
  field.placeholder = promptKind(kind).ask ?? 'What should change in this prompt?';
  field.setAttribute('aria-label', 'Note on the ' + promptKind(kind).name + (promptEditor.quote ? ', on “' + promptEditor.quote + '”' : ''));
  remove.hidden = !pin;
  renderPromptNotes();
  if (!field.isConnected) return;
  field.focus({ preventScroll: true });
  field.setSelectionRange(field.value.length, field.value.length);
  promptEditorBox.box.scrollIntoView({ block: 'nearest' });
}

// Saves the open note: an empty one saves nothing, and a changed one is not sent yet.
function commitPromptNote() {
  const { label, kind, quote, pin, images } = promptEditor;
  const text = noteWords(promptEditor.text.trim(), images);
  if (!text) return;
  // A note on a layer's words is on the text layer over its result, as a pin on With text is.
  const layer = isTextKind(kind) ? { layer: 'text', result: TEXTS[label]?.result ?? null } : {};
  if (!pin) {
    promptEditor.kept = { label, device: 'image', ...WHOLE_SCREEN, prompt: kind, ...layer, ...(quote ? { quote } : {}), text, images, sent: false };
    notes.pins.push(promptEditor.kept);
  }
  else {
    if (pin.text !== text || !sameImages(pin.images, images)) Object.assign(pin, { text, sent: false });
    pin.images = images;
    promptEditor.kept = pin;
  }
  saveNotes();
}

// keep saves what is typed; Esc and Cancel drop it.
function closePromptNote(keep) {
  if (!promptEditor) return;
  if (keep) commitPromptNote();
  promptEditor = null;
  if (promptEditorBox.box.contains(document.activeElement)) document.activeElement.blur();
  renderPromptNotes();
  followPendingRound();
}

function deletePromptNote() {
  const pin = promptEditor?.pin;
  promptEditor = null;
  notes.pins = notes.pins.filter(function isOther(other) { return other !== pin; });
  saveNotes();
  followPendingRound();
}

// From the Notes list: the prompt's shot is on screen already. The panel shows the box, open at the
// note, and the box flashes.
function revealPrompt(pin) {
  document.dispatchEvent(new CustomEvent('studio:prompt', { detail: { kind: pin.prompt } }));
  if (isScriptKind(pin.prompt) || isMusicKind(pin.prompt) || (isLineKind(pin.prompt) && ['script', 'sound'].includes(boardView))) {
    if (phoneLayout()) setSheet(null);
  }
  else if (phoneLayout()) setSheet('image');
  else if (!imagePanelShown()) setImagePanel(true, true);
  openPromptNote({ label: pin.label, kind: pin.prompt, quote: pin.quote, pin });
  // A note source, such as a beat table's cell, before a prompt box that shows the same words.
  const boxes = [...document.querySelectorAll('.note-source[data-prompt]'), ...document.querySelectorAll('.prompt-text[data-prompt]')].filter(function isIt(box) { return box.dataset.prompt === pin.prompt && box.dataset.label === pin.label; });
  const text = boxes.find(function shown(box) { return box.checkVisibility(); }) ?? boxes[0];
  if (!text) return;
  text.scrollIntoView({ block: 'center' });
  if (promptEditorBox.box.isConnected) promptEditorBox.box.scrollIntoView({ block: 'nearest' });
  text.dataset.flash = 'true';
  setTimeout(function endFlash() { delete text.dataset.flash; }, QUOTE_FLASH_MS);
}

// "Shot 1 · Picture prompt", "3 · Turn · Voice-over" for a beat table's column, or in a blockout
// "A Hero · Prompt": where the note is, in the Notes list.
function promptPlace(pin) {
  if (BOARD && isMusicKind(pin.prompt)) return (BOARD.boards.length > 1 ? variantName(splitLabel(pin.label).name) + ' · ' : '') + promptKind(pin.prompt).head;
  const shot = BOARD?.shots[pin.label];
  if (shot && PROMPT_KINDS[pin.prompt]?.column) return shot.n + ' · ' + (shot.beat || pretty(shot.id)) + ' · ' + PROMPT_KINDS[pin.prompt].column;
  if (shot) return 'Shot ' + shot.n + ' · ' + (promptKind(pin.prompt).place ?? promptKind(pin.prompt).head);
  const { name, screen } = splitLabel(pin.label);
  return [variantName(name), screen === 'Default' ? '' : pretty(screen), promptKind(pin.prompt).place ?? promptKind(pin.prompt).head].filter(Boolean).join(' · ');
}

// A row of the Notes list, or of a box's notes: the place, the quote, then the note.
function promptNoteRow(pin, numbered, onClick) {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'note-row prompt-note-row';
  row.title = promptPlace(pin);
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = String(pinNumber(pin));
  badge.dataset.sent = String(pin.sent);
  const body = document.createElement('span');
  body.className = 'note-body';
  const place = document.createElement('span');
  place.className = 'note-place';
  place.textContent = promptPlace(pin);
  const standing = standingNodes(pin);
  if (standing) place.append(' ', standing.chip);
  body.append(place);
  if (pin.quote) {
    const quote = document.createElement('q');
    quote.className = 'note-quote';
    quote.textContent = pin.quote;
    body.append(quote);
  }
  const text = document.createElement('span');
  text.className = 'note-text';
  text.textContent = pin.text;
  body.append(text, ...[noteThumbs(pin.images)].filter(Boolean), ...(standing?.reply ? [standing.reply] : []));
  if (numbered) row.append(badge);
  else row.dataset.inline = 'true';
  row.append(body);
  row.addEventListener('click', onClick);
  promptRows.set(row, pin);
  return row;
}

// The message's lines for prompt notes: "Shot 1 (Hook) · picture prompt, on “a single bare bulb”: make
// it two warm pendant lights.", with the field to change, then what to do with them.
function promptNoteLines(picked) {
  const pins = picked.pins.filter(function isPrompt(pin) { return isPromptPin(pin) && !isTextKind(pin.prompt) && !isScriptKind(pin.prompt) && !isMusicKind(pin.prompt); }).sort(byPlace);
  if (!pins.length) return [];
  const lines = ['', '## Prompt notes', ''];
  for (const pin of pins) {
    const shot = BOARD?.shots[pin.label];
    const { name, screen } = splitLabel(pin.label);
    const subject = shot ? 'Shot ' + shot.n + ' (' + (shot.beat || pretty(shot.id)) + ')' : variantName(name) + (screen === 'Default' ? '' : ', ' + pretty(screen));
    lines.push('- Pin ' + pinNumber(pin) + ', ' + subject + ' · ' + noteTarget(pin.prompt, shot).name + (pin.quote ? ', on “' + pin.quote + '”' : '') + ': ' + pin.text.replace(/\n/g, '\n  '), ...referenceLines(pin));
    lines.push(shot ? '  Field: "' + noteTarget(pin.prompt, shot).field + '" of shot ' + shot.id + ' in ' + FOLDER + '/' + ROUND + '/' + name + '.board.json.' : '  Prompt of ' + FOLDER + '/' + ROUND + '/' + pin.label + '.*, from the Style paragraph in brief.md and the labels of the regions.');
  }
  const onParts = pins.some(function isPart(pin) { return String(pin.prompt).startsWith(PART_KIND); });
  lines.push('', BOARD
    ? 'Apply a prompt note to that field of the shot in the next round, not to its frame or scene, and say in brief.md what changed.' + (onParts ? ' A field such as "start.camera" is that part of the shot\'s start; write start as parts first when it is one line. Words the skill adds to a part, such as a person\'s look or the default look of people and places, change in cast.json or brief.md.' : '') + ' A picture, clip or voice made from the old words stays as it is; make a new one only when the user presses its button.'
    : 'Apply a prompt note where its words come from: the Style paragraph in brief.md, or a region\'s label. Build the round again so the prompt changes, and say in brief.md what changed. Generate nothing until the user presses Generate.');
  return lines;
}

// The message's lines for notes on the beat table's cells: "Shot 3 (Reminder) · headline, on “Never
// miss”: shorter.", with the field to change, or for the picture the frame, then what to do with them.
function scriptNoteLines(picked) {
  const pins = picked.pins.filter(function isScript(pin) { return isScriptKind(pin.prompt); }).sort(byPlace);
  if (!pins.length) return [];
  const lines = ['', '## Notes on the script', ''];
  for (const pin of pins) {
    const shot = BOARD.shots[pin.label];
    const { name } = splitLabel(pin.label);
    if (!shot) continue;
    const kind = promptKind(pin.prompt);
    lines.push('- Pin ' + pinNumber(pin) + ', Shot ' + shot.n + ' (' + (shot.beat || pretty(shot.id)) + ') · ' + kind.name + (pin.quote ? ', on “' + pin.quote + '”' : '') + ': ' + pin.text.replace(/\n/g, '\n  '), ...referenceLines(pin));
    lines.push(kind.field
      ? '  Field: "' + kind.field + '" of shot ' + shot.id + ' in ' + FOLDER + '/' + ROUND + '/' + name + '.board.json.'
      : '  Frame: ' + (shot.drawn ? FOLDER + '/' + ROUND + '/' + pin.label + '.*' : 'none yet; the shot\'s action in ' + FOLDER + '/' + ROUND + '/' + name + '.board.json') + '.');
  }
  lines.push('', 'Apply each to that field of the shot in the next round, keeping the copy rules of the storyboard skill, and say in brief.md what changed. A new headline comes with its three options.');
  return lines;
}

// The message's lines for notes on the music line: "Pin 4, Music · tempo, on “118 bpm”: a little
// faster.", with the field to change, then what to do with them.
function musicNoteLines(picked) {
  const pins = picked.pins.filter(function isMusic(pin) { return BOARD && isMusicKind(pin.prompt); }).sort(byPlace);
  if (!pins.length) return [];
  const lines = ['', '## Notes on the music', ''];
  for (const pin of pins) {
    const kind = promptKind(pin.prompt);
    lines.push('- Pin ' + pinNumber(pin) + ', ' + promptPlace(pin) + (pin.quote ? ', on “' + pin.quote + '”' : '') + ': ' + pin.text.replace(/\n/g, '\n  '));
    lines.push('  Field: "' + kind.field + '" in ' + FOLDER + '/' + ROUND + '/' + splitLabel(pin.label).name + '.board.json.');
  }
  lines.push('', 'Apply each to that part of the board\'s music line in the next round, and say in brief.md what changed. Music made from the old line stays as it is; make new music only when the user presses Make in Sound & voice, or Make all.');
  return lines;
}

function isPromptPin(pin) {
  return Boolean(pin.prompt);
}

// "Add note", beside words selected in a box or note source: under them, as a phone's own menu for a
// selection sits over it.
function placeQuoteButton() {
  const found = selectedPrompt();
  quoteButton.hidden = !found;
  if (!found) return;
  const width = quoteButton.offsetWidth;
  const height = quoteButton.offsetHeight;
  const left = Math.max(8, Math.min(found.rect.right - width / 2, innerWidth - width - 8));
  const below = found.rect.bottom + 6;
  quoteButton.style.left = left + 'px';
  quoteButton.style.top = (below + height > innerHeight - 8 ? found.rect.top - height - 6 : below) + 'px';
}

let quoteQueued = false;
function queueQuoteButton() {
  if (quoteQueued) return;
  quoteQueued = true;
  requestAnimationFrame(function onFrame() {
    quoteQueued = false;
    placeQuoteButton();
  });
}

document.addEventListener('selectionchange', queueQuoteButton);
document.addEventListener('scroll', queueQuoteButton, { capture: true, passive: true });
window.addEventListener('resize', queueQuoteButton);
// A press keeps the selection, so the click still finds it; a tap may clear it, so it is kept too.
quoteButton.addEventListener('mousedown', function onPress(event) { event.preventDefault(); });
quoteButton.addEventListener('pointerdown', function onPress() { pressedSelection = selectedPrompt(); });
quoteButton.addEventListener('click', function onQuote() {
  const found = selectedPrompt() ?? pressedSelection;
  pressedSelection = null;
  if (!found) return;
  getSelection().removeAllRanges();
  quoteButton.hidden = true;
  openPromptNote({ label: found.text.dataset.label, kind: found.text.dataset.prompt, quote: quoteIn(found.text, found.words), pin: null });
});
