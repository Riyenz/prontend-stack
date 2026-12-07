// The storyboard's Export view (key X), added after motion.js and before make.js in a board round: the
// whole film of the board on screen, rendered on this Mac with HyperFrames at no cost through the
// storyboard skill's render.mjs. Render draft makes a quick one to check the cut, Render final the
// full-quality one to post; each starts only on its press, its progress in plain words with Cancel.
// Done, the film plays here with Download, a still a shot that plays from it, its loudness against the
// aim of about -15 LUFS and the HyperFrames version. Under it, in plain words, what the film shows in
// place of what is still missing, one line on the music bed and one on the subtitles.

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

// The start picture each filmed shot with no clip shows in the studio, for the film to show the same.
function filmPictures(board) {
  const pictures = {};
  for (const label of board.labels) {
    const shot = BOARD.shots[label];
    if (shot.kind === 'motion' || clipToPlay(shot)) continue;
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
    offline: function offline(gone) { copyToClipboard(message, 'message for your agent: ' + (gone ? 'its helper stopped' : 'no helper is running') + '. Paste it into your agent'); },
    land: function land(event) {
      board.film ??= { renders: {}, missing: [] };
      board.film.renders[quality] = event.result;
      filmPicked = quality;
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

function filmCard(board, record) {
  const card = element('div', 'film-card');
  const video = element('video', 'film-video');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'auto';
  if (record.stills?.[0]) video.poster = record.stills[0].src;
  video.src = record.src + '?v=' + encodeURIComponent(record.created);
  const [width, height] = record.size;
  video.style.aspectRatio = width + ' / ' + height;
  const facts = element('p', 'film-facts', [FILM_RENDERS.find(function isQuality(item) { return item.quality === record.quality; }).name, boardSeconds(record.seconds), width + ' × ' + height, 'HyperFrames ' + record.hyperframes, 'rendered ' + new Date(record.created).toLocaleString()].join(' · '));
  const loud = element('p', 'film-loudness', loudnessWords(record.lufs));
  const download = element('a', 'tool film-download');
  download.href = record.src;
  download.download = board.variant + '-' + record.quality + '.mp4';
  download.append(element('span', 'label', 'Download'));
  const head = element('div', 'film-card-head');
  head.append(facts, download);
  card.append(video, head, loud);
  if (record.round !== ROUND) card.append(element('p', 'film-older', 'Rendered from ' + placeName(record.round + '.html') + '. Render again for this round.'));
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
  card.append(stills);
  return card;
}

function renderFilmView() {
  const board = currentBoard();
  const renders = board.film?.renders ?? {};
  const shown = renders[filmPicked] ? filmPicked : renders.final ? 'final' : renders.draft ? 'draft' : null;
  const focused = filmView.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  const playingFilm = filmView.querySelector('.film-video');
  const kept = playingFilm && !playingFilm.paused ? null : playingFilm?.currentTime ?? 0;
  const top = element('div', 'film-top');
  top.append(element('h2', 'make-title', variantName(board.variant) + ' · Export'));
  const intro = element('p', 'film-intro', 'The whole film, rendered on this Mac with HyperFrames. It costs nothing.');
  const actions = element('div', 'film-actions');
  const job = jobOf(board.variant, 'render');
  for (const render of FILM_RENDERS) {
    const button = element('button', render.quality === 'final' ? 'tool primary film-render' : 'tool film-render');
    button.type = 'button';
    button.dataset.quality = render.quality;
    button.dataset.focus = 'render ' + render.quality;
    button.disabled = Boolean(job);
    button.title = render.hint + (inbox ? '' : '. No helper is running, so this copies a message for your agent');
    button.append(element('span', 'label', (renders[render.quality] ? render.label.replace('Render', 'Render again:') : render.label)), element('span', 'film-render-hint', render.hint));
    button.addEventListener('click', function onRender() { renderFilm(render.quality); });
    actions.append(button);
  }
  const parts = [top, intro, actions];
  if (job) parts.push(filmProgress(job));
  const ended = jobEnds.get(jobKey(board.variant, 'render'));
  if (ended && !job) parts.push(element('p', 'film-failed', 'The last render stopped: ' + ended.text));
  if (shown) {
    if (renders.draft && renders.final) {
      const pick = element('div', 'segmented film-pick');
      pick.setAttribute('role', 'group');
      pick.setAttribute('aria-label', 'Render');
      for (const render of FILM_RENDERS) {
        const button = element('button', '', render.name);
        button.type = 'button';
        button.dataset.focus = 'show ' + render.quality;
        button.setAttribute('aria-pressed', String(shown === render.quality));
        button.addEventListener('click', function onPick() {
          filmPicked = render.quality;
          renderFilmView();
        });
        pick.append(button);
      }
      parts.push(pick);
    }
    parts.push(filmCard(board, renders[shown]));
  }
  else parts.push(element('p', 'film-empty', 'No film yet. Render a draft to watch the whole cut.'));
  const missing = board.film?.missing ?? [];
  const list = element('section', 'film-missing');
  list.append(element('h3', '', missing.length ? 'What the film shows for now' : 'Nothing missing'));
  if (missing.length) {
    const items = element('ul');
    for (const line of missing) items.append(element('li', '', line + '.'));
    list.append(items);
  }
  else list.append(element('p', '', 'Every shot has its final clip or its motion graphics.'));
  if (board.film?.music) list.append(element('p', 'film-music', board.film.music + '.'));
  list.append(element('p', 'film-subtitles', board.subtitles?.chunks.length ? 'Subtitles: burned in.' : 'Subtitles: none, since the board has no subtitles track yet.'));
  parts.push(list);
  filmView.replaceChildren(...parts);
  const video = filmView.querySelector('.film-video');
  if (video && kept) video.addEventListener('loadedmetadata', function keepTime() { video.currentTime = Math.min(kept, video.duration || kept); }, { once: true });
  if (focused) filmView.querySelector('[data-focus="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
}
