// Square crop for profile photos, without the page: where the picture lies in the square frame.
// The picture always covers the frame. size: frame side, w/h: picture size, zoom >= 1 (1 = the short side fits).

export const OUT = 512; // side of the saved photo in pixels
export const MAX_ZOOM = 4;

export const scaleOf = ({ size, w, h, zoom }) => (size / Math.min(w, h)) * zoom;

// Keep the picture over the whole frame.
export function clamp(view) {
  const s = scaleOf(view);
  return { ...view, x: Math.min(0, Math.max(view.size - view.w * s, view.x)), y: Math.min(0, Math.max(view.size - view.h * s, view.y)) };
}

// Start: centred, short side fits.
export function start(size, w, h) {
  const s = size / Math.min(w, h);
  return { size, w, h, zoom: 1, x: (size - w * s) / 2, y: (size - h * s) / 2 };
}

export const move = (view, dx, dy) => clamp({ ...view, x: view.x + dx, y: view.y + dy });

// New zoom around a point of the frame (the middle unless given), so that point stays where it is.
export function zoomTo(view, zoom, at = { x: view.size / 2, y: view.size / 2 }) {
  const next = Math.min(MAX_ZOOM, Math.max(1, zoom));
  const before = scaleOf(view);
  const after = scaleOf({ ...view, zoom: next });
  const px = (at.x - view.x) / before;
  const py = (at.y - view.y) / before;
  return clamp({ ...view, zoom: next, x: at.x - px * after, y: at.y - py * after });
}

// Where to draw the whole picture on a square canvas of side `side` to get what the frame shows.
export function drawBox(view, side = OUT) {
  const f = side / view.size;
  const s = scaleOf(view);
  return { x: view.x * f, y: view.y * f, w: view.w * s * f, h: view.h * s * f };
}
