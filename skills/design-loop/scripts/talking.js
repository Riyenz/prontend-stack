// Someone in the picture who says the line, in a storyboard board, added after own.js: who does, in each shot
// (« Speaks on camera », in the clip's card of the shot panel, kept by the studio's on-camera.mjs), what their clip
// waits for, and its model, one pick for all such shots apart from the other clips'. storyboard/scripts/talking.mjs
// has the rules; BOARD gives each shot onCamera, who speaks or null, speakable, who could, and speech, what their clip
// follows: the voice-over, or its own voice.

// The label of the shot whose pick is being kept, or 'told' while how the video is told is (told.js).
let cameraKeeping = null;

function speakingModel() {
  return BOARD.speakingModels.find(function isModel(model) { return model.id === BOARD.picks.speaking; }) ?? BOARD.speakingModels[0];
}

// Whether the shot's clip, on the model picked, is made to the voice-over's line.
function followsLine(shot) {
  return Boolean(shot.onCamera) && speakingModel().speaks === 'sound';
}

// "Mara", or "The person" on a board with one voice and no name for it.
function cameraName(shot) {
  return shot.onCamera.name === 'Narrator' ? 'The person' : shot.onCamera.name;
}

// What the clip still waits for before it can be made, in words, or '': the voice it is made to.
function speechWaits(shot) {
  if (!followsLine(shot)) return '';
  const board = boardOf(shot.variant);
  const speaker = board.speakers?.find(function isIt(each) { return each.id === shot.onCamera.id; });
  const whose = speaker ? speaker.name + '\'s voice' : 'the voice-over';
  if (takeJob(board)) return 'Starts once the voice is made.';
  if (speaker ? speaker.needs === 'fault' : !board.speakers && playedTake(board)?.fault) return 'Needs ' + whose + ' made again first: part of it is missing.';
  if (speaker ? speaker.needs : !shot.voice || shot.voiceStale) return 'Needs ' + whose + ' first, in Sound & voice.';
  return shot.speech.needs === 'timing' ? 'Its line plays over another shot. Approve the script first, so each shot lasts as long as its line.' : '';
}

// A clip that plays here but was not made with someone saying the line; '' for any other.
function silentClipNote(shot, clip) {
  if (!shot.onCamera || !clip || clip.speech || clip.own?.sound || BOARD.speakingModels.some(function isIt(model) { return model.id === clip.model; })) return '';
  return clip.own ? 'Your clip plays without its sound, and the voice-over plays over it. Trim and move turns its sound on.' : 'In this clip ' + cameraName(shot).replace(/^The/, 'the') + ' does not say the line. Make it again to have it said on camera.';
}

function clipNotes(shot, clip, className) {
  const lines = [silentClipNote(shot, clip), clip && shot.speech?.by === 'clip' ? shot.speech.fault : ''].filter(Boolean);
  return lines.map(function note(text) {
    const line = element('p', className, text);
    line.dataset.tone = 'warn';
    return line;
  });
}

// The clip that plays with someone saying the line in it, or null.
function speakingClip(shot) {
  const clip = shot.onCamera ? clipToPlay(shot) : null;
  return clip && (clip.speech || shot.speech?.by === 'clip') ? clip : null;
}

// The sound of a line its own clip says, says the line or the shot, or null.
function clipSound(shot, says) {
  return shot.speech?.by === 'clip' && (!shot.lines || says.speaker === shot.onCamera.id) ? shot.voice : null;
}

// The words of a shot changed in the studio: a clip made to say the old ones plays no more, from now and not from
// the build that comes. Real footage plays on, and says it may not be the line any more.
function clipOutOfWords(shot) {
  const played = speakingClip(shot);
  for (const clip of shot.clips ?? []) if (clip.speech) Object.assign(clip, { stale: true, odd: 'older words' });
  if (played?.speech) shot.clipChosen = null;
  else if (played) shot.speech.fault = 'The line changed since your clip was added. Check that the clip says it.';
}

// "has no clip yet", or why the last one of someone who speaks is out, for what a film shows instead. film.mjs says the same.
function noClipWords(shot) {
  return shot.clips?.[0]?.odd ? '\'s clip is out, ' + staleWords(shot.clips[0]) + ',' : ' has no clip yet,';
}

// Why an older take plays no more, for its tag.
function staleWords(clip) {
  return clip.odd ?? 'older prompt';
}

// Said beside a line in Sound & voice, after its length: that it is said in the picture, and by whom it is made.
function cameraFact(shot, speaker = null) {
  if (!shot.onCamera || (speaker !== null && speaker !== shot.onCamera.id && !shot.speech.leftOut)) return '';
  if (shot.speech.by === 'clip') return ' · said in its clip';
  return shot.speech.leftOut ? ' · its clip will say it' : ' · on camera';
}

// The lines the voice-over reads: all but those a clip says itself.
function askedShots(board) {
  return voiceShots(board).filter(function isAsked(shot) { return !shot.speech?.leftOut; });
}

// Who speaks on camera: with one voice in the shot, a switch; with more, a list of them. null where no one could.
function cameraSetting(shot) {
  if (!shot.speakable?.length) return null;
  const busy = cameraKeeping !== null || boardBusy();
  if (shot.speakable.length === 1) {
    const on = Boolean(shot.onCamera);
    const button = element('button', 'tool board-speaks', 'Speaks on camera: ' + (on ? 'on' : 'off'));
    button.type = 'button';
    button.disabled = busy;
    button.dataset.focus = shot.label + ' camera';
    button.setAttribute('aria-pressed', String(on));
    button.title = on ? 'The person in the picture says the line. Click for a voice over the picture' : 'A voice over the picture says the line. Click to have the person in it say it';
    button.addEventListener('click', function onCamera() { keepCamera(shot, !on); });
    return button;
  }
  const select = element('select', 'make-model');
  select.disabled = busy;
  select.dataset.focus = shot.label + ' camera';
  select.setAttribute('aria-label', 'Speaks on camera');
  for (const person of [{ id: '', name: 'No one' }, ...shot.speakable]) {
    const option = element('option', '', person.name);
    option.value = person.id;
    option.selected = person.id === (shot.onCamera?.id ?? '');
    select.append(option);
  }
  select.addEventListener('change', function onCamera() { keepCamera(shot, select.value || false); });
  return setting('Speaks on camera', select);
}

// Keeps who speaks: the studio writes it and builds the round again, which the page then opens.
function keepCamera(shot, who) {
  return keepCameras({ [shot.label]: who });
}

// The same for many shots in one build: { <label>: who }.
async function keepCameras(shots) {
  const command = 'on-camera.mjs ' + FOLDER + ' --round ' + ROUND + Object.entries(shots).map(function setOf([label, who]) { return ' --set ' + label + '=' + (who === true ? 'yes' : who === false ? 'no' : who); }).join('');
  if (!studioKnown()) {
    showToast('The studio isn\'t set up on this Mac: ask your agent to run ' + command);
    renderBoard();
    return;
  }
  stopPlaying();
  cameraKeeping = Object.keys(shots)[0];
  renderBoard();
  const ended = await runInStudio('/camera', { round: ROUND, shots }, { signal: new AbortController().signal, onEvent: function ignore() {} });
  cameraKeeping = null;
  if (ended) showToast('Could not keep that: ' + keyFree(ended.text ?? '').split('\n')[0]);
  else lengthsChanged = true;
  renderBoard();
  followLengths();
}

// "Mara says it on camera", under a clip's state in the Make view; null where no one does.
function cameraLine(shot) {
  return shot.onCamera ? element('p', 'make-line make-camera', cameraName(shot) + ' says the line') : null;
}
