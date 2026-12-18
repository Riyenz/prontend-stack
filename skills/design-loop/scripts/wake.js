// Wake the agent, the last section of the status bar's queue and the studio's own page, wake.html: one
// row per Orca bot the studio sends to, this lab's first, each in one state. Not linked: a field to paste
// the link of the bot's automation in Orca and Save; Linked, with Test, which sends a test the bot wakes
// with, and a quiet Remove. One quiet line under the heading says where the link comes from, while a bot
// is not linked. The studio server keeps each link in the Mac's Keychain (wake.mjs): the page sends a
// link once, in a POST body, and learns only whether a bot is linked. A link is saved or removed on
// the Mac alone, as the Atlas Cloud key is; a phone sees the states and may test. Loaded after
// viewer.js, or the page's own script: it uses their askStudioJson, studioKnown, keyFromHere and
// showToast.

const WAKE_HINT = 'Paste the link from the automation\'s card in Orca. Until then, notes are copied for you to paste.';
const WAKE_HINT_PHONE = 'Paste the link from the automation\'s card in Orca, on your Mac. Until then, notes are copied for you to paste.';

// The bots as the studio last said, [{ to, name, linked, here }], or null before it said.
let wakeBots = null;
// What each bot's row is doing now, by its address: 'save', 'test' or 'remove'.
const wakeBusy = {};
// The line under a row after a press, the row's only line: { text, state }, state 'done' or 'problem'.
const wakeLines = {};
// Each bot's paste field, kept across draws, so a link half typed stays.
const wakeFields = new Map();

// The queue opened: ask the studio which bots it sends to and whether each is linked.
async function loadWake() {
  if (!studioKnown()) {
    wakeBots = null;
    renderWake();
    return;
  }
  const answer = await askStudioJson('/wake/status');
  if (Array.isArray(answer?.bots)) wakeBots = answer.bots;
  renderWake();
}

function wakeElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function wakeField(bot) {
  let field = wakeFields.get(bot.to);
  if (field) return field;
  field = wakeElement('input', 'wake-field');
  Object.assign(field, { type: 'password', autocomplete: 'off', spellcheck: false, placeholder: 'Paste the link' });
  for (const [name, value] of [['autocapitalize', 'off'], ['autocorrect', 'off'], ['data-1p-ignore', ''], ['data-lpignore', 'true'], ['data-bwignore', ''], ['data-form-type', 'other'], ['aria-label', bot.name + '\'s link from Orca']]) field.setAttribute(name, value);
  field.addEventListener('keydown', function onWakeKey(event) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    saveWakeLink(bot.to);
  });
  wakeFields.set(bot.to, field);
  return field;
}

function wakeButton(label, className, run, busy) {
  const button = wakeElement('button', className, label);
  button.type = 'button';
  button.disabled = Boolean(busy);
  button.addEventListener('click', run);
  return button;
}

function wakeRow(bot) {
  const row = wakeElement('li', 'wake-row');
  row.dataset.state = bot.linked ? 'linked' : 'unlinked';
  row.dataset.bot = bot.to;
  const busy = wakeBusy[bot.to];
  const head = wakeElement('div', 'wake-head');
  head.append(wakeElement('span', 'wake-name', bot.name));
  row.append(head);
  if (bot.linked) {
    const chip = wakeElement('span', 'note-chip', 'Linked');
    chip.dataset.state = 'answered';
    head.append(chip, wakeButton(busy === 'test' ? 'Sending…' : 'Test', 'text-button wake-test', function onTest() { testWake(bot.to); }, busy));
    if (keyFromHere()) head.append(wakeButton(busy === 'remove' ? 'Removing…' : 'Remove', 'text-button wake-remove', function onRemove() { removeWake(bot.to); }, busy));
  }
  else if (!keyFromHere()) {
    const chip = wakeElement('span', 'note-chip', 'Not linked');
    chip.dataset.state = 'sent';
    head.append(chip);
  }
  else {
    const form = wakeElement('div', 'wake-form');
    const field = wakeField(bot);
    field.disabled = busy === 'save';
    field.setAttribute('aria-invalid', String(wakeLines[bot.to]?.state === 'problem'));
    form.append(field, wakeButton(busy === 'save' ? 'Saving…' : 'Save', 'button primary wake-save', function onSave() { saveWakeLink(bot.to); }, busy));
    row.append(form);
  }
  const said = wakeLines[bot.to];
  const line = wakeElement('p', 'wake-line', said?.text ?? '');
  line.setAttribute('role', 'status');
  if (said) line.dataset.state = said.state;
  line.hidden = !said;
  row.append(line);
  return row;
}

function renderWake() {
  const section = document.getElementById('wake');
  if (!section) return;
  const bots = studioKnown() ? wakeBots ?? [] : [];
  section.hidden = !bots.length;
  const hint = document.getElementById('wake-hint');
  hint.textContent = keyFromHere() ? WAKE_HINT : WAKE_HINT_PHONE;
  hint.hidden = bots.every(function isLinked(bot) { return bot.linked; });
  // The page of its own says when the studio sends to no bot yet.
  const none = document.getElementById('wake-none');
  if (none) none.hidden = wakeBots === null || bots.length > 0;
  // A field drawn again keeps its focus.
  const focused = [...wakeFields.values()].find(function isFocused(field) { return field === document.activeElement; });
  document.getElementById('wake-list').replaceChildren(...bots.map(wakeRow));
  if (focused?.isConnected) focused.focus();
}

function botOf(to) {
  return wakeBots?.find(function isBot(bot) { return bot.to === to; }) ?? { to, name: to };
}

// Whether a press may go: one at a time per row.
function wakeFree(to) {
  return !wakeBusy[to] && studioKnown();
}

// A row's press is answered: the bots as the studio has them now, the line under it, and the page's
// own word on where Send goes, which follows whether this lab's bot is linked.
function wakeAnswered(to, answer, line) {
  delete wakeBusy[to];
  if (Array.isArray(answer?.bots)) wakeBots = answer.bots;
  if (line) wakeLines[to] = line;
  else delete wakeLines[to];
  renderWake();
  if (!SERVED) checkStudio();
}

async function saveWakeLink(to) {
  const field = wakeFields.get(to);
  if (!field || !wakeFree(to) || !keyFromHere()) return;
  if (!field.value.trim()) {
    wakeLines[to] = { text: 'Paste the link first.', state: 'problem' };
    renderWake();
    field.focus();
    return;
  }
  wakeBusy[to] = 'save';
  renderWake();
  const answer = await askStudioJson('/wake/link', { bot: to, link: field.value });
  if (Array.isArray(answer?.bots)) {
    field.value = '';
    wakeFields.delete(to);
    wakeAnswered(to, answer, null);
    showToast(botOf(to).name + ' is linked. Notes for ' + botOf(to).name + ' now wake it in Orca.');
    document.querySelector('#wake-list [data-bot="' + CSS.escape(to) + '"] .wake-test')?.focus();
    return;
  }
  wakeAnswered(to, null, { text: answer?.error ?? 'Couldn\'t reach the studio on this Mac. Ask your agent to start it: serve.mjs start.', state: 'problem' });
  wakeFields.get(to)?.focus();
}

async function testWake(to) {
  if (!wakeFree(to)) return;
  wakeBusy[to] = 'test';
  delete wakeLines[to];
  renderWake();
  const answer = await askStudioJson('/wake/test', { bot: to });
  wakeAnswered(to, null, answer?.sent ? { text: 'Sent, check Orca', state: 'done' } : { text: answer?.error ?? 'Couldn\'t reach the studio on this Mac.', state: 'problem' });
  if (!answer?.sent) loadWake();
}

async function removeWake(to) {
  if (!wakeFree(to) || !keyFromHere()) return;
  wakeBusy[to] = 'remove';
  renderWake();
  const answer = await askStudioJson('/wake/remove', { bot: to });
  if (Array.isArray(answer?.bots)) {
    wakeAnswered(to, answer, null);
    showToast('Removed ' + botOf(to).name + '\'s link. Notes for ' + botOf(to).name + ' are copied until you link it again.');
    return;
  }
  wakeAnswered(to, null, { text: answer?.error ?? 'Couldn\'t reach the studio on this Mac, so the link stays.', state: 'problem' });
}
