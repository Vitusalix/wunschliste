// For the admins of a circle: the invitation link, who is waiting, and the note about it on every screen.
import { h, icon, sheet, busy, toast, confirmSheet, avatar, relTime, plural } from '../ui.js';
import { state, onChange } from '../store.js';
import { desk } from '../desk.js';
import { joins, waiting, loadJoins, rememberedLink, openLink, closeLink, accept, decline } from '../join.js';
import { openInviteMail } from './invitemail.js';
import { lookAlikes, alreadyIn, freePeople, withAccepted, timeLeft, groupInviteText, PLACES } from '../joinrules.js';

// Everything that rings the bell also asks for this; redraw() only when something is different.
export function watchJoins(redraw) {
  if (!state.me?.is_admin) return;
  const look = () => loadJoins().then((changed) => { if (changed) redraw(); }).catch((error) => console.warn('joins failed', error));
  onChange(look);
}

// On every screen but the one it leads to, the install page, and the chat, which needs its height.
export function joinBanner(key) {
  const people = state.me?.is_admin && !['admin', 'install'].includes(key) && !key.startsWith('chat:') ? waiting() : [];
  return h('div', { class: 'join-slot' }, people.length
    ? h('a', { class: 'card join-banner', href: '#/admin' }, icon('lock'),
      h('span', { class: 'grow' }, people.length === 1 ? `${people[0].name} wartet auf deine Freigabe` : `${people.length} Personen warten auf deine Freigabe`),
      h('span', { class: 'btn primary small', 'aria-hidden': 'true' }, 'Ansehen'))
    : null);
}

// Below the head of the screen; on a wide screen above everything, where the head is part of a grid.
export function placeBanner(main, key) {
  const head = desk.matches ? null : main.querySelector('.hello, .page-head');
  if (head) head.after(joinBanner(key));
  else main.prepend(joinBanner(key));
}

const circleName = (id) => state.circles.find((c) => c.id === id)?.name || 'Gruppe';

// loadPeople() resolves with fresh rows of admin_people(), refresh() reloads and redraws everything
export function joinSection(loadPeople, refresh) {
  if (!joins.there) return null;
  return [requestList(loadPeople, refresh), linkList(refresh)];
}

function requestList(loadPeople, refresh) {
  if (!joins.requests.length) return null;
  return h('section', { class: 'group' },
    h('h2', null, 'Wartet auf dich'),
    h('ul', { class: 'cards' }, joins.requests.map((request) => h('li', { class: 'card person-admin' },
      h('div', { class: 'row' }, avatar(request.name),
        h('div', { class: 'grow' },
          h('div', { class: 'card-title' }, request.name),
          h('div', { class: 'muted small' }, request.person
            ? 'angenommen, holt sich den Zugang beim nächsten Öffnen'
            : `möchte zu „${circleName(request.circle)}“, ${relTime(request.asked_at)}`))),
      request.person ? null : h('div', { class: 'row wrap' },
        h('button', { class: 'btn primary small', type: 'button', onClick: (event) => busy(event.currentTarget, () => answer(request, loadPeople, refresh)) }, 'Wer ist das?'))))));
}

// Never from a list that was loaded earlier: somebody may have come in since, and then the warning would be missing.
async function answer(request, loadPeople, refresh) {
  const [rows] = await Promise.all([loadPeople(), loadJoins()]);
  if (!waiting().some((r) => r.id === request.id)) {
    toast('Diese Anfrage gibt es nicht mehr.');
    await refresh();
    return;
  }
  const people = withAccepted(rows, joins.requests);
  const members = state.members.filter((m) => m.circle_id === request.circle).map((m) => m.person_id);
  const same = lookAlikes(request.name, people);
  const free = freePeople(request.name, people, members);
  const others = alreadyIn(people, state.me.id);
  sheet(`„${request.name}“ möchte dazukommen`, (close) => {
    const act = (action, done) => async (event) => {
      await busy(event.currentTarget, async () => {
        try {
          await action();
          toast(done);
        } finally {
          close(true); // also after a refusal: what is on the screen is old then
          await refresh().catch((error) => console.warn('refresh failed', error));
        }
      });
    };
    const take = (person) => act(() => accept(request.id, person), `${request.name} ist dabei.`);
    const fresh = async (event) => {
      const tapped = event.currentTarget;
      if (same.length) {
        if (!(await confirmSheet('Wirklich eine neue Person?', `${same.map((p) => p.display_name).join(', ')} ${same.length === 1 ? 'ist' : 'sind'} schon dabei. `
          + 'Ist das derselbe Mensch, sieht er mit einem zweiten Zugang, wer ihm was schenkt.', 'Ja, neue Person', true, true))) return;
      } else if (others.length && !(await confirmSheet(`Ist „${request.name}“ wirklich neu?`, `Schon dabei: ${others.map((p) => p.display_name).join(', ')}. `
        + 'Ist das eine dieser Personen auf einem neuen Gerät? Dann bitte ablehnen und über „Link teilen“ einen persönlichen Link schicken. '
        + 'Mit einem zweiten Zugang sieht sie sonst, wer ihr was schenkt.', 'Ja, neue Person', false, true))) return;
      await take(null)({ currentTarget: tapped });
    };
    return h('div', { class: 'stack' },
      same.length ? h('p', { class: 'join-warn' }, `Vorsicht: ${same.map((p) => p.display_name).join(', ')} gibt es schon. `
        + 'Ist das derselbe Mensch auf einem neuen Gerät? Dann bitte ablehnen und über „Link teilen“ einen persönlichen Link schicken.') : null,
      h('p', null, 'Nimm nur an, wen du kennst. Im Zweifel frag kurz nach.'),
      free.length ? h('p', { class: 'field-label' }, 'Schon angelegt:') : null,
      free.length ? h('div', { class: 'choices' }, free.map((p) => h('button', { class: 'btn ghost wide', type: 'button', onClick: take(p.id) },
        `Das ist ${p.display_name}`))) : null,
      h('button', { class: `btn ${same.length ? 'ghost' : 'primary'} wide`, type: 'button', onClick: fresh }, `Neue Person „${request.name}“`),
      h('button', { class: 'btn danger-ghost wide', type: 'button', onClick: act(() => decline(request.id), 'Abgelehnt') }, 'Ablehnen'));
  });
}

function linkList(refresh) {
  const mine = state.members.filter((m) => m.person_id === state.me.id).map((m) => m.circle_id);
  return h('section', { class: 'group' },
    h('h2', null, 'Einladungslink'),
    h('p', { class: 'muted small' }, 'Ein Link für alle: Wer ihn öffnet, schreibt seinen Namen und wartet, bis du ihn freigibst. '
      + `Er gilt 7 Tage und für höchstens ${plural(PLACES, 'Person', 'Personen')}.`),
    h('ul', { class: 'cards' }, state.circles.filter((c) => mine.includes(c.id)).map((circle) => linkRow(circle, refresh))));
}

function linkRow(circle, refresh) {
  const link = joins.links.find((l) => l.circle === circle.id);
  const known = link ? rememberedLink(circle.id) : null;
  const create = async (event) => {
    const tapped = event.currentTarget;
    if (link && !(await confirmSheet('Neuen Einladungslink erstellen?', 'Der alte Link funktioniert dann nicht mehr. Wer schon wartet, wartet weiter.', 'Neuer Link'))) return;
    const url = await busy(tapped, () => openLink(circle.id));
    if (!url) return;
    showLink(circle, url);
    await refresh().catch(() => toast('Der Link gilt. Nur die Übersicht ist noch auf dem alten Stand.', 'error'));
  };
  const close = async (event) => {
    const tapped = event.currentTarget;
    if (!(await confirmSheet('Einladungslink abschalten?', 'Niemand kann sich mehr damit melden. Wer schon wartet, wartet weiter.', 'Abschalten', true))) return;
    await busy(tapped, async () => {
      await closeLink(circle.id);
      await refresh();
    });
  };
  return h('li', { class: 'card person-admin' },
    h('div', { class: 'card-title' }, circle.name),
    h('div', { class: 'muted small' }, link ? `${timeLeft(link.expires_at)}, ${link.used} von ${PLACES} dabei` : 'noch kein Link'),
    link && !known ? h('div', { class: 'muted small' }, 'Der Link steht nur auf dem Gerät, auf dem er erstellt wurde.') : null,
    h('div', { class: 'row wrap' },
      known ? h('button', { class: 'btn primary small', type: 'button', onClick: () => showLink(circle, known) }, icon('link'), 'Teilen') : null,
      h('button', { class: `btn ${known ? 'ghost' : 'primary'} small`, type: 'button', onClick: create }, link ? 'Neuer Link' : 'Link erstellen'),
      link ? h('button', { class: 'btn danger-ghost small', type: 'button', onClick: close }, 'Abschalten') : null));
}

function showLink(circle, url) {
  const text = groupInviteText(url);
  sheet(`Einladungslink für ${circle.name}`, () => h('div', { class: 'stack' },
    h('p', null, 'Schick ihn nur an Leute, die dazugehören. Niemand kommt ohne deine Freigabe hinein.'),
    h('p', { class: 'link-box message' }, text),
    h('div', { class: 'row wrap' },
      navigator.share ? h('button', { class: 'btn primary', type: 'button', onClick: () => {
        navigator.share({ title: 'Wunschliste', text }).catch(() => {});
      } }, 'Teilen …') : null,
      h('button', { class: 'btn ghost', type: 'button', onClick: async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast('Kopiert');
        } catch {
          toast('Kopieren ging nicht, bitte von Hand markieren.', 'error');
        }
      } }, 'Kopieren'),
      h('button', { class: 'btn ghost', type: 'button', onClick: () => openInviteMail(circle, url) }, 'Per Mail')),
    h('p', { class: 'muted small' }, 'Dieses Gerät merkt sich den Link, solange er gilt. Du findest ihn unter „Verwaltung“.')));
}
