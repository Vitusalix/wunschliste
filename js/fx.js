// Tap effects, tuned per look: Neon Bento shoots glowing sparks, Weihnachten scatters gold stars and little lights.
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

function neonSparks(x, y) {
  const colors = [token('--accent'), token('--free'), token('--ok'), token('--gold')];
  const frame = spawn('fx-ring', x, y);
  frame.animate([{ transform: 'scale(1) rotate(0deg)', opacity: 1 }, { transform: 'scale(4.2) rotate(45deg)', opacity: 0 }],
    { duration: 620, easing: 'cubic-bezier(.2,.7,.2,1)' }).onfinish = () => frame.remove();
  const count = 18;
  for (let i = 0; i < count; i += 1) {
    const color = colors[i % colors.length];
    const p = spawn('fx-spark', x, y, { background: color, boxShadow: `0 0 8px ${color}` });
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.25;
    const dist = 60 + Math.random() * 70;
    p.animate([
      { transform: `translate(-50%, -50%) rotate(${angle}rad) scaleX(0.3)`, opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist}px)) rotate(${angle}rad) scaleX(1)`, opacity: 0 },
    ], { duration: 520 + Math.random() * 260, easing: 'cubic-bezier(.1,.8,.3,1)' }).onfinish = () => p.remove();
  }
}

function christmasStars(x, y) {
  const dark = root.dataset.mode === 'dark';
  const colors = [token('--gold-bright'), token('--accent'), dark ? '#fff1c9' : token('--accent'), token('--gold')];
  const glyphs = ['★', '✦', '●', '✧'];
  for (let i = 0; i < 22; i += 1) {
    const color = colors[i % colors.length];
    const p = spawn('fx-flake', x, y, { color, fontSize: `${11 + Math.random() * 10}px`, textShadow: `0 0 8px ${color}` });
    p.textContent = glyphs[i % glyphs.length];
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3; // mostly upwards
    const dist = 50 + Math.random() * 70;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;
    const sway = (Math.random() - 0.5) * 44;
    p.animate([
      { transform: 'translate(-50%, -50%) scale(0.4) rotate(0deg)', opacity: 0 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1) rotate(40deg)`, opacity: 1, offset: 0.3 },
      { transform: `translate(calc(-50% + ${dx + sway}px), calc(-50% + ${dy + 110}px)) scale(0.9) rotate(120deg)`, opacity: 0 },
    ], { duration: 1500 + Math.random() * 500, easing: 'cubic-bezier(.2,.6,.4,1)' }).onfinish = () => p.remove();
  }
}

// Bursts from the middle of a tapped button, or of its box measured before the screen was redrawn.
export function celebrate(target) {
  if (!target || root.dataset.motion === 'off') return;
  const r = typeof target.getBoundingClientRect === 'function' ? target.getBoundingClientRect() : target;
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  if (root.dataset.look === 'xmas') christmasStars(x, y);
  else neonSparks(x, y);
}
