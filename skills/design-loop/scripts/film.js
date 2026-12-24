// The film in the storyboard's Ready to post view (key X or F), under ready.js's posts, added after
// motion.js and before make.js in a board round: the whole film of the board on screen, rendered on this
// Mac with HyperFrames at no cost through the storyboard skill's render.mjs, at full quality. Before any
// render it says the film needs one, with Render film, which starts only on its press, its progress in
// plain words with Cancel. Done, the film plays here beside a quiet Download film link, Render again,
// its facts in one line, a note when the board changed
// since it was made, its loudness against the aim of about -15 LUFS, the HyperFrames version and a
// still a shot that plays from it. Under it, in plain words, what the film shows in place of what is
// still missing, one line on the music bed and one on the subtitles; last, folded, the files for
// another editor, which the agent writes to final/. This is the one place the film is saved from.
// Each render is checked by itself while the film can already be watched (film-check.mjs): under its facts,
// « Checking the film… », then a quiet « Checked » that unfolds what was checked, or « 2 things to check in
// the film », which opens checks.js's list, where a press goes to the moment.
// render.mjs also renders a quick draft, for an agent that asks for one; the studio shows the film.

const FILM_QUALITY = 'final';
const FILM_LOUDNESS = -15;

const filmView = element('section', 'film-view');
filmView.id = 'film-view';
filmView.setAttribute('aria-label', 'Ready to post');
// The posts stay as they are while the film's part is drawn again, so a caption being typed keeps its caret.
const filmBody = element('div', 'film-body');
filmView.append(readyElementView(), filmBody);
centre.insertBefore(filmView, timeline);
// Files for another editor: folded until opened, for this page.
let handoffOpen = false;
// What the film's check looked at, folded the same way.
let checkedOpen = false;
// Saving the film on screen: null, or { key, state, share }. state is 'getting' while its bytes come,
// share of them so far, 'ready' once a phone holds them and the share sheet waits for a tap, or 'path'
// when this page cannot save it and shows where it is instead.
let filmSave = null;
// A phone's copy of the film for the share sheet, { key, file }, so a second tap shares it at once.
let filmHeld = null;

// The start picture each filmed shot with no clip shows in the studio, for the film to show the same.
function filmPictures(board) {
  const pictures = {};
  for (const label of board.labels) {
    const shot = BOARD.shots[label];
    if (shot.kind === 'motion' || hasClip(shot)) continue;
    const result = chosenResult(label);
    if (result) pictures[label] = result.file;
  }
  return pictures;
}

// What is wrong with the voice the film would have, in plain words: a line missing or cut short, or the free
// draft voice in it. Said over the film before one is made, as render.mjs refuses it without anyway. The same
// reading as take-check.mjs's voiceFaults.
function filmWarnings(board) {
  const played = playedTake(board);
  const takes = board.speakers && (!played || played.scene) ? board.speakers.map(function takeOf(speaker) { return speaker.takes.find(function isPlayed(take) { return take.src === speaker.take; }); }) : [played];
  const clips = board.labels.map(function shotOf(label) { return BOARD.shots[label]; }).filter(function isWrong(shot) { return shot.speech?.by === 'clip' && shot.speech.fault; });
  return [...takes.map(function faultOf(take) { return take?.fault; }).filter(Boolean), ...clips.map(function clipFault(shot) { return 'Shot ' + shot.n + ': ' + shot.speech.fault; })];
}

function filmWarning(board) {
  const warnings = filmWarnings(board);
  if (!warnings.length) return null;
  const box = element('section', 'film-warning');
  box.setAttribute('role', 'alert');
  box.append(element('h3', '', 'The voice is not finished'));
  for (const line of warnings) box.append(element('p', '', line));
  const open = element('button', 'tool primary', 'Open Sound & voice');
  open.type = 'button';
  open.dataset.focus = 'open sound';
  open.addEventListener('click', function onOpenSound() { setView('sound'); });
  box.append(open);
  return box;
}

// after runs once the film is in and checked, with how many things its check left open, as Approve and
// send does when the film comes first. The film lands first and plays; its check lands after it.
function renderFilm(after) {
  const board = currentBoard();
  const pictures = filmPictures(board);
  const quality = FILM_QUALITY;
  const anyway = filmWarnings(board).length > 0;
  const command = 'render.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + board.variant + ' --quality ' + quality + (anyway ? ' --anyway' : '') + Object.entries(pictures).map(function pictureArg([label, file]) { return ' --picture ' + label + '=' + file; }).join('');
  const message = ['Render the film of ' + variantName(board.variant) + ' in ' + roundLabel(ROUND + '.html'), '', 'Video folder: ' + FOLDER, 'Round: ' + ROUND + ' (' + FOLDER + '/' + ROUND + '.html)', '', 'Next: use the storyboard skill. Run ' + command + '. It renders the film on this Mac at no cost and builds the round again, so Ready to post plays it.'].join('\n');
  startJob({
    label: board.variant,
    kind: 'render',
    quality,
    model: { name: 'HyperFrames' },
    path: '/render',
    body: { round: ROUND, variant: board.variant, quality, pictures, ...(anyway ? { anyway } : {}) },
    what: 'film render',
    doing: 'Rendering the film',
    expected: board.total * 8 + 20,
    offline: function offline() { copyToClipboard(message, 'message for your agent: the studio isn\'t set up on this Mac. Paste it into your agent'); },
    land: function land(event) {
      board.film ??= { renders: {}, missing: [] };
      board.film.renders[quality] = event.result;
      if (event.result.check) {
        const open = openFilmChecks(board).length;
        if (open) this.done = 'Made the film. ' + filmChecksWords(open) + '.';
        if (open && after) this.done += ' Look before you send it.';
        after?.(open);
      }
      else filmSave = null;
      renderChecks();
      if (boardView === 'export') renderFilmView();
    },
  });
}

// The render's progress: a bar that fills with what HyperFrames says it has done, the step in plain
// words, and Cancel.
function filmProgress(job) {
  const row = element('div', 'film-progress');
  row.dataset.job = job.key;
  const bar = element('div', 'board-progress-bar');
  bar.setAttribute('aria-hidden', 'true');
  bar.append(element('i'));
  const line = element('p', 'film-progress-line');
  line.setAttribute('role', 'status');
  const cancel = element('button', 'text-button', 'Cancel');
  cancel.type = 'button';
  cancel.addEventListener('click', function onCancel() { cancelJob(job.key); });
  row.append(bar, line, cancel);
  moveFilmProgress(row);
  return row;
}

function moveFilmProgress(row) {
  const job = jobs.get(row.dataset.job);
  if (!job) return;
  const share = job.state === 'running' ? Math.max(0.02, job.share ?? 0) : 0;
  row.querySelector('.board-progress-bar i').style.width = (share * 100).toFixed(1) + '%';
  const text = job.state === 'waiting' ? 'Waiting in line' : job.text || 'Starting the render';
  const line = row.querySelector('.film-progress-line');
  if (line.textContent !== text) line.textContent = text;
}

setInterval(function tickFilm() {
  for (const row of document.querySelectorAll('.film-progress')) moveFilmProgress(row);
}, 400);

// "-15.2 LUFS, on the aim of about -15": the loudness against the aim, in words.
function loudnessWords(lufs) {
  if (lufs === null || lufs === undefined) return 'No sound in the film yet.';
  const off = Math.round((lufs - FILM_LOUDNESS) * 10) / 10;
  const value = lufs.toFixed(1).replace('-', '−') + ' LUFS';
  return 'Loudness ' + value + (Math.abs(off) <= 1 ? ', on the aim of about −15.' : ', ' + Math.abs(off) + ' dB ' + (off > 0 ? 'louder' : 'quieter') + ' than the aim of about −15.');
}

// What the check of the film found, for checks.js's list, while the film is of the board as it is now.
function filmChecks(board) {
  const record = board.film?.renders?.final;
  if (!record?.check || filmStale(board, record)) return [];
  return record.check.findings.map(function filmCheck(item) { return { ...item, film: true }; });
}

function openFilmChecks(board) {
  return filmChecks(board).filter(function isOpen(check) { return !check.kept; });
}

function filmChecksWords(count) {
  return count === 1 ? '1 thing to check in the film' : count + ' things to check in the film';
}

function filmClock(at) {
  return Math.floor(at / 60) + ':' + String(Math.floor(at % 60)).padStart(2, '0');
}

// The film at a moment, for a finding: paused there, or a second before for one to be heard.
function showFilmAt(check) {
  if (boardView !== 'export') setView('export');
  const video = filmView.querySelector('.film-video');
  if (!video) return;
  const at = Math.max(0, check.at - (check.id.startsWith('film-voice') ? 1 : 0));
  video.pause();
  const seek = function seek() { video.currentTime = at; };
  if (video.readyState) seek();
  else video.addEventListener('loadedmetadata', seek, { once: true });
  video.scrollIntoView({ block: 'nearest' });
  video.focus({ preventScroll: true });
}

// The check of the film on screen, a line under its facts; nothing for a film rendered before there was
// one, or one the board has moved on from.
function filmCheckLine(board, record, job) {
  if (job?.landed && !record.check) {
    const line = element('p', 'film-check', 'Checking the film…');
    line.setAttribute('role', 'status');
    return [line];
  }
  if (!record.check || filmStale(board, record)) return [];
  const open = openFilmChecks(board).length;
  if (open) {
    const button = element('button', 'text-button film-check film-check-open', filmChecksWords(open));
    button.type = 'button';
    button.dataset.focus = 'film checks';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', 'checks-panel');
    button.addEventListener('click', function onFilmChecks() { setChecksOpen(true); });
    return [button];
  }
  const { checked, skipped, failed } = record.check;
  const head = element('button', 'film-check film-handoff-head');
  head.type = 'button';
  head.dataset.focus = 'checked';
  head.setAttribute('aria-expanded', String(checkedOpen));
  head.setAttribute('aria-controls', 'film-checked');
  head.innerHTML = '<svg class="icon caret" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6.5 8 10l3.5-3.5"/></svg>';
  head.append(element('span', 'label', failed.length ? 'Not fully checked' : 'Checked'));
  head.addEventListener('click', function onChecked() {
    checkedOpen = !checkedOpen;
    renderFilmView();
  });
  const list = element('ul', 'film-checked');
  list.id = 'film-checked';
  list.hidden = !checkedOpen;
  for (const line of checked) list.append(element('li', '', line + '.'));
  for (const line of [...skipped, ...failed]) list.append(element('li', '', 'Not checked. ' + line + '.'));
  return [head, list];
}

// The film Ready to post shows and Download saves, at full quality; null before any render. A draft
// an agent rendered is not the film.
function filmShown(board) {
  return board.film?.renders?.[FILM_QUALITY] ?? null;
}

// Whether the film is done for a board: one rendered from it as it is now.
function filmDone(board) {
  const record = filmShown(board);
  return Boolean(record) && !filmStale(board, record);
}

function filmMegabytes(record) {
  return record.bytes ? (record.bytes / 1e6).toFixed(1) + ' MB' : '';
}

function filmKey(record) {
  return record.src + '?v=' + record.created;
}

// The file name it saves as: <video folder>-<board>-final.mp4.
function filmName(board, record) {
  return [FOLDER.split('/').pop(), board.variant, record.quality].join('-').replace(/[^\w.-]+/g, '-') + '.mp4';
}

// Whether the board changed since the render: the build says so by what the film is made of, and the
// start pictures picked here since count too.
function filmStale(board, record) {
  if (record.stale) return true;
  if (!record.pictures) return false;
  const now = filmPictures(board);
  const then = record.pictures;
  return Object.keys(now).length !== Object.keys(then).length || Object.entries(now).some(function moved([label, file]) { return then[label] !== file; });
}

// How this page saves the film: 'share', a phone's share sheet, to Photos or Files; 'link', from the
// server, which sends it as a file to save; 'studio', a board opened as a file, through the studio server
// on this Mac, as Chrome saves no file such a page links to; 'path', the same with the studio off, so the
// page shows where the film is.
function filmSaveWay() {
  if (SERVED) return canShareFilm() ? 'share' : 'link';
  return studioKnown() ? 'studio' : 'path';
}

function canShareFilm() {
  if (!matchMedia('(pointer: coarse)').matches || typeof navigator.canShare !== 'function') return false;
  try { return navigator.canShare({ files: [new File([''], 'film.mp4', { type: 'video/mp4' })] }); }
  catch { return false; }
}

function setFilmSave(next) {
  filmSave = next;
  if (boardView === 'export') renderFilmView();
}

// Download film, from Ready to post.
async function saveFilm(board, record) {
  const name = filmName(board, record);
  const key = filmKey(record);
  const way = filmSaveWay();
  if (way === 'link') {
    const link = element('a');
    link.href = record.src + '?download=' + encodeURIComponent(name);
    link.download = name;
    link.click();
    showToast('Saving ' + name + ' to Downloads.');
    return;
  }
  // The share sheet's Save film and the path show in Ready to post.
  if ((way === 'share' || way === 'path') && boardView !== 'export') setView('export');
  if (way === 'path') {
    setFilmSave({ key, state: 'path' });
    return;
  }
  if (way === 'share' && filmHeld?.key === key) {
    shareFilm(filmHeld.file, key);
    return;
  }
  if (filmSave?.key === key && filmSave.state === 'getting') return;
  setFilmSave({ key, state: 'getting', share: 0 });
  try {
    const blob = await fetchFilm(way === 'studio' ? studioUrl('/film/' + record.quality) : record.src + '?v=' + encodeURIComponent(record.created), function onShare(share) {
      if (filmSave?.key !== key) return;
      filmSave.share = share;
      const label = filmView.querySelector('.film-download[data-key="' + CSS.escape(key) + '"] .label');
      if (label) label.textContent = filmSaveLabel(key);
    });
    if (way === 'studio') {
      saveFile(blob, name);
      setFilmSave(null);
      return;
    }
    filmHeld = { key, file: new File([blob], name, { type: 'video/mp4' }) };
    shareFilm(filmHeld.file, key);
  }
  catch (error) {
    if (way === 'studio') setFilmSave({ key, state: 'path' });
    else {
      setFilmSave(null);
      showToast('Could not get the film: ' + (error?.message || error));
    }
  }
}

// The film's bytes, the share of them so far told as they come.
async function fetchFilm(url, onShare) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error('the studio answered ' + response.status);
  const total = Number(response.headers.get('content-length')) || 0;
  if (!response.body || !total) return response.blob();
  const reader = response.body.getReader();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onShare(got / total);
  }
  return new Blob(parts, { type: 'video/mp4' });
}

// The share sheet, where Save Video keeps it in Photos and Save to Files in Files. When the tap that
// asked is too long ago, as after a slow phone network, the button waits for one more.
async function shareFilm(file, key) {
  try {
    await navigator.share({ files: [file] });
    setFilmSave(null);
  }
  catch (error) {
    if (error?.name === 'NotAllowedError') setFilmSave({ key, state: 'ready' });
    else {
      setFilmSave(null);
      if (error?.name !== 'AbortError') showToast('Could not share the film: ' + (error?.message || error));
    }
  }
}

function filmSaveLabel(key) {
  if (filmSave?.key !== key) return 'Download film';
  if (filmSave.state === 'getting') return 'Getting the film · ' + Math.round(filmSave.share * 100) + ' %';
  if (filmSave.state === 'ready') return 'Save film';
  return 'Download film';
}


// Where the film is, for a board opened as a file with the studio off, with its path to copy.
function filmPathNote(record) {
  const path = decodeURIComponent(new URL(record.src, location.href).pathname);
  const note = element('div', 'film-path');
  note.setAttribute('role', 'status');
  const copy = element('button', 'tool film-path-copy', 'Copy path');
  copy.type = 'button';
  copy.dataset.focus = 'copy path';
  copy.addEventListener('click', function onCopyPath() { copyToClipboard(path, 'path. In Finder, press ⇧⌘G and paste it'); });
  note.append(element('p', '', 'Chrome can\'t save the film from a board opened as a file while the studio is off. It is here:'), element('code', 'film-path-file', path), copy);
  return note;
}

// The film's card. The one on screen stays when it is of the same film, with only what is beside the
// film drawn again, so a film that plays plays on.
function filmCard(board, record) {
  const shown = filmBody.querySelector('.film-card');
  const beside = filmBeside(board, record);
  if (shown?.dataset.key === filmKey(record)) {
    const strip = shown.querySelector('.film-stills').scrollLeft;
    shown.querySelector('.film-save').replaceWith(beside[0]);
    shown.querySelector('.film-more').replaceWith(beside[1]);
    shown.querySelector('.film-stills').scrollLeft = strip;
    return shown;
  }
  const card = element('div', 'film-card');
  card.dataset.key = filmKey(record);
  card.dataset.shape = record.size[0] > record.size[1] ? 'wide' : 'tall';
  const video = element('video', 'film-video');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'auto';
  if (record.stills?.[0]) video.poster = record.stills[0].src;
  video.src = record.src + '?v=' + encodeURIComponent(record.created);
  const [width, height] = record.size;
  video.style.aspectRatio = width + ' / ' + height;
  card.append(video, ...beside);
  return card;
}

// Beside the film: Download film, Render again, its facts and its check; then its loudness and a still a shot.
function filmBeside(board, record) {
  const [width, height] = record.size;
  const job = jobOf(board.variant, 'render');
  const key = filmKey(record);
  const download = element('a', 'text-button film-download');
  download.href = record.src;
  download.download = filmName(board, record);
  download.dataset.focus = 'save';
  download.dataset.key = key;
  download.title = 'Save the film as ' + filmName(board, record);
  download.append(element('span', 'label', filmSaveLabel(key)));
  if (filmSave?.key === key && filmSave.state === 'getting') download.setAttribute('aria-busy', 'true');
  download.addEventListener('click', function onDownload(event) {
    event.preventDefault();
    saveFilm(board, record);
  });
  const again = element('button', 'tool film-again', filmWarnings(board).length ? 'Render anyway' : 'Render again');
  again.type = 'button';
  again.dataset.focus = 'again';
  again.disabled = Boolean(job);
  again.title = 'Render the film again from the board as it is now';
  again.addEventListener('click', function onAgain() { renderFilm(); });
  const buttons = element('div', 'film-save-buttons');
  buttons.append(download, again);
  const save = element('div', 'film-save');
  save.append(buttons);
  if (filmSave?.key === key && filmSave.state === 'ready') save.append(element('p', 'film-ready', 'Ready. Tap Save film to keep it in Photos or Files.'));
  if (filmStale(board, record)) save.append(element('p', 'film-stale', 'Made before your last changes.'));
  save.append(element('p', 'film-facts', ['Film', 'MP4', boardSeconds(record.seconds), width + ' × ' + height, filmMegabytes(record)].filter(Boolean).join(' · ')), ...filmCheckLine(board, record, job));
  if (filmSave?.key === key && filmSave.state === 'path') save.append(filmPathNote(record));
  const more = element('div', 'film-more');
  const made = element('p', 'film-made', 'Rendered ' + new Date(record.created).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' with HyperFrames ' + record.hyperframes + '.');
  more.append(element('p', 'film-loudness', loudnessWords(record.lufs)), made);
  const stills = element('ol', 'film-stills');
  stills.setAttribute('aria-label', 'A still a shot');
  for (const still of record.stills ?? []) {
    const item = element('li');
    const button = element('button', 'film-still');
    button.type = 'button';
    button.title = 'Play from shot ' + still.n;
    const image = element('img');
    image.src = still.src;
    image.alt = 'Shot ' + still.n;
    button.append(image, element('span', 'film-still-n', String(still.n)));
    button.addEventListener('click', function onStill() {
      const video = filmView.querySelector('.film-video');
      video.currentTime = still.at;
      video.play().catch(function noPlay() {});
    });
    item.append(button);
    stills.append(item);
  }
  more.append(stills);
  return [save, more];
}

// Before any render: what the film needs, and Render film.
function filmEmpty(board, job) {
  const anyway = filmWarnings(board).length > 0;
  const empty = element('div', 'film-empty');
  empty.append(element('p', 'film-empty-title', 'The film needs a render first.'), element('p', 'film-empty-text', 'It renders on this Mac with HyperFrames, at no cost. Then it is here to download.'));
  const button = element('button', anyway ? 'tool film-render' : 'tool primary film-render');
  button.type = 'button';
  button.dataset.focus = 'render';
  button.disabled = Boolean(job);
  button.title = 'Render the film at full quality' + (studioKnown() ? '' : '. The studio isn\'t set up on this Mac, so this copies a message for your agent');
  button.append(element('span', 'label', anyway ? 'Render anyway' : 'Render film'));
  button.addEventListener('click', function onRender() { renderFilm(); });
  const actions = element('div', 'film-actions');
  actions.append(button);
  empty.append(actions);
  return empty;
}

// Files for another editor, folded: what the agent writes to final/, and Save these files, which sends
// it the job, as Send does, or copies it when no one is listening. The film itself is Download film's.
function handoffSection() {
  const section = element('section', 'film-handoff');
  const head = element('button', 'film-handoff-head');
  head.type = 'button';
  head.id = 'film-handoff-head';
  head.dataset.focus = 'handoff';
  head.setAttribute('aria-expanded', String(handoffOpen));
  head.setAttribute('aria-controls', 'film-handoff-body');
  head.innerHTML = '<svg class="icon caret" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 6.5 8 10l3.5-3.5"/></svg>';
  head.append(element('span', 'label', 'Files for another editor'));
  head.addEventListener('click', function onHandoff() {
    handoffOpen = !handoffOpen;
    renderFilmView();
  });
  const body = element('div', 'film-handoff-body');
  body.id = 'film-handoff-body';
  body.hidden = !handoffOpen;
  const save = element('button', 'tool film-handoff-save', 'Save these files');
  save.type = 'button';
  save.dataset.focus = 'save files';
  save.title = 'Your agent writes them to ' + FOLDER + '/final';
  save.addEventListener('click', function onSaveFiles() { saveHandoff(); });
  body.append(element('p', '', 'Each shot\'s start picture and prompts, shots.md and script.md, into ' + FOLDER + '/final, to make or cut the video somewhere else.'), save);
  section.append(head, body);
  return section;
}

// What the film shows for now in place of what is missing: a line for each filmed shot with no clip,
// by the count the step bar keeps (hasClip), so a clip that lands here counts at once; then the build's
// lines on the graphics and the voice.
function filmMissing(board) {
  const held = board.labels.map(function shotOf(label) { return BOARD.shots[label]; }).filter(function noClip(shot) { return shot.kind !== 'motion' && !hasClip(shot); }).map(function heldLine(shot) {
    if (chosenPicture(shot)) return 'Shot ' + shot.n + noClipWords(shot) + ' so it shows its start picture';
    if (shot.still === 'frame') return 'Shot ' + shot.n + noClipWords(shot) + ' so it shows its start frame';
    return 'Shot ' + shot.n + ' has no clip or picture yet, so it shows its sketch';
  });
  return [...held, ...(board.film?.missing ?? [])];
}

function renderFilmView() {
  const board = currentBoard();
  const record = filmShown(board);
  const focused = filmView.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  const playingFilm = filmView.querySelector('.film-video');
  const kept = playingFilm?.currentTime ?? 0;
  const top = element('div', 'film-top');
  top.append(element('h2', 'make-title', 'The film'));
  const parts = [top];
  parts.push(...[filmWarning(board)].filter(Boolean));
  const job = jobOf(board.variant, 'render');
  if (job && !job.landed) parts.push(filmProgress(job));
  const ended = jobEnds.get(jobKey(board.variant, 'render'));
  if (ended && !job) parts.push(element('p', 'film-failed', 'The last render stopped: ' + ended.text));
  if (record) parts.push(filmCard(board, record));
  else parts.push(filmEmpty(board, job));
  const missing = filmMissing(board);
  const list = element('section', 'film-missing');
  list.append(element('h3', '', missing.length ? 'What the film shows for now' : 'Nothing missing'));
  if (missing.length) {
    const items = element('ul');
    for (const line of missing) items.append(element('li', '', line + '.'));
    list.append(items);
  }
  else list.append(element('p', '', 'Every shot has its clip or its motion graphics.'));
  if (board.film?.music) list.append(element('p', 'film-music', board.film.music + '.'));
  list.append(element('p', 'film-subtitles', board.subtitles?.chunks.length ? 'Subtitles: burned in.' : 'Subtitles: none, since the board has no subtitles track yet.'));
  parts.push(list, handoffSection());
  const card = parts.find(function onScreen(part) { return part.parentElement === filmBody; });
  if (card) {
    const at = parts.indexOf(card);
    for (const part of [...filmBody.children]) if (part !== card) part.remove();
    card.before(...parts.slice(0, at));
    card.after(...parts.slice(at + 1));
  }
  else filmBody.replaceChildren(...parts);
  renderReady();
  const video = filmView.querySelector('.film-video');
  if (video && video !== playingFilm && kept) video.addEventListener('loadedmetadata', function keepTime() { video.currentTime = Math.min(kept, video.duration || kept); }, { once: true });
  if (focused) filmView.querySelector('[data-focus="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
}

