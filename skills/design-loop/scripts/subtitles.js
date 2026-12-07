// Subtitles in the animatic's frame, added after subtitle-draw.js in a storyboard round: the
// voice-over's words a phrase at a time, from each board's subtitles, the track the film burns in
// (subtitles.mjs), drawn by subtitle-draw.js in board.js's frameSpace at the frame's own pixels, as the
// film draws them. The frame shows the phrase at the playhead's time, playing, paused, scrubbed or
// stepped to another shot, so a paused frame is the film's frame at that time. The Subtitles switch
// beside Sound shows or hides them here; the brief's "Subtitles: off" line keeps them out of the film.

const SUBTITLES_KEY = 'prontend-studio:subtitles';
// The viewer's choice, or null to follow the brief.
let subtitlesWanted = null;
try {
  const kept = localStorage.getItem(SUBTITLES_KEY);
  if (kept) subtitlesWanted = kept === 'on';
}
catch {}

const subsLayer = subtitleLayer(BOARD.subtitleBox ?? { x: 16.67, y: 69.53, w: 66.67, h: 8.85 });
if (BOARD.brand?.[0]) subsLayer.style.setProperty('--board-subs-said', BOARD.brand[0].hex);
frameSpace.append(subsLayer);

function subtitlesShown(board) {
  return Boolean(board?.subtitles?.chunks.length) && (subtitlesWanted ?? board.subtitles.on);
}

// The phrase at the playhead's time, as the film has it then.
function subtitleChunk() {
  const board = playing ? boardOf(playing.variant) : currentBoard();
  if (!subtitlesShown(board)) return null;
  return subtitleAt(board.subtitles.chunks, playhead);
}

function renderSubtitles() {
  const chunk = subtitleChunk();
  if (drawSubtitle(subsLayer, chunk, playhead) && chunk && playing) {
    const line = subsLayer.querySelector('.board-subs-line');
    line.classList.remove('board-subs-in');
    void line.offsetWidth;
    line.classList.add('board-subs-in');
  }
}

// "Subtitles: on", beside Sound: shows or hides them in the animatic, for this viewer.
function subtitlesButton(board) {
  if (BOARD.stage === 'concepts' || !board.labels.some(function voiced(label) { return BOARD.shots[label].vo; })) return null;
  const button = element('button', 'text-button board-subs-switch');
  button.type = 'button';
  const ready = Boolean(board.subtitles?.chunks.length);
  const on = ready && subtitlesShown(board);
  button.textContent = 'Subtitles: ' + (on ? 'on' : 'off');
  button.setAttribute('aria-pressed', String(on));
  if (!ready) {
    button.setAttribute('aria-disabled', 'true');
    button.title = 'Subtitles follow the voice-over\'s words: they come with its take';
    return button;
  }
  button.title = (board.subtitles.on ? 'The film has subtitles' : 'The brief says "Subtitles: off", so the film has none') + '. This shows or hides them here';
  button.addEventListener('click', function onSubtitles() {
    subtitlesWanted = !subtitlesShown(board);
    try { localStorage.setItem(SUBTITLES_KEY, subtitlesWanted ? 'on' : 'off'); }
    catch {}
    renderSubtitles();
    renderTimeline();
  });
  return button;
}

// A shot's subtitles in the shot panel, while the brief has them.
const SUBTITLE_STATES = {
  shown: 'With the voice, a phrase at a time',
  off: 'Off on this shot',
  card: 'None: the card says it',
  headline: 'None: the headline says the line',
  unheard: 'Once the voice-over is made',
};

function subtitleWords(shot) {
  const board = boardOf(shot.variant);
  return board?.subtitles?.on && SUBTITLE_STATES[shot.subtitleState] || null;
}
