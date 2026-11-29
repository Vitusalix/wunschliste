// Pull a bottom sheet down to close it: with a finger anywhere (as long as nothing under it is scrolled),
// with the mouse on the grip or the title row. Calls onRelease(restore) when it was pulled far or fast enough;
// restore() lets the sheet spring back up.
const START = 4; // px before a touch counts as a pull
const FAR = 140; // px, or a third of the sheet if that is less
const FAST = 0.5; // px per ms
const FLICK = 50; // px a quick flick needs at least, so a twitch does not close anything

// Text being edited and anything scrolled down keep their normal touch behaviour.
function keepsTouch(target, panel) {
  if (target.closest('select, input[type="range"]')) return true;
  if (target.closest('input, textarea') && target === document.activeElement) return true;
  for (let el = target; el; el = el.parentElement) {
    if (el.scrollTop > 0) return true;
    if (el === panel) return false;
  }
  return false;
}

export function dragToClose(panel, backdrop, onRelease) {
  let pull = null;

  const restore = () => {
    panel.style.transition = 'transform var(--t) var(--ease)';
    panel.style.transform = '';
    backdrop.style.removeProperty('--pulled');
  };
  const begin = (x, y, time) => { pull = { x, y, lastY: y, lastTime: time, speed: 0, dy: 0, active: false }; };

  const move = (x, y, event) => {
    if (!pull) return;
    const dx = x - pull.x;
    pull.dy = y - pull.y;
    if (!pull.active) {
      if (Math.abs(dx) < START && Math.abs(pull.dy) < START) return;
      // Upwards or sideways, or the browser is already scrolling: not a pull.
      if (pull.dy <= 0 || Math.abs(dx) > pull.dy || !event.cancelable) { pull = null; return; }
      pull.active = true;
      panel.style.animation = 'none';
      panel.style.transition = 'none';
    }
    event.preventDefault();
    const elapsed = event.timeStamp - pull.lastTime;
    if (elapsed > 0) {
      pull.speed = (y - pull.lastY) / elapsed;
      pull.lastY = y;
      pull.lastTime = event.timeStamp;
    }
    const offset = Math.max(0, pull.dy);
    panel.style.transform = `translateY(${offset}px)`;
    backdrop.style.setProperty('--pulled', String(Math.min(1, offset / panel.offsetHeight)));
  };

  const end = (event, cancelled = false) => {
    const done = pull;
    pull = null;
    if (!done?.active) return;
    const resting = event.timeStamp - done.lastTime > 120; // held still before letting go: no flick
    const flick = !resting && done.speed > FAST && done.dy > FLICK;
    const far = done.dy > Math.min(FAR, panel.offsetHeight / 3);
    if (!cancelled && (far || flick) && done.speed > -FAST) onRelease(restore);
    else restore();
  };

  panel.addEventListener('touchstart', (event) => {
    if (event.touches.length > 1) { end(event, true); return; }
    if (keepsTouch(event.target, panel)) return;
    begin(event.touches[0].clientX, event.touches[0].clientY, event.timeStamp);
  }, { passive: true });
  panel.addEventListener('touchmove', (event) => move(event.touches[0].clientX, event.touches[0].clientY, event),
    { passive: false });
  panel.addEventListener('touchend', (event) => end(event));
  panel.addEventListener('touchcancel', (event) => end(event, true));

  const onHandle = (event) => event.target.closest('.sheet-grip, .sheet-head') && !event.target.closest('button');
  // No text selection while pulling with the mouse.
  panel.addEventListener('mousedown', (event) => { if (onHandle(event)) event.preventDefault(); });
  panel.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || !onHandle(event)) return;
    begin(event.clientX, event.clientY, event.timeStamp);
    const onMove = (e) => move(e.clientX, e.clientY, e);
    const onUp = (e) => {
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
      end(e, e.type === 'pointercancel');
    };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
  });

  // Only a press that began on the dark area counts as a tap on it: letting go of a pull or a text selection
  // out there must not close the sheet.
  let pressedOn = null;
  backdrop.addEventListener('pointerdown', (event) => { pressedOn = event.target; }, true);
  backdrop.addEventListener('click', (event) => {
    const strayRelease = event.target === backdrop && pressedOn && pressedOn !== backdrop;
    pressedOn = null;
    if (strayRelease) event.stopImmediatePropagation();
  }, true);
}
