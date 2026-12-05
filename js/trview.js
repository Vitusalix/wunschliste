// "Original" under a text someone else wrote that is shown translated (js/store.js, js/trtext.js), and back.
// Only changes what this screen shows; nothing is saved.
import { h } from './ui.js';
import { actions } from './store.js';

// kind: 'wishes', 'messages' or 'gifts'. Nothing for a row that is not shown translated.
export function trSwitch(kind, row) {
  if (!row?.tr_shown) return null;
  const original = row.tr_shown === 'original';
  return h('button', { class: 'tr-switch', type: 'button', 'aria-pressed': String(original),
    onClick: (event) => { event.stopPropagation(); actions.showOriginal(kind, row.id, !original); } },
  original ? 'Übersetzung zeigen' : 'Übersetzt · Original zeigen');
}
