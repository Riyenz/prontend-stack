// The camera move over a still and the super, as the film has them: one script for the studio's
// animatic (board.js and motion.js) and the film render.mjs exports (film.mjs puts it in the film's
// page), so a paused frame in the studio is the film's frame at that time. The super's look is
// super.css's.

// How far each camera move goes, as the frame's content moves against the camera. scale is the zoom at
// the start and the end; x and y are shifts in percent of the frame at the start and the end.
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

// The CSS transform of a still, a sketch or a start picture filling the frame, at progress, 0 to 1,
// through a camera move, a key of CAMERA; '' for none.
function cameraTransform(moveKind, progress) {
  const move = CAMERA[moveKind];
  if (!move) return '';
  const eased = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
  const between = function between(pair) { return pair ? pair[0] + (pair[1] - pair[0]) * eased : 0; };
  const shake = move.shake ? [Math.sin(progress * 37) * 0.6, Math.cos(progress * 29) * 0.5] : [0, 0];
  return 'translate(' + (between(move.x) + shake[0]) + '%, ' + (between(move.y) + shake[1]) + '%) scale(' + between(move.scale) + ') rotate(' + between(move.turn) + 'deg)';
}

// Where a super sits when its sketch draws no #super band, in percent of the frame.
const SUPER_BOX = { x: 6, y: 8, w: 50, h: 16 };

// Shows text as the super, in a .board-super laid out at the frame's own pixels, frameWidth wide: in
// box, { x, y, w, h } in percent of the frame, its type as large as 80 of 1080 of the frame's width,
// smaller until it fits, to 32 of 1080. Null text hides it. The fit is kept once the fonts are in.
function drawSuper(layer, text, box, frameWidth) {
  if (layer.textContent !== (text ?? '')) layer.textContent = text ?? '';
  layer.hidden = !text;
  const where = box ?? SUPER_BOX;
  Object.assign(layer.style, { left: where.x + '%', top: where.y + '%', width: where.w + '%', height: where.h + '%' });
  const key = layer.textContent + ' ' + layer.style.width + ' ' + layer.style.height;
  if (layer.hidden || layer.dataset.fitted === key) return;
  const most = Math.round(frameWidth * 80 / 1080);
  const least = Math.round(frameWidth * 32 / 1080);
  let size = most;
  layer.style.fontSize = size + 'px';
  // Hidden, as while looking round a set, it has no size to fit: it is fitted when it shows.
  if (!layer.clientHeight) return;
  while (size > least && (layer.scrollHeight > layer.clientHeight || layer.scrollWidth > layer.clientWidth)) {
    size -= Math.max(1, Math.round(most / 40));
    layer.style.fontSize = size + 'px';
  }
  if (document.fonts.status === 'loaded') layer.dataset.fitted = key;
}
