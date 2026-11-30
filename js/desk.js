// Wide screens (a computer): from 1000 px on, as in css/desktop.css. Screens that differ ask desk.matches while drawing.
export const desk = matchMedia('(min-width: 1000px)');

// A window that is made wider or narrower is drawn again, the same way as after a change of the look (js/app.js).
desk.addEventListener('change', () => dispatchEvent(new Event('wishlist-look')));
