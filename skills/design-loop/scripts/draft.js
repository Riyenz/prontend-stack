// The free draft voice in a storyboard round, added after sound.js: a read of the board's narrator lines
// made on this Mac by the storyboard skill's draft.mjs, which the studio plays for a line until the
// voice-over says it. It makes itself: a page with a line nothing says yet asks the studio, which starts
// what is missing and says where it stands, and the page asks again every DRAFT_POLL_MS while one is being
// made. The film plays with its captions meanwhile. A draft that sets no lengths goes into the open page;
// one that does, on a board whose shots follow the voice, comes with the round built again, which the
// page reloads into as after a new take (sound.js's followLengths). The browser's voice reads the lines
// only where no draft can be made: with no studio, or on a machine that is not set up for it or cannot.

const DRAFT_POLL_MS = 3000;
// 'asking' until the studio's first word, 'making', or 'off' when no draft comes.
let draftVoice = 'asking';
let draftTimer = 0;

// A shot's line as the studio plays it: its take's, else the draft's; null with neither.
function lineOf(shot) {
  return shot.voice ?? shot.draft ?? null;
}

function lineMissing(board) {
  return voiceShots(board).some(function unread(shot) { return !lineOf(shot); });
}

function draftPlays(board) {
  return voiceShots(board).some(function drafted(shot) { return !shot.voice && shot.draft; });
}

function draftBeingMade(board) {
  return draftVoice === 'making' && lineMissing(board);
}

// The words over the frame that go with what plays: the draft's while a line of it plays, else the film's.
function boardSubtitles(board) {
  return (draftPlays(board) && board.draftSubtitles) || board.subtitles;
}

async function askDrafts() {
  clearTimeout(draftTimer);
  // Words changed in this page: words.js hears of their build and their draft together.
  if (wordsMoved()) return;
  if (!BOARD.boards.some(lineMissing)) return;
  const answer = studioKnown() ? await askStudioJson('/draft', { round: ROUND }) : null;
  if (wordsMoved()) return;
  const now = answer?.making ? 'making' : 'off';
  const landed = takeDrafts(answer?.boards ?? {});
  if (now === 'making') draftTimer = setTimeout(askDrafts, DRAFT_POLL_MS);
  if (now === draftVoice && !landed) return;
  draftVoice = now;
  if (!playing) renderBoard();
  else {
    renderInspector();
    renderTimeline();
  }
}

// Puts the drafts that came into the open page. Whether one did.
function takeDrafts(boards) {
  let landed = false;
  for (const board of BOARD.boards) {
    const made = boards[board.variant];
    if (!made || !lineMissing(board)) continue;
    if (made.followsVoice) {
      lengthsChanged = true;
      continue;
    }
    for (const shot of voiceShots(board)) if (!shot.voice && made.shots[shot.label]) Object.assign(shot, made.shots[shot.label]);
    board.draftSubtitles = made.subtitles;
    landed = true;
  }
  followLengths();
  return landed;
}

document.addEventListener('studio:server', askDrafts);
// Once every part of the board is here.
setTimeout(askDrafts);
