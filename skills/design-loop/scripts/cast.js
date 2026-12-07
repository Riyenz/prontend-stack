// The storyboard's Cast, added after board.js in a board round and drawn at the top of make.js's Make
// view: everyone who is in more than one shot, so each looks the same in every shot. A person's card
// shows their approved look, their name, the shots they are in and where their look stands, in plain
// words. Make draws 2 to 4 options of the look on the picture model picked, with its price; Use this
// look under an option approves it, which costs nothing. The shots whose picture sends a person's look
// wait for it, and their buttons say "Approve Mara's look first". cast.mjs does the work through the
// helper, as a job of board.js's, and builds the round again quietly; what it sends lands in place.

const CAST_COUNTS = [2, 3, 4];
const CAST_COUNT_KEY = 'prontend-studio:cast-count';
let castCount = 2;
try { castCount = CAST_COUNTS.includes(Number(localStorage.getItem(CAST_COUNT_KEY))) ? Number(localStorage.getItem(CAST_COUNT_KEY)) : 2; }
catch {}

// A person's jobs, Make and Use this look, share the board's line of jobs under this label.
function castLabel(id) {
  return 'cast:' + id;
}

// Where a person's look stands: { state, pill, tone, line, job }. state: making, failed, approved,
// pick (options, none approved) or none.
function castState(person) {
  const job = jobOf(castLabel(person.id), 'cast') ?? jobOf(castLabel(person.id), 'look');
  const ended = jobEnds.get(jobKey(castLabel(person.id), 'cast')) ?? jobEnds.get(jobKey(castLabel(person.id), 'look'));
  if (job) return { state: 'making', pill: job.state === 'waiting' ? 'Waiting in line' : job.kind === 'look' ? 'Saving…' : 'Making…', tone: job.state === 'waiting' ? 'muted' : 'accent', line: '', job };
  if (ended) return { state: 'failed', pill: 'Didn\'t work', tone: 'error', line: ended.text };
  if (approvedLook(person)) return { state: 'approved', pill: 'Approved ✓', tone: 'ok', line: 'Every picture of ' + person.name + ' is made with this look.' };
  if (person.options.length) return { state: 'pick', pill: 'Pick one', tone: 'accent', line: 'No look approved yet. Pick the one to keep with Use this look.' };
  return { state: 'none', pill: 'No look yet', tone: 'muted', line: 'No look yet. Make ' + CAST_COUNTS[0] + ' to ' + CAST_COUNTS[CAST_COUNTS.length - 1] + ' options, then pick one with Use this look.' };
}

// "In shots 1, 2 and 4".
function castShots(person) {
  const numbers = person.shots.map(function numberOf(label) { return BOARD.shots[label]?.n; }).filter(Boolean).map(String);
  if (!numbers.length) return 'In no shot yet';
  return 'In ' + (numbers.length === 1 ? 'shot ' : 'shots ') + listWords(numbers);
}

// What one option costs on the picture model picked.
function lookPrice() {
  return BOARD.castPrices?.[modelChoice(pickedModel).id] ?? 0;
}

function castStrip() {
  const cast = BOARD.cast ?? [];
  if (!cast.length || BOARD.stage !== 'board') return null;
  const section = element('section', 'cast');
  section.id = 'cast';
  section.setAttribute('aria-labelledby', 'cast-title');
  const head = element('div', 'cast-head');
  const words = element('div', 'cast-words');
  const title = element('h3', 'cast-title', 'Cast');
  title.id = 'cast-title';
  words.append(title, element('p', 'cast-hint', 'Each person\'s approved look goes with every picture of them, so they look the same in every shot.'));
  head.append(words, ...[castSettings()].filter(Boolean));
  const list = element('div', 'cast-list');
  for (const person of cast) list.append(castCard(person));
  section.append(head, list);
  return section;
}

// How many options Make draws, and on which model: the picture model picked for the shots.
function castSettings() {
  if (!GENERATED) return null;
  const settings = element('div', 'cast-settings');
  const count = element('div', 'segmented cast-count');
  count.setAttribute('role', 'group');
  count.setAttribute('aria-label', 'How many options a person');
  for (const number of CAST_COUNTS) {
    const button = element('button', '', String(number));
    button.type = 'button';
    button.dataset.focus = 'cast count ' + number;
    button.setAttribute('aria-pressed', String(castCount === number));
    button.setAttribute('aria-label', number + ' options');
    button.addEventListener('click', function onCount() {
      castCount = number;
      try { localStorage.setItem(CAST_COUNT_KEY, String(number)); }
      catch {}
      renderMakeView();
    });
    count.append(button);
  }
  const how = element('div', 'board-setting');
  how.append(element('span', 'board-label', 'Options'), count);
  settings.append(how, element('p', 'cast-model', 'On ' + modelChoice(pickedModel).name + ', the picture model'));
  return settings;
}

function castCard(person) {
  const state = castState(person);
  const card = element('article', 'cast-card');
  card.dataset.person = person.id;
  card.dataset.state = state.state;
  card.tabIndex = -1;
  card.setAttribute('aria-label', person.name);
  const look = approvedLook(person);
  const face = element('div', 'cast-face');
  if (look) {
    const image = element('img');
    image.src = look.src;
    image.alt = person.name + '\'s approved look';
    face.append(image);
  }
  else face.append(element('span', 'cast-initial', person.name.charAt(0)));
  const top = element('div', 'cast-card-top');
  const names = element('div', 'cast-names');
  names.append(element('h4', 'cast-name', person.name), element('p', 'cast-shots', castShots(person)));
  const pill = element('span', 'board-step-state cast-pill', state.pill);
  pill.dataset.tone = state.tone;
  top.append(names, pill);
  const body = element('div', 'cast-body');
  body.append(top, element('p', 'cast-look', person.look));
  const line = element('p', 'cast-line', state.line);
  if (state.state === 'failed') line.dataset.tone = 'error';
  body.append(line);
  if (state.job) body.append(progressRow(state.job));
  else if (GENERATED) body.append(castMake(person, state));
  card.append(face, body);
  if (person.options.length) card.append(castOptions(person, state));
  return card;
}

// Make 2 options · $0.08, Make 2 more, or Try again when the last didn't work.
function castMake(person, state) {
  const failed = state.state === 'failed';
  const label = failed ? 'Try again' : person.options.length ? 'Make ' + castCount + ' more' : 'Make ' + castCount + ' options';
  const button = mainButton(label, money(lookPrice() * castCount), person.options.length && !failed ? 'quiet' : 'primary');
  button.classList.add('cast-make');
  button.dataset.focus = 'cast make ' + person.id;
  button.title = castCount + ' options of ' + person.name + '\'s look with ' + modelChoice(pickedModel).name + ': the face and the whole outfit on a plain backdrop' + (inbox ? '' : '. No helper is running, so this copies a message for your agent');
  button.addEventListener('click', function onMake() { makeLooks(person.id); });
  return button;
}

// The options made, newest first, each with Use this look; the approved one says so.
function castOptions(person, state) {
  const list = element('ul', 'cast-options');
  list.setAttribute('aria-label', person.name + '\'s options');
  for (const option of person.options) {
    const approved = option.file === person.approved;
    const item = element('li', 'cast-option');
    item.dataset.file = option.file;
    item.dataset.approved = String(approved);
    const image = element('img');
    image.src = option.src;
    image.alt = person.name + ', ' + option.file;
    const about = element('p', 'cast-option-words', [option.name, option.cost === null || option.cost === undefined ? '' : money(option.cost)].filter(Boolean).join(' · '));
    item.append(image, about);
    if (option.stale) item.append(element('p', 'cast-option-words cast-stale', 'From an older description'));
    const use = element('button', approved ? 'tool quiet cast-use' : 'tool cast-use', approved ? 'Using this look ✓' : 'Use this look');
    use.type = 'button';
    use.dataset.focus = 'cast use ' + option.file;
    use.disabled = approved || state.state === 'making';
    use.setAttribute('aria-label', approved ? person.name + ' uses ' + option.file : 'Use ' + option.file + ' as ' + person.name + '\'s look');
    use.addEventListener('click', function onUse() { useLook(person.id, option.file); });
    item.append(use);
    list.append(item);
  }
  return list;
}

// The Make view, scrolled to a person's card, which flashes: where "Approve Mara's look first" leads.
function showCastPerson(id) {
  if (boardView !== 'make') setView('make');
  if (phoneLayout() && openSheet()) setSheet(null);
  const card = document.querySelector('.cast-card[data-person="' + CSS.escape(id) + '"]');
  if (!card) return;
  card.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  card.focus({ preventScroll: true });
  card.dataset.flash = 'true';
  setTimeout(function endFlash() { delete card.dataset.flash; }, QUOTE_FLASH_MS);
}

// ---- The jobs.

function makeLooks(id) {
  const person = castPerson(id);
  if (!GENERATED || !person) return;
  const model = modelChoice(pickedModel);
  const count = castCount;
  if (!atlasReady(lookPrice() * count)) return;
  const command = 'cast.mjs ' + FOLDER + ' --round ' + ROUND + ' --person ' + id + ' --model ' + model.id + ' --count ' + count;
  startJob({
    label: castLabel(id),
    kind: 'cast',
    thing: 'look',
    model,
    path: '/cast',
    body: { round: ROUND, person: id, model: model.id, count },
    what: count + ' looks of ' + person.name,
    doing: 'Drawing ' + count + ' looks of ' + person.name + ' with ' + model.name,
    expected: pictureSeconds(model),
    offline: function offline(gone) { copyCast(person, command, 'Make ' + count + ' options of ' + person.name + '\'s look with ' + model.name, gone); },
    land: function landLook(event) {
      if (!event.shown || person.options.some(function isSame(option) { return option.file === event.shown.file; })) return;
      person.options.unshift(event.shown);
    },
  });
}

// Use this look: cast.mjs saves it as the person's look, and the round's shots send it from now on.
function useLook(id, file) {
  const person = castPerson(id);
  if (!person) return;
  const command = 'cast.mjs ' + FOLDER + ' --round ' + ROUND + ' --person ' + id + ' --approve ' + file;
  startJob({
    label: castLabel(id),
    kind: 'look',
    model: { name: 'The studio' },
    path: '/cast',
    body: { round: ROUND, person: id, approve: file },
    what: person.name + '\'s look',
    doing: 'Saving ' + person.name + '\'s look',
    done: 'Every picture of ' + person.name + ' is made with this look now.',
    expected: 4,
    offline: function offline(gone) { copyCast(person, command, 'Use ' + file + ' as ' + person.name + '\'s look', gone); },
    land: function landApproval(event) {
      if (!event.result?.approved) return;
      person.approved = event.result.file;
      // The shots that send the look send this one now.
      for (const label of person.shots) {
        for (const reference of PROMPTS[label]?.references ?? []) {
          if (reference.kind === 'cast' && reference.id === person.id) reference.file = 'cast/' + event.result.file;
        }
      }
    },
  });
}

// With no helper, a message that asks the agent to run cast.mjs.
function copyCast(person, command, what, gone) {
  const message = [what + ' in ' + roundLabel(ROUND + '.html'), '', 'Video folder: ' + FOLDER, 'Round: ' + ROUND + ' (' + FOLDER + '/' + ROUND + '.html)', 'Person: ' + person.name + ' (' + person.id + ')', '', 'Next: use the storyboard skill. Run ' + command + '. It builds the round again, so the studio shows it.'].join('\n');
  copyToClipboard(message, 'message for your agent: ' + (gone ? 'its helper stopped' : 'no helper is running') + '. Paste it into your agent');
}
