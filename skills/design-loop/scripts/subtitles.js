// Subtitles in the animatic's frame, added after motion.js in a storyboard round: the voice-over's
// words a phrase at a time, from each board's subtitles, the track export burns in (subtitles.mjs),
// laid out in board.js's frameSpace, at the frame's own pixels, as they will be in the film. Over footage they are heavy
// white type with a soft shadow; over motion graphics, dark type on a white pill. The word being said
// is in the brand's colour. The frame shows the phrase at the playhead's time, playing, paused,
// scrubbed or stepped to another shot, so a paused frame is the film's frame at that time.
// The Subtitles switch beside Sound shows or hides them here; the brief's "Subtitles: off" line keeps
// them out of the film.

const SUBTITLES_KEY = 'prontend-studio:subtitles';
// The viewer's choice, or null to follow the brief.
let subtitlesWanted = null;
try {
  const kept = localStorage.getItem(SUBTITLES_KEY);
  if (kept) subtitlesWanted = kept === 'on';
}
catch {}

const subsLayer = element('div', 'board-subs');
subsLayer.hidden = true;
const subsBox = element('div', 'board-subs-box');
const subsLine = element('div', 'board-subs-line');
subsBox.append(subsLine);
subsLayer.append(subsBox);
if (BOARD.subtitleBox) Object.assign(subsBox.style, { left: BOARD.subtitleBox.x + '%', top: BOARD.subtitleBox.y + '%', width: BOARD.subtitleBox.w + '%', height: BOARD.subtitleBox.h + '%' });
if (BOARD.brand?.[0]) subsLayer.style.setProperty('--board-subs-said', BOARD.brand[0].hex);
// The brief's display font, its file beside this round's page in the video's folder.
if (BOARD.displayFont) {
  const face = element('style');
  face.textContent = '@font-face { font-family: "Board Display"; src: url(' + JSON.stringify(BOARD.displayFont.src) + '); font-weight: 100 900; font-display: block; }';
  document.head.append(face);
}
frameSpace.append(subsLayer);
let subsChunk = null;

function subtitlesShown(board) {
  return Boolean(board?.subtitles?.chunks.length) && (subtitlesWanted ?? board.subtitles.on);
}

// The phrase at the playhead's time, as the film has it then.
function subtitleChunk() {
  const board = playing ? boardOf(playing.variant) : currentBoard();
  if (!subtitlesShown(board)) return null;
  return board.subtitles.chunks.find(function sounding(item) { return item.start <= playhead && playhead < item.end; }) ?? null;
}

function renderSubtitles() {
  const chunk = subtitleChunk();
  if (chunk !== subsChunk) {
    subsChunk = chunk;
    subsLine.replaceChildren(...(chunk ? chunk.words.map(function wordOf(word) { return element('span', 'board-sub-word', word.text); }) : []));
    subsLayer.hidden = !chunk;
    subsLayer.dataset.over = chunk ? chunk.over : '';
    if (chunk && playing) {
      subsLine.classList.remove('board-subs-in');
      void subsLine.offsetWidth;
      subsLine.classList.add('board-subs-in');
    }
  }
  if (!chunk) return;
  let said = 0;
  chunk.words.forEach(function find(word, index) { if (word.start <= playhead) said = index; });
  [...subsLine.children].forEach(function mark(span, index) { span.dataset.said = String(index === said); });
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
