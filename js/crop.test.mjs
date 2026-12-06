// Unit test for js/crop.js. Run: node js/crop.test.mjs
import assert from 'node:assert/strict';
import { start, move, zoomTo, drawBox, clamp, scaleOf, MAX_ZOOM } from './crop.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

// a wide picture: centred, the height fits, the sides stick out evenly
const wide = start(300, 1200, 600);
near(scaleOf(wide), 0.5);
near(wide.y, 0);
near(wide.x, -150);
// a tall one
const tall = start(300, 600, 1200);
near(tall.x, 0);
near(tall.y, -150);

// moving stops at the edges: no empty strip in the frame
near(move(wide, 1000, 0).x, 0);
near(move(wide, -1000, 0).x, -300);
near(move(wide, 0, 50).y, 0);

// zooming keeps the middle in the middle and stays between 1 and MAX_ZOOM
const z2 = zoomTo(wide, 2);
near(scaleOf(z2), 1);
near((150 - z2.x) / 1, (150 - wide.x) / 0.5);
near((150 - z2.y) / 1, (150 - wide.y) / 0.5);
assert.equal(zoomTo(wide, 99).zoom, MAX_ZOOM);
assert.equal(zoomTo(z2, 0.2).zoom, 1);
// back to 1 fits again, even after moving
const back = zoomTo(move(z2, -500, -500), 1);
near(back.y, 0);
assert.ok(back.x <= 0 && back.x >= -300);
// zooming at a corner keeps that corner
const corner = zoomTo(start(300, 300, 300), 3, { x: 0, y: 0 });
near(corner.x, 0);
near(corner.y, 0);

// what gets saved: the frame at 512 px
const box = drawBox(wide, 512);
near(box.h, 512);
near(box.w, 1024);
near(box.x, -256);
// the picture always covers the saved square
for (const v of [wide, tall, z2, back, clamp({ ...wide, x: 77, y: -999 })]) {
  const b = drawBox(v, 512);
  assert.ok(b.x <= 1e-9 && b.y <= 1e-9 && b.x + b.w >= 512 - 1e-9 && b.y + b.h >= 512 - 1e-9);
}

console.log('crop: all passed');
