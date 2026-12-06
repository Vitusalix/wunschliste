// The overview in groups (circles), on the phone and on a wide screen. Who is in two of my groups stands under both headings.
// With several groups a heading folds its group away (kept on this device); with one group it is one list as before.
import { h } from '../ui.js';
import { t, tn } from '../i18n.js';
import { state, others, circlesOf, unreadCount } from '../store.js';

const KEY = 'wunschliste-folded';

function folded() {
  try { return new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch { return new Set(); }
}

function keep(id, shut) {
  const set = folded();
  if (shut) set.add(id); else set.delete(id);
  try { localStorage.setItem(KEY, JSON.stringify([...set])); } catch { /* private mode: only for now */ }
}

// [{ id, title, people, open }]; id is null for the one list of somebody in a single group.
export function homeGroups() {
  const people = others();
  const mine = circlesOf(state.me.id);
  if (mine.length < 2) return [{ id: null, title: t('Wunschlisten der anderen'), people, open: true }];
  const shut = folded();
  return mine.map((circle) => {
    const ids = new Set(state.members.filter((m) => m.circle_id === circle.id).map((m) => m.person_id));
    return { id: circle.id, title: circle.name, people: people.filter((p) => ids.has(p.id)), open: !shut.has(circle.id) };
  });
}

// What a folded heading still tells: how many people, and new messages behind it.
function meta(group, open) {
  const unread = group.people.reduce((n, p) => n + unreadCount(p.id), 0);
  return [tn(group.people.length, '{n} Person', '{n} Personen'),
    !open && unread ? tn(unread, '{n} neue Nachricht', '{n} neue Nachrichten') : null].filter(Boolean).join(' · ');
}

// The heading and what is under it. With several groups the heading is a button that shows or hides the body.
export function groupBlock(group, body, headClass = null) {
  if (!group.id) return [h('h2', { class: headClass }, group.title), body];
  body.hidden = !group.open;
  const info = h('span', { class: 'group-meta' }, meta(group, group.open));
  const arrow = h('span', { class: 'group-arrow', 'aria-hidden': 'true' }, group.open ? '▾' : '▸');
  const button = h('button', { class: 'group-fold', type: 'button', 'aria-expanded': String(group.open) },
    h('span', { class: 'group-title' }, group.title), ' ', h('span', { class: 'group-side' }, info, arrow)); // the space: for screen readers
  button.addEventListener('click', () => {
    const open = body.hidden;
    body.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    info.textContent = meta(group, open);
    arrow.textContent = open ? '▾' : '▸';
    keep(group.id, !open);
  });
  return [h('h2', { class: ['group-head', headClass].filter(Boolean).join(' ') }, button), body];
}
