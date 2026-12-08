// How a phrase of subtitles is drawn, one script for the studio's animatic (subtitles.js) and the film
// render.mjs exports (film.mjs puts it in the film's page), so a paused frame in the studio is the
// film's frame at that time. With subtitles.css, in a layer at the frame's own pixels: the phrase at
// the time, its words as written, the word being said marked in the brand colour.

// The layer the subtitles draw in: hidden, its phrase centred in box, { x, y, w, h } in percent of
// the frame.
function subtitleLayer(box) {
  const layer = document.createElement('div');
  layer.className = 'board-subs';
  layer.hidden = true;
  const area = document.createElement('div');
  area.className = 'board-subs-box';
  Object.assign(area.style, { left: box.x + '%', top: box.y + '%', width: box.w + '%', height: box.h + '%' });
  const line = document.createElement('div');
  line.className = 'board-subs-line';
  area.append(line);
  layer.append(area);
  return layer;
}

// The phrase of chunks sounding at time t, or null between phrases.
function subtitleAt(chunks, t) {
  return chunks.find(function sounding(chunk) { return chunk.start <= t && t < chunk.end; }) ?? null;
}

// The phrase each layer shows.
const subtitleDrawn = new WeakMap();

// Draws chunk in layer at time t, the last word started by then marked as said, none before the
// first starts; null hides the layer. True when the phrase changed.
function drawSubtitle(layer, chunk, t) {
  const line = layer.querySelector('.board-subs-line');
  const changed = subtitleDrawn.get(layer) !== chunk;
  if (changed) {
    subtitleDrawn.set(layer, chunk);
    line.replaceChildren(...(chunk ? chunk.words.map(function wordOf(word) {
      const span = document.createElement('span');
      span.className = 'board-sub-word';
      span.textContent = word.text;
      return span;
    }) : []));
    layer.hidden = !chunk;
    layer.dataset.over = chunk ? chunk.over : '';
  }
  if (!chunk) return changed;
  let said = -1;
  chunk.words.forEach(function find(word, index) { if (word.start <= t) said = index; });
  [...line.children].forEach(function mark(span, index) { span.dataset.said = String(index === said); });
  return changed;
}
