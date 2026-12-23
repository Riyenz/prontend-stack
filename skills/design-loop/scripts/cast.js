// The storyboard's Cast, added after board.js in a board round and drawn at the top of make.js's Make
// view: everyone who is in more than one shot, so each looks the same in every shot. Folded, it is a
// line a person, "Joy · no look yet · in shots 1, 2 and 3", which opens their card: their approved look,
// their name, the shots they are in and where their look stands, in plain words. Make draws 2 to 4
// options of the look on the picture model picked, with its price; Use this look under an option
// approves it, and Pick from pictures you made approves a picture of their shots already made, both at
// no cost. Pictures never wait for a look: a shot whose person has none says so in a calm line, and its
// picture describes them in words. cast.mjs does the work in the studio, as a job of board.js's,
// and builds the round again quietly; what it sends lands in place.

const CAST_COUNTS = [2, 3, 4];
const CAST_COUNT_KEY = 'prontend-studio:cast-count';
let castCount = 2;
try { castCount = CAST_COUNTS.includes(Number(localStorage.getItem(CAST_COUNT_KEY))) ? Number(localStorage.getItem(CAST_COUNT_KEY)) : 2; }
catch {}

// Whose card is open, and whose list of pictures made: a click on their line, or a link to them.
const castOpen = new Set();
const castPicking = new Set();
const castPickingAll = new Set();

// A person's jobs, Make and Use this look, share the board's line of jobs under this label.
function castLabel(id) {
  return 'cast:' + id;
}

// Where a person's look stands: { state, pill, tone, line, job }. state: making, failed, approved,
// pick (options, none approved) or none.
function castState(person) {
  const job = jobOf(castLabel(person.id), 'cast') ?? jobOf(castLabel(person.id), 'look');
  const ended = jobEnds.get(jobKey(castLabel(person.id), 'cast')) ?? jobEnds.get(jobKey(castLabel(person.id), 'look'));
  if (job) return { state: 'making', pill: job.state === 'waiting' ? 'Waiting in line' : job.starting ? 'Starting…' : job.kind === 'look' ? 'Saving…' : 'Making…', tone: job.state === 'waiting' ? 'muted' : 'accent', line: '', job };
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
  words.append(title, element('p', 'cast-hint', 'An approved look goes with every picture of the person, so they look the same in every shot.'));
  head.append(words, ...[castOpen.size ? castSettings() : null].filter(Boolean));
  const list = element('div', 'cast-list');
  for (const person of cast) {
    const item = element('div', 'cast-item');
    item.dataset.person = person.id;
    item.append(castRow(person), ...(castOpen.has(person.id) ? [castCard(person)] : []));
    list.append(item);
  }
  section.append(head, list);
  return section;
}

// "Joy · no look yet · in shots 1, 2 and 3": a person's line, which opens and closes their card.
function castRow(person) {
  const state = castState(person);
  const open = castOpen.has(person.id);
  const row = element('button', 'cast-row');
  row.type = 'button';
  row.dataset.state = state.state;
  row.dataset.focus = 'cast row ' + person.id;
  row.setAttribute('aria-expanded', String(open));
  const look = approvedLook(person);
  const face = element('span', 'cast-row-face');
  if (look) {
    const image = element('img');
    image.src = look.thumb ?? look.src;
    image.alt = '';
    face.append(image);
  }
  else face.append(element('span', 'cast-initial', person.name.charAt(0)));
  const said = state.state === 'approved' ? 'look approved ✓' : state.pill.charAt(0).toLowerCase() + state.pill.slice(1);
  const shots = castShots(person);
  const words = element('span', 'cast-row-words', person.name + ' · ' + said + ' · ' + shots.charAt(0).toLowerCase() + shots.slice(1));
  words.dataset.tone = state.tone;
  row.append(face, words, element('span', 'cast-row-more', open ? 'Close' : 'Open'));
  row.title = (open ? 'Close ' : 'Open ') + person.name + '\'s card';
  row.addEventListener('click', function onRow() {
    if (open) castOpen.delete(person.id);
    else castOpen.add(person.id);
    renderMakeView();
  });
  return row;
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
    image.src = look.thumb ?? look.src;
    image.alt = '';
    face.append(openLook(person, look.file, 'cast face ' + person.id, image, person.name + '\'s approved look', looksOf));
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
  else if (GENERATED) {
    const make = castMake(person, state);
    body.append(make, spendNote(make));
  }
  const made = madePictures(person);
  if (made.length && GENERATED) body.append(castPickMade(person));
  card.append(face, body);
  if (person.options.length) card.append(castOptions(person, state));
  if (made.length && castPicking.has(person.id)) card.append(castMade(person, made, state));
  return card;
}

// A person's options as large.js steps through them, newest first, the approved one chosen.
function looksOf(person) {
  const making = castState(person).state === 'making';
  return person.options.map(function asItem(option, index) {
    return { id: option.file, kind: 'picture', src: option.src, name: 'Look ' + (person.options.length - index), model: option.name, chosen: option.file === person.approved, use: making ? null : function use() { useLook(person.id, option.file); } };
  });
}

// The pictures made of a person's shots, the same way. Using one makes it an option, so the view closes.
function madeLooksOf(person) {
  const making = castState(person).state === 'making';
  return madePictures(person).map(function asItem(picture) {
    return { id: picture.file, kind: 'picture', src: picture.src, name: 'A picture of shot ' + picture.n, model: '', chosen: false, closes: true, use: making ? null : function use() { useAsLook(person.id, picture.file); } };
  });
}

// A look's image, which opens it large.
function openLook(person, file, focus, image, name, itemsOf) {
  const button = element('button', 'cast-open');
  button.type = 'button';
  button.dataset.focus = focus;
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-label', name + '. Open it large');
  button.title = 'Open it large';
  button.append(image);
  button.addEventListener('click', function onOpen() {
    openLarge({ title: person.name + '\'s look', items: function items() { return itemsOf(person); }, id: file, opener: focus, use: 'Use this look' });
  });
  return button;
}

// The pictures made of the shots a person is in, one a file: each shot's chosen picture first, then by
// shot this round's, newest first, and the takes of earlier rounds. [{ file, src, n, chosen }].
function madePictures(person) {
  const seen = new Set();
  const chosen = [];
  const others = [];
  const shots = person.shots.map(function shotOf(label) { return BOARD.shots[label]; }).filter(Boolean);
  for (const shot of shots) {
    const picture = chosenPicture(shot);
    if (!picture || seen.has(picture.file)) continue;
    seen.add(picture.file);
    chosen.push({ file: picture.file, src: picture.src, n: shot.n, chosen: true });
  }
  for (const shot of shots) {
    const takes = (shot.attempts?.picture ?? []).filter(function isMade(attempt) { return !attempt.error && attempt.src; });
    for (const picture of [...labelResults(shot.label), ...takes.map(function asPicture(attempt) { return { file: attempt.src.split('/').pop(), src: attempt.src }; })]) {
      if (seen.has(picture.file)) continue;
      for (const file of takeOf(shot, 'picture', picture.file)?.files ?? [picture.file]) seen.add(file);
      others.push({ file: picture.file, src: picture.src, n: shot.n, chosen: false });
    }
  }
  return [...chosen, ...others];
}

// Pick from pictures you made: opens the list of them under the card.
function castPickMade(person) {
  const open = castPicking.has(person.id);
  const button = element('button', 'tool quiet cast-pick-made', 'Pick from pictures you made');
  button.type = 'button';
  button.dataset.focus = 'cast pick ' + person.id;
  button.setAttribute('aria-expanded', String(open));
  button.title = 'Use a picture of ' + person.name + '\'s shots, already made, as their look. It costs nothing';
  button.addEventListener('click', function onPick() {
    if (open) castPicking.delete(person.id);
    else castPicking.add(person.id);
    renderMakeView();
  });
  return button;
}

// The pictures made of a person's shots, each with Use this look: the chosen ones, then Show all.
function castMade(person, made, state) {
  const box = element('div', 'cast-made');
  const all = castPickingAll.has(person.id) || made.every(function isChosen(picture) { return picture.chosen; });
  const list = element('ul', 'cast-options');
  list.setAttribute('aria-label', 'Pictures made of ' + person.name + '\'s shots');
  box.append(list);
  if (!all) {
    const more = element('button', 'text-button cast-made-all', 'Show all ' + made.length + ' pictures');
    more.type = 'button';
    more.dataset.focus = 'cast made all ' + person.id;
    more.addEventListener('click', function onAll() {
      castPickingAll.add(person.id);
      renderMakeView();
    });
    box.append(more);
  }
  for (const picture of made.filter(function isShown(item) { return all || item.chosen; })) {
    const item = element('li', 'cast-option cast-made-option');
    item.dataset.file = picture.file;
    const image = element('img');
    image.src = picture.src;
    image.alt = '';
    image.loading = 'lazy';
    const use = element('button', 'tool cast-made-use', 'Use this look');
    use.type = 'button';
    use.dataset.focus = 'cast made ' + picture.file;
    use.disabled = state.state === 'making';
    use.setAttribute('aria-label', 'Use ' + picture.file + ' as ' + person.name + '\'s look');
    use.addEventListener('click', function onUse() { useAsLook(person.id, picture.file); });
    item.append(openLook(person, picture.file, 'cast open ' + picture.file, image, 'The picture ' + picture.file + ' of shot ' + picture.n, madeLooksOf), element('p', 'cast-option-words', 'Shot ' + picture.n + (picture.chosen ? ' · chosen' : '')), use);
    list.append(item);
  }
  return box;
}

// Make 2 options · $0.08, Make 2 more, or Try again when the last didn't work.
function castMake(person, state) {
  const failed = state.state === 'failed';
  const label = failed ? 'Try again' : person.options.length ? 'Make ' + castCount + ' more' : 'Make ' + castCount + ' options';
  const button = mainButton(label, lookPrice() * castCount, person.options.length && !failed ? 'quiet' : 'primary');
  button.classList.add('cast-make');
  button.dataset.focus = 'cast make ' + person.id;
  button.title = castCount + ' options of ' + person.name + '\'s look with ' + modelChoice(pickedModel).name + ': the face and the whole outfit on a plain backdrop' + (studioKnown() ? '' : '. The studio isn\'t set up on this Mac, so this copies a message for your agent');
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
    image.src = option.thumb ?? option.src;
    image.alt = '';
    const about = element('p', 'cast-option-words', [option.name, option.cost ? money(option.cost) : ''].filter(Boolean).join(' · '));
    item.append(openLook(person, option.file, 'cast look ' + option.file, image, person.name + '\'s ' + option.file, looksOf), about);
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

// The Make view, scrolled to a person's card, open, which flashes: where "Approve her look" leads.
function showCastPerson(id) {
  castOpen.add(id);
  if (boardView !== 'make') setView('make');
  else renderMakeView();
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
    price: lookPrice() * count,
    path: '/cast',
    body: { round: ROUND, person: id, model: model.id, count },
    what: count + ' looks of ' + person.name,
    doing: 'Drawing ' + count + ' looks of ' + person.name + ' with ' + model.name,
    expected: pictureSeconds(model),
    offline: function offline() { copyCast(person, command, 'Make ' + count + ' options of ' + person.name + '\'s look with ' + model.name); },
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
    offline: function offline() { copyCast(person, command, 'Use ' + file + ' as ' + person.name + '\'s look'); },
    land: landApproval(person),
  });
}

// Use as Joy's look: a picture already made becomes the person's look, copied into the cast, at no cost.
function useAsLook(id, file) {
  const person = castPerson(id);
  if (!person) return;
  const command = 'cast.mjs ' + FOLDER + ' --round ' + ROUND + ' --person ' + id + ' --from-picture ' + file;
  startJob({
    label: castLabel(id),
    kind: 'look',
    model: { name: 'The studio' },
    path: '/cast',
    body: { round: ROUND, person: id, fromPicture: file },
    what: person.name + '\'s look',
    doing: 'Saving ' + person.name + '\'s look',
    done: 'Every picture of ' + person.name + ' is made with this look now.',
    expected: 4,
    offline: function offline() { copyCast(person, command, 'Use the picture ' + file + ' as ' + person.name + '\'s look'); },
    land: landApproval(person),
  });
}

// What lands when a look is approved: the look, a new option when it came from a picture, and the
// shots of the person as the round was built again, whose pictures send it and name it now.
function landApproval(person) {
  return function landLook(event) {
    const result = event.result;
    if (!result?.approved) return;
    if (event.shown && !person.options.some(function isSame(option) { return option.file === event.shown.file; })) person.options.unshift(event.shown);
    person.approved = result.file;
    castPicking.delete(person.id);
    for (const [label, built] of Object.entries(result.shots ?? {})) {
      const shot = BOARD.shots[label];
      if (!shot || !built.prompt) continue;
      shot.prompts.start = built.start;
      shot.parts = built.parts;
      PROMPTS[label] = built.prompt;
    }
  };
}

// With no studio server, a message that asks the agent to run cast.mjs.
function copyCast(person, command, what) {
  const message = [what + ' in ' + roundLabel(ROUND + '.html'), '', 'Video folder: ' + FOLDER, 'Round: ' + ROUND + ' (' + FOLDER + '/' + ROUND + '.html)', 'Person: ' + person.name + ' (' + person.id + ')', '', 'Next: use the storyboard skill. Run ' + command + '. It builds the round again, so the studio shows it.'].join('\n');
  copyToClipboard(message, 'message for your agent: the studio isn\'t set up on this Mac. Paste it into your agent');
}
