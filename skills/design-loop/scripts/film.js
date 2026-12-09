// The storyboard's Export view (key X), added after motion.js and before make.js in a board round: the
// whole film of the board on screen, rendered on this Mac with HyperFrames at no cost through the
// storyboard skill's render.mjs. Before any render it says the film needs one, with Render final and
// Render draft, a quick one to check the cut; each starts only on its press, its progress in plain
// words with Cancel. Done, the film plays here beside Download film, its facts in one line, Render
// again, a note when the board changed since it was made, a still a shot that plays from it, its
// loudness against the aim of about -15 LUFS and the HyperFrames version. Under it, in plain words, what
// the film shows in place of what is still missing, one line on the music bed and one on the subtitles.
// The top bar's Download menu, and the phone's More menu, offer the film too whenever one is rendered.

const FILM_RENDERS = [
  { quality: 'draft', label: 'Render draft', hint: 'Quick, to check the cut', name: 'Draft' },
  { quality: 'final', label: 'Render final', hint: 'Full quality, to post', name: 'Final' },
];
const FILM_LOUDNESS = -15;

const filmView = element('section', 'film-view');
filmView.id = 'film-view';
filmView.setAttribute('aria-label', 'Export');
centre.insertBefore(filmView, timeline);
// The render on screen, draft or final, once the user picks one.
let filmPicked = null;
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

function renderFilm(quality) {
  const board = currentBoard();
  const pictures = filmPictures(board);
  const render = FILM_RENDERS.find(function isQuality(item) { return item.quality === quality; });
  const command = 'render.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + board.variant + ' --quality ' + quality + Object.entries(pictures).map(function pictureArg([label, file]) { return ' --picture ' + label + '=' + file; }).join('');
  const message = ['Render the ' + quality + ' of ' + variantName(board.variant) + ' in ' + roundLabel(ROUND + '.html'), '', 'Video folder: ' + FOLDER, 'Round: ' + ROUND + ' (' + FOLDER + '/' + ROUND + '.html)', '', 'Next: use the storyboard skill. Run ' + command + '. It renders the film on this Mac at no cost and builds the round again, so the Export view plays it.'].join('\n');
  startJob({
    label: board.variant,
    kind: 'render',
    quality,
    model: { name: 'HyperFrames' },
    path: '/render',
    body: { round: ROUND, variant: board.variant, quality, pictures },
    what: render.name.toLowerCase() + ' of the film',
    doing: 'Rendering the ' + quality,
    expected: board.total * (quality === 'final' ? 8 : 4) + 20,
    offline: function offline() { copyToClipboard(message, 'message for your agent: the studio isn\'t set up on this Mac. Paste it into your agent'); },
    land: function land(event) {
      board.film ??= { renders: {}, missing: [] };
      board.film.renders[quality] = event.result;
      filmPicked = quality;
      filmSave = null;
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
  const text = job.state === 'waiting' ? 'Waiting in line' : job.text || 'Starting the ' + job.quality;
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

// The render the Export view shows and Download saves: the one picked, else the final, else the draft;
// null before any render.
function filmShown(board) {
  const renders = board.film?.renders ?? {};
  const quality = renders[filmPicked] ? filmPicked : renders.final ? 'final' : renders.draft ? 'draft' : null;
  return quality ? renders[quality] : null;
}

function filmMegabytes(record) {
  return record.bytes ? (record.bytes / 1e6).toFixed(1) + ' MB' : '';
}

function filmKey(record) {
  return record.src + '?v=' + record.created;
}

// The file name it saves as: <video folder>-<board>-<draft or final>.mp4.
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

// Download film, from the Export view or a Download menu.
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
  // The share sheet's Save film and the path show in the Export view.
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

const DOWNLOAD_ICON = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.25v8M4.75 7.25 8 10.5l3.25-3.25M2.75 13.25h10.5"/></svg>';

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

function filmCard(board, record) {
  const card = element('div', 'film-card');
  card.dataset.shape = record.size[0] > record.size[1] ? 'wide' : 'tall';
  const video = element('video', 'film-video');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'auto';
  if (record.stills?.[0]) video.poster = record.stills[0].src;
  video.src = record.src + '?v=' + encodeURIComponent(record.created);
  const [width, height] = record.size;
  video.style.aspectRatio = width + ' / ' + height;
  const job = jobOf(board.variant, 'render');
  const key = filmKey(record);
  const render = FILM_RENDERS.find(function isQuality(item) { return item.quality === record.quality; });
  const other = FILM_RENDERS.find(function isOther(item) { return item.quality !== record.quality; });
  const download = element('a', 'tool primary film-download');
  download.href = record.src;
  download.download = filmName(board, record);
  download.dataset.focus = 'save';
  download.dataset.key = key;
  download.title = 'Save the ' + render.name.toLowerCase() + ' film as ' + filmName(board, record);
  download.innerHTML = DOWNLOAD_ICON;
  download.append(element('span', 'label', filmSaveLabel(key)));
  if (filmSave?.key === key && filmSave.state === 'getting') download.setAttribute('aria-busy', 'true');
  download.addEventListener('click', function onDownload(event) {
    event.preventDefault();
    saveFilm(board, record);
  });
  const again = element('button', 'tool film-again', 'Render again');
  again.type = 'button';
  again.dataset.focus = 'again';
  again.disabled = Boolean(job);
  again.title = 'Render the ' + render.name.toLowerCase() + ' again from the board as it is now';
  again.addEventListener('click', function onAgain() { renderFilm(record.quality); });
  const buttons = element('div', 'film-save-buttons');
  buttons.append(download, again);
  const save = element('div', 'film-save');
  save.append(buttons);
  if (filmSave?.key === key && filmSave.state === 'ready') save.append(element('p', 'film-ready', 'Ready. Tap Save film to keep it in Photos or Files.'));
  if (filmStale(board, record)) save.append(element('p', 'film-stale', 'Made before your last changes.'));
  save.append(element('p', 'film-facts', [render.name, 'MP4', boardSeconds(record.seconds), width + ' × ' + height, filmMegabytes(record)].filter(Boolean).join(' · ')));
  if (filmSave?.key === key && filmSave.state === 'path') save.append(filmPathNote(record));
  const more = element('div', 'film-more');
  const made = element('p', 'film-made', 'Rendered ' + new Date(record.created).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' with HyperFrames ' + record.hyperframes + '. ');
  const otherButton = element('button', 'text-button film-other', other.label);
  otherButton.type = 'button';
  otherButton.dataset.focus = 'other';
  otherButton.disabled = Boolean(job);
  otherButton.title = other.hint;
  otherButton.addEventListener('click', function onOther() { renderFilm(other.quality); });
  made.append(otherButton);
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
      video.currentTime = still.at;
      video.play().catch(function noPlay() {});
    });
    item.append(button);
    stills.append(item);
  }
  more.append(stills);
  card.append(video, save, more);
  return card;
}

// Before any render: what the film needs, and the two renders, the final first.
function filmEmpty(job) {
  const empty = element('div', 'film-empty');
  empty.append(element('p', 'film-empty-title', 'The film needs a render first.'), element('p', 'film-empty-text', 'It renders on this Mac with HyperFrames, at no cost. Then it is here to download.'));
  const actions = element('div', 'film-actions');
  for (const render of [...FILM_RENDERS].reverse()) {
    const button = element('button', render.quality === 'final' ? 'tool primary film-render' : 'tool film-render');
    button.type = 'button';
    button.dataset.quality = render.quality;
    button.dataset.focus = 'render ' + render.quality;
    button.disabled = Boolean(job);
    button.title = render.hint + (studioKnown() ? '' : '. The studio isn\'t set up on this Mac, so this copies a message for your agent');
    button.append(element('span', 'label', render.label), element('span', 'film-render-hint', render.hint));
    button.addEventListener('click', function onRender() { renderFilm(render.quality); });
    actions.append(button);
  }
  empty.append(actions);
  return empty;
}

// What the film shows for now in place of what is missing: a line for each filmed shot with no clip,
// by the count the step bar keeps (hasClip), so a clip that lands here counts at once; then the build's
// lines on the graphics and the voice.
function filmMissing(board) {
  const held = board.labels.map(function shotOf(label) { return BOARD.shots[label]; }).filter(function noClip(shot) { return shot.kind !== 'motion' && !hasClip(shot); }).map(function heldLine(shot) {
    if (chosenPicture(shot)) return 'Shot ' + shot.n + ' has no clip yet, so it shows its start picture';
    if (shot.still === 'frame') return 'Shot ' + shot.n + ' has no clip yet, so it shows its start frame';
    return 'Shot ' + shot.n + ' has no clip or picture yet, so it shows its sketch';
  });
  return [...held, ...(board.film?.missing ?? [])];
}

function renderFilmView() {
  const board = currentBoard();
  const renders = board.film?.renders ?? {};
  const record = filmShown(board);
  const focused = filmView.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  const playingFilm = filmView.querySelector('.film-video');
  const kept = playingFilm && !playingFilm.paused ? null : playingFilm?.currentTime ?? 0;
  const top = element('div', 'film-top');
  top.append(element('h2', 'make-title', variantName(board.variant) + ' · Export'));
  const parts = [top];
  const job = jobOf(board.variant, 'render');
  if (job) parts.push(filmProgress(job));
  const ended = jobEnds.get(jobKey(board.variant, 'render'));
  if (ended && !job) parts.push(element('p', 'film-failed', 'The last render stopped: ' + ended.text));
  if (record) {
    if (renders.draft && renders.final) {
      const pick = element('div', 'segmented film-pick');
      pick.setAttribute('role', 'group');
      pick.setAttribute('aria-label', 'Render');
      for (const render of FILM_RENDERS) {
        const button = element('button', '', render.name);
        button.type = 'button';
        button.dataset.focus = 'show ' + render.quality;
        button.setAttribute('aria-pressed', String(record.quality === render.quality));
        button.addEventListener('click', function onPick() {
          filmPicked = render.quality;
          renderFilmView();
        });
        pick.append(button);
      }
      parts.push(pick);
    }
    parts.push(filmCard(board, record));
  }
  else parts.push(filmEmpty(job));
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
  parts.push(list);
  filmView.replaceChildren(...parts);
  const video = filmView.querySelector('.film-video');
  if (video && kept) video.addEventListener('loadedmetadata', function keepTime() { video.currentTime = Math.min(kept, video.duration || kept); }, { once: true });
  if (focused) filmView.querySelector('[data-focus="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
}

// The top bar's Download menu and the phone's More menu offer the film whenever one is rendered: each
// time one opens, its row shows or hides by the board on screen.
const filmMenuRows = [document.getElementById('download-film'), document.getElementById('more-film')];
function renderFilmRows() {
  const record = filmShown(currentBoard());
  for (const row of filmMenuRows) {
    row.hidden = !record;
    if (record) row.title = 'Save the ' + record.quality + ' film, ' + [boardSeconds(record.seconds), filmMegabytes(record)].filter(Boolean).join(', ');
  }
}
for (const opener of [document.getElementById('download-more'), document.getElementById('more-button')]) opener.addEventListener('click', renderFilmRows);
document.getElementById('download-film').addEventListener('click', function onMenuFilm() {
  setDownloadMenu(false, false);
  const record = filmShown(currentBoard());
  if (record) saveFilm(currentBoard(), record);
});
document.getElementById('more-film').addEventListener('click', function onMoreFilm() {
  setMoreMenu(false);
  const record = filmShown(currentBoard());
  if (record) saveFilm(currentBoard(), record);
});
