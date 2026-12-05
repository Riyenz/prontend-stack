// The storyboard in Prontend Studio, added after viewer.js in a storyboard round. BOARD holds each
// shot by label in play order: its fields, its timing, its prompts, the marks over its frame and a
// small picture. This file adds the timeline with the animatic under the stage, the shot panel on the
// right, and the A/V script view. Notes, pins, Send, Final, rounds and the theme stay viewer.js's:
// a note at a moment, an approval and a model pick are notes like any other, so they reach the
// agent the same way. Draft clip, Final clip and Generate VO run the storyboard's clip.mjs and
// voice.mjs through the agent's inbox.mjs, which build the round again; the tab then reloads with
// the clip or VO in it, and the animatic plays them.

const BOARD_VOICE_KEY = 'prontend-studio:storyboard-voice';
const BOARD_LABELS = Object.keys(BOARD.shots);
// Shown on the frame while the animatic plays: how far each camera move goes, as the frame's content
// moves against the camera. scale is the zoom at the start and the end; x and y are shifts in percent
// of the frame at the start and the end.
const CAMERA = {
  'push-in': { scale: [1, 1.16] },
  'pull-out': { scale: [1.16, 1] },
  'pan-left': { scale: [1.12, 1.12], x: [-4, 4] },
  'pan-right': { scale: [1.12, 1.12], x: [4, -4] },
  'track-left': { scale: [1.12, 1.12], x: [-5, 5] },
  'track-right': { scale: [1.12, 1.12], x: [5, -5] },
  'tilt-up': { scale: [1.12, 1.12], y: [-4, 4] },
  'tilt-down': { scale: [1.12, 1.12], y: [4, -4] },
  'crane-up': { scale: [1.12, 1.14], y: [-5, 5] },
  'crane-down': { scale: [1.14, 1.12], y: [5, -5] },
  'orbit-left': { scale: [1.12, 1.12], x: [-3, 3], turn: [1.5, -1.5] },
  'orbit-right': { scale: [1.12, 1.12], x: [3, -3], turn: [-1.5, 1.5] },
  'follow': { scale: [1.1, 1.1], x: [2, -2] },
  'whip-pan': { scale: [1.12, 1.12], x: [6, -6] },
  'handheld': { scale: [1.06, 1.06], shake: true },
};

// 'board' shows the frame; 'script' the two-column A/V script. A script round, with no frames yet,
// opens on the script.
let boardView = start.get('b') === 'script' || (BOARD.stage === 'script' && start.get('b') !== 'board') ? 'script' : 'board';
// Seconds into the board on screen, where Play starts and a note at a moment lands.
let playhead = 0;
// While the animatic plays: { variant, from, startedAt, label }.
let playing = null;
// Sound in the animatic: each shot's VO clip, and the browser's voice for a line with none yet.
let voiceOn = true;
try { voiceOn = localStorage.getItem(BOARD_VOICE_KEY) !== 'off'; }
catch {}
// A clip or VO job under way: { kind, label, labels, pass, controller, started, text, timer }. jobLine
// is the last word on one that ended, { kind, label, text, error }, until the next starts.
let boardJob = null;
let jobLine = null;

function boardBusy() {
  return Boolean(boardJob);
}

function boardSeconds(value) {
  return Math.round(value * 10) / 10 + ' s';
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function boardOf(variant) {
  return BOARD.boards.find(function isBoard(board) { return board.variant === variant; }) ?? BOARD.boards[0];
}

function currentShot() {
  return BOARD.shots[currentLabel()] ?? null;
}

function currentBoard() {
  const shot = currentShot();
  return boardOf(shot ? shot.variant : BOARD.boards[0].variant);
}

function shotAt(board, seconds) {
  const labels = board.labels;
  return BOARD.shots[labels.find(function covers(label) { return BOARD.shots[label].out > seconds; }) ?? labels[labels.length - 1]];
}

function showShot(label) {
  for (const [groupIndex, group] of groups.entries()) {
    const screenIndex = group.screens.findIndex(function isShot(screen) { return screen.label === label; });
    if (screenIndex >= 0) {
      show(groupIndex, screenIndex);
      return;
    }
  }
}

function modelName(id) {
  return BOARD.models.find(function isModel(model) { return model.id === id; })?.name ?? id;
}

function passModel(shot, pass) {
  return BOARD.models.find(function isModel(model) { return model.id === shot.models[pass]; });
}

function passName(pass) {
  return pass === 'final' ? 'Final' : 'Draft';
}

function money(value) {
  return '$' + (value < 0.1 ? value.toFixed(3) : value.toFixed(2));
}

// The clip the animatic plays for a shot: its newest final made from the motion prompt as it is, else
// its newest draft. A clip of an older prompt only lists.
function clipToPlay(shot) {
  const fresh = (shot.clips ?? []).filter(function isFresh(clip) { return !clip.stale; });
  return fresh.find(function isFinal(clip) { return clip.pass === 'final'; }) ?? fresh[0] ?? null;
}

function shotBefore(shot) {
  const labels = boardOf(shot.variant).labels;
  return BOARD.shots[labels[labels.indexOf(shot.label) - 1]] ?? null;
}

// What a clip of the shot starts from, and whether it can be made: { ready, still, text }. A drawn
// still must be on the canvas, as the user's pick of it.
function startImageFor(shot) {
  if (shot.continues) {
    const before = shotBefore(shot);
    const clip = before && before.clips.find(function hasLast(item) { return !item.stale && item.lastFrame; });
    return clip ? { ready: true, still: null, text: 'Starts from the last frame of shot ' + before.n + '\'s ' + clip.pass + ' clip.' } : { ready: false, still: null, text: 'Continues shot ' + (before ? before.n : '?') + ': make its clip first; its last frame starts this one.' };
  }
  if (shot.still === 'frame') return { ready: true, still: null, text: 'Starts from the clean frame: the real screen, no image model.' };
  const onCanvas = resultOnCanvas && resultOnCanvas.label === shot.label ? resultOnCanvas : null;
  if (onCanvas) return { ready: true, still: onCanvas.file, text: 'Starts from the still on the canvas, ' + onCanvas.file + '.' };
  const made = results.some(function isShot(result) { return result.label === shot.label; });
  return { ready: false, still: null, text: made ? 'Pick the still to start from: click it under Start frame, so it shows on the canvas.' : 'Make a still first: Generate still (I), then pick it.' };
}

// The notes a shot carries of one kind: approve, unlock or model.
function shotNotes(label, kind) {
  return notes.pins.filter(function isKind(pin) { return pin.label === label && pin[kind]; });
}

function addShotNote(label, fields) {
  const pin = { label, device: 'image', ...WHOLE_SCREEN, sent: false, ...fields };
  notes.pins.push(pin);
  saveNotes();
  return pin;
}

function dropShotNote(pin) {
  notes.pins = notes.pins.filter(function isOther(other) { return other !== pin; });
  saveNotes();
}

// Approve locks a shot: a note asks the agent to set "approved" and leave the shot as it is. Pressed
// again before Send, it takes the note back. A locked shot offers Unlock instead.
function toggleApprove(label) {
  const shot = BOARD.shots[label];
  if (!shot || BOARD.stage === 'concepts') return;
  if (shot.approved) {
    const unlock = shotNotes(label, 'unlock')[0];
    if (unlock && !unlock.sent) dropShotNote(unlock);
    else if (!unlock) addShotNote(label, { unlock: true, text: 'Unlock this shot: set "approved" to false, so the next round may change it.' });
    return;
  }
  const approval = shotNotes(label, 'approve')[0];
  if (approval && !approval.sent) {
    dropShotNote(approval);
    showToast('Shot ' + shot.n + ' is no longer approved.');
    return;
  }
  if (approval) return;
  addShotNote(label, { approve: true, text: 'Approve this shot: set "approved": true and copy it unchanged into every later round.' });
  showToast('Shot ' + shot.n + ' approved. Send to agent to lock it.');
}

// A model pick is a note too: the agent writes it into the board, which keeps the prompts and the
// clip length right for that model.
function pickModel(label, id) {
  const shot = BOARD.shots[label];
  for (const pin of shotNotes(label, 'model').filter(function isUnsent(pin) { return !pin.sent; })) dropShotNote(pin);
  if (id === shot.model) return;
  const model = BOARD.models.find(function isModel(item) { return item.id === id; });
  const clip = model.durations.find(function covers(seconds) { return seconds >= shot.duration - 1e-9; });
  addShotNote(label, { model: id, text: 'Video model: use ' + model.name + ' (' + id + ') for this shot. ' + (clip ? 'Its clip is ' + clip + ' s.' : 'Its longest clip is ' + Math.max(...model.durations) + ' s, shorter than the shot: split the shot.') + ' Check the prompts against its rules.' });
}

// A note on the shot at the playhead, at that moment.
function noteAtPlayhead() {
  const board = currentBoard();
  const shot = shotAt(board, playhead);
  stopPlaying();
  if (shot.label !== currentLabel()) showShot(shot.label);
  closeNote(true);
  openNote({ pin: { label: shot.label, device: 'image', ...WHOLE_SCREEN, at: Math.round(playhead * 10) / 10, text: '', sent: false }, chain: [] });
}

// In concepts, the pick goes to the agent as a note on the concept's first panel.
function pickConcept(variant) {
  const label = boardOf(variant).labels[0];
  if (notes.pins.some(function isPick(pin) { return pin.pick && pin.label === label && !pin.sent; })) return;
  addShotNote(label, { pick: true, text: 'I pick this concept, ' + variantName(variant) + '. Write the A/V script from it, as round-1.' });
  showToast('Picked ' + variantName(variant) + '. Send to agent when your notes are in.');
}

async function copyToClipboard(text, what) {
  if (await writeClipboard(text)) showToast('Copied the ' + what + '.');
  else showToast('The browser blocked the clipboard.');
}

// ---- Layout: the timeline under the stage, the shot in the studio's right panel, the view switch on top.

const centre = element('div', 'board-centre');
stage.replaceWith(centre);
const scriptView = element('div', 'board-script');
scriptView.id = 'board-script';
const timeline = element('section', 'board-timeline');
timeline.id = 'board-timeline';
timeline.setAttribute('aria-label', 'Timeline');
centre.append(stage, scriptView, timeline);
// The studio's right panel holds the shot: its head, fields, VO and changes, then the Prompt, Generate
// and Results sections for the start frame, then the other prompts. ] hides it as in a blockout.
const inspector = document.getElementById('image-scroll');
inspector.classList.add('board-inspector');
const promptPanel = document.getElementById('prompt-panel');
const stillSections = [promptPanel, document.getElementById('generate'), document.getElementById('results-panel')];
// A shot with no frame has no start frame to make: the sections wait here, hidden, still in the page
// for viewer.js.
const parked = element('div');
parked.hidden = true;
document.getElementById('image-panel').append(parked);
const generateLabel = promptPanel.querySelector('#generate-button .label');
if (generateLabel) generateLabel.textContent = 'Generate still';
const marks = element('div', 'board-marks');
const caption = element('div', 'board-caption');
const superText = element('div', 'board-super');
const slate = element('div', 'board-slate');
// The shot's clip plays over its frame, muted: the VO and its sound come from voAudio.
const clipVideo = element('video', 'board-clip');
clipVideo.muted = true;
clipVideo.playsInline = true;
clipVideo.preload = 'auto';
clipVideo.hidden = true;
clipVideo.addEventListener('ended', function onEnded() { if (!playing) showClip(null); });
const voAudio = new Audio();
deviceWrap.append(clipVideo, marks, superText, caption, slate);

const viewSwitch = element('div', 'segmented board-views');
viewSwitch.setAttribute('role', 'group');
viewSwitch.setAttribute('aria-label', 'View');
for (const [view, name] of [['board', 'Board'], ['script', 'Script']]) {
  const button = element('button');
  button.type = 'button';
  button.dataset.view = view;
  button.title = name + ', key V';
  button.append(element('span', 'label', name));
  button.addEventListener('click', function onView() { setView(view); });
  viewSwitch.append(button);
}
const viewKey = element('kbd', '', 'V');
viewSwitch.lastElementChild.append(viewKey);
document.querySelector('.topbar-center').prepend(viewSwitch);

document.body.dataset.board = 'true';
document.body.dataset.boardStage = BOARD.stage;
document.querySelector('.screens-control .section-title').firstChild.textContent = BOARD.stage === 'concepts' ? 'Panels ' : 'Shots ';
variantBar.setAttribute('aria-label', BOARD.stage === 'concepts' ? 'Concepts' : 'Board');

const helpList = help.querySelector('dl');
for (const [keys, text] of [[['Space'], 'Play or pause the animatic from the playhead'], [['V'], 'Board or script view'], [['A'], 'Approve the shot on screen, which locks it in the next rounds'], [['N'], 'A note at the playhead\'s moment'], [['M'], 'Copy the motion prompt for the video model']]) {
  const term = element('dt');
  for (const key of keys) term.append(element('kbd', '', key));
  helpList.append(term, element('dd', '', text));
}

// ---- The shot panel.

function field(name, value, wide) {
  const box = element('div', 'board-field' + (wide ? ' wide' : ''));
  box.append(element('span', 'board-field-name', name), element('span', 'board-field-value', value || '—'));
  return box;
}

function promptBlock(title, text, settings, copyLabel, copyKey) {
  const section = element('section', 'panel-section board-prompt');
  const heading = element('h2', 'section-title');
  heading.append(element('span', '', title));
  if (text) {
    const copy = element('button', 'text-button');
    copy.type = 'button';
    copy.append(element('span', 'label', 'Copy'));
    if (copyKey) copy.append(element('kbd', '', copyKey));
    copy.addEventListener('click', function onCopy() { copyToClipboard(text, copyLabel); });
    heading.append(copy);
  }
  section.append(heading);
  if (settings) section.append(settings);
  if (text) {
    const area = element('textarea', 'prompt-text');
    area.readOnly = true;
    area.rows = Math.min(9, Math.max(3, Math.ceil(text.length / 44)));
    area.value = text;
    area.setAttribute('aria-label', title);
    section.append(area);
  }
  return section;
}

function renderInspector() {
  const shot = currentShot();
  parked.append(...stillSections);
  inspector.replaceChildren();
  document.getElementById('image-for').textContent = shot ? shot.n + ' ' + (shot.beat || pretty(shot.id)) : '';
  if (!shot) return;
  const head = element('section', 'panel-section board-head');
  const title = element('h2', 'board-title');
  title.append(element('span', 'board-number', String(shot.n)), element('span', '', shot.beat || pretty(shot.id)));
  const when = element('p', 'board-when', videoTime(shot.in) + '–' + videoTime(shot.out) + ' · ' + boardSeconds(shot.duration));
  const tags = element('div', 'board-tags');
  if (shot.realUI) tags.append(element('span', 'board-tag', 'Real UI'));
  if (shot.continues) tags.append(element('span', 'board-tag', 'Continues the last shot'));
  if (shot.approved) tags.append(element('span', 'board-tag ok', 'Approved · locked'));
  head.append(title, when);
  if (tags.childElementCount) head.append(tags);
  if (BOARD.stage === 'concepts') {
    const pick = element('button', 'tool board-approve');
    pick.type = 'button';
    pick.append(element('span', 'label', 'Pick ' + variantName(shot.variant)));
    pick.addEventListener('click', function onPick() { pickConcept(shot.variant); });
    head.append(pick);
  }
  else {
    head.append(approveButton(shot));
  }
  inspector.append(head);

  const fields = element('section', 'panel-section board-fields');
  if (BOARD.stage !== 'concepts') fields.append(field('Size', shot.size), field('Angle', shot.angle), field('Move', shot.move));
  fields.append(field('Action', shot.action, true));
  if (BOARD.stage !== 'concepts') fields.append(field('Super', shot.super), field('SFX / music', shot.sfx), field('Out', shot.transition));
  inspector.append(fields);

  if (shot.vo) {
    const vo = element('section', 'panel-section board-vo');
    vo.dataset.over = String(shot.over > 0);
    vo.append(element('span', 'board-field-name', 'VO'), element('p', 'board-vo-line', shot.vo), element('p', 'board-meter', shot.meter));
    if (shot.spoken && shot.spoken !== shot.vo) vo.append(element('p', 'board-model-facts', 'Read as: ' + shot.spoken));
    if (BOARD.stage === 'board') vo.append(voiceRow(shot));
    inspector.append(vo);
  }

  if (BOARD.from) {
    const changes = element('section', 'panel-section board-changes');
    changes.append(element('h2', 'section-title', 'Since ' + roundLabel(BOARD.from + '.html')));
    changes.append(element('p', 'board-change-list', shot.changes.length ? shot.changes.join(' · ') : 'Unchanged'));
    inspector.append(changes);
  }

  if (BOARD.stage === 'concepts') return;
  if (!shot.drawn) {
    inspector.append(element('p', 'board-empty', BOARD.stage === 'script' ? 'Script round: frames and prompts come once the script is agreed.' : 'No frame yet.'));
    return;
  }
  promptPanel.querySelector('.section-title').firstChild.textContent = 'Start frame · image ';
  promptPanel.dataset.empty = String(!shot.prompts.start);
  const frameNote = promptPanel.querySelector('.board-frame-note') ?? element('p', 'prompt-settings board-frame-note');
  frameNote.textContent = shot.still === 'frame' ? 'No image model: the clean frame is the start image, with the real screenshot in it. Download it with S.' : '';
  promptPanel.append(frameNote);
  for (const section of stillSections.slice(1)) section.hidden = !shot.prompts.start;
  inspector.append(...stillSections);
  if (shot.prompts.end) inspector.append(promptBlock('End frame · image', shot.prompts.end, null, 'end-frame prompt', ''));
  inspector.append(promptBlock('Motion · video', shot.prompts.motion, clipSection(shot), 'motion prompt', 'M'));
  if (shot.prompts.negative) inspector.append(promptBlock('Negative prompt', shot.prompts.negative, null, 'negative prompt', ''));
}

function approveButton(shot) {
  const button = element('button', 'tool board-approve');
  button.type = 'button';
  button.id = 'board-approve';
  const approval = shotNotes(shot.label, 'approve')[0];
  const unlock = shotNotes(shot.label, 'unlock')[0];
  const label = shot.approved
    ? unlock ? (unlock.sent ? 'Unlock sent' : 'Unlock asked, not sent') : 'Unlock'
    : approval ? (approval.sent ? 'Approved, sent' : 'Approved, not sent') : 'Approve shot';
  button.setAttribute('aria-pressed', String(Boolean(approval) || (shot.approved && !unlock)));
  button.title = shot.approved ? 'Approved and locked: the next rounds leave it as it is' : 'Approve: lock this shot as it is, key A';
  button.append(element('span', 'board-check', '✓'), element('span', 'label', label));
  if (!shot.approved) button.append(element('kbd', '', 'A'));
  button.disabled = Boolean(approval?.sent || unlock?.sent);
  button.addEventListener('click', function onApprove() { toggleApprove(shot.label); });
  return button;
}

// Under the motion prompt: what the clip starts from, Draft clip and Final clip with each pass's
// model, length and price, the final model's picker, a job under way, and the shot's clips.
function clipSection(shot) {
  const box = element('div', 'prompt-settings board-clips');
  const start = startImageFor(shot);
  box.append(element('p', 'board-model-facts' + (start.ready ? '' : ' warn'), start.text));
  for (const pass of ['draft', 'final']) {
    const model = passModel(shot, pass);
    const seconds = shot.clipSeconds[pass];
    const row = element('div', 'board-pass');
    const button = element('button', 'tool board-clip-button');
    button.type = 'button';
    button.dataset.pass = pass;
    button.append(element('span', 'label', passName(pass) + ' clip'), element('span', 'detail', model.name + (seconds ? ' · ' + seconds + ' s · ' + money(clipRate(model, shot) * seconds) : ' · too short for the shot')));
    button.title = (pass === 'draft' ? 'A cheap clip to judge timing and motion' : 'The clip the edit uses') + ': the start image and the motion prompt to ' + model.name + (inbox ? '' : '. No helper is running, so this copies a message for your agent');
    button.disabled = Boolean(boardJob) || !seconds || !start.ready;
    button.addEventListener('click', function onClip() { makeClip(shot.label, pass, start.still); });
    row.append(button);
    if (pass === 'final') row.append(finalModelPick(shot));
    box.append(row);
  }
  const model = passModel(shot, 'final');
  const facts = [shot.audio && model.audio ? 'sound on' : 'sound off', shot.prompts.end ? 'end frame on' : 'no end frame', shot.clip > shot.duration + 1e-9 ? 'trim to ' + boardSeconds(shot.duration) + ' in the edit' : ''].filter(Boolean);
  box.append(element('span', 'board-model-facts', facts.join(' · ')));
  const status = jobStatus(shot, 'clip');
  if (status) box.append(status);
  if (shot.clips.length) box.append(clipList(shot));
  return box;
}

// The model's price for a second of this shot's clip: with sound on, some cost more.
function clipRate(model, shot) {
  return shot.audio && model.audio ? model.soundPrice : model.price;
}

function finalModelPick(shot) {
  const select = element('select', 'board-model-pick');
  select.setAttribute('aria-label', 'Final video model for this shot');
  const picked = shotNotes(shot.label, 'model').find(function isUnsent(pin) { return !pin.sent; })?.model ?? shot.model;
  for (const model of BOARD.models) {
    const option = element('option', '', model.name + ' · $' + clipRate(model, shot) + '/s');
    option.value = model.id;
    option.selected = model.id === picked;
    select.append(option);
  }
  select.addEventListener('change', function onModel() { pickModel(shot.label, select.value); });
  if (picked !== shot.model) select.title = 'Asked for ' + modelName(picked) + ' in a note; this round still uses ' + modelName(shot.model);
  return select;
}

function clipList(shot) {
  const list = element('ul', 'board-clip-list');
  const playable = clipToPlay(shot);
  for (const clip of shot.clips) {
    const item = element('li', 'board-clip-row');
    item.dataset.pass = clip.pass;
    const play = element('button', 'text-button', '▶');
    play.type = 'button';
    play.title = 'Play this clip on the frame';
    play.setAttribute('aria-label', 'Play ' + clip.file);
    play.addEventListener('click', function onPlay() { previewClip(clip); });
    const cost = clip.cost === null ? '' : (clip.costReported ? '' : '≈ ') + money(Number(clip.cost));
    item.append(play, element('span', 'board-pass-tag', passName(clip.pass)), element('span', '', clip.name + ' · ' + clip.seconds + ' s' + (cost ? ' · ' + cost : '')));
    if (clip.stale) item.append(element('span', 'board-tag', 'older prompt'));
    else if (clip === playable) item.append(element('span', 'board-tag ok', 'in the animatic'));
    item.title = clip.file + ', ' + new Date(clip.created).toLocaleString();
    list.append(item);
  }
  return list;
}

// Under the VO line: its clip, or Generate VO, with the price of a take.
function voiceRow(shot) {
  const row = element('div', 'board-voice-row');
  if (shot.voice) {
    const play = element('button', 'text-button', '▶');
    play.type = 'button';
    play.setAttribute('aria-label', 'Play the VO clip');
    play.addEventListener('click', function onPlay() { playVoice(shot); });
    row.append(play, element('span', 'board-model-facts', 'VO clip · ' + boardSeconds(shot.voice.seconds) + ' · ' + shot.voice.name));
  }
  else if (shot.voiceStale) row.append(element('span', 'board-model-facts warn', 'The line changed since its VO clip.'));
  const button = element('button', 'tool board-voice-button');
  button.type = 'button';
  button.append(element('span', 'label', shot.voice ? 'New take' : 'Generate VO'), element('span', 'detail', BOARD.voice.name + ' · ' + money(voiceCost([shot]))));
  button.title = 'Read the line with ' + BOARD.voice.name + ' on ' + BOARD.voice.model + (inbox ? '' : '. No helper is running, so this copies a message for your agent');
  button.disabled = Boolean(boardJob);
  button.addEventListener('click', function onVoice() { makeVoice([shot.label]); });
  row.append(button);
  const status = jobStatus(shot, 'voice');
  if (status) row.append(status);
  return row;
}

function voiceCost(shots) {
  return shots.reduce(function sum(total, shot) { return total + (BOARD.voice.lead + shot.spoken.length) / 1000 * BOARD.voice.pricePerThousand; }, 0);
}

function jobStatus(shot, kind) {
  const running = boardJob && boardJob.kind === kind && boardJob.labels.includes(shot.label);
  const ended = !boardJob && jobLine && jobLine.kind === kind && jobLine.labels.includes(shot.label);
  if (!running && !ended) return null;
  const line = element('div', 'board-job');
  line.dataset.state = running ? 'running' : jobLine.error ? 'error' : 'done';
  line.append(element('span', '', running ? boardJob.text + ', ' + Math.round((Date.now() - boardJob.started) / 1000) + ' s' : jobLine.text));
  if (running) {
    const cancel = element('button', 'text-button', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', function onCancel() { boardJob.controller.abort(); });
    line.append(cancel);
  }
  return line;
}

// ---- Clips and VO through the agent's helper, inbox.mjs, which streams the script's steps back. With
// no helper, the button copies a message asking the agent to run the script.

function makeClip(label, pass, still) {
  const shot = BOARD.shots[label];
  const model = passModel(shot, pass);
  const what = passName(pass).toLowerCase() + ' clip of shot ' + shot.n;
  const command = 'clip.mjs ' + FOLDER + ' --round ' + ROUND + ' --shot ' + label + ' --pass ' + pass + (still ? ' --still ' + still : '');
  const message = ['Make a ' + what + ' in ' + roundLabel(ROUND + '.html') + ' with ' + model.name, '', 'Video folder: ' + FOLDER, 'Round: ' + ROUND + ' (' + FOLDER + '/' + ROUND + '.html)', 'Shot: ' + label + ', ' + boardSeconds(shot.duration) + ', a ' + shot.clipSeconds[pass] + ' s clip', 'Start image: ' + startImageFor(shot).text, '', 'Next: use the storyboard skill. Run ' + command + '. It builds the round again, so the studio shows the clip.'].join('\n');
  runBoardJob({ kind: 'clip', labels: [label], pass }, '/clip', { round: ROUND, label, pass, still: still ?? null }, what, message);
}

function makeVoice(labels) {
  const shots = labels.length ? labels.map(function shotOf(label) { return BOARD.shots[label]; }) : currentBoard().labels.map(function shotOf(label) { return BOARD.shots[label]; }).filter(function needs(shot) { return shot.vo && !shot.voice; });
  if (!shots.length) return;
  const what = labels.length === 1 ? 'VO for shot ' + shots[0].n : 'VO for ' + shots.length + ' lines';
  const command = 'voice.mjs ' + FOLDER + ' --round ' + ROUND + labels.map(function shotFlag(label) { return ' --shot ' + label; }).join('');
  const message = ['Generate ' + what + ' in ' + roundLabel(ROUND + '.html') + ' with ' + BOARD.voice.name, '', 'Video folder: ' + FOLDER, 'Round: ' + ROUND + ' (' + FOLDER + '/' + ROUND + '.html)', 'Lines: ' + shots.map(function line(shot) { return 'shot ' + shot.n; }).join(', '), '', 'Next: use the storyboard skill. Run ' + command + '. It builds the round again, so the studio plays the VO.'].join('\n');
  runBoardJob({ kind: 'voice', labels: shots.map(function labelOf(shot) { return shot.label; }) }, '/voice', { round: ROUND, labels }, what, message);
}

async function runBoardJob(job, path, body, what, message) {
  if (boardJob) return;
  if (!inbox) {
    await copyToClipboard(message, 'message for your agent: no helper is running. Paste it into your agent');
    return;
  }
  const { port, token } = inbox;
  const controller = new AbortController();
  boardJob = { ...job, controller, started: Date.now(), text: 'Starting', timer: setInterval(renderInspector, 1000) };
  jobLine = null;
  stopPlaying();
  renderBoard();
  let made = 0;
  let failure = null;
  let reached = false;
  try {
    const response = await fetch('http://127.0.0.1:' + port + path + '?token=' + encodeURIComponent(token), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body), signal: controller.signal });
    reached = true;
    if (!response.ok || !response.body) throw new Error('the helper answered ' + response.status + ' ' + (await response.text()));
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines.filter(Boolean)) {
        const event = JSON.parse(line);
        if (event.type === 'status') boardJob.text = event.text;
        if (event.type === 'error') failure = event.text;
        if (event.type === 'result') made++;
      }
    }
  }
  catch (error) {
    if (controller.signal.aborted) failure = 'Cancelled.';
    else if (!reached) failure = 'unreachable';
    else failure ??= error?.message || String(error);
  }
  clearInterval(boardJob.timer);
  boardJob = null;
  if (failure === 'unreachable') {
    spentToken = token;
    inbox = null;
    renderSendButtons();
    renderBoard();
    await copyToClipboard(message, 'message for your agent: its helper stopped. Paste it into your agent');
    return;
  }
  jobLine = { kind: job.kind, labels: job.labels, error: Boolean(failure) || !made, text: failure ?? (made ? 'Made the ' + what + '. The round reloads with it.' : 'The helper ended with nothing made.') };
  renderBoard();
  showToast(jobLine.error ? what.charAt(0).toUpperCase() + what.slice(1) + ': ' + jobLine.text : jobLine.text);
  followPendingRound();
}

// ---- The timeline: one track per board, each shot as wide as its time, then a ruler and the playhead.

function rulerStep(total) {
  return [1, 2, 5, 10, 15, 30, 60].find(function fits(step) { return total / step <= 12; }) ?? 60;
}

function renderTimeline() {
  const board = currentBoard();
  const head = element('div', 'board-timeline-head');
  const play = element('button', 'tool board-play');
  play.type = 'button';
  play.id = 'board-play';
  play.title = (playing ? 'Pause' : 'Play the animatic') + ', key Space';
  play.append(element('span', 'board-play-icon', playing ? '❚❚' : '▶'), element('span', 'label', playing ? 'Pause' : 'Play'), element('kbd', '', 'Space'));
  play.addEventListener('click', togglePlay);
  const clock = element('span', 'detail board-clock', videoTime(playhead) + ' / ' + videoTime(board.total));
  clock.id = 'board-time';
  head.append(play, clock);
  if (BOARD.target) {
    const off = Math.abs(board.total - BOARD.target) > 0.5;
    const runtime = element('span', 'board-pill' + (off ? ' warn' : ''), boardSeconds(board.total) + ' of ' + boardSeconds(BOARD.target));
    runtime.title = off ? 'The shots run ' + (board.total > BOARD.target ? 'over' : 'under') + ' the target length in brief.md' : 'On the target length';
    head.append(runtime);
  }
  if (BOARD.stage !== 'concepts') {
    const approved = board.labels.filter(function isApproved(label) { return BOARD.shots[label].approved; }).length;
    head.append(element('span', 'board-pill' + (approved === board.labels.length ? ' ok' : ''), approved + ' of ' + board.labels.length + ' approved'));
    const over = board.labels.filter(function isOver(label) { return BOARD.shots[label].over > 0; }).length;
    if (over) head.append(element('span', 'board-pill warn', over + (over === 1 ? ' VO runs over' : ' VOs run over')));
  }
  const spacer = element('span', 'board-spacer');
  head.append(spacer);
  const missing = BOARD.stage === 'board' ? board.labels.map(function shotOf(label) { return BOARD.shots[label]; }).filter(function needs(shot) { return shot.vo && !shot.voice; }) : [];
  if (missing.length) {
    const all = element('button', 'text-button board-voice-all');
    all.type = 'button';
    all.textContent = 'VO for ' + missing.length + (missing.length === 1 ? ' line' : ' lines') + ' · ' + money(voiceCost(missing));
    all.title = 'Read every line with no VO clip yet with ' + BOARD.voice.name;
    all.disabled = Boolean(boardJob);
    all.addEventListener('click', function onAll() { makeVoice([]); });
    head.append(all);
  }
  const voice = element('button', 'text-button board-voice');
  voice.type = 'button';
  voice.textContent = voiceOn ? 'Sound: on' : 'Sound: off';
  voice.title = 'The VO clips in the animatic, and the browser\'s voice for a line with none yet';
  voice.setAttribute('aria-pressed', String(voiceOn));
  voice.addEventListener('click', function onVoice() {
    voiceOn = !voiceOn;
    try { localStorage.setItem(BOARD_VOICE_KEY, voiceOn ? 'on' : 'off'); }
    catch {}
    renderTimeline();
  });
  const note = element('button', 'text-button board-note-here');
  note.type = 'button';
  note.id = 'board-note-here';
  note.append(element('span', 'label', 'Note at ' + videoTime(playhead)), element('kbd', '', 'N'));
  note.addEventListener('click', noteAtPlayhead);
  head.append(voice, note);

  const tracks = element('div', 'board-tracks');
  for (const item of BOARD.boards) {
    const track = element('div', 'board-track');
    track.dataset.current = String(item === board);
    if (BOARD.boards.length > 1) track.append(element('span', 'board-track-name', variantName(item.variant) + ' · ' + boardSeconds(item.total)));
    const lane = element('div', 'board-lane');
    for (const label of item.labels) lane.append(shotBlock(BOARD.shots[label]));
    if (item === board) lane.append(playheadMark(board), ...momentMarks(board));
    // A click anywhere on a lane picks the shot there and puts the playhead at that moment.
    lane.addEventListener('click', function onLane(event) {
      const box = lane.getBoundingClientRect();
      seek(item, Math.max(0, Math.min(item.total - 0.05, (event.clientX - box.left) / box.width * item.total)));
    });
    track.append(lane);
    tracks.append(track);
  }
  const ruler = element('div', 'board-ruler');
  const step = rulerStep(board.total);
  for (let at = 0; at <= board.total + 1e-9; at += step) {
    const tick = element('span', 'board-tick', videoTime(at));
    tick.style.left = at / board.total * 100 + '%';
    ruler.append(tick);
  }
  timeline.replaceChildren(head, tracks, ruler);
}

function shotBlock(shot) {
  const block = element('button', 'board-block');
  block.type = 'button';
  block.dataset.shot = shot.label;
  block.style.flexGrow = String(shot.duration);
  block.setAttribute('aria-pressed', String(shot.label === currentLabel()));
  block.dataset.over = String(shot.over > 0);
  const approval = shotNotes(shot.label, 'approve')[0];
  block.dataset.approved = shot.approved ? 'locked' : approval ? 'asked' : 'no';
  block.title = 'Shot ' + shot.n + ', ' + (shot.beat || shot.id) + ', ' + boardSeconds(shot.duration) + (shot.over > 0 ? '. VO ' + boardSeconds(shot.over) + ' over' : '') + (shot.approved ? '. Approved and locked' : approval ? '. Approved, ' + (approval.sent ? 'sent' : 'not sent') : '');
  const picture = element('img', 'board-thumb');
  picture.src = shot.thumb;
  picture.alt = '';
  const name = element('span', 'board-block-name', shot.n + ' ' + (shot.beat || shot.id));
  const meta = element('span', 'board-block-meta', boardSeconds(shot.duration) + (shot.over > 0 ? ' · VO +' + boardSeconds(shot.over) : ''));
  block.append(picture, name, meta);
  if (block.dataset.approved !== 'no') block.append(element('span', 'board-tick-mark', '✓'));
  const clip = clipToPlay(shot);
  if (clip) {
    const mark = element('span', 'board-pass-mark', clip.pass === 'final' ? 'F' : 'D');
    mark.dataset.pass = clip.pass;
    mark.title = passName(clip.pass) + ' clip, ' + clip.name;
    block.append(mark);
  }
  if (shot.changes.length && !(shot.changes.length === 1 && /^approved/.test(shot.changes[0]))) block.append(element('span', 'board-changed', ''));
  const count = notes.pins.filter(function isOn(pin) { return pin.label === shot.label && !pin.approve; }).length;
  if (count) block.append(element('span', 'board-notes-count', String(count)));
  return block;
}

function playheadMark(board) {
  const mark = element('span', 'board-playhead');
  mark.id = 'board-playhead';
  mark.style.left = Math.min(100, playhead / board.total * 100) + '%';
  return mark;
}

// The notes left at a moment, as small marks on the lane.
function momentMarks(board) {
  return notes.pins.filter(function isMoment(pin) { return pin.at !== undefined && board.labels.includes(pin.label); }).map(function markOf(pin) {
    const mark = element('button', 'board-moment', String(pinNumber(pin)));
    mark.type = 'button';
    mark.style.left = pin.at / board.total * 100 + '%';
    mark.title = videoTime(pin.at) + ': ' + pin.text;
    mark.addEventListener('click', function onMoment(event) {
      event.stopPropagation();
      stopPlaying();
      playhead = pin.at;
      jumpTo(pin);
      renderTimeline();
    });
    return mark;
  });
}

function seek(board, seconds) {
  playhead = Math.round(seconds * 10) / 10;
  const shot = shotAt(board, playhead);
  if (playing && playing.variant === board.variant) {
    playing = { variant: board.variant, from: playhead, startedAt: performance.now(), label: null };
    return;
  }
  stopPlaying();
  if (shot.label !== currentLabel()) showShot(shot.label);
  renderTimeline();
}

// ---- The animatic: each frame for its time, its camera move played on it, its VO as a caption and
// its super in its band. A clip, once generated, plays in its place.

function screenSvg() {
  try { return frame.contentDocument.body.firstElementChild; }
  catch { return null; }
}

// While the animatic plays, the frame shows without its labels, as the clean frame does.
function hideLabels(hidden) {
  try {
    const head = frame.contentDocument.head;
    const style = head.querySelector('#board-play-style');
    if (hidden && !style) head.append(Object.assign(frame.contentDocument.createElement('style'), { id: 'board-play-style', textContent: 'text { display: none !important; }' }));
    if (!hidden && style) style.remove();
  }
  catch {}
}

function moveFrame(shot, progress) {
  const svg = screenSvg();
  if (!svg) return;
  const move = CAMERA[shot?.moveKind];
  if (!move) {
    svg.style.transform = '';
    return;
  }
  const eased = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
  const between = function between(pair) { return pair ? pair[0] + (pair[1] - pair[0]) * eased : 0; };
  const shake = move.shake ? [Math.sin(progress * 37) * 0.6, Math.cos(progress * 29) * 0.5] : [0, 0];
  svg.style.transformOrigin = '50% 50%';
  svg.style.transform = 'translate(' + (between(move.x) + shake[0]) + '%, ' + (between(move.y) + shake[1]) + '%) scale(' + between(move.scale) + ') rotate(' + between(move.turn) + 'deg)';
}

// A clip on the frame: the shot's clip while the animatic plays, or one a ▶ in the shot panel plays.
function showClip(clip, at) {
  if (!clip) {
    clipVideo.pause();
    clipVideo.hidden = true;
    return;
  }
  if (clipVideo.dataset.src !== clip.src) {
    clipVideo.dataset.src = clip.src;
    clipVideo.src = clip.src;
  }
  clipVideo.hidden = false;
  try { clipVideo.currentTime = at; }
  catch {}
  clipVideo.play().catch(function noPlay() {});
}

function previewClip(clip) {
  stopPlaying();
  showClip(clip, 0);
}

function playVoice(shot) {
  voAudio.pause();
  voAudio.src = shot.voice.src;
  voAudio.currentTime = 0;
  voAudio.play().catch(function noPlay() {});
}

// Sound as a shot starts, at, seconds into it: its VO clip, else the browser reads the line.
function soundFor(shot, at) {
  voAudio.pause();
  try { speechSynthesis.cancel(); }
  catch {}
  if (!voiceOn || !shot.vo) return;
  if (!shot.voice) {
    if (at < 0.3) speak(shot);
    return;
  }
  if (at >= shot.voice.seconds) return;
  voAudio.src = shot.voice.src;
  voAudio.currentTime = at;
  voAudio.play().catch(function noPlay() {});
}

function renderPlayOverlays(shot) {
  caption.textContent = playing && shot?.vo ? shot.vo : '';
  caption.hidden = !caption.textContent;
  superText.textContent = playing && shot?.super ? shot.super : '';
  superText.hidden = !superText.textContent;
  if (shot?.superBox) Object.assign(superText.style, { left: shot.superBox.x + '%', top: shot.superBox.y + '%', width: shot.superBox.w + '%', height: shot.superBox.h + '%' });
  else Object.assign(superText.style, { left: '6%', top: '8%', width: '50%', height: '16%' });
  const clip = playing && shot ? clipToPlay(shot) : null;
  slate.textContent = playing && shot ? 'SH ' + String(shot.n).padStart(2, '0') + ' · ' + videoTime(playhead) + (clip ? ' · ' + passName(clip.pass).toUpperCase() + ' · ' + clip.name : ' · FRAME') : '';
  slate.dataset.pass = clip ? clip.pass : 'frame';
  slate.hidden = !slate.textContent;
}

function speak(shot) {
  if (!('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const line = new SpeechSynthesisUtterance(shot.vo);
    line.rate = 0.95;
    speechSynthesis.speak(line);
  }
  catch {}
}

function togglePlay() {
  if (playing) stopPlaying();
  else startPlaying();
}

function startPlaying() {
  const board = currentBoard();
  closeNote(true);
  if (annotating) setAnnotating(false);
  if (boardView === 'script') setView('board');
  if (playhead >= board.total - 0.05) playhead = 0;
  playing = { variant: board.variant, from: playhead, startedAt: performance.now(), label: null };
  document.body.dataset.playing = 'true';
  hideLabels(true);
  renderTimeline();
  requestAnimationFrame(tick);
}

function stopPlaying() {
  if (!playing) return;
  playing = null;
  document.body.dataset.playing = 'false';
  try { speechSynthesis.cancel(); }
  catch {}
  voAudio.pause();
  showClip(null);
  moveFrame(null, 0);
  hideLabels(false);
  renderPlayOverlays(null);
  renderTimeline();
}

function tick(now) {
  if (!playing) return;
  const board = boardOf(playing.variant);
  playhead = playing.from + (now - playing.startedAt) / 1000;
  if (playhead >= board.total) {
    playhead = board.total;
    stopPlaying();
    return;
  }
  const shot = shotAt(board, playhead);
  if (shot.label !== playing.label) {
    playing.label = shot.label;
    if (shot.label !== currentLabel()) showShot(shot.label);
    showClip(clipToPlay(shot), playhead - shot.in);
    soundFor(shot, playhead - shot.in);
    renderTimeline();
  }
  // A clip carries its own camera move; a frame gets the drawn one.
  moveFrame(clipToPlay(shot) ? null : shot, (playhead - shot.in) / shot.duration);
  renderPlayOverlays(shot);
  const mark = document.getElementById('board-playhead');
  if (mark) mark.style.left = playhead / board.total * 100 + '%';
  const clock = document.getElementById('board-time');
  if (clock) clock.textContent = videoTime(playhead) + ' / ' + videoTime(board.total);
  requestAnimationFrame(tick);
}

// ---- The script view: the board as a two-column A/V script, picture left, sound right.

function renderScript() {
  const board = currentBoard();
  const table = element('table', 'board-av');
  const head = element('thead');
  const headRow = element('tr');
  for (const name of ['#', 'Time', 'Video', 'Audio']) headRow.append(element('th', '', name));
  head.append(headRow);
  const body = element('tbody');
  for (const label of board.labels) {
    const shot = BOARD.shots[label];
    const row = element('tr');
    row.dataset.shot = label;
    row.setAttribute('aria-selected', String(label === currentLabel()));
    row.dataset.over = String(shot.over > 0);
    const number = element('td', 'board-av-number', String(shot.n));
    const time = element('td', 'board-av-time');
    time.append(element('span', '', videoTime(shot.in) + '–' + videoTime(shot.out)), element('span', 'detail', boardSeconds(shot.duration)));
    const video = element('td', 'board-av-video');
    const picture = element('img', 'board-thumb');
    picture.src = shot.thumb;
    picture.alt = '';
    const words = element('div', 'board-av-words');
    words.append(element('strong', '', shot.beat || pretty(shot.id)));
    const framing = [shot.size, shot.angle, shot.move].filter(Boolean).join(' · ');
    if (framing) words.append(element('span', 'detail', framing));
    words.append(element('span', '', shot.action));
    if (shot.super) words.append(element('span', 'board-av-super', 'Super: ' + shot.super));
    if (shot.realUI) words.append(element('span', 'board-tag', 'Real UI'));
    video.append(picture, words);
    const audio = element('td', 'board-av-audio');
    audio.append(element('span', 'board-av-vo', shot.vo ? 'VO: ' + shot.vo : 'No VO'));
    if (shot.meter) audio.append(element('span', 'board-meter', shot.meter));
    if (shot.sfx) audio.append(element('span', 'detail', 'SFX / music: ' + shot.sfx));
    const noteButton = element('button', 'text-button', 'Note');
    noteButton.type = 'button';
    noteButton.addEventListener('click', function onNote(event) {
      event.stopPropagation();
      showShot(label);
      noteScreen();
    });
    audio.append(noteButton);
    row.append(number, time, video, audio);
    row.addEventListener('click', function onRow() {
      showShot(label);
      playhead = shot.in;
      renderTimeline();
    });
    body.append(row);
  }
  const words = board.labels.reduce(function sum(total, label) { return total + BOARD.shots[label].words; }, 0);
  const foot = element('tfoot');
  const footRow = element('tr');
  const total = element('td', '', boardSeconds(board.total) + (BOARD.target ? ' of ' + boardSeconds(BOARD.target) : ''));
  total.colSpan = 2;
  const summary = element('td', '', words + ' words of VO, ' + boardSeconds(words / BOARD.pace) + ' at ' + BOARD.pace + ' words a second');
  summary.colSpan = 2;
  footRow.append(total, summary);
  foot.append(footRow);
  table.append(head, body, foot);
  const heading = element('h2', 'board-av-title', variantName(board.variant) + ' · A/V script');
  scriptView.replaceChildren(heading, table);
}

function setView(view) {
  boardView = view;
  if (view === 'script') stopPlaying();
  document.body.dataset.boardView = view;
  for (const button of viewSwitch.children) button.setAttribute('aria-pressed', String(button.dataset.view === view));
  if (view === 'script') renderScript();
  try { history.replaceState(null, '', stateHash() + (view === 'script' ? '&b=script' : '')); }
  catch {}
  fit();
}

// ---- Wiring.

function renderMarks() {
  const shot = currentShot();
  marks.innerHTML = shot && BOARD.stage !== 'concepts' ? shot.overlay : '';
}

function renderBoard() {
  renderInspector();
  renderTimeline();
  renderMarks();
  if (boardView === 'script') renderScript();
}

// Keys for the storyboard, ahead of the studio's own. Returns true when one did something.
function boardKey(event) {
  const key = String(event.key);
  if (key === 'Escape' && playing) { stopPlaying(); return true; }
  if (key === 'Escape' && !clipVideo.hidden) { showClip(null); return true; }
  if (!copyDialog.hidden || !finalDialog.hidden || editor) return false;
  if (key === ' ') { togglePlay(); return true; }
  if (key.toLowerCase() === 'v' && !event.shiftKey) { setView(boardView === 'board' ? 'script' : 'board'); return true; }
  if (key.toLowerCase() === 'a' && !event.shiftKey && BOARD.stage !== 'concepts') { toggleApprove(currentLabel()); return true; }
  if (key.toLowerCase() === 'n' && !event.shiftKey) { noteAtPlayhead(); return true; }
  if (key.toLowerCase() === 'm' && !event.shiftKey && currentShot()?.prompts.motion) { copyToClipboard(currentShot().prompts.motion, 'motion prompt'); return true; }
  return false;
}

document.addEventListener('studio:show', function onShow() {
  const shot = currentShot();
  if (shot && !playing && (playhead < shot.in || playhead >= shot.out)) playhead = shot.in;
  renderBoard();
  if (boardView !== 'script') return;
  try { history.replaceState(null, '', stateHash() + '&b=script'); }
  catch {}
});
// A new still, or another one picked onto the canvas, changes what the clip starts from.
document.addEventListener('studio:results', function onResults() {
  const shot = currentShot();
  const box = inspector.querySelector('.board-clips');
  if (shot && box) box.replaceWith(clipSection(shot));
});
// Notes change the approve button, the counts on the timeline and the moment marks.
new MutationObserver(function onNotes() {
  if (playing) return;
  renderInspector();
  renderTimeline();
  if (boardView === 'script') renderScript();
}).observe(notesList, { childList: true, subtree: true, characterData: true });

renderPlayOverlays(null);
setView(boardView);
renderBoard();
