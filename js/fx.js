// Tap effect: a burst of gold dust that sparkles and then sinks; at Christmas a few snow stars and red dots join it.
// Nothing moves when the phone asks for less motion.
const root = document.documentElement;

function host() {
  let el = document.getElementById('fx-host');
  if (!el) {
    el = document.createElement('div');
    el.id = 'fx-host';
    el.className = 'fx-host';
    el.setAttribute('aria-hidden', 'true');
    document.body.append(el);
  }
  return el;
}
const token = (name) => getComputedStyle(root).getPropertyValue(name).trim();

function spawn(className, x, y, styles = {}) {
  const el = document.createElement('span');
  el.className = className;
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, ...styles });
  host().append(el);
  return el;
}

function goldDust(x, y, festive) {
  const golds = [token('--gold'), token('--gold-bright'), '#f3dfa8', '#fff4d6'];
  const ring = spawn('fx-ring', x, y);
  ring.animate([{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(3.6)', opacity: 0 }],
    { duration: 700, easing: 'cubic-bezier(.2,.7,.2,1)' }).onfinish = () => ring.remove();
  for (let i = 0; i < 28; i += 1) {
    const color = festive && i % 7 === 3 ? token('--accent-2') : golds[i % golds.length];
    const size = 2 + Math.random() * 4;
    const p = spawn('fx-dust', x, y, { width: `${size}px`, height: `${size}px`, background: color, boxShadow: `0 0 ${size * 2}px ${color}` });
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.6; // mostly upwards
    const dist = 40 + Math.random() * 70;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;
    p.animate([
      { transform: 'translate(-50%, -50%) scale(0.3)', opacity: 0 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1)`, opacity: 1, offset: 0.35 },
      { transform: `translate(calc(-50% + ${dx * 1.15}px), calc(-50% + ${dy + 70 + Math.random() * 40}px)) scale(0.6)`, opacity: 0 },
    ], { duration: 1300 + Math.random() * 600, easing: 'cubic-bezier(.2,.6,.4,1)' }).onfinish = () => p.remove();
  }
  if (festive) snowStars(x, y);
}

function snowStars(x, y) {
  for (let i = 0; i < 6; i += 1) {
    const color = i % 2 ? token('--gold-bright') : '#fbefd9';
    const p = spawn('fx-flake', x, y, { color, fontSize: `${10 + Math.random() * 8}px`, textShadow: `0 0 6px ${color}` });
    p.textContent = i % 2 ? '✦' : '✧';
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI;
    const dist = 50 + Math.random() * 50;
    p.animate([
      { transform: 'translate(-50%, -50%) scale(0.4) rotate(0deg)', opacity: 0 },
      { transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist}px)) scale(1) rotate(60deg)`, opacity: 1, offset: 0.35 },
      { transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist + 90}px)) scale(0.8) rotate(150deg)`, opacity: 0 },
    ], { duration: 1600 + Math.random() * 400, easing: 'cubic-bezier(.2,.6,.4,1)' }).onfinish = () => p.remove();
  }
}

// Bursts from the middle of a tapped button, or of its box measured before the screen was redrawn.
export function celebrate(target) {
  if (!target || root.dataset.motion === 'off') return;
  const r = typeof target.getBoundingClientRect === 'function' ? target.getBoundingClientRect() : target;
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  goldDust(x, y, root.dataset.look === 'xmas');
}
