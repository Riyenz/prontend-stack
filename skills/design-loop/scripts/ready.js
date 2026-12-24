// Ready to post, the last step of a blockout Design and of a storyboard: each place the piece posts to,
// side by side, as people will see it there, its caption under the post, edited in place, with checks
// under it. Approve and send saves each place's files and the captions as approved to final/<place>/
// through the studio server's post job, then sends the agent that made the piece a message with all of
// it. The step's line then follows that send: sent, the agent has it, its reply. Download stays, as a
// quiet link. The agent writes the captions and the user only edits them: opened with one missing, the
// step asks the agent for it by itself, once, as notes go, and the press waits. CAPTIONS is what
// captions.mjs's captionsForPage read for the page. A Design opens the view from Rounds, key F; a
// storyboard shows it on top of its film, in the view key X or F opens. Loaded
// before viewer.js, so it uses viewer.js's names only inside its functions; startReady() runs once the
// studio is up.

// The view on screen, in a Design: the storyboard's is its board view.
let readyOpen = false;
// The language the cards show, of those the captions have.
let readyLanguage = null;
// Words typed here and not approved yet, { place: { language: text } }, kept for the folder, so a reload
// or the next round keeps them.
let readyEdits = {};
// The post job while it runs, { started, text, controller }.
let readyJob = null;
// The newest Approve and send from this browser, { send, at, round, variant, via, to }, kept for the folder.
let readySent = null;
// The request for the captions still missing, { send, at, round, via, to }, kept for the folder, and when
// this page last tried to send it, 0 before.
let readyAsk = null;
let readyAskTried = 0;
const ASK_EVERY_MS = 1500;
const ASK_AGAIN_MS = 10000;
// A press that waits for the film to render first: the board's variant.
let readyFilmWait = null;
// The voice's faults a first press of Approve and send showed, joined: the next press sends the film as it is.
let readyWarned = null;
let readyView = null;
let readyBuilt = '';
let readySizer = null;

const READY_ICONS = {
  check: '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>',
  warn: '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.25 14.25 13.25H1.75z"/><path d="M8 6.5v3M8 11.25v.25"/></svg>',
  pencil: '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M10.75 2.75 13.25 5.25 5.5 13H3v-2.5z"/></svg>',
  folder: '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.75 4.25c0-.55.45-1 1-1h3.5l1.5 1.5h5.5c.55 0 1 .45 1 1v6.5c0 .55-.45 1-1 1h-10.5c-.55 0-1-.45-1-1z"/></svg>',
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10A4.25 4.25 0 0 1 12 7.2 4.25 4.25 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/></svg>',
  comment: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 12a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.1-4.4A8.5 8.5 0 1 1 20.5 12z"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3 9.8 14.2M21 3l-7 18-4.2-6.8L3 10z"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
};
const READY_HINT = 'Check each post as people will see it. Click a caption to change its words.';
// A link in a caption: Facebook opens it, Instagram does not.
const CAPTION_LINK = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|io|app|co|me|ly|link)\b/i;

function readyElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function readyStored(part) {
  try { return JSON.parse(localStorage.getItem('prontend-studio:ready-' + part + ':' + FOLDER)); }
  catch { return null; }
}

function storeReady(part, value) {
  try { localStorage.setItem('prontend-studio:ready-' + part + ':' + FOLDER, JSON.stringify(value)); }
  catch {}
}

// The view, made once: a Design's sits in the centre in place of the canvas, a storyboard's film.js puts
// on top of its film.
function readyElementView() {
  if (readyView) return readyView;
  readyView = readyElement('section', 'ready');
  readyView.id = 'ready-view';
  readyView.setAttribute('aria-label', 'Ready to post');
  readyView.addEventListener('input', onReadyInput);
  readyView.addEventListener('keydown', function onReadyKey(event) {
    if (event.key === 'Escape' && event.target.matches?.('[data-caption-text]')) event.target.blur();
  });
  return readyView;
}

function readyShown() {
  if (!CAPTIONS || ROUND === 'concepts') return false;
  return DESIGN ? readyOpen : Boolean(BOARD) && document.body.dataset.boardView === 'export';
}

function readyVariant() {
  return BOARD ? currentBoard().variant : groups[currentGroup]?.name ?? null;
}

// Every language the piece's captions use, in the order they come, typed ones too; English for a piece
// with none.
function readyLanguages() {
  const all = [...CAPTIONS.languages];
  for (const place of CAPTIONS.places) {
    for (const language of Object.keys(readyEdits[place.key] ?? {})) if (!all.includes(language)) all.push(language);
  }
  return all.length ? all : ['English'];
}

function shownLanguage() {
  const all = readyLanguages();
  return all.includes(readyLanguage) ? readyLanguage : all[0];
}

// A caption as the card shows it: the words, as typed here or as captions.json has them, and whether
// they are an edit or approved as they are.
function readyCaption(place, language) {
  const saved = place.captions.find(function isLanguage(caption) { return caption.language === language; }) ?? null;
  const original = saved?.text ?? '';
  const text = readyEdits[place.key]?.[language] ?? original;
  const edited = text.trim() !== original.trim();
  return { text, original, edited, approved: Boolean(saved?.approved) && !edited, at: saved?.at ?? null };
}

function readyEdited() {
  return CAPTIONS.places.some(function hasEdit(place) {
    return readyLanguages().some(function isEdited(language) { return readyCaption(place, language).edited; });
  });
}

function captionsApproved() {
  return CAPTIONS.places.every(function isApproved(place) {
    return place.captions.length > 0 && place.captions.every(function approved(caption) { return readyCaption(place, caption.language).approved; });
  });
}

// The captions with no words, as [{ place, language }]: with written false, those the agent has not
// written and the user has not typed; with written true, those the user emptied, which Undo puts back.
function captionsWithout(written) {
  return CAPTIONS.places.flatMap(function inPlace(place) {
    return readyLanguages().filter(function isEmpty(language) {
      const caption = readyCaption(place, language);
      return !caption.text.trim() && Boolean(caption.original) === written;
    }).map(function name(language) { return { place, language }; });
  });
}

// "Facebook · Instagram", or with several languages "Facebook · Instagram in Filipino".
function captionName({ place, language }) {
  return place.title + (readyLanguages().length > 1 ? ' in ' + language : '');
}

// What Approve and send approves: { place: { language: text } }, the words not empty.
function captionsToSend() {
  const out = {};
  for (const place of CAPTIONS.places) {
    for (const language of readyLanguages()) {
      const text = readyCaption(place, language).text.trim();
      if (text) (out[place.key] ??= {})[language] = text;
    }
  }
  return out;
}

// Where the step stands: writing, a caption the agent still owes; emptied, one the user cleared; draft,
// captions to check and send; sending; sent, from this round and variant;
// approved, captions approved with an earlier round or elsewhere, and this round's files not sent.
function readyPhase() {
  const board = BOARD ? currentBoard() : null;
  if (readyJob || (board && readyFilmWait === board.variant && jobOf(board.variant, 'render'))) return 'sending';
  const edited = readyEdited();
  if (!edited && readySent?.round === ROUND && readySent.variant === readyVariant()) return 'sent';
  if (captionsWithout(false).length) return 'writing';
  if (captionsWithout(true).length) return 'emptied';
  if (edited) return 'draft';
  return captionsApproved() ? 'approved' : 'draft';
}

// The step bar's primary: in a Design's rounds, Ready to post, key F, which opens the view; in the view,
// Approve and send to the agent, by name.
function readyAction() {
  if (!CAPTIONS || ROUND === 'concepts') return null;
  if (!readyShown()) {
    const group = DESIGN ? groups[currentGroup] : null;
    if (!group) return null;
    return { kind: 'ready', label: 'Ready to post', short: 'Ready to post', title: 'See ' + variantName(group.name) + ' as each place will post it, with its captions. Key F', key: 'F', sent: false };
  }
  const agent = agentName();
  const phase = readyPhase();
  if (phase === 'sending') {
    const seconds = readyJob ? Math.round((Date.now() - readyJob.started) / 1000) : null;
    const label = readyJob ? 'Sending… ' + seconds + ' s' : 'Rendering the film…';
    return { kind: 'post', label, short: label, title: readyJob?.text || 'The film renders first, then the posts go', key: null, sent: false, busy: true };
  }
  if (phase === 'sent') {
    const to = readySent.to || agent;
    return { kind: 'post', label: 'Sent to ' + to, short: 'Sent', title: 'Sent to ' + to + ' at ' + clockTime(readySent.at) + '. Change a caption to send it again.', key: null, sent: true };
  }
  if (phase === 'writing') {
    // From a file with no studio to pass the request on, the press copies it for the agent's chat.
    if (sendsTo() === 'copy') return { kind: 'post', label: 'Copy the request for ' + agent, short: 'Copy the request', title: 'Copy the request for the captions, to paste in ' + agent + '\'s chat', key: null, sent: false };
    return { kind: 'post', label: 'Waiting for the captions', short: 'Waiting for captions', title: writingLine().text, key: null, sent: false, disabled: true };
  }
  if (phase === 'emptied') return { kind: 'post', label: 'Approve and send to ' + agent, short: 'Approve and send', title: readyLine().text, key: null, sent: false, disabled: true };
  if (readyFaults() && readyWarned === readyFaults()) return { kind: 'post', label: 'Send it anyway', short: 'Send anyway', title: 'Send the film to ' + agent + ' with its voice not finished', key: null, sent: false };
  const label = phase === 'approved' ? 'Send ' + placeName(HERE) + ' to ' + agent : 'Approve and send to ' + agent;
  return { kind: 'post', label, short: phase === 'approved' ? 'Send ' + placeName(HERE) : 'Approve and send', title: 'Save each place\'s files and captions to ' + FOLDER + '/final and send them to ' + agent + ', who posts them', key: null, sent: false };
}

// What is wrong with the voice of the storyboard on screen, as one line; '' with nothing.
function readyFaults() {
  return BOARD ? filmWarnings(currentBoard()).join(' ') : '';
}

// The step bar's line in the view: { chip, state, text }, the chip a state once the press went.
function readyLine() {
  if (!readyShown()) return null;
  const phase = readyPhase();
  const agent = readySent?.to || agentName();
  if (phase === 'sending') return { text: readyJob ? (readyJob.text || 'Saving the files and the captions') + '…' : 'Rendering the film first. The posts go once it is done.' };
  if (phase === 'writing') return writingLine();
  if (phase === 'emptied') return { text: 'The caption for ' + captionName(captionsWithout(true)[0]) + ' is empty. Undo puts it back.' };
  if (phase === 'sent') {
    const record = sendRecord(readySent.send);
    const answer = Object.values(record?.answers ?? {}).sort(function newest(a, b) { return b.at - a.at; })[0];
    if (answer) return answer.state === 'not-done' ? { chip: 'Not done', state: 'not-done', text: answer.text } : { chip: agent + ' has it', state: '', text: answer.text };
    if (readySent.via === 'copy') return { chip: 'Copied ' + clockTime(readySent.at), state: 'sent', text: 'Paste it in ' + agent + '\'s chat. Its reply shows here.' };
    if (readySent.via === 'queue' && !record?.took) return { chip: 'Saved ' + clockTime(readySent.at), state: 'sent', text: capitalize(agent) + ' gets it when it listens again. Its reply shows here.' };
    if (record?.took) return { chip: agent + ' has it', state: '', text: 'Waiting for ' + agent + '\'s reply.' };
    return { chip: 'Sent ' + clockTime(readySent.at), state: 'sent', text: 'Waiting for ' + agent + '\'s reply.' };
  }
  if (readyFaults()) return { chip: 'Voice not finished', state: 'not-done', text: readyFaults() };
  if (phase === 'approved') {
    const later = readySent && readySent.round !== ROUND;
    return { chip: 'Captions approved', state: '', text: later ? placeName(HERE, true) + ' is new: send its files with them.' : 'Send the files of ' + variantName(readyVariant()) + ' with them.' };
  }
  if (BOARD && !filmDone(currentBoard())) return { text: 'Check each post as people will see it. The film renders on this Mac when you send it.' };
  return { text: READY_HINT };
}

// The line while the agent owes captions: it writes them, the request waits for it, or why it did not.
function writingLine() {
  const agent = agentName();
  if (isOlderRound()) return { text: 'This round has no captions.' };
  const ask = captionsAsked();
  if (!ask) return { text: sendsTo() === 'copy' ? 'No captions yet. Paste the request in ' + agent + '\'s chat.' : 'Asking ' + agent + ' for the captions.' };
  if (ask.answer) return { ...(ask.answer.state === 'not-done' ? { chip: 'Not done', state: 'not-done' } : { chip: capitalize(agent) + ' has it', state: '' }), text: ask.answer.text };
  if (ask.via === 'queue' && !ask.took) return { chip: 'Saved ' + clockTime(ask.at), state: 'sent', text: capitalize(agent) + ' gets the request for the captions when it listens again.' };
  return { text: capitalize(agent) + ' is writing the captions. They show here for you to edit.' };
}

// The request for this round's captions, from this browser or another, { at, via, took, answer }, or null
// when none is out. status.js has every request; one a build answered is over.
function captionsAsked() {
  const sends = agentStatus?.sends ?? [];
  const send = [...sends].reverse().find(function isRequest(item) { return item.id.startsWith('captions-') && !item.built && (item.round === ROUND || openSend(item)); });
  if (send) return { at: send.at, via: send.via, took: send.took, answer: Object.values(send.answers ?? {})[0] ?? null };
  return readyAsk?.round === ROUND && !sendRecord(readyAsk.send) ? { at: readyAsk.at, via: readyAsk.via, took: null, answer: null } : null;
}

// Asks the agent for the captions still missing, by itself, once a round: on the newest one, once
// status.js and rounds.js say none is out. Its id is the same from every page that asks, so the studio
// server keeps one. A request that did not get through goes again a little later.
async function askForCaptions() {
  if (!readyShown() || readyPhase() !== 'writing') return;
  refreshReady();
  if (!statusReadAt || document.body.dataset.live !== 'true' || isOlderRound() || sendsTo() === 'copy') return;
  readyAsk = readyStored('ask');
  if (captionsAsked() || Date.now() - readyAskTried < ASK_AGAIN_MS) return;
  readyAskTried = Date.now();
  const before = (agentStatus?.sends ?? []).filter(function isRequest(item) { return item.id.startsWith('captions-' + ROUND + '-'); }).length;
  const send = 'captions-' + ROUND + '-' + (before + 1);
  const text = withSendId(captionsMessage(), send);
  const sent = SERVED ? await deliverServed(text) : await deliverFromFile(text);
  if (sent.via === 'copy') return;
  readyAsk = { send, at: Date.now(), round: ROUND, via: sent.via, to: sent.to ?? agentName() };
  storeReady('ask', readyAsk);
  renderStep();
  refreshReady();
}

// The request: which captions, where to write them, and to build the round again.
function captionsMessage() {
  const lines = messageHead('Captions needed, from the ' + WORDS.skill + ' studio.');
  lines.push('Write captions: ' + captionsWithout(false).map(captionName).join(', '));
  if (CAPTIONS.problems.length) lines.push('Problems in captions.json: ' + CAPTIONS.problems.join('; '));
  lines.push('', 'Next: use the ' + WORDS.skill + ' skill, Ready to post. The user opened Ready to post and these captions are not written. Write them in ' + FOLDER + '/captions.json, one for each place and language, as the design-loop skill\'s references/ready-to-post.md says, and keep the ones already there. Then build ' + ROUND + ' again with round.mjs, or the newest round if you built one since.' + (BOARD ? ' Change nothing else and render nothing: the film stays as it is.' : ' Change nothing else.') + ' Do not ask the user to write any: they read and edit them in the studio. If you cannot write them, say why: status.mjs ' + FOLDER + ' --not-done captions \'<reason>\'.');
  return lines.join('\n') + '\n';
}

function readyChip(line) {
  const chip = readyElement('span', 'note-chip', line.chip);
  if (line.state) chip.dataset.state = line.state;
  return chip;
}

// A Design round's steps, for viewer.js's renderStep: Rounds and Ready to post are this page's two views,
// the concepts a link to their page. Ready to post is done once its send went.
function designSteps(current, latest) {
  const shown = readyOpen ? 'ready' : 'canvas';
  const sent = readyPhase() === 'sent';
  return LOOP.steps.map(function stepOf(name, index) {
    const view = name === 'Rounds' ? 'canvas' : name === 'Ready to post' ? 'ready' : null;
    const state = index < current || (view === 'ready' && sent) ? 'done' : index === current ? 'current' : 'later';
    return { name, state, view, selected: view === shown, title: view === 'ready' ? 'Ready to post, key F' : 'The variants', file: !view && index < current ? latest[name] : null };
  });
}

// ---- The view.

function setReadyOpen(open) {
  if (!DESIGN || !CAPTIONS || ROUND === 'concepts') return;
  if (open) {
    finishWords();
    if (editing) setEditing(false);
  }
  readyOpen = open;
  document.body.dataset.readyView = String(open);
  saveState();
  // Words edited on the canvas since show in the pictures.
  readyBuilt = '';
  if (open) renderReady();
  renderStep();
  if (!open) fit();
}

// The cards are made again only when what they show changes: the variant, the language, the film. Else
// their words, checks and marks change in place, so a caption being typed keeps its caret.
function renderReady() {
  if (!readyShown()) return;
  const view = readyElementView();
  const variant = readyVariant();
  const record = BOARD ? filmShown(currentBoard()) : null;
  const built = [variant, shownLanguage(), record?.created ?? '', CAPTIONS.places.map(function key(place) { return place.key; }).join()].join('|');
  if (readyBuilt !== built || !view.childElementCount) {
    readyBuilt = built;
    buildReady(view, variant, record);
  }
  refreshReady();
}

function buildReady(view, variant, record) {
  readySizer?.disconnect();
  const parts = [];
  const state = readyElement('p', 'ready-state');
  state.setAttribute('aria-hidden', 'true');
  parts.push(state);
  const head = readyElement('div', 'ready-head');
  head.append(readyElement('h2', 'ready-title', variantName(variant)));
  if (CAPTIONS.posts) head.append(readyElement('span', 'detail', 'Posts ' + CAPTIONS.posts));
  const languages = readyLanguages();
  if (languages.length > 1) {
    const switcher = readyElement('div', 'segmented lang-switch');
    switcher.setAttribute('role', 'group');
    switcher.setAttribute('aria-label', 'Language');
    for (const language of languages) {
      const button = readyElement('button', '', language);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(language === shownLanguage()));
      button.addEventListener('click', function onLanguage() {
        readyLanguage = language;
        renderReady();
      });
      switcher.append(button);
    }
    head.append(switcher);
  }
  parts.push(head);
  const cards = readyElement('div', 'ready-cards');
  for (const place of CAPTIONS.places) cards.append(placeCard(place, variant, record));
  parts.push(cards);
  if (DESIGN) {
    const foot = readyElement('p', 'ready-foot');
    const count = groups[currentGroup]?.screens.length ?? 0;
    const download = readyElement('button', 'text-button ready-download', count === 1 ? 'Download the PNG' : 'Download ' + count + ' PNGs');
    download.type = 'button';
    download.title = 'Render every screen of ' + variantName(variant) + ' to ' + FOLDER + '/final and download ' + (count === 1 ? 'it' : 'them as a zip');
    download.addEventListener('click', function onDownload() { exportDesign(); });
    foot.append(download);
    parts.push(foot);
  }
  view.replaceChildren(...parts);
}

// A place: its title and files, the post with the caption under it, and where its files went.
function placeCard(place, variant, record) {
  const card = readyElement('section', 'place-card');
  card.dataset.place = place.key;
  const head = readyElement('header', 'place-head');
  head.append(readyElement('h3', 'place-title', place.title), readyElement('span', 'detail place-files', placeFiles(place, record)));
  const language = shownLanguage();
  const caption = readyElement('div', 'caption-card');
  Object.assign(caption.dataset, { caption: '', place: place.key, language, look: place.look });
  caption.append(postPreview(place, record, language), captionFoot(place));
  const foot = readyElement('footer', 'place-foot');
  const folder = readyElement('span', 'place-folder');
  folder.innerHTML = READY_ICONS.folder;
  folder.append(readyElement('span', '', FOLDER + '/final/' + place.key + '/'));
  folder.hidden = true;
  foot.append(folder);
  card.append(head, caption, foot);
  return card;
}

// The screens of the variant on screen that a place takes, by their sizes.
function placeScreens(place) {
  const group = groups[currentGroup];
  return (group?.screens ?? []).filter(function fits(screen) { return placeFits(place, CANVAS?.[screen.label]); });
}

function placeFits(place, size) {
  if (!place.ratios || !size) return true;
  return place.ratios.some(function isRatio([across, down]) { return Math.abs(size[0] / size[1] - across / down) <= 0.01 * (across / down); });
}

function placeFiles(place, record) {
  if (BOARD) {
    const [width, height] = Object.values(CANVAS ?? {})[0] ?? [];
    return record ? 'MP4 · ' + boardSeconds(record.seconds) + ' · ' + width + ' × ' + height : 'MP4 · rendered when you send it';
  }
  const screens = placeScreens(place);
  if (!screens.length) return 'No screen of this size';
  const [width, height] = CANVAS[screens[0].label];
  return (screens.length === 1 ? '1 image' : screens.length + ' slides') + ' · ' + width + ' × ' + height;
}

// The post as people see it there: the feed's post, or TikTok's tall screen with its buttons down the
// side; the caption under the picture, after the account's name, edited in place.
function postPreview(place, record, language) {
  const post = readyElement('article', 'post post-' + (place.look === 'tiktok' ? 'tiktok' : 'feed'));
  const picture = postPicture(place, record);
  const text = readyElement('span', 'caption-text');
  text.dataset.captionText = '';
  text.contentEditable = 'plaintext-only';
  if (text.contentEditable !== 'plaintext-only') text.contentEditable = 'true';
  text.spellcheck = true;
  text.setAttribute('role', 'textbox');
  text.setAttribute('aria-multiline', 'true');
  text.setAttribute('aria-label', 'Caption for ' + place.title + (readyLanguages().length > 1 ? ', ' + language : ''));
  text.dataset.placeholder = 'No caption yet';
  text.textContent = readyCaption(place, language).text;
  const caption = readyElement('p', 'post-caption');
  caption.append(readyElement('span', 'post-name', accountName()), ' ', text);
  if (place.look === 'tiktok') {
    const screen = readyElement('div', 'tt-screen');
    const rail = readyElement('div', 'tt-rail');
    rail.setAttribute('aria-hidden', 'true');
    rail.append(postAvatar('tt-avatar'));
    for (const icon of ['heart', 'comment', 'share']) {
      const item = readyElement('span', 'tt-icon');
      item.innerHTML = READY_ICONS[icon];
      rail.append(item);
    }
    screen.append(picture, rail);
    post.append(screen, caption);
    return post;
  }
  const head = readyElement('header', 'post-head');
  head.append(postAvatar('post-avatar'), readyElement('span', 'post-name', accountName()));
  if (BOARD) head.append(readyElement('span', 'post-kind', 'Reel'));
  const actions = readyElement('div', 'post-actions');
  actions.setAttribute('aria-hidden', 'true');
  actions.innerHTML = READY_ICONS.heart + READY_ICONS.comment + READY_ICONS.share;
  const slides = BOARD ? 0 : placeScreens(place).length;
  if (slides > 1) {
    const dots = readyElement('span', 'post-dots');
    for (let index = 0; index < slides; index += 1) dots.append(readyElement('i', index ? '' : 'on'));
    actions.append(dots);
  }
  post.append(head, picture, actions, caption);
  return post;
}

// The post's picture: a Design's first screen of the place's size, drawn live from the round's own page;
// a storyboard's film, by its first still.
function postPicture(place, record) {
  const box = readyElement('div', 'post-picture');
  if (BOARD) {
    // The feed shows a video between 4:5 and 1.91:1, cropped to fit; TikTok shows it whole.
    const [width, height] = Object.values(CANVAS ?? {})[0] ?? [9, 16];
    box.style.aspectRatio = String(place.look === 'tiktok' ? width / height : Math.min(1.91, Math.max(0.8, width / height)));
    const still = record?.stills?.[0]?.src;
    if (!record) {
      box.append(readyElement('span', 'post-empty', 'The film shows here once it is rendered.'));
      return box;
    }
    if (still) {
      const image = readyElement('img', 'post-still');
      image.src = still;
      image.alt = 'The film\'s first shot';
      box.append(image);
    }
    const play = readyElement('span', 'post-play');
    play.innerHTML = READY_ICONS.play;
    box.append(play);
    return box;
  }
  const screens = placeScreens(place);
  if (!screens.length) {
    box.style.aspectRatio = place.ratios ? place.ratios[0][0] + ' / ' + place.ratios[0][1] : '1 / 1';
    box.append(readyElement('span', 'post-empty', variantName(readyVariant()) + ' has no screen of this size.'));
    return box;
  }
  const [width, height] = CANVAS[screens[0].label];
  box.style.aspectRatio = width + ' / ' + height;
  const shot = readyElement('iframe', 'post-shot');
  shot.title = screenName(screens[0].label);
  shot.tabIndex = -1;
  shot.setAttribute('aria-hidden', 'true');
  shot.style.width = width + 'px';
  shot.style.height = height + 'px';
  shot.dataset.width = String(width);
  // The page holds the round as it was built: the words and background changed here since go on it too.
  shot.addEventListener('load', function onShotLoad() {
    const doc = shot.contentDocument;
    if (doc?.body) new shot.contentWindow.MutationObserver(function onShown() { layEditsOn(doc, screens[0].label); }).observe(doc.body, { childList: true });
    shot.contentWindow.postMessage({ type: 'design-lab:show', variant: screens[0].label }, '*');
  });
  shot.srcdoc = SCREEN;
  box.append(shot);
  if (screens.length > 1) box.append(readyElement('span', 'post-count', '1/' + screens.length));
  readySizer ??= new ResizeObserver(function onPictureResize(entries) {
    for (const entry of entries) {
      const frame = entry.target.querySelector('.post-shot');
      if (frame) frame.style.transform = 'scale(' + entry.target.clientWidth / Number(frame.dataset.width) + ')';
    }
  });
  readySizer.observe(box);
  return box;
}

function accountName() {
  return CAPTIONS.account || 'Your Page';
}

// The account's round face: the brand's picture from captions.json, else its first letter.
function postAvatar(className) {
  const face = readyElement('span', className);
  if (CAPTIONS.avatar) {
    const image = readyElement('img');
    image.src = CAPTIONS.avatar;
    image.alt = '';
    face.append(image);
  }
  else face.append(readyElement('span', 'avatar-letter', accountName().charAt(0).toUpperCase()));
  return face;
}

// The checks under the post, then the marks: Your edit with Undo, or Approved.
function captionFoot(place) {
  const foot = readyElement('div', 'caption-foot');
  const names = place.look === 'feed' ? ['length', 'first', 'link'] : ['length', 'first'];
  for (const name of names) {
    const check = readyElement('span', 'check');
    check.dataset.check = name;
    check.innerHTML = READY_ICONS.check + READY_ICONS.warn;
    check.append(readyElement('span', 'check-text'));
    foot.append(check);
  }
  const edited = readyElement('span', 'caption-mark caption-edited');
  edited.innerHTML = READY_ICONS.pencil;
  const undo = readyElement('button', 'text-button', 'Undo');
  undo.type = 'button';
  undo.title = 'Put back the caption as it was';
  undo.addEventListener('click', function onUndo() { undoCaption(place.key, shownLanguage()); });
  edited.append(readyElement('span', '', 'Your edit'), undo);
  const approved = readyElement('span', 'caption-mark caption-approved');
  approved.innerHTML = READY_ICONS.check;
  approved.append(readyElement('span', 'approved-text', 'Approved'));
  foot.append(edited, approved);
  return foot;
}

// Words of a caption: a hashtag is not a word, a link is one.
function captionWords(text) {
  return text.split(/\s+/).filter(function isWord(word) { return word && !word.startsWith('#') && /[\p{L}\p{N}]/u.test(word); });
}

// A caption's checks: { name: { state, text, title } }, a quiet check while the words fit, a warning
// that says what to change when they don't. The first line shows before "more".
function captionChecks(text) {
  const total = captionWords(text).length;
  const first = captionWords(text.split('\n')[0] ?? '').length;
  const link = CAPTION_LINK.test(text);
  return {
    length: { state: total > 25 || total < 10 ? 'warn' : 'ok', text: !total ? 'No caption' : total > 25 ? total + ' words, keep to 25' : total < 10 ? total + (total === 1 ? ' word' : ' words') + ', add a few' : total + ' words', title: 'A caption is 10 to 25 words. Hashtags don\'t count.' },
    first: { state: first > 10 ? 'warn' : 'ok', text: 'First line ' + first + ' words, keep to 10', title: 'The first line shows before "more": 10 words or fewer.' },
    link: { state: link ? 'note' : 'ok', text: link ? 'Link: Facebook opens it, Instagram does not' : 'No link', title: 'Instagram shows a link in a caption as plain words.' },
  };
}

// The words, checks and marks of every card, and the folder lines, as they stand now.
function refreshReady() {
  if (!readyView) return;
  const phase = readyPhase();
  for (const card of readyView.querySelectorAll('.caption-card')) {
    const place = CAPTIONS.places.find(function isPlace(item) { return item.key === card.dataset.place; });
    if (!place) continue;
    const caption = readyCaption(place, card.dataset.language);
    const text = card.querySelector('[data-caption-text]');
    if (document.activeElement !== text && text.textContent !== caption.text) text.textContent = caption.text;
    card.dataset.state = !caption.original && !caption.text.trim() ? 'missing' : caption.edited ? 'edited' : caption.approved ? 'approved' : 'draft';
    const checks = captionChecks(caption.text);
    for (const check of card.querySelectorAll('[data-check]')) {
      const found = checks[check.dataset.check];
      check.dataset.state = found.state;
      check.title = found.title;
      const words = check.querySelector('.check-text');
      if (words.textContent !== found.text) words.textContent = found.text;
    }
    const approved = card.querySelector('.approved-text');
    approved.textContent = caption.at ? 'Approved ' + readyWhen(caption.at) : 'Approved';
    const folder = card.closest('.place-card')?.querySelector('.place-folder');
    if (folder) folder.hidden = !(phase === 'sent' || (caption.approved && place.files.length));
  }
  const state = readyView.querySelector('.ready-state');
  const line = phase === 'draft' ? null : readyLine();
  if (state) state.replaceChildren(...(line?.chip ? [readyChip(line), ' ', line.text] : line ? [line.text] : []));
}

// "16:28" today, else "Dec 18".
function readyWhen(at) {
  const day = new Date(at);
  return day.toDateString() === new Date().toDateString() ? clockTime(at) : day.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function onReadyInput(event) {
  const text = event.target.closest?.('[data-caption-text]');
  if (!text) return;
  const card = text.closest('.caption-card');
  setReadyCaption(card.dataset.place, card.dataset.language, text.innerText.replace(/\r\n?/g, '\n').replace(/\n$/, ''));
}

function setReadyCaption(place, language, text) {
  const shown = CAPTIONS.places.find(function isPlace(item) { return item.key === place; });
  const original = shown?.captions.find(function isLanguage(caption) { return caption.language === language; })?.text ?? '';
  readyEdits[place] ??= {};
  if (text.trim() === original.trim()) delete readyEdits[place][language];
  else readyEdits[place][language] = text;
  if (!Object.keys(readyEdits[place]).length) delete readyEdits[place];
  storeReady('edits', readyEdits);
  refreshReady();
  renderStep();
}

function undoCaption(place, language) {
  setReadyCaption(place, language, CAPTIONS.places.find(function isPlace(item) { return item.key === place; })?.captions.find(function isLanguage(caption) { return caption.language === language; })?.text ?? '');
  refreshReady();
}

// ---- Approve and send.

// Saves each place's files and the captions to final/<place>/ through the studio server, then sends the
// agent the message. A storyboard's film renders first when the board changed since its last render, and
// is not sent when its check finds something: the next press sends it.
// With no studio on this Mac, the message asks the agent to save them itself.
async function approveAndSend() {
  if (readyJob) return;
  const variant = readyVariant();
  const captions = captionsToSend();
  if (readyPhase() === 'writing') {
    await copyOut(captionsMessage(), 'The request for the captions is copied. Paste it in ' + agentName() + '\'s chat.');
    return;
  }
  const board = BOARD ? currentBoard() : null;
  if (readyFaults() && readyWarned !== readyFaults()) {
    readyWarned = readyFaults();
    renderStep();
    filmView.querySelector('.film-warning')?.scrollIntoView({ block: 'center' });
    return;
  }
  if (board && !filmDone(board) && studioKnown()) {
    readyFilmWait = board.variant;
    if (!jobOf(board.variant, 'render')) {
      renderFilm(function sendOnceRendered(open) {
        if (readyFilmWait !== board.variant) return;
        readyFilmWait = null;
        if (open) renderStep();
        else approveAndSend();
      });
    }
    renderStep();
    return;
  }
  readyFilmWait = null;
  let result = null;
  if (studioKnown()) {
    readyJob = { started: Date.now(), text: '', controller: new AbortController() };
    renderStep();
    const ended = await runInStudio('/post', { round: ROUND, variant, captions, ...(board ? { film: 'film-' + FILM_QUALITY + '.mp4' } : {}) }, {
      signal: readyJob.controller.signal,
      onEvent: function onPostEvent(event) {
        if (event.type === 'status' && readyJob) readyJob.text = event.text;
        if (event.type === 'result') result = event.result;
        renderStep();
      },
    });
    readyJob = null;
    if (ended || !result) {
      const why = ended?.trouble === 'unreachable' || ended?.trouble === 'none' ? 'Couldn\'t reach the studio on this Mac. Ask your agent to start it: serve.mjs start.' : ended?.text || 'It stopped with an error.';
      showToast('Not sent. ' + why);
      renderStep();
      return;
    }
    keepApproved(captions, result);
  }
  const send = markSent({ pins: [], general: null, pick: null });
  await deliver(readyMessage(variant, captions, result), 'the posts of ' + variantName(variant), '', { send, next: null });
  readySent = { send, at: Date.now(), round: ROUND, variant, via: outbox?.via ?? 'copy', to: outbox?.to ?? agentName() };
  storeReady('sent', readySent);
  renderReady();
  renderStep();
}

// The page holds the round as it was built: what was approved goes in now, so the cards say so.
function keepApproved(captions, result) {
  for (const place of CAPTIONS.places) {
    place.captions = Object.entries(captions[place.key] ?? {}).map(function approved([language, text]) { return { language, text, approved: true, at: result.at }; });
    place.files = (result.files[place.key] ?? []).map(function name(file) { return file.split('/').pop(); });
  }
  readyEdits = {};
  storeReady('edits', readyEdits);
}

// final/<place>/caption.md, or caption-<language>.md when the place has several, as captions.mjs names it.
function captionPath(place, language, count) {
  const slug = String(language).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-');
  return 'final/' + place + '/' + (count > 1 ? 'caption-' + slug + '.md' : 'caption.md');
}

// The message: what was approved, where each place's files and captions are, the captions themselves,
// and what to do next. result is the post job's, or null with no studio, when the agent saves them.
function readyMessage(variant, captions, result) {
  const lines = messageHead('Ready to post from the ' + WORDS.skill + ' studio.');
  lines.push('Ready to post: ' + variant + ' (' + variantName(variant) + ')');
  if (CAPTIONS.posts) lines.push('Posts: ' + CAPTIONS.posts);
  for (const place of CAPTIONS.places) {
    const files = result ? result.files[place.key] ?? [] : [];
    lines.push('', '### ' + place.title + ', ' + FOLDER + '/final/' + place.key + '/');
    if (result) lines.push(files.length ? 'Files: ' + files.map(function where(file) { return FOLDER + '/' + file; }).join(', ') : 'Files: none, as ' + variantName(variant) + ' has no screen of this size.');
    const texts = Object.entries(captions[place.key] ?? {});
    for (const [language, text] of texts) {
      lines.push('Caption' + (texts.length > 1 ? ' in ' + language : '') + ': ' + FOLDER + '/' + captionPath(place.key, language, texts.length));
      lines.push(...text.split('\n').map(function quoted(line) { return '> ' + line; }));
    }
  }
  const answer = 'Then answer in one line, with what you posted or when it goes out, using the design-loop skill\'s status.mjs: status.mjs ' + FOLDER + ' --answered post \'<one line>\'. The studio shows that line under Ready to post.';
  const post = 'Post each place\'s files with its caption, word for word as approved' + (CAPTIONS.posts ? ', on ' + CAPTIONS.posts : '') + '. If you cannot post to a place, say so in your answer.';
  if (result) lines.push('', 'Next: use the ' + WORDS.skill + ' skill, Ready to post. ' + post + ' ' + answer);
  else {
    const film = BOARD ? ' --film film-' + FILM_QUALITY + '.mp4' : '';
    lines.push('', 'Next: use the ' + WORDS.skill + ' skill, Ready to post. The studio was off, so nothing is saved yet. Put the captions above in ' + FOLDER + '/captions.json, then run the design-loop skill\'s post.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + variant + film + ' to save each place\'s files and the captions to ' + FOLDER + '/final/<place>/. ' + post + ' ' + answer);
  }
  return lines.join('\n') + '\n';
}

// status.js changed: the step's line follows the send.
function readyStatusChanged() {
  if (!readyShown()) return;
  renderStep();
  refreshReady();
}

// viewer.js calls it once the studio is up, for a page with captions.
function startReady() {
  readyEdits = readyStored('edits') ?? {};
  readySent = readyStored('sent');
  readyAsk = readyStored('ask');
  setInterval(askForCaptions, ASK_EVERY_MS);
  if (DESIGN && ROUND !== 'concepts') {
    document.getElementById('centre').append(readyElementView());
    // Ready to post open as the round was built again, or the page reloaded: it opens there.
    readyOpen = start.get('p') === '1';
    document.body.dataset.readyView = String(readyOpen);
    document.addEventListener('studio:show', function onReadyShow() { if (readyOpen) renderReady(); });
  }
}
