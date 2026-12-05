// The storyboard in Prontend Studio, added after viewer.js in a storyboard round. BOARD holds each
// shot by label in play order: its fields, its timing, its prompts, the marks over its frame and a
// small picture. This file adds the timeline with the animatic under the stage, the shot panel on the
// right, and the A/V script view. Notes, pins, Send, Final, rounds and the theme stay viewer.js's:
// a note at a moment, an approval and a model pick are notes like any other, so they reach the
// agent the same way.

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
let voiceOn = false;
try { voiceOn = localStorage.getItem(BOARD_VOICE_KEY) === 'on'; }
catch {}

function boardTime(seconds) {
  const tenths = Math.round(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const rest = (tenths - minutes * 600) / 10;
  return String(minutes).padStart(2, '0') + ':' + String(Math.floor(rest)).padStart(2, '0') + (tenths % 10 ? '.' + (tenths % 10) : '');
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

// ---- Layout: the timeline under the stage, the shot panel on the right, the view switch on top.

const centre = element('div', 'board-centre');
stage.replaceWith(centre);
const scriptView = element('div', 'board-script');
scriptView.id = 'board-script';
const timeline = element('section', 'board-timeline');
timeline.id = 'board-timeline';
timeline.setAttribute('aria-label', 'Timeline');
centre.append(stage, scriptView, timeline);
const inspector = element('aside', 'panel board-inspector');
inspector.id = 'board-inspector';
inspector.setAttribute('aria-label', 'Shot');
centre.after(inspector);

// The Prompt section of the studio, for the start frame: it moves into the shot panel.
const promptPanel = document.getElementById('prompt-panel');
const generateLabel = promptPanel.querySelector('#generate-button .label');
if (generateLabel) generateLabel.textContent = 'Generate still';
const marks = element('div', 'board-marks');
const caption = element('div', 'board-caption');
const superText = element('div', 'board-super');
const slate = element('div', 'board-slate');
deviceWrap.append(marks, superText, caption, slate);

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
document.querySelector('#variants').previousElementSibling.textContent = BOARD.stage === 'concepts' ? 'Concepts' : 'Board';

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
  inspector.replaceChildren();
  if (!shot) return;
  const head = element('section', 'panel-section board-head');
  const title = element('h2', 'board-title');
  title.append(element('span', 'board-number', String(shot.n)), element('span', '', shot.beat || pretty(shot.id)));
  const when = element('p', 'board-when', boardTime(shot.in) + '–' + boardTime(shot.out) + ' · ' + boardSeconds(shot.duration));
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
  inspector.append(promptPanel);
  if (shot.prompts.end) inspector.append(promptBlock('End frame · image', shot.prompts.end, null, 'end-frame prompt', ''));
  inspector.append(promptBlock('Motion · video', shot.prompts.motion, motionSettings(shot), 'motion prompt', 'M'));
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

function motionSettings(shot) {
  const line = element('div', 'prompt-settings board-model');
  const select = element('select', 'board-model-pick');
  select.setAttribute('aria-label', 'Video model for this shot');
  const picked = shotNotes(shot.label, 'model').find(function isUnsent(pin) { return !pin.sent; })?.model ?? shot.model;
  for (const model of BOARD.models) {
    const option = element('option', '', model.name + ' · $' + model.price + '/s');
    option.value = model.id;
    option.selected = model.id === picked;
    select.append(option);
  }
  select.addEventListener('change', function onModel() { pickModel(shot.label, select.value); });
  const model = BOARD.models.find(function isModel(item) { return item.id === shot.model; });
  const clip = shot.clip ? 'clip ' + shot.clip + ' s' + (shot.clip > shot.duration + 1e-9 ? ', trim to ' + boardSeconds(shot.duration) : '') : 'too long for this model';
  const facts = [clip, model?.audio ? 'sound on' : 'no sound', shot.prompts.end ? 'end frame on' : model?.end ? 'end frame off' : 'no end frame'];
  line.append(select, element('span', 'board-model-facts', 'Set in the video tool: ' + facts.join(' · ')));
  if (picked !== shot.model) line.append(element('span', 'board-model-facts', 'Asked for ' + modelName(picked) + ' in a note; this round still targets ' + modelName(shot.model) + '.'));
  return line;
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
  const clock = element('span', 'detail board-clock', boardTime(playhead) + ' / ' + boardTime(board.total));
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
  const voice = element('button', 'text-button board-voice');
  voice.type = 'button';
  voice.textContent = voiceOn ? 'VO read aloud: on' : 'VO read aloud: off';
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
  note.append(element('span', 'label', 'Note at ' + boardTime(playhead)), element('kbd', '', 'N'));
  note.addEventListener('click', noteAtPlayhead);
  head.append(spacer, voice, note);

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
    const tick = element('span', 'board-tick', boardTime(at));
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
    mark.title = boardTime(pin.at) + ': ' + pin.text;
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

function renderPlayOverlays(shot) {
  caption.textContent = playing && shot?.vo ? shot.vo : '';
  caption.hidden = !caption.textContent;
  superText.textContent = playing && shot?.super ? shot.super : '';
  superText.hidden = !superText.textContent;
  if (shot?.superBox) Object.assign(superText.style, { left: shot.superBox.x + '%', top: shot.superBox.y + '%', width: shot.superBox.w + '%', height: shot.superBox.h + '%' });
  else Object.assign(superText.style, { left: '6%', top: '8%', width: '50%', height: '16%' });
  slate.textContent = playing && shot ? 'SH ' + String(shot.n).padStart(2, '0') + ' · ' + boardTime(playhead) : '';
  slate.hidden = !slate.textContent;
}

function speak(shot) {
  if (!voiceOn || !shot.vo || !('speechSynthesis' in window)) return;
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
    speak(shot);
    renderTimeline();
  }
  moveFrame(shot, (playhead - shot.in) / shot.duration);
  renderPlayOverlays(shot);
  const mark = document.getElementById('board-playhead');
  if (mark) mark.style.left = playhead / board.total * 100 + '%';
  const clock = document.getElementById('board-time');
  if (clock) clock.textContent = boardTime(playhead) + ' / ' + boardTime(board.total);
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
    time.append(element('span', '', boardTime(shot.in) + '–' + boardTime(shot.out)), element('span', 'detail', boardSeconds(shot.duration)));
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
