// The wish list logo. Colors come from css/logo.css; the Christmas look shows the version with the holly sprig.
// Keep the same markup in index.html (loading screen), there it has to work before any script runs.
const MARKUP = '<g transform="rotate(-6 256 256)"><g class="logo-plain"><path fill="currentColor" fill-rule="evenodd" d="M128 98H302V180H384V414H128ZM157.6 225.6L201 271.9L261.3 196.6L234.7 175.4L199 220.1L182.4 202.4ZM207 377C192.2 354.8 162.6 340 162.6 314.1C162.6 284.5 199.6 277.1 207 303C214.4 277.1 251.4 284.5 251.4 314.1C251.4 340 221.8 354.8 207 377ZM276 204H344V240H276ZM276 316H344V352H276Z"/><path fill="currentColor" d="M326 98L382 156H326Z"/></g><g class="logo-xmas"><path fill="currentColor" fill-rule="evenodd" d="M232 98H302V180H384V414H128V214ZM157.6 225.6L201 271.9L261.3 196.6L234.7 175.4L199 220.1L182.4 202.4ZM207 377C192.2 354.8 162.6 340 162.6 314.1C162.6 284.5 199.6 277.1 207 303C214.4 277.1 251.4 284.5 251.4 314.1C251.4 340 221.8 354.8 207 377ZM276 204H344V240H276ZM276 316H344V352H276Z"/><path fill="currentColor" d="M326 98L382 156H326Z"/><g transform="translate(165 151) rotate(-47) scale(.72)"><path fill="var(--logo-leaf)" d="M0 0L-30-26L-62-12L-76-40L-110-22L-128 8L-104 26L-92 44L-62 30L-36 40Z"/><path fill="var(--logo-leaf)" transform="scale(-1 1)" d="M0 0L-30-26L-62-12L-76-40L-110-22L-128 8L-104 26L-92 44L-62 30L-36 40Z"/><circle fill="var(--logo-berry)" cx="-4" cy="20" r="30"/><circle fill="var(--logo-berry)" cx="4" cy="-28" r="30"/></g></g></g>';

export function logo() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '72 72 368 368');
  svg.setAttribute('class', 'logo');
  svg.setAttribute('width', '24'); // css/logo.css decides; only for a cached older page that does not load it yet
  svg.setAttribute('height', '24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = MARKUP;
  return svg;
}
