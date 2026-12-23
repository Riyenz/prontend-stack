// The owner's rules, kept in the repo's brand file by the studio server (brand-api.mjs). In Changes from
// round N, the studio asks under a note or a pick what the agent proposed to keep, « Save as a brand
// rule? », with Save and Not this time. A note with no question has « Always do this », which saves its own
// words. Either then reads « Saved for every video », with Undo. « Your rules », a button in the top bar
// or a row under ⋯ on a phone, there only once a rule is, lists them, each with where it came from, Edit
// and Remove. It runs before viewer.js, so what it needs of the studio is read once the page is ready.

// The server's last answer, { rules, saved, asks }, or null while none came: then nothing here shows.
let brandAnswer = null;
// The rule taken out or being edited in the open list: { id, removed } or { id }.
let brandRemoved = null;
let brandEditing = null;
// The place of the note whose press failed, and why.
let brandTrouble = null;
let brandDialog = null;
let brandOpener = null;
const BRAND_ICON = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.25 2.25h7.5v11.5L8 11l-3.75 2.75z"/></svg>';

function brandNode(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function brandButton(className, text, onPress) {
  const button = brandNode('button', className, text);
  button.type = 'button';
  button.addEventListener('click', onPress);
  return button;
}

// What a rule is kept for, as this studio calls its pieces.
function brandKind() {
  return BOARD ? 'video' : CANVAS ? 'image' : 'screen';
}

// Asks the server and shows its answer. Throws, with why in plain words, when it did not take the ask.
async function askBrand(ask) {
  let response = null;
  try { response = await studioFetch('/brand', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ round: ROUND, ...ask }) }); }
  catch {}
  const answer = await response?.json().catch(function notJson() { return null; });
  if (!response?.ok) throw new Error(answer?.error ?? 'Not saved: the studio on ' + studioPlace() + ' did not answer. Try again.');
  brandAnswer = answer;
  renderBrand();
  return answer;
}

function renderBrand() {
  const count = brandAnswer?.rules.length ?? 0;
  for (const id of ['brand-button', 'more-brand']) document.getElementById(id).hidden = !count;
  renderChanges();
  if (brandDialog && !brandDialog.hidden) fillBrandList();
}

// ---- Always do this

// A change's row with what the owner can do with its note under it. The agent's question, when it has one,
// under a note or a pick; else, under a note applied in full, « Always do this ». Never both.
function withAlways(entry, row) {
  const index = CHANGES.notes.indexOf(entry);
  const ask = brandAnswer?.asks?.[index];
  const rule = brandAnswer?.rules.find(function isSaved(item) { return item.id === brandAnswer.saved[index]; });
  const canSave = entry.status === 'applied' && entry.note && ['pin', 'note'].includes(changeKind(entry));
  if (!brandAnswer || !(ask || canSave || (rule && entry.propose))) return row;
  const card = brandNode('div', 'change-entry');
  card.dataset.note = index;
  card.dataset.selected = row.getAttribute('aria-pressed');
  const line = brandNode('div', 'always-line');
  const press = function press(action) { return function onPress(event) { pressAlways(event.currentTarget, index, { action, index, note: entry.note }); }; };
  const more = function more(text) { line.append(brandNode('span', 'always-more', text)); };
  line.dataset.saved = String(Boolean(rule) || ask?.state === 'saved');
  if (rule || ask?.state === 'saved' || ask?.state === 'refused') {
    const said = brandNode('span', 'always-saved', ask?.state === 'refused' ? 'Not saved' : 'Saved for every ' + brandKind());
    said.setAttribute('role', 'status');
    line.append(said, brandButton('text-button always-undo', 'Undo', press('undo')));
    if (rule && entry.propose?.rule) more(rule.text);
    if (rule?.say) more('The voice says ' + rule.say.word + ' as “' + rule.say.spoken + '”.');
    if (rule?.replaced.length) more('It disagrees with an older rule, so this one wins and takes its place: ' + quoteAll(rule.replaced));
    if (ask) ask.lines.forEach(more);
  }
  else if (ask) {
    line.classList.add('ask-line');
    line.append(brandNode('span', 'ask-question', ask.question));
    for (const text of ask.lines) line.append(brandNode('span', 'ask-words', text));
    if (ask.replaces.length) more('It would replace: ' + quoteAll(ask.replaces));
    const answers = brandNode('div', 'ask-answers');
    answers.append(brandButton('button primary', 'Save', press('accept')), brandButton('button', 'Not this time', press('refuse')));
    line.append(answers);
  }
  else {
    const button = brandButton('text-button always-button', 'Always do this', press('save'));
    button.title = 'Save this note as a rule for every later piece';
    line.append(button);
  }
  if (brandTrouble?.index === index) line.append(brandNode('span', 'always-more always-trouble', brandTrouble.text));
  card.append(row, line);
  return card;
}

function quoteAll(texts) {
  return texts.map(function quote(text) { return '“' + text + '”'; }).join(', ');
}

async function pressAlways(button, index, ask) {
  if (button.disabled) return;
  button.disabled = true;
  brandTrouble = null;
  try { await askBrand(ask); }
  catch (error) {
    brandTrouble = { index, text: error.message };
    renderChanges();
  }
  // The row is drawn anew: the focus stays on what took the button's place.
  document.querySelector('.change-entry[data-note="' + index + '"] .always-line button')?.focus({ preventScroll: true });
}

// ---- Your rules

const brandDay = function brandDay(date) { return new Date(date + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };

// "From spring, round 4 · 2 Mar 2026 · Checked on every video": where a rule came from, in plain words.
function brandSource(rule) {
  const [piece, ...place] = (rule.from ?? '').split(', ');
  const from = piece ? 'From ' + piece.replace(/^[^/]*\//, '').replace(/-/g, ' ') + place.filter(function isRound(part) { return /^(?:round|from chat)/.test(part); }).map(function asPlace(part) { return ', ' + part; }).join('') : 'Written in the brand file';
  return [from, rule.date ? brandDay(rule.date) : '', rule.checked ? 'Checked on every video' : ''].filter(Boolean).join(' · ');
}

function fillBrandList() {
  const rows = brandAnswer.rules.map(brandRow);
  if (brandRemoved) rows.splice(Math.min(brandRemoved.at, rows.length), 0, removedRow());
  brandDialog.querySelector('.brand-list').replaceChildren(...rows);
}

function brandRow(rule) {
  const item = brandNode('li', 'brand-rule');
  if (brandEditing === rule.id) {
    item.append(brandForm(rule));
    return item;
  }
  item.append(brandNode('p', 'brand-words', (rule.name ? rule.name + ': ' : '') + rule.text));
  if (rule.say) item.append(brandNode('p', 'brand-from', 'The voice says ' + rule.say.word + ' as “' + rule.say.spoken + '”'));
  if (!rule.name) item.append(brandNode('p', 'brand-from', brandSource(rule)));
  const actions = brandNode('div', 'brand-actions');
  actions.append(
    brandButton('text-button', 'Edit', function onEdit() {
      brandEditing = rule.id;
      fillBrandList();
      brandDialog.querySelector('.brand-form textarea').focus();
    }),
    brandButton('text-button', 'Remove', async function onRemove() {
      const at = brandAnswer.rules.indexOf(rule);
      await tryBrand(async function remove() {
        const { removed } = await askBrand({ action: 'remove', id: rule.id });
        brandRemoved = { at, removed };
      });
      brandDialog.querySelector('.brand-removed button')?.focus();
    }));
  item.append(actions);
  return item;
}

function removedRow() {
  const item = brandNode('li', 'brand-rule brand-removed');
  item.append(brandNode('span', '', 'Removed'), brandButton('text-button', 'Undo', function onRestore() {
    const { removed } = brandRemoved;
    tryBrand(async function restore() {
      await askBrand({ action: 'restore', rule: removed });
      brandRemoved = null;
    });
  }));
  return item;
}

function brandForm(rule) {
  const form = brandNode('form', 'brand-form');
  const words = brandNode('textarea');
  words.value = rule.text;
  words.rows = 3;
  words.setAttribute('aria-label', rule.name ?? 'The rule');
  form.append(words);
  const spoken = rule.say ? brandNode('input') : null;
  if (spoken) {
    const label = brandNode('label', 'brand-from', 'The voice says ' + rule.say.word + ' as');
    spoken.type = 'text';
    spoken.value = rule.say.spoken;
    label.append(spoken);
    form.append(label);
  }
  const save = brandNode('button', 'button primary', 'Save');
  save.type = 'submit';
  const actions = brandNode('div', 'brand-actions');
  actions.append(save, brandButton('button', 'Cancel', stopBrandEdit));
  form.append(actions);
  form.addEventListener('submit', function onSave(event) {
    event.preventDefault();
    tryBrand(async function edit() {
      await askBrand({ action: 'edit', id: rule.id, words: words.value, ...(spoken ? { spoken: spoken.value } : {}) });
      brandEditing = null;
    });
  });
  return form;
}

function stopBrandEdit() {
  brandEditing = null;
  fillBrandList();
}

// Runs a press in the list; what went wrong shows at its foot, and the list stays as it was.
async function tryBrand(work) {
  const trouble = brandDialog.querySelector('.brand-trouble');
  trouble.textContent = '';
  try {
    await work();
    fillBrandList();
  }
  catch (error) { trouble.textContent = error.message; }
}

function setBrandOpen(open, opener) {
  brandDialog.hidden = !open;
  brandEditing = null;
  brandRemoved = null;
  if (!open) {
    renderBrand();
    return brandOpener?.checkVisibility() && brandOpener.focus();
  }
  brandOpener = opener;
  brandDialog.querySelector('.brand-trouble').textContent = '';
  fillBrandList();
  brandDialog.querySelector('h2').focus();
  tryBrand(function refresh() { return askBrand({ action: 'list' }); });
}

function buildBrandDialog() {
  const overlay = brandNode('div', 'overlay');
  overlay.id = 'brand-dialog';
  overlay.hidden = true;
  const card = brandNode('div', 'dialog brand-dialog');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'brand-title');
  const head = brandNode('div', 'brand-head');
  const title = brandNode('h2', '', 'Your rules');
  title.id = 'brand-title';
  title.tabIndex = -1;
  const close = brandButton('icon-button', '×', function onClose() { setBrandOpen(false); });
  close.setAttribute('aria-label', 'Close');
  head.append(title, close);
  const trouble = brandNode('p', 'brand-trouble');
  trouble.setAttribute('role', 'status');
  card.append(head, brandNode('p', 'brand-why', 'Your agent follows these on every new piece. Where two disagree, the newer one wins.'), brandNode('ol', 'brand-list'), trouble);
  overlay.append(card);
  overlay.addEventListener('pointerdown', function onOutside(event) { if (event.target === overlay) setBrandOpen(false); });
  document.body.append(overlay);
  return overlay;
}

// While the list is open its keys are its own: Esc puts an edit back or closes it, Tab stays in it, and no
// key of the studio runs behind it.
window.addEventListener('keydown', function onBrandKey(event) {
  if (!brandDialog || brandDialog.hidden) return;
  event.stopImmediatePropagation();
  if (event.key === 'Escape') {
    event.preventDefault();
    if (brandEditing) stopBrandEdit();
    else setBrandOpen(false);
  }
  else if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.target.matches('.brand-form textarea')) {
    event.preventDefault();
    event.target.form.requestSubmit();
  }
  else if (event.key === 'Tab') {
    const stops = [...brandDialog.querySelectorAll('button, textarea, input')];
    const edge = event.shiftKey ? stops[0] : stops.at(-1);
    if (document.activeElement !== edge && brandDialog.contains(document.activeElement)) return;
    event.preventDefault();
    stops.at(event.shiftKey ? -1 : 0).focus();
  }
}, true);

// Quiet when no studio answers, as a page opened from its file with none set up: then there is no button.
function loadBrand() {
  if (studioKnown()) askBrand({ action: 'list' }).catch(function noStudio() {});
}

document.addEventListener('DOMContentLoaded', function onBrandReady() {
  brandDialog = buildBrandDialog();
  const open = brandButton('icon-button', undefined, function onOpen(event) { setBrandOpen(true, event.currentTarget); });
  open.id = 'brand-button';
  open.title = 'Your rules: what your agent does on every new piece';
  open.setAttribute('aria-label', 'Your rules');
  open.innerHTML = BRAND_ICON;
  document.getElementById('theme-button').before(open);
  const row = brandButton('more-row', undefined, function onRow() {
    setMoreMenu(false);
    setBrandOpen(true, document.getElementById('more-button'));
  });
  row.id = 'more-brand';
  row.innerHTML = BRAND_ICON + '<span class="label">Your rules</span>';
  document.getElementById('more-menu').append(row);
  open.hidden = row.hidden = true;
  loadBrand();
});
document.addEventListener('studio:server', loadBrand);
