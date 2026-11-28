// Look of the app, loaded as a plain script in <head> so the right colors are there before the first paint.
// Neon Bento all year; Weihnachten from 1 to 26 December or when chosen with the bauble button.
// Light/dark: dark unless the person picks "Hell" or "Wie das Handy". Saved per device only.
// A look picked by hand counts for the current calendar year, so next December starts festive again.
(() => {
  const KEY = 'wunschliste-look';
  const THEME_COLORS = { neon: { dark: '#0a0b0f', light: '#ebe4d6' }, xmas: { dark: '#3a0711', light: '#7d0f22' } };
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const read = () => {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
  };
  const write = (value) => {
    try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* private mode: keep it for this visit */ }
  };

  const isChristmasTime = (now = new Date()) => now.getMonth() === 11 && now.getDate() <= 26;
  const lookChoice = () => {
    const saved = read();
    return saved.lookYear === new Date().getFullYear() && ['neon', 'xmas'].includes(saved.look) ? saved.look : 'auto';
  };
  const modeChoice = () => (['dark', 'light', 'auto'].includes(read().mode) ? read().mode : 'dark');
  const currentLook = () => {
    const choice = lookChoice();
    if (choice !== 'auto') return choice;
    return isChristmasTime() ? 'xmas' : 'neon';
  };
  const currentMode = () => {
    const choice = modeChoice();
    if (choice !== 'auto') return choice;
    return dark.matches ? 'dark' : 'light';
  };

  const apply = () => {
    const root = document.documentElement;
    const look = currentLook();
    const mode = currentMode();
    root.dataset.look = look;
    root.dataset.mode = mode;
    root.dataset.motion = calm.matches ? 'off' : 'playful';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = THEME_COLORS[look][mode];
    window.dispatchEvent(new Event('wishlist-look'));
  };

  const setLook = (look) => {
    write({ ...read(), look, lookYear: new Date().getFullYear() });
    apply();
  };
  const setMode = (mode) => {
    write({ ...read(), mode });
    apply();
  };

  dark.addEventListener('change', apply);
  calm.addEventListener('change', apply);
  apply();
  window.wishlistLook = { apply, setLook, setMode, lookChoice, modeChoice, currentLook, currentMode, isChristmasTime };
})();
