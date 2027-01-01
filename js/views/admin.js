// Admin: invite people, share personal links, manage circles. Reservations stay hidden here too.
import { t, tn } from '../i18n.js';
import { h, icon, sheet, field, busy, toast, confirmSheet, avatar } from '../ui.js';
import { sb, inviteLink, claimCode } from '../supa.js';
import { state, circlesOf, loadAll, isChild, canCare } from '../store.js';
import { addChildButton, childStatus, caretakersButton } from './adminchild.js';
import { photoButton } from './photoform.js';
import { newsSection } from './adminnews.js';
import { inviteText } from '../invitetext.js';
import { makeLinkFlow } from '../linkflow.js';
import { pushStatus, enablePush } from '../push.js';
import { joinSection } from './joinadmin.js';
import { ticketsSection, ticketsHint } from './tickets.js';

let people = null;
let reloadAdmin = async () => {}; // of the screen that was drawn last

async function loadPeople() {
  const { data, error } = await sb.rpc('admin_people');
  if (error) throw error;
  people = data;
}

export function renderAdmin(rerender) {
  if (!state.me.is_admin) {
    return h('div', { class: 'page' }, h('p', null, t('Nur für die Verwaltung.')));
  }
  if (!people) {
    loadPeople().then(rerender).catch(() => toast(t('Konnte die Liste nicht laden.'), 'error'));
  }
  const refresh = async () => {
    await loadPeople();
    await loadAll();
    rerender();
  };
  reloadAdmin = refresh;

  const add = h('button', { class: 'btn primary wide', type: 'button', onClick: () => addPerson(refresh) },
    icon('plus'), t('Person hinzufügen'));

  return h('div', { class: 'page' },
    h('header', { class: 'page-head' },
      h('a', { class: 'back', href: '#/' }, icon('back'), t('Übersicht')),
      h('h1', null, t('Verwaltung'))),
    ticketsHint(),
    joinSection(async () => {
      await loadPeople();
      return people;
    }, refresh),
    h('section', { class: 'group' },
      h('h2', null, t('Personen')),
      h('p', { class: 'muted' }, t('Jede Person bekommt einen eigenen Link. Wer ihn öffnet, ist sofort drin, ohne Passwort. Schick ihn deshalb nur an die Person selbst.'))),
    add,
    canCare() ? addChildButton(() => people || [], refresh) : null,
    h('ul', { class: 'cards' }, (people || []).map((p) => personRow(p, refresh))),
    people ? null : h('p', { class: 'muted' }, t('Lädt …')),
    circlesSection(refresh),
    newsSection(),
    ticketsSection());
}

function personRow(p, refresh) {
  const isMe = p.id === state.me.id;
  const circles = circlesOf(p.id).map((c) => c.name).join(', ');
  const child = isChild(p.id); // 025: others look after the list; a link later is fine, they stay
  const status = p.devices
    ? tn(p.devices, 'auf einem Gerät angemeldet', 'auf {n} Geräten angemeldet')
    : (p.has_link ? t('Link verschickt, noch nicht geöffnet') : child ? t('ohne Handy') : t('noch kein Link'));
  return h('li', { class: 'card person-admin' },
    h('div', { class: 'row' }, avatar(p.display_name, '', p.photo_path),
      h('div', { class: 'grow' },
        h('div', { class: 'card-title' }, p.display_name, isMe ? t(' (du)') : '', p.is_admin ? t(' · Verwaltung') : ''),
        h('div', { class: 'muted small' }, status),
        child ? h('div', { class: 'muted small' }, childStatus(p)) : null,
        circles ? h('div', { class: 'muted small' }, t('Gruppen: {circles}', { circles })) : null)),
    h('div', { class: 'row wrap' },
      child ? caretakersButton(p, () => people || [], refresh) : null,
      h('button', { class: `btn ${child ? 'ghost' : 'primary'} small`, type: 'button', onClick: () => newLink(p, isMe) },
        icon('link'), t('Link teilen')),
      h('button', { class: 'btn ghost small', type: 'button', onClick: () => editPerson(p, refresh) }, t('Bearbeiten'))));
}

const newLink = makeLinkFlow({
  create: createLink,
  signIn: async (code) => {
    await claimCode(code);
    keepPush();
  },
  show: showLink,
  reload: () => reloadAdmin(),
  reloadFailed: () => toast(t('Der Link gilt. Nur die Übersicht ist noch auf dem alten Stand.'), 'error'),
  wait: () => toast(t('Einen Moment, ein Link wird gerade erstellt.')),
});

async function createLink(p, own) {
  if (p.has_link || p.devices) {
    const ok = await confirmSheet(t('Neuen Link erstellen?'), own
      ? t('Dein alter Link funktioniert dann nicht mehr. Andere Geräte von dir, die damit angemeldet sind, werden abgemeldet und brauchen den neuen Link. Dieses Gerät bleibt angemeldet.')
      : t('Der alte Link von {name} funktioniert dann nicht mehr, und Geräte, die damit angemeldet sind, werden abgemeldet. Den neuen Link kann die Person auf allen ihren Geräten öffnen.', { name: p.display_name }),
    t('Neuen Link erstellen'));
    if (!ok) return null;
  }
  return busy(null, async () => {
    const { data, error } = await sb.rpc('admin_new_invite', { person: p.id });
    if (error) throw error;
    return data;
  });
}

// A new own link also deletes the push address of this device (it hangs on the old sign-in), so tell the server again.
async function keepPush() {
  try {
    if (await pushStatus() === 'on') await enablePush();
  } catch (error) {
    console.warn('push refresh failed', error);
  }
}

// What the own link means for this device. signedIn: true, false or 'late' (see linkflow.js).
function ownNote(signedIn, retry) {
  if (signedIn === true) {
    return [h('p', null, t('Dieses Gerät ist mit dem neuen Link angemeldet. Schick ihn dir selbst, dann kommst du auch auf deinen anderen Geräten wieder rein. Du findest ihn später auch in der Hilfe (oben rechts unter „Mehr“, am Computer „?“).'))];
  }
  if (signedIn === 'late') return [h('p', null, t('Dieses Gerät wird noch angemeldet. Lass dieses Fenster so lange offen.'))];
  const again = h('button', { class: 'btn ghost', type: 'button', onClick: () => busy(again, async () => {
    if (!(await retry())) toast(t('Das hat noch nicht geklappt. Bitte sichere den Link.'), 'error');
  }) }, t('Hier nochmal anmelden'));
  return [h('p', { class: 'warn-text' }, t('Dieses Gerät konnte nicht mit dem neuen Link angemeldet werden. Sichere den Link und öffne ihn gleich selbst auf diesem Gerät, sonst kommst du hier vielleicht nicht mehr rein.')),
  h('div', { class: 'row wrap' }, again)];
}

function showLink(p, code, signedIn, retry) {
  const own = signedIn !== null;
  const text = inviteText(p.display_name, inviteLink(code));
  const note = h('div', { class: 'stack', 'aria-live': 'polite' });
  let state = signedIn;
  let visible = true;
  const open = async () => {
    visible = true;
    ignoreSecondTap();
    await sheet(t('Link für {name}', { name: p.display_name }), () => h('div', { class: 'stack' },
      note,
      h('p', { class: 'link-box message' }, text),
      h('div', { class: 'row wrap' },
        navigator.share ? h('button', { class: 'btn primary', type: 'button', onClick: () => {
          navigator.share({ title: 'Wunschliste', text }).catch(() => {});
        } }, t('Teilen …')) : null,
        h('button', { class: 'btn ghost', type: 'button', onClick: async () => {
          try {
            await navigator.clipboard.writeText(text);
            toast(t('Kopiert'));
          } catch {
            toast(t('Kopieren ging nicht, bitte von Hand markieren.'), 'error');
          }
        } }, t('Kopieren'))),
      own ? null : h('p', { class: 'muted small' },
        t('Der Link wird nur jetzt angezeigt. Später kannst du jederzeit einen neuen erstellen.'))));
    if (state === false) {
      const safe = await confirmSheet(t('Hast du den Link gesichert?'), t('Dieses Gerät ist vielleicht abgemeldet. Ohne den Link kommst du hier dann nicht mehr rein.'), t('Ja, gesichert'));
      if (!safe && state === false) { open(); return; }
    }
    visible = false;
  };
  const update = (now) => {
    state = now;
    note.replaceChildren(...(own ? ownNote(state, retry)
      : [h('p', null, t('Schick diesen Link nur an die Person selbst, am besten per WhatsApp oder Signal.'))]));
    if (state === false && !visible) open(); // closed while the sign-in was still running: the link is needed now
  };
  update(signedIn);
  open();
  return update;
}

// The second tap of a double tap lands beside the new sheet. It must not close it: the link is shown only once.
function ignoreSecondTap() {
  const stop = (event) => { if (event.target.classList?.contains('sheet-backdrop')) event.stopPropagation(); };
  document.addEventListener('click', stop, true);
  setTimeout(() => document.removeEventListener('click', stop, true), 700);
}

function addPerson(refresh) {
  const myCircles = circlesOf(state.me.id);
  sheet(t('Person hinzufügen'), (close) => {
    const name = h('input', { maxlength: 40, placeholder: t('Vorname'), autocomplete: 'off' });
    const circle = h('select', null, myCircles.map((c) => h('option', { value: c.id }, c.name)));
    const save = h('button', { class: 'btn primary', type: 'submit' }, t('Hinzufügen'));
    const form = h('form', { class: 'stack' },
      field(t('Name'), name, t('So sehen die anderen diese Person.')),
      myCircles.length > 1 ? field(t('Gruppe'), circle) : null,
      h('div', { class: 'row end' }, save));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!name.value.trim()) return;
      busy(save, async () => {
        const { error } = await sb.rpc('admin_create_person', {
          name: name.value.trim(), circle: circle.value || myCircles[0].id });
        if (error) throw error;
        close(true);
        toast(t('{name} ist dabei. Jetzt noch den Link teilen.', { name: name.value.trim() }));
        await refresh();
      });
    });
    return form;
  });
}

function editPerson(p, refresh) {
  const isMe = p.id === state.me.id;
  const myCircles = circlesOf(state.me.id);
  const theirs = new Set(circlesOf(p.id).map((c) => c.id));
  sheet(p.display_name, (close) => {
    const name = h('input', { maxlength: 40, value: p.display_name });
    const boxes = myCircles.map((c) => ({ c, box: h('input', { type: 'checkbox', checked: theirs.has(c.id),
      disabled: isMe }) }));
    const save = h('button', { class: 'btn primary', type: 'submit' }, t('Speichern'));
    // without a device of their own (a child, or not signed in yet) an admin may set the photo (025)
    const photo = !isMe && !p.devices && canCare() ? h('div', { class: 'row' }, photoButton(p.id),
      h('span', { class: 'muted small' }, t('Profilfoto (tippen zum Ändern)'))) : null;
    const form = h('form', { class: 'stack' }, photo,
      field(t('Name'), name),
      myCircles.length > 1 ? h('fieldset', { class: 'field' }, h('legend', { class: 'field-label' }, t('Gruppen')),
        boxes.map(({ c, box }) => h('label', { class: 'check' }, box, h('span', null, c.name)))) : null,
      h('div', { class: 'row end' },
        isMe ? null : h('button', { class: 'btn danger-ghost', type: 'button', onClick: async () => {
          const ok = await confirmSheet(t('{name} entfernen?', { name: p.display_name }),
            t('Die Person, ihre Wunschliste, ihre Nachrichten und ihre Reservierungen werden gelöscht.'), t('Entfernen'), true);
          if (!ok) return;
          await busy(null, async () => {
            const { error } = await sb.rpc('admin_remove_person', { person: p.id });
            if (error) throw error;
            close(true);
            await refresh();
          });
        } }, t('Entfernen')),
        save));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      // Taken out of a group: admin_set_member only ends the membership, what the person got there stays taken (see 08's notes).
      const leaving = boxes.filter(({ c, box }) => !isMe && !box.checked && theirs.has(c.id)).map(({ c }) => c);
      if (leaving.length && !(await confirmSheet(
        t('{name} aus „{circle}“ nehmen?', { name: p.display_name, circle: leaving.map((c) => c.name).join('“, „') }),
        await leaveText(p, leaving), t('Herausnehmen'), true))) return;
      busy(save, async () => {
        if (name.value.trim() && name.value.trim() !== p.display_name) {
          const { error } = await sb.rpc('admin_rename_person', { person: p.id, name: name.value.trim() });
          if (error) throw error;
        }
        for (const { c, box } of boxes) {
          if (isMe || box.checked === theirs.has(c.id)) continue;
          const { error } = await sb.rpc('admin_set_member', { person: p.id, circle: c.id, member: box.checked });
          if (error) throw error;
        }
        close(true);
        await refresh();
      });
    });
    return form;
  });
}

// What taking someone out of groups means. With 06's migration 024 the database frees what they got for people they no
// longer see; admin_member_leftovers counts it (only what I may see myself). Before 024 nothing is freed.
// Each call counts leaving that one group alone: taking someone out of several at once may free more than the sum,
// never less, so the text lists what becomes free and never says "all".
async function leaveText(p, circles) {
  const name = p.display_name;
  const counts = { reservations: 0, ideas: 0, shares: 0 };
  const gone = t('{name} sieht die Listen, Ideen und Chats dieser Gruppe dann nicht mehr.', { name });
  for (const c of circles) {
    const { data, error } = await sb.rpc('admin_member_leftovers', { person: p.id, circle: c.id });
    // no function (before 024): nothing is freed; any other answer: it is, but we do not know how much
    if (error && (error.code === 'PGRST202' || /could not find the function/i.test(error.message || ''))) {
      return t('{name} sieht die Listen, Ideen und Chats dieser Gruppe dann nicht mehr. Was {name} dort schon besorgt, bleibt als vergeben stehen.', { name });
    }
    if (error || !data) return gone;
    for (const key of Object.keys(counts)) counts[key] += Number(data[key]) || 0;
  }
  const freed = [
    counts.reservations ? tn(counts.reservations, '{n} Wunsch, den {name} besorgt', '{n} Wünsche, die {name} besorgt', { name }) : null,
    counts.ideas ? tn(counts.ideas, '{n} Idee, die {name} besorgt', '{n} Ideen, die {name} besorgt', { name }) : null,
    counts.shares ? tn(counts.shares, '{n} offener Anteil an geteilten Kosten', '{n} offene Anteile an geteilten Kosten') : null,
  ].filter(Boolean);
  // one line each (confirmSheet puts this into its paragraph)
  return freed.length ? [gone, h('br'), t('Das wird wieder frei:'), freed.map((line) => [h('br'), `– ${line}`])] : gone;
}

function circlesSection(refresh) {
  const myCircles = circlesOf(state.me.id);
  const add = h('button', { class: 'btn ghost', type: 'button', onClick: () => {
    sheet(t('Neue Gruppe'), (close) => {
      const name = h('input', { maxlength: 60, placeholder: t('z. B. Freunde') });
      const save = h('button', { class: 'btn primary', type: 'submit' }, t('Anlegen'));
      const form = h('form', { class: 'stack' },
        field(t('Name der Gruppe'), name, t('Nur Leute in derselben Gruppe sehen gegenseitig ihre Listen.')),
        h('div', { class: 'row end' }, save));
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!name.value.trim()) return;
        busy(save, async () => {
          const { error } = await sb.rpc('admin_create_circle', { name: name.value.trim() });
          if (error) throw error;
          close(true);
          await refresh();
        });
      });
      return form;
    });
  } }, icon('plus'), t('Gruppe anlegen'));
  return h('section', { class: 'group' },
    h('h2', null, t('Gruppen')),
    myCircles.length ? h('ul', { class: 'cards' }, myCircles.map((c) => h('li', { class: 'card person-admin' },
      h('div', { class: 'card-title' }, c.name),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn ghost small', type: 'button', onClick: () => renameCircle(c, refresh) }, t('Umbenennen')))))) : null,
    h('p', { class: 'muted small' }, t('Wer in mehreren Gruppen ist, wird bei „Bearbeiten“ zugeordnet.')),
    add);
}

// A name says nothing about who is in it: "Familie" can become "Weihnachten" when friends join (022_rename_circle.sql).
function renameCircle(circle, refresh) {
  sheet(t('Gruppe umbenennen'), (close) => {
    const name = h('input', { maxlength: 60, value: circle.name });
    const save = h('button', { class: 'btn primary', type: 'submit' }, t('Speichern'));
    const form = h('form', { class: 'stack' },
      field(t('Name der Gruppe'), name, t('Alle in der Gruppe sehen den neuen Namen.')),
      h('div', { class: 'row end' }, save));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const wanted = name.value.trim();
      if (!wanted || wanted === circle.name) { if (wanted) close(true); return; }
      busy(save, async () => {
        const { error } = await sb.rpc('admin_rename_circle', { circle: circle.id, name: wanted });
        if (error) throw error;
        close(true);
        toast(t('Die Gruppe heißt jetzt „{name}“.', { name: wanted }));
        await refresh();
      });
    });
    return form;
  });
}

export function resetAdminCache() {
  people = null;
}
