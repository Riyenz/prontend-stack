// What a blockout round adds to the studio. On the concepts page, the kind switch: Photo, Graphic or
// Design, the kind brief.md's Medium line picks, where a click on another kind asks the agent to make the
// concepts again as that kind. In a Design's round, the Design panel: Edit words, which writes the words
// typed on the image into the page through the studio server, and Background, the page's --bg; and
// Export, the step bar's primary, which renders every screen of the variant to final/ and downloads it.
// Opened as a file with no studio server, an edit becomes a note for the agent. Loaded just before
// viewer.js, whose names its functions use once startDesign() runs.

const KIND_WORDS = [
  { kind: 'photo', name: 'Photo', medium: '3D', hint: 'people and places, drawn by an image model', files: '.scene.json 3D scenes' },
  { kind: 'graphic', name: 'Graphic', medium: 'SVG', hint: 'flat art, drawn by an image model', files: 'SVG layouts' },
  { kind: 'design', name: 'Design', medium: 'HTML', hint: 'words and colours, made here, final as you see it', files: 'Design pages, .html at the exact size' },
];
// The tags words may hold, as page.mjs's WORD_TAGS: a region of only these and text is words to edit.
const WORDS_ONLY = ':not(:empty):not(:has(:not(br, span, em, strong, b, i, u, sup, sub, small, mark)))';
const EDIT_STYLE = 'html[data-design-edit] [data-region]' + WORDS_ONLY + ':hover { outline: 2px dashed rgb(217 56 30 / 0.85); outline-offset: 4px; cursor: text; }'
  + ' html[data-design-edit] [data-region][contenteditable] { outline: 2px solid #d9381e; outline-offset: 4px; cursor: text; }';

// Edit words is on; typing, the region open to type in, { region, name, label, before }; designJob, the
// edit or Export the studio server runs, { what, label, started, controller }; exported, the variant
// exported from this page, { variant, file }; edits, what this page changed since it loaded, by label,
// { words: { region: html }, bg }, laid on again each time its screen shows, as the page holds the round
// as it was built; designDone, how the last edit or Export ended, { what, ok, about or text, at }.
let editing = false;
let typing = null;
let designJob = null;
let designDone = null;
let exported = null;
const edits = {};
let hintKind = null;

function designState() {
  return exported?.variant === groups[currentGroup]?.name ? 'exported' : groups.length > 1 ? 'rounds' : 'alone';
}

// An edit being typed or saved, or an Export, holds the tab on this round.
function designBusy() {
  return Boolean(typing) || Boolean(designJob);
}

// Export, the primary of a Design's round: while it runs, its seconds.
function exportAction(words, key) {
  const group = groups[currentGroup];
  if (designJob?.what === 'export') {
    const seconds = Math.round((Date.now() - designJob.started) / 1000);
    return { kind: 'export', label: 'Exporting… ' + seconds + ' s', short: 'Exporting… ' + seconds + ' s', title: 'Rendering every screen of ' + variantName(group.name) + ' at its exact size', key: null, sent: false, busy: true };
  }
  const count = group.screens.length;
  const what = count === 1 ? 'it as a PNG' : 'its ' + count + ' screens as a zip';
  return { kind: 'export', label: words.label, short: words.short, title: 'Render ' + variantName(group.name) + ' at its exact size to ' + FOLDER + '/final and download ' + what + '. Key ' + key, key, sent: false };
}

function frameDocument() {
  try { return frame.contentDocument; }
  catch { return null; }
}

// ---- The kind switch, on the concepts page.

function renderKindSwitch() {
  const strip = document.getElementById('kind-strip');
  strip.hidden = ROUND !== 'concepts';
  if (strip.hidden) return;
  const asked = outbox?.kind && outbox.kind !== MEDIUM.kind ? outbox.kind : null;
  const buttons = KIND_WORDS.map(function makeKind(item) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.kind = item.kind;
    button.textContent = item.name;
    button.title = item.name + ': ' + item.hint + (item.kind === MEDIUM.kind ? '. These concepts are a ' + item.name + '.' : '. Asks your agent to make the concepts again as a ' + item.name + '.');
    button.setAttribute('aria-pressed', String(item.kind === MEDIUM.kind));
    if (item.kind === asked) button.dataset.asked = 'true';
    button.addEventListener('click', function onKind() { askKind(item.kind); });
    for (const type of ['pointerenter', 'focus']) button.addEventListener(type, function onKindHint() { setKindHint(item.kind); });
    for (const type of ['pointerleave', 'blur']) button.addEventListener(type, function onKindHintEnd() { setKindHint(null); });
    return button;
  });
  document.getElementById('kind-switch').replaceChildren(...buttons);
  setKindHint(hintKind);
}

// The line beside the switch: the kind pointed at, else the one asked for, else the one these concepts are.
function setKindHint(kind) {
  hintKind = kind;
  const asked = outbox?.kind && outbox.kind !== MEDIUM.kind ? outbox.kind : null;
  const shown = KIND_WORDS.find(function isShown(item) { return item.kind === (kind ?? asked ?? MEDIUM.kind); });
  const hint = document.getElementById('kind-hint');
  if (!shown) {
    hint.textContent = 'brief.md names no kind yet: pick one.';
    return;
  }
  const state = shown.kind === asked ? ' · asked for, your agent makes them again' : '';
  hint.textContent = shown.name + ': ' + shown.hint + state;
}

// Another kind: a message to the agent to make the concepts again as that kind, sent as notes are.
async function askKind(kind) {
  const chosen = KIND_WORDS.find(function isKind(item) { return item.kind === kind; });
  if (!chosen || kind === MEDIUM.kind || outbox?.kind === kind) return;
  const send = markSent({ pins: [], general: null, pick: null });
  const lines = messageHead('Design notes from the ' + WORDS.skill + ' studio.');
  lines.push('Kind: ' + chosen.name + ', Medium: ' + chosen.medium, '', 'Make the concepts again as a ' + chosen.name + ': ' + chosen.hint + '.', '');
  lines.push('Next: use the ' + WORDS.skill + ' skill. In ' + FOLDER + '/brief.md change the Medium line to Medium: ' + chosen.medium + ' and log it as "- concepts: made again as a ' + chosen.name + '". Then make 3 new concepts in ' + FOLDER + '/concepts/ as ' + chosen.files + ', in place of the files there, build and check the concepts again, and say in one line that they are a ' + chosen.name + ' now.');
  await deliver(lines.join('\n') + '\n', 'your ask for ' + chosen.name + ' concepts', '', { send, next: 'concepts.html', kind });
  renderKindSwitch();
}

// ---- A Design's panel: Edit words and Background.

function canEdit() {
  return DESIGN && !isOlderRound();
}

function setEditing(on) {
  if (on && !canEdit()) {
    showToast('This is an older round: edit the words on ' + placeName(newestRound()) + ', or add notes here.');
    return;
  }
  if (!on) finishWords();
  if (on && annotating) setAnnotating(false);
  // On a phone the canvas shows while editing, so a tap can land on the words.
  if (on && phoneLayout()) setSheet(null);
  editing = on;
  document.body.dataset.editing = String(on);
  frameDocument()?.documentElement.toggleAttribute('data-design-edit', on);
  renderDesignPanel();
}

function wordsRegion(element) {
  const region = element?.closest?.('[data-region]');
  return region && region.matches('[data-region]' + WORDS_ONLY) ? region : null;
}

// Opens a region to type in. It is open before the press lands, so the caret goes where it pressed.
function openWords(region) {
  if (typing?.region === region) return;
  finishWords();
  typing = { region, name: region.dataset.region, label: currentLabel(), before: region.innerHTML };
  region.setAttribute('contenteditable', 'plaintext-only');
  region.addEventListener('blur', finishWords, { once: true });
  setTimeout(function focusWords() {
    if (typing?.region === region && frameDocument()?.activeElement !== region) region.focus();
  }, 0);
  renderDesignPanel();
}

function closeWords() {
  const open = typing;
  typing = null;
  open.region.removeEventListener('blur', finishWords);
  open.region.removeAttribute('contenteditable');
  return open;
}

// Esc: the words as they were.
function cancelWords() {
  if (!typing) return;
  const open = closeWords();
  open.region.innerHTML = open.before;
  open.region.blur();
  renderDesignPanel();
}

// Enter, a click elsewhere or the end of Edit words: the words go into the page, when they changed.
function finishWords() {
  if (!typing) return;
  const open = closeWords();
  const after = open.region.innerHTML;
  renderDesignPanel();
  if (after !== open.before) saveWords(open, after);
}

function saveWords(open, after) {
  (edits[open.label] ??= { words: {} }).words[open.name] = after;
  const said = clip(open.region.innerText, 80);
  if (!studioKnown()) {
    asNote(open.label, open.region, 'Change the words to: "' + said + '"', function undo() { open.region.innerHTML = open.before; delete edits[open.label].words[open.name]; });
    return;
  }
  runDesignJob({ action: 'words', round: ROUND, label: open.label, region: open.name, html: after }, { what: 'words', label: open.label, about: open.name }, function onFailed() {
    delete edits[open.label].words[open.name];
    if (currentLabel() === open.label) open.region.innerHTML = open.before;
  });
}

// The page's background now, as #RRGGBB, or ''.
function shownBackground() {
  const doc = frameDocument();
  const value = doc ? doc.defaultView.getComputedStyle(doc.documentElement).getPropertyValue('--bg').trim() : '';
  return hexOf(value);
}

function hexOf(value) {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  if (short) return ('#' + short[1] + short[1] + short[2] + short[2] + short[3] + short[3]).toUpperCase();
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toUpperCase();
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(value);
  return rgb ? '#' + rgb.slice(1, 4).map(function hex(part) { return Number(part).toString(16).padStart(2, '0'); }).join('').toUpperCase() : '';
}

function setBackground(colour) {
  const label = currentLabel();
  const hex = hexOf(colour);
  if (!label || !hex || hex === shownBackground()) return;
  if (!canEdit()) {
    showToast('This is an older round: change the background on ' + placeName(newestRound()) + ', or add a note here.');
    return;
  }
  const before = edits[label]?.bg;
  (edits[label] ??= { words: {} }).bg = hex;
  layEdits();
  const name = MEDIUM.colours.find(function isColour(item) { return item.hex === hex; })?.name;
  if (!studioKnown()) {
    asNote(label, null, 'Make the background ' + (name ? name + ' ' : '') + hex + '.', function undo() { edits[label].bg = before; layEdits(); });
    return;
  }
  runDesignJob({ action: 'background', round: ROUND, label, colour: hex }, { what: 'background', label, about: name ?? hex }, function onFailed() {
    edits[label].bg = before;
    layEdits();
  });
}

// With no studio server an edit becomes a note on its region, or on the whole image, and the page goes
// back to how it was: the file is not changed.
function asNote(label, element, text, undo) {
  undo();
  renderDesignPanel();
  const pin = element ? aim(element) : { ...WHOLE_SCREEN };
  notes.pins.push({ label, device: document.body.dataset.device, x: pin.x, y: pin.y, w: pin.w, h: pin.h, selector: pin.selector, target: pin.target, whole: pin.whole, text, sent: false });
  saveNotes();
  renderPins();
  showToast('No studio on this Mac to change the file, so it is a note for your agent. Send it with your notes.');
}

// The edits this page made, on the screen on show: the page shows the round as it was built.
function layEdits() {
  const doc = frameDocument();
  const done = edits[currentLabel()];
  if (!doc || !done) return;
  for (const [name, html] of Object.entries(done.words)) {
    const region = doc.querySelector('[data-region="' + CSS.escape(name) + '"]');
    if (region && region !== typing?.region && region.innerHTML !== html) region.innerHTML = html;
  }
  if (done.bg) doc.documentElement.style.setProperty('--bg', done.bg);
  else doc.documentElement.style.removeProperty('--bg');
  renderSwatches();
}

// Runs an edit or Export in the studio server. what is words, background or export; label the screen,
// about what it changes. failed puts the page back when it did not save. Resolves to the result event of
// an Export, else null.
async function runDesignJob(body, { what, label, about }, failed) {
  if (designJob) {
    showToast('One moment: the last change is still being saved.');
    failed?.();
    return null;
  }
  designJob = { what, label, about, started: Date.now(), controller: new AbortController(), text: '' };
  renderDesignPanel();
  renderStep();
  let result = null;
  const ended = await runInStudio('/design', body, {
    signal: designJob.controller.signal,
    onEvent: function onDesignEvent(event) {
      if (event.type === 'status' && designJob) designJob.text = event.text;
      if (event.type === 'result') result = event.result;
      renderDesignPanel();
    },
  });
  designJob = null;
  if (ended && ended.trouble !== 'cancelled') {
    failed?.();
    const why = ended.trouble === 'unreachable' || ended.trouble === 'none' ? 'Couldn\'t reach the studio on this Mac. Ask your agent to start it: serve.mjs start.' : ended.text || 'It stopped with an error.';
    designDone = { what, ok: false, text: why, at: Date.now() };
    showToast((what === 'export' ? 'Not exported. ' : 'Not saved. ') + why);
  }
  else if (!ended) designDone = { what, ok: true, about, at: Date.now() };
  renderDesignPanel();
  renderStep();
  // status.js has the job ended now: the status bar reads it at once, not at the next poll.
  if (pollEver) poll();
  return ended ? null : result;
}

function renderDesignPanel() {
  const body = document.getElementById('design-body');
  body.hidden = !DESIGN;
  if (!DESIGN) return;
  const label = currentLabel();
  if (label) document.getElementById('image-for').textContent = screenName(label);
  const button = document.getElementById('edit-button');
  button.setAttribute('aria-pressed', String(editing));
  button.querySelector('.label').textContent = editing ? 'Editing words' : 'Edit words';
  document.getElementById('edit-hint').textContent = editHint();
  renderSwatches();
}

function editHint() {
  if (!canEdit()) return 'This is an older round. Edit the words on ' + placeName(newestRound()) + ', or add notes here.';
  if (designJob?.what === 'words') return (designJob.text || 'Saving the words of ' + designJob.about) + '…';
  if (designDone?.what === 'words' && Date.now() - designDone.at < 8000) return designDone.ok ? 'Saved the words of ' + designDone.about + ' in the page, its PNG and the round\'s changes.' : 'Not saved: ' + designDone.text;
  if (typing) return 'Type, then press Enter or click away. Esc puts the words back. ⇧↵ makes a new line.';
  const away = studioKnown() ? '' : ' With no studio on this Mac, an edit becomes a note for your agent.';
  return (editing ? 'Click words on the image to change them.' : 'Turn this on, then click words on the image and type.') + ' Moving and resizing are notes for your agent.' + away;
}

function renderSwatches() {
  if (!DESIGN) return;
  const now = shownBackground();
  const colours = MEDIUM.colours ?? [];
  const known = colours.some(function isNow(item) { return item.hex === now; });
  const swatches = colours.map(function makeSwatch(item) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'swatch';
    button.style.setProperty('--swatch', item.hex);
    button.title = item.name + ' ' + item.hex;
    button.setAttribute('aria-label', item.name + ' ' + item.hex);
    button.setAttribute('aria-pressed', String(item.hex === now));
    button.addEventListener('click', function onSwatch() { setBackground(item.hex); });
    return button;
  });
  const custom = document.createElement('label');
  custom.className = 'swatch custom';
  custom.title = 'Another colour';
  custom.dataset.pressed = String(Boolean(now) && !known);
  if (now && !known) custom.style.setProperty('--swatch', now);
  const input = document.createElement('input');
  input.type = 'color';
  input.value = now || '#ffffff';
  input.setAttribute('aria-label', 'Another colour');
  input.addEventListener('change', function onCustom() { setBackground(input.value); });
  custom.append(input);
  document.getElementById('swatches').replaceChildren(...swatches, custom);
  const name = colours.find(function isNow(item) { return item.hex === now; })?.name;
  document.getElementById('background-now').textContent = now ? (name ? name + ' · ' : '') + now : '';
  const saving = designJob?.what === 'background' ? 'Saving the background…' : designDone?.what === 'background' && Date.now() - designDone.at < 8000 ? (designDone.ok ? 'Saved in the page and its PNG.' : 'Not saved: ' + designDone.text) : '';
  document.getElementById('background-hint').textContent = saving || (colours.length ? 'The brand\'s colours, from the brief. ' : 'Add a Colours line to brief.md for the brand\'s colours here. ') + 'Sets this screen\'s background.';
}

// ---- Export.

async function exportDesign() {
  const group = groups[currentGroup];
  if (!group || designJob) return;
  finishWords();
  if (!studioKnown()) {
    const message = messageHead('Export from the blockout studio.').concat(['Variant: ' + group.name, '', 'Next: use the ' + WORDS.skill + ' skill. Run export.mjs ' + FOLDER + '/' + ROUND + ' ' + group.name + ' and give the paths of the PNGs it writes to ' + FOLDER + '/final.']).join('\n') + '\n';
    await copyOut(message, 'Export needs the studio on this Mac, so a message for your agent is copied: paste it in its chat.');
    return;
  }
  const result = await runDesignJob({ action: 'export', round: ROUND, variant: group.name }, { what: 'export', label: group.name, about: group.name });
  if (!result) return;
  exported = { variant: group.name, file: result.file, count: result.files.length };
  renderStep();
  await saveExport(result.file, exportName(result.file));
}

// "lunar-sale_round-2_A-paper.zip": the image, the round and what was exported.
function exportName(file) {
  return FOLDER.split('/').pop() + '_' + ROUND + '_' + file;
}

function canShareFiles() {
  if (!matchMedia('(pointer: coarse)').matches || typeof navigator.canShare !== 'function') return false;
  try { return navigator.canShare({ files: [new File([''], 'image.png', { type: 'image/png' })] }); }
  catch { return false; }
}

// Downloads the export: from a served page as a file the server sends, or on a phone to its share sheet;
// from a file page through the studio server, as Chrome saves no file such a page links to.
async function saveExport(file, name) {
  const type = file.endsWith('.zip') ? 'application/zip' : 'image/png';
  const said = 'Exported ' + (exported.count === 1 ? variantName(exported.variant) : exported.count + ' screens of ' + variantName(exported.variant)) + ' to ' + FOLDER + '/final.';
  try {
    if (SERVED && !canShareFiles()) {
      const link = document.createElement('a');
      link.href = 'final/' + encodeURIComponent(file) + '?download=' + encodeURIComponent(name);
      link.download = name;
      link.click();
      showToast(said + ' Saving ' + name + ' to Downloads.');
      return;
    }
    const response = await fetch(SERVED ? 'final/' + encodeURIComponent(file) : studioUrl('/final/' + encodeURIComponent(file)), { cache: 'no-store' });
    if (!response.ok) throw new Error('the studio answered ' + response.status);
    const blob = await response.blob();
    if (!SERVED) {
      saveFile(blob, name);
      showToast(said + ' Downloaded ' + name + '.');
      return;
    }
    const shared = new File([blob], name, { type });
    const share = async function share() {
      try { await navigator.share({ files: [shared] }); }
      catch (error) {
        if (error?.name === 'NotAllowedError') showToast(said, { label: 'Save', run: share });
        else if (error?.name !== 'AbortError') showToast('Could not share it: ' + (error?.message || error));
      }
    };
    await share();
  }
  catch (error) {
    showToast(said + ' Could not download it: ' + (error?.message || error));
  }
}

// ---- The frame: Edit words hears its presses and keys, and the edits are laid on each screen it shows.

function designFrame() {
  const screenWindow = frame.contentWindow;
  const doc = frameDocument();
  if (!doc?.getElementById('page-style') || doc.documentElement.dataset.designReady) return;
  doc.documentElement.dataset.designReady = 'true';
  const style = doc.createElement('style');
  style.textContent = EDIT_STYLE;
  doc.head.append(style);
  doc.documentElement.toggleAttribute('data-design-edit', editing);
  screenWindow.addEventListener('pointerdown', function onEditPress(event) {
    if (!editing) return;
    const region = wordsRegion(event.target);
    if (region) {
      openWords(region);
      return;
    }
    event.preventDefault();
    finishWords();
    if (event.target.closest?.('[data-region]')) showToast('Only words change here. For the rest, add a note: press C.');
  }, true);
  screenWindow.addEventListener('click', function onEditClick(event) {
    if (editing && !wordsRegion(event.target)) event.preventDefault();
  }, true);
  screenWindow.addEventListener('keydown', function onWordsKey(event) {
    if (!typing) return;
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      const { region } = typing;
      finishWords();
      region.blur();
    }
    else if (event.key === 'Escape') {
      event.preventDefault();
      cancelWords();
    }
  }, true);
  // The screen page puts a new screen in its body: the edits made here go on it again.
  new screenWindow.MutationObserver(function onNewScreen() {
    if (typing && !doc.contains(typing.region)) typing = null;
    layEdits();
  }).observe(doc.body, { childList: true });
  layEdits();
}

// viewer.js calls it once the studio is up, for every blockout: this script comes before viewer.js,
// so the round's step can ask designState() as the studio starts.
function startDesign() {
  frame.addEventListener('load', designFrame);
  designFrame();
  document.addEventListener('studio:show', function onDesignShow() {
    finishWords();
    renderKindSwitch();
    renderDesignPanel();
  });
  document.addEventListener('studio:annotate', function onDesignAnnotate() {
    if (annotating && editing) setEditing(false);
  });
  document.getElementById('edit-button').addEventListener('click', function onEditButton() { setEditing(!editing); });
  for (const row of document.querySelectorAll('.design-key')) row.hidden = !DESIGN;
  renderKindSwitch();
  renderDesignPanel();
}
