const SCREEN = __SCREEN__;
// The screen's folder from the repo root, such as ".design-lab/settings". Notes name it for the agent.
const FOLDER = __FOLDER__;
// null in a design-loop round, which shows app screens at device sizes. In a blockout round, the size
// of each image by label, as [width, height]: the studio shows each at its own size, with no device
// switch, and notes name the region (a <g id> with a label) under a pin.
const CANVAS = __CANVAS__;
// null in a design-loop round. In a blockout round, by label, { text, size }: the prompt to send with
// the clean PNG, as export.mjs writes it to final/prompt.md, and the size for the image tool's own
// settings, such as "16:9, 1600 x 900", shown above the prompt and never copied with it.
const PROMPTS = __PROMPTS__;
// null when the round has no changes.json: round 1, the concepts and rounds built before it. Else
// { from, notes, areas }: from the round this one was built from; notes the agent's word on each of
// its notes, { pin, variant, screen, device, note, status, change, reason, box }, with pin a number
// from 1, "pick", "general", "go back" or null for a note from chat; areas what
// verify.mjs found changed, by label and device, each { x, y, w, h } in percent of the frame.
const CHANGES = __CHANGES__;
// null unless brief.md says Mode: improve. Then { now, review, fixes, nowAreas, concepts }: now, Now's
// screens, { labels, rendered }, the screen as it was when the loop began; review, the agent's review
// pins, { pins: [{ pin, screen, device, box, note, dropped, by }] }; fixes, the pins each variant of this
// round fixes, by variant; nowAreas, what verify.mjs found changed from Now, by label and device; and
// concepts, whether the loop has concepts, made when the user asked to rethink it. improve.js uses it.
const IMPROVE = __IMPROVE__;
// Now's pictures by label and device, as data URLs, on every Improve page but the Review page, where
// Now is the screen itself; else null.
const NOW_SHOTS = __NOW_SHOTS__;
const STATUS_NAMES = { applied: 'Applied', partly: 'Partly', 'not applied': 'Not applied' };
const STATUS_MARKS = {
  applied: '<path d="M3.5 8.5 6.5 11.5 12.5 4.5"/>',
  partly: '<circle cx="8" cy="8" r="5.25"/><path class="mark-fill" d="M8 2.75a5.25 5.25 0 0 1 0 10.5z"/>',
  'not applied': '<circle cx="8" cy="8" r="5.25"/><path d="M5.5 8h5"/>',
};
// A note with no pin leads with a small grey mark in the pin's place: a check for the pick, a back
// arrow for a Go back, and a speech bubble for the general note or a note from chat.
const CHANGE_MARKS = {
  pick: STATUS_MARKS.applied,
  edit: '<path d="M10.25 3.25l2.5 2.5-7 7H3.25v-2.5z"/>',
  'go back': '<path d="M6.75 3.75 2.5 8l4.25 4.25M3 8h10.5"/>',
  note: '<path d="M3.25 2.75h9.5a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1H7.5l-3.25 2.5v-2.5h-1a1 1 0 0 1-1-1v-6.5a1 1 0 0 1 1-1z"/>',
};
const CHANGES_FOLDED_KEY = 'prontend-studio:changes-folded';
// The Image panel on the right, in a round with a prompt: shown or hidden (key ]), kept for every
// round file. A window narrower than this opens with it hidden, as a rail, to leave the canvas room.
const IMAGE_PANEL_KEY = 'prontend-studio:image-panel';
const IMAGE_PANEL_MIN_WINDOW = 1280;
// null in a design-loop round. In a blockout round, what Generate needs: { models, model, results }.
// models are the image models it offers, as { id, name, hint, newest, about, prices }: prices by label,
// what one image of that screen costs on Atlas Cloud in US dollars, and about why those are estimates
// when they are. model is the one brief.md names, or the default; results the images generated from
// this round, newest first, each as generate.mjs kept it, with the PNG as a data: URL in src.
const GENERATED = __GENERATED__;
// null outside a storyboard round. In one, its shots by label in play order, the timeline and the video
// models; board.js draws the timeline, the shot panel, the script and the animatic from it.
const BOARD = __BOARD__;
// null outside a blockout Design and a storyboard. In one, what its Ready to post step shows, as
// captions.mjs reads it: { account, avatar, posts, places: [{ key, title, look, ratios, captions:
// [{ language, text, approved, at }], files }], file, problems }; ready.js draws it.
const CAPTIONS = __CAPTIONS__;
// null outside a blockout round. In one, { kind, design, colours }: the kind brief.md's Medium line picks,
// 'photo', 'graphic', 'design' or null, which the concepts' kind switch shows; design, whether the
// round's screens are a Design's pages, the final image itself, with no prompt or Generate; and the
// brief's colours, [{ name, hex }], for a Design's Background. design.js draws what is a Design's own.
const MEDIUM = __MEDIUM__;
const DESIGN = Boolean(MEDIUM?.design);
// A region is a <g id> in an SVG, and an element with data-region in a Design's page.
const REGION = DESIGN ? '[data-region]' : 'g[id]';
// The words that differ between the kinds of round. The final* words are for Final: what the agent does
// with the final variant, and the steps of the skill it runs for it. fromConcept is what round 1 holds of
// a concept picked on the concepts page. A Design's differ from a blockout's only where it is the final
// image, made here.
const BLOCKOUT_WORDS = { skill: 'blockout', panel: 'Image', mode: 'Blockout', modeTitle: 'Blockout: a grey-box reference for an image model', folder: 'Image folder', item: 'region', whole: 'Whole image', screenNote: 'Add image note', annotating: 'Click a region to note it, or empty space to note the whole image. Esc stops.', finalTitle: 'Blockout final from the blockout studio.', finalVerb: 'export', finalScreens: 'Sizes', finalSteps: 'run 5. Final (export the clean PNG, the labelled PNG and the prompt), and give the paths.', fromConcept: 'as 3 variants of the picked concept' };
const WORDS = BOARD
  ? { skill: 'storyboard', panel: 'Shot', mode: 'Storyboard', modeTitle: 'Storyboard: a video planned shot by shot', folder: 'Video folder', item: 'region', whole: 'Whole shot', screenNote: 'Add shot note', annotating: 'Click a region to note it, or empty space to note the whole shot. Esc stops.', finalTitle: 'Storyboard final from the storyboard studio.', finalVerb: 'export', finalScreens: 'Shots', finalSteps: 'run 5. Final (export each shot\'s clean start frame, its prompts, the shot list and the script), and give the paths. A shot with no clip exports with its start frame and prompts.', fromConcept: 'as the A/V script of the picked concept' }
  : DESIGN
  ? { ...BLOCKOUT_WORDS, panel: 'Design', mode: 'Design', modeTitle: 'Design: words and colours, made here, final as you see it' }
  : CANVAS
  ? BLOCKOUT_WORDS
  : { skill: 'design-loop', panel: null, mode: 'UI', modeTitle: 'UI: a screen built from the repo\'s own components', folder: 'Screen folder', item: 'component', whole: 'Whole screen', screenNote: 'Add screen note', annotating: 'Click a component to note it, or the space round the screen to note all of it. Esc stops.', finalTitle: 'Design final from the design-loop studio.', finalVerb: 'build', finalScreens: 'Screens', finalSteps: 'run 6. Final and 7. Handoff, then build it in the repo following the repo\'s normal flow and the brief.', fromConcept: 'as 3 variants of the picked concept' };
// Each skill's loop as the step bar shows it: its steps in order, the states a round can be in, and the
// primaries. roundState() says which state, from the round's own data; the round's builder writes the
// same state into the page's studio-step, for the round list. A state names its step; its primary, the
// one action that moves on to the next step, or null once it went; now, what to do in it, in one
// sentence; and sent, the sentence once its primary went. A primary has its label in full and short,
// for the phone's bar; ask and next, the confirm's question and what happens then; and verb, its
// button's. {m} is the variant's letter, {v} its name, {n} its number of shots, {folder} the folder.
// A storyboard's Make sentence counts what is made, so board.js writes it.
const USE_CONCEPT = { label: 'Use concept {m}', short: 'Use {m}', ask: 'Use concept {v}?', next: 'Your agent builds 3 variants of it, and you move on to Rounds.', verb: 'Use' };
const CONCEPT_SENT = 'Sent · your agent builds 3 variants of {v}. This tab moves to them.';
const LOOPS = {
  // A storyboard's steps are its navigation too: board.js's boardSteps makes each one open its view and
  // marks it by the work done. Make has no decision to send: its primary, next, only opens the next
  // view, Ready to post, where key F opens: the posts with their captions over the film, rendered on
  // this Mac, and Approve and send, ready.js's.
  storyboard: {
    steps: ['Idea', 'Script', 'Sound & voice', 'Board', 'Make', 'Ready to post'],
    states: {
      concepts: { step: 'Idea', primary: 'pick', now: 'Add notes for new ideas, or use the one on screen to get its script.', sent: 'Sent · your agent writes the script of {v}. This tab moves to it.' },
      script: { step: 'Script', primary: 'script', now: 'Read the script and add notes for another draft, or approve it to make its voice-over and music.', sent: 'Sent · your agent opens Sound & voice. This tab moves to it.' },
      sound: { step: 'Sound & voice', primary: 'sound', now: 'Make the voice-over and the music, and listen. Then approve them to get the board, timed to the voice.', sent: 'Sent · your agent draws a frame for every shot, timed to the sound. This tab moves to them.' },
      frames: { step: 'Board', primary: 'frames', now: 'Add notes on a frame for another round, or approve the frames to make the pictures and clips.', sent: 'Sent · your agent locks every shot. This tab moves to Make.' },
      make: { step: 'Make', primary: 'next', now: 'Make the pictures and clips with Make all, then get it ready to post.' },
    },
    primaries: {
      pick: { label: 'Use idea {m}', short: 'Use {m}', ask: 'Use idea {v}?', next: 'Your agent writes its A/V script, timed, and you move on to Script.', verb: 'Use' },
      script: { label: 'Approve script', short: 'Approve', ask: 'Approve the script?', next: 'You move on to Sound & voice, to make the voice-over and the music before any frame is drawn.', verb: 'Approve' },
      sound: { label: 'Approve sound', short: 'Approve', ask: 'Approve the sound?', next: 'Your agent draws a frame and prompts for every shot, timed to the voice-over, and you move on to Board.', verb: 'Approve' },
      soundLater: { label: 'Skip {x}', short: 'Skip', ask: 'Go on without the {x}?', next: 'Your agent draws the frames, and you move on to Board. You can still make the {x} later, in Sound & voice.', verb: 'Go on' },
      frames: { label: 'Approve frames', short: 'Approve', ask: 'Approve the frames?', next: 'Your agent locks all {n} shots, and you move on to Make: the pictures and clips.', verb: 'Approve' },
      next: { label: 'Next: {step}', short: 'Next: {step}' },
    },
  },
  'design-loop': {
    steps: ['Concepts', 'Rounds', 'Final'],
    states: {
      concepts: { step: 'Concepts', primary: 'pick', now: 'Add notes for new concepts, or use the one on screen to get its variants.', sent: CONCEPT_SENT },
      rounds: { step: 'Rounds', primary: 'final', now: 'Add notes or pick a variant for another round, or mark the one on screen final to build it.' },
      final: { step: 'Final', primary: 'final', now: 'Add notes for another round, or mark it final to build it.' },
      sent: { step: 'Final', primary: null, now: 'Sent · your agent builds {v} in the repo.' },
    },
    primaries: {
      pick: USE_CONCEPT,
      final: { label: 'Mark {m} final', short: 'Final', ask: 'Mark {v} final?', next: 'Your agent builds it in the repo, following the brief.', verb: 'Mark final' },
    },
  },
  // A blockout's steps can't be skipped: its primary follows what exists for the variant on screen. With
  // no picture, Make the picture runs Generate; with one, Use this picture sends it for its words and
  // logo, or straight to export when the brief has neither; with a text layer, Export. Only Export is
  // a final, and only it has key F.
  blockout: {
    steps: ['Concepts', 'Rounds', 'Text and logo', 'Final'],
    states: {
      concepts: { step: 'Concepts', primary: 'pick', now: 'Add notes for new concepts, or use the one on screen to get its variants.', sent: CONCEPT_SENT },
      rounds: { step: 'Rounds', primary: 'generate', now: 'Pick a variant, make a picture, add notes. The headline and logo go on in the next step, as a layer.' },
      alone: { step: 'Rounds', primary: 'generate', now: 'Make a picture of the one you like. You can add notes first.' },
      picture: { step: 'Rounds', primary: 'picture', now: 'Add notes on the picture for another round, or use it. The headline and logo go on in the next step, as a layer.', sent: 'Sent · your agent sets the words and the logo on {v}. This tab moves to Text and logo.' },
      text: { step: 'Text and logo', primary: 'final', now: 'Check the words and the logo, and add notes on them, or export it.' },
      sent: { step: 'Final', primary: null, now: 'Sent · your agent exports {v} to {folder}/final.' },
    },
    primaries: {
      pick: USE_CONCEPT,
      generate: { label: 'Make the picture', short: 'Make picture', key: 'I' },
      picture: { label: 'Use this picture', short: 'Use picture', ask: 'Use this picture?', next: 'Your agent sets the words and the logo on it from the brief, and you move on to Text and logo.', verb: 'Use' },
      pictureFinal: { label: 'Use this picture and export', short: 'Use and export', ask: 'Use this picture and export it?', next: 'The brief has no words or logo to set on it, so your agent exports it to {folder}/final.', verb: 'Use and export' },
      final: { label: 'Export', short: 'Export', ask: 'Export {v}?', next: 'Your agent writes these to {folder}/final:', verb: 'Export' },
    },
  },
  // A Design is the final image, made here: no picture to make and no text layer, as its words are in it.
  // Ready to post, key F, shows the variant on screen as each place will post it, with its captions;
  // there Approve and send saves the files and captions to final/<place>/ and sends them to the agent.
  // ready.js draws the view and gives both primaries.
  design: {
    steps: ['Concepts', 'Rounds', 'Ready to post'],
    states: {
      concepts: { step: 'Concepts', primary: 'pick', now: 'Add notes for new concepts, or use the one on screen to get its variants.', sent: CONCEPT_SENT },
      rounds: { step: 'Rounds', primary: 'ready', now: 'Pick a variant, edit its words and background, add notes. Ready to post shows it as each place will.' },
      alone: { step: 'Rounds', primary: 'ready', now: 'Edit the words and the background, or add notes for another round. Ready to post shows it as each place will.' },
      ready: { step: 'Ready to post', primary: 'post', now: 'Check each post as people will see it. Click a caption to change its words.' },
    },
    primaries: {
      pick: USE_CONCEPT,
      ready: { label: 'Ready to post', short: 'Ready to post', key: 'F' },
      post: { label: 'Approve and send', short: 'Approve and send' },
    },
  },
};
const LOOP = IMPROVE ? improveLoop() : LOOPS[DESIGN ? 'design' : WORDS.skill];
// A primary's key: F, but in a blockout only Export's, and Make the picture's is Generate's I. A
// storyboard round with Ready to post has F open that view, so its primaries have no key.
const BOARD_EXPORT = BOARD?.stage === 'board';
const primaryKey = function primaryKey(kind) {
  if (BOARD_EXPORT) return null;
  return LOOP.primaries[kind]?.key ?? (WORDS.skill !== 'blockout' || kind === 'final' ? 'F' : null);
};
// One failed call to the helper does not drop it: it is asked again after each of these waits, about
// 10 s in all. One dropped is asked again this often while inbox.js still names it.
const HELPER_RETRY_MS = [500, 1000, 2000, 3000, 3500];
const HELPER_RECHECK_MS = 10000;
// What this tab sent last and where the tab moved to, kept for the tab across a move to the new round.
const OUTBOX_KEY = 'prontend-studio:outbox:' + FOLDER;
const LANDED_KEY = 'prontend-studio:landed:' + FOLDER;
// The Pick check at the right end of a variant tab: an outline, filled once picked.
const PICK_ICON = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><circle class="pick-disc" cx="8" cy="8" r="6.25"/><path class="pick-tick" d="M5.25 8.25 7.1 10.1 10.75 6.25"/></svg>';
const DEVICE_KEYS = CANVAS ? {} : { d: 'desktop', t: 'tablet', p: 'phone' };
// A blockout's only device is the image itself.
const DEVICE_NAMES = { desktop: 'Desktop', tablet: 'Tablet', phone: 'Phone', image: 'Image' };
// Desktop is a 1440 x 900 laptop viewport (16:10); every device keeps its size and shrinks to fit.
const DEVICE_SIZES = { desktop: [1440, 900], tablet: [768, 1024], phone: [390, 844] };
// The ratios a blockout image can take, from the size in the top bar, as [across, down].
const RATIOS = [[1, 1], [4, 5], [3, 4], [2, 3], [9, 16], [16, 9], [3, 2], [4, 3], [21, 9]];
// Room under the image for the ratio frame's actions.
const REFRAME_ROOM = 56;
const SEND_KEY = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘↵' : 'Ctrl ↵';
const SCREEN_SEPARATOR = '--';
// "A-card" shows as a letter mark and "Card"; "1-new-task" as a number and "New task". Other names
// show with their dashes as spaces.
const VARIANT_PATTERN = /^([A-Z])[-_ ](.+)$/;
const SCREEN_PATTERN = /^(\d+)[-_ ](.+)$/;
const POLL_MS = 1500;
// Served by serve.mjs, as on a phone, instead of opened from its file: the helper is then that server,
// at api/ beside this page. It saves notes for the agent and hands them to it while it listens, and
// runs Generate.
const SERVED = location.protocol === 'http:' || location.protocol === 'https:';
// Below 700 px the studio is laid out for a phone, by phone.css and phone.js: its panels are bottom sheets.
const PHONE = matchMedia('(max-width: 700px)');
const HERE = decodeURIComponent(location.pathname.split('/').pop() || '');
const ROUND = HERE.replace(/\.html$/, '');
// Notes are kept per screen folder and round, so a reload or the move to a new round keeps them.
const notesKey = function notesKey(file) { return 'design-loop:notes:' + decodeURIComponent(location.pathname).replace(/[^/]*$/, '') + file; };
const NOTES_KEY = notesKey(HERE);
// On the Review page the user's own pins are numbered after the agent's review pins.
const PIN_BASE = IMPROVE && ROUND === 'now' ? Math.max(0, ...IMPROVE.review.pins.filter(function isAgents(pin) { return !pin.by; }).map(function numberOf(pin) { return pin.pin; })) : 0;
// The image model picked for Generate, kept per image folder.
const MODEL_KEY = 'blockout:model:' + FOLDER;
const XHTML = 'http://www.w3.org/1999/xhtml';
// A note on the whole screen: one variant and screen, at one device. It also stands in for an element,
// as the outermost crumb and as what the mouse is over on the space round the screen in annotate mode.
const WHOLE_SCREEN = { whole: true, x: 0, y: 0, w: 100, h: 100, selector: '', target: null };
const STACK_GAP = 28;
const frame = document.getElementById('screen');
const stage = document.getElementById('stage');
const deviceBox = document.getElementById('device');
const pinLayer = document.getElementById('pins');
const boxLayer = document.getElementById('pin-boxes');
const hoverBox = document.getElementById('hover-box');
const crumbs = document.getElementById('note-crumbs');
const variantBar = document.getElementById('variants');
const screenBar = document.getElementById('screens');
const help = document.getElementById('help');
const roundMenu = document.getElementById('round-menu');
const roundTrigger = document.getElementById('round-trigger');
const ratioMenu = document.getElementById('ratio-menu');
const ratioTrigger = document.getElementById('ratio-trigger');
const downloadMenu = document.getElementById('download-menu');
const downloadMore = document.getElementById('download-more');
const modelPicker = document.getElementById('model-picker');
const modelTrigger = document.getElementById('model-trigger');
const modelMenu = document.getElementById('model-menu');
const modelList = document.getElementById('model-list');
const reframeLayer = document.getElementById('reframe');
const deviceWrap = document.querySelector('.device-wrap');
const annotateButton = document.getElementById('annotate-button');
const zoomButton = document.getElementById('zoom-button');
const sendButton = document.getElementById('send-button');
const notesList = document.getElementById('notes-list');
const notesHint = document.getElementById('notes-hint');
const generalButton = document.getElementById('general-button');
const screenButton = document.getElementById('screen-button');
const noteBox = document.getElementById('note-box');
const noteText = document.getElementById('note-text');
const noteDelete = document.getElementById('note-delete');
const toast = document.getElementById('toast');
const copyDialog = document.getElementById('copy-dialog');
const copyText = document.getElementById('copy-text');
const finalDialog = document.getElementById('final-dialog');
const promptText = document.getElementById('prompt-text');
const promptSize = document.getElementById('prompt-size');
const changesPanel = document.getElementById('changes-panel');
const changesList = document.getElementById('changes-list');
const changesButton = document.getElementById('changes-button');
const changeLayer = document.getElementById('change-boxes');
const resultImage = document.getElementById('result-image');
const imagePanel = document.getElementById('image-panel');
const start = new URLSearchParams(location.hash.slice(1));
let groups = [];
let currentGroup = startIndex('v');
let currentScreen = startIndex('s');
// rounds.js lists every built round, oldest first: { file, built, summary }.
let rounds = [];
let renderedRounds = '';
let seenBuild = null;
let listensInScreen = false;
// Each pin is { label, device, whole, x, y, w, h, selector, target, text, sent }: x, y, w, h the element's
// box in percent of the frame, selector finds the element again, target describes it for the agent. A
// whole-screen pin has whole true and no element. A pin's number is its place in the list. general is
// { text, sent } or null. final is { variant } once Final went out for that variant of the round. pick
// is { variant, sent }, the one concept or variant to carry forward, or null.
let notes = loadNotes(NOTES_KEY);
// The primary the open confirm is for, { kind, group }; null while it is closed.
let primaryChoice = null;
let annotating = false;
// 'fit' shrinks the screen to the stage; 'actual' shows it at 100% and scrolls the stage.
let zoom = start.get('z') === '1' ? 'actual' : 'fit';
let pinsShown = start.get('h') !== '1';
// The open note box: { pin } or { general: true, anchor }. A pin not in notes.pins yet is a new one.
let editor = null;
// A round built while a note box or the copy box was open; the tab moves there once it closes.
let pendingRound = null;
let toastTimer = 0;
// The helper, as inbox.js says. From a file: { port, token, agent } while the agent's inbox.mjs waits
// for notes, agent its name when it is an Orca bot; a token is spent after one send. Served: { served,
// mac, listening, agent, queued } from serve.mjs, which is always there; listening says whether an
// agent listens for this lab's notes, agent names it, and queued counts the sends saved for it.
let inbox = null;
let spentToken = null;
// A helper that stopped answering, { token, at }: asked again every HELPER_RECHECK_MS while inbox.js
// still names it, and taken back when it answers. helperDoubt is the helper being asked again now.
let lostHelper = null;
let helperDoubt = null;
// From a file, the studio server on this Mac's loopback, as studio.js says: { port, lab, key }, the key
// good for this lab's notes alone; and its last answer, { listening, agent, queued }, or null when it
// did not answer. Notes go there when no helper answers, and it saves them and hands them on as it does
// a phone's.
let studioServer = null;
let studioAnswer = null;
let studioAsked = 0;
// What this tab sent last, as the status bar follows it: { send, from, next, to, via, at }.
let outbox = readSession(OUTBOX_KEY);
// Ticks the step bar while Make the picture runs.
let stepTimer = 0;
// The pins on screen as { pin, badge, outline }, and the element under the mouse in annotate mode.
let drawn = [];
let hovered = null;
let positionQueued = false;
// The ratio frame over a blockout image: { label, ratio, size }, ratio [across, down] from the menu or
// null for pixels typed in Custom, and size the new [width, height]. null when none is shown.
let reframe = null;
// Show changes (key H) outlines every changed area on screen; a click on an entry outlines its area
// alone. drawnChanges holds the outlines as { area, box }.
let changesShown = false;
let focusedChange = null;
let drawnChanges = [];
// Generated images of this round, newest first; a Generate adds the new ones at the front.
const results = GENERATED?.results ?? [];
// The generated image on the canvas in the blockout's place, or null for the blockout. lastResult is,
// by label, the one key B brings back.
let resultOnCanvas = null;
const lastResult = {};
// A storyboard's Blockout | Result switch is the whole board's, and board.js sets where it starts. On
// Result each shot shows its chosen picture on the canvas and the animatic plays what was made; on
// Blockout, the sketches. Another shot, or playing, keeps it.
let resultMode = false;
// By label, the text layer the agent set over a result with compose.mjs: { file, png, result, layers,
// src }, file its text file and png the composed image from the image folder, result the generated image
// under it, layers each { id, region }, and src the composed PNG as a data: URL.
const TEXTS = GENERATED?.texts ?? {};
// The text layer on the canvas, With text: its composed image in the result's place. null otherwise.
let textOnCanvas = null;
// Each step opens on its own output, as stepView() says: a page opened fresh, a new round, or a step
// that moves on. userView is what the user put on the canvas, { state, view }, with the state the round
// was in: B, T, the switch or a thumbnail. It holds while the round stays at that state's step, on every
// variant and size, so a press sticks until the step changes.
let userView = null;
const VIEWS = ['blockout', 'result', 'text'];
// A Generate under way: { label, model, count, controller, started, text, timer }. generateEnd is how
// the last one ended, until the next starts: { kind: 'done', text, at } when images came back, with
// Added on the button for DONE_MS from at; { kind: 'cancelled', text }; or { kind: 'error', text,
// summary, open }, the message without anything shaped like a key, its plain words, and whether
// Details shows the message. A change of model clears an error. freshResults are the files that just
// came back, whose thumbnails ring once. generateCount is how many images a Generate asks for.
let generating = null;
let generateEnd = null;
let doneTimer = 0;
const DONE_MS = 2000;
const freshResults = new Set();
let generateCount = 1;
// The id of the model Generate sends to, kept per image folder; while the model list is open, the id of
// its active row, which the arrows move; and the letters typed to jump to a model, with when.
let pickedModel = null;
let activeModel = null;
let typed = { text: '', at: 0 };
// The Atlas Cloud key, as the studio server last told it: null until it tells, and so with no studio;
// else { key: 'none' }, { key: 'saved' or 'env', ending, balance } or { key: 'refused', ending }, as
// jobs.mjs's atlasRoute answers. The key itself never comes back: ending is its last 4 characters.
// atlasChanging is true while Change key holds the card open over a saved key, atlasConfirm while
// Remove asks; atlasBusy is 'checking' or 'removing' while the studio works; atlasMessage is the line
// under the key field.
let atlasKey = null;
// When the studio last said the week: a job that started before then is in its total already. Jobs
// that ran since, until it says the week again, as { price, started }.
let weekRead = 0;
const ranSince = [];
let atlasChanging = false;
let atlasConfirm = false;
let atlasBusy = '';
let atlasLimitOpen = false;
let atlasLimitMessage = '';
let atlasMessage = '';
const atlasBox = document.getElementById('atlas');
const atlasMore = document.getElementById('atlas-more');
const atlasMenu = document.getElementById('atlas-menu');
const atlasLimitField = document.getElementById('atlas-limit-field');
const countTrigger = document.getElementById('count-trigger');
const countMenu = document.getElementById('count-menu');
const atlasField = document.getElementById('atlas-key');
const atlasEye = document.getElementById('atlas-eye');

frame.srcdoc = SCREEN;
if (CANVAS) document.body.dataset.canvas = 'true';
// A Design's panel holds Edit words and Background in place of the prompt, Generate and the results.
if (DESIGN) document.body.dataset.design = 'true';
document.body.dataset.skill = WORDS.skill;
setupImagePanel();
screenButton.textContent = WORDS.screenNote;
document.getElementById('mode-badge').textContent = WORDS.mode;
document.getElementById('mode-badge').title = WORDS.modeTitle;
// A UI round opens on a phone at the phone's size, where it is readable.
setDevice(CANVAS ? 'image' : Object.values(DEVICE_KEYS).includes(start.get('d')) ? start.get('d') : phoneLayout() ? 'phone' : 'desktop');
setAnnotating(start.get('n') === '1');
setPinsShown(pinsShown);
changesPanel.hidden = !CHANGES;
setChangesFolded(readChangesFolded(), false);
setChangesShown(Boolean(CHANGES) && start.get('c') === '1');
setupGenerate();
if (SERVED) document.getElementById('atlas-offline').textContent = 'Save the key on your Mac: open this round there and paste the key in this card. Generate then works here too.';
document.getElementById('round-name').textContent = roundLabel(HERE);
for (const hint of document.querySelectorAll('.send-key')) hint.textContent = SEND_KEY;

function startIndex(name) {
  return Math.max(0, (Number.parseInt(start.get(name), 10) || 1) - 1);
}

// The page's place, for a reload. The user's view, with the state it was chosen in (k), the view (w) and
// the result on the canvas (r), stays with this round: another round opens on its own step's view.
function stateHash(withView = true) {
  const view = withView && userView ? '&k=' + userView.state + '&w=' + userView.view + (resultOnCanvas ? '&r=' + resultNumber(resultOnCanvas.file) : '') : '';
  return '#v=' + (currentGroup + 1) + '&s=' + (currentScreen + 1) + '&d=' + document.body.dataset.device + (annotating ? '&n=1' : '') + (zoom === 'actual' ? '&z=1' : '') + (pinsShown ? '' : '&h=1') + (changesShown ? '&c=1' : '') + (IMPROVE ? improveHash() : '') + (CAPTIONS && DESIGN && readyOpen ? '&p=1' : '') + view;
}

// A storyboard's view, from board.js once it loads, stays in the address too, so a round built again
// opens on it.
function saveState() {
  try { history.replaceState(null, '', stateHash() + (typeof viewHash === 'function' ? viewHash() : '')); }
  catch {}
}

// The size the screen is drawn at: the device's, or in a blockout the image's own.
function sizeOf(label, device) {
  return device === 'image' ? CANVAS[label] ?? Object.values(CANVAS)[0] : DEVICE_SIZES[device];
}

function viewSize() {
  return sizeOf(currentLabel(), document.body.dataset.device);
}

function fit() {
  const [width, height] = viewSize();
  // A ratio frame can reach past the image, and its actions sit under both: they fit too.
  const [frameWidth, frameHeight] = reframeShown() ? reframe.size : [width, height];
  const reach = [Math.max(width, frameWidth), Math.max(height, frameHeight)];
  const room = reframeShown() ? REFRAME_ROOM : 0;
  // The stage's padding: room round the screen, none round a blockout on a phone, more above it for
  // Compare with now's labels.
  const style = getComputedStyle(stage);
  const across = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
  const down = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
  const fitted = Math.max(0.1, Math.min(1, (stage.clientWidth - across) / reach[0], (stage.clientHeight - down - room) / reach[1]));
  // A phone always fits: it has no zoom button.
  const actual = zoom === 'actual' && !phoneLayout();
  const scale = actual ? 1 : fitted;
  document.body.dataset.zoom = actual ? 'actual' : 'fit';
  document.getElementById('zoom-label').textContent = actual ? '100%' : 'Fit';
  zoomButton.setAttribute('aria-pressed', String(actual));
  frame.style.width = width + 'px';
  stage.style.setProperty('--stage-room', stage.clientWidth - across + 'px');
  frame.style.height = height + 'px';
  frame.style.transform = 'scale(' + scale + ')';
  deviceBox.style.width = width * scale + 'px';
  deviceBox.style.height = height * scale + 'px';
  const [aside, above] = [(reach[0] - width) / 2 * scale, (reach[1] - height) / 2 * scale];
  deviceWrap.style.borderWidth = above + 'px ' + aside + 'px ' + (above + room) + 'px';
  const readout = width + ' × ' + height + (scale < 1 ? ' · ' + Math.round(scale * 100) + '%' : '');
  document.getElementById('size').textContent = readout;
  document.getElementById('ratio-size').textContent = readout;
  document.getElementById('strip-size').textContent = CANVAS ? shapeOf([width, height]).replace(', ', ' · ') : DEVICE_NAMES[document.body.dataset.device] + ' · ' + width + ' × ' + height;
  renderReframe();
  placeNoteBox();
}

function greatestDivisor(a, b) {
  return b ? greatestDivisor(b, a % b) : a;
}

// "9:16" for a ratio from the menu; for pixels typed in Custom, their ratio in small numbers, or as
// "1.91:1", as the prompt's size line writes it.
function ratioName({ ratio, size }) {
  if (ratio) return ratio.join(':');
  const divisor = greatestDivisor(size[0], size[1]);
  return size[0] / divisor <= 32 ? size[0] / divisor + ':' + size[1] / divisor : (size[0] / size[1]).toFixed(2) + ':1';
}

// Whether a size has a ratio, within the pixel its rounding may cost.
function hasRatio([width, height], [across, down]) {
  return Math.abs(width * down / across - height) <= 1 || Math.abs(height * across / down - width) <= 1;
}

// The size a ratio gives an image: its long side stays.
function sizeAt([across, down], [width, height]) {
  const long = Math.max(width, height);
  return across >= down ? [long, Math.round(long * down / across)] : [Math.round(long * across / down), long];
}

function shapeOf(size) {
  return ratioName({ ratio: RATIOS.find(function isRatio(ratio) { return hasRatio(size, ratio); }) ?? null, size }) + ', ' + size.join(' × ');
}

// The screen Add makes, named <variant>--<ratio> as in "A-split--9x16", or by the pixels typed in Custom.
function addedLabel({ label, ratio, size }) {
  return splitLabel(label).name + SCREEN_SEPARATOR + (ratio ?? size).join('x');
}

function reframeShown() {
  return Boolean(reframe) && reframe.label === currentLabel();
}

// Draws the ratio frame: the new size centred on the image at the image's scale, which is what a 3D
// scene renders at that size from the same camera. The parts of the image outside the frame are
// dark, cut; the parts of the frame outside the image are hatched, added. The image stays as it is.
function renderReframe() {
  const shown = reframeShown();
  reframeLayer.hidden = !shown;
  document.body.dataset.reframe = String(shown);
  if (!shown) return;
  const [width, height] = viewSize();
  // In percent of the image: the frame's box, its left and top from the image's own.
  const box = { width: reframe.size[0] / width * 100, height: reframe.size[1] / height * 100 };
  box.left = (100 - box.width) / 2;
  box.top = (100 - box.height) / 2;
  const percent = function percent(place) { return Object.fromEntries(Object.entries(place).map(function withUnit([side, value]) { return [side, value + '%']; })); };
  Object.assign(document.getElementById('reframe-frame').style, percent(box));
  // A side strip runs the image's height where it cuts and the frame's where it adds; an end strip
  // runs the width the frame and the image share. Where the frame meets the image's edge, a strip is empty.
  const sideSpan = box.left > 0 ? { top: 0, height: 100 } : { top: box.top, height: box.height };
  const endSpan = { left: Math.max(0, box.left), width: Math.min(100, box.width) };
  const strips = {
    left: { ...sideSpan, left: Math.min(0, box.left), width: Math.abs(box.left), change: box.left > 0 ? 'cut' : 'add' },
    right: { ...sideSpan, left: 100 - Math.max(0, box.left), width: Math.abs(box.left), change: box.left > 0 ? 'cut' : 'add' },
    top: { ...endSpan, top: Math.min(0, box.top), height: Math.abs(box.top), change: box.top > 0 ? 'cut' : 'add' },
    bottom: { ...endSpan, top: 100 - Math.max(0, box.top), height: Math.abs(box.top), change: box.top > 0 ? 'cut' : 'add' },
  };
  for (const shade of reframeLayer.querySelectorAll('.reframe-shade')) {
    const { change, ...place } = strips[shade.dataset.side];
    shade.hidden = !place.width || !place.height;
    shade.dataset.change = change;
    Object.assign(shade.style, percent(place));
  }
  document.getElementById('reframe-actions').style.top = Math.max(100, box.top + box.height) + '%';
  const name = ratioName(reframe);
  const shading = [box.left > 0 || box.top > 0 ? 'dark is cut' : '', box.left < 0 || box.top < 0 ? 'hatched is added' : ''].filter(Boolean).join(', ');
  document.getElementById('reframe-label').textContent = name + ', ' + reframe.size.join(' × ') + (shading ? ': ' + shading : '');
  document.getElementById('reframe-change').textContent = 'Change this image to ' + name;
  const add = document.getElementById('reframe-add');
  const added = addedLabel(reframe);
  add.disabled = groups.some(function hasAdded(group) { return group.screens.some(function isAdded(screen) { return screen.label === added; }); });
  add.textContent = add.disabled ? splitLabel(reframe.label).name + ' has ' + name + ' already' : 'Add ' + name + ' as another size';
  add.title = add.disabled ? added + ' is in this round' : 'A new screen of ' + splitLabel(reframe.label).name + ': ' + added;
}

// Shows a ratio's frame over the image on screen. The image's own ratio takes the frame away.
function pickRatio(ratio, size) {
  const label = currentLabel();
  if (!label) return;
  const now = viewSize();
  const same = ratio ? hasRatio(now, ratio) : size[0] === now[0] && size[1] === now[1];
  reframe = same ? null : { label, ratio, size };
  fit();
}

function clearReframe() {
  reframe = null;
  fit();
}

// Change and Add each leave a note on the whole image, like any note, that names the variant, the
// screen, the new ratio and its size; Send notes sends it with the rest.
function noteRatio(action) {
  if (!reframeShown()) return;
  const { label, size } = reframe;
  const { name, screen } = splitLabel(label);
  const image = name + (screen === 'Default' ? '' : ', screen ' + screen + ',');
  const from = viewSize();
  const to = ratioName(reframe) + ', ' + size.join(' × ');
  const added = addedLabel(reframe);
  const text = action === 'change'
    ? 'Change ' + image + ' to ' + to + ', from ' + shapeOf(from) + '.'
    : 'Add ' + to + ', to ' + name + ' as another size, screen ' + added + '. Keep ' + image + ' at ' + shapeOf(from) + '.';
  closeNote(true);
  const pin = { label, device: document.body.dataset.device, ...WHOLE_SCREEN, text, sent: false, ratio: { action, name: ratioName(reframe), size, from, screen: action === 'add' ? added : label } };
  notes.pins.push(pin);
  reframe = null;
  saveNotes();
  showToast('Note ' + pinNumber(pin) + ': ' + text);
}

// The ratio menu: each ratio with the size it gives this image, the image's own marked, then Custom.
function renderRatioMenu() {
  const size = viewSize();
  const current = RATIOS.find(function isCurrent(ratio) { return hasRatio(size, ratio); });
  document.getElementById('ratio-list').replaceChildren(...RATIOS.map(function makeRatioRow(ratio) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'ratio-row';
    row.setAttribute('aria-pressed', String(ratio === current));
    const shape = document.createElement('span');
    shape.className = 'ratio-shape';
    shape.style.width = ratio[0] * 14 / Math.max(...ratio) + 'px';
    shape.style.height = ratio[1] * 14 / Math.max(...ratio) + 'px';
    const name = document.createElement('span');
    name.className = 'ratio-name';
    name.textContent = ratio.join(':');
    const detail = document.createElement('span');
    detail.className = 'detail';
    detail.textContent = ratio === current ? 'Current, ' + size.join(' × ') : sizeAt(ratio, size).join(' × ');
    row.append(shape, name, detail);
    row.addEventListener('click', function onRatio() {
      setRatioMenu(false, true);
      pickRatio(ratio, sizeAt(ratio, size));
    });
    return row;
  }));
  document.querySelector('.ratio-custom-name').textContent = current ? 'Custom' : 'Custom, current';
  document.getElementById('ratio-width').value = String(size[0]);
  document.getElementById('ratio-height').value = String(size[1]);
}

function setRatioMenu(open, moveFocus) {
  if (open && !CANVAS) return;
  if (open) renderRatioMenu();
  ratioMenu.hidden = !open;
  ratioTrigger.setAttribute('aria-expanded', String(open));
  if (open && moveFocus) (ratioMenu.querySelector('[aria-pressed="true"]') ?? ratioMenu.querySelector('.ratio-row'))?.focus();
  else if (moveFocus) ratioTrigger.focus();
}

// Labels are file names. "A-card--empty" is the "empty" screen of variant "A-card"; "A-card" alone is its default screen.
function toggleZoom() {
  zoom = zoom === 'actual' ? 'fit' : 'actual';
  fit();
  saveState();
}

// The Image panel: shown unless the user hid it, and hidden at first in a narrow window. Absent in a
// round with no prompt, a UI round.
function setupImagePanel() {
  imagePanel.hidden = !WORDS.panel;
  if (!WORDS.panel) return;
  for (const id of ['image-title', 'image-rail-label']) document.getElementById(id).textContent = WORDS.panel;
  imagePanel.setAttribute('aria-label', WORDS.panel);
  document.getElementById('image-rail').title = 'Show the ' + WORDS.panel + ' panel, key ]';
  document.getElementById('image-help').textContent = 'Hide or show the ' + WORDS.panel + ' panel, for the whole canvas';
  let saved = null;
  try { saved = localStorage.getItem(IMAGE_PANEL_KEY); }
  catch {}
  setImagePanel(innerWidth >= IMAGE_PANEL_MIN_WINDOW && saved !== 'hidden', false);
}

function setImagePanel(shown, save) {
  // On a phone the panel is a sheet, opened and closed by hand and never kept.
  if (phoneLayout() && save) {
    setSheet(shown ? 'image' : null);
    return;
  }
  const hiding = document.getElementById(shown ? 'image-rail' : 'image-body');
  const moveFocus = hiding.contains(document.activeElement);
  document.body.dataset.imagePanel = shown ? 'shown' : 'hidden';
  document.getElementById('image-rail').setAttribute('aria-expanded', String(shown));
  document.getElementById('image-hide').setAttribute('aria-expanded', String(shown));
  if (moveFocus) document.getElementById(shown ? 'image-hide' : 'image-rail').focus();
  if (save) {
    try { localStorage.setItem(IMAGE_PANEL_KEY, shown ? 'shown' : 'hidden'); }
    catch {}
  }
}

function toggleImagePanel() {
  if (!WORDS.panel) return false;
  setImagePanel(!imagePanelShown(), true);
  return true;
}

function imagePanelShown() {
  return phoneLayout() ? openSheet() === 'image' : document.body.dataset.imagePanel === 'shown';
}

function phoneLayout() {
  return PHONE.matches;
}

// The sheet open on a phone: 'notes', 'image' or null. phone.js draws it.
function openSheet() {
  return document.body.dataset.sheet || null;
}

function setSheet(name) {
  document.body.dataset.sheet = name ?? '';
  document.dispatchEvent(new CustomEvent('studio:sheet'));
}

// "B Counter", or "B Split · 9x16" for a screen of a variant with several.
function screenName(label) {
  const { name, screen } = splitLabel(label);
  return variantName(name) + (screen === 'Default' ? '' : ' · ' + screen);
}

// "headline, subline and logo".
function listWords(words) {
  return words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1];
}

function setPinsShown(shown) {
  pinsShown = shown;
  document.body.dataset.pins = shown ? 'shown' : 'hidden';
  document.getElementById('pins-label').textContent = shown ? 'Hide on screen' : 'Show on screen';
  saveState();
}

function splitLabel(label) {
  const cut = label.indexOf(SCREEN_SEPARATOR);
  return cut < 0 ? { name: label, screen: 'Default' } : { name: label.slice(0, cut), screen: label.slice(cut + SCREEN_SEPARATOR.length) };
}

// Numbers sort by value, so screen 10 comes after screen 9 whatever order the lab sends.
function byName(a, b) {
  return a.localeCompare(b, undefined, { numeric: true });
}

// A storyboard's shots keep the board's play order; other screens sort by name.
function groupLabels(labels) {
  const groupsByName = new Map();
  const order = BOARD ? Object.keys(BOARD.shots) : null;
  const sorted = order ? [...labels].sort(function byPlay(a, b) { return order.indexOf(a) - order.indexOf(b); }) : [...labels].sort(byName);
  for (const label of sorted) {
    const { name, screen } = splitLabel(label);
    if (!groupsByName.has(name)) groupsByName.set(name, { name, screens: [] });
    groupsByName.get(name).screens.push({ label, screen });
  }
  return [...groupsByName.values()];
}

function pretty(text) {
  const words = String(text).replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function labelParts(name, pattern, markClass) {
  const match = pattern.exec(name);
  return match ? { mark: match[1], markClass, text: pretty(match[2]) } : { mark: '', text: pretty(name) };
}

function currentLabel() {
  if (IMPROVE && nowShown) return nowLabel();
  return groups[currentGroup]?.screens[currentScreen]?.label;
}

// text is a string, or { mark, markClass, text } for a letter or number before the name.
function makeTab(text, keyHint, onClick) {
  const parts = typeof text === 'string' ? { mark: '', text } : text;
  const button = document.createElement('button');
  button.type = 'button';
  const label = document.createElement('span');
  label.className = 'label';
  label.textContent = parts.text;
  if (parts.mark) {
    const lead = document.createElement('span');
    lead.className = 'lead';
    const mark = document.createElement('span');
    mark.className = parts.markClass;
    mark.textContent = parts.mark;
    lead.append(mark, label);
    button.append(lead);
  }
  else {
    button.append(label);
  }
  if (keyHint) {
    const hint = document.createElement('kbd');
    hint.textContent = keyHint;
    button.append(hint);
    button.title = 'Key ' + keyHint.toUpperCase();
  }
  button.addEventListener('click', onClick);
  return button;
}

function renderScreens() {
  // Now's own screens, while Now is on the canvas.
  const now = IMPROVE && nowShown;
  const screens = now ? nowGroup().screens : groups[currentGroup].screens;
  const at = now ? nowScreen : currentScreen;
  screenBar.replaceChildren(...screens.map(function makeScreenTab(screen, index) {
    const shot = BOARD?.shots[screen.label];
    const title = shot ? { mark: String(shot.n), markClass: 'number', text: shot.beat || pretty(shot.id) } : labelParts(screen.screen, SCREEN_PATTERN, 'number');
    const button = makeTab(title, '', function onClick() { if (now) showNow(index); else show(currentGroup, index); });
    button.dataset.label = screen.label;
    button.title = screen.screen;
    button.setAttribute('aria-pressed', String(index === at));
    return button;
  }));
  document.getElementById('position').textContent = screens.length > 1 ? (at + 1) + ' / ' + screens.length : '';
}

function show(groupIndex, screenIndex) {
  const group = groups[groupIndex];
  if (!group) return;
  closeNote(true);
  if (IMPROVE) leaveNow();
  currentGroup = groupIndex;
  currentScreen = Math.min(Math.max(screenIndex, 0), group.screens.length - 1);
  const label = group.screens[currentScreen].label;
  frame.contentWindow.postMessage({ type: 'design-lab:show', variant: label }, '*');
  for (const button of variantBar.querySelectorAll('[data-index]')) {
    button.setAttribute('aria-pressed', String(Number(button.dataset.index) === groupIndex));
  }
  if (document.body.dataset.screens === 'true') renderScreens();
  document.body.dataset.variant = label;
  if (reframe?.label !== label) reframe = null;
  placeView(label);
  setRatioMenu(false, false);
  if (PROMPTS) {
    setPromptText(promptText, label, 'start', currentPrompt());
    setPromptNotes(document.getElementById('prompt-notes'), label, 'start');
    promptSize.replaceChildren(...(PROMPTS[label]?.size ?? '').split(', ').filter(Boolean).map(function makeChip(part) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = part;
      return chip;
    }));
    document.getElementById('image-for').textContent = screenName(label);
  }
  renderModelPicker();
  renderResults();
  renderTextLayer();
  renderStep();
  renderPick();
  fit();
  renderPins();
  focusedChange = null;
  renderChanges();
  if (IMPROVE) renderImprove();
  saveState();
  document.dispatchEvent(new CustomEvent('studio:show', { detail: { label } }));
}

// A variant switch keeps the screen with the same name, so one screen compares across variants.
// A variant without that screen opens at the same place in its list.
function showVariant(groupIndex) {
  const group = groups[groupIndex];
  if (!group) return;
  const screen = IMPROVE && nowShown ? splitLabel(currentLabel()).screen : groups[currentGroup]?.screens[currentScreen]?.screen;
  const same = group.screens.findIndex(function isSame(item) { return item.screen === screen; });
  show(groupIndex, same >= 0 ? same : currentScreen);
}

function stepScreen(step) {
  if (IMPROVE && nowShown) return showNow(nowScreen + step);
  const next = currentScreen + step;
  if (groups[currentGroup]?.screens[next]) show(currentGroup, next);
}

function setDevice(device) {
  closeNote(true);
  document.body.dataset.device = device;
  for (const button of document.querySelectorAll('[data-design-devices] button')) {
    button.setAttribute('aria-pressed', String(button.dataset.device === device));
  }
  fit();
  renderPins();
  focusedChange = null;
  renderChanges();
  if (IMPROVE) renderImprove();
  saveState();
}

function goToRound(file) {
  pendingRound = null;
  closeNote(true);
  if (file === HERE) location.reload();
  else location.href = encodeURIComponent(file) + stateHash(false);
}

// A note box or a prompt's note, a picture or clip open large, the copy box, the Final panel, a Generate under way, or a storyboard's
// pictures, voices or clips being made, holds the tab on this round until it ends: moving would cancel
// it. Jobs build their round quietly, so only a round the agent builds waits.
function holdsRound() {
  return Boolean(editor) || Boolean(promptEditor) || (BOARD !== null && wordsBusy()) || Boolean(document.querySelector('dialog[open]')) || !copyDialog.hidden || !finalDialog.hidden || Boolean(generating) || (BOARD !== null && boardBusy()) || (DESIGN && designBusy());
}

function followPendingRound() {
  if (pendingRound && !holdsRound()) goToRound(pendingRound);
}

function stepRound(step) {
  const index = rounds.findIndex(function isHere(round) { return round.file === HERE; });
  const next = rounds[index + step];
  if (index >= 0 && next) goToRound(next.file);
}

function roundLabel(file) {
  const name = file.replace(/\.html$/, '').replace(/-/g, ' ');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// " · Frames": a round's step after its name in the round list, from rounds.js, or for this page its
// own. None when the name says it already, as « Concepts » or « Round 2 » in Rounds.
function roundStepSuffix(round) {
  const step = LOOP.states[round.step ?? (round.file === HERE ? roundState() : '')]?.step;
  return !step || step === 'Rounds' || step === roundLabel(round.file) ? '' : ' · ' + step;
}

function makeRoundRow(round, index) {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'round-row';
  row.setAttribute('aria-pressed', String(round.file === HERE));
  const title = document.createElement('span');
  title.className = 'round-row-title';
  title.textContent = roundLabel(round.file) + roundStepSuffix(round);
  if (index === rounds.length - 1) {
    const tag = document.createElement('span');
    tag.className = 'round-tag';
    tag.textContent = 'Latest';
    title.append(tag);
  }
  const saved = round.file === HERE ? notes : loadNotes(notesKey(round.file));
  if (saved.pick?.sent) {
    const kind = pickKind(saved.pick);
    const tag = document.createElement('span');
    tag.className = 'round-pick';
    tag.textContent = kind === 'pick' ? 'Picked ' + (labelParts(saved.pick.variant, VARIANT_PATTERN).mark || variantName(saved.pick.variant)) : 'Approved';
    tag.title = kind === 'pick' ? variantName(saved.pick.variant) + ' went to your agent as the pick' : 'The ' + kind + ' of ' + variantName(saved.pick.variant) + ' went to your agent as approved';
    title.append(tag);
  }
  if (saved.final) {
    const tag = document.createElement('span');
    tag.className = 'round-final';
    tag.textContent = 'Final';
    tag.title = variantName(saved.final.variant) + ' went to your agent as final';
    title.append(tag);
  }
  row.append(title);
  if (round.summary) {
    const summary = document.createElement('span');
    summary.className = 'round-row-summary';
    summary.textContent = round.summary;
    row.append(summary);
  }
  // The text layers the agent set over this round's results: "Text: B Closer, headline and logo".
  if (round.texts?.length) {
    const texts = document.createElement('span');
    texts.className = 'round-row-text';
    texts.textContent = 'Text: ' + round.texts.map(function describeText(text) { return screenName(text.label) + (text.layers.length ? ', ' + listWords(text.layers) : ''); }).join('; ');
    row.append(texts);
  }
  row.addEventListener('click', function onRoundRow() {
    setRoundMenu(false, true);
    if (round.file !== HERE) goToRound(round.file);
  });
  return row;
}

// Opening puts focus on this round's row, scrolled into view; closing by key or pick returns it to the trigger.
function setRoundMenu(open, moveFocus) {
  if (open && document.getElementById('rounds').hidden) return;
  roundMenu.hidden = !open;
  roundTrigger.setAttribute('aria-expanded', String(open));
  if (open) {
    const current = roundMenu.querySelector('[aria-pressed="true"]') ?? roundMenu.firstElementChild;
    current?.scrollIntoView({ block: 'nearest' });
    if (moveFocus) current?.focus();
  } else if (moveFocus) roundTrigger.focus();
}

function moveMenuFocus(rows, step) {
  const at = rows.indexOf(document.activeElement);
  const start = at >= 0 ? at : rows.findIndex(function isHere(row) { return row.getAttribute('aria-pressed') === 'true'; });
  rows[Math.min(rows.length - 1, Math.max(0, start + step))]?.focus();
}

function toggleHelp(open) {
  help.hidden = open === undefined ? !help.hidden : !open;
}

// A short line at the foot. With action, { label, run }, it holds a button and stays longer.
function showToast(text, action) {
  toast.replaceChildren(text);
  toast.dataset.action = String(Boolean(action));
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'text-button toast-action';
    button.textContent = action.label;
    button.addEventListener('click', function onToastAction() {
      toast.hidden = true;
      action.run();
    });
    toast.append(' ', button);
  }
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function hideToast() { toast.hidden = true; }, action ? 15000 : 4000);
}

// A round this tab moved to as it landed says so once, and what was being built is no longer out.
function sayLanded() {
  const landed = readSession(LANDED_KEY);
  if (!landed || landed.file !== HERE) return;
  writeSession(LANDED_KEY, null);
  const awaited = outbox && (outbox.next === HERE || outbox.from !== HERE);
  if (awaited) setOutbox(null);
  if (landed.from !== HERE || awaited) showToast(placeName(HERE, true) + ' is ready.');
}

// A blockout's file name for the image on screen: <image>_<round>_<variant>[--<screen>].png, and
// _labels before .png for the one with its labels.
function downloadName(withLabels) {
  return [FOLDER.split('/').pop(), ROUND, currentLabel()].join('_') + (withLabels ? '_labels' : '') + '.png';
}

// Saves the blockout image on screen as a PNG at its exact size: clean, as export.mjs makes it for
// the image model, or with its labels. A copy of the screen's SVG is drawn onto a canvas, so it works
// from the file with no server, and pins, notes and the selection stay as they are.
async function downloadImage(withLabels) {
  if (textOnCanvas && !withLabels) {
    downloadText(textOnCanvas);
    return;
  }
  if (resultOnCanvas && !withLabels) {
    downloadResult();
    return;
  }
  const buttons = document.querySelectorAll('#download button');
  const svg = frame.contentDocument?.querySelector('body > svg');
  if (!CANVAS || !svg || buttons[0].disabled) return;
  for (const button of buttons) button.disabled = true;
  const name = downloadName(withLabels);
  try {
    const [width, height] = viewSize();
    const copy = svg.cloneNode(true);
    copy.setAttribute('width', String(width));
    copy.setAttribute('height', String(height));
    if (!withLabels) {
      const hide = copy.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'style');
      hide.textContent = 'text, .leader, .band { display: none !important; }';
      copy.append(hide);
    }
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const draw = canvas.getContext('2d');
    // The sheet the studio shows under the image, the same in light and dark.
    draw.fillStyle = getComputedStyle(deviceBox).backgroundColor;
    draw.fillRect(0, 0, width, height);
    draw.drawImage(image, 0, 0, width, height);
    const blob = await new Promise(function toPng(done) { canvas.toBlob(done, 'image/png'); });
    if (!blob) throw new Error('the browser made no PNG');
    saveFile(blob, name);
  }
  catch (error) {
    showToast('Could not download ' + name + ': ' + (error?.message || error));
  }
  finally {
    for (const button of buttons) button.disabled = false;
  }
}

// Download's ▾ opens the other way to download, the blockout with its labels; Esc, the pick or a click
// outside closes it.
function setDownloadMenu(open, moveFocus) {
  downloadMenu.hidden = !open;
  downloadMore.setAttribute('aria-expanded', String(open));
  if (moveFocus) (open ? downloadMenu.querySelector('button') : downloadMore).focus();
}

function saveFile(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(function revoke() { URL.revokeObjectURL(link.href); }, 60000);
  showToast('Downloaded ' + name);
}

function currentPrompt() {
  return PROMPTS?.[currentLabel()]?.text ?? '';
}

// Copies the prompt for the image on screen. When the browser blocks the clipboard, the prompt is
// selected in the panel for ⌘C.
async function copyPrompt() {
  const text = currentPrompt();
  if (!text) return;
  if (await writeClipboard(text)) {
    showToast('Copied the prompt for ' + currentLabel() + '. Send it with the clean PNG.');
    return;
  }
  getSelection().selectAllChildren(promptText);
  showToast('The browser blocked the clipboard. The prompt is selected: press ' + (SEND_KEY === '⌘↵' ? '⌘C' : 'Ctrl+C') + '.');
}

// Generate, in a blockout round: the clean PNG of the image on screen and its prompt go to the image
// model picked under Prompt, through the studio server on this Mac, which runs generate.mjs and streams
// its steps back. A page that knows no studio server copies a message asking the agent to run
// generate.mjs. The images that come back show under the prompt, newest first, and on the canvas in the
// blockout's place.

function setupGenerate() {
  if (!GENERATED) return;
  // A storyboard keeps its picture model with the video, in the round as built; a blockout in this
  // browser.
  let saved = null;
  try { saved = BOARD ? null : localStorage.getItem(MODEL_KEY); }
  catch {}
  pickedModel = modelChoice(saved ?? GENERATED.model).id;
  modelList.replaceChildren(...GENERATED.models.map(makeModelRow));
  // The storyboard's Picture step keeps its 1-4 switch and its line of progress; the image's Generate
  // shows how many on the split button, and its states on the button itself.
  document.getElementById('generate-count').hidden = !BOARD;
  renderModelPicker();
  renderAtlas();
}

// A row of the model list: a check on the model picked, its name with Default and Newest tags, its
// price for the image on screen, and under them one line on how it did in our test.
function makeModelRow(model, index) {
  const row = document.createElement('div');
  row.id = 'model-option-' + index;
  row.className = 'model-option';
  row.setAttribute('role', 'option');
  row.dataset.id = model.id;
  if (model.about) row.title = 'About: ' + model.about;
  const check = document.createElement('span');
  check.className = 'model-check';
  check.innerHTML = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>';
  const title = document.createElement('span');
  title.className = 'model-option-title';
  const name = document.createElement('span');
  name.className = 'model-option-name';
  name.textContent = model.name;
  title.append(name);
  for (const [shown, text] of [[model.id === GENERATED.model, 'Default'], [model.newest, 'Newest']]) {
    if (!shown) continue;
    const tag = document.createElement('span');
    tag.className = 'model-tag';
    tag.textContent = text;
    title.append(tag);
  }
  const price = document.createElement('span');
  price.className = 'model-option-price';
  const hint = document.createElement('span');
  hint.className = 'model-option-hint';
  hint.textContent = model.hint;
  row.append(check, title, price, hint);
  return row;
}

// Money as the picker shows it: to a tenth of a cent under ten cents, as $0.061, else to the cent.
function money(amount) {
  return '$' + (amount < 0.1 ? (Math.round(amount * 1000) / 1000).toFixed(3) : (Math.round(amount * 100) / 100).toFixed(2));
}

// What one image of the screen on view costs on a model, "about" when its docs cannot say it exactly.
function modelPrice(model) {
  const amount = model.prices[currentLabel()];
  return amount === undefined ? '' : (model.about ? 'about ' : '') + money(amount);
}

// The trigger shows the model picked by name; its tags and its price for the image on screen are in the
// list, where models are compared. The list's prices, its footer and the button's total follow the
// screen too.
function renderModelPicker() {
  if (!GENERATED) return;
  const label = currentLabel();
  // A shot that sends more images than the picked model takes shows the model it is made with.
  const model = modelFor(label) ?? modelChoice(pickedModel);
  document.getElementById('model-name').textContent = model.name;
  modelTrigger.title = model.name + (modelPrice(model) ? ', ' + modelPrice(model) + ' an image on Atlas Cloud' : '') + ': ' + model.id + '. Pick another, key E' + (model.about ? '. About: ' + model.about : '');
  for (const row of modelList.children) {
    const choice = modelChoice(row.dataset.id);
    const fits = !label || modelFits(choice, label);
    row.setAttribute('aria-selected', String(row.dataset.id === model.id));
    row.setAttribute('aria-disabled', String(!fits));
    row.dataset.fits = String(fits);
    row.querySelector('.model-option-price').textContent = fits ? modelPrice(choice) : '';
    row.querySelector('.model-option-hint').textContent = fits ? choice.hint : 'Takes ' + (choice.references ?? 1) + ' images at most. This shot sends ' + imagesSent(label) + ': its sketch and the looks it keeps.';
  }
  document.getElementById('model-foot').textContent = label ? 'Prices from Atlas Cloud for ' + sizeOf(label, 'image').join(' × ') + '.' : '';
  renderCostChange();
}

// The price changed with the model, the count or the screen: the button's total follows, and
// studio:cost tells the storyboard's Picture step, which shows the same price.
function renderCostChange() {
  renderGenerate();
  document.dispatchEvent(new CustomEvent('studio:cost'));
}

function pickModel(id) {
  const changed = modelChoice(id).id !== pickedModel;
  pickedModel = modelChoice(id).id;
  if (BOARD) {
    if (changed) keepPick('picture', pickedModel);
  }
  else {
    try { localStorage.setItem(MODEL_KEY, pickedModel); }
    catch {}
  }
  if (changed && generateEnd?.kind === 'error') generateEnd = null;
  renderModelPicker();
}

// Opening puts focus on the list with the model picked active; closing by a key or a pick returns it to
// the trigger. Key E opens it from anywhere, showing the panel first when it is folded.
function setModelMenu(open, moveFocus) {
  if (open && (!GENERATED || generating)) return;
  if (open && !imagePanelShown()) setImagePanel(true, true);
  modelMenu.hidden = !open;
  modelTrigger.setAttribute('aria-expanded', String(open));
  if (open) {
    placeModelMenu();
    setActiveModel(pickedModel);
    modelList.focus();
  }
  else {
    modelList.removeAttribute('aria-activedescendant');
    if (moveFocus) modelTrigger.focus();
  }
}

// The list sits in a fixed layer, so the panel's scrolling never cuts it: as wide as the panel, or
// wider to the left when a name, a price or a hint needs it, under the trigger, or over it when the
// window has no room below.
function placeModelMenu() {
  if (modelMenu.hidden) return;
  const trigger = modelTrigger.getBoundingClientRect();
  // The section that holds the picker: Generate, or the storyboard's Picture step.
  const section = modelPicker.closest('.panel-section, .board-step').getBoundingClientRect();
  modelMenu.style.right = document.documentElement.clientWidth - section.right + 8 + 'px';
  modelMenu.style.minWidth = section.width - 16 + 'px';
  const height = modelMenu.offsetHeight;
  const below = trigger.bottom + 6 + height <= innerHeight - 8;
  modelMenu.style.top = (below ? trigger.bottom + 6 : Math.max(8, trigger.top - 6 - height)) + 'px';
}

function setActiveModel(id) {
  activeModel = modelChoice(id).id;
  let active = null;
  for (const row of modelList.children) {
    row.dataset.active = String(row.dataset.id === activeModel);
    if (row.dataset.id === activeModel) active = row;
  }
  modelList.setAttribute('aria-activedescendant', active.id);
  active.scrollIntoView({ block: 'nearest' });
}

function stepModel(step) {
  const models = GENERATED.models;
  const at = models.findIndex(function isActive(model) { return model.id === activeModel; });
  setActiveModel(models[Math.min(models.length - 1, Math.max(0, at + step))].id);
}

// A letter jumps to the next model whose name starts with it; the same letter again steps through
// them, and letters typed quickly spell more of a name, or start again when no name goes on that way.
function typeAhead(letter) {
  const now = Date.now();
  const text = now - typed.at < 700 ? typed.text + letter.toLowerCase() : letter.toLowerCase();
  typed = { text, at: now };
  const search = [...text].every(function isFirst(char) { return char === text[0]; }) ? text[0] : text;
  if (jumpToModel(search)) return;
  typed = { text: letter.toLowerCase(), at: now };
  jumpToModel(typed.text);
}

// The first model after the active one, or from it for more than one letter, whose name starts with search.
function jumpToModel(search) {
  const models = GENERATED.models;
  const at = models.findIndex(function isActive(model) { return model.id === activeModel; });
  const from = search.length === 1 ? at + 1 : at;
  for (let step = 0; step < models.length; step++) {
    const model = models[(from + step) % models.length];
    if (model.name.toLowerCase().startsWith(search)) {
      setActiveModel(model.id);
      return true;
    }
  }
  return false;
}

// Keys while the model list is open, wherever focus is: Up and Down, Home and End move, Enter or Space
// picks, Esc closes, Tab closes and moves on, and a letter jumps to a model. Every other key does
// nothing, so no studio key fires behind the list. Returns false for Tab alone, which keeps its default.
function modelMenuKey(event) {
  const key = String(event.key);
  if (key === 'Tab') {
    setModelMenu(false, false);
    return false;
  }
  if (key === 'ArrowDown' || key === 'ArrowUp') stepModel(key === 'ArrowUp' ? -1 : 1);
  else if (key === 'Home' || key === 'End') stepModel(key === 'Home' ? -Infinity : Infinity);
  else if (key === 'Enter' || key === ' ') {
    if (modelList.querySelector('[data-id="' + CSS.escape(activeModel) + '"]')?.dataset.fits === 'false') return true;
    pickModel(activeModel);
    setModelMenu(false, true);
  }
  else if (key === 'Escape') setModelMenu(false, true);
  else if (key.length === 1 && /\S/.test(key)) typeAhead(key);
  return true;
}

function imageCount() {
  return generateCount;
}

function setImageCount(count) {
  generateCount = count;
  for (const button of document.querySelectorAll('#generate-count button, #count-menu button')) button.setAttribute('aria-pressed', String(Number(button.dataset.count) === count));
  renderCostChange();
}

// The ⋯ menu of the Atlas Cloud account and the count's list open under their buttons, with focus on
// the row picked or the first, scrolled into the panel's view; Esc, a pick or a click outside closes
// them, back to the button by a key or a pick.
function setGenerateMenu(menu, open, moveFocus) {
  const trigger = menu === countMenu ? countTrigger : atlasMore;
  if (open && (trigger.disabled || trigger.hidden)) return;
  menu.hidden = !open;
  trigger.setAttribute('aria-expanded', String(open));
  if (!open) {
    if (moveFocus) trigger.focus();
    return;
  }
  const under = menu === countMenu ? document.getElementById('generate-row') : trigger;
  menu.style.top = under.offsetTop + under.offsetHeight + 6 + 'px';
  if (menu === countMenu) menu.style.left = under.offsetLeft + 'px';
  else menu.style.right = trigger.offsetParent.clientWidth - trigger.offsetLeft - trigger.offsetWidth + 'px';
  menu.scrollIntoView({ block: 'nearest' });
  if (moveFocus) (menu.querySelector('[aria-pressed="true"]') ?? menu.querySelector('button:not([hidden])'))?.focus();
}

function openGenerateMenu() {
  return !countMenu.hidden ? countMenu : !atlasMenu.hidden ? atlasMenu : null;
}

function modelChoice(id) {
  return GENERATED.models.find(function isModel(model) { return model.id === id; }) ?? GENERATED.models.find(function isDefault(model) { return model.id === GENERATED.model; }) ?? GENERATED.models[0];
}

// How many images a label's picture sends: its sketch, and for a storyboard shot each person's look and
// the picture of the shot it continues from.
function imagesSent(label) {
  return 1 + (PROMPTS?.[label]?.references?.length ?? 0);
}

// Whether a model takes every image the label sends.
function modelFits(model, label) {
  return (model.references ?? 1) >= imagesSent(label);
}

// The model a label's pictures are made with: the one picked when it takes every image the label
// sends, else the default, else the first that does; null when none does.
function modelFor(label) {
  const picked = modelChoice(pickedModel);
  if (!label || modelFits(picked, label)) return picked;
  return [modelChoice(GENERATED.model), ...GENERATED.models].find(function fits(model) { return modelFits(model, label); }) ?? null;
}

// What the picture check found on a picture, in plain words: { warnings, skipped }, skipped the line
// for a check that could not run.
function pictureCheck(result) {
  const check = result?.check;
  if (!check) return { warnings: [], skipped: '' };
  return { warnings: check.warnings ?? [], skipped: check.error ? 'Not checked: the check did not run.' : '' };
}

// The n of a result's file, <round>-<label>-<n>.png.
function resultNumber(file) {
  return Number(/-(\d+)\.png$/.exec(file)?.[1] ?? 0);
}

// "Result 2", in a storyboard "Picture 2": what the image model made.
function resultName(file) {
  return (BOARD ? 'Picture ' : 'Result ') + resultNumber(file);
}

function resultByFile(file) {
  return results.find(function isFile(result) { return result.file === file; }) ?? null;
}

function labelResults(label) {
  return results.filter(function isLabel(result) { return result.label === label; });
}

// What a new note is on: the text layer over a result, a result, or with {} the blockout.
function onResult() {
  if (textOnCanvas) return { result: textOnCanvas.result, layer: 'text' };
  return resultOnCanvas ? { result: resultOnCanvas.file } : {};
}

// Shows a generated image on the canvas in the blockout's place, at the image's size, or with null the
// blockout. Notes then show and go on what is on the canvas.
function setResultOnCanvas(result) {
  closeNote(true);
  resultOnCanvas = result;
  textOnCanvas = null;
  if (result) lastResult[result.label] = result.file;
  if (BOARD) resultMode = Boolean(result);
  keepUserView();
  renderResults();
  renderPins();
  saveState();
}

// With text: the image composed with its text layer, in the place of the result it was set over. Off,
// the result stays.
function setTextOnCanvas(on) {
  const text = on ? TEXTS[currentLabel()] ?? null : null;
  closeNote(true);
  textOnCanvas = text;
  if (text) {
    resultOnCanvas = resultByFile(text.result) ?? resultOnCanvas;
    if (resultOnCanvas) lastResult[resultOnCanvas.label] = resultOnCanvas.file;
  }
  keepUserView();
  renderResults();
  renderPins();
  saveState();
}

// Key T: With text on or off.
function toggleText() {
  if (!textOnCanvas && !TEXTS[currentLabel()]) {
    showToast('No text layer on ' + screenName(currentLabel()) + ' yet. Once you like a result, ask your agent to set the headline and logo over it.');
    return;
  }
  setTextOnCanvas(!textOnCanvas);
}

// "headline, logo over Result 1": what a text layer holds and the result under it.
function textSummary(text) {
  return text.layers.map(function idOf(layer) { return layer.id; }).join(', ') + (text.result ? ' over ' + resultName(text.result) : '');
}

// The generated image chosen for a screen: the one last shown for it, else the newest.
function chosenResult(label) {
  return resultByFile(lastResult[label]) ?? labelResults(label)[0] ?? null;
}

// The picture on the canvas on Result: the chosen one, but none on a storyboard's motion shot, whose
// film is its composition, even when it was filmed in an earlier round.
function canvasResult(label) {
  return BOARD?.shots[label]?.kind === 'motion' ? null : chosenResult(label);
}

// What the canvas shows: 'blockout', 'result' or 'text', With text. A storyboard's switch is the board's.
function shownView() {
  if (BOARD) return resultMode ? 'result' : 'blockout';
  return textOnCanvas ? 'text' : resultOnCanvas ? 'result' : 'blockout';
}

// The view a step opens on, its own output. A blockout's Rounds shows the blockout until the variant has
// a picture, then the picture; Text and logo and Final show it with its words. A storyboard's Frames shows
// the board's sketches until anything in it is made, and Make and Export what was made.
function stepView(state) {
  if (BOARD) return state === 'make' || boardMade() ? 'result' : 'blockout';
  return { picture: 'result', text: 'text', sent: 'text' }[state] ?? 'blockout';
}

// Sets the canvas for the screen with this label, before it is drawn: the user's view while the round is
// at the step they chose it in, else the step's own. With text falls back to the picture, and the
// picture to the blockout, on a screen that has none.
function placeView(label) {
  if (!GENERATED) return;
  const state = roundState();
  const shown = userView && LOOP.states[userView.state].step === LOOP.states[state].step ? userView.view : stepView(state);
  if (BOARD) {
    resultMode = shown === 'result';
    resultOnCanvas = resultMode ? canvasResult(label) : null;
    return;
  }
  textOnCanvas = shown === 'text' ? TEXTS[label] ?? null : null;
  resultOnCanvas = textOnCanvas ? resultByFile(textOnCanvas.result) ?? chosenResult(label) : shown === 'blockout' ? null : chosenResult(label);
  if (resultOnCanvas) lastResult[label] = resultOnCanvas.file;
}

// The step may have moved on with the same screen on the canvas, as when its first picture came back or
// Export went: the canvas takes the view placeView() gives. A note being written keeps the canvas under it.
function syncView() {
  if (!GENERATED || !groups.length || editor) return;
  placeView(currentLabel());
  renderResults();
  renderTextLayer();
  renderPins();
  saveState();
}

// The user put a view on the canvas: it holds for the rest of this step.
function keepUserView() {
  if (groups.length) userView = { state: roundState(), view: shownView() };
}

// A storyboard's switch: Result puts the shot's chosen picture on the canvas, when it has one.
function setResultMode(on) {
  const chosen = on ? canvasResult(currentLabel()) : null;
  if (chosen !== resultOnCanvas) setResultOnCanvas(chosen);
  else {
    resultMode = on;
    keepUserView();
    renderResults();
    saveState();
  }
}

// Key B: the blockout or the generated image chosen for it; in a storyboard, the switch.
function toggleResult() {
  if (!GENERATED) return;
  if (BOARD) {
    setResultMode(!resultMode);
    return;
  }
  if (resultOnCanvas) {
    setResultOnCanvas(null);
    return;
  }
  const label = currentLabel();
  const result = chosenResult(label);
  if (result) setResultOnCanvas(result);
  else showToast('No generated image of ' + label + ' yet. Press I to generate one.');
}

// The local time an image came back, as 09:42.
function resultTime(result) {
  const created = new Date(result.created);
  return Number.isNaN(created.getTime()) ? '' : String(created.getHours()).padStart(2, '0') + ':' + String(created.getMinutes()).padStart(2, '0');
}

// How long the model took for an image, as 35 s, or 2.4 s under ten seconds.
function resultTook(result) {
  const seconds = Number(result.seconds);
  return seconds > 0 ? (seconds < 10 ? seconds.toFixed(1) : String(Math.round(seconds))) + ' s' : '';
}

// The results row for the image on screen, the canvas, and the buttons that act on them.
function renderResults() {
  if (!GENERATED) return;
  const shown = labelResults(currentLabel());
  const text = TEXTS[currentLabel()] ?? null;
  const onCanvas = textOnCanvas ? { file: textOnCanvas.png, src: textOnCanvas.src, alt: 'With text: ' + textSummary(textOnCanvas) } : resultOnCanvas ? { file: resultOnCanvas.file, src: resultOnCanvas.src, alt: resultName(resultOnCanvas.file) + ', by ' + resultOnCanvas.name } : null;
  if (onCanvas && resultImage.dataset.file !== onCanvas.file) {
    resultImage.src = onCanvas.src;
    resultImage.dataset.file = onCanvas.file;
    resultImage.alt = onCanvas.alt;
  }
  resultImage.hidden = !onCanvas;
  document.body.dataset.result = onCanvas ? 'shown' : 'hidden';
  document.body.dataset.text = textOnCanvas ? 'shown' : 'hidden';
  document.getElementById('results-count').textContent = shown.length ? String(shown.length) : 'none yet';
  document.getElementById('results-empty').hidden = shown.length > 0;
  document.getElementById('results-for').textContent = currentLabel() ? screenName(currentLabel()) : 'this image';
  // A storyboard's switch shows once anything in the board is made, and holds on every shot.
  document.getElementById('result-switch').hidden = BOARD ? !boardMade() : !shown.length && !text;
  document.getElementById('show-blockout').setAttribute('aria-pressed', String(BOARD ? !resultMode : !onCanvas));
  document.getElementById('show-result').setAttribute('aria-pressed', String(BOARD ? resultMode : Boolean(resultOnCanvas) && !textOnCanvas));
  document.getElementById('show-text').hidden = !text;
  document.getElementById('show-text').setAttribute('aria-pressed', String(Boolean(textOnCanvas)));
  // With text sits apart above Results, which counts only what the model made, so a phone, which has
  // no switch, reaches it from the Image sheet.
  document.getElementById('text-result').hidden = !text;
  document.getElementById('text-result-card').replaceChildren(...text ? [makeTextCard(text)] : []);
  renderNotesHint();
  // A storyboard rings each shot's chosen picture, which its clip starts from, and a click chooses one.
  const ringed = BOARD ? chosenResult(currentLabel()) : null;
  document.getElementById('results').replaceChildren(...shown.map(function makeResultCard(result) {
    const selected = BOARD ? result === ringed : resultOnCanvas === result && !textOnCanvas;
    const card = document.createElement('div');
    card.className = 'result-card';
    card.dataset.selected = String(selected);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'result-thumb';
    button.dataset.file = result.file;
    button.setAttribute('aria-pressed', String(selected));
    if (freshResults.has(result.file)) button.dataset.fresh = 'true';
    const when = [resultTime(result), result.cost === undefined ? '' : money(result.cost)].filter(Boolean);
    button.title = resultName(result.file) + ': ' + result.file + ', by ' + result.model + ' in ' + result.seconds + ' s' + (resultTime(result) ? ', at ' + resultTime(result) : '') + (result.cost === undefined ? '' : ', billed $' + Number(result.cost.toPrecision(3)));
    button.setAttribute('aria-label', [resultName(result.file), result.name, ...when].join(', '));
    // The image's own size, so its box keeps the ratio before the PNG has loaded.
    const image = document.createElement('img');
    const size = CANVAS?.[result.label];
    if (size) [image.width, image.height] = size;
    image.src = result.src;
    image.alt = '';
    const model = document.createElement('span');
    model.className = 'result-model';
    model.textContent = result.name;
    const time = document.createElement('span');
    time.className = 'result-when';
    time.textContent = when.join(' · ');
    button.append(image, model, time);
    // What the picture check found, a line under the picture: it warns and never blocks.
    const check = pictureCheck(result);
    if (check.warnings.length || check.skipped) {
      const found = document.createElement('span');
      found.className = 'result-check';
      found.dataset.found = String(check.warnings.length > 0);
      found.textContent = check.warnings.length ? '⚠ ' + check.warnings.join(' · ') : check.skipped;
      button.append(found);
      button.setAttribute('aria-label', button.getAttribute('aria-label') + ', ' + found.textContent.replace('⚠ ', 'check: '));
    }
    button.addEventListener('click', function onResultThumb() {
      setResultOnCanvas(BOARD || resultOnCanvas !== result || textOnCanvas ? result : null);
      if (BOARD) document.dispatchEvent(new CustomEvent('studio:picked', { detail: { label: result.label } }));
    });
    // Each result has its own download, on hover or focus, always on the one picked and on a phone.
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'result-save';
    save.title = 'Download ' + resultName(result.file).toLowerCase();
    save.setAttribute('aria-label', save.title);
    save.innerHTML = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.25v8M4.75 7.25 8 10.5l3.25-3.25M2.75 13.25h10.5"/></svg>';
    save.addEventListener('click', function onResultSave() { downloadResult(result); });
    card.append(button, save);
    return card;
  }));
  document.dispatchEvent(new CustomEvent('studio:results'));
}

// With text's card, under its own title: the composed image, its layers, the result under it, and
// its download.
function makeTextCard(text) {
  const card = document.createElement('div');
  card.className = 'result-card text-card';
  card.dataset.selected = String(textOnCanvas === text);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'result-thumb text-thumb';
  button.setAttribute('aria-pressed', String(textOnCanvas === text));
  button.title = 'With text: ' + text.file + ', composed as ' + text.png + '. Key T';
  button.setAttribute('aria-label', 'With text, ' + textSummary(text));
  const image = document.createElement('img');
  const size = CANVAS?.[currentLabel()];
  if (size) [image.width, image.height] = size;
  image.src = text.src;
  image.alt = '';
  const layers = document.createElement('span');
  layers.className = 'result-model';
  layers.textContent = text.layers.map(function idOf(layer) { return layer.id; }).join(', ').replace(/^./, function upper(first) { return first.toUpperCase(); });
  const under = document.createElement('span');
  under.className = 'result-when';
  under.textContent = text.result ? 'Over ' + resultName(text.result) : '';
  button.append(image, layers, under);
  button.addEventListener('click', function onTextThumb() { setTextOnCanvas(!textOnCanvas); });
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'result-save';
  save.title = 'Download with text';
  save.setAttribute('aria-label', save.title);
  save.innerHTML = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.25v8M4.75 7.25 8 10.5l3.25-3.25M2.75 13.25h10.5"/></svg>';
  save.addEventListener('click', function onTextSave() { downloadText(text); });
  card.append(button, save);
  return card;
}

// With text's PNG, as compose.mjs made it, from the data: URL the round file holds.
async function downloadText(text) {
  const name = downloadName(false).replace(/\.png$/, '_text.png');
  try {
    saveFile(await (await fetch(text.src)).blob(), name);
  }
  catch (error) {
    showToast('Could not download ' + name + ': ' + (error?.message || error));
  }
}

// Text and logo leads the Image panel while the variant on screen has a text layer, at Text and logo and
// Final: each layer's words, to quote in a note, its font, colour and logo, and what compose.mjs's check
// found, in plain words. The picture's prompt, Generate and Results fold under it, as The picture.
// shownTextLayer is the layer drawn, so a note being typed in it keeps its box.
let shownTextLayer = '';
let pictureOpen = false;
const WEIGHT_NAMES = { 100: 'Thin', 200: 'Extralight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extrabold', 900: 'Black' };
const CHECK_ICONS = {
  true: '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>',
  false: '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.75"/><path d="M8 5v3.5M8 10.75v.01"/></svg>',
};

function renderTextLayer() {
  if (WORDS.skill !== 'blockout') return;
  const label = currentLabel();
  const state = roundState();
  const text = state === 'text' || state === 'sent' ? TEXTS[label] ?? null : null;
  document.body.dataset.textLayer = String(Boolean(text));
  document.getElementById('text-layer').hidden = !text;
  document.getElementById('picture-fold').hidden = !text;
  setPictureOpen(pictureOpen);
  const key = text ? label + '|' + text.file : '';
  if (key === shownTextLayer) return;
  shownTextLayer = key;
  if (!text) return;
  const focus = holdPromptFocus();
  document.getElementById('text-layer-over').textContent = text.result ? 'Over ' + resultName(text.result).toLowerCase() : '';
  const unchecked = document.createElement('p');
  unchecked.className = 'text-layer-note';
  unchecked.textContent = 'The fit and contrast check shows here once your agent composes the layer again.';
  document.getElementById('text-layers').replaceChildren(...text.layers.map(function makeLayer(layer) { return textLayerItem(label, text, layer); }), ...text.checks ? [] : [unchecked]);
  focus();
}

// One layer: its name and Note, its words, its font and colour, its logo, then the check.
function textLayerItem(label, text, layer) {
  const kind = TEXT_KIND + layer.id;
  const item = document.createElement('div');
  item.className = 'text-layer-item';
  const head = document.createElement('div');
  head.className = 'prompt-head';
  const title = document.createElement('h3');
  title.className = 'prompt-title';
  title.textContent = promptKind(kind).head;
  head.append(title, promptNoteButton(function labelOf() { return label; }, kind));
  item.append(head);
  if (layer.text !== null) item.append(makePromptText(label, kind, layer.text, 'Words of the ' + promptKind(kind).name));
  if (layer.font) {
    const font = document.createElement('p');
    font.className = 'text-layer-fact';
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.setAttribute('aria-hidden', 'true');
    swatch.style.setProperty('--swatch', layer.color);
    font.append([layer.font.family, WEIGHT_NAMES[layer.font.weight] ?? layer.font.weight, '· ' + layer.font.size + ' px ·'].join(' ') + ' ', swatch, layer.color);
    item.append(font);
  }
  if (layer.logo) {
    const logo = document.createElement('p');
    logo.className = 'text-layer-fact';
    logo.textContent = 'Logo ' + layer.logo.file + (layer.logo.height ? ' · ' + layer.logo.height + ' px high' : '');
    item.append(logo);
  }
  const check = text.checks?.find(function isLayer(found) { return found.id === layer.id; });
  if (check) item.append(checkLine(check));
  item.append(makePromptNotes(label, kind));
  return item;
}

// What compose.mjs's check found for a layer, in plain words: « Fits on 3 lines · contrast 7.2:1 », or
// what is wrong, marked.
function checkLine(check) {
  const tooMany = check.takes !== null && check.lines !== null && check.lines > check.takes;
  const low = check.contrast !== null && check.contrast < check.needs;
  const parts = [
    !check.fits ? 'runs past its box' : tooMany ? 'sets on ' + check.lines + ' lines, takes ' + check.takes : check.lines === null ? '' : 'fits on ' + check.lines + (check.lines === 1 ? ' line' : ' lines'),
    { kept: 'logo keeps its shape', stretched: 'logo is stretched', missing: 'logo file is missing' }[check.logo] ?? '',
    check.contrast === null ? '' : 'contrast ' + check.contrast + ':1' + (low ? ', needs ' + check.needs + ':1' : ''),
    check.calm ? '' : 'busy picture under it',
  ].filter(Boolean);
  const ok = check.fits && !tooMany && !low && (check.logo ?? 'kept') === 'kept';
  const line = document.createElement('p');
  line.className = 'text-layer-check';
  line.dataset.ok = String(ok);
  line.innerHTML = CHECK_ICONS[ok];
  const words = document.createElement('span');
  words.textContent = capitalize(parts.join(' · '));
  line.append(words);
  return line;
}

// The picture's fold at Text and logo: closed, it hides the prompt, Generate and Results under its title.
function setPictureOpen(open) {
  if (WORDS.skill !== 'blockout') return;
  pictureOpen = open;
  const fold = document.getElementById('picture-fold');
  fold.setAttribute('aria-expanded', String(open));
  document.getElementById('picture-body').dataset.folded = String(!fold.hidden && !open);
}

// A result's PNG as it came back from the image model, by default the one on the canvas.
async function downloadResult(result = resultOnCanvas) {
  if (!result) return;
  try {
    const blob = await (await fetch(result.src)).blob();
    saveFile(blob, result.file);
  }
  catch (error) {
    showToast('Could not download ' + result.file + ': ' + (error?.message || error));
  }
}

// What the count picked costs on the model picked, for the image on screen, or undefined.
function generateTotal() {
  const each = modelChoice(pickedModel).prices[currentLabel()];
  return each === undefined ? undefined : each * imageCount();
}

// The Atlas Cloud balance in US dollars, when the studio has said it; prices are in US dollars.
function knownBalance() {
  const balance = atlasConnected() ? atlasKey.balance : null;
  return balance?.currency?.toLowerCase() === 'usd' ? balance.amount : undefined;
}

// ---- The Atlas key's week. The studio server keeps what this Mac's paid jobs cost in a ledger and
// says this week's total with every key status: atlasKey.week, { spent, limit, resets }, limit the
// key's weekly limit the user set, or null, and resets when Atlas Cloud's week starts again, Monday
// 00:00 UTC. Near each Make, one quiet line says the week so far, the limit and what the Make costs;
// a Make that would go past the limit says so before it starts, and its button adds anyway to what it
// makes: « Make again anyway ». Make all past it does not start (make.js).

// What this week has cost so far: the studio's total and what is being made since, or undefined when
// the studio hasn't said.
function weekSpent() {
  const week = atlasKey?.week;
  if (!week || typeof week.spent !== 'number') return undefined;
  const since = [...(typeof jobs === 'undefined' ? [] : jobs.values()), ...ranSince].filter(function unread(job) { return !job.started || job.started > weekRead; });
  return week.spent + since.reduce(function add(total, job) { return total + (Number(job.price) || 0); }, 0);
}

// $10, or $12.50 for a limit with cents.
function limitText(limit) {
  return '$' + (Number.isInteger(limit) ? String(limit) : limit.toFixed(2));
}

// Whether a Make that costs price would take the week past the limit.
function overLimit(price) {
  const limit = atlasKey?.week?.limit;
  const spent = weekSpent();
  return Boolean(limit) && spent !== undefined && price > 0 && spent + price > limit + 1e-9;
}

// "This week $6.40", or with a weekly limit "This week $6.40 of $10"; '' when the studio hasn't said the week. It names no price: each is on the
// button of what it buys.
function weekWords() {
  const spent = weekSpent();
  if (spent === undefined) return '';
  const limit = atlasKey.week.limit;
  return 'This week ' + cents(spent) + (limit ? ' of ' + limitText(limit) : '');
}

// The line under a row of Make buttons: past the limit when any of them would go past it, what that
// means, else the week. Hidden until the studio says the week; refreshSpend writes it again when the
// week moves.
function spendLineFor(buttons) {
  const line = document.createElement('p');
  line.className = 'spend-line';
  line.dataset.prices = buttons.map(function priceOf(button) { return button.dataset.price || '0'; }).join(' ');
  sayWeek(line);
  return line;
}

function sayWeek(line) {
  const over = line.dataset.prices.split(' ').map(Number).some(overLimit);
  const text = over ? 'This would go past your ' + limitText(atlasKey.week.limit) + ' weekly Atlas limit (' + cents(weekSpent()) + ' used). Atlas will likely refuse it.' : weekWords();
  line.hidden = !text;
  if (line.textContent !== text) line.textContent = text;
  line.dataset.over = String(over);
}

// A Make button's label: what it makes, then anyway when it would go past the limit, except Try again,
// which stays.
// Its price goes in data-price, so the line under it can say when it would go past the limit.
function priced(button, price) {
  button.dataset.price = String(price);
  const words = button.querySelector('.label');
  if (words) button.dataset.label = words.textContent;
  sayAnyway(button);
  return button;
}

function sayAnyway(button) {
  const words = button.querySelector('.label');
  if (!words || button.dataset.label === undefined) return;
  const text = overLimit(Number(button.dataset.price)) && button.dataset.label !== 'Try again' ? button.dataset.label + ' anyway' : button.dataset.label;
  if (words.textContent !== text) words.textContent = text;
}

// The week moved, or the limit: every Make button's label and every line near one, where they are.
function refreshSpend() {
  document.querySelectorAll('[data-price]').forEach(sayAnyway);
  document.querySelectorAll('.spend-line[data-prices]').forEach(sayWeek);
  renderStepSpend();
}

// The step bar's sentence ends with the week, quietly, all through the Make view, and elsewhere while a
// storyboard's Make buttons are on screen.
// Past the limit it says the same; the line under the Make says what that means.
function renderStepSpend() {
  const line = document.getElementById('step-spend');
  if (!line) return;
  const making = BOARD && (document.body.dataset.boardView === 'make' || [...document.querySelectorAll('#image-scroll [data-price], #sound-view [data-price], #make-view [data-price]')].some(function visible(button) { return button.checkVisibility(); }));
  const text = making ? weekWords() : '';
  line.hidden = !text;
  if (line.textContent !== text) line.textContent = text;
}

// When the week starts again, in this Mac's time: "Monday 8:00 AM".
function resetsWords() {
  const resets = atlasKey?.week?.resets ? new Date(atlasKey.week.resets) : nextAtlasWeek();
  return resets.toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' });
}

function nextAtlasWeek() {
  const now = new Date();
  const monday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7));
  return new Date(monday + 7 * 24 * 3600 * 1000);
}

// What the Generate row shows. The Connect Atlas Cloud card takes its place when there is no key.
function generateState() {
  if (generating) return 'running';
  if (generateEnd?.kind === 'done' && Date.now() - generateEnd.at < DONE_MS) return 'done';
  const balance = knownBalance();
  const total = generateTotal();
  return balance !== undefined && total !== undefined && balance < total ? 'low' : 'rest';
}

// The total on the button, to the cent; the tooltip has it to a tenth of a cent.
function cents(amount) {
  return '$' + (Math.round(amount * 100) / 100).toFixed(2);
}

function exactCost(amount) {
  return '$' + (Math.round(amount * 1000) / 1000).toFixed(3);
}

// About how many seconds a model takes for an image: the time it took before on average, 30 s when it
// has none.
function pictureSeconds(model) {
  const took = results.filter(function isModel(result) { return result.model === model.id && result.seconds > 0; }).map(function seconds(result) { return result.seconds; });
  return took.length ? took.reduce(function add(sum, seconds) { return sum + seconds; }, 0) / took.length : 30;
}

// How far a run has got, for the track under its label: it fills towards the time this model took
// before, and slows as it nears the end, as no step says how long is left.
function runProgress(job) {
  return 0.95 * (1 - Math.exp(-(Date.now() - job.started) / 1000 / pictureSeconds(job.model)));
}

function renderGenerate() {
  if (!GENERATED) return;
  const state = generateState();
  const model = modelChoice(pickedModel);
  const count = imageCount();
  const total = generateTotal();
  const images = count + (count === 1 ? ' image' : ' images');
  const elapsed = generating ? Math.round((Date.now() - generating.started) / 1000) : 0;
  const button = document.getElementById('generate-button');
  document.getElementById('generate').dataset.state = state;
  button.disabled = state === 'running' || state === 'low';
  document.getElementById('generate-label').textContent = state === 'running' ? 'Generating… ' + elapsed + ' s' : { done: 'Added', low: 'Not enough balance', rest: count === 1 ? 'Generate' : 'Generate ' + count }[state];
  document.getElementById('generate-price').textContent = state === 'rest' && total !== undefined ? '· ' + cents(total) : '';
  button.title = state === 'running' ? generating.text + '. Cancel or Esc stops it'
    : state === 'low' ? 'Your Atlas Cloud balance is ' + balanceText(atlasKey.balance) + ', and ' + images + ' with ' + model.name + ' cost about ' + exactCost(total)
      : state === 'done' ? ''
        : images + ' with ' + model.name + (total === undefined ? '' : ', about ' + exactCost(total) + ' on Atlas Cloud') + '. ' + (studioKnown() ? 'Sends the clean PNG and the prompt through the studio on ' + studioPlace() : 'The studio isn\'t set up on this Mac, so Generate copies a message for your agent') + ', key I';
  document.getElementById('generate-fill').style.width = state === 'running' ? (100 * runProgress(generating)).toFixed(1) + '%' : '0';
  document.getElementById('generate-cancel').hidden = state !== 'running';
  document.getElementById('generate-topup').hidden = state !== 'low';
  modelTrigger.disabled = Boolean(generating);
  countTrigger.disabled = Boolean(generating);
  document.getElementById('count-value').textContent = String(count);
  countTrigger.setAttribute('aria-label', 'How many images: ' + count);
  const each = model.prices[currentLabel()];
  for (const row of countMenu.querySelectorAll('button')) row.querySelector('.detail').textContent = each === undefined ? '' : cents(each * Number(row.dataset.count));
  const failed = !generating && generateEnd?.kind === 'error' ? generateEnd : null;
  document.getElementById('generate-error').hidden = !failed || Boolean(BOARD);
  document.getElementById('generate-error-text').textContent = failed?.summary ?? '';
  document.getElementById('generate-details').textContent = failed?.text ?? '';
  document.getElementById('generate-details').hidden = !failed?.open;
  document.getElementById('generate-details-button').setAttribute('aria-expanded', String(Boolean(failed?.open)));
  // The storyboard's line: the steps while it runs, then how it ended, until the next.
  const status = document.getElementById('generate-status');
  const line = !BOARD ? null : generating ? { text: generating.text + ', ' + elapsed + ' s', state: 'running' } : generateEnd ? { text: generateEnd.text, state: generateEnd.kind === 'done' ? 'done' : 'error' } : null;
  status.hidden = !line;
  if (!line) return;
  status.dataset.state = line.state;
  document.getElementById('generate-text').textContent = line.text;
}

// Plain words for what failed, by what the message says; {model} is the model's name and {thing} what
// it makes. Details shows the message itself.
const FAILURES = [
  [/^the studio answered (?:404|400)\b/i, 'The studio on {place} is older than this page, so it can\'t make the {thing}. Ask your agent to restart it: serve.mjs start.'],
  [/^the studio answered/i, 'The studio on {place} stopped with an error.'],
  [/temporary folder/i, 'This lab is in a temporary folder, so the studio won\'t spend Atlas money on it. Make it in a lab inside a project folder.'],
  [/weekly quota|quota reached|weekly limit is used up/i, 'Your Atlas key\'s weekly limit is used up. It resets {resets}.'],
  [/\b402\b|insufficient balance|not enough balance/i, 'Out of Atlas credit. Top up on Atlas Cloud, then try again.'],
  [/\b401\b|invalid token|check the api key/i, 'Atlas Cloud didn\'t accept the key.'],
  [/\b429\b|too many requests/i, 'Atlas Cloud is busy. Try again in a minute.'],
  [/disallowed|sensitive|safety|moderation|policy/i, '{model} refused the prompt.'],
  [/did not finish in/i, '{model} took too long.'],
  [/ failed: /, '{model} couldn\'t make the {thing}.'],
  [/could not reach|could not download|fetch failed|timed? ?out|ECONN|ENOTFOUND|EAI_AGAIN|socket|\b5\d\d\b/i, 'Atlas Cloud didn\'t answer.'],
  [/no image|no video|no audio/i, 'No {thing} came back.'],
];

function failureWords(text, model, { thing = 'image', otherwise = 'Generate stopped with an error.' } = {}) {
  const found = FAILURES.find(function matches(failure) { return failure[0].test(text); });
  return (found ? found[1] : otherwise).replace('{model}', model.name).replace('{thing}', thing).replace('{place}', studioPlace()).replace('{resets}', resetsWords());
}

// Plain words for how a job in the studio ended without what it was for, as runInStudio says: the
// studio out of reach, older than the page or stopped mid-job, no key, or the script's own error.
function troubleWords(ended, model, { thing, otherwise }) {
  if (ended.trouble === 'none') return 'The studio isn\'t set up on this Mac, so the message for your agent is copied. Ask it to start the studio: serve.mjs start.';
  if (ended.trouble === 'unreachable') return 'Couldn\'t reach the studio on ' + studioPlace() + '. ' + (studioPlace() === 'this Mac' ? 'Ask your agent to start it: serve.mjs start.' : 'Check that your Mac is on and awake.');
  if (ended.trouble === 'stopped') return 'Stopped: the studio on ' + studioPlace() + ' restarted before this finished.';
  if (ended.trouble === 'noKey') return 'The Atlas key isn\'t set. Connect Atlas Cloud, then try again.';
  return failureWords(ended.text ?? '', model, { thing, otherwise });
}

// A message as Details shows it, without anything shaped like a key, as atlas.mjs's scrubKeys has it:
// what follows Bearer or apikey-, and runs of 24 or more letters, digits, - and _ with both in them.
function keyFree(text) {
  return String(text).replace(/\bBearer\s+\S+/gi, 'Bearer …').replace(/apikey-\S*/gi, 'apikey-…').replace(/[\w-]{24,}/g, function scrub(run) { return /\d/.test(run) && /[a-z]/i.test(run) ? '…' : run; });
}

// The Generate section is on screen: else an error also shows as a toast.
function generateShown() {
  return document.getElementById('generate').checkVisibility({ visibilityProperty: true });
}

// What Generate copies when no studio is set up: what to generate, then how the agent does it.
function generateMessage(label, model, count) {
  const { name, screen } = splitLabel(label);
  const sized = screen === 'Default' ? '' : ' --screen ' + screen;
  return [
    'Generate ' + variantName(name) + (screen === 'Default' ? '' : ', screen ' + screen + ',') + ' in ' + roundLabel(HERE).toLowerCase() + ' with ' + model.name,
    '',
    WORDS.folder + ': ' + FOLDER,
    'Round: ' + ROUND + ' (' + FOLDER + '/' + HERE + ')',
    'Image: ' + label + ', ' + shapeOf(sizeOf(label, 'image')),
    'Model: ' + model.id + ', ' + count + (count === 1 ? ' image' : ' images'),
    '',
    'Next: use the blockout skill. Run generate.mjs ' + FOLDER + ' --round ' + ROUND + ' --variant ' + name + sized + ' --model ' + model.id + ' --count ' + count + ', then build ' + ROUND + ' again so the studio shows the images.',
  ].join('\n') + '\n';
}

async function copyGenerate(label, model, count) {
  await copyOut(generateMessage(label, model, count), 'The studio isn\'t set up on this Mac, so Generate can\'t run here. The message to generate ' + variantName(splitLabel(label).name) + ' with ' + model.name + ' is copied: paste it in your agent\'s chat.');
}

// Key I, the button or Retry: sends the image on screen to the picked model, count times, and shows
// each image as it comes back. Cancel or Esc stops it. The blockout stays when it fails. A storyboard
// makes its pictures as jobs of the Make tab, side by side with its other jobs.
async function generateImage() {
  if (BOARD) {
    makePicture(currentLabel());
    return;
  }
  if (!GENERATED || generating) return;
  const label = currentLabel();
  if (!label) return;
  // At Text and logo, the picture's fold opens to show Generate at work.
  if (document.body.dataset.textLayer === 'true') setPictureOpen(true);
  if (atlasCardShown()) {
    focusAtlasCard();
    return;
  }
  const model = modelChoice(pickedModel);
  const count = imageCount();
  if (generateState() === 'low') {
    showToast('Not enough balance: Atlas Cloud has ' + balanceText(atlasKey.balance) + ', and this costs about ' + exactCost(generateTotal()) + '.');
    return;
  }
  if (!studioKnown()) {
    await copyGenerate(label, model, count);
    return;
  }
  const controller = new AbortController();
  setModelMenu(false, false);
  setGenerateMenu(countMenu, false, false);
  clearTimeout(doneTimer);
  freshResults.clear();
  generating = { label, model, count, controller, started: Date.now(), text: 'Starting', timer: setInterval(renderGenerate, 1000) };
  generateEnd = null;
  renderGenerate();
  const added = [];
  const ended = await runInStudio('/generate', { round: ROUND, label, model: model.id, count }, {
    signal: controller.signal,
    onEvent: function onGenerateEvent(event) {
      if (event.type === 'status') generating.text = event.text;
      if (event.type !== 'result') return;
      results.unshift(event.result);
      added.push(event.result);
      freshResults.add(event.result.file);
      if (currentLabel() === event.result.label && !editor && !promptEditor) setResultOnCanvas(event.result);
      else renderResults();
      syncView();
    },
  });
  clearInterval(generating.timer);
  generating = null;
  if (ended?.trouble === 'noKey') {
    renderGenerate();
    setAtlasKey({ key: 'none' });
    focusAtlasCard();
  }
  else {
    const failed = ended && ended.trouble !== 'cancelled' ? ended : !added.length && !ended ? { trouble: 'error', text: 'The studio ended with no image.' } : null;
    generateEnd = ended?.trouble === 'cancelled' ? { kind: 'cancelled', text: 'Cancelled.' + (added.length ? ' Kept ' + added.length + ' that came back first.' : '') }
      : failed ? { kind: 'error', label, text: keyFree(failed.text ?? troubleWords(failed, model, {})), summary: troubleWords(failed, model, {}), open: false }
        : { kind: 'done', text: 'Generated ' + added.length + (added.length === 1 ? ' image' : ' images') + ' with ' + model.name + ' in ' + added[added.length - 1].seconds + ' s.', at: Date.now() };
    if (generateEnd.kind === 'done') showAdded(added[added.length - 1]);
    else freshResults.clear();
    renderGenerate();
    if (generateEnd.kind === 'cancelled') showToast(generateEnd.text);
    else if (generateEnd.kind === 'error' && !generateShown()) showToast('Generate: ' + generateEnd.summary);
    // What it cost comes off the balance, and a refusal may say the balance is low.
    checkAtlas();
  }
  followPendingRound();
}

// Done: Added on the button for DONE_MS, and the newest image's thumbnail, ringed once, scrolled into
// the panel's view.
function showAdded(newest) {
  if (!BOARD) document.querySelector('#results .result-thumb[data-file="' + CSS.escape(newest.file) + '"]')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  doneTimer = setTimeout(function endAdded() {
    freshResults.clear();
    for (const thumb of document.querySelectorAll('.result-thumb[data-fresh]')) delete thumb.dataset.fresh;
    renderGenerate();
  }, DONE_MS);
}

// Connect Atlas Cloud, in a blockout round's Generate and a storyboard's Make tab. Once the page knows
// the studio server, it asks whether there is a key: with none, or one Atlas Cloud refuses, the card
// stands in for the Generate row; with one, Generate's ⋯ menu has the balance, Change key and Remove
// key, and in a storyboard a quiet line above its steps reads « Atlas Cloud · $22.83 left », with the
// same menu behind ⋮ and no balance in it. A key pasted into the card goes to the studio server alone,
// in a POST body, which checks it with Atlas Cloud and saves it in the Keychain; then the field is
// emptied. With no studio set up the card says how to start it.

// Whether this page may save, change and remove the key: from its file, through the studio server's
// file route, or served on the Mac at 127.0.0.1, as the server's inbox.js says. Served to a phone, never.
function keyFromHere() {
  return !SERVED || inbox?.mac === true;
}

function atlasConnected() {
  return atlasKey?.key === 'saved' || atlasKey?.key === 'env';
}

function atlasCardShown() {
  return Boolean(atlasKey) && (!atlasConnected() || atlasChanging);
}

function setAtlasKey(answer) {
  atlasKey = answer;
  if (answer?.week) weekRead = Date.now();
  atlasChanging = false;
  atlasLimitOpen = false;
  atlasConfirm = false;
  atlasMessage = '';
  renderAtlas();
}

// A balance as Atlas Cloud gives it, in its currency: $22.83 for US dollars.
function balanceText(balance) {
  return balance.currency.toLowerCase() === 'usd' ? '$' + balance.amount.toFixed(2) : balance.amount.toFixed(2) + ' ' + balance.currency.toUpperCase();
}

function renderAtlas() {
  refreshSpend();
  if (!GENERATED) return;
  renderGenerate();
  const connected = atlasConnected();
  const card = atlasCardShown();
  const confirm = connected && atlasConfirm;
  // A storyboard's weekly limit, for the line near each Make, is set on the Mac, as the key is.
  const limitHere = Boolean(BOARD) && connected && keyFromHere() && studioKnown();
  const limit = limitHere && atlasLimitOpen && !confirm;
  const connectedLine = Boolean(BOARD) && connected && !atlasChanging && !atlasConfirm && !limit;
  atlasBox.hidden = !card && !confirm && !connectedLine && !limit;
  document.getElementById('generate').dataset.atlas = card ? 'connect' : 'ready';
  document.getElementById('atlas-card').hidden = !card;
  // Served to a phone, the key is saved on the Mac alone.
  document.getElementById('atlas-form').hidden = !studioKnown() || !keyFromHere();
  document.getElementById('atlas-offline').hidden = studioKnown() && keyFromHere();
  document.getElementById('atlas-cancel').hidden = !atlasChanging;
  document.getElementById('atlas-save').disabled = Boolean(atlasBusy);
  const refused = atlasKey?.key === 'refused' && !atlasChanging ? 'Atlas Cloud didn\'t accept the saved key …' + atlasKey.ending + '. Paste a new one.' : '';
  const message = atlasBusy === 'checking' ? 'Checking the key…' : atlasMessage || refused;
  const line = document.getElementById('atlas-message');
  line.hidden = !message;
  line.textContent = message;
  line.dataset.state = atlasBusy === 'checking' ? 'checking' : 'problem';
  atlasField.setAttribute('aria-invalid', String(Boolean(atlasMessage) && !atlasBusy));
  document.getElementById('atlas-line').hidden = !connectedLine;
  document.getElementById('atlas-confirm').hidden = !confirm;
  document.getElementById('atlas-limit').hidden = !limit;
  document.getElementById('atlas-limit-about').textContent = 'Before a Make that would take this week past it, the studio says so. Atlas Cloud\'s week starts again ' + resetsWords() + '.';
  const limitLine = document.getElementById('atlas-limit-message');
  limitLine.hidden = !atlasLimitMessage;
  limitLine.textContent = atlasLimitMessage;
  atlasLimitField.setAttribute('aria-invalid', String(Boolean(atlasLimitMessage)));
  document.getElementById('atlas-limit-save').disabled = atlasBusy === 'limit';
  const fromEnv = atlasKey?.key === 'env';
  // Served to a phone, the key is changed or removed on the Mac alone. A storyboard's line shows the
  // balance itself.
  const manage = !fromEnv && keyFromHere();
  const balanceRow = Boolean(atlasKey?.balance) && !BOARD;
  atlasMore.hidden = !connected || !(balanceRow || fromEnv || manage || limitHere);
  if (atlasMore.hidden) setGenerateMenu(atlasMenu, false, false);
  if (!connected) return;
  const where = 'Key …' + atlasKey.ending + (fromEnv ? ', from the ATLASCLOUD_API_KEY environment variable' : ', in your Mac\'s Keychain');
  atlasMore.title = 'Atlas Cloud account. ' + where;
  document.getElementById('atlas-balance').hidden = !balanceRow;
  document.getElementById('atlas-balance').textContent = atlasKey.balance ? 'Balance ' + balanceText(atlasKey.balance) : '';
  document.getElementById('atlas-menu-env').hidden = !fromEnv;
  document.getElementById('atlas-menu-limit').hidden = !limitHere;
  document.getElementById('atlas-menu-limit-value').textContent = atlasKey.week?.limit ? limitText(atlasKey.week.limit) : 'None';
  document.getElementById('atlas-menu-change').hidden = !manage;
  document.getElementById('atlas-menu-remove').hidden = !manage;
  document.getElementById('atlas-menu-remove').disabled = Boolean(atlasBusy);
  document.getElementById('atlas-status').textContent = 'Atlas Cloud · ' + (atlasKey.balance ? balanceText(atlasKey.balance) + ' left' : 'connected');
  document.getElementById('atlas-line').title = where;
  document.getElementById('atlas-confirm-text').textContent = 'Remove the key …' + atlasKey.ending + ' from your Keychain? Generate stops until you connect again.';
  document.getElementById('atlas-confirm-remove').disabled = Boolean(atlasBusy);
}

// Key I, or a Generate that found no key: the card, with focus in its field when the studio can save.
function focusAtlasCard() {
  // In Sound & voice the card is in the view itself.
  if (document.body.dataset.boardView !== 'sound' && !imagePanelShown()) setImagePanel(true, true);
  if (studioKnown() && keyFromHere()) atlasField.focus();
  showToast(!keyFromHere() ? 'Connect Atlas Cloud first: save the key on your Mac.' : studioKnown() ? 'Connect Atlas Cloud first: paste your API key.' : 'Connect Atlas Cloud first. The studio isn\'t set up on this Mac: ask your agent to start it.');
}

// ---- The studio on this Mac. Every Make, Generate and Atlas Cloud key goes to the studio server,
// serve.mjs, never to an agent's helper, so a press works whether or not an agent waits for notes.
// Served, it is the server of the page; from a file, the server's file route, with this lab's key from
// studio.js. A press shows Starting at once, and says why in plain words when the studio does not
// answer within STUDIO_ANSWER_MS, or stops before the job ends.
const STUDIO_ANSWER_MS = 6000;

// Whether this page knows where the studio is: served, always; from a file, once studio.js names it.
function studioKnown() {
  return SERVED || Boolean(studioServer);
}

function studioUrl(path) {
  return SERVED ? 'api' + path : 'http://127.0.0.1:' + studioServer.port + '/file/' + encodeURIComponent(studioServer.lab) + path + '?key=' + encodeURIComponent(studioServer.key);
}

function studioFetch(path, init) {
  return studioKnown() ? fetch(studioUrl(path), init) : Promise.reject(new Error('The studio isn\'t set up on this Mac.'));
}

// Where the studio runs, as a sentence says it: this Mac, or from a phone, your Mac.
function studioPlace() {
  return SERVED && inbox?.mac === false ? 'your Mac' : 'this Mac';
}

// Runs a job in the studio: posts body to path, calls onStarted once the studio took it and onEvent
// with each line the script sends, as it comes. Resolves to null when the script ran to its end, else
// to { trouble, text }: cancelled, the signal's; none, no studio this page knows of; unreachable, no
// answer within STUDIO_ANSWER_MS; stopped, the studio went away mid-job; noKey; or error, with what the
// studio or the script said. Nothing here tries again by itself, so a job is never paid for twice.
async function runInStudio(path, body, { signal, onStarted, onEvent }) {
  if (!studioKnown()) return { trouble: 'none' };
  const asking = new AbortController();
  const timer = setTimeout(function noAnswer() { asking.abort(); }, STUDIO_ANSWER_MS);
  const cancel = function cancel() { asking.abort(); };
  signal.addEventListener('abort', cancel);
  let started = false;
  let ended = null;
  try {
    const response = await fetch(studioUrl(path), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body), signal: asking.signal });
    clearTimeout(timer);
    started = true;
    if (!response.ok || !response.body) return { trouble: 'error', text: 'The studio answered ' + response.status + ' ' + (await response.text().catch(function noText() { return ''; })) };
    onStarted?.();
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
        if (event.type === 'error') ended = { trouble: event.noKey ? 'noKey' : event.stopped ? 'stopped' : 'error', text: event.text };
        onEvent(event);
      }
    }
    return ended;
  }
  catch (error) {
    if (signal.aborted) return { trouble: 'cancelled' };
    return ended ?? { trouble: started ? 'stopped' : 'unreachable', text: String(error?.message || error) };
  }
  finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

// A call to the helper failed. Served, the server is always there, and the next poll says how it is.
// From a file one failed call does not drop it: it is asked again after each of HELPER_RETRY_MS, about
// 10 s in all, and let go only when none answers. Its token is kept in lostHelper, so while inbox.js
// still names it, it is asked again every HELPER_RECHECK_MS and taken back once it answers.
function dropHelper(gone) {
  if (inbox !== gone || helperDoubt === gone) return;
  if (SERVED) {
    setHelper(null);
    return;
  }
  helperDoubt = gone;
  renderSendButtons();
  askHelperAgain(gone);
}

async function askHelperAgain(gone) {
  for (const wait of HELPER_RETRY_MS) {
    await new Promise(function later(done) { setTimeout(done, wait); });
    if (inbox !== gone) break;
    if (await helperAnswers(gone)) {
      helperDoubt = null;
      renderSendButtons();
      renderGenerate();
      return;
    }
  }
  if (helperDoubt === gone) helperDoubt = null;
  if (inbox !== gone) return;
  lostHelper = { token: gone.token, at: Date.now() };
  setHelper(null);
  checkStudio();
}

// Whether inbox.mjs still listens: any answer counts, as an older one has no /ping.
async function helperAnswers(helper) {
  const controller = new AbortController();
  const timer = setTimeout(function giveUp() { controller.abort(); }, 2000);
  try {
    await fetch('http://127.0.0.1:' + helper.port + '/ping?token=' + encodeURIComponent(helper.token), { signal: controller.signal });
    return true;
  }
  catch {
    return false;
  }
  finally {
    clearTimeout(timer);
  }
}

// A new helper, or none: what the page offers follows it.
function setHelper(helper) {
  inbox = helper;
  renderSendButtons();
  renderGenerate();
  renderAtlas();
  if (SERVED && inbox && GENERATED) checkAtlas();
  fit();
}

// A helper let go that inbox.js still names is asked again now and then, and taken back once it answers.
async function askLostHelper(info) {
  lostHelper.at = Date.now();
  if (!await helperAnswers(info) || lostHelper?.token !== info.token) return;
  lostHelper = null;
  setHelper(info);
}

// A POST to the studio with a JSON body; its JSON answer, or null when the studio does not answer. A key
// goes in the body, never in the URL.
async function askStudioJson(path, body) {
  let response;
  try {
    response = await studioFetch(path, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body ?? {}) });
  }
  catch {
    return null;
  }
  const text = await response.text().catch(function noText() { return ''; });
  try { return JSON.parse(text); }
  catch { return { error: 'The studio answered ' + response.status + ' ' + text }; }
}

// The same key again, as after a Generate, keeps what the panel shows and takes the new balance.
async function checkAtlas() {
  const answer = await askStudioJson('/atlas/status');
  if (!answer?.key) renderAtlas();
  else if (answer.key === atlasKey?.key && answer.ending === atlasKey?.ending) {
    atlasKey = answer;
    if (answer.week) weekRead = Date.now();
    renderAtlas();
  }
  else setAtlasKey(answer);
}

// The page lets go of a typed key: the field is emptied and hidden again.
function forgetTypedKey() {
  atlasField.value = '';
  setKeyShown(false);
}

function setKeyShown(shown) {
  atlasField.type = shown ? 'text' : 'password';
  atlasEye.setAttribute('aria-pressed', String(shown));
  atlasEye.setAttribute('aria-label', shown ? 'Hide the key' : 'Show the key');
  atlasEye.title = shown ? 'Hide the key' : 'Show the key';
}

// Save key or Enter: the studio checks the key with Atlas Cloud and saves it in the Keychain. A key
// Atlas Cloud refuses stays in the field to fix, and nothing is saved.
async function saveAtlasKey() {
  if (atlasBusy || !studioKnown() || !keyFromHere()) return;
  if (!atlasField.value.trim()) {
    atlasMessage = 'Paste your Atlas Cloud API key first.';
    renderAtlas();
    atlasField.focus();
    return;
  }
  atlasBusy = 'checking';
  atlasMessage = '';
  renderAtlas();
  const answer = await askStudioJson('/atlas/key', { key: atlasField.value });
  atlasBusy = '';
  if (answer?.key) {
    forgetTypedKey();
    setAtlasKey(answer);
    showToast('Atlas Cloud connected. The key is in your Mac\'s Keychain.');
    return;
  }
  atlasMessage = !answer ? '' : answer.refused ? 'Atlas Cloud didn\'t accept this key. Check it and try again.' : answer.error;
  renderAtlas();
  if (studioKnown()) atlasField.focus();
}

function changeAtlasKey() {
  atlasChanging = true;
  atlasMessage = '';
  renderAtlas();
  atlasField.focus();
}

function cancelAtlasChange() {
  forgetTypedKey();
  atlasChanging = false;
  atlasMessage = '';
  renderAtlas();
  atlasMore.focus();
}

// Remove asks first, in the panel, then deletes the Keychain item, and the card comes back.
function setAtlasConfirm(open) {
  atlasConfirm = open;
  renderAtlas();
  (open ? document.getElementById('atlas-confirm-cancel') : atlasMore).focus();
}

// The weekly limit, in the panel as Remove asks: the amount in US dollars, or No limit.
function setAtlasLimitOpen(open) {
  atlasLimitOpen = open;
  atlasLimitMessage = '';
  if (open) atlasLimitField.value = atlasKey?.week?.limit ? String(atlasKey.week.limit) : '';
  renderAtlas();
  (open ? atlasLimitField : atlasMore).focus();
}

async function saveAtlasLimit(limit) {
  if (atlasBusy || !keyFromHere()) return;
  if (limit !== null && !(limit > 0 && limit <= 100000)) {
    atlasLimitMessage = 'Type an amount in US dollars, such as 10.';
    renderAtlas();
    atlasLimitField.focus();
    return;
  }
  atlasBusy = 'limit';
  renderAtlas();
  const answer = await askStudioJson('/atlas/limit', { limit });
  atlasBusy = '';
  if (answer?.week) {
    setAtlasKey({ ...atlasKey, week: answer.week });
    showToast(answer.week?.limit ? 'Weekly limit set to ' + limitText(answer.week.limit) + '.' : 'No weekly limit. The studio still shows what this week has cost.');
    atlasMore.focus();
    return;
  }
  atlasLimitMessage = answer?.error ?? 'Couldn\'t reach the studio on this Mac, so the limit stays. Ask your agent to start it: serve.mjs start.';
  renderAtlas();
  atlasLimitField.focus();
}

function typedLimit() {
  const typed = atlasLimitField.value.replace(/[$,\s]/g, '');
  return typed ? Number(typed) : null;
}

async function removeAtlasKey() {
  if (atlasBusy || !keyFromHere()) return;
  atlasBusy = 'removing';
  renderAtlas();
  const answer = await askStudioJson('/atlas/remove');
  atlasBusy = '';
  if (answer?.key) {
    setAtlasKey(answer);
    showToast(atlasKey.key === 'none' ? 'Removed the Atlas Cloud key from your Keychain.' : 'Removed the Keychain item. ATLASCLOUD_API_KEY still holds a key.');
    if (atlasCardShown() && studioKnown()) atlasField.focus();
    return;
  }
  atlasConfirm = false;
  renderAtlas();
  showToast(answer ? 'Could not remove the key: ' + answer.error : 'Couldn\'t reach the studio on this Mac, so the key stays. Ask your agent to start it: serve.mjs start.');
}

function loadNotes(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Array.isArray(saved.pins)) return saved;
  }
  catch {}
  return { general: null, pins: [] };
}

function saveNotes() {
  try { localStorage.setItem(NOTES_KEY, JSON.stringify(notes)); }
  catch { showToast('This browser does not keep notes for this file. Copy them before you close the tab.'); }
  renderNotes();
}

function setAnnotating(on) {
  // On a phone the canvas shows while annotating, so a tap can land on it.
  if (on && phoneLayout()) setSheet(null);
  annotating = on;
  document.body.dataset.annotate = String(on);
  annotateButton.setAttribute('aria-pressed', String(on));
  try { frame.contentDocument.documentElement.toggleAttribute('data-design-annotate', on); }
  catch {}
  if (!on) {
    hovered = null;
    closeNote(true);
  }
  // A note goes on one screen: annotating ends a compare with now.
  if (on && IMPROVE && comparing) setComparing(false);
  renderNotes();
  saveState();
  document.dispatchEvent(new CustomEvent('studio:annotate'));
}

function pinNumber(pin) {
  const index = notes.pins.indexOf(pin);
  return PIN_BASE + (index < 0 ? notes.pins.length + 1 : index + 1);
}

// A moment in a video as 01:05.5, for a note pinned to it: the viewer writes these notes too, before
// board.js runs.
function videoTime(seconds) {
  const tenths = Math.round(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const rest = (tenths - minutes * 600) / 10;
  return String(minutes).padStart(2, '0') + ':' + String(Math.floor(rest)).padStart(2, '0') + (tenths % 10 ? '.' + (tenths % 10) : '');
}

function where(pin) {
  const { name, screen } = splitLabel(pin.label);
  const shot = BOARD?.shots[pin.label];
  const place = shot ? 'Shot ' + shot.n + ' ' + (shot.beat || screen) : screen === 'Default' ? '' : screen;
  return [name, place, CANVAS ? '' : DEVICE_NAMES[pin.device], pin.layer === 'text' ? 'With text' : pin.result ? resultName(pin.result) : '', pin.at === undefined ? '' : 'at ' + videoTime(pin.at)].filter(Boolean).join(' · ');
}

function describeTarget(target) {
  if (!target) return '';
  if (target.region && target.page) return 'data-region="' + target.region + '"' + (target.text ? ', saying "' + target.text + '"' : '');
  if (target.region) return '#' + target.region + ', labelled "' + target.text + '"';
  return target.tag + (target.text ? ' "' + target.text + '"' : '') + (target.near ? ', nearest ' + target.near : '');
}

function clip(text, length) {
  const flat = String(text || '').trim().replace(/\s+/g, ' ');
  return flat.length > length ? flat.slice(0, length - 1) + '…' : flat;
}

// The app's mount point (#app, #root, #__nuxt) names the whole app, so it is never a note's element.
function isMountPoint(node) {
  return node.parentElement?.tagName === 'BODY';
}

// What a click or hover in annotate mode selects: an icon counts as its button and inline text as its
// block, so a note lands on a component or a container.
function pickable(element) {
  if (CANVAS) return element.closest(REGION);
  let node = element;
  while (node && node.namespaceURI !== XHTML) node = node.parentElement;
  const isInline = function isInline(candidate) {
    return !/^(A|BUTTON|IMG|INPUT|LABEL|SELECT|TEXTAREA)$/.test(candidate.tagName) && /^(inline|contents)$/.test(candidate.ownerDocument.defaultView.getComputedStyle(candidate).display);
  };
  while (node && node.tagName !== 'BODY' && isInline(node) && !isMountPoint(node.parentElement)) node = node.parentElement;
  return node && node.tagName !== 'HTML' && node.tagName !== 'BODY' && !isMountPoint(node) ? node : null;
}

// The element and up to 4 containers above it, outermost first.
function containersOf(element) {
  const chain = [];
  if (CANVAS) {
    for (let node = element; node && chain.length < 5; node = node.parentElement?.closest(REGION)) chain.unshift(node);
    return chain;
  }
  for (let node = element; node && node.tagName !== 'BODY' && !isMountPoint(node) && chain.length < 5; node = node.parentElement) chain.unshift(node);
  return chain;
}

function shortName(element) {
  if (CANVAS) return regionName(element);
  const classes = (element.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return element.tagName.toLowerCase() + (element.id ? '#' + element.id : classes.map(function dot(name) { return '.' + name; }).join(''));
}

// A region's name: a <g>'s id, a Design's data-region.
function regionName(element) {
  return DESIGN ? element.dataset.region : element.id;
}

// A selector that finds the same element after a scroll, a re-render or a reload.
function selectorOf(element) {
  if (DESIGN && element.dataset?.region) return '[data-region="' + CSS.escape(element.dataset.region) + '"]';
  const parts = [];
  for (let node = element; node.tagName !== 'BODY'; node = node.parentElement) {
    if (node.id) return ['#' + CSS.escape(node.id), ...parts].join(' > ');
    const twins = [...node.parentElement.children].filter(function isTwin(child) { return child.tagName === node.tagName; });
    parts.unshift(node.tagName.toLowerCase() + (twins.length > 1 ? ':nth-of-type(' + (twins.indexOf(node) + 1) + ')' : ''));
  }
  return ['body', ...parts].join(' > ');
}

function boxOf(element) {
  const rect = CANVAS ? regionRect(element) : element.getBoundingClientRect();
  const [width, height] = viewSize();
  const percent = function percent(value, total) { return Math.round(value / total * 1000) / 10; };
  return { x: percent(rect.left, width), y: percent(rect.top, height), w: percent(rect.width, width), h: percent(rect.height, height) };
}

// What a note is on, so an agent can find it in the variant's source: the tag, its visible text, the
// nearest id or data attribute (else classes), and the containers it sits in.
function describeElement(element) {
  if (CANVAS) {
    const chain = containersOf(element);
    return { tag: DESIGN ? element.localName : 'g', region: regionName(element), text: clip(regionLabel(element), 80), path: chain.length > 1 ? chain.map(shortName).join(' > ') : '', ...(DESIGN ? { page: true } : {}) };
  }
  const text = element.innerText || element.getAttribute('aria-label') || element.getAttribute('placeholder') || element.getAttribute('alt') || element.getAttribute('title') || '';
  return { tag: element.tagName.toLowerCase(), text: clip(text, 60), near: nearestHook(element), path: containersOf(element).map(shortName).join(' > ') };
}

// The box round a region's shapes and the regions inside it, without its own label: a small region's
// label can sit beside it, and the box should hug the region.
function regionRect(group) {
  if (DESIGN) return group.getBoundingClientRect();
  const rects = [...group.children].filter(function isShape(child) { return child.localName !== 'text'; }).map(function rectOf(child) { return child.getBoundingClientRect(); });
  if (!rects.length) return group.getBoundingClientRect();
  const left = Math.min(...rects.map(function leftOf(rect) { return rect.left; }));
  const top = Math.min(...rects.map(function topOf(rect) { return rect.top; }));
  const right = Math.max(...rects.map(function rightOf(rect) { return rect.right; }));
  const bottom = Math.max(...rects.map(function bottomOf(rect) { return rect.bottom; }));
  return { left, top, width: right - left, height: bottom - top };
}

// A region's label: the text of its own <text> elements, not of the regions inside it.
function regionLabel(group) {
  if (DESIGN) return group.innerText;
  return [...group.children].filter(function isText(child) { return child.localName === 'text'; }).map(function textOf(child) { return child.textContent; }).join(' ');
}

function nearestHook(element) {
  const ancestors = containersOf(element).reverse();
  for (const node of ancestors) {
    if (node.id) return '#' + node.id;
    const data = [...node.attributes].find(function isHook(attribute) { return attribute.name.startsWith('data-') && !attribute.name.startsWith('data-v-'); });
    if (data) return '[' + data.name + (data.value ? '="' + clip(data.value, 40) + '"' : '') + ']';
  }
  for (const node of ancestors) {
    const classes = (node.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean).slice(0, 3);
    if (classes.length) return node.tagName.toLowerCase() + '.' + classes.join('.');
  }
  return '';
}

function aim(element) {
  return { whole: false, ...boxOf(element), selector: selectorOf(element), target: describeElement(element) };
}

// What the note box offers to select instead: the whole screen, then the element's containers.
function chainOf(element) {
  return element ? [WHOLE_SCREEN, ...containersOf(element)] : [];
}

function liveElement(pin) {
  try { return pin.selector ? frame.contentDocument.querySelector(pin.selector) : null; }
  catch { return null; }
}

// A new note on an element, or on a bare spot (x, y as fractions of the frame) when there is none.
function selectElement(element, x, y) {
  if (!currentLabel()) return;
  if (!element && CANVAS) {
    noteScreen();
    return;
  }
  closeNote(true);
  const percent = function percent(fraction) { return Math.round(fraction * 1000) / 10; };
  const pin = { label: currentLabel(), device: document.body.dataset.device, x: percent(x), y: percent(y), w: 0, h: 0, selector: '', target: null, text: '', sent: false, ...onResult() };
  openNote({ pin: element ? Object.assign(pin, aim(element)) : pin, chain: chainOf(element) });
}

// A new note on the whole screen of this variant, at this device.
function noteScreen() {
  if (!currentLabel()) return;
  closeNote(true);
  openNote({ pin: { label: currentLabel(), device: document.body.dataset.device, ...WHOLE_SCREEN, text: '', sent: false, ...onResult() }, chain: [] });
}

// editor.chain holds what the note box offers, so the user can widen a note to a container or the screen.
function openNote(state) {
  if (phoneLayout()) setSheet(null);
  editor = state;
  const { pin } = state;
  if (pin && !state.chain) {
    state.chain = chainOf(liveElement(pin));
  }
  document.getElementById('note-title').textContent = pin ? 'Note ' + pinNumber(pin) : 'General note';
  document.getElementById('note-where').textContent = pin ? where(pin) : 'Whole round';
  noteText.value = pin ? pin.text : notes.general?.text ?? '';
  // The images are a draft until the note is saved; a sent note keeps its own.
  const kept = pin ?? notes.general;
  Object.assign(state, { images: [...(kept?.images ?? [])], uploading: 0, sent: Boolean(kept?.sent) });
  noteTray.render();
  noteDelete.hidden = pin ? !notes.pins.includes(pin) : !notes.general;
  noteBox.hidden = false;
  showTarget();
  renderPins();
  placeNoteBox();
  noteText.focus();
}

function showTarget() {
  const { pin } = editor;
  const target = document.getElementById('note-target');
  target.textContent = pin?.whole ? WORDS.whole : pin ? describeTarget(pin.target) : '';
  target.hidden = !target.textContent;
  renderNoteHint();
  const chain = editor.chain ?? [];
  const live = pin && liveElement(pin);
  const caption = document.createElement('span');
  caption.className = 'detail';
  caption.textContent = 'Select';
  crumbs.replaceChildren(caption, ...chain.map(function makeCrumb(element) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'crumb';
    button.textContent = element === WHOLE_SCREEN ? WORDS.whole : shortName(element);
    button.setAttribute('aria-pressed', String(element === WHOLE_SCREEN ? Boolean(pin.whole) : element === live));
    button.addEventListener('click', function onCrumb() { retarget(element); });
    return button;
  }));
  crumbs.hidden = chain.length < 2;
  document.dispatchEvent(new CustomEvent('studio:note'));
}

function retarget(element) {
  Object.assign(editor.pin, element === WHOLE_SCREEN ? WHOLE_SCREEN : aim(element));
  if (notes.pins.includes(editor.pin)) {
    editor.pin.sent = false;
    saveNotes();
  }
  showTarget();
  renderPins();
  placeNoteBox();
  noteText.focus();
}

// Opens the note box beside the note's outline: right, else left, below or above it.
function placeNoteBox() {
  if (!editor) return;
  // On a phone it is a sheet at the foot of the screen, as phone.css places it.
  if (phoneLayout()) {
    noteBox.style.left = '';
    noteBox.style.top = '';
    return;
  }
  // A whole-screen note opens beside its pin: its outline is the size of the screen.
  const outline = editor.pin?.whole ? null : boxLayer.querySelector('[data-active="true"]:not([hidden])');
  const active = editor.pin && (outline ?? pinLayer.querySelector('[data-active="true"]'));
  // With no screen in sight, as on a storyboard's Make table, it opens beside Add note.
  const onScreen = function onScreen(rect) { return rect && (rect.width || rect.height) ? rect : null; };
  const anchor = onScreen(active?.getBoundingClientRect()) ?? editor.anchor ?? onScreen(stage.getBoundingClientRect()) ?? annotateButton.getBoundingClientRect();
  const width = noteBox.offsetWidth;
  const height = noteBox.offsetHeight;
  const gap = 10;
  const margin = 8;
  const clampX = function clampX(left) { return Math.max(margin, Math.min(left, innerWidth - width - margin)); };
  const clampY = function clampY(top) { return Math.max(margin, Math.min(top, innerHeight - height - margin)); };
  let spot = [clampX(anchor.right + gap), clampY(anchor.top)];
  if (anchor.right + gap + width <= innerWidth - margin) spot = [anchor.right + gap, clampY(anchor.top)];
  else if (anchor.left - gap - width >= margin) spot = [anchor.left - gap - width, clampY(anchor.top)];
  else if (anchor.bottom + gap + height <= innerHeight - margin) spot = [clampX(anchor.left), anchor.bottom + gap];
  else if (anchor.top - gap - height >= margin) spot = [clampX(anchor.left), anchor.top - gap - height];
  noteBox.style.left = spot[0] + 'px';
  noteBox.style.top = spot[1] + 'px';
}

// Saves what the note box holds. An empty box saves nothing; a changed note is not sent yet.
function commitNote() {
  const images = editor.images ?? [];
  const text = noteWords(noteText.value.trim(), images);
  if (!text) return;
  if (editor.general) {
    if (notes.general?.text !== text || !sameImages(notes.general.images, images)) notes.general = { text, sent: false };
    notes.general.images = images;
    editor.kept = notes.general;
  }
  else {
    if (!notes.pins.includes(editor.pin)) notes.pins.push(editor.pin);
    if (editor.pin.text !== text || !sameImages(editor.pin.images, images)) Object.assign(editor.pin, { text, sent: false });
    editor.pin.images = images;
    editor.kept = editor.pin;
  }
  saveNotes();
  document.dispatchEvent(new CustomEvent('studio:note-saved', { detail: editor.kept }));
}

// Esc and Cancel drop what was typed. Every other way out (a new pin, another tab, a new round) keeps it.
function closeNote(keep) {
  closePromptNote(keep);
  if (!editor) return;
  if (keep) commitNote();
  editor = null;
  // Blur now: a hidden box keeps focus until the next paint and would swallow the next key.
  if (noteBox.contains(document.activeElement)) document.activeElement.blur();
  noteBox.hidden = true;
  renderPins();
  followPendingRound();
  document.dispatchEvent(new CustomEvent('studio:note-closed'));
}

function deleteNote() {
  if (editor.general) notes.general = null;
  else notes.pins = notes.pins.filter(function isOther(pin) { return pin !== editor.pin; });
  closeNote(false);
  saveNotes();
}

function openGeneral(anchorElement) {
  closeNote(true);
  openNote({ general: true, anchor: anchorElement.getBoundingClientRect() });
}

function jumpTo(pin) {
  if (IMPROVE && jumpToNow(pin)) return;
  const groupIndex = groups.findIndex(function hasPin(group) { return group.screens.some(function isPin(screen) { return screen.label === pin.label; }); });
  if (groupIndex < 0) {
    showToast(pin.label + ' is not in this round.');
    return;
  }
  show(groupIndex, groups[groupIndex].screens.findIndex(function isPin(screen) { return screen.label === pin.label; }));
  if (pin.prompt) {
    revealPrompt(pin);
    return;
  }
  setDevice(pin.device);
  if (pin.layer === 'text') {
    if (!textOnCanvas) setTextOnCanvas(true);
  }
  else if (textOnCanvas || (pin.result ?? null) !== (resultOnCanvas?.file ?? null)) setResultOnCanvas(resultByFile(pin.result));
  openNote({ pin });
}

// Draws the notes on this variant, screen and device: an outline round each element and its pin.
function renderPins() {
  const label = currentLabel();
  const device = document.body.dataset.device;
  // A note on a generated image shows on that image, one on its text layer on With text, and a note on
  // the blockout on the blockout.
  const onCanvas = textOnCanvas ? textOnCanvas.result : resultOnCanvas?.file ?? null;
  const layer = textOnCanvas ? 'text' : null;
  // A storyboard's note on motion graphics shows only near its moment, as motion-notes.js says.
  const pins = notes.pins.filter(function isShown(pin) { return !pin.prompt && pin.label === label && pin.device === device && (pin.result ?? null) === onCanvas && (pin.layer ?? null) === layer && (typeof pinShownNow !== 'function' || pinShownNow(pin)); });
  if (editor?.pin && !notes.pins.includes(editor.pin)) pins.push(editor.pin);
  drawn = pins.map(function drawPin(pin) {
    const badge = document.createElement('button');
    badge.type = 'button';
    badge.className = 'pin';
    badge.textContent = pinNumber(pin);
    badge.title = pin.text;
    badge.setAttribute('aria-label', 'Note ' + pinNumber(pin) + (pin.whole ? ', ' + WORDS.whole.toLowerCase() : ''));
    badge.addEventListener('click', function onPin(event) {
      event.stopPropagation();
      if (editor?.pin === pin) return;
      closeNote(true);
      openNote({ pin });
    });
    const outline = document.createElement('div');
    outline.className = 'pin-box';
    for (const node of [badge, outline]) {
      node.dataset.sent = String(pin.sent);
      node.dataset.active = String(editor?.pin === pin);
    }
    return { pin, badge, outline };
  });
  pinLayer.replaceChildren(...drawn.map(function badgeOf(entry) { return entry.badge; }));
  boxLayer.replaceChildren(...drawn.map(function outlineOf(entry) { return entry.outline; }));
  positionPins();
  document.dispatchEvent(new CustomEvent('studio:pins'));
}

// Keeps each outline on its element as the screen scrolls or changes. A note whose element is gone
// stays where it was saved. Whole-screen pins line up along the top edge from the screen's corner, and
// outline the screen only while open.
function positionPins() {
  positionChanges();
  if (IMPROVE) positionImprove();
  let stacked = 0;
  for (const { pin, badge, outline } of drawn) {
    const element = liveElement(pin);
    const place = element ? boxOf(element) : pin;
    const away = place.y > 100 || place.y + place.h < 0 || place.x > 100 || place.x + place.w < 0;
    badge.hidden = away;
    badge.style.left = pin.whole ? stacked++ * STACK_GAP + 'px' : Math.min(Math.max(place.x, 0), 100) + '%';
    badge.style.top = Math.min(Math.max(place.y, 0), 100) + '%';
    outline.hidden = away || !place.w || (pin.whole && editor?.pin !== pin);
    Object.assign(outline.style, { left: place.x + '%', top: place.y + '%', width: place.w + '%', height: place.h + '%' });
  }
  // While a note is open its outline shows the selection, so the hover box steps aside.
  const showHover = annotating && !editor && (hovered === WHOLE_SCREEN || Boolean(hovered?.isConnected));
  hoverBox.hidden = !showHover;
  if (!showHover) return;
  const place = hovered === WHOLE_SCREEN ? WHOLE_SCREEN : boxOf(hovered);
  Object.assign(hoverBox.style, { left: place.x + '%', top: place.y + '%', width: place.w + '%', height: place.h + '%' });
  hoverBox.dataset.labelInside = String(place.y < 3);
  document.getElementById('hover-label').textContent = hovered === WHOLE_SCREEN ? WORDS.whole : shortName(hovered);
}

function queuePositions() {
  if (positionQueued) return;
  positionQueued = true;
  requestAnimationFrame(function onFrame() {
    positionQueued = false;
    positionPins();
  });
}

// A row of the Notes list: the note, and once sent, the chip of where it stands and the agent's reply.
function makeNoteRow(number, text, place, note, onClick, images) {
  const sent = Boolean(note?.sent);
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'note-row';
  row.title = place;
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = number;
  badge.dataset.sent = String(sent);
  const body = document.createElement('span');
  body.className = 'note-body';
  const textLine = document.createElement('span');
  textLine.className = 'note-text';
  textLine.textContent = text;
  const placeLine = document.createElement('span');
  placeLine.className = 'note-where';
  placeLine.textContent = place;
  const standing = standingNodes(note);
  if (standing) placeLine.append(' ', standing.chip);
  body.append(textLine, ...[noteThumbs(images)].filter(Boolean), placeLine, ...(standing?.reply ? [standing.reply] : []));
  if (number) row.append(badge);
  row.append(body);
  row.addEventListener('click', onClick);
  return row;
}

function renderNotes() {
  const rows = notes.pins.map(function makePinRow(pin) {
    if (pin.prompt) return promptNoteRow(pin, true, function onRow() { jumpTo(pin); });
    return makeNoteRow(String(pinNumber(pin)), pin.text, (pin.whole ? WORDS.whole + ' · ' : '') + where(pin), pin, function onRow() { jumpTo(pin); }, pin.images);
  });
  if (notes.general) {
    rows.unshift(makeNoteRow('', notes.general.text, 'General note', notes.general, function onRow(event) { openGeneral(event.currentTarget); }, notes.general.images));
  }
  notesList.replaceChildren(...rows);
  renderPick();
  renderSendButtons();
  generalButton.hidden = Boolean(notes.general);
  document.body.dataset.notes = String(rows.length > 0);
  renderNotesHint();
  renderPromptNotes();
  renderPins();
  if (typeof refreshDoubts === 'function') refreshDoubts();
  fit();
}

// What a click does in annotate mode; on a phone, a tap, with no Esc. On With text, a note is on the
// text layer.
function annotateHint() {
  const motion = typeof motionAnnotating === 'function' && motionAnnotating();
  if (motion && phoneLayout()) return 'Tap the graphics to pin a note, then drag its corner to draw a box.';
  const words = motion ? 'Click the graphics to pin a note, or drag to draw a box round them. Esc stops.' : textOnCanvas ? 'Click the words or the logo to note the text layer, or empty space to note all of it. Esc stops.' : WORDS.annotating;
  return phoneLayout() ? words.replace('Click', 'Tap').replace(/ Esc stops\.$/, '') : words;
}

// The line under Annotate: how to add a note. On With text it says a note there is on the text layer,
// and stays when the list has notes, as it changes what a new note is about. A storyboard round shows
// it only while annotating: its Add note menu names the kinds of note.
function renderNotesHint() {
  const how = phoneLayout() ? 'Tap Annotate, then tap ' : 'Press C, then click ';
  notesHint.textContent = annotating ? annotateHint() : textOnCanvas ? how + 'the words or the logo. Notes on With text are about the text layer, not the picture.' : how + 'a ' + WORDS.item + ' to note it.';
  notesHint.hidden = !annotating && !textOnCanvas && (Boolean(BOARD) || document.body.dataset.notes === 'true');
  document.getElementById('annotate-text').textContent = annotateHint();
}

// The changed areas verify.mjs found on one screen at one device. undefined when it compared none.
function changedAreas(label, device) {
  return CHANGES?.areas[label]?.[device];
}

function entryLabel(entry) {
  return entry.variant + (entry.screen && entry.screen !== 'Default' ? SCREEN_SEPARATOR + entry.screen : '');
}

// The entries for the variant on screen: its own notes, then those on every variant.
function changeEntries() {
  const name = groups[currentGroup]?.name;
  return CHANGES ? CHANGES.notes.filter(function isOnVariant(entry) { return !entry.variant || entry.variant === name; }) : [];
}

// The areas a click on an entry outlines: the changed areas on screen, or when the agent gave the
// pin's box, those nearer it than any other pin's box on this screen. So two notes on one screen each
// outline their own, and a moved element's new place goes with the pin on its old place.
function entryAreas(entry) {
  const label = currentLabel();
  const device = document.body.dataset.device;
  const areas = changedAreas(label, device) ?? [];
  if (!entry.box) return areas;
  const pins = CHANGES.notes.filter(function isHere(other) { return other.box && other.variant && entryLabel(other) === label && (CANVAS || !other.device || other.device === device); });
  return areas.filter(function isNearest(area) { return pins.every(function isFarther(other) { return gapBetween(area, other.box) >= gapBetween(area, entry.box); }); });
}

// How far apart an area and a box [x, y, w, h] are, in percent of the frame; 0 when they touch.
function gapBetween(area, [x, y, w, h]) {
  const across = Math.max(0, area.x - (x + w), x - (area.x + area.w));
  const down = Math.max(0, area.y - (y + h), y - (area.y + area.h));
  return Math.hypot(across, down);
}

function placeOf(entry) {
  if (!entry.variant) return 'Every variant';
  return [entry.variant, entry.screen === 'Default' ? '' : entry.screen, CANVAS ? '' : DEVICE_NAMES[entry.device] ?? ''].filter(Boolean).join(' · ');
}

// What a change entry is about: a pin, the pick, a Go back, or a note with no pin.
function changeKind(entry) {
  if (Number.isInteger(entry.pin)) return 'pin';
  return entry.pin === 'pick' || entry.pin === 'go back' || entry.pin === 'edit' ? entry.pin : 'note';
}

function makeChangeRow(entry) {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'change-row';
  row.setAttribute('aria-pressed', String(entry === focusedChange));
  const kind = changeKind(entry);
  row.dataset.kind = kind;
  const lead = { general: 'General note', 'go back': 'Go back', edit: 'Edited here', pick: /^(pick|approve script):/i.test(entry.note) ? '' : 'Pick' }[entry.pin] ?? (entry.pin === null ? 'From chat' : '');
  const shown = (lead ? lead + ': ' : '') + entry.note;
  const result = { applied: entry.change, partly: [entry.change, entry.reason].filter(Boolean).join('. '), 'not applied': entry.reason || entry.change }[entry.status];
  row.title = [placeOf(entry), kind === 'pin' ? 'Pin ' + entry.pin + ': ' + entry.note : shown, STATUS_NAMES[entry.status] + (entry.change ? ': ' + entry.change : ''), entry.reason ? 'Why: ' + entry.reason : ''].filter(Boolean).join('\n');
  const badge = document.createElement('span');
  if (kind === 'pin') {
    badge.className = 'badge change-pin';
    badge.textContent = String(entry.pin);
  }
  else {
    badge.className = 'change-mark';
    badge.dataset.kind = kind;
    badge.innerHTML = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true">' + CHANGE_MARKS[kind] + '</svg>';
  }
  row.append(badge);
  const body = document.createElement('span');
  body.className = 'change-body';
  const note = document.createElement('span');
  note.className = 'change-note';
  note.textContent = shown;
  const line = document.createElement('span');
  line.className = 'change-result';
  const status = document.createElement('span');
  status.className = 'change-status';
  status.dataset.status = entry.status;
  status.innerHTML = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true">' + STATUS_MARKS[entry.status] + '</svg>';
  status.append(STATUS_NAMES[entry.status]);
  line.append(status, result ? ' · ' + result : '');
  body.append(note, line);
  row.append(body);
  row.addEventListener('click', function onChangeRow() { focusChange(entry === focusedChange ? null : entry); });
  return row;
}

// The Changes section, for the variant on screen, and the outlines on the screen.
function renderChanges() {
  if (!CHANGES) return;
  const entries = changeEntries();
  document.getElementById('changes-title').textContent = CHANGES.from ? 'Changes from ' + fromName() : 'Changes';
  changesList.replaceChildren(...entries.map(function rowOf(entry) { return withAlways(entry, makeChangeRow(entry)); }));
  const hint = document.getElementById('changes-hint');
  const areas = changedAreas(currentLabel(), document.body.dataset.device) ?? [];
  hint.textContent = areas[0]?.why === 'new' ? 'New in this round.' : 'No notes on this variant.';
  hint.hidden = entries.length > 0 && areas[0]?.why !== 'new';
  drawChanges();
}

function drawChanges() {
  const areas = focusedChange ? entryAreas(focusedChange) : changesShown ? changedAreas(currentLabel(), document.body.dataset.device) ?? [] : [];
  drawnChanges = areas.map(function drawArea(area) {
    const box = document.createElement('div');
    box.className = 'change-box';
    if (area.why) box.dataset.why = area.why;
    return { area, box };
  });
  changeLayer.replaceChildren(...drawnChanges.map(function changeBoxOf(drawn) { return drawn.box; }));
  positionChanges();
}

// The areas are where they were in verify.mjs's shot, at the top of the screen: they move with its scroll.
function positionChanges() {
  let scroll = [0, 0];
  try { scroll = CANVAS ? scroll : [frame.contentWindow.scrollX, frame.contentWindow.scrollY]; }
  catch {}
  const [width, height] = viewSize();
  for (const { area, box } of drawnChanges) {
    Object.assign(box.style, { left: area.x - scroll[0] / width * 100 + '%', top: area.y - scroll[1] / height * 100 + '%', width: area.w + '%', height: area.h + '%' });
  }
}

function setChangesShown(shown) {
  changesShown = shown;
  focusedChange = null;
  document.body.dataset.changes = shown ? 'shown' : 'hidden';
  changesButton.setAttribute('aria-pressed', String(shown));
  renderChanges();
  saveState();
  if (!shown || drawnChanges.length || !currentLabel()) return;
  const areas = changedAreas(currentLabel(), document.body.dataset.device);
  showToast(areas ? 'Nothing changed on this screen since ' + fromName() + '.' : 'verify.mjs has not compared this screen with ' + fromName() + '.');
}

// "round 3" for round-3: the round this one was built from.
function fromName() {
  return CHANGES.from ? CHANGES.from.replace(/-/g, ' ') : 'the round before';
}

// A click on an entry outlines its area alone, on its own screen and device, scrolled into view.
function focusChange(entry) {
  const label = entry?.variant ? entryLabel(entry) : null;
  const groupIndex = groups.findIndex(function hasLabel(group) { return group.screens.some(function isLabel(screen) { return screen.label === label; }); });
  if (groupIndex >= 0 && label !== currentLabel()) show(groupIndex, groups[groupIndex].screens.findIndex(function isLabel(screen) { return screen.label === label; }));
  if (!CANVAS && DEVICE_SIZES[entry?.device] && entry.device !== document.body.dataset.device) setDevice(entry.device);
  focusedChange = entry;
  renderChanges();
  if (!entry) return;
  if (drawnChanges.length) drawnChanges[0].box.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  else showToast('No changed area on this screen for ' + (Number.isInteger(entry.pin) ? 'pin ' + entry.pin : 'this note') + '.');
}

function readChangesFolded() {
  try { return localStorage.getItem(CHANGES_FOLDED_KEY) === 'true'; }
  catch { return false; }
}

// Folded or not, per viewer: kept for every round file.
function setChangesFolded(folded, save) {
  changesPanel.dataset.folded = String(folded);
  document.getElementById('changes-collapse').setAttribute('aria-expanded', String(folded === false));
  if (!save) return;
  try { localStorage.setItem(CHANGES_FOLDED_KEY, String(folded)); }
  catch {}
}

// Where Send and the step's primary go, and the line under Send that says so before anything goes:
// to the agent while it listens; else saved by the studio server for when it listens again; else, the
// last resort, from a file with no studio on this Mac, copied for the user to paste.
function renderSendButtons() {
  const to = sendsTo();
  const status = helperDoubt && to === 'agent' ? 'Checking that your agent still listens…' : { agent: 'Sends to ' + agentName() + ', who is listening.', queue: capitalize(agentName()) + ' isn\'t listening now. Send saves your notes, and ' + agentName() + ' gets them when it listens again.', copy: 'Couldn\'t reach anyone, so Send copies the message for you to paste in your agent\'s chat.' }[to];
  document.body.dataset.agent = agentListening() ? 'listening' : 'away';
  document.body.dataset.reach = to;
  const out = outgoing(false);
  const name = sendName(out);
  sendButton.hidden = !name;
  sendButton.querySelector('.label').textContent = name ?? 'Send notes';
  sendButton.title = status;
  // A phone's bar has room for a short Send only: a pick with no notes is sent from the Notes sheet.
  document.body.dataset.sendInSheet = String(Boolean(name) && !sendName(out, true));
  renderStep();
  renderAgentBar();
  document.dispatchEvent(new CustomEvent('studio:send'));
}

// Send's name, once there is something to send. It says what the next round is built from: "Send 2
// notes · another round", "Send 2 notes · next round from B" with a pick, "Send pick · next round from
// B" for a pick alone, "· next round from round 2" on an older round. In a blockout round with variants
// the variant on screen is the pick, so with no notes it reads "Next round from B". null with nothing
// new. short is the phone bar's: "Send notes", or null when the bar has no Send.
function sendName(out, short) {
  // The Review page sends only with its primary, Make variants, or Rethink it: both take the notes.
  if (!out.isFresh || (IMPROVE && ROUND === 'now')) return null;
  const count = countNotes(out);
  const implicit = Boolean(out.pick) && out.pick !== notes.pick;
  if (short) return count ? 'Send ' + noteWord(out, count) : implicit ? null : 'Send pick';
  const from = out.pick ? 'from ' + variantMark(out.pick.variant) : isOlderRound() ? 'from ' + placeName(HERE) : '';
  const what = count ? 'Send ' + count + ' ' + noteWord(out, count) : implicit ? '' : 'Send pick';
  return what ? what + ' · ' + (from ? 'next round ' + from : 'another round') : 'Next round ' + from;
}

// "B" for B-closer, or the name of a variant with no letter.
function variantMark(variant) {
  return labelParts(variant, VARIANT_PATTERN).mark || variantName(variant);
}

// Notes not sent yet: the pins, and the general note.
function unsentCount() {
  return notes.pins.filter(function isUnsent(pin) { return !pin.sent; }).length + (notes.general && !notes.general.sent ? 1 : 0);
}

// Whether the agent listens for this lab's notes: from a file while its inbox.mjs answers, or the
// studio server says one listens; served, as the server says.
function agentListening() {
  return SERVED ? Boolean(inbox?.listening) : Boolean(inbox) || Boolean(studioAnswer?.listening);
}

// Where Send and the step's primary go: 'agent' while it listens; 'queue', saved by the studio server
// for when it listens again; or 'copy', from a file with no studio server to save it.
function sendsTo() {
  if (agentListening()) return 'agent';
  return SERVED || studioAnswer ? 'queue' : 'copy';
}

// The agent's name, as the helper or the studio server knows it: the Orca bot that built the lab, such
// as "Scout"; else as status.js last named it; else "your agent".
function agentName() {
  return inbox?.agent || studioAnswer?.agent || agentStatus?.agent || 'your agent';
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// "round 4", or "the concepts", for a round file; capital, "Round 4" or "The concepts".
function placeName(file, capital) {
  const name = roundNumber(file) === null ? 'the ' + roundLabel(file).toLowerCase() : roundLabel(file).toLowerCase();
  return capital ? capitalize(name) : name;
}

// The state the round is in, a key of LOOP.states: the concepts; a storyboard's script, then its sound; Final sent; a
// storyboard's frames, until every shot is approved and locked, which is Make; in a blockout, what the
// variant on screen has; in a UI round, variants to pick between, or one left, which is Final. A
// storyboard has no Final to send: its film is made, and its posts sent, in Ready to post.
function roundState() {
  if (IMPROVE && ROUND === 'now') return 'review';
  if (ROUND === 'concepts' || BOARD?.stage === 'concepts') return 'concepts';
  if (BOARD?.stage === 'script' || BOARD?.stage === 'sound') return BOARD.stage;
  if (BOARD) return Object.values(BOARD.shots).every(function isLocked(shot) { return shot.approved; }) ? 'make' : 'frames';
  if (notes.final) return 'sent';
  if (WORDS.skill === 'blockout') return blockoutState();
  return groups.length > 1 ? 'rounds' : 'final';
}

// A blockout round's state for the variant on screen: a text layer on one of its sizes is Text and logo;
// a picture of the size on screen, Use this picture; else Make the picture, among variants or alone.
function blockoutState() {
  if (DESIGN) return designState();
  const screens = groups[currentGroup]?.screens ?? [];
  if (screens.some(function hasText(screen) { return TEXTS[screen.label]; })) return 'text';
  if (labelResults(currentLabel()).length) return 'picture';
  return groups.length > 1 ? 'rounds' : 'alone';
}

// The kind of decision a sent pick carries: the concept or variant picked, a blockout's picture to use,
// or a storyboard's approval of its script, its sound or its frames.
function pickKind(pick) {
  return pick.variants ? 'variants' : pick.rethink ? 'rethink' : pick.picture ? 'picture' : pick.frames ? 'frames' : pick.sound ? 'sound' : pick.script ? 'script' : 'pick';
}

// The pick the step's primary sent, or null while it has not gone. A sent Final is the sent state itself.
// A picture went for its own variant only.
function sentDecision() {
  const primary = LOOP.states[roundState()].primary;
  const kind = primary === 'pictureFinal' ? 'picture' : primary;
  // The Review page's decision is Make variants, or Rethink it in its place.
  const kinds = kind === 'variants' ? ['variants', 'rethink'] : [kind];
  if (!primary || primary === 'final' || !notes.pick?.sent || !kinds.includes(pickKind(notes.pick))) return null;
  return kind !== 'picture' || notes.pick.variant === groups[currentGroup]?.name ? notes.pick : null;
}

// A carry-forward pick, by the check on a variant tab, is for a design-loop round with variants to pick
// between. On the concepts page, and in a storyboard, the step bar's primary decides instead; in a
// blockout, Send takes the variant on screen.
function canPick() {
  return groups.length > 1 && ROUND !== 'concepts' && !BOARD && WORDS.skill !== 'blockout';
}

// In a blockout round with variants, the variant on screen is the pick: Send builds the next round from it.
function implicitPick() {
  return WORDS.skill === 'blockout' && ROUND !== 'concepts' && groups.length > 1 && groups[currentGroup] ? { variant: groups[currentGroup].name, sent: false } : null;
}

// The pick a send carries: the one checked on a tab; in a blockout, the variant on screen, as the pick
// already sent when it is that one.
function sendPick() {
  const shown = implicitPick();
  if (!shown) return notes.pick ?? null;
  return notes.pick?.variant === shown.variant && !notes.pick.picture ? notes.pick : shown;
}

// A line of the step bar or the confirm, for a variant: {m} its letter, {v} its name, {n} its shots.
function fillWords(text, variant) {
  const group = groups.find(function isVariant(item) { return item.name === variant; });
  return text
    .replaceAll('{m}', labelParts(variant ?? '', VARIANT_PATTERN).mark || variantName(variant ?? ''))
    .replaceAll('{v}', variantName(variant ?? ''))
    .replaceAll('{n}', String(group?.screens.length ?? 0))
    .replaceAll('{x}', (BOARD && typeof soundGap === 'function' && soundGap()) || 'sound')
    .replaceAll('{folder}', FOLDER);
}

// The step's own action on the variant on screen: { kind, label, short, title, key, sent, busy }, kind
// null once it went, which shows a quiet Sent. null before the variants load. A blockout picture goes
// to Text and logo, or, with no words or logo in the brief, straight to export.
function primaryAction() {
  // Now on the canvas, or a Review page with every pin dropped: the action shows, held.
  const held = IMPROVE ? heldAction() : null;
  if (held) return held;
  // Ready to post, and in its view Approve and send: ready.js's.
  const ready = CAPTIONS ? readyAction() : null;
  if (ready) return ready;
  // The video the user likes, in a storyboard's Idea step: reel.js's.
  if (inReelView()) return reelAction();
  const state = LOOP.states[roundState()];
  if (!state.primary || sentDecision()) return { kind: null, label: 'Sent', short: 'Sent', title: outbox?.via === 'queue' ? 'Saved for ' + agentName() + ', who gets it when it listens again' : 'Sent to ' + (outbox?.to ?? agentName()), key: null, sent: true };
  const group = groups[currentGroup];
  if (!group) return null;
  const bare = GENERATED?.words && !GENERATED.words.text && !GENERATED.words.logo;
  // Sound & voice goes on without what is not made; while it is being made, the approval waits.
  if (state.primary === 'sound' && typeof soundMaking === 'function' && soundMaking()) return { kind: 'sound', ...LOOP.primaries.sound, title: 'The sound is still being made', key: null, sent: false, disabled: true };
  const kind = state.primary === 'picture' && bare ? 'pictureFinal' : state.primary === 'sound' && typeof soundGap === 'function' && soundGap() ? 'soundLater' : state.primary;
  const words = LOOP.primaries[kind];
  const key = primaryKey(kind);
  if (kind === 'generate') return makePictureAction(words, key);
  if (kind === 'next') return nextAction(words);
  return { kind, label: fillWords(words.label, group.name), short: fillWords(words.short, group.name), title: fillWords(words.next, group.name).replace(/:$/, '.') + (key ? ' Key ' + key : ''), key, sent: false };
}

// Whether a storyboard's Idea step shows the video the user likes: its sentence and primary are its own.
function inReelView() {
  return Boolean(BOARD) && document.body.dataset.boardView === 'reel';
}

// A storyboard's Next: the view of the step after the one on screen, once that step's work is done, as
// board.js's boardNext says; null hides it. It only opens the view: nothing goes to the agent.
function nextAction(words) {
  const next = typeof boardNext === 'function' ? boardNext() : null;
  if (!next) return null;
  return { kind: 'next', view: next.view, label: words.label.replace('{step}', next.name), short: words.short.replace('{step}', next.name), title: 'Open ' + next.name + ', key ' + next.key, key: null, sent: false };
}

// Make the picture: Generate for the image on screen, with the model and the count picked under Generate,
// and its price; while it runs, its seconds.
function makePictureAction(words, key) {
  if (generating) {
    const seconds = Math.round((Date.now() - generating.started) / 1000);
    return { kind: 'generate', label: 'Making the picture… ' + seconds + ' s', short: 'Making… ' + seconds + ' s', title: generating.text + '. Esc stops it', key: null, sent: false, busy: true };
  }
  const total = generateTotal();
  const price = total === undefined ? '' : ' · ' + cents(total);
  const count = imageCount();
  return { kind: 'generate', label: words.label + price, short: words.short + price, title: (count === 1 ? 'One picture' : count + ' pictures') + ' with ' + modelChoice(pickedModel).name + ', as picked under Generate. Key ' + key, key, sent: false };
}

// The result Use this picture takes: the one on the canvas, else the chosen one.
function pictureToUse() {
  const label = currentLabel();
  return (resultOnCanvas?.label === label ? resultOnCanvas : null) ?? chosenResult(label);
}

// The local time as 16:28.
function clockTime(at) {
  const time = new Date(at);
  return String(time.getHours()).padStart(2, '0') + ':' + String(time.getMinutes()).padStart(2, '0');
}

// What went out, kept for the tab so the status bar follows it after a reload.
function setOutbox(sent) {
  outbox = sent;
  writeSession(OUTBOX_KEY, sent);
  renderStep();
  renderAgentBar();
}

function readSession(key) {
  try { return JSON.parse(sessionStorage.getItem(key)); }
  catch { return null; }
}

function writeSession(key, value) {
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  }
  catch {}
}

// The step bar under the top bar: the steps, done ones a link to their latest page; what to do now, or
// while a send is out, who it went to and what is being built; and the primary at its right end. On an
// older round the primary goes to the newest, and the step's own action stays beside it, outlined, its
// confirm warning first. On a phone the steps and the sentence fold under one line, and the primary is
// the bar's last button.
function renderStep() {
  const key = roundState();
  const state = LOOP.states[key];
  const current = LOOP.steps.indexOf(state.step);
  const decision = sentDecision();
  const done = !state.primary || Boolean(decision);
  document.body.dataset.step = key;
  const latest = latestPages();
  // Each step: { name, state, file, view, selected }: done, current or later; a done step links to its
  // latest page; in a storyboard, board.js's boardSteps marks each by the work and opens its view.
  const steps = BOARD && typeof boardSteps === 'function' ? boardSteps(current, done, latest) : DESIGN && CAPTIONS && ROUND !== 'concepts' ? designSteps(current, latest) : LOOP.steps.map(function stepOf(name, index) {
    return { name, state: index < current || (index === current && done) ? 'done' : index === current ? 'current' : 'later', file: index < current ? latest[name] : null };
  });
  // The current step for a screen reader: the open one, else the round's own, done once its decision went.
  const open = steps.findIndex(function isOpen(step) { return step.state === 'current'; });
  const currentAt = open < 0 ? current : open;
  document.getElementById('stepper').replaceChildren(...steps.map(function makeStep(step, index) {
    const { name, file, view } = step;
    const item = document.createElement('li');
    item.dataset.state = step.state;
    if (index === currentAt) item.setAttribute('aria-current', 'step');
    const part = document.createElement(file || view ? 'button' : 'span');
    part.className = 'stepper-step';
    if (view) {
      part.type = 'button';
      part.dataset.view = view;
      part.setAttribute('aria-pressed', String(Boolean(step.selected)));
      part.title = step.title;
      part.addEventListener('click', function onStepView() { openStepView(view); });
    }
    else if (file) {
      part.type = 'button';
      part.title = 'Go to ' + roundLabel(file) + ', the latest of ' + name;
      part.addEventListener('click', function onStep() { goToRound(file); });
    }
    const mark = document.createElement('span');
    mark.className = 'stepper-mark';
    mark.setAttribute('aria-hidden', 'true');
    if (item.dataset.state === 'done') mark.innerHTML = '<svg class="icon" viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>';
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = name;
    part.append(mark, label);
    item.append(part);
    return item;
  }));
  if (BOARD && typeof markViewTabs === 'function') markViewTabs(steps);
  const variant = decision?.variant ?? notes.final?.variant ?? groups[currentGroup]?.name;
  // board.js, which loads after this file, counts what is made for the Make sentence.
  const counted = key === 'make' && typeof makeSentence === 'function';
  // Past the sound, Sound & voice open says what to do there, not in the round's own step: sound.js's.
  const inSound = (key === 'frames' || key === 'make') && typeof boardView !== 'undefined' && boardView === 'sound';
  // In Ready to post, the line follows the send, a chip and a sentence: ready.js's.
  const line = CAPTIONS ? readyLine() : null;
  const text = line ? line.text : inReelView() ? reelSentence() : fillWords(decision ? LOOP.primaries[pickKind(decision)]?.sent ?? state.sent : inSound ? soundSentence() : counted ? makeSentence() : state.now, variant);
  // A screen reader hears the sentence when it changes, so it is written only then.
  const now = document.getElementById('step-now');
  if (now.textContent !== (line?.chip ? line.chip + ' ' + text : text)) {
    if (line?.chip) now.replaceChildren(readyChip(line), ' ' + text);
    else now.textContent = text;
  }
  now.dataset.done = String(done);
  renderStepSpend();
  document.getElementById('step-toggle-label').textContent = 'Step ' + (current + 1) + ' of ' + LOOP.steps.length + ' · ' + state.step;
  const action = primaryAction();
  const older = isOlderRound();
  const lead = older ? { kind: 'latest', label: 'Go to ' + placeName(newestRound()), short: 'Go to ' + placeName(newestRound()), title: placeName(newestRound(), true) + ' is the newest. This is ' + placeName(HERE) + '.', key: null, sent: false } : action;
  for (const [id, words] of [['step-primary', 'label'], ['bar-action', 'short']]) {
    const button = document.getElementById(id);
    button.hidden = !lead;
    if (!lead) continue;
    button.dataset.sent = String(lead.sent);
    button.dataset.busy = String(Boolean(lead.busy));
    button.dataset.kind = lead.kind ?? '';
    button.setAttribute('aria-disabled', String(lead.sent || Boolean(lead.busy) || Boolean(lead.disabled)));
    button.title = lead.title;
    button.querySelector('.label').textContent = lead[words];
    const hint = button.querySelector('kbd');
    if (hint) {
      hint.hidden = !lead.key;
      hint.textContent = lead.key ?? '';
    }
  }
  const own = document.getElementById('step-own');
  own.hidden = !older || !action?.kind || action.kind === 'next' || Boolean(action.busy);
  if (!own.hidden) {
    own.querySelector('.label').textContent = action.label;
    own.title = action.title + '. You are on ' + placeName(HERE) + ', not the newest round.';
  }
  if (IMPROVE) renderImproveStep(action, older);
  // In a blockout round with variants Send goes back from here with the variant on screen, so the older
  // strip needs no Continue of its own; nor does the Review page, which sends with its primary.
  document.getElementById('continue-here').hidden = Boolean(implicitPick()) || (IMPROVE && ROUND === 'now');
  const help = document.getElementById('final-help');
  help.textContent = BOARD_EXPORT ? 'Ready to post: the posts with their captions, and the film, rendered on this Mac' : action?.kind && action.key === 'F' ? action.label + ': ' + action.title.replace(/ Key F$/, '') : WORDS.skill === 'blockout' ? 'Export, once the words and the logo are on the picture' : 'The step\'s next action, which went';
  // Make the picture counts its seconds while Generate runs.
  clearTimeout(stepTimer);
  if (action?.busy) stepTimer = setTimeout(renderStep, 1000);
}

// The newest page of each step, by name, from rounds.js and this page: the links of the steps done.
function latestPages() {
  const pages = {};
  for (const round of rounds) {
    const step = round.file === HERE ? LOOP.states[roundState()].step : LOOP.states[round.step]?.step;
    if (step) pages[step] = round.file;
  }
  return pages;
}

// The pick on the variant tabs and in the line above Send. Only a round with variants to pick between
// shows the Pick check: elsewhere the step's primary uses the concept, or approves.
function renderPick() {
  document.body.dataset.pickable = String(canPick());
  for (const button of variantBar.querySelectorAll('.pick')) {
    const picked = notes.pick?.variant === button.dataset.label;
    const name = variantName(button.dataset.label);
    button.setAttribute('aria-pressed', String(picked));
    button.setAttribute('aria-label', picked ? 'Picked' : 'Pick ' + name);
    button.title = picked ? 'Picked' : 'Pick ' + name + ' to carry forward, key K';
  }
  // With no pick, a phone shows "Pick B for the next round" here, as it has no checks on the tabs.
  const picked = canPick() && Boolean(notes.pick);
  const line = document.getElementById('pick-line');
  line.hidden = !canPick();
  line.dataset.picked = String(picked);
  const pickText = document.getElementById('pick-text');
  pickText.textContent = picked ? 'Picked: ' + variantName(notes.pick.variant) : '';
  const pickStanding = picked ? standingNodes(notes.pick) : null;
  if (pickStanding) pickText.append(' ', pickStanding.chip);
  document.getElementById('pick-this').textContent = groups[currentGroup] ? 'Pick ' + variantName(groups[currentGroup].name) + ' for the next round' : '';
}

// One pick per round file, kept with its notes: picking another moves it, the same one again clears it.
function pickVariant(groupIndex) {
  const group = groups[groupIndex];
  if (!group || !canPick()) return false;
  setPick(notes.pick?.variant === group.name ? null : { variant: group.name, sent: false });
  return true;
}

function setPick(pick) {
  notes.pick = pick;
  saveNotes();
  renderRounds();
  document.dispatchEvent(new CustomEvent('studio:pick'));
  showToast(pick ? 'Picked ' + variantName(pick.variant) + '. Send it for the next round.' : 'Cleared the pick.');
}

// Sorts pins by variant, screen and device in tab order, then by pin number.
function byPlace(a, b) {
  const labels = groups.flatMap(function labelsOf(group) { return group.screens.map(function labelOf(screen) { return screen.label; }); });
  const rank = function rank(pin) { const index = labels.indexOf(pin.label); return index < 0 ? labels.length : index; };
  const devices = Object.keys(DEVICE_SIZES);
  return rank(a) - rank(b) || a.label.localeCompare(b.label) || devices.indexOf(a.device) - devices.indexOf(b.device) || notes.pins.indexOf(a) - notes.pins.indexOf(b);
}

function nextStep(picked) {
  if (IMPROVE && picked.pick && (picked.pick.variants || picked.pick.rethink)) return improveNext(picked);
  const next = nextRoundName();
  const hasNotes = countNotes(picked) > 0;
  const tail = hasNotes ? ' In your reply, say what you changed for each note.' : '';
  // Notes on the text layer alone stay in this round: its results are this round's.
  if (picked.pins.length && picked.pins.every(isTextPin) && !picked.general && !picked.pick) {
    return 'Next: use the ' + WORDS.skill + ' skill, 4. Text and logo. In ' + FOLDER + ', apply every note above to the text file it names, in place, log each note in brief.md, compose again with compose.mjs and build ' + ROUND + ' again. Do not copy the round or generate again.' + tail;
  }
  const kind = picked.pick ? pickKind(picked.pick) : null;
  const logPick = 'log the ' + (kind === 'pick' ? 'pick' : 'approval') + (hasNotes ? ' and each note' : '');
  // Approved frames lock every shot. A locked shot must match the round it came from, so notes go in a
  // round of their own first, and the round after it locks them. From an older round, the round it
  // came from is this one, not the newest: changes.json says so, as verify compares with that round.
  const olderFrom = kind === 'frames' && isOlderRound() ? ' ' + placeName(newestRound(), true) + ' is newer: these are ' + ROUND + '\'s frames, so ' + next + '/changes.json names "from": "' + ROUND + '".' : '';
  if (kind === 'frames' && !hasNotes) {
    return 'Next: build ' + next + ' as the Make step, with every shot locked. Use the ' + WORDS.skill + ' skill: in ' + FOLDER + ', copy ' + ROUND + '/ to ' + next + '/, set "approved": true on every shot, ' + logPick + ' in brief.md, then build and check ' + next + '.' + olderFrom;
  }
  if (kind === 'frames') {
    const after = 'round-' + (Number(next.slice('round-'.length)) + 1);
    return 'Next: build ' + next + ' with the notes above, then ' + after + ' as the Make step, with every shot locked. Use the ' + WORDS.skill + ' skill: in ' + FOLDER + ', copy ' + ROUND + '/ to ' + next + '/, apply every note above there, ' + logPick + ' in brief.md, build and check ' + next + '; then copy ' + next + '/ to ' + after + '/, set "approved": true on every shot, build and check ' + after + '.' + olderFrom + tail;
  }
  if (kind === 'script') {
    return 'Next: build ' + next + ' as the Sound & voice step, applying any notes above. Use the ' + WORDS.skill + ' skill: in ' + FOLDER + ', copy ' + ROUND + '/ to ' + next + '/, set "script": "approved" beside "shots" in its board file, ' + logPick + ' in brief.md, write the captions in ' + FOLDER + '/captions.json, as Ready to post says, then build and check ' + next + '. Draw no frames yet: the user makes the voice-over and the music there first.' + tail;
  }
  if (kind === 'sound') {
    const gap = picked.pick.without ? ' The ' + picked.pick.without + ' is not made: go on without it' + (picked.pick.without === 'music' ? '.' : ', on the estimated timing.') : '';
    return 'Next: build ' + next + ' with a frame and prompts per shot, timed to the voice-over, applying any notes above. Use the ' + WORDS.skill + ' skill: in ' + FOLDER + ', copy ' + ROUND + '/ to ' + next + '/, ' + logPick + ' in brief.md, draw each shot\'s frame for the length it plays at, then build and check ' + next + '.' + gap + tail;
  }
  if (picked.pick && ROUND === 'concepts') {
    return 'Next: build ' + next + ' ' + WORDS.fromConcept + ', applying any notes above. Use the ' + WORDS.skill + ' skill: ' + logPick + ' in ' + FOLDER + '/brief.md, then build and check ' + next + '.' + tail;
  }
  if (picked.pick) {
    return 'Next: build the next round from ' + picked.pick.variant + ' only, applying any notes above. Use the ' + WORDS.skill + ' skill: in ' + FOLDER + ', copy ' + ROUND + '/ to ' + next + '/, ' + logPick + ' in brief.md, then build and check ' + next + '.' + tail;
  }
  if (ROUND === 'concepts' && isOlderRound()) {
    return 'Next: use the ' + WORDS.skill + ' skill. The user went back to the concepts. Log this in ' + FOLDER + '/brief.md, settle the concept with the user if the notes do not name one, then update the brief and build ' + next + ' from it.' + tail;
  }
  if (ROUND === 'concepts') {
    return 'Next: use the ' + WORDS.skill + ' skill. These notes are on the concepts. Log them in ' + FOLDER + '/brief.md and apply them in the brief and in ' + next + '.' + tail;
  }
  const apply = hasNotes ? 'apply every note above there, log each note in brief.md' : 'log the go-back in brief.md';
  return 'Next: use the ' + WORDS.skill + ' skill. In ' + FOLDER + ', copy ' + ROUND + '/ to ' + next + '/, ' + apply + ', then build and check ' + next + '.' + tail;
}

// How a message to the agent opens: what it is, then where the screen and the round are.
function messageHead(title) {
  return [title, '', WORDS.folder + ': ' + FOLDER, 'Round: ' + ROUND + ' (' + FOLDER + '/' + HERE + ')'];
}

// One prompt any coding agent can take: where the screen is, the pick, then each note by variant,
// screen and device.
function agentMessage(picked) {
  const lines = messageHead('Design notes from the ' + WORDS.skill + ' studio.');
  if (picked.pick) lines.push(pickLine(picked.pick));
  if (BOARD) lines.push(...toldLines(picked));
  if (isOlderRound()) lines.push('Go back: build the next round from ' + ROUND + ', not from ' + newestRound().replace(/\.html$/, '') + ', the latest.');
  if (IMPROVE) lines.push(...reviewLines(picked));
  lines.push(...(BOARD ? wordLines(picked) : []), ...noteLines(picked), ...promptNoteLines(picked), ...scriptNoteLines(picked), ...musicNoteLines(picked), ...generatedNoteLines(picked), ...textNoteLines(picked), ...referenceNote(picked), '', nextStep(picked));
  return lines.join('\n') + '\n';
}

// "Pick: B Counter", or on the concepts page "Pick: concept 2 (B Counter)", by its place in the tabs.
// A storyboard's approvals: "Approve script: round-2 (A Rounds)", "Approve sound: round-3 (A Rounds)",
// "Approve frames: round-4 (A Rounds)".
function pickLine(pick) {
  if (pick.variants || pick.rethink) return improvePickLine(pick);
  const name = variantName(pick.variant);
  if (pick.script) return 'Approve script: ' + ROUND + ' (' + name + ')';
  if (pick.sound) return 'Approve sound: ' + ROUND + ' (' + name + ')';
  if (pick.frames) return 'Approve frames: ' + ROUND + ' (' + name + ')';
  if (ROUND !== 'concepts') return 'Pick: ' + name;
  return 'Pick: concept ' + (groups.findIndex(function isPick(group) { return group.name === pick.variant; }) + 1) + ' (' + name + ')';
}

// The user's "final" for one variant: its screens or sizes, the notes not sent yet, to apply first,
// and what the agent does next.
function finalMessage(group, picked) {
  const lines = messageHead(WORDS.finalTitle);
  if (BOARD) lines.push('Final export: ' + ROUND + ' (' + variantName(group.name) + ')');
  lines.push('Variant: ' + group.name, WORDS.finalScreens + ':');
  for (const screen of group.screens) lines.push('- ' + screen.screen + (CANVAS ? ', ' + shapeOf(sizeOf(screen.label, 'image')) : '') + ' (file ' + ROUND + '/' + screen.label + '.*)');
  // A size with a text layer is also exported with it, as <label>.with-text.png.
  const withText = group.screens.filter(function hasText(screen) { return TEXTS[screen.label]; });
  for (const screen of withText) lines.push('Text layer: ' + ROUND + '/' + screen.label + '.text.json, exported as final/' + screen.label + '.with-text.png');
  const alsoText = withText.length ? ' The export also writes ' + withText.map(function finalName(screen) { return 'final/' + screen.label + '.with-text.png'; }).join(' and ') + ', the image with its text layer: give ' + (withText.length === 1 ? 'its path' : 'their paths') + ' too.' : '';
  const first = picked.pins.length && picked.pins.every(isTextPin) && !picked.general ? 'Apply any notes above to the text file in place first, and compose again.' : 'Apply any notes above as a new round first.';
  lines.push(...(BOARD ? wordLines(picked) : []), ...noteLines(picked), ...promptNoteLines(picked), ...scriptNoteLines(picked), ...musicNoteLines(picked), ...textNoteLines(picked), ...referenceNote(picked), '', 'Next: use the ' + WORDS.skill + ' skill. ' + first + ' Then take ' + group.name + ' in ' + ROUND + ' as final: ' + WORDS.finalSteps + alsoText + (IMPROVE ? improveFinalLine(group) : ''));
  return lines.join('\n') + '\n';
}

// The notes of a message: the general note, then each pin by variant, screen and device.
function noteLines(picked) {
  const lines = [];
  if (picked.general) lines.push('', '## General note', '', picked.general.text, ...referenceLines(picked.general, ''));
  let variant = null;
  let label = null;
  let device = null;
  for (const pin of picked.pins.filter(function isOnFrame(pin) { return !isPromptPin(pin); }).sort(byPlace)) {
    const parts = splitLabel(pin.label);
    // In Improve mode a note on Now is on the screen as it is today, in now/, for every variant.
    const onNow = IMPROVE && isNowLabel(pin.label);
    if (parts.name !== variant) {
      variant = parts.name;
      label = null;
      lines.push('', onNow && ROUND !== 'now' ? '## Now, the screen as it is today (notes on it are for every variant)' : '## Variant ' + variant);
    }
    if (pin.label !== label) {
      label = pin.label;
      device = null;
      const shot = BOARD?.shots[pin.label];
      lines.push('', shot ? '### Shot ' + shot.n + ', id ' + shot.id + ' (' + ROUND + '/' + parts.name + '.board.json' + (shot.composition ? ', composition ' + shot.composition.file : shot.drawn ? ', frame ' + ROUND + '/' + pin.label + '.*' : ', no frame yet') + ')' : '### Screen ' + parts.screen + ' (file ' + (onNow ? 'now' : ROUND) + '/' + pin.label + '.*)');
    }
    if (pin.device !== device) {
      device = pin.device;
      lines.push('', DEVICE_NAMES[device] + ', ' + sizeOf(pin.label, device).join(' × ') + ':');
    }
    // A storyboard's note on motion graphics names the composition, the time, the element and the box.
    if (pin.motion && typeof motionPinLead === 'function') {
      lines.push('- Pin ' + pinNumber(pin) + ': ' + motionPinLead(pin) + ': ' + pin.text.replace(/\n/g, '\n  '), ...referenceLines(pin), ...motionPinLines(pin));
      continue;
    }
    const on = pin.layer === 'text' ? ', on the text layer over the generated image ' + pin.result : pin.result ? (BOARD ? ', on the made picture ' : ', on the generated image ') + pin.result : '';
    lines.push('- Pin ' + pinNumber(pin) + (pin.whole ? ', ' + WORDS.whole.toLowerCase() : '') + on + ': ' + pin.text.replace(/\n/g, '\n  '), ...referenceLines(pin));
    if (pin.layer === 'text') lines.push(textLayerLine(pin));
    else if (pin.result) lines.push((BOARD ? '  Made picture: ' : '  Generated image: ') + FOLDER + '/generated/' + pin.result + (resultByFile(pin.result) ? ', by ' + resultByFile(pin.result).model : '') + '. The pin is where the ' + (BOARD ? 'sketch' : 'blockout') + '\'s region sits under it.');
    if (pin.at !== undefined) lines.push('  At: ' + videoTime(pin.at) + ' into the video.');
    // A storyboard adds what a note on motion graphics or a transition is about.
    if (typeof boardPinLines === 'function') lines.push(...boardPinLines(pin));
    if (pin.ratio) lines.push('  Ratio: ' + pin.ratio.action + ' ' + pin.ratio.name + ', ' + pin.ratio.size.join(' × ') + (pin.ratio.action === 'add' ? ', as the new screen ' + pin.ratio.screen : ', in place of ' + pin.ratio.from.join(' × ')) + '.');
    if (pin.whole) continue;
    if (pin.target) lines.push((pin.target.region ? '  Region: ' : '  Element: ') + describeTarget(pin.target));
    if (pin.target?.path) lines.push('  Path: ' + pin.target.path);
    lines.push(pin.w ? '  Box: ' + pin.x + '% across, ' + pin.y + '% down, ' + pin.w + '% wide, ' + pin.h + '% high.' : '  Spot: ' + pin.x + '% across, ' + pin.y + '% down.');
  }
  return lines;
}

// The text file a pin on the text layer is about, its composed image, and the layer in the pin's region.
function textLayerLine(pin) {
  const text = TEXTS[pin.label];
  const file = text?.file ?? ROUND + '/' + pin.label + '.text.json';
  const png = text?.png ?? ROUND + '-shots/' + pin.label + '.text.png';
  const layer = text?.layers.find(function isUnder(item) { return item.region === pin.target?.region; });
  return '  Text layer: ' + FOLDER + '/' + file + ', composed as ' + FOLDER + '/' + png + '.' + (layer ? ' Layer: ' + layer.id + ', in #' + layer.region + '.' : '');
}

function isTextPin(pin) {
  return pin.layer === 'text';
}

// Words a note on a blockout's picture may be about, which the text step sets over it.
const WORDS_PATTERN = /\b(headline|logo|text|title|caption|tagline|price|wordmark|words?|set later)\b/i;

// A note on the picture about its headline, logo or text, before the text step, hears that the words go
// on next: the image model is not asked for them.
function renderNoteHint() {
  const pin = editor?.pin;
  const hint = document.getElementById('note-hint');
  const about = pin ? [pin.target?.region, pin.target?.text, noteText.value].join(' ') : '';
  hint.hidden = !(WORDS.skill === 'blockout' && pin?.result && !isTextPin(pin) && roundState() !== 'text' && WORDS_PATTERN.test(about));
  hint.textContent = 'The words go on in the next step. Use this picture when the picture is right.';
}

// Notes on a generated image ask for a change upstream of the image model: what the agent does with them.
function generatedNoteLines(picked) {
  if (!picked.pins.some(function isOnResult(pin) { return pin.result && !isTextPin(pin); })) return [];
  if (BOARD) return ['', 'Pins on a made picture are about what the picture model drew from the shot\'s sketch and its picture prompt. Change the sketch or the shot\'s "start" so the next picture gets them right. The made picture stays as it is; make a new one only when the user presses Make the picture.'];
  return ['', 'Pins on the generated image are about what the image model drew from this blockout. Change the blockout, the Style paragraph in brief.md or the labels so the next image gets them right, then generate again from the next round.'];
}

// Notes on the text layer change its text file only: the image under it stays. A note from a layer's
// Note button names the layer, the words it quotes and the text file.
function textNoteLines(picked) {
  if (!picked.pins.some(isTextPin)) return [];
  const words = picked.pins.filter(function isOnWords(pin) { return isPromptPin(pin) && isTextKind(pin.prompt); }).sort(byPlace);
  const lines = words.length ? ['', '## Notes on the words', ''] : [];
  for (const pin of words) {
    const { name, screen } = splitLabel(pin.label);
    const layer = pin.prompt.slice(TEXT_KIND.length);
    lines.push('- Pin ' + pinNumber(pin) + ', ' + variantName(name) + (screen === 'Default' ? '' : ', ' + pretty(screen)) + ' · ' + layer + (pin.quote ? ', on “' + pin.quote + '”' : '') + ': ' + pin.text.replace(/\n/g, '\n  '), ...referenceLines(pin));
    lines.push('  Text layer: ' + FOLDER + '/' + (TEXTS[pin.label]?.file ?? ROUND + '/' + pin.label + '.text.json') + ', layer ' + layer + '.');
  }
  return [...lines, '', 'Pins on the text layer are about the headline, captions and logo set over the generated image. Change the text file in place, not the scene, the Style paragraph or the prompt, then compose it again with compose.mjs and build ' + ROUND + ' again.'];
}

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  }
  catch {}
  // Some browsers give file:// pages no clipboard API. The old copy command still works after a click or key.
  const scratch = document.createElement('textarea');
  scratch.value = text;
  scratch.style.position = 'fixed';
  scratch.style.opacity = '0';
  document.body.append(scratch);
  scratch.select();
  let copied = false;
  try { copied = document.execCommand('copy'); }
  catch {}
  scratch.remove();
  return copied;
}

// Notes to the waiting inbox.mjs; true once it took them. It ends on them, so its token is spent then.
// A failed post asks whether the helper still answers, as any failed call does.
async function postToAgent(text) {
  const helper = inbox;
  for (const again of [false, true]) {
    try {
      const response = await fetch('http://127.0.0.1:' + helper.port + '/notes?token=' + encodeURIComponent(helper.token), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: text });
      if (!response.ok) return false;
      spentToken = helper.token;
      if (inbox === helper) inbox = null;
      renderSendButtons();
      return true;
    }
    catch {
      // One failed call can be a blip: a helper that still answers gets the message once more.
      if (again || !await helperAnswers(helper)) break;
    }
  }
  dropHelper(helper);
  return false;
}

// The general note and the pins not sent yet.
function unsentNotes() {
  // A storyboard's script comes after this one, with the words changed in it.
  return { words: typeof unsentWords === 'function' ? unsentWords() : [], told: typeof unsentTold === 'function' ? unsentTold() : null, general: notes.general?.sent ? null : notes.general, pins: notes.pins.filter(function isUnsent(pin) { return !pin.sent; }) };
}

function countNotes(picked) {
  return picked.pins.length + (picked.general ? 1 : 0) + (picked.words?.length ?? 0) + (picked.told ? 1 : 0);
}

// What a count of them is called: words changed in a storyboard's script are changes, not notes.
function noteWord(picked, count) {
  return (picked.words?.length || picked.told ? 'change' : 'note') + (count === 1 ? '' : 's');
}

// Marks what goes as sent, with the send's id and each note's name in the message, so the status bar
// finds where each stands in status.js. Returns the id.
function markSent(picked) {
  const send = Array.from(crypto.getRandomValues(new Uint8Array(6)), function hex(byte) { return byte.toString(16).padStart(2, '0'); }).join('');
  for (const pin of picked.pins) Object.assign(pin, { sent: true, send, ref: 'pin ' + pinNumber(pin) });
  if (picked.general) Object.assign(picked.general, { sent: true, send, ref: 'general' });
  if (picked.pick) Object.assign(picked.pick, { sent: true, send, ref: 'pick' });
  if (picked.words?.length) tellWords();
  if (picked.told) notes.told = picked.told;
  return send;
}

// The message with its send's id on the line after Round:, which inbox.mjs and the studio server read.
function withSendId(text, send) {
  if (!send) return text;
  const lines = text.split('\n');
  const at = lines.findIndex(function isRound(line) { return line.startsWith('Round: '); });
  lines.splice(at < 0 ? 1 : at + 1, 0, 'Send id: ' + send);
  return lines.join('\n');
}

// What Send sends: the notes not sent yet, or all of them again when every note went, and the pick,
// which goes with every send while there is one; in a blockout round with variants, the variant on
// screen when none is picked. goBack sends only new notes, even when there are none.
function outgoing(goBack) {
  const fresh = unsentNotes();
  const pick = sendPick();
  const isFresh = countNotes(fresh) > 0 || pick?.sent === false;
  return { ...(isFresh || goBack ? fresh : { general: notes.general, pins: notes.pins }), pick: pick ?? null, isFresh };
}

// Sends a message to the agent: to its waiting inbox.mjs; else to the studio server, which saves it and
// hands it to the agent while it listens; else, the last resort, to the clipboard, and it says so.
// The toast names what went, amount, and ends with after; expect is { send, next }, the send's id from
// markSent and the round file that lands, or null for a final, for the status bar. The id goes only to
// an inbox or the studio server, which record it: nothing records a message pasted in a chat.
async function deliver(message, amount, after, expect) {
  const text = withSendId(message, expect.send);
  const sent = SERVED ? await deliverServed(text) : await deliverFromFile(text);
  if (sent.via === 'agent') showToast('Sent ' + amount + ' to ' + sent.to + '.' + after);
  else if (sent.via === 'queue') showToast('Saved ' + amount + '. ' + capitalize(agentName()) + ' gets your message when it listens again.' + after);
  else await copyOut(message, 'Couldn\'t reach your agent. The message is copied: paste it in its chat.' + after);
  setOutbox({ ...expect, from: HERE, via: sent.via, to: sent.to ?? agentName(), at: Date.now() });
  renderSendButtons();
}

// From a file: the inbox.mjs this page knows, then the studio server on this Mac, which saves the notes
// and hands them to the agent that listens, if one does.
async function deliverFromFile(text) {
  // The helper is let go once it takes the notes, so its name is read first.
  const name = agentName();
  if (inbox && await postToAgent(text)) return { via: 'agent', to: name };
  return studioSaid(await askStudio('notes', { round: ROUND, text }));
}

// Served: the server saves the message, hands it to the agent while it listens, and says which.
async function deliverServed(text) {
  try {
    const response = await studioFetch('/notes', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ round: ROUND, text }) });
    return studioSaid(response.ok ? await response.json() : null);
  }
  catch {
    return { via: 'copy' };
  }
}

// The studio server's answer to a send: { via: 'agent', to } once the agent has it, { via: 'queue' }
// saved for it, or { via: 'copy' } when the server did not take it.
function studioSaid(answer) {
  if (answer?.via === 'agent') return { via: 'agent', to: answer.to || agentName() };
  return { via: answer?.via === 'queue' ? 'queue' : 'copy' };
}

// The studio server's file route, for a page opened from its file: GET status, or POST notes. Its
// answer, or null when it did not answer.
async function askStudio(path, body) {
  if (SERVED || !studioServer) return null;
  try {
    const response = await fetch(studioUrl('/' + path), body ? { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) } : {});
    return response.ok ? await response.json() : null;
  }
  catch {
    return null;
  }
}

// Asks the studio server whether an agent listens, for the line under Send and the status bar.
async function checkStudio() {
  studioAsked = Date.now();
  const answer = await askStudio('status');
  if (JSON.stringify(answer) === JSON.stringify(studioAnswer)) return;
  studioAnswer = answer;
  renderSendButtons();
}

// Puts a message on the clipboard and says so, or shows it to copy when the browser blocks the clipboard.
// A phone shows it at once, with a Copy button: a clipboard write can fail there unseen.
async function copyOut(text, copied) {
  if (!phoneLayout() && await writeClipboard(text)) {
    showToast(copied);
    return;
  }
  copyText.value = text;
  copyDialog.hidden = false;
  document.dispatchEvent(new CustomEvent('studio:copy'));
  copyText.focus();
  copyText.select();
}

// Sends what outgoing() picks. goBack sends even with no notes: it asks the agent to start the next
// round from this older one. Any other send from an older round asks first.
async function sendNotes(goBack, confirmed) {
  // The Review page sends with Make variants, which carries the notes.
  if (IMPROVE && ROUND === 'now') {
    openPrimary();
    return;
  }
  closeNote(true);
  if (BOARD && !await wordsSettled()) return;
  const picked = outgoing(goBack);
  const count = countNotes(picked);
  if (!count && !picked.pick && !goBack) {
    showToast('No notes yet. Press C, then click a ' + WORDS.item + '.');
    return;
  }
  if (isOlderRound() && !goBack && !confirmed) {
    openSendConfirm(picked);
    return;
  }
  // In a blockout the variant on screen, taken as the pick, is the round's pick from now on.
  if (picked.pick && picked.pick !== notes.pick) notes.pick = picked.pick;
  const text = agentMessage(picked);
  const send = markSent(picked);
  saveNotes();
  renderRounds();
  const parts = [count ? count + ' ' + noteWord(picked, count) : '', picked.pick ? decisionName(picked.pick) : ''].filter(Boolean);
  const amount = parts.length ? parts.join(' and ') + (picked.isFresh ? '' : ' again') : 'a request to continue from ' + roundLabel(HERE);
  const textOnly = picked.pins.length > 0 && picked.pins.every(isTextPin) && !picked.general && !picked.pick;
  const expect = textOnly ? { send, next: HERE } : { send, next: nextRoundName() + '.html' };
  await deliver(text, amount, parts.length && isOlderRound() ? ' The next round starts from ' + roundLabel(HERE) + '.' : '', expect);
}

// "C Unit first" for C-unit-first: the variant as the panel shows it.
function variantName(name) {
  const parts = labelParts(name, VARIANT_PATTERN, 'mark');
  return (parts.mark ? parts.mark + ' ' : '') + parts.text;
}

// What a sent pick is, in a toast: "your pick of B Counter", "your approval of the script".
function decisionName(pick) {
  return { pick: 'your pick of ' + variantName(pick.variant), picture: 'this picture of ' + variantName(pick.variant), script: 'your approval of the script', sound: 'your approval of the sound', frames: 'your approval of the frames', variants: 'the pins to fix in 3 variants', rethink: 'your ask for 3 concepts' }[pickKind(pick)];
}

// The step bar's primary: on an older round it goes to the newest; a storyboard's Next opens its view;
// else it is the step's own action.
function onStepPrimary() {
  const action = primaryAction();
  if (isOlderRound()) goToRound(newestRound());
  else if (action?.kind === 'next') openStepView(action.view);
  else openPrimary();
}

// A step of the storyboard's step bar, or Next, opens its view; on a phone, the step sheet closes.
function openStepView(view) {
  if (phoneLayout()) setStepOpen(false);
  if (DESIGN) setReadyOpen(view === 'ready');
  else setView(view);
}

// The step's own action, for the variant on screen. Make the picture runs Generate at once; the others
// open a confirm: the question, what happens next in plain words, for a final its screens, sizes or
// files, the notes that go with it, where it goes, and on an older round a warning. byKey, from key F,
// opens only a primary whose key is F. false when there is nothing to open.
function openPrimary(byKey, kind) {
  // The words a click on the button has just left are saved first, and counted.
  if (BOARD && wordsPending.size) {
    wordsSaving.then(function onSaved() { openPrimary(byKey, kind); });
    return true;
  }
  const group = groups[currentGroup];
  const action = kind ? { kind, key: null } : primaryAction();
  // Now on the canvas: the step's action is for a variant, so F says so.
  if (action?.disabled) {
    showToast(action.title);
    return true;
  }
  if (!group || !action?.kind || (byKey === true && action.key !== 'F')) return false;
  if (action.kind === 'generate') {
    if (!action.busy) generateImage();
    return true;
  }
  if (action.kind === 'ready') {
    setReadyOpen(true);
    return true;
  }
  if (action.kind === 'reel') {
    sendReelIdeas();
    return true;
  }
  if (action.kind === 'post') {
    if (!action.busy && !action.sent) approveAndSend();
    return true;
  }
  closeNote(true);
  toggleHelp(false);
  setRoundMenu(false, false);
  setRatioMenu(false, false);
  const result = action.kind === 'picture' || action.kind === 'pictureFinal' ? pictureToUse() : null;
  // "This picture" is the one on the canvas behind the confirm.
  if (result && (resultOnCanvas !== result || textOnCanvas)) setResultOnCanvas(result);
  primaryChoice = { kind: action.kind, group, result };
  const words = LOOP.primaries[action.kind];
  const about = result ? resultName(result.file) + ' of ' + variantName(group.name) + ', by ' + result.name + '. ' : '';
  document.getElementById('final-title').textContent = fillWords(words.ask, group.name);
  document.getElementById('final-next').textContent = about + fillWords(words.next, group.name) + (BOARD && action.kind === 'pick' ? toldAsk() : '');
  // Make variants and Rethink it list the pins they send, as files are for an export.
  const files = action.kind === 'final' && WORDS.skill === 'blockout' ? exportFiles(group) : IMPROVE && LOOP.primaries[action.kind]?.pins ? keptPinItems() : null;
  const listed = Boolean(files) || (action.kind === 'final' && !BOARD);
  document.getElementById('final-list-title').hidden = !listed || (Boolean(files) && !LOOP.primaries[action.kind]?.pins);
  document.getElementById('final-list-title').textContent = LOOP.primaries[action.kind]?.pins ?? WORDS.finalScreens;
  document.getElementById('final-screens').hidden = !listed;
  document.getElementById('final-screens').replaceChildren(...(files ?? (listed ? group.screens : [])).map(function makeScreenItem(screen) {
    const item = document.createElement('li');
    item.textContent = files ? screen : CANVAS ? shapeOf(sizeOf(screen.label, 'image')) + (TEXTS[screen.label] ? ', and with its text layer' : '') : labelParts(screen.screen, SCREEN_PATTERN).text;
    item.title = files ? (LOOP.primaries[action.kind]?.pins ? screen : FOLDER + '/final/' + screen.split(',')[0]) : screen.label;
    return item;
  }));
  const fresh = unsentNotes();
  const count = countNotes(fresh);
  const finalNotes = document.getElementById('final-notes');
  finalNotes.hidden = !count;
  finalNotes.textContent = count + ' new ' + noteWord(fresh, count) + (count === 1 ? ' goes' : ' go') + ' with it.';
  setConfirmReach(words.verb);
  finalDialog.hidden = false;
  document.getElementById('final-confirm').focus();
  return true;
}

// Send from an older round asks first: what goes, where the next round starts, and the warning.
function openSendConfirm(picked) {
  closeNote(true);
  toggleHelp(false);
  setRoundMenu(false, false);
  primaryChoice = { kind: 'send' };
  const count = countNotes(picked);
  document.getElementById('final-title').textContent = (sendName(picked) ?? 'Send') + '?';
  document.getElementById('final-next').textContent = 'Your agent builds ' + placeName(nextRoundName() + '.html') + ' from ' + placeName(HERE) + (picked.pick ? ', ' + variantName(picked.pick.variant) + ' only' : '') + (count ? ', with your ' + (count === 1 ? '' : count + ' ') + noteWord(picked, count) : '') + '.';
  for (const id of ['final-list-title', 'final-screens', 'final-notes']) document.getElementById(id).hidden = true;
  setConfirmReach('Send');
  finalDialog.hidden = false;
  document.getElementById('final-confirm').focus();
}

// The confirm's last lines: on an older round the warning, and where the message goes; and its button.
function setConfirmReach(verb) {
  const to = sendsTo();
  const older = document.getElementById('final-older');
  older.hidden = !isOlderRound();
  older.textContent = 'You\'re on ' + placeName(HERE) + '. ' + placeName(newestRound(), true) + ' is newer. Send from ' + placeName(HERE) + ' anyway?';
  document.getElementById('final-agent').textContent = { agent: capitalize(agentName()) + ' is listening, so this goes straight to it.', queue: capitalize(agentName()) + ' isn\'t listening now, so this is saved, and it gets it when it listens again.', copy: 'Couldn\'t reach anyone, so this copies the message for you to paste in your agent\'s chat.' }[to];
  document.getElementById('final-confirm').textContent = isOlderRound() ? verb + ' anyway' : verb + (to === 'copy' ? ' and copy' : ' and send');
}

// A blockout's export, by file in final/: each size's picture with its words when it has a text layer,
// its clean PNG and the one with labels, then the prompt and the layout.
function exportFiles(group) {
  const files = [];
  for (const screen of group.screens) {
    if (TEXTS[screen.label]) files.push(screen.label + '.with-text.png, the picture with its words and logo');
    files.push(screen.label + '.clean.png, the blockout for the image model', screen.label + '.png, the blockout with its labels');
  }
  files.push('prompt.md and layout.md');
  return files;
}

function closePrimary() {
  primaryChoice = null;
  finalDialog.hidden = true;
  (phoneLayout() ? document.getElementById('bar-action') : document.getElementById('step-primary')).focus();
}

// Cancel or Esc: nothing goes out.
function cancelPrimary() {
  closePrimary();
  followPendingRound();
}

// Confirm: one message with the decision and the notes not sent yet, by the same path as Send. Final
// is the round's final; Use this picture sends it for its words and logo, or with a bare brief as the
// final; the others are a pick, the concept used or the script or frames approved. A round built while
// the panel was open waits until the message is out.
async function sendPrimary() {
  const choice = primaryChoice;
  if (!choice) return;
  closePrimary();
  if (BOARD && !await wordsSettled()) return;
  if (BOARD && choice.kind === 'pick') useTold();
  if (choice.kind === 'send') {
    await sendNotes(false, true);
    followPendingRound();
    return;
  }
  const fresh = unsentNotes();
  const count = countNotes(fresh);
  let text;
  let what;
  let expect;
  if (choice.kind === 'final' || choice.kind === 'pictureFinal') {
    text = choice.result ? pictureFinalMessage(choice.group, fresh, choice.result) : finalMessage(choice.group, fresh);
    const send = markSent(fresh);
    notes.final = { variant: choice.group.name, ...(choice.result ? { picture: choice.result.file } : {}) };
    syncView();
    what = (WORDS.finalVerb === 'export' ? 'the export of ' : 'the final for ') + variantName(choice.group.name);
    expect = { send, next: null };
  }
  else {
    const pick = { variant: choice.group.name, sent: false, ...(choice.kind === 'script' ? { script: true } : choice.kind === 'sound' ? { sound: true } : choice.kind === 'soundLater' ? { sound: true, without: soundGap() } : choice.kind === 'frames' ? { frames: true } : choice.kind === 'picture' ? { picture: choice.result.file } : LOOP.primaries[choice.kind]?.pins ? { [choice.kind]: true, keep: keptNumbers() } : {}) };
    const picked = { ...fresh, pick, isFresh: true };
    text = choice.kind === 'picture' ? pictureMessage(picked, choice.result) : agentMessage(picked);
    notes.pick = pick;
    const send = markSent(picked);
    what = decisionName(pick);
    expect = { send, next: choice.kind === 'picture' ? HERE : choice.kind === 'rethink' ? 'concepts.html' : nextRoundName() + '.html' };
  }
  saveNotes();
  renderRounds();
  document.dispatchEvent(new CustomEvent('studio:pick'));
  await deliver(text, what + (count ? ' with ' + count + ' ' + noteWord(fresh, count) : ''), '', expect);
  followPendingRound();
}

// A storyboard's files for another editor, from Ready to post's Save these files: the job its Final
// sent, each shot's start picture and prompts, shots.md and script.md into final/, with the notes not
// sent yet, by the same path as Send, or copied when no one is listening. No confirm: the button says
// what it does, and the film is not part of it.
async function saveHandoff() {
  const group = groups[currentGroup];
  if (!group) return;
  closeNote(true);
  if (BOARD && !await wordsSettled()) return;
  const fresh = unsentNotes();
  const count = countNotes(fresh);
  const text = finalMessage(group, fresh);
  const send = markSent(fresh);
  saveNotes();
  renderRounds();
  await deliver(text, 'the files of ' + variantName(group.name) + ' for another editor' + (count ? ' with ' + count + ' ' + noteWord(fresh, count) : ''), '', { send, next: null });
  followPendingRound();
}

// "Use picture: round-2 B-closer, generated/round-2-B-closer-1.png": the picture, by its round, its
// size's label and its file.
function pictureLine(result) {
  return 'Use picture: ' + ROUND + ' ' + result.label + ', ' + 'generated/' + result.file;
}

// Use this picture: the picture to set the words and the logo on, the notes that go with it, and what
// the agent does next: the text layer from the brief, in this round, with no new round.
function pictureMessage(picked, result) {
  const { name, screen } = splitLabel(result.label);
  const flags = '--round ' + ROUND + ' --variant ' + name + (screen === 'Default' ? '' : ' --screen ' + screen) + ' --result ' + resultNumber(result.file);
  const lines = messageHead('Design notes from the ' + WORDS.skill + ' studio.');
  lines.push(pictureLine(result), ...noteLines(picked));
  if (countNotes(picked)) lines.push('', 'The notes above go with this picture: apply what the text layer can, and say in your reply which need a new picture.');
  lines.push('', 'Next: use the blockout skill, 4. Text and logo, without asking again. In ' + FOLDER + ', write ' + ROUND + '/' + result.label + '.text.json from the brief\'s Text and Logo lines, over generated/' + result.file + ', compose and check it with compose.mjs ' + FOLDER + ' ' + flags + ', log it in brief.md, then build ' + ROUND + ' again: it opens at the Text and logo step. Give the composed PNG\'s path in your reply.');
  return lines.join('\n') + '\n';
}

// Use this picture and export, when the brief has no words or logo: the final, with the picture as the
// finished image.
function pictureFinalMessage(group, picked, result) {
  const lines = finalMessage(group, picked).replace(/\n$/, '').split('\n');
  const at = lines.findIndex(function isRound(line) { return line.startsWith('Round: '); });
  lines.splice(at + 1, 0, pictureLine(result));
  lines[lines.length - 1] += ' The brief has no words or logo to set on it, so ' + FOLDER + '/generated/' + result.file + ' is the finished image: give its path too.';
  return lines.join('\n') + '\n';
}

function closeCopyDialog() {
  copyText.blur();
  copyDialog.hidden = true;
  followPendingRound();
}

function closeTopLayer() {
  if (closeImageView()) return true;
  if (openGenerateMenu()) setGenerateMenu(openGenerateMenu(), false, true);
  else if (!roundMenu.hidden) setRoundMenu(false, true);
  else if (!ratioMenu.hidden) setRatioMenu(false, true);
  else if (!downloadMenu.hidden) setDownloadMenu(false, true);
  else if (!copyDialog.hidden) closeCopyDialog();
  else if (!finalDialog.hidden) cancelPrimary();
  else if (!help.hidden) toggleHelp(false);
  else if (atlasConfirm) setAtlasConfirm(false);
  else if (editor) closeNote(false);
  else if (promptEditor) closePromptNote(false);
  else if (reframeShown()) clearReframe();
  else if (focusedChange) focusChange(null);
  else if (annotating) setAnnotating(false);
  else if (generating) generating.controller.abort();
  else return false;
  return true;
}

// Takes a KeyboardEvent or { key, code }. Returns true when the key did something.
function onKey(event) {
  const key = String(event.key);
  if (!modelMenu.hidden) return modelMenuKey(event);
  if (BOARD && boardKey(event)) return true;
  if (key === 'Escape') return closeTopLayer();
  if (!copyDialog.hidden || !finalDialog.hidden) return false;
  // In the count's list a digit picks how many; arrows move in either of Generate's menus.
  if (!countMenu.hidden && /^[1-4]$/.test(key)) { setImageCount(Number(key)); setGenerateMenu(countMenu, false, true); return true; }
  if ((key === 'ArrowUp' || key === 'ArrowDown') && openGenerateMenu()) { moveMenuFocus([...openGenerateMenu().querySelectorAll('button:not([hidden])')], key === 'ArrowUp' ? -1 : 1); return true; }
  if (key === '?') { toggleHelp(); return true; }
  if (IMPROVE && improveKey(event)) return true;
  if (key.toLowerCase() === 'f' && !event.shiftKey) return openPrimary(true);
  if (key.toLowerCase() === 'k' && !event.shiftKey) return pickVariant(currentGroup);
  if (key.toLowerCase() === 'c' && event.shiftKey) { setPinsShown(!pinsShown); return true; }
  if (key.toLowerCase() === 'c') { setAnnotating(!annotating); return true; }
  if (key.toLowerCase() === 'z') { toggleZoom(); return true; }
  if (key === ']') return toggleImagePanel();
  if (key.toLowerCase() === 'h' && !event.shiftKey) { if (!CHANGES) return false; setChangesShown(!changesShown); return true; }
  if (key.toLowerCase() === 'l') { toggleTheme(); return true; }
  if (key.toLowerCase() === 's' && CANVAS && !DESIGN) { downloadImage(event.shiftKey); return true; }
  if (key.toLowerCase() === 'e' && DESIGN && !event.shiftKey) { setEditing(!editing); return true; }
  if (key.toLowerCase() === 'g' && PROMPTS) { copyPrompt(); return true; }
  if (key.toLowerCase() === 'i' && GENERATED) { generateImage(); return true; }
  if (key.toLowerCase() === 'e' && GENERATED) { setModelMenu(true, true); return true; }
  if (key.toLowerCase() === 'b' && GENERATED) { toggleResult(); return true; }
  if (key.toLowerCase() === 't' && GENERATED && !BOARD) { toggleText(); return true; }
  if (key.toLowerCase() === 'r' && !event.shiftKey) { if (rounds.length < 2) return false; setRoundMenu(roundMenu.hidden, true); return true; }
  // Digits by key position, so 1 2 3 work on AZERTY without Shift.
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code || '')?.[1] ?? (/^[1-9]$/.test(key) ? key : null);
  if (digit && groups[digit - 1]) { showVariant(digit - 1); return true; }
  const device = DEVICE_KEYS[key.toLowerCase()];
  if (device) { setDevice(device); return true; }
  if (key === 'ArrowLeft' || key === 'ArrowRight') { stepRound(key === 'ArrowLeft' ? -1 : 1); return true; }
  if ((key === 'ArrowUp' || key === 'ArrowDown') && !roundMenu.hidden) { moveMenuFocus([...roundMenu.children], key === 'ArrowUp' ? -1 : 1); return true; }
  if ((key === 'ArrowUp' || key === 'ArrowDown') && !ratioMenu.hidden) { moveMenuFocus([...ratioMenu.querySelectorAll('.ratio-row')], key === 'ArrowUp' ? -1 : 1); return true; }
  if (key === 'ArrowUp' || key === 'ArrowDown') { stepScreen(key === 'ArrowUp' ? -1 : 1); return true; }
  return false;
}

// ⌘↵ or Ctrl+↵ sends, also while typing a note: the note is saved first.
function isSendKey(event) {
  return event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.altKey && copyDialog.hidden && finalDialog.hidden;
}

function isTyping(target) {
  return Boolean(target && (target.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && !target.readOnly)));
}

// rounds.js sits next to the round files; round.mjs rewrites it after every build.
window.designLabRounds = function onRounds(manifest) {
  const build = manifest.latest + '@' + manifest.built;
  if (seenBuild === null) seenBuild = build;
  // A round before this one built again, such as round 3 while this is round 4, is not where the work
  // goes on: the tab stays, and only the round list changes.
  if (build !== seenBuild && roundRank(manifest.latest) < roundRank(HERE)) seenBuild = build;
  if (build !== seenBuild) {
    // The new page says it is ready. A tab held by a dialog or a Generate says so here, with Open, and
    // moves once it is free; one making a clip or a voice waits for it, as Open would stop it.
    writeSession(LANDED_KEY, { file: manifest.latest, from: HERE });
    if (!holdsRound()) goToRound(manifest.latest);
    else if (pendingRound !== manifest.latest) {
      pendingRound = manifest.latest;
      if (BOARD && boardBusy()) showToast(placeName(manifest.latest, true) + ' is ready. It opens once nothing is being made.');
      else showToast(placeName(manifest.latest, true) + ' is ready.', { label: 'Open ' + placeName(manifest.latest), run: function openLanded() { goToRound(manifest.latest); } });
    }
    return;
  }
  rounds = manifest.rounds;
  document.body.dataset.live = 'true';
  if (JSON.stringify(rounds) === renderedRounds) return;
  renderedRounds = JSON.stringify(rounds);
  renderRounds();
};

function newestRound() {
  return rounds[rounds.length - 1]?.file ?? HERE;
}

function isOlderRound() {
  return newestRound() !== HERE;
}

// A round-<n>.html file's n. A concepts page has none: it comes before Round 1 and is not counted.
function roundNumber(file) {
  const number = /^round-(\d+)\.html$/.exec(file)?.[1];
  return number ? Number(number) : null;
}

// Where a page comes in the loop: the concepts 0, round-<n> n.
function roundRank(file) {
  return roundNumber(file) ?? 0;
}

// The newest round's number, the total in "Round 3 of 3"; 0 with only concepts.
function lastRoundNumber() {
  return Math.max(0, ...rounds.map(function numberOf(round) { return roundNumber(round.file) ?? 0; }));
}

// The next round's number comes after the newest, also when the user went back to an older one.
function nextRoundName() {
  return 'round-' + (Math.max(lastRoundNumber(), roundNumber(HERE) ?? 0) + 1);
}

// The round switcher in the top bar, and the strip that says when this round is an older one.
function renderRounds() {
  const switcher = document.getElementById('rounds');
  switcher.hidden = rounds.length < 2;
  document.body.dataset.rounds = String(!switcher.hidden);
  const index = rounds.findIndex(function isHere(round) { return round.file === HERE; });
  document.getElementById('round-current').textContent = roundLabel(HERE);
  const count = document.getElementById('round-count');
  count.hidden = roundNumber(HERE) === null;
  count.textContent = 'of ' + lastRoundNumber();
  document.getElementById('round-prev').disabled = index <= 0;
  document.getElementById('round-next').disabled = index < 0 || index >= rounds.length - 1;
  if (switcher.hidden) setRoundMenu(false, false);
  roundMenu.replaceChildren(...rounds.map(makeRoundRow).reverse());
  renderStep();
  const strip = document.getElementById('older-strip');
  strip.hidden = !isOlderRound();
  document.getElementById('older-text').textContent = 'This is ' + placeName(HERE) + (roundNumber(HERE) === null ? '' : ', an older round') + '. ' + placeName(newestRound(), true) + ' is the newest. What you send from here starts the next round from ' + placeName(HERE) + '.';
  document.getElementById('continue-here').textContent = 'Continue from ' + placeName(HERE);
  fit();
}

// inbox.js sits next to rounds.js; inbox.mjs writes it while it waits for notes. Served, serve.mjs
// answers it with what it knows.
window.designLabInbox = function onInbox(info) {
  let helper = SERVED || info?.token !== spentToken ? liveHelper(info) : null;
  if (!SERVED && helper && helper.token === lostHelper?.token) {
    if (Date.now() - lostHelper.at >= HELPER_RECHECK_MS) askLostHelper(helper);
    helper = null;
  }
  if (SERVED ? JSON.stringify(helper) === JSON.stringify(inbox) : helper?.token === inbox?.token && helper?.agent === inbox?.agent) return;
  setHelper(helper);
};

// studio.js sits next to inbox.js: the build writes where the studio server listens on this Mac and the
// key that lets this lab's file pages send it notes, or null with no server set up. Served pages need
// none: their server is the helper.
window.designLabStudio = function onStudio(info) {
  if (SERVED || JSON.stringify(info ?? null) === JSON.stringify(studioServer)) return;
  studioServer = info ?? null;
  renderGenerate();
  renderAtlas();
  document.dispatchEvent(new CustomEvent('studio:server'));
  if (studioServer && GENERATED) checkAtlas();
  if (studioServer || !studioAnswer) return;
  studioAnswer = null;
  renderSendButtons();
};

function loadScript(file, onDone) {
  const script = document.createElement('script');
  script.src = file + '?t=' + Date.now();
  script.onload = script.onerror = function onLoaded(event) {
    script.remove();
    onDone(event.type === 'load');
  };
  document.head.append(script);
}

// Every POLL_MS: inbox.js, status.js and rounds.js; from a file, studio.js and the studio server's word every
// STUDIO_POLL_MS. A tab coming back into view asks at once, as a hidden tab's timers slow down.
const STUDIO_POLL_MS = 10000;
let pollTimer = 0;
let pollEver = false;
function poll() {
  clearTimeout(pollTimer);
  pollTimer = 0;
  loadScript('inbox.js', function onInboxScript(loaded) {
    if (!loaded) window.designLabInbox(null);
  });
  if (!SERVED && Date.now() - studioAsked >= STUDIO_POLL_MS) {
    studioAsked = Date.now();
    loadScript('studio.js', function onStudioScript(loaded) {
      if (!loaded) window.designLabStudio(null);
      else if (studioServer) checkStudio();
    });
  }
  loadScript('status.js', function onStatusScript(loaded) {
    if (!loaded) renderAgentBar();
  });
  loadScript('rounds.js', function onRoundsScript(loaded) {
    if (!loaded) document.body.dataset.live = 'false';
    pollEver ||= loaded;
    if (pollEver && !pollTimer) pollTimer = setTimeout(poll, POLL_MS);
  });
}

// The screen is a srcdoc frame of this page, so the viewer can hear its keys and clicks itself.
// A lab's forwarded design-lab:key message is the fallback for keys; for clicks, the pin layer is.
frame.addEventListener('load', function onFrameLoad() {
  try {
    const screenWindow = frame.contentWindow;
    screenWindow.addEventListener('pointerdown', function onScreenDown() {
      setRoundMenu(false, false);
      setRatioMenu(false, false);
    });
    screenWindow.addEventListener('keydown', function onScreenKey(event) {
      if (isSendKey(event)) {
        event.preventDefault();
        sendNotes();
        return;
      }
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      if (onKey(event)) event.preventDefault();
    });
    // In annotate mode a click selects an element and never reaches the screen. Scroll still works.
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick']) {
      screenWindow.addEventListener(type, function onScreenPointer(event) {
        if (!annotating) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (type === 'click') selectElement(pickable(event.target), event.clientX / screenWindow.innerWidth, event.clientY / screenWindow.innerHeight);
      }, true);
    }
    screenWindow.addEventListener('pointermove', function onScreenHover(event) {
      const next = pickable(event.target) ?? (CANVAS ? WHOLE_SCREEN : null);
      if (!annotating || next === hovered) return;
      hovered = next;
      queuePositions();
    }, true);
    screenWindow.document.documentElement.addEventListener('mouseleave', function onScreenLeave() {
      hovered = null;
      queuePositions();
    });
    screenWindow.addEventListener('scroll', queuePositions, { capture: true, passive: true });
    screenWindow.addEventListener('resize', queuePositions);
    new screenWindow.MutationObserver(queuePositions).observe(screenWindow.document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    const cursor = screenWindow.document.createElement('style');
    cursor.textContent = 'html[data-design-annotate] * { cursor: crosshair !important; }';
    screenWindow.document.head.append(cursor);
    screenWindow.document.documentElement.toggleAttribute('data-design-annotate', annotating);
    listensInScreen = true;
  }
  catch {
    listensInScreen = false;
  }
  document.body.dataset.screenAccess = String(listensInScreen);
});

// In annotate mode the space round the screen stands for the whole screen.
stage.addEventListener('pointermove', function onStageHover(event) {
  const next = event.target === stage ? WHOLE_SCREEN : null;
  if (!annotating || hovered === next) return;
  hovered = next;
  queuePositions();
});
stage.addEventListener('pointerleave', function onStageLeave() {
  if (hovered !== WHOLE_SCREEN) return;
  hovered = null;
  queuePositions();
});
stage.addEventListener('click', function onStageClick(event) {
  if (annotating && event.target === stage) noteScreen();
});

pinLayer.addEventListener('click', function onPinLayerClick(event) {
  if (!annotating || event.target !== pinLayer) return;
  const box = pinLayer.getBoundingClientRect();
  selectElement(null, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
});

window.addEventListener('message', function onMessage(event) {
  if (event.source !== frame.contentWindow || !event.data) return;
  if (event.data.type === 'design-lab:ready') {
    groups = groupLabels(event.data.variants);
    document.body.dataset.screens = String(event.data.variants.some(function hasScreen(label) { return label.includes(SCREEN_SEPARATOR); }));
    // A tab and its Pick check are sibling buttons, as a button may not hold another.
    variantBar.replaceChildren(...groups.map(function makeVariantTab(group, index) {
      const button = makeTab(labelParts(group.name, VARIANT_PATTERN, 'mark'), index < 9 ? String(index + 1) : '', function onClick() { showVariant(index); });
      button.dataset.index = String(index);
      button.dataset.label = group.name;
      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'pick';
      pick.dataset.label = group.name;
      pick.innerHTML = PICK_ICON;
      pick.addEventListener('click', function onPick() { pickVariant(index); });
      const tab = document.createElement('div');
      tab.className = 'tab';
      tab.append(button, pick);
      return tab;
    }));
    if (IMPROVE) addNowTab();
    // A round built again without the picked variant drops the pick.
    if (notes.pick && !groups.some(function isPicked(group) { return group.name === notes.pick.variant; })) notes.pick = null;
    renderPick();
    renderSendButtons();
    // A reload keeps the view the user chose, and its result, while the round is at the same step.
    if (Object.hasOwn(LOOP.states, start.get('k') ?? '') && VIEWS.includes(start.get('w'))) userView = { state: start.get('k'), view: start.get('w') };
    show(Math.min(currentGroup, groups.length - 1), currentScreen);
    if (IMPROVE) restoreImprove(start);
    const kept = shownView() === 'result' && start.get('r') ? labelResults(currentLabel()).find(function isKept(result) { return String(resultNumber(result.file)) === start.get('r'); }) : null;
    if (kept && kept !== resultOnCanvas) setResultOnCanvas(kept);
    fit();
    document.body.dataset.ready = 'true';
  }
  if (event.data.type === 'design-lab:key' && !listensInScreen) onKey(event.data);
});

document.querySelector('[data-design-devices]').addEventListener('click', function onDevice(event) {
  const device = event.target.closest('button')?.dataset.device;
  if (device) setDevice(device);
});

annotateButton.addEventListener('click', function onAnnotateButton() {
  if (!annotating && typeof toggleNoteMenu === 'function') toggleNoteMenu();
  else setAnnotating(!annotating);
});
zoomButton.addEventListener('click', toggleZoom);
document.getElementById('download-clean').addEventListener('click', function onDownloadClean() { downloadImage(false); });
downloadMore.addEventListener('click', function onDownloadMore() { setDownloadMenu(downloadMenu.hidden, true); });
document.getElementById('download-labels').addEventListener('click', function onDownloadLabels() {
  setDownloadMenu(false, true);
  downloadImage(true);
});
document.getElementById('prompt-copy').addEventListener('click', function onPromptCopy() { copyPrompt(); });
wirePromptNoteButton(document.getElementById('prompt-note'), currentLabel, 'start');
document.getElementById('generate-button').addEventListener('click', function onGenerate() { generateImage(); });
for (const id of ['generate-cancel', 'generate-status-cancel']) document.getElementById(id).addEventListener('click', function onGenerateCancel() { generating?.controller.abort(); });
document.getElementById('generate-retry').addEventListener('click', function onRetry() { generateImage(); });
document.getElementById('generate-details-button').addEventListener('click', function onDetails() {
  if (generateEnd?.kind !== 'error') return;
  generateEnd.open = !generateEnd.open;
  renderGenerate();
});
countTrigger.addEventListener('click', function onCountTrigger() { setGenerateMenu(countMenu, countMenu.hidden, true); });
countMenu.addEventListener('click', function onCountRow(event) {
  const row = event.target.closest('[data-count]');
  if (!row) return;
  setImageCount(Number(row.dataset.count));
  setGenerateMenu(countMenu, false, true);
});
atlasMore.addEventListener('click', function onAtlasMore() { setGenerateMenu(atlasMenu, atlasMenu.hidden, true); });
document.getElementById('atlas-menu-change').addEventListener('click', function onMenuChange() {
  setGenerateMenu(atlasMenu, false, false);
  changeAtlasKey();
});
document.getElementById('atlas-menu-limit').addEventListener('click', function onMenuLimit() {
  setGenerateMenu(atlasMenu, false, false);
  setAtlasLimitOpen(true);
});
document.getElementById('atlas-limit-save').addEventListener('click', function onLimitSave() { saveAtlasLimit(typedLimit()); });
document.getElementById('atlas-limit-clear').addEventListener('click', function onLimitClear() { saveAtlasLimit(null); });
document.getElementById('atlas-limit-cancel').addEventListener('click', function onLimitCancel() { setAtlasLimitOpen(false); });
atlasLimitField.addEventListener('keydown', function onLimitKey(event) {
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    saveAtlasLimit(typedLimit());
  }
  else if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    setAtlasLimitOpen(false);
  }
});
document.getElementById('atlas-menu-remove').addEventListener('click', function onMenuRemove() {
  setGenerateMenu(atlasMenu, false, false);
  setAtlasConfirm(true);
});
document.getElementById('atlas-save').addEventListener('click', saveAtlasKey);
atlasEye.addEventListener('click', function onAtlasEye() { setKeyShown(atlasField.type === 'password'); });
atlasField.addEventListener('keydown', function onAtlasKey(event) {
  if (event.key === 'Enter' && !event.isComposing && !event.metaKey && !event.ctrlKey) {
    event.preventDefault();
    saveAtlasKey();
  }
  else if (event.key === 'Escape' && atlasChanging) {
    event.preventDefault();
    cancelAtlasChange();
  }
});
// The line under the field is about what was there: it goes once the key is edited.
atlasField.addEventListener('input', function onAtlasInput() {
  if (!atlasMessage) return;
  atlasMessage = '';
  renderAtlas();
});
document.getElementById('atlas-cancel').addEventListener('click', cancelAtlasChange);
document.getElementById('atlas-confirm-cancel').addEventListener('click', function onAtlasKeep() { setAtlasConfirm(false); });
document.getElementById('atlas-confirm-remove').addEventListener('click', removeAtlasKey);
modelTrigger.addEventListener('click', function onModelTrigger() { setModelMenu(modelMenu.hidden, true); });
modelList.addEventListener('pointermove', function onModelHover(event) {
  const row = event.target.closest('[role="option"]');
  if (row && row.dataset.id !== activeModel) setActiveModel(row.dataset.id);
});
modelList.addEventListener('click', function onModelRow(event) {
  const row = event.target.closest('[role="option"]');
  if (!row || row.dataset.fits === 'false') return;
  pickModel(row.dataset.id);
  setModelMenu(false, true);
});
// The list follows its trigger when the panel scrolls or the window changes size.
document.getElementById('image-scroll').addEventListener('scroll', placeModelMenu, { passive: true });
window.addEventListener('resize', placeModelMenu);
document.getElementById('generate-count').addEventListener('click', function onCount(event) {
  const count = Number(event.target.closest('button')?.dataset.count);
  if (count) setImageCount(count);
});
document.getElementById('image-hide').addEventListener('click', function onImageHide() { setImagePanel(false, true); });
document.getElementById('image-rail').addEventListener('click', function onImageRail() { setImagePanel(true, true); });
document.getElementById('show-blockout').addEventListener('click', function onShowBlockout() {
  if (BOARD) setResultMode(false);
  else if (resultOnCanvas || textOnCanvas) setResultOnCanvas(null);
});
document.getElementById('show-result').addEventListener('click', function onShowResult() {
  if (BOARD) {
    setResultMode(true);
    return;
  }
  if (textOnCanvas) setTextOnCanvas(false);
  if (!resultOnCanvas) toggleResult();
});
document.getElementById('show-text').addEventListener('click', function onShowText() { if (!textOnCanvas) setTextOnCanvas(true); });
document.getElementById('picture-fold').addEventListener('click', function onPictureFold() { setPictureOpen(!pictureOpen); });
// A note on the picture's prompt, opened from the Notes list, opens the fold it is in.
document.addEventListener('studio:prompt', function onPrompt(event) { if (!isTextKind(event.detail.kind)) setPictureOpen(true); });
document.getElementById('result-download').addEventListener('click', function onResultDownload() { downloadResult(); });
document.getElementById('pins-toggle').addEventListener('click', function onPinsToggle() { setPinsShown(!pinsShown); });
changesButton.addEventListener('click', function onChangesButton() { setChangesShown(!changesShown); });
document.getElementById('changes-collapse').addEventListener('click', function onChangesFold() { setChangesFolded(changesPanel.dataset.folded !== 'true', true); });
sendButton.addEventListener('click', function onSendButton() { sendNotes(false); });
document.getElementById('pick-clear').addEventListener('click', function onPickClear() { setPick(null); });
document.getElementById('pick-this').addEventListener('click', function onPickThis() { pickVariant(currentGroup); });
document.getElementById('step-primary').addEventListener('click', onStepPrimary);
// Make the picture follows Generate wherever it was pressed: its seconds while it runs, then the picture's
// own step once a result is in.
new MutationObserver(function onGenerateState() { renderStep(); }).observe(document.getElementById('generate'), { attributes: true, attributeFilter: ['data-state'] });
document.addEventListener('studio:results', function onResults() { renderStep(); });
// In a blockout Send names the variant on screen, so it follows a variant switch.
document.addEventListener('studio:show', function onShow() { if (implicitPick()) renderSendButtons(); });
document.getElementById('step-own').addEventListener('click', function onStepOwn() { openPrimary(); });
document.getElementById('final-confirm').addEventListener('click', sendPrimary);
document.getElementById('final-cancel').addEventListener('click', cancelPrimary);
finalDialog.addEventListener('click', function onFinalBackdrop(event) { if (event.target === finalDialog) cancelPrimary(); });
roundTrigger.addEventListener('click', function onRoundTrigger() { setRoundMenu(roundMenu.hidden, true); });
document.getElementById('round-prev').addEventListener('click', function onRoundPrev() { stepRound(-1); });
document.getElementById('round-next').addEventListener('click', function onRoundNext() { stepRound(1); });
document.addEventListener('pointerdown', function onOutsideMenu(event) {
  // Light or dark keeps an open menu open, to see it in the other mode.
  if (event.target.closest('#theme-button')) return;
  if (!roundMenu.hidden && !document.getElementById('rounds').contains(event.target)) setRoundMenu(false, false);
  if (!ratioMenu.hidden && !document.getElementById('ratio').contains(event.target)) setRatioMenu(false, false);
  if (!downloadMenu.hidden && !document.getElementById('download').contains(event.target)) setDownloadMenu(false, false);
  if (!modelMenu.hidden && !modelPicker.contains(event.target)) setModelMenu(false, false);
  if (!countMenu.hidden && !countMenu.contains(event.target) && !countTrigger.contains(event.target)) setGenerateMenu(countMenu, false, false);
  if (!atlasMenu.hidden && !atlasMenu.contains(event.target) && !atlasMore.contains(event.target)) setGenerateMenu(atlasMenu, false, false);
});
ratioTrigger.addEventListener('click', function onRatioTrigger() { setRatioMenu(ratioMenu.hidden, true); });
// Esc also closes the menu from a Custom field, where other keys type.
ratioMenu.addEventListener('keydown', function onRatioMenuKey(event) {
  if (event.key !== 'Escape') return;
  event.preventDefault();
  event.stopPropagation();
  setRatioMenu(false, true);
});
document.getElementById('ratio-custom').addEventListener('submit', function onCustomRatio(event) {
  event.preventDefault();
  const size = ['ratio-width', 'ratio-height'].map(function sideOf(id) { return Number(document.getElementById(id).value); });
  setRatioMenu(false, true);
  pickRatio(null, size);
});
document.getElementById('reframe-change').addEventListener('click', function onReframeChange() { noteRatio('change'); });
document.getElementById('reframe-add').addEventListener('click', function onReframeAdd() { noteRatio('add'); });
document.getElementById('continue-here').addEventListener('click', function onContinueHere() { sendNotes(true); });
generalButton.addEventListener('click', function onGeneralButton() { openGeneral(generalButton); });
screenButton.addEventListener('click', noteScreen);
// The note box's images: its tray under the text, and paste and drop on the box.
const noteTray = imageTray(function noteDraft() { return editor; }, function onNoteImages(changed, open) {
  if (changed && open?.kept) {
    open.kept.sent = false;
    saveNotes();
  }
  placeNoteBox();
});
noteText.after(noteTray.tray);
wireImageDrops(noteBox, noteText, noteTray);
noteBox.addEventListener('submit', function onNoteSubmit(event) {
  event.preventDefault();
  closeNote(true);
});
document.getElementById('note-cancel').addEventListener('click', function onNoteCancel() { closeNote(false); });
noteDelete.addEventListener('click', deleteNote);
noteText.addEventListener('input', function onNoteInput() { if (editor) renderNoteHint(); });
noteText.addEventListener('keydown', function onNoteKey(event) {
  if (event.key === 'Escape') {
    event.preventDefault();
    closeNote(false);
  }
  else if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    closeNote(true);
  }
});
document.getElementById('copy-close').addEventListener('click', closeCopyDialog);
copyDialog.addEventListener('click', function onCopyBackdrop(event) { if (event.target === copyDialog) closeCopyDialog(); });
document.getElementById('help-button').addEventListener('click', function onHelpButton() { toggleHelp(); });
// toggleTheme and applyTheme come from viewer.html's head script, which set the theme before the first paint.
document.getElementById('theme-button').addEventListener('click', toggleTheme);
applyTheme();
help.addEventListener('click', function onHelpBackdrop(event) { if (event.target === help) toggleHelp(false); });

window.addEventListener('keydown', function onKeydown(event) {
  if (isSendKey(event)) {
    event.preventDefault();
    sendNotes();
    return;
  }
  if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
  if (onKey(event)) event.preventDefault();
});

window.addEventListener('resize', fit);
// The canvas fits again whenever its room changes: a panel shown or hidden, the older-round strip.
new ResizeObserver(function onStageResize() { fit(); }).observe(stage);
// A reload while a note is open keeps what was typed.
window.addEventListener('pagehide', function onPageHide() { if (editor) commitNote(); });

// A round this tab moved to as it landed says it is ready; a send still out keeps its line, which turns
// late on its own.
sayLanded();
if (outbox) setOutbox(outbox);
if (MEDIUM) startDesign();
if (CAPTIONS) startReady();
if (IMPROVE) startImprove();
// verify.mjs drives the page with Playwright; a round built meanwhile must not move it.
if (!navigator.webdriver) {
  poll();
  document.addEventListener('visibilitychange', function onVisible() { if (document.visibilityState === 'visible' && pollEver) poll(); });
}
