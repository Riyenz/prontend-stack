// Reference images in notes, in every studio and every note editor: the note box (a pin, a whole
// screen or shot, a picture, the general note) and the note under a prompt. An image comes in by paste
// (⌘V or Ctrl+V), by a drop on the editor, or from Add image, which opens the photo picker on a phone.
// The studio server keeps each in the lab, in notes-media/, under a random name, after checking its
// first bytes; the note keeps { file, path }, file from the lab folder for its thumbnail and path on
// this Mac for the message, which lists each path under the note's words. A note holds up to 6. The
// thumbnails sit under the text, can be removed until the note is sent, and open larger on a click.
// Packed first, before prompts.js and viewer.js, in the same scope: it reads their names only when
// called.

const NOTE_IMAGE_LIMIT = 6;
const NOTE_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_ICON = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.25" y="2.75" width="11.5" height="10.5" rx="1.25"/><circle cx="6" cy="6.5" r="1.25"/><path d="M2.25 11.25 6 8l2.5 2.25 1.75-1.5 3.5 3"/></svg>';
const REMOVE_ICON = '<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';

// The larger view a thumbnail opens: the image, where it is kept, and Close. Esc closes it alone.
const imageView = document.createElement('div');
imageView.className = 'overlay image-view';
imageView.id = 'image-view';
imageView.hidden = true;
imageView.innerHTML = '<figure class="dialog image-view-box" role="dialog" aria-modal="true" aria-label="Reference image"><img alt=""><figcaption class="image-view-path"></figcaption><div class="actions"><button type="button" class="button primary image-view-close">Close</button></div></figure>';
document.body.append(imageView);
let imageViewReturn = null;

function openImageView(image) {
  imageViewReturn = document.activeElement;
  imageView.querySelector('img').src = image.file;
  imageView.querySelector('.image-view-path').textContent = image.path;
  imageView.hidden = false;
  imageView.querySelector('.image-view-close').focus();
}

function closeImageView() {
  if (imageView.hidden) return false;
  imageView.hidden = true;
  imageView.querySelector('img').removeAttribute('src');
  imageViewReturn?.focus?.({ preventScroll: true });
  imageViewReturn = null;
  return true;
}

imageView.addEventListener('click', function onViewBackdrop(event) {
  if (event.target === imageView || event.target.closest('.image-view-close')) closeImageView();
});
imageView.addEventListener('keydown', function onViewKey(event) {
  event.stopPropagation();
  if (event.key === 'Escape' || event.key === 'Enter') {
    event.preventDefault();
    closeImageView();
  }
});

// Where an upload goes: the server that served the page, or from a file the studio server on this
// Mac's loopback, with the lab's key from its studio.js. null when there is neither.
function imageUploadUrl() {
  if (SERVED) return 'api/media';
  if (!studioServer) return null;
  return 'http://127.0.0.1:' + studioServer.port + '/file/' + encodeURIComponent(studioServer.lab) + '/media?key=' + encodeURIComponent(studioServer.key);
}

// Sends one image to the studio server: { file, path } as kept, or { error } in plain words. The body
// goes as text/plain, so a page opened from a file needs no preflight; the server reads its bytes.
async function uploadImage(blob) {
  if (blob.size > NOTE_IMAGE_BYTES) return { error: 'That image is over 10 MB.' };
  const url = imageUploadUrl();
  if (!url) return { error: 'Images go through the studio server, and it is not running. Ask your agent to start it.' };
  try {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: blob });
    const answer = await response.json().catch(function noJson() { return null; });
    if (response.ok && answer?.file && answer.path) return { file: answer.file, path: answer.path };
    return { error: answer?.error ?? 'The studio server did not take that image.' };
  }
  catch {
    return { error: 'The studio server did not answer. Try again in a moment.' };
  }
}

// A tray under a note's text: its thumbnails, Add image and the hidden picker. draft() gives the open
// editor, { images, uploading }, or null; changed() runs after each change, to save a kept note and
// place the box again.
function imageTray(draft, changed) {
  const tray = document.createElement('div');
  tray.className = 'note-images';
  const list = document.createElement('div');
  list.className = 'note-image-list';
  const foot = document.createElement('div');
  foot.className = 'note-image-foot';
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'note-image-add';
  add.innerHTML = IMAGE_ICON + '<span>Add image</span>';
  const hint = document.createElement('span');
  hint.className = 'note-image-hint';
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  input.hidden = true;
  input.className = 'note-image-input';
  foot.append(add, hint);
  tray.append(list, foot, input);
  const self = { tray, list, add, input, hint, draft, changed, render: null, take: null };
  add.addEventListener('click', function onAdd() {
    if (!roomFor(self, 1)) return;
    input.click();
  });
  input.addEventListener('change', function onPicked() {
    const files = [...input.files];
    input.value = '';
    takeImages(self, files);
  });
  self.render = function render() { renderTray(self); };
  self.take = function take(files) { return takeImages(self, files); };
  return self;
}

// Whether the open note has room for count more images; says so when it has none.
function roomFor(tray, count) {
  const open = tray.draft();
  if (!open) return false;
  if ((open.images?.length ?? 0) + (open.uploading ?? 0) + count <= NOTE_IMAGE_LIMIT) return true;
  showToast('A note holds up to ' + NOTE_IMAGE_LIMIT + ' images.');
  return (open.images?.length ?? 0) + (open.uploading ?? 0) < NOTE_IMAGE_LIMIT;
}

// Uploads the files to the open note, up to its room, each into the note it was added to even when
// that note was saved meanwhile. Returns how many it took.
async function takeImages(tray, files) {
  const open = tray.draft();
  if (!open || !files.length) return 0;
  open.images ??= [];
  open.uploading ??= 0;
  const room = NOTE_IMAGE_LIMIT - open.images.length - open.uploading;
  if (files.length > room) showToast('A note holds up to ' + NOTE_IMAGE_LIMIT + ' images.');
  const taken = files.slice(0, Math.max(0, room));
  open.uploading += taken.length;
  tray.render();
  tray.changed(false);
  await Promise.all(taken.map(async function send(file) {
    const answer = await uploadImage(file);
    open.uploading -= 1;
    if (answer.error) showToast(answer.error);
    else open.images.push(answer);
    if (tray.draft() === open) tray.render();
    tray.changed(!answer.error, open);
  }));
  return taken.length;
}

// The thumbnails of the open note, with Remove until it is sent, and a place holder per upload.
function renderTray(tray) {
  const open = tray.draft();
  const images = open?.images ?? [];
  const removable = !open?.sent;
  const thumbs = images.map(function thumbOf(image, index) {
    const item = document.createElement('div');
    item.className = 'note-image';
    const view = document.createElement('button');
    view.type = 'button';
    view.className = 'note-image-open';
    view.setAttribute('aria-label', 'Open image ' + (index + 1));
    const picture = document.createElement('img');
    picture.src = image.file;
    picture.alt = '';
    view.append(picture);
    view.addEventListener('click', function onOpen() { openImageView(image); });
    item.append(view);
    if (removable) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'note-image-remove';
      remove.setAttribute('aria-label', 'Remove image ' + (index + 1));
      remove.innerHTML = REMOVE_ICON;
      remove.addEventListener('click', function onRemove() {
        open.images.splice(open.images.indexOf(image), 1);
        tray.render();
        tray.changed(true, open);
        tray.add.focus();
      });
      item.append(remove);
    }
    return item;
  });
  for (let index = 0; index < (open?.uploading ?? 0); index++) {
    const waiting = document.createElement('div');
    waiting.className = 'note-image';
    waiting.dataset.loading = 'true';
    waiting.textContent = 'Adding…';
    thumbs.push(waiting);
  }
  tray.list.replaceChildren(...thumbs);
  tray.list.hidden = !thumbs.length;
  const count = images.length + (open?.uploading ?? 0);
  tray.add.hidden = !removable;
  tray.add.disabled = count >= NOTE_IMAGE_LIMIT;
  tray.hint.textContent = !removable ? '' : count >= NOTE_IMAGE_LIMIT ? NOTE_IMAGE_LIMIT + ' images, the most a note holds.' : phoneLayout() ? 'Up to ' + NOTE_IMAGE_LIMIT + '.' : 'Or paste or drop one here. Up to ' + NOTE_IMAGE_LIMIT + '.';
}

// Paste and drop on an editor: images go to its tray, anything else stays as the browser does it.
function wireImageDrops(box, field, tray) {
  field.addEventListener('paste', function onPaste(event) {
    const files = [...(event.clipboardData?.items ?? [])].filter(function isImage(item) { return item.kind === 'file' && item.type.startsWith('image/'); }).map(function fileOf(item) { return item.getAsFile(); }).filter(Boolean);
    if (!files.length || !tray.draft()) return;
    event.preventDefault();
    tray.take(files);
  });
  box.addEventListener('dragover', function onDragOver(event) {
    if (!event.dataTransfer?.types?.includes('Files') || !tray.draft()) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    box.dataset.drop = 'true';
  });
  box.addEventListener('dragleave', function onDragLeave(event) {
    if (!box.contains(event.relatedTarget)) delete box.dataset.drop;
  });
  box.addEventListener('drop', function onDrop(event) {
    delete box.dataset.drop;
    if (!event.dataTransfer?.files?.length || !tray.draft()) return;
    event.preventDefault();
    event.stopPropagation();
    tray.take([...event.dataTransfer.files]);
  });
}

// A file dropped anywhere else would open in the tab in the studio's place: the page keeps it, and says
// where it goes.
window.addEventListener('dragover', function onPageDragOver(event) {
  if (event.dataTransfer?.types?.includes('Files')) event.preventDefault();
});
window.addEventListener('drop', function onPageDrop(event) {
  if (!event.dataTransfer?.files?.length) return;
  event.preventDefault();
  showToast('Open a note, then drop the image on it.');
});

// The small thumbnails a row of the Notes list shows under its words; null with none.
function noteThumbs(images) {
  if (!images?.length) return null;
  const strip = document.createElement('span');
  strip.className = 'note-thumbs';
  for (const image of images) {
    const picture = document.createElement('img');
    picture.src = image.file;
    picture.alt = '';
    strip.append(picture);
  }
  strip.setAttribute('aria-label', images.length === 1 ? '1 image' : images.length + ' images');
  return strip;
}

// What a note is saved as with its images: text, or when only images, words that point at them.
function noteWords(text, images) {
  if (text || !images?.length) return text;
  return images.length === 1 ? 'See the reference image.' : 'See the reference images.';
}

function sameImages(a, b) {
  return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
}

// The lines under a note's words in the message: each image's path on this Mac.
function referenceLines(note, indent = '  ') {
  return (note?.images ?? []).map(function lineOf(image, index) { return indent + 'Reference image ' + (index + 1) + ': ' + image.path; });
}

// What the agent does with the images, once, when any note has them.
function referenceNote(picked) {
  const any = [picked.general, ...picked.pins].some(function hasImages(note) { return note?.images?.length; });
  if (!any) return [];
  return ['', 'Reference images: the user added pictures to some notes. Open every one before you act on its note: it shows what the note means. They are files on this Mac, in ' + FOLDER + '/notes-media.'];
}
